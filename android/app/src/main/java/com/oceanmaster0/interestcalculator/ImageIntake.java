package com.oceanmaster0.interestcalculator;

import android.content.ContentResolver;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.net.Uri;
import android.util.Base64;

import androidx.exifinterface.media.ExifInterface;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.UUID;

/**
 * Copies a shared/picked image into app cache, validates it, normalizes the
 * longest edge to <= 1600 px, applies EXIF orientation, hashes the normalized
 * JPEG and builds a small data-URL preview.
 *
 * Package-private and Android-only. All failures use stable error codes; no
 * raw exception text ever leaves this class.
 */
final class ImageIntake {

    static final long MAX_INPUT_BYTES = 15L * 1024 * 1024;
    static final long MAX_PIXELS = 40000000L;
    static final int MAX_DIMENSION = 12000;
    static final int MAX_LONG_EDGE = 1600;
    static final int PREVIEW_LONG_EDGE = 720;

    private static final int BUFFER_SIZE = 32 * 1024;
    private static final int JPEG_QUALITY = 85;
    private static final int FALLBACK_QUALITY = 70;
    private static final int PREVIEW_QUALITY = 70;
    private static final long MAX_NORMALIZED_BYTES = 1536 * 1024;
    private static final int FALLBACK_LONG_EDGE = 1280;

    private ImageIntake() {}

    static final class Result {
        final String token;
        final File file;
        final String mime;
        final long sizeBytes;
        final int width;
        final int height;
        final String sha256;
        final String previewDataUrl;

        Result(String token, File file, String mime, long sizeBytes,
               int width, int height, String sha256, String previewDataUrl) {
            this.token = token;
            this.file = file;
            this.mime = mime;
            this.sizeBytes = sizeBytes;
            this.width = width;
            this.height = height;
            this.sha256 = sha256;
            this.previewDataUrl = previewDataUrl;
        }
    }

    static final class IntakeException extends Exception {
        final String code;

        IntakeException(String code) {
            super(code);
            this.code = code;
        }
    }

    static Result copyAndNormalize(Context ctx, Uri uri) throws IntakeException {
        if (ctx == null || uri == null) {
            throw new IntakeException("SHARE_EXPIRED");
        }

        ContentResolver resolver = ctx.getContentResolver();
        String mime = null;
        try {
            mime = resolver.getType(uri);
        } catch (Throwable ignored) {
            // Some providers return null / throw for odd URIs. Decoding below
            // still decides whether the image is usable.
        }
        if (mime != null && !mime.toLowerCase(Locale.US).startsWith("image/")) {
            throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
        }

        File tempDir = new File(ctx.getCacheDir(), "expenses/tmp");
        if (!tempDir.exists() && !tempDir.mkdirs()) {
            throw new IntakeException("TEMP_STORAGE_FULL");
        }
        if (!tempDir.isDirectory()) {
            throw new IntakeException("TEMP_STORAGE_FULL");
        }

        String uuid = UUID.randomUUID().toString();
        File temp = new File(tempDir, "tmp_" + uuid + ".bin");
        File normalized = new File(tempDir, "img_" + uuid + ".jpg");
        boolean success = false;
        try {
            InputStream in;
            try {
                in = resolver.openInputStream(uri);
            } catch (SecurityException e) {
                throw new IntakeException("SHARE_EXPIRED");
            } catch (FileNotFoundException e) {
                throw new IntakeException("SHARE_EXPIRED");
            }
            if (in == null) {
                throw new IntakeException("SHARE_EXPIRED");
            }

            copyBounded(in, temp);

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try {
                BitmapFactory.decodeFile(temp.getAbsolutePath(), bounds);
            } catch (Throwable ignored) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }
            int sourceWidth = bounds.outWidth;
            int sourceHeight = bounds.outHeight;
            if (sourceWidth <= 0 || sourceHeight <= 0 ||
                sourceWidth > MAX_DIMENSION || sourceHeight > MAX_DIMENSION ||
                (long) sourceWidth * (long) sourceHeight > MAX_PIXELS) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }

