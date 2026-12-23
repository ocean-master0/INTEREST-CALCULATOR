package com.oceanmaster0.interestcalculator;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class UpdateAssetNameTest {
    private static final String HASH =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    @Test
    public void assetNameIsBoundToVersionAndDigest() {
        String asset = UpdateAssetName.forManifest(23, HASH);

        assertEquals("interest-calculator-23-" + HASH + ".apk", asset);
        assertTrue(UpdateAssetName.matchesManifest(asset, 23, HASH));
        assertFalse(UpdateAssetName.matchesManifest(asset, 24, HASH));
        assertFalse(UpdateAssetName.matchesManifest(asset, 23, HASH.substring(1) + "0"));
    }

    @Test
    public void invalidVersionOrDigestCannotFormAnAssetName() {
        assertNull(UpdateAssetName.forManifest(0, HASH));
        assertNull(UpdateAssetName.forManifest(1, "../" + HASH));
    }
}
