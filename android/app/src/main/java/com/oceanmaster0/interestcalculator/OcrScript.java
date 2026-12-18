package com.oceanmaster0.interestcalculator;

/**
 * Decides when the Latin OCR pass is not enough.
 *
 * Pure Java so the rule can be unit-tested without ML Kit. The plugin still
 * runs Latin first: an English screenshot that already has readable text stays
 * on the proven model. A blank, garbled, or Devanagari result asks for the
 * bundled Devanagari recognizer.
 */
public final class OcrScript {

    private OcrScript() {}

    public static boolean needsDevanagari(String latinText) {
        if (latinText == null) return true;
        String text = latinText.trim();
        if (text.length() < 12) return true;
        if (devanagariLetters(text) > 0) return true;
        return latinLetters(text) < 8;
    }

    /**
     * Prefer the Devanagari pass only when it actually read Devanagari letters
     * the Latin pass missed. Equal or Latin-only text stays on the Latin pass.
     */
    public static String choose(String latin, String devanagari) {
        String lat = latin == null ? "" : latin;
        String dev = devanagari == null ? "" : devanagari;
        if (dev.trim().length() == 0) return lat;
        if (lat.trim().length() == 0) return dev;
        if (devanagariLetters(dev) > devanagariLetters(lat)) return dev;
        return lat;
    }

    public static int devanagariLetters(String text) {
        if (text == null) return 0;
        int count = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '\u0900' && c <= '\u097F' && !isDevanagariDigit(c)) count++;
        }
        return count;
    }

    static int latinLetters(String text) {
        if (text == null) return 0;
        int count = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) count++;
        }
        return count;
    }

    private static boolean isDevanagariDigit(char c) {
        return c >= '\u0966' && c <= '\u096F';
    }
}
