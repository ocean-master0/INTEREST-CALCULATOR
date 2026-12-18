package com.oceanmaster0.interestcalculator;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;

final class BackupDriveApi {
    static final int MAX_FILE_BYTES = 25 * 1024 * 1024;
    static final String FILE_NAME = "interest-calculator-backup-v2.icbackup";
    private static final String API = "https://www.googleapis.com/drive/v3";
    private static final String UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
    private static final String USERINFO_API =
        "https://www.googleapis.com/oauth2/v2/userinfo?alt=json";
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 60000;

    interface UploadProgressListener {
        void onProgress(long uploadedBytes, long totalBytes);
    }

    static final class ApiException extends IOException {
        final String code;
        final boolean retryable;

        ApiException(String code, boolean retryable) {
            super(code);
            this.code = code;
            this.retryable = retryable;
        }
    }

    private BackupDriveApi() {}

    static JSONArray list(String token) throws IOException, JSONException {
        String query = "spaces=appDataFolder&q=" +
            encode("name='" + FILE_NAME + "' and trashed=false") +
            "&fields=files(id,name,size,modifiedTime,mimeType)";
        JSONObject body = new JSONObject(request(
            "GET",
            API + "/files?" + query,
            token,
            null,
            null,
            1024 * 1024
        ));
        JSONArray files = body.optJSONArray("files");
        JSONArray result = new JSONArray();
        if (files == null) return result;
        for (int i = 0; i < files.length(); i++) {
            JSONObject item = files.optJSONObject(i);
            if (item == null || !FILE_NAME.equals(item.optString("name"))) continue;
            JSONObject safe = new JSONObject();
            safe.put("id", item.optString("id"));
            safe.put("name", FILE_NAME);
            safe.put("sizeBytes", parseLong(item.optString("size"), 0));
            safe.put("modifiedTime", item.optString("modifiedTime"));
            safe.put("mimeType", item.optString("mimeType"));
            result.put(safe);
        }
        return result;
    }

    static String getVerifiedAccountEmail(String token) throws IOException, JSONException {
        JSONObject profile = new JSONObject(request(
            "GET",
            USERINFO_API,
            token,
            null,
            null,
            64 * 1024
        ));
        boolean verified = profile.optBoolean(
            "verified_email",
            profile.optBoolean("email_verified", false)
        );
        String email = profile.optString("email", "").trim();
        if (!verified || email.length() > 254 || email.indexOf('@') <= 0 ||
            email.matches(".*[\\s\\p{Cntrl}].*")) {
            return null;
        }
        return email;
    }

    static JSONObject upload(String token, File encryptedFile,
                             UploadProgressListener progress)
        throws IOException, JSONException {
        if (encryptedFile == null || !encryptedFile.isFile() ||
            encryptedFile.length() <= 0 || encryptedFile.length() > MAX_FILE_BYTES) {
            throw new ApiException("SIZE_LIMIT", false);
        }
        JSONArray files = list(token);
        String id = fileId(files);
        if (id != null && id.matches("[A-Za-z0-9_-]{1,256}")) {
            try {
                return patch(token, id, encryptedFile, progress);
            } catch (ApiException error) {
                if (!"NOT_FOUND".equals(error.code)) throw error;
                String refreshedId = fileId(list(token));
                if (refreshedId == null) return create(token, encryptedFile, progress);
                if (!id.equals(refreshedId)) {
                    return patch(token, refreshedId, encryptedFile, progress);
                }
                throw error;
            }
        }

        return create(token, encryptedFile, progress);
    }

    private static JSONObject patch(String token, String id, File encryptedFile,
                                    UploadProgressListener progress)
        throws IOException, JSONException {
        String url = UPLOAD_API + "/files/" + encodePath(id) + "?uploadType=media";
        return new JSONObject(requestFile("PATCH", url, token, encryptedFile,
            "application/octet-stream", progress));
    }

    private static JSONObject create(String token, File encryptedFile,
                                     UploadProgressListener progress)
        throws IOException, JSONException {
        String boundary = "icbackup_" + UUID.randomUUID().toString().replace("-", "");
        String metadata = new JSONObject()
            .put("name", FILE_NAME)
            .put("parents", new JSONArray().put("appDataFolder"))
            .put("mimeType", "application/octet-stream")
            .toString();
        byte[] prefix = ("--" + boundary + "\r\n" +
            "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
            metadata + "\r\n--" + boundary + "\r\n" +
            "Content-Type: application/octet-stream\r\n\r\n")
            .getBytes(StandardCharsets.UTF_8);
        byte[] suffix = ("\r\n--" + boundary + "--").getBytes(StandardCharsets.UTF_8);
        long length = prefix.length + encryptedFile.length() + suffix.length;
        HttpURLConnection connection = open(
            "POST",
            UPLOAD_API + "/files?uploadType=multipart&fields=id,name,size,modifiedTime",
            token,
            "multipart/related; boundary=" + boundary
        );
        connection.setFixedLengthStreamingMode(length);
        try {
            try (OutputStream out = connection.getOutputStream();
                 InputStream in = new FileInputStream(encryptedFile)) {
                out.write(prefix);
                copyUpload(in, out, encryptedFile.length(), progress);
                out.write(suffix);
            }
            return new JSONObject(readResponse(connection, 1024 * 1024));
        } finally {
            connection.disconnect();
        }
    }

    private static String fileId(JSONArray files) {
        JSONObject first = files == null ? null : files.optJSONObject(0);
        String id = first == null ? null : first.optString("id", null);
        return id != null && id.matches("[A-Za-z0-9_-]{1,256}") ? id : null;
    }

