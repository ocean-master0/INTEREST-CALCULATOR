package com.oceanmaster0.interestcalculator;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class DriveAuthorizationStateTest {
    @Test
    public void recreatedActivityWaitsForAnOutstandingResolution() {
        DriveAuthorizationState first = new DriveAuthorizationState(false);
        assertTrue(first.shouldStartAuthorization());

        first.beginResolution();
        DriveAuthorizationState recreated = new DriveAuthorizationState(first.isAwaitingResolution());
        assertFalse(recreated.shouldStartAuthorization());
        assertTrue(recreated.isAwaitingResolution());

        recreated.finishResolution();
        assertFalse(recreated.isAwaitingResolution());
    }

    @Test
    public void recreationDuringInitialRequestRestartsAuthorization() {
        DriveAuthorizationState recreated = new DriveAuthorizationState(false);
        assertTrue(recreated.shouldStartAuthorization());
    }
}
