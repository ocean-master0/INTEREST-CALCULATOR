package com.oceanmaster0.interestcalculator;

import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "InterestCalculator";
    private static final String CRASH_FILE = "last-crash.txt";
    private static volatile boolean crashLoggerInstalled = false;

    // Screen-off is remembered natively and delivered when the activity
    // resumes. This guarantees the lock screen is shown even if the WebView
    // was paused while the display was off.
    private boolean screenOffPending = false;
    private boolean screenReceiverRegistered = false;

    // Phase 1B share intake. The intent (and its temporary URI grant) is
    // kept in memory only; if the process dies Android redelivers the
    // original share intent on the next launch.
    private volatile Intent pendingShareIntent;
    private volatile String pendingShareId;
    private final BroadcastReceiver screenOffReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                screenOffPending = true;
            }
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        installCrashLogger();
        try {
            registerPlugin(PrivacyScreenPlugin.class);
            registerPlugin(ClipboardPlugin.class);
            registerPlugin(ExpenseOcrPlugin.class);
            registerPlugin(DriveBackupPlugin.class);
            registerPlugin(AppUpdatePlugin.class);
            super.onCreate(savedInstanceState);
            // A share can launch the app from a cold start. Capture it after
            // the bridge exists so the pending queue is ready for JS.
            captureShareIntent(getIntent());
            registerScreenOffReceiver();
            // Default on; the web layer turns it off if the user disabled it.
            setPrivacyScreen(true);
        } catch (Throwable t) {
            // Never let a startup failure close the app silently. Show the
            // trace so it can be shared/screenshotted from an affected phone.
            reportStartupFailure(t);
        }
    }

    /*
     * Store only image share intents. Launcher/MAIN intents and text shares
     * are ignored so a normal app open never creates a phantom scan.
     */
    private void captureShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) &&
            !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }
        pendingShareIntent = intent;
        pendingShareId = UUID.randomUUID().toString();
    }

    public boolean hasPendingShareIntent() {
        return pendingShareIntent != null;
    }

    /*
     * Peek exists so ExpenseOcrPlugin can copy/normalize first and clear the
     * intent only after a successful copy (a failed read can be retried).
     */
    public Intent peekPendingShareIntent() {
        return pendingShareIntent;
    }

    public String peekPendingShareId() {
        return pendingShareId;
    }

    /*
     * The web layer acknowledges only the share it actually turned into a
     * draft. If another screenshot arrived in the meantime, its id differs
     * and the newer queue entry is kept.
     */
    public boolean consumePendingShareIntent(String shareId) {
        if (shareId == null || pendingShareId == null ||
            !shareId.equals(pendingShareId)) {
            return false;
        }
        pendingShareIntent = null;
        pendingShareId = null;
        // Do not let an activity recreation replay a share that JS already
        // turned into a draft.
        setIntent(new Intent());
        return true;
    }

    public void clearPendingShareIntent() {
        pendingShareIntent = null;
        pendingShareId = null;
        setIntent(new Intent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        // Keep getIntent() consistent, capture before BridgeActivity fans the
        // intent out to plugins (a plugin may notify JS immediately), then
        // let the bridge deliver handleOnNewIntent.
        if (intent != null) {
            setIntent(intent);
        }
        captureShareIntent(intent);
        super.onNewIntent(intent);
    }

    /*
     * Registered for the lifetime of the activity, not just while it is
     * started: pressing the power button pauses/stops the activity, and
     * unregistering in onStop could miss ACTION_SCREEN_OFF entirely.
     */
    private void registerScreenOffReceiver() {
        if (screenReceiverRegistered) return;
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // ACTION_SCREEN_OFF is a protected system broadcast, so an
                // exported receiver is safe here and is reliably delivered
                // by the system on Android 13+.
                registerReceiver(screenOffReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(screenOffReceiver, filter);
            }
            screenReceiverRegistered = true;
        } catch (Throwable first) {
            // Some vendor ROMs reject the flags overload. Fall back to the
            // legacy registration rather than losing screen-off locking.
            try {
                registerReceiver(screenOffReceiver, filter);
                screenReceiverRegistered = true;
            } catch (Throwable ignored) {
                Log.w(TAG, "Screen-off receiver could not be registered", ignored);
            }
        }
    }

    @Override
    public void onDestroy() {
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenOffReceiver);
            } catch (Throwable ignored) {
                // Already unregistered by the system.
            }
            screenReceiverRegistered = false;
        }
        super.onDestroy();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (screenOffPending) {
            screenOffPending = false;
            dispatchScreenOff();
        }
    }

    private void dispatchScreenOff() {
        try {
            if (getBridge() == null) return;
            final WebView webView = getBridge().getWebView();
            if (webView == null) return;
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('ic-screen-off'));", null);
                } catch (Throwable ignored) {
                    // The JS lock layer also has visibility/timeout fallbacks.
                }
            });
        } catch (Throwable ignored) {
            // Never let a lifecycle callback crash the app.
        }
    }

    public void setPrivacyScreen(final boolean enabled) {
        // Window flags may only be touched from the UI thread. Plugin calls
        // arrive on a background handler thread, so re-post defensively.
        if (Looper.myLooper() != Looper.getMainLooper()) {
            runOnUiThread(() -> setPrivacyScreen(enabled));
            return;
        }
        if (enabled) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
    }

    public boolean isPrivacyScreenEnabled() {
        return (getWindow().getAttributes().flags &
            WindowManager.LayoutParams.FLAG_SECURE) != 0;
    }

    private void installCrashLogger() {
        if (crashLoggerInstalled) {
            return;
        }
        crashLoggerInstalled = true;
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            writeCrashLog(buildCrashText(throwable));
            if (previous != null) {
                previous.uncaughtException(thread, throwable);
            }
        });
    }

    private void reportStartupFailure(Throwable t) {
        final String trace = buildCrashText(t);
        writeCrashLog(trace);
        try {
            new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("App could not start")
                .setMessage(shortTrace(trace))
                .setPositiveButton("Share details", (dialog, which) -> shareTrace(trace))
                .setNegativeButton("Close", (dialog, which) -> finish())
                .setCancelable(false)
                .show();
        } catch (Throwable dialogError) {
            Log.e(TAG, "Could not show startup error dialog", dialogError);
            finish();
        }
    }

    private void shareTrace(String trace) {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_SUBJECT, "Interest Calculator startup error");
            send.putExtra(Intent.EXTRA_TEXT, trace);
            startActivity(Intent.createChooser(send, "Share crash details"));
        } catch (Throwable ignored) {
            // Sharing is best-effort; the trace is also saved to last-crash.txt.
        }
    }

    private String buildCrashText(Throwable t) {
        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        t.printStackTrace(pw);
        pw.flush();

        String webView = "unknown";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PackageInfo info = WebView.getCurrentWebViewPackage();
                webView = info == null
                    ? "null (no WebView provider)"
                    : info.packageName + " " + info.versionName;
            }
        } catch (Throwable ignored) {
            webView = "unavailable";
        }

        String time = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date());
        return "Time: " + time + "\n" +
            "Device: " + Build.MANUFACTURER + " " + Build.MODEL + "\n" +
            "Android: " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")\n" +
            "WebView: " + webView + "\n\n" +
            sw.toString();
    }

    private String shortTrace(String trace) {
        if (trace.length() <= 3500) {
            return trace;
        }
        return trace.substring(0, 3500) +
            "\n\n... (full report saved to Android/data/" +
            getPackageName() + "/files/" + CRASH_FILE + ")";
    }

    private void writeCrashLog(String text) {
        Log.e(TAG, text);
        try {
            File dir = getExternalFilesDir(null);
            if (dir == null) {
                dir = getFilesDir();
            }
            File file = new File(dir, CRASH_FILE);
            try (FileOutputStream out = new FileOutputStream(file, false)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {
            // Logging must never crash the app.
        }
    }
}