    static File download(Context context, String token, String fileId) throws IOException {
        if (context == null || fileId == null ||
            !fileId.matches("[A-Za-z0-9_-]{1,256}")) {
            throw new ApiException("INVALID_FILE_ID", false);
        }
        File directory = new File(context.getCacheDir(), "drive-backup");
        if (!directory.exists() && !directory.mkdirs()) {
            throw new ApiException("STORAGE_FULL", false);
        }
        File target = new File(directory, "restore-" + UUID.randomUUID() + ".icbackup");
        HttpURLConnection connection = open(
            "GET",
            API + "/files/" + encodePath(fileId) + "?alt=media",
            token,
            null
        );
        try {
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw apiError(status);
            int declared = connection.getContentLength();
            if (declared > MAX_FILE_BYTES) throw new ApiException("SIZE_LIMIT", false);
            try (InputStream in = connection.getInputStream();
                 FileOutputStream out = new FileOutputStream(target, false)) {
                copy(in, out, MAX_FILE_BYTES);
                out.getFD().sync();
            }
            if (target.length() <= 0 || target.length() > MAX_FILE_BYTES) {
                throw new ApiException("SIZE_LIMIT", false);
            }
            return target;
        } catch (IOException error) {
            target.delete();
            throw error;
        } finally {
            connection.disconnect();
        }
    }

    static String sha256(File file) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new FileInputStream(file)) {
                byte[] buffer = new byte[32 * 1024];
                int count;
                while ((count = in.read(buffer)) != -1) digest.update(buffer, 0, count);
            }
            byte[] hash = digest.digest();
            StringBuilder result = new StringBuilder(hash.length * 2);
            for (int i = 0; i < hash.length; i++) {
                result.append(String.format(java.util.Locale.US, "%02x", hash[i] & 0xff));
            }
            return result.toString();
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new IOException("SHA-256 is unavailable", error);
        }
    }

    private static String requestFile(String method, String url, String token,
                                      File file, String contentType,
                                      UploadProgressListener progress) throws IOException {
        HttpURLConnection connection = open(method, url, token, contentType);
        try {
            connection.setFixedLengthStreamingMode(file.length());
            try (OutputStream out = connection.getOutputStream();
                 InputStream in = new FileInputStream(file)) {
                copyUpload(in, out, file.length(), progress);
            }
            return readResponse(connection, 1024 * 1024);
        } finally {
            connection.disconnect();
        }
    }

    static void copyUpload(InputStream in, OutputStream out, long totalBytes,
                           UploadProgressListener progress) throws IOException {
        byte[] buffer = new byte[32 * 1024];
        long uploaded = 0;
        if (progress != null) progress.onProgress(0, totalBytes);
        int count;
        while ((count = in.read(buffer)) != -1) {
            uploaded += count;
            if (uploaded > totalBytes || uploaded > MAX_FILE_BYTES) {
                throw new ApiException("SIZE_LIMIT", false);
            }
            out.write(buffer, 0, count);
            if (progress != null) progress.onProgress(uploaded, totalBytes);
        }
        if (uploaded != totalBytes) throw new IOException("Upload stream size changed");
        out.flush();
    }

    private static String request(String method, String url, String token,
                                  byte[] body, String contentType,
                                  int responseLimit) throws IOException {
        HttpURLConnection connection = open(method, url, token, contentType);
        try {
            if (body != null) {
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body);
                }
            }
            return readResponse(connection, responseLimit);
        } finally {
            connection.disconnect();
        }
    }

    private static HttpURLConnection open(String method, String url, String token,
                                          String contentType) throws IOException {
        if (token == null || token.isEmpty()) throw new ApiException("AUTH_REQUIRED", false);
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
        connection.setReadTimeout(READ_TIMEOUT_MS);
        connection.setRequestProperty("Authorization", "Bearer " + token);
        connection.setRequestProperty("Accept", "application/json");
        if (contentType != null) {
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", contentType);
        }
        return connection;
    }

    private static String readResponse(HttpURLConnection connection, int maximum)
        throws IOException {
        int status = connection.getResponseCode();
        InputStream stream = status >= 200 && status < 300
            ? connection.getInputStream()
            : connection.getErrorStream();
        if (status < 200 || status >= 300) throw apiError(status);
        if (stream == null) return "";
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            copy(in, out, maximum);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static void copy(InputStream in, OutputStream out, long maximum)
        throws IOException {
        byte[] buffer = new byte[32 * 1024];
        long total = 0;
        int count;
        while ((count = in.read(buffer)) != -1) {
            total += count;
            if (total > maximum) throw new ApiException("SIZE_LIMIT", false);
            out.write(buffer, 0, count);
        }
        out.flush();
    }

    private static ApiException apiError(int status) {
        if (status == 401 || status == 403) return new ApiException("AUTH_REQUIRED", false);
        if (status == 404) return new ApiException("NOT_FOUND", false);
        if (status == 413) return new ApiException("SIZE_LIMIT", false);
        if (status == 429 || status >= 500) return new ApiException("DRIVE_RETRY", true);
        return new ApiException("DRIVE_API_ERROR", false);
    }

    private static long parseLong(String value, long fallback) {
        try { return Long.parseLong(value); } catch (Exception ignored) { return fallback; }
    }

    private static String encode(String value) throws IOException {
        return URLEncoder.encode(value, "UTF-8");
    }

    private static String encodePath(String value) throws IOException {
        return URLEncoder.encode(value, "UTF-8").replace("+", "%20");
    }
}
