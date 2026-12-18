package com.oceanmaster0.interestcalculator;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.File;

final class DriveBackupStorage {
    private DriveBackupStorage() {}

    static File backupDirectory(Context context) {
        return new File(context.getFilesDir(), "drive-backup");
    }

    static File stagedFile(Context context) {
        return new File(backupDirectory(context), "staged.icbackup");
    }

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences(BackupWorkScheduler.PREFS, Context.MODE_PRIVATE);
    }

    static void setStatus(Context context, String state, String errorCode) {
        SharedPreferences.Editor edit = preferences(context).edit()
            .putString("state", state);
        if (errorCode == null || errorCode.isEmpty()) {
            edit.putString("lastErrorCode", "");
        } else {
            edit.putString("lastErrorCode", errorCode);
        }
        edit.apply();
    }
}
