package com.oceanmaster0.interestcalculator;

/**
 * Small lifecycle state holder so authorization recreation decisions can be
 * tested without starting Google Play Services.
 */
final class DriveAuthorizationState {
    private boolean awaitingResolution;

    DriveAuthorizationState(boolean awaitingResolution) {
        this.awaitingResolution = awaitingResolution;
    }

    boolean shouldStartAuthorization() {
        return !awaitingResolution;
    }

    boolean isAwaitingResolution() {
        return awaitingResolution;
    }

    void beginResolution() {
        awaitingResolution = true;
    }

    void finishResolution() {
        awaitingResolution = false;
    }
}
