package com.oceanmaster0.interestcalculator;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Minimal FLAG_SECURE bridge.
 *
 * Blocks screenshots / screen recording and keeps the app content out of
 * the Recent-apps thumbnail. A tiny custom plugin is used because the
 * community privacy-screen plugin has no Capacitor 7 release.
 *
 * Plugin methods run on Capacitor's background "CapacitorPlugins" handler
 * thread, so every Window mutation must be posted to the UI thread.
 * Calling getWindow().addFlags() directly crashed the app on Android 8+
 * with CalledFromWrongThreadException.
 */
@CapacitorPlugin(name = "PrivacyScreen")
public class PrivacyScreenPlugin extends Plugin {

    @PluginMethod
    public void enable(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            activity.setPrivacyScreen(true);
            call.resolve();
        });
    }

    @PluginMethod
    public void disable(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            activity.setPrivacyScreen(false);
            call.resolve();
        });
    }

    @PluginMethod
    public void isEnabled(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity == null) {
            JSObject result = new JSObject();
            result.put("enabled", false);
            call.resolve(result);
            return;
        }
        activity.runOnUiThread(() -> {
            JSObject result = new JSObject();
            result.put("enabled", activity.isPrivacyScreenEnabled());
            call.resolve(result);
        });
    }
}
