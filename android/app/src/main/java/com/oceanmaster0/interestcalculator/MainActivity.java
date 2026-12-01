package com.oceanmaster0.interestcalculator;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PrivacyScreenPlugin.class);
        super.onCreate(savedInstanceState);
        // Default on; the web layer turns it off if the user disabled it.
        setPrivacyScreen(true);
    }

    public void setPrivacyScreen(boolean enabled) {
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
}
