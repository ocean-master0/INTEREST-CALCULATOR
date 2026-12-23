package com.oceanmaster0.interestcalculator;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Native side of the receipt scanner.
 *
 * The plugin only copies, normalizes and recognises an image. It never saves
 * a transaction and never talks to the network. All paths returned to JS are
 * opaque file-name tokens validated against the plugin's private directories.
 */
@CapacitorPlugin(name = "ExpenseOcr")
public class ExpenseOcrPlugin extends Plugin {

    private static final long TEMP_MAX_AGE_MS = 24L * 60L * 60L * 1000L;
    private static final long OCR_TIMEOUT_MS = 20000L;
    private static final long MAX_ATTACHMENT_TOTAL_BYTES = 200L * 1024 * 1024;
    private static final int MAX_BACKUP_ATTACHMENT_BYTES = 10 * 1024 * 1024;
    private static final int MAX_PREVIEW_EDGE = 1600;
    private static final int DEFAULT_PREVIEW_EDGE = 720;

    private static final Pattern TEMP_TOKEN = Pattern.compile(
        "^img_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-" +
        "[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.jpg$"
    );
    private static final Pattern ATTACHMENT_NAME = Pattern.compile(
        "^att_[0-9a-f]{16}_[0-9]{10,16}\\.jpg$"
    );

    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicBoolean recognizing = new AtomicBoolean(false);
    private final OcrTimeoutRegistry ocrTimeouts = new OcrTimeoutRegistry();
    private volatile AtomicBoolean currentOcrRequest;

    private ExecutorService io;
    private TextRecognizer latinRecognizer;
    private TextRecognizer devanagariRecognizer;

    @Override
    public void load() {
        io = Executors.newSingleThreadExecutor();
        final android.content.Context context = getContext();
        if (context != null && io != null) {
            io.execute(new Runnable() {
                @Override
                public void run() {
                    cleanupOldTemp(context);
                }
            });
        }
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacksAndMessages(null);
        ocrTimeouts.clear();
        currentOcrRequest = null;
        if (latinRecognizer != null) {
            try { latinRecognizer.close(); } catch (Throwable ignored) {}
            latinRecognizer = null;
        }
        if (devanagariRecognizer != null) {
            try { devanagariRecognizer.close(); } catch (Throwable ignored) {}
            devanagariRecognizer = null;
        }
        if (io != null) {
            io.shutdownNow();
            io = null;
        }
        recognizing.set(false);
    }

    private void clearOcrTimeout(Runnable timeout) {
        if (timeout == null) return;
        main.removeCallbacks(timeout);
        ocrTimeouts.clearIfCurrent(timeout);
    }

