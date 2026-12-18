package com.oceanmaster0.interestcalculator;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONObject;

import java.io.File;
import java.util.Collections;
import java.util.concurrent.TimeUnit;

/**
 * Background worker handles only the already encrypted staging file. It has
 * no dependency on the WebView, local vault, receipt files, or backup key.
 */
public final class DriveBackupWorker extends Worker {
    private static final String DRIVE_APPDATA_SCOPE =
        "https://www.googleapis.com/auth/drive.appdata";

    public DriveBackupWorker(Context context, WorkerParameters parameters) {
        super(context, parameters);
    }

    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences(
            BackupWorkScheduler.PREFS,
            Context.MODE_PRIVATE
        );
        if (!prefs.getBoolean("connected", false)) return Result.failure();

        File staged = DriveBackupStorage.stagedFile(context);
        if (!staged.isFile() || staged.length() <= 0 ||
            staged.length() > BackupDriveApi.MAX_FILE_BYTES) {
            clearUploadProgress(prefs);
            DriveBackupStorage.setStatus(context, "NO_SNAPSHOT", "NO_SNAPSHOT");
            return Result.failure();
        }
        if (prefs.getBoolean("contentDirty", false)) {
            if (!"AUTH_REQUIRED".equals(prefs.getString("lastErrorCode", ""))) {
                DriveBackupStorage.setStatus(context, "DIRTY", null);
            }
            return Result.success();
        }

        String revision = prefs.getString("stageRevision", "");
        long uploadSize = staged.length();
        prefs.edit()
            .putLong("lastAttemptAt", System.currentTimeMillis())
            .putLong("uploadedBytes", 0)
            .putLong("totalBytes", uploadSize)
            .apply();
        DriveBackupStorage.setStatus(context, "UPLOADING", null);
        String token = null;
        try {
            AuthorizationRequest request = AuthorizationRequest.builder()
                .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_APPDATA_SCOPE)))
                .build();
            AuthorizationResult auth = Tasks.await(
                Identity.getAuthorizationClient(context).authorize(request),
                30,
                TimeUnit.SECONDS
            );
            if (auth == null || auth.hasResolution() ||
                auth.getAccessToken() == null || auth.getAccessToken().isEmpty()) {
                clearUploadProgress(prefs);
                DriveBackupStorage.setStatus(context, "AUTH_REQUIRED", "AUTH_REQUIRED");
                return Result.failure();
            }
            token = auth.getAccessToken();
            if (!prefs.getBoolean("connected", false)) return Result.failure();

            final long[] lastProgressWriteAt = {0};
            JSONObject uploaded = BackupDriveApi.upload(token, staged, (sent, total) -> {
                long now = android.os.SystemClock.elapsedRealtime();
                if (sent == 0 || sent >= total || now - lastProgressWriteAt[0] >= 200) {
                    prefs.edit()
                        .putLong("uploadedBytes", sent)
                        .putLong("totalBytes", total)
                        .apply();
                    lastProgressWriteAt[0] = now;
                }
            });
            if (!prefs.getBoolean("connected", false)) return Result.failure();
            String driveId = uploaded.optString("id", "");
            if (driveId.isEmpty()) {
                DriveBackupStorage.setStatus(context, "FAILED", "DRIVE_API_ERROR");
                return Result.failure();
            }
            long now = System.currentTimeMillis();
            String latestRevision = prefs.getString("stageRevision", "");
            boolean newerStageExists = !revision.equals(latestRevision);
            boolean contentDirty = prefs.getBoolean("contentDirty", false);
            SharedPreferences.Editor edit = prefs.edit()
                .putString("state", contentDirty ? "DIRTY" : (newerStageExists ? "QUEUED" : "SUCCESS"))
                .putString("lastErrorCode", "")
                .putLong("lastSuccessAt", now)
                .putString("driveFileId", driveId)
                .putString("uploadedRevision", revision)
                .putBoolean("dirty", newerStageExists || contentDirty)
                .putLong("lastUploadedSize", uploadSize)
                .putLong("uploadedBytes", uploadSize)
                .putLong("totalBytes", uploadSize);
            edit.apply();
            if (newerStageExists && !contentDirty) return Result.retry();
            return Result.success();
        } catch (BackupDriveApi.ApiException error) {
            if ("AUTH_REQUIRED".equals(error.code)) {
                clearUploadProgress(prefs);
                DriveBackupStorage.setStatus(context, "AUTH_REQUIRED", error.code);
                return Result.failure();
            }
            if (error.retryable) {
                DriveBackupStorage.setStatus(context, "RETRYING", error.code);
                return Result.retry();
            }
            clearUploadProgress(prefs);
            DriveBackupStorage.setStatus(context, "FAILED", error.code);
            return Result.failure();
        } catch (Exception error) {
            DriveBackupStorage.setStatus(context, "RETRYING", "NETWORK_OR_AUTH_ERROR");
            return Result.retry();
        } finally {
            // The token is short-lived and is never persisted or passed via
            // WorkManager input/output data.
            token = null;
        }
    }

    private static void clearUploadProgress(SharedPreferences prefs) {
        prefs.edit()
            .putLong("uploadedBytes", 0)
            .putLong("totalBytes", 0)
            .apply();
    }
}
