package com.oceanmaster0.interestcalculator;

import android.content.Context;

import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

final class BackupWorkScheduler {
    static final String PREFS = "ic_drive_backup_v2";
    static final String UNIQUE_PERIODIC = "ic-drive-backup-periodic";
    static final String UNIQUE_NOW = "ic-drive-backup-now";

    private BackupWorkScheduler() {}

    static void configure(Context context, String frequency, String networkPolicy) {
        WorkManager manager = WorkManager.getInstance(context);
        manager.cancelUniqueWork(UNIQUE_NOW);
        if ("never".equals(frequency)) {
            manager.cancelUniqueWork(UNIQUE_PERIODIC);
            return;
        }
        long intervalDays;
        if ("daily".equals(frequency)) intervalDays = 1;
        else if ("weekly".equals(frequency)) intervalDays = 7;
        else if ("monthly".equals(frequency)) intervalDays = 30;
        else throw new IllegalArgumentException("Invalid backup frequency");

        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(
            DriveBackupWorker.class,
            intervalDays,
            TimeUnit.DAYS
        ).setConstraints(constraints(networkPolicy))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        manager.enqueueUniquePeriodicWork(
            UNIQUE_PERIODIC,
            ExistingPeriodicWorkPolicy.REPLACE,
            request
        );
    }

    static void enqueueNow(Context context, String networkPolicy) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(DriveBackupWorker.class)
            .setConstraints(constraints(networkPolicy))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(
            UNIQUE_NOW,
            ExistingWorkPolicy.REPLACE,
            request
        );
    }

    static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_PERIODIC);
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_NOW);
    }

    static Constraints constraints(String networkPolicy) {
        NetworkType type = "unmetered".equals(networkPolicy)
            ? NetworkType.UNMETERED
            : NetworkType.CONNECTED;
        return new Constraints.Builder()
            .setRequiredNetworkType(type)
            .build();
    }
}
