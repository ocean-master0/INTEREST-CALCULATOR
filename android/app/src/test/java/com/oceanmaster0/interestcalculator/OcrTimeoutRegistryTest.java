package com.oceanmaster0.interestcalculator;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class OcrTimeoutRegistryTest {
    @Test
    public void lateRequestCannotClearTheNextRequestsTimeout() {
        OcrTimeoutRegistry registry = new OcrTimeoutRegistry();
        Runnable firstTimeout = new Runnable() {
            @Override
            public void run() {}
        };
        Runnable secondTimeout = new Runnable() {
            @Override
            public void run() {}
        };

        registry.set(firstTimeout);
        registry.set(secondTimeout);

        assertFalse(registry.clearIfCurrent(firstTimeout));
        assertTrue(registry.clearIfCurrent(secondTimeout));
    }

    @Test
    public void clearRemovesCurrentTimeoutAndIsIdempotent() {
        OcrTimeoutRegistry registry = new OcrTimeoutRegistry();
        Runnable timeout = new Runnable() {
            @Override
            public void run() {}
        };

        registry.set(timeout);
        registry.clear();

        assertFalse(registry.clearIfCurrent(timeout));
        assertFalse(registry.clearIfCurrent(null));
    }
}