            int sample = 1;
            while ((sourceWidth / sample) > MAX_LONG_EDGE ||
                   (sourceHeight / sample) > MAX_LONG_EDGE) {
                sample *= 2;
            }

            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sample;
            options.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap decoded;
            try {
                decoded = BitmapFactory.decodeFile(temp.getAbsolutePath(), options);
            } catch (OutOfMemoryError e) {
                throw new IntakeException("OUT_OF_MEMORY");
            } catch (Throwable ignored) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }
            if (decoded == null) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }

            int orientation = ExifInterface.ORIENTATION_NORMAL;
            try {
                ExifInterface exif = new ExifInterface(temp.getAbsolutePath());
                orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL);
            } catch (Throwable ignored) {
                // Missing/corrupt EXIF is normal for screenshots.
            }

            Bitmap oriented;
            try {
                oriented = applyOrientation(decoded, orientation);
            } catch (OutOfMemoryError e) {
                safeRecycle(decoded);
                throw new IntakeException("OUT_OF_MEMORY");
            }
            if (oriented == null) {
                safeRecycle(decoded);
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }

            int width = oriented.getWidth();
            int height = oriented.getHeight();

            Bitmap scaled = null;
            try {
                writeJpeg(oriented, normalized, JPEG_QUALITY);
                if (normalized.length() > MAX_NORMALIZED_BYTES) {
                    int longEdge = Math.max(width, height);
                    if (longEdge > FALLBACK_LONG_EDGE) {
                        float ratio = (float) FALLBACK_LONG_EDGE / (float) longEdge;
                        int targetWidth = Math.max(1, Math.round(width * ratio));
                        int targetHeight = Math.max(1, Math.round(height * ratio));
                        try {
                            scaled = Bitmap.createScaledBitmap(
                                oriented, targetWidth, targetHeight, true);
                        } catch (OutOfMemoryError error) {
                            scaled = null;
                        }
                        if (scaled != null && scaled != oriented) {
                            writeJpeg(scaled, normalized, FALLBACK_QUALITY);
                            width = scaled.getWidth();
                            height = scaled.getHeight();
                        } else if (scaled == oriented) {
                            scaled = null;
                        }
                    } else {
                        writeJpeg(oriented, normalized, FALLBACK_QUALITY);
                    }
                }
            } catch (OutOfMemoryError error) {
                throw new IntakeException("OUT_OF_MEMORY");
            } finally {
                if (scaled != null && scaled != oriented) safeRecycle(scaled);
                safeRecycle(oriented);
                if (oriented != decoded) safeRecycle(decoded);
            }

            if (!normalized.isFile() || normalized.length() <= 0) {
                throw new IntakeException("TEMP_STORAGE_FULL");
            }

            String sha256;
            try {
                sha256 = sha256(normalized);
            } catch (IOException e) {
                throw new IntakeException("TEMP_STORAGE_FULL");
            }
            String preview;
            try {
                preview = previewBase64(normalized, PREVIEW_LONG_EDGE);
            } catch (OutOfMemoryError e) {
                throw new IntakeException("OUT_OF_MEMORY");
            } catch (IOException e) {
                throw new IntakeException("TEMP_STORAGE_FULL");
            }

            success = true;
            return new Result(
                normalized.getName(),
                normalized,
                "image/jpeg",
                normalized.length(),
                width,
                height,
                sha256,
                preview
            );
        } finally {
            // The unnormalized temp is never needed after this call.
            safeDelete(temp);
            if (!success) {
                safeDelete(normalized);
            }
        }
    }

    private static void copyBounded(InputStream in, File target) throws IntakeException {
        OutputStream out = null;
        try {
            out = new FileOutputStream(target);
            byte[] buffer = new byte[BUFFER_SIZE];
            long total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > MAX_INPUT_BYTES) {
                    throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
                }
                out.write(buffer, 0, read);
            }
            if (total == 0) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }
            out.flush();
        } catch (IntakeException e) {
            throw e;
        } catch (IOException e) {
            throw new IntakeException("TEMP_STORAGE_FULL");
        } finally {
            closeQuietly(in);
            closeQuietly(out);
        }
    }

    static String sha256(File file) throws IOException {
        InputStream in = null;
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            in = new FileInputStream(file);
            byte[] buffer = new byte[BUFFER_SIZE];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
            byte[] bytes = digest.digest();
            StringBuilder hex = new StringBuilder(bytes.length * 2);
            for (byte b : bytes) {
                int value = b & 0xff;
                if (value < 16) hex.append('0');
                hex.append(Integer.toHexString(value));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException("SHA-256 unavailable");
        } finally {
            closeQuietly(in);
        }
    }

    static String previewBase64(File file, int maxEdge) throws IOException {
        Bitmap bitmap = decodeScaled(file, maxEdge);
        if (bitmap == null) {
            throw new IOException("Preview decode failed");
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, PREVIEW_QUALITY, out)) {
                throw new IOException("Preview compression failed");
            }
            byte[] bytes = out.toByteArray();
            return "data:image/jpeg;base64," +
                Base64.encodeToString(bytes, Base64.NO_WRAP);
        } finally {
            safeRecycle(bitmap);
            try { out.close(); } catch (IOException ignored) {}
        }
    }

    private static Bitmap decodeScaled(File file, int maxEdge) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
        int width = bounds.outWidth;
        int height = bounds.outHeight;
        if (width <= 0 || height <= 0) return null;

        int sample = 1;
        int limit = Math.max(1, maxEdge);
        while ((width / sample) > limit || (height / sample) > limit) {
            sample *= 2;
        }

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        options.inPreferredConfig = Bitmap.Config.ARGB_8888;
        try {
            return BitmapFactory.decodeFile(file.getAbsolutePath(), options);
        } catch (OutOfMemoryError e) {
            throw e;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static Bitmap applyOrientation(Bitmap bitmap, int orientation) {
        Matrix matrix = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                matrix.setScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_180:
                matrix.setRotate(180f);
                break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                matrix.setScale(1f, -1f);
                break;
            case ExifInterface.ORIENTATION_TRANSPOSE:
                matrix.setRotate(90f);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_90:
                matrix.setRotate(90f);
                break;
            case ExifInterface.ORIENTATION_TRANSVERSE:
                matrix.setRotate(-90f);
                matrix.postScale(-1f, 1f);
                break;
            case ExifInterface.ORIENTATION_ROTATE_270:
                matrix.setRotate(-90f);
                break;
            default:
                return bitmap;
        }
        Bitmap rotated = Bitmap.createBitmap(bitmap, 0, 0,
            bitmap.getWidth(), bitmap.getHeight(), matrix, true);
        if (rotated != bitmap) {
            safeRecycle(bitmap);
        }
        return rotated;
    }

    static void safeDelete(File file) {
        if (file == null) return;
        try {
            if (file.exists()) file.delete();
        } catch (Throwable ignored) {
            // Best-effort cleanup.
        }
    }

    private static void safeRecycle(Bitmap bitmap) {
        if (bitmap == null || bitmap.isRecycled()) return;
        try { bitmap.recycle(); } catch (Throwable ignored) {}
    }

    private static void writeJpeg(Bitmap bitmap, File target, int quality)
            throws IntakeException {
        OutputStream out = null;
        try {
            out = new FileOutputStream(target);
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)) {
                throw new IntakeException("OCR_UNSUPPORTED_IMAGE");
            }
            out.flush();
        } catch (IntakeException e) {
            throw e;
        } catch (IOException e) {
            throw new IntakeException("TEMP_STORAGE_FULL");
        } finally {
            closeQuietly(out);
        }
    }

    private static void closeQuietly(InputStream in) {
        if (in == null) return;
        try { in.close(); } catch (IOException ignored) {}
    }

    private static void closeQuietly(OutputStream out) {
        if (out == null) return;
        try { out.close(); } catch (IOException ignored) {}
    }
}
