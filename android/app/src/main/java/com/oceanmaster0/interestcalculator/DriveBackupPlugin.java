package com.oceanmaster0.interestcalculator;

import android.content.Intent;
import android.content.SharedPreferences;
import android.system.Os;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "DriveBackup")
public final class DriveBackupPlugin extends Plugin {
    private static final String DEFAULT_FREQUENCY = "never";
    private static final String DEFAULT_NETWORK = "connected";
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
    public void connect(PluginCall call) {
        startAuthorization(call, "connectResult");
    }

    @ActivityCallback
    private void connectResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String token = tokenFrom(result);
        if (token == null) {
            rejectAuth(call, errorFrom(result));
            return;
        }
        if (io == null) {
            token = null;
            call.reject("INTERNAL", "Cloud backup is unavailable");
            return;
        }
        final String[] tokenHolder = {token};
        token = null;
        io.execute(() -> {
            String accessToken = tokenHolder[0];
            String accountEmail = null;
            try {
                accountEmail = BackupDriveApi.getVerifiedAccountEmail(accessToken);
            } catch (Exception ignored) {
                // Email is display metadata; a profile lookup failure must not
                // turn a valid Drive authorization into a failed connection.
            }
            SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
            try {
                prefs.edit()
                    .putBoolean("connected", true)
                    .putString("accountEmail", accountEmail == null ? "" : accountEmail)
                    .putString("state", "CONNECTED")
                    .putString("lastErrorCode", "")
                    .apply();
                String frequency = prefs.getString("frequency", DEFAULT_FREQUENCY);
                String network = prefs.getString("networkPolicy", DEFAULT_NETWORK);
                if (!"never".equals(frequency)) {
                    BackupWorkScheduler.configure(getContext(), frequency, network);
                }
                if (prefs.getBoolean("dirty", false) &&
                    DriveBackupStorage.stagedFile(getContext()).isFile()) {
                    BackupWorkScheduler.enqueueNow(getContext(), network);
                    DriveBackupStorage.setStatus(getContext(), "QUEUED", null);
                }
                JSObject response = new JSObject();
                response.put("connected", true);
                response.put("accountEmail", accountEmail == null ? "" : accountEmail);
                response.put("grantedScopes", new String[] {
                    "https://www.googleapis.com/auth/drive.appdata"
                });
                call.resolve(response);
            } catch (Exception error) {
                prefs.edit().putBoolean("connected", false).apply();
                call.reject("WORK_SCHEDULING_FAILED", "Could not schedule cloud backup");
            } finally {
                tokenHolder[0] = null;
                accessToken = null;
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        try {
            BackupWorkScheduler.cancel(getContext());
            DriveBackupStorage.preferences(getContext())
                .edit()
                .putBoolean("connected", false)
                .putString("accountEmail", "")
                .putString("state", "DISCONNECTED")
                .putLong("uploadedBytes", 0)
                .putLong("totalBytes", 0)
                .apply();
            JSObject result = new JSObject();
            result.put("disconnected", true);
            result.put("scheduledWorkCancelled", true);
            result.put("remoteBackupRetained", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("INTERNAL", "Could not disconnect cloud backup");
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
        JSObject result = new JSObject();
        result.put("connected", prefs.getBoolean("connected", false));
        result.put("accountEmail", prefs.getString("accountEmail", ""));
        result.put("frequency", prefs.getString("frequency", DEFAULT_FREQUENCY));
        result.put("networkPolicy", prefs.getString("networkPolicy", DEFAULT_NETWORK));
        result.put("state", prefs.getString("state", "NOT_CONFIGURED"));
        result.put("lastAttemptAt", prefs.getLong("lastAttemptAt", 0));
        result.put("lastSuccessAt", prefs.getLong("lastSuccessAt", 0));
        result.put("nextRunAt", 0);
        result.put("lastErrorCode", prefs.getString("lastErrorCode", ""));
        result.put("sizeBytes", prefs.getLong("lastUploadedSize", 0));
        result.put("uploadedBytes", prefs.getLong("uploadedBytes", 0));
        result.put("totalBytes", prefs.getLong("totalBytes", 0));
        result.put("dirty", prefs.getBoolean("dirty", true));
        result.put("contentDirty", prefs.getBoolean("contentDirty", false));
        result.put("driveFileId", prefs.getString("driveFileId", ""));
        call.resolve(result);
    }

    @PluginMethod
    public void markContentDirty(PluginCall call) {
        SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
        boolean scheduled = prefs.getBoolean("connected", false) &&
            !"never".equals(prefs.getString("frequency", DEFAULT_FREQUENCY));
        if (scheduled) {
            SharedPreferences.Editor edit = prefs.edit().putBoolean("contentDirty", true);
            if (!"AUTH_REQUIRED".equals(prefs.getString("lastErrorCode", ""))) {
                edit.putString("state", "DIRTY");
            }
            edit.apply();
        }
        JSObject result = new JSObject();
        result.put("marked", scheduled);
        call.resolve(result);
    }

    @PluginMethod
    public void setSettings(PluginCall call) {
        String frequency = call.getString("frequency", DEFAULT_FREQUENCY);
        String networkPolicy = call.getString("networkPolicy", DEFAULT_NETWORK);
        if (!isFrequency(frequency) || !isNetworkPolicy(networkPolicy)) {
            call.reject("INVALID_SETTINGS", "Backup settings are not valid");
            return;
        }
        SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
        if (!"never".equals(frequency) && !prefs.getBoolean("connected", false)) {
            call.reject("AUTH_REQUIRED", "Connect Google Drive before scheduling backups");
            return;
        }
        try {
            prefs.edit()
                .putString("frequency", frequency)
                .putString("networkPolicy", networkPolicy)
                .apply();
            if (prefs.getBoolean("connected", false)) {
                BackupWorkScheduler.configure(getContext(), frequency, networkPolicy);
            } else {
                BackupWorkScheduler.cancel(getContext());
            }
            JSObject result = new JSObject();
            result.put("saved", true);
            result.put("nextRunAt", 0);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("WORK_SCHEDULING_FAILED", "Could not schedule cloud backup");
        }
    }

    @PluginMethod
    public void stageEncryptedSnapshot(PluginCall call) {
        String envelope = call.getString("envelope", null);
        if (envelope == null) {
            call.reject("INVALID_ENVELOPE", "Encrypted backup is missing");
            return;
        }
        byte[] bytes = envelope.getBytes(StandardCharsets.UTF_8);
        if (bytes.length <= 0 || bytes.length > BackupDriveApi.MAX_FILE_BYTES) {
            call.reject("SIZE_LIMIT", "Encrypted backup exceeds the size limit");
            return;
        }
        try {
            JSONObject parsed = new JSONObject(envelope);
            if (!"icbackup".equals(parsed.optString("format")) ||
                parsed.optInt("version", 0) != 2 ||
                !"PBKDF2-SHA256".equals(parsed.optString("kdf")) ||
                parsed.optInt("iterations", 0) < 10000 ||
                parsed.optInt("iterations", 0) > 2000000 ||
                !"AES-256-GCM".equals(parsed.optString("cipher")) ||
                parsed.optString("wrapSalt").isEmpty() ||
                parsed.optString("wrapIv").isEmpty() ||
                parsed.optString("wrappedDek").isEmpty() ||
                parsed.optString("iv").isEmpty() ||
                parsed.optString("payload").isEmpty()) {
                call.reject("INVALID_ENVELOPE", "Encrypted backup format is invalid");
                return;
            }
            File directory = DriveBackupStorage.backupDirectory(getContext());
            if (!directory.exists() && !directory.mkdirs()) {
                call.reject("STORAGE_FULL", "Encrypted backup could not be staged");
                return;
            }
            File temp = new File(directory, "staged-" + UUID.randomUUID() + ".tmp");
            File target = DriveBackupStorage.stagedFile(getContext());
            try (FileOutputStream out = new FileOutputStream(temp, false)) {
                out.write(bytes);
                out.flush();
                out.getFD().sync();
            }
            Os.rename(temp.getAbsolutePath(), target.getAbsolutePath());
            String revision = call.getString("revision", "");
            if (revision.isEmpty() || revision.length() > 128) revision = sha256(bytes);
            SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
            String errorCode = prefs.getString("lastErrorCode", "");
            boolean authRequired = "AUTH_REQUIRED".equals(errorCode);
            prefs.edit()
                .putString("stageRevision", revision)
                .putLong("stagedSize", bytes.length)
                .putLong("uploadedBytes", 0)
                .putLong("totalBytes", bytes.length)
                .putBoolean("dirty", true)
                .putBoolean("contentDirty", false)
                .putString("state", authRequired ? "AUTH_REQUIRED" : "STAGED")
                .putString("lastErrorCode", authRequired ? errorCode : "")
                .apply();
            JSObject result = new JSObject();
            result.put("staged", true);
            result.put("revision", revision);
            result.put("sha256", sha256(bytes));
            result.put("sizeBytes", bytes.length);
            call.resolve(result);
        } catch (JSONException error) {
            call.reject("INVALID_ENVELOPE", "Encrypted backup format is invalid");
        } catch (Exception error) {
            call.reject("STORAGE_FULL", "Encrypted backup could not be staged");
        }
    }

    @PluginMethod
    public void backupNow(PluginCall call) {
        SharedPreferences prefs = DriveBackupStorage.preferences(getContext());
        if (!prefs.getBoolean("connected", false)) {
            call.reject("AUTH_REQUIRED", "Connect Google Drive before backing up");
            return;
        }
        File staged = DriveBackupStorage.stagedFile(getContext());
        if (!staged.isFile() || staged.length() <= 0) {
            call.reject("NO_SNAPSHOT", "Create an encrypted snapshot first");
            return;
        }
        try {
            BackupWorkScheduler.enqueueNow(
                getContext(),
                prefs.getString("networkPolicy", DEFAULT_NETWORK)
            );
            DriveBackupStorage.setStatus(getContext(), "QUEUED", null);
            prefs.edit()
                .putLong("lastAttemptAt", System.currentTimeMillis())
                .putLong("uploadedBytes", 0)
                .putLong("totalBytes", staged.length())
                .apply();
            JSObject result = new JSObject();
            result.put("queued", true);
            result.put("workId", BackupWorkScheduler.UNIQUE_NOW);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("WORK_SCHEDULING_FAILED", "Cloud upload could not be queued");
        }
    }

    @PluginMethod
    public void listBackups(PluginCall call) {
        startAuthorization(call, "listResult");
    }

    @ActivityCallback
    private void listResult(PluginCall call, ActivityResult result) {
        runAuthorized(call, result, false);
    }

    @PluginMethod
    public void downloadBackup(PluginCall call) {
        String fileId = call.getString("fileId", null);
        if (fileId == null || !fileId.matches("[A-Za-z0-9_-]{1,256}")) {
            call.reject("INVALID_FILE_ID", "Backup selection is invalid");
            return;
        }
        startAuthorization(call, "downloadResult");
    }

    @ActivityCallback
    private void downloadResult(PluginCall call, ActivityResult result) {
        runAuthorized(call, result, true);
    }

    @PluginMethod
    public void deleteDownloadedBackup(PluginCall call) {
        String name = call.getString("name", null);
        if (name == null || !name.matches("restore-[0-9a-fA-F-]{36}\\.icbackup")) {
            call.reject("INVALID_PATH", "Temporary backup path is invalid");
            return;
        }
        File file = new File(new File(getContext().getCacheDir(), "drive-backup"), name);
        boolean deleted = file.isFile() && file.delete();
        JSObject result = new JSObject();
        result.put("deleted", deleted);
        call.resolve(result);
    }

    private void runAuthorized(PluginCall call, ActivityResult result, boolean download) {
        if (call == null) return;
        String token = tokenFrom(result);
        if (token == null) {
            rejectAuth(call, errorFrom(result));
            return;
        }
        if (io == null) {
            call.reject("INTERNAL", "Cloud backup is unavailable");
            return;
        }
        final String accessToken = token;
        io.execute(() -> {
            try {
                if (!DriveBackupStorage.preferences(getContext()).getBoolean("connected", false)) {
                    call.reject("AUTH_REQUIRED", "Google Drive is disconnected");
                    return;
                }
                if (download) {
                    String fileId = call.getString("fileId", null);
                    File file = BackupDriveApi.download(getContext(), accessToken, fileId);
                    JSObject response = new JSObject();
                    response.put("name", file.getName());
                    response.put("sizeBytes", file.length());
                    response.put("sha256", BackupDriveApi.sha256(file));
                    response.put("path", file.getName());
                    call.resolve(response);
                } else {
                    JSObject response = new JSObject();
                    response.put("backups", BackupDriveApi.list(accessToken));
                    call.resolve(response);
                }
            } catch (BackupDriveApi.ApiException error) {
                call.reject(error.code, publicMessage(error.code));
            } catch (Exception error) {
                call.reject("DRIVE_API_ERROR", "Google Drive could not complete the request");
            }
        });
    }

    private void startAuthorization(PluginCall call, String callback) {
        if (getActivity() == null) {
            call.reject("AUTH_UNAVAILABLE", "Google authorization is unavailable");
            return;
        }
        Intent intent = new Intent(getContext(), DriveAuthorizationActivity.class);
        startActivityForResult(call, intent, callback);
    }

    private static String tokenFrom(ActivityResult result) {
        if (result == null || result.getResultCode() != android.app.Activity.RESULT_OK ||
            result.getData() == null) return null;
        return result.getData().getStringExtra(DriveAuthorizationActivity.EXTRA_TOKEN);
    }

    private static String errorFrom(ActivityResult result) {
        if (result == null || result.getData() == null) return "AUTH_UNAVAILABLE";
        String code = result.getData().getStringExtra(DriveAuthorizationActivity.EXTRA_ERROR);
        return code == null ? "AUTH_UNAVAILABLE" : code;
    }

    private static void rejectAuth(PluginCall call, String code) {
        if ("USER_CANCELLED".equals(code)) {
            call.reject(code, "Google Drive authorization was cancelled");
        } else {
            call.reject(code, "Google Drive authorization is required");
        }
    }

    private static boolean isFrequency(String value) {
        return "never".equals(value) || "daily".equals(value) ||
            "weekly".equals(value) || "monthly".equals(value);
    }

    private static boolean isNetworkPolicy(String value) {
        return "connected".equals(value) || "unmetered".equals(value);
    }

    private static String publicMessage(String code) {
        if ("AUTH_REQUIRED".equals(code)) return "Reconnect Google Drive to continue";
        if ("NOT_FOUND".equals(code)) return "Cloud backup no longer exists";
        if ("SIZE_LIMIT".equals(code)) return "Cloud backup exceeds the size limit";
        if ("DRIVE_RETRY".equals(code)) return "Google Drive is temporarily unavailable";
        return "Google Drive could not complete the request";
    }

    private static String sha256(byte[] value) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(value);
        return Base64.encodeToString(hash, Base64.NO_WRAP);
    }
}
