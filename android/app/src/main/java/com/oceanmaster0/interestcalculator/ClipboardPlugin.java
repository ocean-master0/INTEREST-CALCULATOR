package com.oceanmaster0.interestcalculator;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Small clipboard bridge used only for "clear after copy" on Android.
 *
 * navigator.clipboard is unreliable in a WebView when the app is not
 * focused, so the native ClipboardManager is used for both the copy and
 * the delayed clear. clearIfMatches() only wipes the clipboard when it
 * still contains the exact text this app copied, so a value copied in
 * another app is never destroyed.
 */
@CapacitorPlugin(name = "Clipboard")
public class ClipboardPlugin extends Plugin {

    private ClipboardManager clipboard() {
        return (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
    }

    @PluginMethod
    public void write(PluginCall call) {
        final String text = call.getString("text", "");
        if (getActivity() == null) {
            call.reject("App is not ready");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager manager = clipboard();
                if (manager != null) {
                    manager.setPrimaryClip(ClipData.newPlainText("", text));
                }
                call.resolve();
            } catch (Throwable error) {
                call.reject("Could not copy to clipboard");
            }
        });
    }

    @PluginMethod
    public void clearIfMatches(PluginCall call) {
        final String expected = call.getString("text", null);
        if (getActivity() == null) {
            call.reject("App is not ready");
            return;
        }
        getActivity().runOnUiThread(() -> {
            boolean cleared = false;
            try {
                ClipboardManager manager = clipboard();
                if (expected != null && expected.length() > 0 &&
                    manager != null && manager.hasPrimaryClip() && manager.getPrimaryClip() != null &&
                    manager.getPrimaryClip().getItemCount() > 0) {
                    CharSequence current = manager.getPrimaryClip()
                        .getItemAt(0)
                        .coerceToText(getContext());
                    if (current != null && expected.contentEquals(current)) {
                        manager.setPrimaryClip(ClipData.newPlainText("", ""));
                        cleared = true;
                    }
                }
            } catch (Throwable ignored) {
                // Android 10+ can restrict clipboard reads. Failing closed
                // (leaving the clipboard alone) is safer than wiping a value
                // the user copied in another app.
            }
            JSObject result = new JSObject();
            result.put("cleared", cleared);
            call.resolve(result);
        });
    }
}
