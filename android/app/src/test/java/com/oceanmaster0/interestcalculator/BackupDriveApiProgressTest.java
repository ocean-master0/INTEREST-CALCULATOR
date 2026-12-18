package com.oceanmaster0.interestcalculator;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

public final class BackupDriveApiProgressTest {
    @Test
    public void copyUploadReportsEncryptedBytesAndCompletesAtTotal() throws Exception {
        byte[] encryptedBytes = new byte[] {3, 1, 4, 1, 5};
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        List<Long> uploadedCounts = new ArrayList<>();

        BackupDriveApi.copyUpload(
            new ByteArrayInputStream(encryptedBytes),
            output,
            encryptedBytes.length,
            (uploaded, total) -> {
                assertEquals(encryptedBytes.length, total);
                uploadedCounts.add(uploaded);
            }
        );

        assertArrayEquals(encryptedBytes, output.toByteArray());
        assertEquals(Long.valueOf(0), uploadedCounts.get(0));
        assertEquals(Long.valueOf(encryptedBytes.length),
            uploadedCounts.get(uploadedCounts.size() - 1));
    }

    @Test(expected = IOException.class)
    public void copyUploadRejectsAStreamWhoseSizeChanges() throws Exception {
        BackupDriveApi.copyUpload(
            new ByteArrayInputStream(new byte[] {1, 2}),
            new ByteArrayOutputStream(),
            3,
            null
        );
    }
}
