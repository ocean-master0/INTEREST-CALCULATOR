package com.oceanmaster0.interestcalculator;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdate")
public final class AppUpdatePlugin extends Plugin {
    private static final String RELEASE_API =
        "https://api.github.com/repos/ocean-master0/INTEREST-CALCULATOR/releases/latest";
    private static final String EXPECTED_TAG = "apk-latest";
    private static final String APK_ASSET = "interest-calculator.apk";
    private static final String MANIFEST_ASSET = "update-manifest.json";
    private static final String PREFS = "app_update";
    private static final long MAX_APK_BYTES = 150L * 1024L * 1024L;
    private static final int MAX_JSON_BYTES = 1024 * 1024;
    private static final int BUFFER_SIZE = 32 * 1024;

    private ExecutorService io;

    @Override
    public void load() {
        io = Executors.newSingleThreadExecutor();
    }

    @Override
    protected void handleOnDestroy() {
        if (io != null) {
            io.shutdownNow();
            io = null;
        }
    }

    @PluginMethod
    public void checkForUpdate(PluginCall call) {
        if (io == null) {
            call.reject("UNAVAILABLE", "App updates are unavailable");
            return;
        }
        io.execute(() -> {
            try {
                UpdateRelease release = fetchLatestRelease();
                PackageInfo installed = getContext().getPackageManager().getPackageInfo(
                    getContext().getPackageName(), 0
                );
                long installedCode = versionCode(installed);
                JSObject result = new JSObject();
                result.put("available", release.versionCode > installedCode);
                result.put("versionCode", release.versionCode);
                result.put("versionName", release.versionName);
                result.put("currentVersionCode", installedCode);
                result.put("currentVersionName", installed.versionName == null ? "" : installed.versionName);
                call.resolve(result);
            } catch (UpdateException error) {
                call.reject(error.code, error.getMessage());
            } catch (Exception error) {
                call.reject("UPDATE_CHECK_FAILED", "Could not check for updates");
            }
        });
    }

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        if (io == null) {
            call.reject("UNAVAILABLE", "App updates are unavailable");
            return;
        }
        io.execute(() -> {
            File partial = null;
            try {
                UpdateRelease release = fetchLatestRelease();
                PackageInfo installed = getContext().getPackageManager().getPackageInfo(
                    getContext().getPackageName(), 0
                );
                if (release.versionCode <= versionCode(installed)) {
                    throw new UpdateException("NO_UPDATE", "The installed app is already current");
                }

                File directory = new File(getContext().getCacheDir(), "updates");
                if (!directory.isDirectory() && !directory.mkdirs()) {
                    throw new UpdateException("STORAGE", "Could not prepare update storage");
                }
                File apk = new File(directory, APK_ASSET);
                partial = new File(directory, "interest-calculator.part.apk");
                if (partial.exists() && !partial.delete()) {
                    throw new UpdateException("STORAGE", "Could not prepare update storage");
                }
                if (apk.exists() && !apk.delete()) {
                    throw new UpdateException("STORAGE", "Could not prepare update storage");
                }

                downloadApk(release, partial);
                verifyApk(partial, release);
                if (!partial.renameTo(apk)) {
                    throw new UpdateException("STORAGE", "Could not save the downloaded update");
                }
                getContext().getSharedPreferences(PREFS, 0).edit()
                    .putString("sha256", release.sha256)
                    .putLong("versionCode", release.versionCode)
                    .apply();

                JSObject result = new JSObject();
                result.put("ready", true);
                result.put("versionCode", release.versionCode);
                result.put("versionName", release.versionName);
                call.resolve(result);
            } catch (UpdateException error) {
                if (partial != null) partial.delete();
                call.reject(error.code, error.getMessage());
            } catch (Exception error) {
                if (partial != null) partial.delete();
                call.reject("DOWNLOAD_FAILED", "Could not download the update");
            }
        });
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        if (io == null) {
            call.reject("UNAVAILABLE", "App updates are unavailable");
            return;
        }
        io.execute(() -> {
            try {
                File apk = new File(new File(getContext().getCacheDir(), "updates"), APK_ASSET);
                String expectedSha = getContext().getSharedPreferences(PREFS, 0)
                    .getString("sha256", "");
                long expectedVersion = getContext().getSharedPreferences(PREFS, 0)
                    .getLong("versionCode", 0);
                if (!apk.isFile() || expectedVersion < 1 || !isSha256(expectedSha)) {
                    throw new UpdateException("NO_DOWNLOADED_APK", "Download an update first");
                }

                String actualSha = sha256(apk);
                if (!expectedSha.equals(actualSha)) {
                    apk.delete();
                    throw new UpdateException("APK_INTEGRITY", "The downloaded update failed verification");
                }
                verifyPackageAndSigner(apk, expectedVersion);

                Activity activity = getActivity();
                if (activity == null) {
                    throw new UpdateException("UNAVAILABLE", "The Android installer is unavailable");
                }
                activity.runOnUiThread(() -> openInstallerOrPermissionSettings(call, activity, apk));
            } catch (UpdateException error) {
                call.reject(error.code, error.getMessage());
            } catch (Exception error) {
                call.reject("INSTALL_FAILED", "Could not prepare the Android installer");
            }
        });
    }

    private void openInstallerOrPermissionSettings(PluginCall call, Activity activity, File apk) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !activity.getPackageManager().canRequestPackageInstalls()) {
                Intent settings = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())
                );
                activity.startActivity(settings);
                JSObject result = new JSObject();
                result.put("permissionRequired", true);
                call.resolve(result);
                return;
            }

            Uri apkUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                apk
            );
            Intent installer = new Intent(Intent.ACTION_VIEW);
            installer.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installer.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            installer.setClipData(ClipData.newRawUri("APK update", apkUri));
            activity.startActivity(installer);

            JSObject result = new JSObject();
            result.put("installerOpened", true);
            call.resolve(result);
        } catch (ActivityNotFoundException error) {
            call.reject("INSTALLER_UNAVAILABLE", "No Android package installer is available");
        } catch (Exception error) {
            call.reject("INSTALL_FAILED", "Could not open the Android installer");
        }
    }

    private UpdateRelease fetchLatestRelease() throws Exception {
        JSONObject release = fetchJson(new URL(RELEASE_API));
        if (release.optBoolean("draft", true) || release.optBoolean("prerelease", true) ||
            !EXPECTED_TAG.equals(release.optString("tag_name", ""))) {
            throw new UpdateException("RELEASE_INVALID", "The latest app release is not valid");
        }

        JSONArray assets = release.optJSONArray("assets");
        JSONObject manifestAsset = null;
        if (assets != null) {
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset == null) continue;
                String name = asset.optString("name", "");
                if (MANIFEST_ASSET.equals(name)) manifestAsset = asset;
            }
        }
        if (manifestAsset == null) {
            throw new UpdateException("UPDATE_FEED_NOT_READY", "This release does not include update information yet");
        }

        URL manifestUrl = trustedReleaseAssetUrl(
            manifestAsset.optString("browser_download_url", ""), MANIFEST_ASSET
        );
        JSONObject manifest = fetchJson(manifestUrl);
        if (manifest.optInt("schemaVersion", 0) != 1 ||
            !getContext().getPackageName().equals(manifest.optString("packageName", ""))) {
            throw new UpdateException("UPDATE_MANIFEST_INVALID", "The update information is invalid");
        }

        long versionCode = manifest.optLong("versionCode", 0);
        String versionName = manifest.optString("versionName", "").trim();
        long sizeBytes = manifest.optLong("sizeBytes", 0);
        String sha256 = manifest.optString("sha256", "").toLowerCase(Locale.ROOT);
        String apkAssetName = manifest.optString("apkAsset", "");
        if (versionCode < 1 || versionName.isEmpty() || versionName.length() > 64 ||
            !isSha256(sha256) ||
            !UpdateAssetName.matchesManifest(apkAssetName, versionCode, sha256) ||
            sizeBytes < 1 || sizeBytes > MAX_APK_BYTES) {
            throw new UpdateException("UPDATE_MANIFEST_INVALID", "The update information is invalid");
        }

        JSONObject apkAsset = null;
        if (assets != null) {
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset != null && apkAssetName.equals(asset.optString("name", ""))) {
                    apkAsset = asset;
                    break;
                }
            }
        }
        if (apkAsset == null) {
            throw new UpdateException("UPDATE_FEED_NOT_READY", "This release does not include update information yet");
        }

        URL apkUrl = trustedReleaseAssetUrl(
            apkAsset.optString("browser_download_url", ""),
            apkAssetName
        );
        long assetSize = apkAsset.optLong("size", -1);
        String assetDigest = apkAsset.optString("digest", "").toLowerCase(Locale.ROOT);
        if (assetSize != sizeBytes ||
            (!assetDigest.isEmpty() && !("sha256:" + sha256).equals(assetDigest))) {
            throw new UpdateException("UPDATE_MANIFEST_INVALID", "The update information is invalid");
        }

        return new UpdateRelease(versionCode, versionName, sizeBytes, sha256, apkUrl);
    }

    private URL trustedReleaseAssetUrl(String rawUrl, String expectedName) throws Exception {
        URL url = new URL(rawUrl);
        String path = url.getPath().toLowerCase(Locale.ROOT);
        String expectedSuffix = "/" + expectedName.toLowerCase(Locale.ROOT);
        String expectedPrefix =
            "/ocean-master0/interest-calculator/releases/download/" +
            EXPECTED_TAG.toLowerCase(Locale.ROOT) + "/";
        if (!"https".equalsIgnoreCase(url.getProtocol()) ||
            !"github.com".equalsIgnoreCase(url.getHost()) ||
            (url.getPort() != -1 && url.getPort() != 443) ||
            url.getUserInfo() != null ||
            !path.startsWith(expectedPrefix) ||
            !path.endsWith(expectedSuffix)) {
            throw new UpdateException("UPDATE_URL_INVALID", "The update download location is invalid");
        }
        return url;
    }

    private JSONObject fetchJson(URL url) throws Exception {
        HttpURLConnection connection = openHttpsConnection(url, "application/vnd.github+json");
        try (InputStream input = connection.getInputStream()) {
            byte[] data = readBounded(input, MAX_JSON_BYTES);
            return new JSONObject(new String(data, java.nio.charset.StandardCharsets.UTF_8));
        } catch (JSONException error) {
            throw new UpdateException("UPDATE_JSON_INVALID", "GitHub returned invalid update information");
        } finally {
            connection.disconnect();
        }
    }

    private void downloadApk(UpdateRelease release, File destination) throws Exception {
        HttpURLConnection connection = openHttpsConnection(release.apkUrl, "application/octet-stream");
        long downloaded = 0;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = connection.getInputStream();
             FileOutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int count;
            int lastPercent = -1;
            while ((count = input.read(buffer)) != -1) {
                downloaded += count;
                if (downloaded > MAX_APK_BYTES || downloaded > release.sizeBytes) {
                    throw new UpdateException("APK_SIZE_INVALID", "The update file is larger than expected");
                }
                output.write(buffer, 0, count);
                digest.update(buffer, 0, count);

                int percent = (int) Math.min(100, downloaded * 100 / release.sizeBytes);
                if (percent != lastPercent) {
                    JSObject progress = new JSObject();
                    progress.put("downloadedBytes", downloaded);
                    progress.put("totalBytes", release.sizeBytes);
                    progress.put("percent", percent);
                    notifyListeners("downloadProgress", progress);
                    lastPercent = percent;
                }
            }
        } finally {
            connection.disconnect();
        }

        if (downloaded != release.sizeBytes || !release.sha256.equals(toHex(digest.digest()))) {
            destination.delete();
            throw new UpdateException("APK_INTEGRITY", "The downloaded update failed verification");
        }
    }

    private void verifyApk(File apk, UpdateRelease release) throws Exception {
        verifyPackageAndSigner(apk, release.versionCode);
    }

    private void verifyPackageAndSigner(File apk, long expectedVersion) throws Exception {
        int signingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? PackageManager.GET_SIGNING_CERTIFICATES
            : PackageManager.GET_SIGNATURES;
        PackageManager packageManager = getContext().getPackageManager();
        PackageInfo archive = packageManager.getPackageArchiveInfo(apk.getAbsolutePath(), signingFlags);
        PackageInfo installed = packageManager.getPackageInfo(getContext().getPackageName(), signingFlags);
        if (archive == null ||
            !getContext().getPackageName().equals(archive.packageName) ||
            versionCode(archive) != expectedVersion) {
            apk.delete();
            throw new UpdateException("APK_INVALID", "The downloaded app package is invalid");
        }
        if (expectedVersion <= versionCode(installed)) {
            apk.delete();
            throw new UpdateException("NO_UPDATE", "The installed app is already current");
        }
        if (!hasCompatibleSigner(installed, archive)) {
            apk.delete();
            throw new UpdateException(
                "SIGNATURE_MISMATCH",
                "This update is signed with a different key and cannot replace the installed app"
            );
        }
    }

    private static boolean hasCompatibleSigner(PackageInfo installed, PackageInfo archive) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo installedInfo = installed.signingInfo;
            SigningInfo archiveInfo = archive.signingInfo;
            if (installedInfo == null || archiveInfo == null) return false;

            Signature[] installedSigners = installedInfo.getApkContentsSigners();
            Signature[] acceptedArchiveSigners = archiveInfo.hasMultipleSigners()
                ? archiveInfo.getApkContentsSigners()
                : archiveInfo.getSigningCertificateHistory();
            Set<String> installedDigests = signatureDigests(installedSigners);
            Set<String> archiveDigests = signatureDigests(acceptedArchiveSigners);
            return !installedDigests.isEmpty() && archiveDigests.containsAll(installedDigests);
        }

        return signatureDigests(installed.signatures)
            .equals(signatureDigests(archive.signatures));
    }

    private static Set<String> signatureDigests(Signature[] signatures) throws Exception {
        Set<String> digests = new HashSet<>();
        if (signatures == null) return digests;
        MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
        for (Signature signature : signatures) {
            if (signature == null) continue;
            sha256.reset();
            digests.add(toHex(sha256.digest(signature.toByteArray())));
        }
        return digests;
    }

    private HttpURLConnection openHttpsConnection(URL initialUrl, String accept) throws IOException {
        URL url = initialUrl;
        for (int redirects = 0; redirects <= 5; redirects++) {
            String host = url.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equalsIgnoreCase(url.getProtocol()) ||
                (url.getPort() != -1 && url.getPort() != 443) ||
                url.getUserInfo() != null ||
                !("api.github.com".equals(host) ||
                  "github.com".equals(host) ||
                  "release-assets.githubusercontent.com".equals(host) ||
                  "objects.githubusercontent.com".equals(host))) {
                throw new IOException("Untrusted update host");
            }

            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("User-Agent", "InterestCalculator-Android");
            connection.setRequestProperty("Accept", accept);
            connection.setRequestProperty("Accept-Encoding", "identity");

            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null || redirects == 5) {
                    throw new IOException("Too many update redirects");
                }
                url = new URL(url, location);
                continue;
            }
            if (status != HttpURLConnection.HTTP_OK) {
                connection.disconnect();
                throw new IOException("Update server returned HTTP " + status);
            }
            return connection;
        }
        throw new IOException("Too many update redirects");
    }

    private static byte[] readBounded(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (output.size() + count > limit) {
                throw new IOException("Update metadata is too large");
            }
            output.write(buffer, 0, count);
        }
        return output.toByteArray();
    }

    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? info.getLongVersionCode()
            : info.versionCode;
    }

    private static boolean isSha256(String value) {
        return value != null && value.matches("(?i)[0-9a-f]{64}");
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int count;
            while ((count = input.read(buffer)) != -1) {
                digest.update(buffer, 0, count);
            }
        }
        return toHex(digest.digest());
    }

    private static String toHex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        }
        return result.toString();
    }

    private static final class UpdateRelease {
        final long versionCode;
        final String versionName;
        final long sizeBytes;
        final String sha256;
        final URL apkUrl;

        UpdateRelease(long versionCode, String versionName, long sizeBytes, String sha256, URL apkUrl) {
            this.versionCode = versionCode;
            this.versionName = versionName;
            this.sizeBytes = sizeBytes;
            this.sha256 = sha256;
            this.apkUrl = apkUrl;
        }
    }

    private static final class UpdateException extends Exception {
        final String code;

        UpdateException(String code, String message) {
            super(message);
            this.code = code;
        }
    }
}
