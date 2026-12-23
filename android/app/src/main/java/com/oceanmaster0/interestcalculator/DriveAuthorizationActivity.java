package com.oceanmaster0.interestcalculator;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;

import java.util.Arrays;

/**
 * Keeps Google consent/token handling native. The access token is returned
 * only to the native Capacitor plugin and is never exposed to JavaScript.
 */
public final class DriveAuthorizationActivity extends Activity {
    public static final String EXTRA_TOKEN = "drive_access_token";
    public static final String EXTRA_ERROR = "drive_auth_error";
    private static final int REQUEST_AUTHORIZATION = 7312;
    private static final String STATE_AWAITING_RESOLUTION = "awaiting_authorization_resolution";
    private static final String DRIVE_APPDATA_SCOPE =
        "https://www.googleapis.com/auth/drive.appdata";
    private static final String USERINFO_EMAIL_SCOPE =
        "https://www.googleapis.com/auth/userinfo.email";
    private DriveAuthorizationState authorizationState;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        authorizationState = new DriveAuthorizationState(
            state != null && state.getBoolean(STATE_AWAITING_RESOLUTION, false)
        );
        if (authorizationState.shouldStartAuthorization()) authorize();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        outState.putBoolean(
            STATE_AWAITING_RESOLUTION,
            authorizationState != null && authorizationState.isAwaitingResolution()
        );
        super.onSaveInstanceState(outState);
    }

    private void authorize() {
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Arrays.asList(
                new Scope(DRIVE_APPDATA_SCOPE),
                new Scope(USERINFO_EMAIL_SCOPE)
            ))
            .build();
        Identity.getAuthorizationClient(this).authorize(request)
            .addOnSuccessListener(this, this::handleAuthorization)
            .addOnFailureListener(this, error -> finishWithError("AUTH_UNAVAILABLE"));
    }

    private void handleAuthorization(AuthorizationResult result) {
        if (result == null) {
            finishWithError("AUTH_UNAVAILABLE");
            return;
        }
        if (result.hasResolution()) {
            try {
                authorizationState.beginResolution();
                startIntentSenderForResult(
                    result.getPendingIntent().getIntentSender(),
                    REQUEST_AUTHORIZATION,
                    null,
                    0,
                    0,
                    0
                );
            } catch (Exception error) {
                finishWithError("AUTH_UNAVAILABLE");
            }
            return;
        }
        finishWithToken(result.getAccessToken());
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_AUTHORIZATION) return;
        authorizationState.finishResolution();
        if (resultCode != RESULT_OK || data == null) {
            finishWithError("USER_CANCELLED");
            return;
        }
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(this)
                .getAuthorizationResultFromIntent(data);
            finishWithToken(result == null ? null : result.getAccessToken());
        } catch (Exception error) {
            finishWithError("AUTH_UNAVAILABLE");
        }
    }

    private void finishWithToken(String token) {
        authorizationState.finishResolution();
        if (token == null || token.isEmpty()) {
            finishWithError("AUTH_REQUIRED");
            return;
        }
        Intent result = new Intent();
        result.putExtra(EXTRA_TOKEN, token);
        setResult(RESULT_OK, result);
        finish();
    }

    private void finishWithError(String code) {
        if (authorizationState != null) authorizationState.finishResolution();
        Intent result = new Intent();
        result.putExtra(EXTRA_ERROR, code);
        setResult(RESULT_CANCELED, result);
        finish();
    }
}