    private void releaseRecognition(AtomicBoolean request) {
        if (request != null && currentOcrRequest == request) {
            currentOcrRequest = null;
            recognizing.set(false);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) &&
            !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }
        JSObject event = new JSObject();
        event.put("hasShare", true);
        notifyListeners("shareReceived", event);
    }

    @PluginMethod
    public void getPendingShare(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        JSObject result = new JSObject();
        boolean hasShare = activity != null && activity.hasPendingShareIntent();
        result.put("hasShare", hasShare);
        putNullable(result, "shareId",
            hasShare && activity != null ? activity.peekPendingShareId() : null);
        call.resolve(result);
    }

    @PluginMethod
    public void consumePendingShare(final PluginCall call) {
        final MainActivity activity = (MainActivity) getActivity();
        if (activity == null) {
            reject(call, "OCR_UNAVAILABLE", "Scanner is not ready");
            return;
        }
        final Intent intent = activity.peekPendingShareIntent();
        if (intent == null) {
            reject(call, "SHARE_EXPIRED", "Share the screenshot again");
            return;
        }
        final String shareId = activity.peekPendingShareId();

        final Uri uri = firstImageUri(intent);
        final int extraCount = countImageUris(intent);
        if (uri == null) {
            reject(call, "OCR_UNSUPPORTED_IMAGE", "Choose an image screenshot");
            return;
        }
        if (!ensureExecutor()) {
            reject(call, "OCR_UNAVAILABLE", "Scanner is not ready");
            return;
        }

        io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    final ImageIntake.Result result = ImageIntake.copyAndNormalize(
                        activity, uri);
                    main.post(new Runnable() {
                        @Override
                        public void run() {
                            // The queue is acknowledged only after JS stores
                            // the draft, so a failed draft write can retry.
                            resolveImage(call, result, extraCount, shareId);
                        }
                    });
                } catch (final ImageIntake.IntakeException error) {
                    rejectOnMain(call, error.code, messageFor(error.code));
                } catch (OutOfMemoryError error) {
                    rejectOnMain(call, "OUT_OF_MEMORY", messageFor("OUT_OF_MEMORY"));
                } catch (Throwable error) {
                    rejectOnMain(call, "OCR_UNSUPPORTED_IMAGE",
                        messageFor("OCR_UNSUPPORTED_IMAGE"));
                }
            }
        });
    }

    @PluginMethod
    public void pickImage(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("image/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
        try {
            startActivityForResult(call, intent, "pickerResult");
            return;
        } catch (ActivityNotFoundException error) {
            // Some Android 8 OEMs only expose GET_CONTENT.
        } catch (Throwable error) {
            reject(call, "OCR_UNAVAILABLE", "No gallery app is available");
            return;
        }

        Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
        fallback.addCategory(Intent.CATEGORY_OPENABLE);
        fallback.setType("image/*");
        fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
        try {
            startActivityForResult(call, fallback, "pickerResult");
        } catch (ActivityNotFoundException error) {
            reject(call, "OCR_UNAVAILABLE", "No gallery app is available");
        } catch (Throwable error) {
            reject(call, "OCR_UNAVAILABLE", "No gallery app is available");
        }
    }

    @PluginMethod
    public void ackPendingShare(PluginCall call) {
        MainActivity activity = (MainActivity) getActivity();
        boolean cleared = false;
        if (activity != null) {
            cleared = activity.consumePendingShareIntent(
                call.getString("shareId", null));
        }
        JSObject result = new JSObject();
        result.put("cleared", cleared);
        call.resolve(result);
    }

    @ActivityCallback
    private void pickerResult(final PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != android.app.Activity.RESULT_OK) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Intent data = result.getData();
        final Uri uri = data == null ? null : data.getData();
        if (uri == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        final android.content.Context context = getContext();
        if (context == null || !ensureExecutor()) {
            reject(call, "OCR_UNAVAILABLE", "Scanner is not ready");
            return;
        }
        io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    final ImageIntake.Result intake = ImageIntake.copyAndNormalize(
                        context, uri);
                    main.post(new Runnable() {
                        @Override
                        public void run() {
                            resolveImage(call, intake, 1, null);
                        }
                    });
                } catch (final ImageIntake.IntakeException error) {
                    rejectOnMain(call, error.code, messageFor(error.code));
                } catch (OutOfMemoryError error) {
                    rejectOnMain(call, "OUT_OF_MEMORY", messageFor("OUT_OF_MEMORY"));
                } catch (Throwable error) {
                    rejectOnMain(call, "OCR_UNSUPPORTED_IMAGE",
                        messageFor("OCR_UNSUPPORTED_IMAGE"));
                }
            }
        });
    }

    @PluginMethod
    public void recognize(final PluginCall call) {
        final String token = call.getString("token", null);
        final File file = resolveTemp(token);
        if (file == null) {
            reject(call, "SHARE_EXPIRED", "Scan another screenshot");
            return;
        }
        if (!ensureExecutor()) {
            reject(call, "OCR_UNAVAILABLE", "Scanner is not ready");
            return;
        }
        if (!recognizing.compareAndSet(false, true)) {
            reject(call, "OCR_UNAVAILABLE", "Recognition is already running");
            return;
        }

        final AtomicBoolean settled = new AtomicBoolean(false);
        currentOcrRequest = settled;
        final Runnable timeout = new Runnable() {
            @Override
            public void run() {
                ocrTimeouts.clearIfCurrent(this);
                if (settled.compareAndSet(false, true)) {
                    releaseRecognition(settled);
                    reject(call, "OCR_TIMEOUT", messageFor("OCR_TIMEOUT"));
                }
            }
        };
        ocrTimeouts.set(timeout);
        main.postDelayed(timeout, OCR_TIMEOUT_MS);

        io.execute(new Runnable() {
            @Override
            public void run() {
                Bitmap bitmap = null;
                try {
                    BitmapFactory.Options options = new BitmapFactory.Options();
                    options.inPreferredConfig = Bitmap.Config.ARGB_8888;
                    bitmap = BitmapFactory.decodeFile(file.getAbsolutePath(), options);
                } catch (OutOfMemoryError error) {
                    bitmap = null;
                } catch (Throwable ignored) {
                    bitmap = null;
                }
                if (bitmap == null) {
                    clearOcrTimeout(timeout);
                    releaseRecognition(settled);
                    if (settled.compareAndSet(false, true)) {
                        rejectOnMain(call, "OCR_UNSUPPORTED_IMAGE",
                            messageFor("OCR_UNSUPPORTED_IMAGE"));
                    }
                    return;
                }

                final Bitmap inputBitmap = bitmap;
                InputImage image = InputImage.fromBitmap(inputBitmap, 0);
                TextRecognizer client;
                try {
                    client = latinRecognizer();
                } catch (Throwable error) {
                    clearOcrTimeout(timeout);
                    releaseRecognition(settled);
                    safeRecycle(inputBitmap);
                    if (settled.compareAndSet(false, true)) {
                        rejectOnMain(call, "OCR_UNAVAILABLE",
                            messageFor("OCR_UNAVAILABLE"));
                    }
                    return;
                }

                client.process(image)
                    .addOnSuccessListener(new com.google.android.gms.tasks.OnSuccessListener<Text>() {
                        @Override
                        public void onSuccess(Text text) {
                            if (settled.get()) {
                                safeRecycle(inputBitmap);
                                return;
                            }
                            String latin = text == null ? "" : text.getText();
                            if (latin == null) latin = "";
                            if (OcrScript.needsDevanagari(latin) || !hasParsedAmount(latin)) {
                                runDevanagari(call, settled, inputBitmap, latin, timeout);
                            } else {
                                finishOcr(call, settled, inputBitmap, latin, "", null, timeout);
                            }
                        }
                    })
                    .addOnFailureListener(new com.google.android.gms.tasks.OnFailureListener() {
                        @Override
                        public void onFailure(Exception error) {
                            if (settled.get()) {
                                safeRecycle(inputBitmap);
                                return;
                            }
                            runDevanagari(call, settled, inputBitmap, "", timeout);
                        }
                    });
            }
        });
    }

    @PluginMethod
    public void saveAttachment(PluginCall call) {
        String token = call.getString("token", null);
        File temp = resolveTemp(token);
        if (temp == null) {
            reject(call, "SHARE_EXPIRED", "Scan another screenshot");
            return;
        }
        File dir = attachmentsDir();
        if (dir == null) {
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
            return;
        }

        String sha;
        try {
            sha = ImageIntake.sha256(temp);
        } catch (IOException error) {
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
            return;
        }
        String prefix = sha.substring(0, 16);
        File existing = findByPrefix(dir, prefix);
        if (existing != null) {
            ImageIntake.safeDelete(temp);
            JSObject result = attachmentResult(existing, sha, true);
            call.resolve(result);
            return;
        }

        long currentBytes = directorySize(dir);
        if (currentBytes + temp.length() > MAX_ATTACHMENT_TOTAL_BYTES) {
            reject(call, "ATTACHMENT_QUOTA", messageFor("ATTACHMENT_QUOTA"));
            return;
        }

        File target = new File(dir, "att_" + prefix + "_" +
            System.currentTimeMillis() + ".jpg");
        boolean moved = false;
        try {
            moved = temp.renameTo(target);
        } catch (Throwable ignored) {
            moved = false;
        }
        if (!moved) {
            try {
                copyFile(temp, target);
                ImageIntake.safeDelete(temp);
                moved = target.isFile() && target.length() > 0;
            } catch (IOException error) {
                ImageIntake.safeDelete(target);
                reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
                return;
            }
        }
        if (!moved) {
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
            return;
        }
        call.resolve(attachmentResult(target, sha, false));
    }

    @PluginMethod
    public void getTempPreview(PluginCall call) {
        File file = resolveTemp(call.getString("token", null));
        if (file == null) {
            reject(call, "SHARE_EXPIRED", "Scan another screenshot");
            return;
        }
        int maxEdge = call.getInt("maxEdge", MAX_PREVIEW_EDGE);
        if (maxEdge <= 0) maxEdge = MAX_PREVIEW_EDGE;
        if (maxEdge > MAX_PREVIEW_EDGE) maxEdge = MAX_PREVIEW_EDGE;
        try {
            JSObject result = new JSObject();
            result.put("previewDataUrl", ImageIntake.previewBase64(file, maxEdge));
            result.put("sizeBytes", file.length());
            call.resolve(result);
        } catch (OutOfMemoryError error) {
            reject(call, "OUT_OF_MEMORY", messageFor("OUT_OF_MEMORY"));
        } catch (IOException error) {
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
        }
    }

    @PluginMethod
    public void deleteTemp(PluginCall call) {
        String token = call.getString("token", null);
        File file = resolveTemp(token);
        boolean deleted = false;
        if (file != null) {
            deleted = file.delete();
        }
        JSObject result = new JSObject();
        result.put("deleted", deleted);
        call.resolve(result);
    }

    @PluginMethod
    public void deleteAttachment(PluginCall call) {
        File file = resolveAttachment(call.getString("attachmentId", null));
        boolean deleted = false;
        if (file != null) {
            deleted = file.delete();
        }
        JSObject result = new JSObject();
        result.put("deleted", deleted);
        call.resolve(result);
    }

    @PluginMethod
    public void getAttachmentPreview(PluginCall call) {
        File file = resolveAttachment(call.getString("attachmentId", null));
        if (file == null) {
            reject(call, "OCR_UNSUPPORTED_IMAGE", "Receipt is not available");
            return;
        }
        int maxEdge = call.getInt("maxEdge", DEFAULT_PREVIEW_EDGE);
        if (maxEdge <= 0) maxEdge = DEFAULT_PREVIEW_EDGE;
        if (maxEdge > MAX_PREVIEW_EDGE) maxEdge = MAX_PREVIEW_EDGE;
        try {
            String preview = ImageIntake.previewBase64(file, maxEdge);
            JSObject result = new JSObject();
            result.put("previewDataUrl", preview);
            result.put("sizeBytes", file.length());
            call.resolve(result);
        } catch (OutOfMemoryError error) {
            reject(call, "OUT_OF_MEMORY", messageFor("OUT_OF_MEMORY"));
        } catch (IOException error) {
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
        }
    }

    @PluginMethod
    public void getAttachmentForBackup(PluginCall call) {
        File file = resolveAttachment(call.getString("attachmentId", null));
        if (file == null || file.length() <= 0 ||
            file.length() > MAX_BACKUP_ATTACHMENT_BYTES) {
            reject(call, "BACKUP_ATTACHMENT_UNAVAILABLE", "Receipt is not available for backup");
            return;
        }
        try {
            byte[] bytes = readFile(file, MAX_BACKUP_ATTACHMENT_BYTES);
            if (!isJpeg(bytes)) {
                reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt image is invalid");
                return;
            }
            JSObject result = new JSObject();
            result.put("mimeType", "image/jpeg");
            result.put("sizeBytes", bytes.length);
            result.put("sha256", sha256(bytes));
            result.put("bytes", Base64.encodeToString(bytes, Base64.NO_WRAP));
            call.resolve(result);
        } catch (IOException error) {
            reject(call, "BACKUP_ATTACHMENT_UNAVAILABLE", "Receipt could not be read");
        } catch (OutOfMemoryError error) {
            reject(call, "BACKUP_ATTACHMENT_TOO_LARGE", "Receipt is too large for backup");
        }
    }

    @PluginMethod
    public void saveAttachmentFromBackup(PluginCall call) {
        String encoded = call.getString("bytes", null);
        String expectedSha = call.getString("sha256", null);
        Integer expectedSize = call.getInt("sizeBytes");
        if (encoded == null || expectedSha == null || expectedSize == null ||
            expectedSize <= 0 || expectedSize > MAX_BACKUP_ATTACHMENT_BYTES) {
            reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt data is invalid");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(encoded, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt data is invalid");
            return;
        }
        if (bytes.length != expectedSize) {
            reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt size does not match");
            return;
        }
        if (!isJpeg(bytes)) {
            reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt image is invalid");
            return;
        }
        String sha = sha256(bytes);
        if (!sha.equals(expectedSha)) {
            reject(call, "BACKUP_ATTACHMENT_INVALID", "Receipt integrity check failed");
            return;
        }
        File dir = attachmentsDir();
        if (dir == null || directorySize(dir) + bytes.length > MAX_ATTACHMENT_TOTAL_BYTES) {
            reject(call, "ATTACHMENT_QUOTA", messageFor("ATTACHMENT_QUOTA"));
            return;
        }
        String prefix = sha.substring(0, 16);
        File target = new File(dir, "att_" + prefix + "_" +
            System.currentTimeMillis() + ".jpg");
        try (FileOutputStream out = new FileOutputStream(target, false)) {
            out.write(bytes);
            out.flush();
            out.getFD().sync();
            call.resolve(attachmentResult(target, sha, false));
        } catch (IOException error) {
            ImageIntake.safeDelete(target);
            reject(call, "TEMP_STORAGE_FULL", messageFor("TEMP_STORAGE_FULL"));
        } catch (OutOfMemoryError error) {
            ImageIntake.safeDelete(target);
            reject(call, "BACKUP_ATTACHMENT_TOO_LARGE", "Receipt is too large for restore");
        }
    }

    @PluginMethod
    public void getStorageUsage(PluginCall call) {
        long attachments = directorySize(attachmentsDir());
        long temp = directorySize(tempDir());
        JSObject result = new JSObject();
        result.put("attachmentsBytes", attachments);
        result.put("tempBytes", temp);
        result.put("totalBytes", attachments + temp);
        call.resolve(result);
    }

    @PluginMethod
    public void deleteAllData(PluginCall call) {
        android.content.Context context = getContext();
        if (context != null) {
            deleteRecursive(new File(context.getFilesDir(), "expenses"));
            deleteRecursive(new File(context.getCacheDir(), "expenses"));
        }
        MainActivity activity = (MainActivity) getActivity();
        if (activity != null) activity.clearPendingShareIntent();
        JSObject result = new JSObject();
        result.put("deleted", true);
        call.resolve(result);
    }

    // ------------------------------------------------------------------
    // Result building
    // ------------------------------------------------------------------

    private JSObject buildResult(String raw) {
        return buildResult(raw, "mlkit-latin");
    }

    private JSObject buildResult(String raw, String engine) {
        PaymentParser.Result parsed = PaymentParser.parse(raw);
        JSObject result = new JSObject();
        result.put("parserVersion", parsed.parserVersion);
        result.put("ocrEngine", engine == null ? "mlkit-latin" : engine);
        result.put("app", parsed.app);
        result.put("hasAmount", parsed.hasAmount);
        putNullable(result, "amountMinor", parsed.amountMinor);
        putNullable(result, "amountText", parsed.amountText);
        result.put("amountConfidence", parsed.amountConfidence);
        putNullable(result, "date", parsed.date);
        result.put("dateConfidence", parsed.dateConfidence);
        putNullable(result, "time", parsed.time);
        result.put("timeConfidence", parsed.timeConfidence);
        putNullable(result, "merchant", parsed.merchant);
        result.put("merchantConfidence", parsed.merchantConfidence);
        putNullable(result, "counterpartyRaw", parsed.counterpartyRaw);
        putNullable(result, "reference", parsed.reference);
        result.put("referenceConfidence", parsed.referenceConfidence);
        result.put("status", parsed.status);
        result.put("statusConfidence", parsed.statusConfidence);
        result.put("paymentApp", parsed.paymentApp);
        result.put("paymentMethod", parsed.paymentMethod);
        result.put("incomeHint", parsed.incomeHint);
        result.put("amountAmbiguous", parsed.amountAmbiguous);
        result.put("dateAmbiguous", parsed.dateAmbiguous);
        result.put("merchantAmbiguous", parsed.merchantAmbiguous);

        // JSObject is an object; arrays must be built with JSArray.
        com.getcapacitor.JSArray warningList = new com.getcapacitor.JSArray();
        for (int i = 0; i < parsed.warnings.size(); i++) {
            try {
                warningList.put(parsed.warnings.get(i));
            } catch (Throwable ignored) {
                // JSONArray.put only fails on an unsupported value; these are
                // plain warning codes, so this is defensive.
            }
        }
        result.put("warnings", warningList);

        JSObject evidence = new JSObject();
        for (Map.Entry<String, PaymentParser.Evidence> entry :
                parsed.evidence.entrySet()) {
            PaymentParser.Evidence value = entry.getValue();
            JSObject item = new JSObject();
            item.put("line", value.line);
            item.put("text", value.text);
            item.put("score", value.score);
            evidence.put(entry.getKey(), item);
        }
        result.put("evidence", evidence);
        result.put("rawText", parsed.rawText);
        result.put("ocrText", raw);
        return result;
    }

    private static void putNullable(JSObject target, String key, Object value) {
        target.put(key, value == null ? JSONObject.NULL : value);
    }

    private void resolveImage(PluginCall call, ImageIntake.Result result,
                              int extraCount, String shareId) {
        JSObject out = new JSObject();
        out.put("hasShare", true);
        putNullable(out, "shareId", shareId);
        out.put("token", result.token);
        out.put("mime", result.mime);
        out.put("sizeBytes", result.sizeBytes);
        out.put("width", result.width);
        out.put("height", result.height);
        out.put("sha256", result.sha256);
        out.put("previewDataUrl", result.previewDataUrl);
        out.put("extraCount", Math.max(1, extraCount));
        call.resolve(out);
    }

    private JSObject attachmentResult(File file, String sha, boolean reused) {
        JSObject result = new JSObject();
        result.put("attachmentId", file.getName());
        result.put("sha256", sha);
        result.put("sizeBytes", file.length());
        result.put("reused", reused);
        result.put("attachmentsBytes", directorySize(file.getParentFile()));
        result.put("quotaBytes", MAX_ATTACHMENT_TOTAL_BYTES);
        return result;
    }

    // ------------------------------------------------------------------
    // Intent helpers
    // ------------------------------------------------------------------

    private static Uri firstImageUri(Intent intent) {
        if (intent == null) return null;
        String action = intent.getAction();
        if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> uris = imageUris(intent);
            return uris.isEmpty() ? null : uris.get(0);
        }
        Uri single = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (single != null) return single;
        ArrayList<Uri> uris = imageUris(intent);
        return uris.isEmpty() ? null : uris.get(0);
    }

    private static int countImageUris(Intent intent) {
        if (intent == null) return 0;
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            return Math.max(1, imageUris(intent).size());
        }
        return firstImageUri(intent) == null ? 0 : 1;
    }

    private static ArrayList<Uri> imageUris(Intent intent) {
        ArrayList<Uri> out = new ArrayList<Uri>();
        if (intent == null) return out;

        android.content.ClipData clip = intent.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) out.add(uri);
            }
        }
        if (!out.isEmpty()) return out;

        ArrayList<Uri> extra = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        if (extra != null) {
            for (int i = 0; i < extra.size(); i++) {
                if (extra.get(i) != null) out.add(extra.get(i));
            }
        }
        if (out.isEmpty()) {
            // Tolerate senders that put a single Uri under ACTION_SEND_MULTIPLE.
            android.os.Bundle extras = intent.getExtras();
            Object raw = extras == null ? null : extras.get(Intent.EXTRA_STREAM);
            if (raw instanceof Uri) out.add((Uri) raw);
        }
        return out;
    }

    // ------------------------------------------------------------------
    // Files
    // ------------------------------------------------------------------

    private boolean ensureExecutor() {
        return io != null && !io.isShutdown();
    }

    private TextRecognizer latinRecognizer() {
        if (latinRecognizer == null) {
            latinRecognizer = TextRecognition.getClient(
                TextRecognizerOptions.DEFAULT_OPTIONS);
        }
        return latinRecognizer;
    }

    private TextRecognizer devanagariRecognizer() {
        if (devanagariRecognizer == null) {
            devanagariRecognizer = TextRecognition.getClient(
                new DevanagariTextRecognizerOptions.Builder().build());
        }
        return devanagariRecognizer;
    }

    private boolean hasParsedAmount(String text) {
        if (text == null || text.trim().length() == 0) return false;
        try {
            PaymentParser.Result parsed = PaymentParser.parse(text);
            return parsed.hasAmount;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void runDevanagari(final PluginCall call,
                               final AtomicBoolean settled,
                               final Bitmap bitmap,
                               final String latinText,
                               final Runnable timeout) {
        TextRecognizer client;
        try {
            client = devanagariRecognizer();
        } catch (Throwable error) {
            finishOcr(call, settled, bitmap, latinText, "", "OCR_UNAVAILABLE", timeout);
            return;
        }
        InputImage image = InputImage.fromBitmap(bitmap, 0);
        client.process(image)
            .addOnSuccessListener(new com.google.android.gms.tasks.OnSuccessListener<Text>() {
                @Override
                public void onSuccess(Text text) {
                    clearOcrTimeout(timeout);
                    String devanagari = text == null ? "" : text.getText();
                    if (devanagari == null) devanagari = "";
                    finishOcr(call, settled, bitmap, latinText, devanagari, null, timeout);
                }
            })
            .addOnFailureListener(new com.google.android.gms.tasks.OnFailureListener() {
                @Override
                public void onFailure(Exception error) {
                    clearOcrTimeout(timeout);
                    finishOcr(call, settled, bitmap, latinText, "", "OCR_UNAVAILABLE", timeout);
                }
            });
    }

    private void finishOcr(final PluginCall call,
                          final AtomicBoolean settled,
                           final Bitmap bitmap,
                           final String latinText,
                           final String devanagariText,
                           final String failureCode,
                           final Runnable timeout) {
        clearOcrTimeout(timeout);
        try {
            if (!settled.compareAndSet(false, true)) return;
            String latin = latinText == null ? "" : latinText;
            String dev = devanagariText == null ? "" : devanagariText;
            String chosen;
            boolean usedDev = false;
            if (latin.trim().length() == 0 && dev.trim().length() == 0) {
                if (failureCode != null) {
                    rejectOnMain(call, failureCode,
                        messageFor(failureCode));
                } else {
                    rejectOnMain(call, "OCR_NO_TEXT",
                        messageFor("OCR_NO_TEXT"));
                }
                return;
            }
            if (latin.trim().length() == 0) {
                chosen = dev;
                usedDev = true;
            } else if (dev.trim().length() == 0) {
                chosen = latin;
            } else {
                PaymentParser.Result latinResult = null;
                PaymentParser.Result devResult = null;
                try { latinResult = PaymentParser.parse(latin); } catch (Throwable ignored) {}
                try { devResult = PaymentParser.parse(dev); } catch (Throwable ignored) {}
                boolean latinHas = latinResult != null && latinResult.hasAmount;
                boolean devHas = devResult != null && devResult.hasAmount;
                if (devHas && !latinHas) {
                    chosen = dev;
                    usedDev = true;
                } else if (latinHas && !devHas) {
                    chosen = latin;
                } else {
                    chosen = OcrScript.choose(latin, dev);
                    usedDev = devanagariLetters(dev) > devanagariLetters(latin);
                }
            }
            if (chosen == null || chosen.trim().length() == 0) {
                rejectOnMain(call, "OCR_NO_TEXT",
                    messageFor("OCR_NO_TEXT"));
                return;
            }
            String engine = usedDev ? "mlkit-devanagari" : "mlkit-latin";
            JSObject result;
            try {
                result = buildResult(chosen, engine);
            } catch (Throwable parserError) {
                JSObject data = new JSObject();
                data.put("ocrText", chosen);
                call.reject(messageFor("PARSER_FAILED"),
                    "PARSER_FAILED", data);
                return;
            }
            call.resolve(result);
        } finally {
            safeRecycle(bitmap);
            releaseRecognition(settled);
        }
    }

    private static int devanagariLetters(String text) {
        return OcrScript.devanagariLetters(text);
    }

    private File tempDir() {
        android.content.Context context = getContext();
        if (context == null) return null;
        return new File(context.getCacheDir(), "expenses/tmp");
    }

    private File attachmentsDir() {
        android.content.Context context = getContext();
        if (context == null) return null;
        File dir = new File(context.getFilesDir(), "expenses/attachments");
        if (!dir.exists() && !dir.mkdirs()) return null;
        return dir.isDirectory() ? dir : null;
    }

    private File resolveTemp(String token) {
        if (token == null || !TEMP_TOKEN.matcher(token).matches()) return null;
        File dir = tempDir();
        if (dir == null) return null;
        File file = new File(dir, token);
        if (!isInside(dir, file)) return null;
        if (!file.isFile() || file.length() <= 0) return null;
        return file;
    }

    private File resolveAttachment(String name) {
        if (name == null || !ATTACHMENT_NAME.matcher(name).matches()) return null;
        File dir = attachmentsDir();
        if (dir == null) return null;
        File file = new File(dir, name);
        if (!isInside(dir, file)) return null;
        return file.isFile() ? file : null;
    }

    private static boolean isInside(File dir, File file) {
        try {
            String base = dir.getCanonicalPath() + File.separator;
            String target = file.getCanonicalPath();
            return target.startsWith(base);
        } catch (IOException error) {
            return false;
        }
    }

    private static byte[] readFile(File file, int maximumBytes) throws IOException {
        if (file.length() > maximumBytes) throw new IOException("File exceeds size limit");
        byte[] bytes = new byte[(int) file.length()];
        try (FileInputStream in = new FileInputStream(file)) {
            int offset = 0;
            while (offset < bytes.length) {
                int count = in.read(bytes, offset, bytes.length - offset);
                if (count < 0) break;
                offset += count;
            }
            if (offset != bytes.length || in.read() != -1) {
                throw new IOException("File changed while reading");
            }
        }
        return bytes;
    }

    private static String sha256(byte[] bytes) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder out = new StringBuilder(digest.length * 2);
            for (int i = 0; i < digest.length; i++) {
                out.append(String.format(Locale.US, "%02x", digest[i] & 0xff));
            }
            return out.toString();
        } catch (Exception error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }

    private static boolean isJpeg(byte[] bytes) {
        return bytes != null && bytes.length >= 4 &&
            (bytes[0] & 0xff) == 0xff && (bytes[1] & 0xff) == 0xd8 &&
            (bytes[bytes.length - 2] & 0xff) == 0xff &&
            (bytes[bytes.length - 1] & 0xff) == 0xd9;
    }

    private static File findByPrefix(File dir, String prefix) {
        File[] files = dir.listFiles();
        if (files == null) return null;
        String needle = "att_" + prefix + "_";
        for (int i = 0; i < files.length; i++) {
            if (files[i].isFile() && files[i].getName().startsWith(needle) &&
                ATTACHMENT_NAME.matcher(files[i].getName()).matches()) {
                return files[i];
            }
        }
        return null;
    }

    private static void copyFile(File source, File target) throws IOException {
        InputStream in = null;
        OutputStream out = null;
        try {
            in = new FileInputStream(source);
            out = new FileOutputStream(target);
            byte[] buffer = new byte[32 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
        } finally {
            if (in != null) try { in.close(); } catch (IOException ignored) {}
            if (out != null) try { out.close(); } catch (IOException ignored) {}
        }
    }

    private static long directorySize(File dir) {
        if (dir == null || !dir.exists()) return 0;
        File[] files = dir.listFiles();
        if (files == null) return 0;
        long total = 0;
        for (int i = 0; i < files.length; i++) {
            if (files[i].isDirectory()) {
                total += directorySize(files[i]);
            } else {
                total += files[i].length();
            }
        }
        return total;
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (int i = 0; i < children.length; i++) {
                    deleteRecursive(children[i]);
                }
            }
        }
        try { file.delete(); } catch (Throwable ignored) {}
    }

    private static void cleanupOldTemp(android.content.Context context) {
        File dir = new File(context.getCacheDir(), "expenses/tmp");
        File[] files = dir.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - TEMP_MAX_AGE_MS;
        for (int i = 0; i < files.length; i++) {
            if (files[i].isFile() && files[i].lastModified() < cutoff) {
                ImageIntake.safeDelete(files[i]);
            }
        }
    }

    // ------------------------------------------------------------------
    // Errors
    // ------------------------------------------------------------------

    private void rejectOnMain(final PluginCall call, final String code,
                              final String message) {
        main.post(new Runnable() {
            @Override
            public void run() {
                reject(call, code, message);
            }
        });
    }

    private static void reject(PluginCall call, String code, String message) {
        call.reject(message == null ? "Could not scan this screenshot" : message,
            code);
    }

    private static String messageFor(String code) {
        if ("OCR_UNAVAILABLE".equals(code)) return "Receipt scanning is not available";
        if ("OCR_UNSUPPORTED_IMAGE".equals(code)) return "Choose another image";
        if ("OCR_NO_TEXT".equals(code)) return "No text found. Try a clearer screenshot";
        if ("OCR_TIMEOUT".equals(code)) return "Scanning took too long. Try again";
        if ("SHARE_EXPIRED".equals(code)) return "Share the screenshot again";
        if ("OUT_OF_MEMORY".equals(code)) return "Try a smaller screenshot";
        if ("TEMP_STORAGE_FULL".equals(code)) return "Storage is full. Clean up and retry";
        if ("ATTACHMENT_QUOTA".equals(code)) return "Receipt storage is full";
        if ("PARSER_FAILED".equals(code)) return "Could not read this screenshot";
        return "Could not scan this screenshot";
    }

    private static void safeRecycle(Bitmap bitmap) {
        if (bitmap == null || bitmap.isRecycled()) return;
        try { bitmap.recycle(); } catch (Throwable ignored) {}
    }
}
