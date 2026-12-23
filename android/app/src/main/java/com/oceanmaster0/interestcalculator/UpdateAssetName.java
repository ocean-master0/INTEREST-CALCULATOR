package com.oceanmaster0.interestcalculator;

import java.util.Locale;
import java.util.regex.Pattern;

final class UpdateAssetName {
    private static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");

    private UpdateAssetName() {}

    static String forManifest(long versionCode, String sha256) {
        if (versionCode < 1 || sha256 == null) return null;
        String normalized = sha256.toLowerCase(Locale.ROOT);
        if (!SHA256.matcher(normalized).matches()) return null;
        return "interest-calculator-" + versionCode + "-" + normalized + ".apk";
    }

    static boolean matchesManifest(String assetName, long versionCode, String sha256) {
        String expected = forManifest(versionCode, sha256);
        return expected != null && expected.equals(assetName);
    }
}
