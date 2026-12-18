package com.oceanmaster0.interestcalculator;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

/**
 * Script-selection rules. These do not load ML Kit.
 */
public class OcrScriptTest {

    @Test
    public void blankOrShortLatinTextNeedsDevanagari() {
        assertTrue(OcrScript.needsDevanagari(null));
        assertTrue(OcrScript.needsDevanagari(""));
        assertTrue(OcrScript.needsDevanagari("   "));
        assertTrue(OcrScript.needsDevanagari("Rs 10"));
    }

    @Test
    public void englishPaymentTextStaysOnLatin() {
        String text = "PhonePe\nPaid to ABC Restaurant\nRs 586.00\n10 Dec 2026";
        assertFalse(OcrScript.needsDevanagari(text));
    }

    @Test
    public void devanagariLettersTriggerASecondPass() {
        String text = "PhonePe\n\u092D\u0941\u0917\u0924\u093E\u0928 \u0938\u092B\u0932\nRs 586.00";
        assertTrue(OcrScript.needsDevanagari(text));
    }

    @Test
    public void garbledLatinWithAlmostNoLettersNeedsDevanagari() {
        assertTrue(OcrScript.needsDevanagari("### 12 .. 90 ?? !!"));
    }

    @Test
    public void chooseKeepsLatinWhenDevanagariPassAddsNoLetters() {
        String latin = "Paid to ABC Restaurant\nRs 586.00";
        String devanagari = "Paid to ABC Restaurant Rs 586";
        assertEquals(latin, OcrScript.choose(latin, devanagari));
    }

    @Test
    public void choosePrefersThePassThatReadDevanagari() {
        String latin = "586";
        String devanagari = "\u0930\u093E\u0915\u0947\u0936 \u0938\u094D\u091F\u094B\u0930 \u0915\u094B \u092D\u0941\u0917\u0924\u093E\u0928\n586";
        assertEquals(devanagari, OcrScript.choose(latin, devanagari));
    }

    @Test
    public void chooseUsesDevanagariWhenLatinIsEmpty() {
        String devanagari = "\u092D\u0941\u0917\u0924\u093E\u0928 \u0938\u092B\u0932";
        assertEquals(devanagari, OcrScript.choose("", devanagari));
        assertEquals("Paid to ABC", OcrScript.choose("Paid to ABC", "  "));
    }
}
