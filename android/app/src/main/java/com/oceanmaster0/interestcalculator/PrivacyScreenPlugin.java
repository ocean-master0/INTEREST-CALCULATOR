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
 */
@CapacitorPlugin(name = "PrivacyScreen")
public class PrivacyScreenPlugin extends Plugin {

    @PluginMethod
    public void enable(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity != null) {
            activity.setPrivacyScreen(true);
        }
        call.resolve();
    }

    @PluginMethod
    public void disable(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        if (activity != null) {
            activity.setPrivacyScreen(false);
        }
        call.resolve();
    }

    @PluginMethod
    public void isEnabled(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        JSObject result = new JSObject();
        result.put("enabled", activity != null && activity.isPrivacyScreenEnabled());
        call.resolve(result);
    }
}
