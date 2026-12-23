package com.oceanmaster0.interestcalculator;

/**
 * Associates cancellation with the timeout belonging to one OCR request.
 * A late callback must not clear a newer request's timeout.
 */
final class OcrTimeoutRegistry {
    private Runnable current;

    synchronized void set(Runnable timeout) {
        current = timeout;
    }

    synchronized boolean clearIfCurrent(Runnable timeout) {
        if (timeout == null || current != timeout) return false;
        current = null;
        return true;
    }

    synchronized void clear() {
        current = null;
    }
}
