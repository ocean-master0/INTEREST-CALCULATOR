package com.oceanmaster0.interestcalculator;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic, Android-free payment-screenshot parser.
 *
 * The parser only suggests values. A missing field stays missing; the UI
 * always asks the user to review before saving. It never infers success from
 * the mere presence of an amount.
 */
public final class PaymentParser {

    public static final int VERSION = 2;
    public static final long MAX_AMOUNT_MINOR = 10000000000L; // ₹10 crore
    public static final long LARGE_AMOUNT_MINOR = 100000000L; // ₹10 lakh

    private static final int MAX_TEXT_CHARS = 50000;

    private static final Pattern CURRENCY_AMOUNT = Pattern.compile(
        "(?i)(?<![A-Za-z0-9])(?:\\u20B9|Rs\\.?|INR|\\u0930\\u0941\\.?)\\s*" +
        "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9A-Za-z])"
    );

    private static final Pattern KEYWORD_AMOUNT = Pattern.compile(
        "(?i)\\b(?:paid|sent|received|amount|debited|credited|total|transfer|transferred)\\b" +
        "[^0-9\\n]{0,24}([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9A-Za-z])"
    );

    // Hindi amount labels. Devanagari digits are already normalized to
    // ASCII before parsing, so only the label needs matching.
    private static final Pattern HINDI_AMOUNT_KEYWORD = Pattern.compile(
        "(?:\u0930\u093E\u0936\u093F|\u0930\u0915\u092E|\u0915\u0941\u0932|\u092D\u0941\u0917\u0924\u093E\u0928|\u092D\u0947\u091C\u093E|\u092A\u094D\u0930\u093E\u092A\u094D\u0924|\u0921\u0947\u092C\u093F\u091F|\u0915\u094D\u0930\u0947\u0921\u093F\u091F)" +
        "[^0-9\\n]{0,24}([0-9][0-9,]*(?:\\.[0-9]{1,2})?)"
    );

    private static final Pattern TOTAL_LABEL_ONLY = Pattern.compile(
        "(?i)^\\s*(?:(?:grand|net|bill|invoice)\\s+)?total" +
        "(?:\\s+(?:amount|payable|due|to\\s+pay))?\\s*:?\\s*$"
    );

    private static final Pattern TOTAL_INLINE_AMOUNT = Pattern.compile(
        "(?i)\\b(grand\\s+total|net\\s+total|bill\\s+total|invoice\\s+total|" +
        "amount\\s+due|to\\s+pay|total)\\b[^0-9\\n]{0,24}" +
        "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9A-Za-z])"
    );

    private static final Pattern SUBTOTAL_PREFIX = Pattern.compile(
        "(?i)\\bsub[\\s-]*$"
    );

    private static final Pattern NON_TOTAL_AMOUNT_CONTEXT = Pattern.compile(
        "(?i)\\b(?:tax|gst|discount|savings?|qty|items?)\\b"
    );

    private static final Pattern RECEIPT_HINT = Pattern.compile(
        "(?i)\\b(?:tax\\s+invoice|invoice|receipt|subtotal|total|amount\\s+due|gst)\\b"
    );

    private static final Pattern RECEIPT_HEADING = Pattern.compile(
        "(?i)^\\s*(?:tax\\s+invoice|invoice|receipt|cash\\s+memo|bill|" +
        "tax\\s+receipt|estimate|quotation|order\\s+(?:summary|details)|" +
        "gst\\s+invoice)\\s*$"
    );

    private static final Pattern RECEIPT_NON_MERCHANT = Pattern.compile(
        "(?i)(?:\\u20B9|\\brs\\.?\\b|\\binr\\b|\\b\\d{1,2}[:.]\\d{2}\\b|" +
        "\\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b|" +
        "\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b(?:payment|successful|success|completed|" +
        "failed|pending|upi|transaction|txn|ref|reference|utr|invoice|receipt|" +
        "bill|total|subtotal|gst|thank\\s+you|synthetic|fixture)\\b)"
    );

    private static final Pattern STANDALONE_AMOUNT = Pattern.compile(
        "(?<![0-9A-Za-z])([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9A-Za-z])"
    );

    // A UPI VPA such as "name.270@ptyes" or a masked id "******8779@yescred".
    // Dots after the handle are rejected so ordinary email addresses do not
    // get treated as UPI ids.
    private static final Pattern VPA_TOKEN = Pattern.compile(
        "(?i)[A-Za-z0-9._%+*-]+@[A-Za-z]{2,20}(?![A-Za-z0-9.])"
    );

    private static final Pattern VPA_TRAILING_AMOUNT = Pattern.compile(
        "^\\s+([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*$"
    );

    private static final Pattern SPLIT_REF_TAIL = Pattern.compile(
        "^\\s+(\\d{2,4})(?![0-9A-Za-z])"
    );

    private static final String EN_NUMBER_WORD =
        "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|" +
        "twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|" +
        "nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|" +
        "hundred|thousand|lakh|lakhs|lac|lacs|crore|crores|million|" +
        "billion|and)";

    private static final Pattern WORD_AMOUNT = Pattern.compile(
        "(?i)(?<![A-Za-z])(" + EN_NUMBER_WORD +
        "(?:\\s+" + EN_NUMBER_WORD + "){0,14})\\s+rupees?(?![A-Za-z])"
    );

    private static final Pattern ISO_DATE = Pattern.compile(
        "(?<!\\d)(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)"
    );

    private static final Pattern NUMERIC_DATE = Pattern.compile(
        "(?<!\\d)(\\d{1,2})([\\/.-])(\\d{1,2})\\2(\\d{2,4})(?!\\d)"
    );

    private static final Pattern NAMED_DATE = Pattern.compile(
        "(?i)(?<!\\d)(\\d{1,2})\\s*[-\\s.]?\\s*" +
        "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|" +
        "Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)" +
        "\\.?\\s*,?\\s*(\\d{4})?(?!\\d)"
    );

    private static final Pattern HINDI_NAMED_DATE = Pattern.compile(
        "(?<!\\d)(\\d{1,2})\\s*[-\\s.]?\\s*" +
        "(\u091C\u0928\u0935\u0930\u0940|\u092B\u0930\u0935\u0930\u0940|\u092E\u093E\u0930\u094D\u091A|" +
        "\u0905\u092A\u094D\u0930\u0948\u0932|\u092E\u0908|\u091C\u0942\u0928|\u091C\u0941\u0932\u093E\u0908|" +
        "\u0905\u0917\u0938\u094D\u0924|\u0938\u093F\u0924\u0902\u092C\u0930|\u0905\u0915\u094D\u091F\u0942\u092C\u0930|" +
        "\u0928\u0935\u0902\u092C\u0930|\u0926\u093F\u0938\u0902\u092C\u0930)" +
        "\\.?\\s*,?\\s*(\\d{4})?(?!\\d)"
    );

    private static final Pattern TIME_12H = Pattern.compile(
        "(?i)(?<!\\d)(\\d{1,2})[:.](\\d{2})\\s*(am|pm)(?![a-z])"
    );

    private static final Pattern TIME_24H = Pattern.compile(
        "(?<!\\d)([01]?\\d|2[0-3]):([0-5]\\d)(?!\\d)"
    );

    private static final Pattern PAID_TO = Pattern.compile(
        "(?i)\\b(?:paid|sent)\\s+to\\s+(.+)$"
    );

    private static final Pattern RECEIVED_FROM = Pattern.compile(
        "(?i)\\breceived\\s+from\\s+(.+)$"
    );

    // OCR often splits a "Paid to" label and the merchant name over two
    // lines, matching the card layout used by UPI apps. When the label
    // carries no name, the following line is the counterparty candidate.
    private static final Pattern PAID_TO_ONLY = Pattern.compile(
        "(?i)^\\s*(?:paid|sent)\\s+to\\s*:?\\s*$"
    );

    private static final Pattern RECEIVED_FROM_ONLY = Pattern.compile(
        "(?i)^\\s*received\\s+from\\s*:?\\s*$"
    );

    private static final Pattern TO_FROM_LABEL = Pattern.compile(
        "(?i)^\\s*(?:to|from)\\s*[:\\-]\\s*(.+)$"
    );

    private static final Pattern TO_FROM_ONLY = Pattern.compile(
        "(?i)^\\s*(?:to|from)\\s*$"
    );

    // Hindi counterparty labels: "X ko bhugtan" / "X se prapt".
    private static final Pattern HINDI_PAID_TO = Pattern.compile(
        "^(?:\u0906\u092A\u0928\u0947\s+)?(.+?)\s+\u0915\u094B"
    );
    private static final Pattern HINDI_PAID_TO_ONLY = Pattern.compile(
        "^\s*\u0915\u094B\s+\u092D\u0941\u0917\u0924\u093E\u0928"
    );
    private static final Pattern HINDI_RECEIVED_FROM = Pattern.compile(
        "^(.+?)\\s+\u0938\u0947\\s+\u092A\u094D\u0930\u093E\u092A\u094D\u0924"
    );
    private static final Pattern HINDI_RECEIVED_FROM_ONLY = Pattern.compile(
        "^\\s*\u0938\u0947\\s+\u092A\u094D\u0930\u093E\u092A\u094D\u0924\\s*$"
    );

    // CRED/UPI QR receipts read "<payer> paid" and put the payee/merchant on
    // the following line, e.g. "Anita Devi paid" / "Santosh Kirana Bhandar".
    private static final Pattern PAID_NAME_LINE = Pattern.compile(
        "(?i)^([A-Za-z][A-Za-z .'-]{1,60})\\s+paid\\s*$"
    );

    private static final Pattern PAID_NAME_GENERIC = Pattern.compile(
        "(?i)\\b(?:success|successful|securely|payment|bill|amount|order|" +
        "upi|via|using|to|from)\\b"
    );

    private static final Pattern HINDI_PAID_NAME_LINE = Pattern.compile(
        "^(.+?)\\s+\u0915\u094B\\s+\u092D\u0941\u0917\u0924\u093E\u0928\\s*$"
    );

    private static final Pattern UTR_REF = Pattern.compile(
        "(?i)\\bUTR\\s*(?:NO\\.?|NUMBER)?\\s*[:#\\-]?\\s*([A-Z0-9]{12,22})\\b"
    );

    private static final Pattern REF_REF = Pattern.compile(
        "(?i)\\bRef(?:erence)?\\s*(?:NO\\.?|NUMBER|ID)?\\s*[:#\\-]?\\s*([A-Z0-9]{6,22})\\b"
    );

    private static final Pattern TXN_REF = Pattern.compile(
        "(?i)\\b(?:Transaction|Txn)\\s*(?:ID|NO\\.?|NUMBER)?\\s*[:#\\-]?\\s*([A-Z0-9]{6,22})\\b"
    );

    private static final Pattern HINDI_TXN_REF = Pattern.compile(
        "(?:\u0932\u0947\u0928[\u0900-\u097F-]*\u0926\u0947\u0928|\u091F\u094D\u0930\u093E\u0902\u091C\u0948\u0915\u094D\u0936\u0928)\\s*" +
        "(?:\u0906\u0908\u0921\u0940|\u0938\u0902\u0916\u094D\u092F\u093E|ID|NO\\.?|NUMBER)?\\s*[:#\\-]?\\s*([A-Z0-9]{6,22})"
    );

    private static final String[] EXCLUDED_WORDS = {
        "balance", "limit", "cashback", "reward", "offer", "available"
    };

    private static final String[] FAILED_WORDS = {
        "failed", "declined", "cancelled", "canceled", "reversed",
        "unsuccessful", "not successful", "not completed"
    };

    private static final String[] HINDI_FAILED_WORDS = {
        "\u0905\u0938\u092B\u0932", "\u0935\u093F\u092B\u0932", "\u0930\u0926\u094D\u0926",
        "\u0928\u093F\u0930\u0938\u094D\u0924", "\u0935\u093E\u092A\u0938"
    };

    private static final String[] HINDI_PENDING_WORDS = {
        "\u0932\u0902\u092C\u093F\u0924", "\u092A\u094D\u0930\u0915\u094D\u0930\u093F\u092F\u093E"
    };

    private static final String[] HINDI_EXPLICIT_COMPLETED_WORDS = {
        "\u092D\u0941\u0917\u0924\u093E\u0928 \u0938\u092B\u0932",
        "\u0938\u092B\u0932 \u0930\u0939\u093E", "\u0938\u092B\u0932"
    };

    private static final String[] HINDI_GENERIC_COMPLETED_WORDS = {
        "\u092D\u0941\u0917\u0924\u093E\u0928 \u0915\u093F\u092F\u093E",
        "\u092D\u0941\u0917\u0924\u093E\u0928"
    };

    private static final String[] PENDING_WORDS = {
        "pending", "processing", "in progress", "awaiting"
    };

    private static final String[] EXPLICIT_COMPLETED_WORDS = {
        "success", "successful", "completed"
    };

    private static final String[] GENERIC_COMPLETED_WORDS = {
        "paid", "sent", "received", "credited", "debited"
    };

    private static final String[] UPI_APPS = {
        "phonepe", "gpay", "paytm", "bhim", "amazonpay"
    };

    private PaymentParser() {}

    public static final class Evidence {
        public final int line;
        public final String text;
        public final int score;

        Evidence(int line, String text, int score) {
            this.line = line;
            this.text = text;
            this.score = score;
        }
    }

    public static final class Result {
        public final int parserVersion = VERSION;
        public final boolean hasAmount;
        public final Long amountMinor;
        public final String amountText;
        public final String amountConfidence;
        public final String date;
        public final String dateConfidence;
        public final String time;
        public final String timeConfidence;
        public final String merchant;
        public final String merchantConfidence;
        public final String counterpartyRaw;
        public final String reference;
        public final String referenceConfidence;
        public final String status;
        public final String statusConfidence;
        public final String paymentApp;
        public final String paymentMethod;
        public final String app;
        public final boolean incomeHint;
        public final boolean amountAmbiguous;
        public final boolean dateAmbiguous;
        public final boolean merchantAmbiguous;
        public final List<String> warnings;
        public final Map<String, Evidence> evidence;
        public final String rawText;

        Result(boolean hasAmount, Long amountMinor, String amountText,
               String amountConfidence, String date, String dateConfidence,
               String time, String timeConfidence, String merchant,
               String merchantConfidence, String counterpartyRaw,
               String reference, String referenceConfidence, String status,
               String statusConfidence, String paymentApp, String paymentMethod,
               String app, boolean incomeHint, boolean amountAmbiguous,
               boolean dateAmbiguous, boolean merchantAmbiguous,
               List<String> warnings, Map<String, Evidence> evidence,
               String rawText) {
            this.hasAmount = hasAmount;
            this.amountMinor = amountMinor;
            this.amountText = amountText;
            this.amountConfidence = amountConfidence;
            this.date = date;
            this.dateConfidence = dateConfidence;
            this.time = time;
            this.timeConfidence = timeConfidence;
            this.merchant = merchant;
            this.merchantConfidence = merchantConfidence;
            this.counterpartyRaw = counterpartyRaw;
            this.reference = reference;
            this.referenceConfidence = referenceConfidence;
            this.status = status;
            this.statusConfidence = statusConfidence;
            this.paymentApp = paymentApp;
            this.paymentMethod = paymentMethod;
            this.app = app;
            this.incomeHint = incomeHint;
            this.amountAmbiguous = amountAmbiguous;
            this.dateAmbiguous = dateAmbiguous;
            this.merchantAmbiguous = merchantAmbiguous;
            this.warnings = Collections.unmodifiableList(warnings);
            this.evidence = Collections.unmodifiableMap(evidence);
            this.rawText = rawText;
        }
    }

    public static Result parse(String text) {
        return parse(text, Calendar.getInstance());
    }

    public static Result parse(String text, Calendar now) {
        Calendar clock = now == null ? Calendar.getInstance() : now;
        String normalized = normalizeText(text);
        String rawText = normalized.length() > MAX_TEXT_CHARS
            ? normalized.substring(0, MAX_TEXT_CHARS) : normalized;
        List<String> lines = splitLines(rawText);
        List<String> warnings = new ArrayList<String>();
        Map<String, Evidence> evidence = new LinkedHashMap<String, Evidence>();

        AmountResult amount = findAmount(lines, warnings, evidence);
        DateResult date = findDate(lines, clock, warnings, evidence);
        TimeResult time = findTime(lines, date, evidence);
        StatusResult status = findStatus(lines, warnings, evidence);
        ReferenceResult reference = findReference(lines, evidence);
        MerchantResult merchant = findMerchant(lines, amount, evidence, warnings);
        AppMethod appMethod = findAppAndMethod(rawText);

        boolean income = isIncomeText(rawText);

        return new Result(
            amount.minor != null,
            amount.minor,
            amount.text,
            amount.confidence,
            date.iso,
            date.confidence,
            time.value,
            time.confidence,
            merchant.value,
            merchant.confidence,
            merchant.raw,
            reference.value,
            reference.confidence,
            status.value,
            status.confidence,
            appMethod.app,
            appMethod.method,
            appMethod.app,
            income,
            amount.ambiguous,
            date.ambiguous,
            merchant.ambiguous,
            unique(warnings),
            evidence,
            rawText
        );
    }

    // ------------------------------------------------------------------
    // Normalization
    // ------------------------------------------------------------------

    private static String normalizeText(String text) {
        if (text == null) return "";
        String nfc = Normalizer.normalize(text, Normalizer.Form.NFC);
        StringBuilder out = new StringBuilder(nfc.length());
        for (int i = 0; i < nfc.length(); i++) {
            char c = nfc.charAt(i);
            if (c >= '\u0966' && c <= '\u096F') {
                out.append((char) ('0' + (c - '\u0966')));
            } else if (c == '\r') {
                if (i + 1 >= nfc.length() || nfc.charAt(i + 1) != '\n') {
                    out.append('\n');
                }
            } else if (c == '\u00A0' || c == '\u2007' || c == '\u202F' ||
                       c == '\u200B' || c == '\uFEFF') {
                out.append(' ');
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }

    private static List<String> splitLines(String text) {
        String[] raw = text.split("\n", -1);
        List<String> lines = new ArrayList<String>();
        for (int i = 0; i < raw.length; i++) {
            String line = raw[i]
                .replace('\t', ' ')
                .replace('\u000B', ' ')
                .replace('\f', ' ')
                .replaceAll(" {2,}", " ")
                .trim();
            if (line.length() > 0) lines.add(line);
        }
        return lines;
    }

    // ------------------------------------------------------------------
    // Amount
    // ------------------------------------------------------------------

    private static final class AmountCandidate {
        final Long minor;
        final String text;
        final int line;
        final int score;
        final boolean decimal;

        AmountCandidate(Long minor, String text, int line, int score, boolean decimal) {
            this.minor = minor;
            this.text = text;
            this.line = line;
            this.score = score;
            this.decimal = decimal;
        }
    }

    private static final class AmountResult {
        final Long minor;
        final String text;
        final String confidence;
        final boolean ambiguous;

        AmountResult(Long minor, String text, String confidence, boolean ambiguous) {
            this.minor = minor;
            this.text = text;
            this.confidence = confidence;
            this.ambiguous = ambiguous;
        }
    }

    private static AmountResult findAmount(List<String> lines, List<String> warnings,
                                           Map<String, Evidence> evidence) {
        if (lines.isEmpty()) {
            warnings.add("amount_not_found");
            return new AmountResult(null, null, "missing", false);
        }

        List<AmountCandidate> candidates = new ArrayList<AmountCandidate>();
        int topThird = Math.max(1, (lines.size() + 2) / 3);

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            String lower = line.toLowerCase(Locale.ENGLISH);
            boolean excluded = containsAny(lower, EXCLUDED_WORDS);
            List<int[]> spans = new ArrayList<int[]>();

            Matcher currency = CURRENCY_AMOUNT.matcher(line);
            while (currency.find()) {
                addAmountCandidate(candidates, currency.group(1), currency.group(),
                    i, topThird, excluded, "currency", spans,
                    currency.start(), currency.end());
            }

            Matcher keyword = KEYWORD_AMOUNT.matcher(line);
            while (keyword.find()) {
                int start = keyword.start(1);
                int end = keyword.end(1);
                if (overlaps(spans, start, end)) continue;
                addAmountCandidate(candidates, keyword.group(1), keyword.group(1),
                    i, topThird, excluded, "keyword", spans, start, end);
            }

            Matcher hindiKeyword = HINDI_AMOUNT_KEYWORD.matcher(line);
            while (hindiKeyword.find()) {
                int start = hindiKeyword.start(1);
                int end = hindiKeyword.end(1);
                if (overlaps(spans, start, end)) continue;
                addAmountCandidate(candidates, hindiKeyword.group(1), hindiKeyword.group(1),
                    i, topThird, excluded, "keyword", spans, start, end);
            }

            // OCR sometimes merges a right-aligned amount onto the VPA line:
            // "Paytm - anita.270@ptyes 170". Treat only the trailing token as
            // an amount; digits inside the VPA itself stay protected.
            Matcher vpa = VPA_TOKEN.matcher(line);
            while (vpa.find()) {
                String tail = line.substring(vpa.end());
                Matcher trailing = VPA_TRAILING_AMOUNT.matcher(tail);
                if (trailing.matches()) {
                    int start = vpa.end() + trailing.start(1);
                    int end = vpa.end() + trailing.end(1);
                    if (!overlaps(spans, start, end)) {
                        addAmountCandidate(candidates, trailing.group(1),
                            trailing.group(1), i, topThird, excluded,
                            "vpa_trailing", spans, start, end);
                    }
                }
            }

            List<int[]> protectedSpans = new ArrayList<int[]>();
            addSpans(VPA_TOKEN, line, protectedSpans);
            addSpans(TIME_12H, line, protectedSpans);
            addSpans(TIME_24H, line, protectedSpans);
            addSpans(NUMERIC_DATE, line, protectedSpans);
            addSpans(ISO_DATE, line, protectedSpans);
            addSpans(NAMED_DATE, line, protectedSpans);
            boolean phoneLine = line.contains("+91");

            Matcher standalone = STANDALONE_AMOUNT.matcher(line);
            while (standalone.find()) {
                int start = standalone.start(1);
                int end = standalone.end(1);
                if (overlaps(spans, start, end)) continue;
                if (overlaps(protectedSpans, start, end)) continue;
                if (phoneLine) continue;
                if (end < line.length() && line.charAt(end) == '%') continue;

                String digits = standalone.group(1);
                String digitsOnly = digits.replace(",", "").replace(".", "");
                boolean formatted = digits.indexOf(',') >= 0 || digits.indexOf('.') >= 0;
                boolean artifact = start > 0 && isCurrencyArtifact(line.charAt(start - 1)) &&
                    (formatted || digitsOnly.length() >= 3);
                String source;
                if (artifact) {
                    source = "ocr_currency";
                } else if (formatted) {
                    source = "formatted";
                } else if (start == 0 && end == line.length() &&
                           digitsOnly.length() >= 2 && digitsOnly.length() <= 6 &&
                           !isYearLike(digitsOnly)) {
                    // OCR drops the rupee glyph on some real receipts, leaving
                    // a bare amount such as "170" on its own line.
                    source = "bare";
                } else {
                    continue;
                }
                addAmountCandidate(candidates, digits, digits,
                    i, topThird, excluded, source, spans, start, end);
            }
        }

        findWordAmounts(lines, candidates, topThird);

        if (candidates.isEmpty()) {
            warnings.add("amount_not_found");
            return new AmountResult(null, null, "missing", false);
        }

        // OCR commonly reads a receipt in two columns: the "Total" label ends
        // up on its own line and the amount column follows underneath it.
        // In that layout the total is the largest amount in the nearby
        // column; boost it so it outranks the individual line items.
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (TOTAL_LABEL_ONLY.matcher(line).matches()) {
                int bestIndex = -1;
                for (int c = 0; c < candidates.size(); c++) {
                    AmountCandidate candidate = candidates.get(c);
                    if (candidate.minor == null) continue;
                    // Only consider real currency/keyword amounts, not bare
                    // numbers such as the year in the date line.
                    if (candidate.score < 40) continue;
                    if (candidate.line <= i || candidate.line > i + 8) continue;
                    if (bestIndex == -1 ||
                        candidate.minor.longValue() >
                            candidates.get(bestIndex).minor.longValue()) {
                        bestIndex = c;
                    }
                }
                if (bestIndex != -1) {
                    AmountCandidate chosen = candidates.get(bestIndex);
                    candidates.set(bestIndex, new AmountCandidate(
                        chosen.minor, chosen.text, chosen.line,
                        chosen.score + 35, chosen.decimal));
                }
            } else {
                Long inlineTotal = findInlineTotalAmountMinor(line);
                if (inlineTotal != null) {
                    for (int c = 0; c < candidates.size(); c++) {
                        AmountCandidate candidate = candidates.get(c);
                        if (candidate.line != i || candidate.minor == null ||
                            !inlineTotal.equals(candidate.minor)) {
                            continue;
                        }
                        candidates.set(c, new AmountCandidate(
                            candidate.minor, candidate.text, candidate.line,
                            candidate.score + 20, candidate.decimal));
                    }
                }
            }
        }

        Collections.sort(candidates, new Comparator<AmountCandidate>() {
            @Override
            public int compare(AmountCandidate a, AmountCandidate b) {
                if (a.score != b.score) return b.score - a.score;
                if (a.decimal != b.decimal) return a.decimal ? -1 : 1;
                return a.line - b.line;
            }
        });

        AmountCandidate best = candidates.get(0);
        if (best.score < 30 || best.minor == null) {
            warnings.add("amount_not_found");
            return new AmountResult(null, null, "missing", false);
        }

        boolean ambiguous = false;
        for (int i = 1; i < candidates.size(); i++) {
            AmountCandidate other = candidates.get(i);
            if (other.minor == null) continue;
            if (best.score - other.score <= 10 && !best.minor.equals(other.minor)) {
                ambiguous = true;
                break;
            }
        }
        if (ambiguous) warnings.add("amount_ambiguous");
        if (best.minor.longValue() > LARGE_AMOUNT_MINOR) warnings.add("amount_large");

        String confidence;
        if (ambiguous) {
            confidence = best.score >= 60 ? "medium" : "low";
        } else if (best.score >= 45) {
            confidence = "high";
        } else if (best.score >= 30) {
            confidence = "medium";
        } else {
            confidence = "low";
        }

        evidence.put("amount", new Evidence(best.line + 1,
            truncate(lines.get(best.line), 120), best.score));

        return new AmountResult(best.minor, best.text, confidence, ambiguous);
    }

    private static Long findInlineTotalAmountMinor(String line) {
        Matcher matcher = TOTAL_INLINE_AMOUNT.matcher(line);
        Long bestMinor = null;
        int bestPriority = 0;

        while (matcher.find()) {
            String prefix = line.substring(0, matcher.start(1));
            String betweenLabelAndAmount = line.substring(matcher.end(1), matcher.start(2));
            if (SUBTOTAL_PREFIX.matcher(prefix).find() ||
                NON_TOTAL_AMOUNT_CONTEXT.matcher(betweenLabelAndAmount).find()) {
                continue;
            }

            Long minor = parseMinor(matcher.group(2));
            if (minor == null) continue;

            String label = matcher.group(1).toLowerCase(Locale.ENGLISH);
            int priority;
            if (label.contains("grand")) priority = 4;
            else if (label.contains("due") || "to pay".equals(label)) priority = 3;
            else if (label.contains("net") || label.startsWith("bill") ||
                     label.startsWith("invoice")) priority = 2;
            else priority = 1;

            if (priority >= bestPriority) {
                bestMinor = minor;
                bestPriority = priority;
            }
        }
        return bestMinor;
    }

    private static void addAmountCandidate(List<AmountCandidate> out, String digits,
                                           String display, int line, int topThird,
                                           boolean excluded, String source,
                                           List<int[]> spans, int start, int end) {
        if (digits == null) return;
        boolean decimal = digits.indexOf('.') >= 0;
        Long minor = parseMinor(digits);
        if (minor == null) return;

        int score = 0;
        if ("currency".equals(source)) score += 40;
        else if ("ocr_currency".equals(source)) score += 36;
        else if ("keyword".equals(source)) score += 30;
        else if ("formatted".equals(source)) score += 34;
        else if ("bare".equals(source)) score += 32;
        else if ("vpa_trailing".equals(source)) score += 30;
        else if ("word_amount".equals(source)) score += 38;
        if (decimal) score += 5;
        if (line < topThird) score += 5;
        if (excluded) score -= 100;

        String digitsOnly = digits.replace(",", "").replace(".", "");
        if (!decimal && digitsOnly.length() == 10 &&
            digitsOnly.charAt(0) >= '6' && digitsOnly.charAt(0) <= '9') {
            score -= 80;
        }
        if (!decimal && digitsOnly.length() >= 12) {
            score -= 40;
        }

        spans.add(new int[]{start, end});
        out.add(new AmountCandidate(minor, display == null ? digits : display.trim(),
            line, score, decimal));
    }

    private static Long parseMinor(String digits) {
        try {
            String cleaned = digits.replace(",", "");
            BigDecimal value = new BigDecimal(cleaned);
            if (value.signum() < 0) return null;
            BigDecimal maxRupees = BigDecimal.valueOf(MAX_AMOUNT_MINOR)
                .movePointLeft(2);
            if (value.compareTo(maxRupees) > 0) return null;
            long minor = value.movePointRight(2)
                .setScale(0, RoundingMode.HALF_UP)
                .longValue();
            if (minor <= 0 || minor > MAX_AMOUNT_MINOR) return null;
            return Long.valueOf(minor);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static void addSpans(Pattern pattern, String line, List<int[]> out) {
        Matcher matcher = pattern.matcher(line);
        while (matcher.find()) {
            out.add(new int[]{matcher.start(), matcher.end()});
        }
    }

    private static boolean isCurrencyArtifact(char c) {
        return c == '*' || c == '\u00A5' || c == '?';
    }

    private static boolean isYearLike(String digitsOnly) {
        if (digitsOnly.length() != 4) return false;
        int value = parseInt(digitsOnly);
        return value >= 1900 && value <= 2100;
    }

    // Paytm receipts often spell the amount in words above/below the digits
    // ("Eighty One Thousand ... Thirty Rupees"), sometimes split over lines.
    private static void findWordAmounts(List<String> lines,
                                        List<AmountCandidate> out, int topThird) {
        if (lines.isEmpty()) return;
        StringBuilder joined = new StringBuilder();
        List<Integer> starts = new ArrayList<Integer>();
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) joined.append(' ');
            starts.add(Integer.valueOf(joined.length()));
            joined.append(lines.get(i));
        }
        Matcher matcher = WORD_AMOUNT.matcher(joined.toString());
        while (matcher.find()) {
            Long minor = parseWordAmount(matcher.group(1));
            if (minor == null) continue;
            int lineIndex = 0;
            int offset = matcher.start(1);
            for (int i = 0; i < starts.size(); i++) {
                if (starts.get(i).intValue() <= offset) lineIndex = i;
                else break;
            }
            int score = 38 + (lineIndex < topThird ? 5 : 0);
            out.add(new AmountCandidate(minor, truncate(matcher.group(), 80),
                lineIndex, score, false));
        }
    }

    private static Long parseWordAmount(String words) {
        if (words == null) return null;
        String[] tokens = words.toLowerCase(Locale.ENGLISH).trim().split("\\s+");
        long total = 0L;
        long current = 0L;
        boolean sawNumber = false;
        for (int i = 0; i < tokens.length; i++) {
            String token = tokens[i];
            int unit = smallNumber(token);
            if (unit >= 0) {
                current += unit;
                sawNumber = true;
            } else if ("hundred".equals(token)) {
                if (current == 0L) return null;
                current *= 100L;
            } else if ("thousand".equals(token)) {
                if (current == 0L) return null;
                total += current * 1000L;
                current = 0L;
            } else if ("lakh".equals(token) || "lakhs".equals(token) ||
                       "lac".equals(token) || "lacs".equals(token)) {
                if (current == 0L) return null;
                total += current * 100000L;
                current = 0L;
            } else if ("crore".equals(token) || "crores".equals(token)) {
                if (current == 0L) return null;
                total += current * 10000000L;
                current = 0L;
            } else if ("million".equals(token)) {
                if (current == 0L) return null;
                total += current * 1000000L;
                current = 0L;
            } else if ("billion".equals(token)) {
                if (current == 0L) return null;
                total += current * 1000000000L;
                current = 0L;
            } else if (!"and".equals(token)) {
                return null;
            }
        }
        total += current;
        if (!sawNumber || total <= 0L) return null;
        if (total > MAX_AMOUNT_MINOR / 100L) return null;
        return Long.valueOf(total * 100L);
    }

    private static int smallNumber(String token) {
        String[] small = {"zero", "one", "two", "three", "four", "five", "six",
            "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
            "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"};
        for (int i = 0; i < small.length; i++) {
            if (small[i].equals(token)) return i;
        }
        String[] tens = {"twenty", "thirty", "forty", "fifty", "sixty",
            "seventy", "eighty", "ninety"};
        for (int i = 0; i < tens.length; i++) {
            if (tens[i].equals(token)) return (i + 2) * 10;
        }
        return -1;
    }

    // ------------------------------------------------------------------
    // Date
    // ------------------------------------------------------------------

    private static final class DateCandidate {
        final int year;
        final int month;
        final int day;
        final int line;
        final String text;
        final int score;
        final boolean ambiguous;

        DateCandidate(int year, int month, int day, int line, String text,
                      int score, boolean ambiguous) {
            this.year = year;
            this.month = month;
            this.day = day;
            this.line = line;
            this.text = text;
            this.score = score;
            this.ambiguous = ambiguous;
        }
    }

    private static final class DateResult {
        final String iso;
        final String confidence;
        final boolean ambiguous;

        DateResult(String iso, String confidence, boolean ambiguous) {
            this.iso = iso;
            this.confidence = confidence;
            this.ambiguous = ambiguous;
        }
    }

    private static DateResult findDate(List<String> lines, Calendar now,
                                       List<String> warnings,
                                       Map<String, Evidence> evidence) {
        List<DateCandidate> candidates = new ArrayList<DateCandidate>();
        boolean sawInvalid = false;

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            List<int[]> used = new ArrayList<int[]>();

            Matcher iso = ISO_DATE.matcher(line);
            while (iso.find()) {
                int y = parseInt(iso.group(1));
                int m = parseInt(iso.group(2));
                int d = parseInt(iso.group(3));
                if (validDate(y, m, d)) {
                    candidates.add(new DateCandidate(y, m, d, i, iso.group(), 60, false));
                } else {
                    sawInvalid = true;
                }
                used.add(new int[]{iso.start(), iso.end()});
            }

            Matcher numeric = NUMERIC_DATE.matcher(line);
            while (numeric.find()) {
                if (overlaps(used, numeric.start(), numeric.end())) continue;
                int d = parseInt(numeric.group(1));
                int m = parseInt(numeric.group(3));
                int y = parseInt(numeric.group(4));
                if (y < 100) y += 2000;
                boolean ambiguous = numeric.group(2).charAt(0) != '-' &&
                    d <= 12 && m <= 12;
                if (validDate(y, m, d)) {
                    candidates.add(new DateCandidate(y, m, d, i, numeric.group(),
                        y >= 2000 ? (ambiguous ? 40 : 50) : 20, ambiguous));
                } else {
                    sawInvalid = true;
                }
                used.add(new int[]{numeric.start(), numeric.end()});
            }

            Matcher named = NAMED_DATE.matcher(line);
            while (named.find()) {
                if (overlaps(used, named.start(), named.end())) continue;
                int d = parseInt(named.group(1));
                int m = monthNumber(named.group(2));
                int y;
                boolean missingYear = named.group(3) == null || named.group(3).length() == 0;
                if (missingYear) {
                    y = now.get(Calendar.YEAR);
                } else {
                    y = parseInt(named.group(3));
                }
                if (m < 1) continue;
                if (validDate(y, m, d)) {
                    if (missingYear && isMoreThanDaysAhead(y, m, d, now, 30)) {
                        y -= 1;
                    }
                    if (validDate(y, m, d)) {
                        candidates.add(new DateCandidate(y, m, d, i, named.group(),
                            missingYear ? 45 : 55, false));
                    } else {
                        sawInvalid = true;
                    }
                } else {
                    sawInvalid = true;
                }
                used.add(new int[]{named.start(), named.end()});
            }

            Matcher hindiNamed = HINDI_NAMED_DATE.matcher(line);
            while (hindiNamed.find()) {
                if (overlaps(used, hindiNamed.start(), hindiNamed.end())) continue;
                int d = parseInt(hindiNamed.group(1));
                int m = hindiMonthNumber(hindiNamed.group(2));
                int y;
                boolean missingYear = hindiNamed.group(3) == null || hindiNamed.group(3).length() == 0;
                if (missingYear) {
                    y = now.get(Calendar.YEAR);
                } else {
                    y = parseInt(hindiNamed.group(3));
                }
                if (m < 1) continue;
                if (validDate(y, m, d)) {
                    if (missingYear && isMoreThanDaysAhead(y, m, d, now, 30)) {
                        y -= 1;
                    }
                    if (validDate(y, m, d)) {
                        candidates.add(new DateCandidate(y, m, d, i, hindiNamed.group(),
                            missingYear ? 45 : 55, false));
                    } else {
                        sawInvalid = true;
                    }
                } else {
                    sawInvalid = true;
                }
                used.add(new int[]{hindiNamed.start(), hindiNamed.end()});
            }
        }

        if (candidates.isEmpty()) {
            warnings.add(sawInvalid ? "date_invalid" : "date_missing");
            return new DateResult(null, "missing", false);
        }

        Collections.sort(candidates, new Comparator<DateCandidate>() {
            @Override
            public int compare(DateCandidate a, DateCandidate b) {
                if (a.score != b.score) return b.score - a.score;
                return a.line - b.line;
            }
        });
        DateCandidate best = candidates.get(0);
        if (best.ambiguous) warnings.add("date_ambiguous");
        String iso = pad4(best.year) + "-" + pad2(best.month) + "-" + pad2(best.day);
        evidence.put("date", new Evidence(best.line + 1,
            truncate(lines.get(best.line), 120), best.score));
        return new DateResult(iso,
            best.ambiguous ? "medium" : "high", best.ambiguous);
    }

    private static boolean validDate(int y, int m, int d) {
        if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
            return false;
        }
        Calendar calendar = Calendar.getInstance(Locale.US);
        calendar.setLenient(false);
        calendar.clear();
        calendar.set(y, m - 1, d, 12, 0, 0);
        try {
            calendar.getTime();
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static boolean isMoreThanDaysAhead(int y, int m, int d, Calendar now, int days) {
        Calendar candidate = Calendar.getInstance(Locale.US);
        candidate.clear();
        candidate.set(y, m - 1, d, 12, 0, 0);
        long diff = candidate.getTimeInMillis() - now.getTimeInMillis();
        return diff > (long) days * 24L * 60L * 60L * 1000L;
    }

    private static int monthNumber(String name) {
        if (name == null || name.length() < 3) return 0;
        String key = name.substring(0, 3).toLowerCase(Locale.ENGLISH);
        String[] months = {"jan", "feb", "mar", "apr", "may", "jun",
            "jul", "aug", "sep", "oct", "nov", "dec"};
        for (int i = 0; i < months.length; i++) {
            if (months[i].equals(key)) return i + 1;
        }
        return 0;
    }

    private static int hindiMonthNumber(String name) {
        if (name == null) return 0;
        if (name.startsWith("\u091C\u0928")) return 1;
        if (name.startsWith("\u092B\u0930")) return 2;
        if (name.startsWith("\u092E\u093E\u0930")) return 3;
        if (name.startsWith("\u0905\u092A\u094D\u0930")) return 4;
        if (name.startsWith("\u092E\u0908")) return 5;
        if (name.startsWith("\u091C\u0942\u0928")) return 6;
        if (name.startsWith("\u091C\u0941\u0932")) return 7;
        if (name.startsWith("\u0905\u0917")) return 8;
        if (name.startsWith("\u0938\u093F\u0924")) return 9;
        if (name.startsWith("\u0905\u0915\u094D\u091F")) return 10;
        if (name.startsWith("\u0928\u0935")) return 11;
        if (name.startsWith("\u0926\u093F\u0938")) return 12;
        return 0;
    }

    // ------------------------------------------------------------------
    // Time
    // ------------------------------------------------------------------

    private static final class TimeResult {
        final String value;
        final String confidence;

        TimeResult(String value, String confidence) {
            this.value = value;
            this.confidence = confidence;
        }
    }

    private static TimeResult findTime(List<String> lines, DateResult date,
                                       Map<String, Evidence> evidence) {
        // Status bars often add a bare time ("9:41") above the transaction.
        // Collect every candidate and prefer an explicit AM/PM time or a time
        // that shares a line with the date, instead of returning the first
        // match from the top of the screenshot.
        int bestLine = -1;
        int bestScore = Integer.MIN_VALUE;
        String bestValue = null;
        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            boolean dateContext = ISO_DATE.matcher(line).find() ||
                NUMERIC_DATE.matcher(line).find() || NAMED_DATE.matcher(line).find() ||
                HINDI_NAMED_DATE.matcher(line).find();
            boolean bareTimeLine = line.trim().matches(
                "(?i)^\\d{1,2}[:.]\\d{2}\\s*(?:am|pm)?$");
            List<int[]> used = new ArrayList<int[]>();

            Matcher twelve = TIME_12H.matcher(line);
            while (twelve.find()) {
                int hour = parseInt(twelve.group(1));
                int minute = parseInt(twelve.group(2));
                if (hour < 1 || hour > 12 || minute > 59) continue;
                boolean pm = "pm".equalsIgnoreCase(twelve.group(3));
                int h24 = hour % 12 + (pm ? 12 : 0);
                int score = 70 + (dateContext ? 15 : 0) - (i == 0 && bareTimeLine ? 25 : 0);
                used.add(new int[]{twelve.start(), twelve.end()});
                if (score > bestScore) {
                    bestScore = score;
                    bestLine = i;
                    bestValue = pad2(h24) + ":" + pad2(minute);
                }
            }

            Matcher twentyFour = TIME_24H.matcher(line);
            while (twentyFour.find()) {
                if (overlaps(used, twentyFour.start(), twentyFour.end())) continue;
                int hour = parseInt(twentyFour.group(1));
                int minute = parseInt(twentyFour.group(2));
                if (hour > 23 || minute > 59) continue;
                int score = 50 + (dateContext ? 20 : 0) - (i == 0 && bareTimeLine ? 25 : 0);
                if (score > bestScore) {
                    bestScore = score;
                    bestLine = i;
                    bestValue = pad2(hour) + ":" + pad2(minute);
                }
            }
        }
        if (bestLine >= 0 && bestValue != null) {
            evidence.put("time", new Evidence(bestLine + 1,
                truncate(lines.get(bestLine), 120), Math.max(10, bestScore)));
            return new TimeResult(bestValue, "high");
        }
        return new TimeResult(null, "missing");
    }

    // ------------------------------------------------------------------
    // Status
    // ------------------------------------------------------------------

    private static final class StatusResult {
        final String value;
        final String confidence;

        StatusResult(String value, String confidence) {
            this.value = value;
            this.confidence = confidence;
        }
    }

    private static StatusResult findStatus(List<String> lines, List<String> warnings,
                                           Map<String, Evidence> evidence) {
        int failedLine = -1;
        int pendingLine = -1;
        int explicitLine = -1;
        int genericLine = -1;
        String explicitWord = null;
        String genericWord = null;

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            String lower = line.toLowerCase(Locale.ENGLISH);
            if (failedLine == -1 && (containsWordAny(lower, FAILED_WORDS) ||
                    containsAny(line, HINDI_FAILED_WORDS))) {
                failedLine = i;
            }
            if (pendingLine == -1 && (containsWordAny(lower, PENDING_WORDS) ||
                    containsAny(line, HINDI_PENDING_WORDS))) {
                pendingLine = i;
            }
            if (explicitLine == -1) {
                String word = firstWord(lower, EXPLICIT_COMPLETED_WORDS);
                if (word != null) {
                    explicitLine = i;
                    explicitWord = word;
                } else {
                    for (int h = 0; h < HINDI_EXPLICIT_COMPLETED_WORDS.length; h++) {
                        if (line.contains(HINDI_EXPLICIT_COMPLETED_WORDS[h]) &&
                                !containsAny(line, HINDI_FAILED_WORDS)) {
                            explicitLine = i;
                            explicitWord = "completed";
                            break;
                        }
                    }
                }
            }
            if (genericLine == -1) {
                String word = firstWord(lower, GENERIC_COMPLETED_WORDS);
                if (word != null) {
                    genericLine = i;
                    genericWord = word;
                } else {
                    for (int h = 0; h < HINDI_GENERIC_COMPLETED_WORDS.length; h++) {
                        if (line.contains(HINDI_GENERIC_COMPLETED_WORDS[h]) &&
                                !containsAny(line, HINDI_FAILED_WORDS)) {
                            genericLine = i;
                            genericWord = "paid";
                            break;
                        }
                    }
                }
            }
        }

        if (failedLine >= 0) {
            evidence.put("status", new Evidence(failedLine + 1,
                truncate(lines.get(failedLine), 120), 70));
            return new StatusResult("failed", "high");
        }
        if (pendingLine >= 0) {
            evidence.put("status", new Evidence(pendingLine + 1,
                truncate(lines.get(pendingLine), 120), 60));
            return new StatusResult("pending", "high");
        }
        // An explicit status line ("Payment successful") must outrank a
        // payment verb inside the amount line ("Paid ₹586").
        if (explicitLine >= 0) {
            evidence.put("status", new Evidence(explicitLine + 1,
                truncate(lines.get(explicitLine), 120), 70));
            String confidence = "success".equals(explicitWord) ||
                "successful".equals(explicitWord) ||
                "completed".equals(explicitWord) ? "high" : "medium";
            return new StatusResult("completed", confidence);
        }
        if (genericLine >= 0) {
            evidence.put("status", new Evidence(genericLine + 1,
                truncate(lines.get(genericLine), 120), 50));
            return new StatusResult("completed", "medium");
        }
        warnings.add("status_missing");
        return new StatusResult("needs_review", "missing");
    }

    // ------------------------------------------------------------------
    // Reference / UTR
    // ------------------------------------------------------------------

    private static final class ReferenceResult {
        final String value;
        final String confidence;

        ReferenceResult(String value, String confidence) {
            this.value = value;
            this.confidence = confidence;
        }
    }

    private static ReferenceResult findReference(List<String> lines,
                                                 Map<String, Evidence> evidence) {
        String best = null;
        int bestLine = -1;
        int bestPriority = 0;

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);

            Matcher utr = UTR_REF.matcher(line);
            while (utr.find()) {
                String token = extendSplitReference(line, utr.end(1),
                    cleanReference(utr.group(1)));
                if (token != null && bestPriority < 3) {
                    best = token;
                    bestLine = i;
                    bestPriority = 3;
                }
            }

            Matcher txn = TXN_REF.matcher(line);
            while (txn.find()) {
                String token = extendSplitReference(line, txn.end(1),
                    cleanReference(txn.group(1)));
                if (token != null && !looksLikePhone(token) && bestPriority < 2) {
                    best = token;
                    bestLine = i;
                    bestPriority = 2;
                }
            }

            Matcher hindiTxn = HINDI_TXN_REF.matcher(line);
            while (hindiTxn.find()) {
                String token = cleanReference(hindiTxn.group(1));
                if (token != null && !looksLikePhone(token) && bestPriority < 2) {
                    best = token;
                    bestLine = i;
                    bestPriority = 2;
                }
            }

            Matcher ref = REF_REF.matcher(line);
            while (ref.find()) {
                String token = extendSplitReference(line, ref.end(1),
                    cleanReference(ref.group(1)));
                if (token != null && !looksLikePhone(token) && bestPriority < 1) {
                    best = token;
                    bestLine = i;
                    bestPriority = 1;
                }
            }
        }

        if (best == null) {
            return new ReferenceResult(null, "missing");
        }
        evidence.put("reference", new Evidence(bestLine + 1,
            truncate(lines.get(bestLine), 120), 60));
        return new ReferenceResult(best, "high");
    }

    private static String cleanReference(String token) {
        if (token == null) return null;
        String value = token.trim().toUpperCase(Locale.ENGLISH);
        if (value.length() < 6 || value.length() > 40) return null;
        boolean hasDigit = false;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c >= '0' && c <= '9') hasDigit = true;
            if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))) return null;
        }
        return hasDigit ? value : null;
    }

    private static String extendSplitReference(String line, int tokenEnd, String token) {
        if (token == null || token.length() < 8 || token.length() > 18) return token;
        for (int i = 0; i < token.length(); i++) {
            char c = token.charAt(i);
            if (c < '0' || c > '9') return token;
        }
        if (tokenEnd < 0 || tokenEnd >= line.length()) return token;
        Matcher tail = SPLIT_REF_TAIL.matcher(line.substring(tokenEnd));
        if (!tail.find()) return token;
        String extra = tail.group(1);
        if (extra.length() == 4) {
            int year = parseInt(extra);
            if (year >= 1900 && year <= 2100) return token;
        }
        String combined = token + extra;
        return combined.length() <= 22 ? combined : token;
    }

    private static boolean looksLikePhone(String value) {
        if (value == null || value.length() != 10) return false;
        char first = value.charAt(0);
        if (first < '6' || first > '9') return false;
        for (int i = 0; i < value.length(); i++) {
            if (value.charAt(i) < '0' || value.charAt(i) > '9') return false;
        }
        return true;
    }

    // ------------------------------------------------------------------
    // Merchant
    // ------------------------------------------------------------------

    private static final class MerchantCandidate {
        final String raw;
        final int line;
        final int strength;

        MerchantCandidate(String raw, int line, int strength) {
            this.raw = raw;
            this.line = line;
            this.strength = strength;
        }
    }

    private static final class MerchantResult {
        final String value;
        final String raw;
        final String confidence;
        final boolean ambiguous;

        MerchantResult(String value, String raw, String confidence, boolean ambiguous) {
            this.value = value;
            this.raw = raw;
            this.confidence = confidence;
            this.ambiguous = ambiguous;
        }
    }

    private static MerchantResult findMerchant(List<String> lines, AmountResult amount,
                                               Map<String, Evidence> evidence,
                                               List<String> warnings) {
        List<MerchantCandidate> candidates = new ArrayList<MerchantCandidate>();

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            Matcher paid = PAID_TO.matcher(line);
            if (paid.find()) {
                candidates.add(new MerchantCandidate(paid.group(1), i, 3));
                continue;
            }
            if (PAID_TO_ONLY.matcher(line).matches() && i + 1 < lines.size()) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher hindiPaid = HINDI_PAID_TO.matcher(line);
            if (hindiPaid.find()) {
                candidates.add(new MerchantCandidate(hindiPaid.group(1), i, 3));
                continue;
            }
            if (HINDI_PAID_TO_ONLY.matcher(line).matches() && i + 1 < lines.size()) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher hindiReceived = HINDI_RECEIVED_FROM.matcher(line);
            if (hindiReceived.find()) {
                candidates.add(new MerchantCandidate(hindiReceived.group(1), i, 3));
                continue;
            }
            if (HINDI_RECEIVED_FROM_ONLY.matcher(line).matches() && i + 1 < lines.size()) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher received = RECEIVED_FROM.matcher(line);
            if (received.find()) {
                candidates.add(new MerchantCandidate(received.group(1), i, 3));
                continue;
            }
            if (RECEIVED_FROM_ONLY.matcher(line).matches() && i + 1 < lines.size()) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher paidName = PAID_NAME_LINE.matcher(line);
            if (paidName.find() && !PAID_NAME_GENERIC.matcher(paidName.group(1)).find() &&
                i + 1 < lines.size() && looksLikeCounterpartyLine(lines.get(i + 1))) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher hindiPaidName = HINDI_PAID_NAME_LINE.matcher(line);
            if (hindiPaidName.find() && i + 1 < lines.size() &&
                looksLikeCounterpartyLine(lines.get(i + 1))) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 3));
                continue;
            }
            Matcher labelled = TO_FROM_LABEL.matcher(line);
            if (labelled.find()) {
                candidates.add(new MerchantCandidate(labelled.group(1), i, 2));
                continue;
            }
            Matcher only = TO_FROM_ONLY.matcher(line);
            if (only.find() && i + 1 < lines.size()) {
                candidates.add(new MerchantCandidate(lines.get(i + 1), i + 1, 2));
            }
        }

        if (candidates.isEmpty() && looksLikeReceipt(lines)) {
            int limit = Math.min(lines.size(), 4);
            for (int i = 0; i < limit; i++) {
                String line = lines.get(i);
                if (RECEIPT_HEADING.matcher(line).matches()) continue;
                if (RECEIPT_NON_MERCHANT.matcher(line).find()) continue;
                if (cleanMerchant(line) == null) continue;
                candidates.add(new MerchantCandidate(line, i, 1));
                break;
            }
        }

        if (candidates.isEmpty()) {
            return new MerchantResult(null, null, "missing", false);
        }

        int amountLine = amount.minor == null ? Integer.MAX_VALUE : findAmountLine(evidence);
        MerchantCandidate best = null;
        int bestDistance = Integer.MAX_VALUE;
        int closeCount = 0;

        for (int i = 0; i < candidates.size(); i++) {
            MerchantCandidate candidate = candidates.get(i);
            String cleaned = cleanMerchant(candidate.raw);
            if (cleaned == null) continue;
            int distance = amountLine == Integer.MAX_VALUE
                ? candidate.line : Math.abs(candidate.line - amountLine);
            if (distance < bestDistance ||
                (distance == bestDistance && best != null && candidate.strength > best.strength)) {
                best = new MerchantCandidate(candidate.raw, candidate.line, candidate.strength);
                bestDistance = distance;
                closeCount = 1;
            } else if (distance == bestDistance) {
                closeCount++;
            }
        }

        if (best == null) {
            return new MerchantResult(null, null, "missing", false);
        }

        String cleaned = cleanMerchant(best.raw);
        boolean ambiguous = closeCount > 1;
        if (ambiguous) warnings.add("merchant_ambiguous");
        evidence.put("merchant", new Evidence(best.line + 1,
            truncate(lines.get(best.line), 120), best.strength * 20));
        return new MerchantResult(cleaned, truncate(best.raw, 120),
            ambiguous ? "medium" : (best.strength >= 3 ? "high" : "medium"),
            ambiguous);
    }

    private static boolean looksLikeCounterpartyLine(String line) {
        if (line == null) return false;
        String text = line.trim();
        if (text.length() < 2) return false;
        if (text.matches("^[0-9][0-9,.]*$")) return false;
        if (VPA_TOKEN.matcher(text).find()) return false;
        if (ISO_DATE.matcher(text).find() || NUMERIC_DATE.matcher(text).find() ||
            NAMED_DATE.matcher(text).find() || TIME_12H.matcher(text).find() ||
            TIME_24H.matcher(text).find()) {
            return false;
        }
        if (text.matches("(?i)^(?:merchant\\s*qr|paid\\s+(?:successfully|securely).*)$")) {
            return false;
        }
        return true;
    }

    private static int findAmountLine(Map<String, Evidence> evidence) {
        Evidence amount = evidence.get("amount");
        return amount == null ? Integer.MAX_VALUE : amount.line - 1;
    }

    private static boolean looksLikeReceipt(List<String> lines) {
        for (int i = 0; i < lines.size(); i++) {
            if (RECEIPT_HINT.matcher(lines.get(i)).find()) return true;
        }
        return false;
    }

    private static String cleanMerchant(String raw) {
        if (raw == null) return null;
        String name = raw;
        name = name.replaceAll(
            "(?i)\\s+(?:UPI(?:\\s*ID)?|UTR|Txn(?:\\s*ID)?|Transaction\\s*ID|" +
            "Ref(?:erence)?)\\b.*$", "");
        name = name.replaceAll(
            "(?i)\\s+[A-Z0-9._%+-]+@[A-Z0-9.-]+\\b.*$", "");
        name = name.replaceAll(
            "(?i)\\s+(?:[A-Z0-9._%+-]+)?@[A-Z0-9.-]+\\b.*$", "");
        name = name.replaceAll(
            "(?i)\\s*(?:\\u20B9|Rs\\.?|INR)\\s*[0-9][0-9,]*" +
            "(?:\\.[0-9]{1,2})?.*$", "");
        name = name.replaceAll("\\b[6-9]\\d{9}\\b", " ");
        name = name.replaceAll(
            "(?i)\\b(?:success|successful|completed|pending|failed|declined)\\b.*$", "");
        name = name.replaceAll("[|\\u2022\\u00B7]+", " ");
        name = name.replaceAll("\\s{2,}", " ").trim();
        name = name.replaceAll("^[-:,\\s]+", "").replaceAll("[-:,\\s]+$", "");
        if (name.length() < 2) return null;
        if (name.length() > 80) name = name.substring(0, 80).trim();
        String lower = name.toLowerCase(Locale.ENGLISH);
        String[] generic = {"upi", "bank", "payment", "success", "successful",
            "completed", "paid", "sent", "received", "to", "from", "transaction",
            "failed", "pending", "needs review"};
        if (containsWordAny(lower, generic)) return null;
        String[] hindiGeneric = {"\u092D\u0941\u0917\u0924\u093E\u0928",
            "\u0938\u092B\u0932", "\u0932\u0902\u092C\u093F\u0924"};
        if (containsAny(name, hindiGeneric)) return null;
        return name;
    }

    // ------------------------------------------------------------------
    // App / method
    // ------------------------------------------------------------------

    private static final class AppMethod {
        final String app;
        final String method;

        AppMethod(String app, String method) {
            this.app = app;
            this.method = method;
        }
    }

    private static AppMethod findAppAndMethod(String text) {
        String lower = text.toLowerCase(Locale.ENGLISH);
        String app = "unknown";

        if (lower.contains("phonepe") || lower.contains("phone pe") ||
            text.contains("\u092B\u094B\u0928\u092A\u0947")) {
            app = "phonepe";
        } else if (lower.contains("google pay") || lower.contains("gpay") ||
                   lower.contains("g pay") || text.contains("\u0917\u0942\u0917\u0932 \u092A\u0947")) {
            app = "gpay";
        } else if (lower.contains("paytm")) {
            app = "paytm";
        } else if (lower.contains("bhim")) {
            app = "bhim";
        } else if (lower.contains("amazon pay")) {
            app = "amazonpay";
        } else if (containsWord(lower, "cred")) {
            app = "cred";
        } else if (lower.contains("hdfc") || lower.contains("icici") ||
                   lower.contains("sbi") || lower.contains("state bank of india") ||
                   lower.contains("axis") || lower.contains("kotak") ||
                   lower.contains("pnb") || lower.contains("bank of baroda")) {
            app = "bankapp";
        }

        String method = "unknown";
        if (lower.contains("upi") || text.contains("\u092F\u0942\u092A\u0940\u0906\u0908") ||
            VPA_TOKEN.matcher(text).find() ||
            lower.contains("merchant qr") || lower.contains("@ok") ||
            lower.contains("@ybl") || lower.contains("@paytm")) {
            method = "upi";
        } else if (lower.contains("credit card") || lower.contains("debit card") ||
                   lower.contains("card") || lower.contains("xxxx")) {
            method = "card";
        } else if (lower.contains("wallet")) {
            method = "wallet";
        } else if (lower.contains("bank transfer") || lower.contains("neft") ||
                   lower.contains("imps") || lower.contains("rtgs")) {
            method = "bank_transfer";
        } else if (containsWord(lower, "cash")) {
            method = "cash";
        } else if (isUpiApp(app)) {
            method = "upi";
        }

        return new AppMethod(app, method);
    }

    private static boolean isUpiApp(String app) {
        for (int i = 0; i < UPI_APPS.length; i++) {
            if (UPI_APPS[i].equals(app)) return true;
        }
        return false;
    }

    private static boolean isIncomeText(String text) {
        String lower = text.toLowerCase(Locale.ENGLISH);
        boolean received = containsWord(lower, "received") ||
            containsWord(lower, "credited") ||
            containsWord(lower, "refund") ||
            containsWord(lower, "credit") ||
            text.contains("\u0938\u0947 \u092A\u094D\u0930\u093E\u092A\u094D\u0924");
        boolean sent = containsWord(lower, "paid") ||
            containsWord(lower, "sent") ||
            containsWord(lower, "debited") ||
            containsWord(lower, "debit") ||
            text.contains("\u0915\u094B \u092D\u0941\u0917\u0924\u093E\u0928") ||
            text.contains("\u092D\u0941\u0917\u0924\u093E\u0928 \u0915\u093F\u092F\u093E");
        return received && !sent;
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private static boolean containsAny(String haystack, String[] needles) {
        for (int i = 0; i < needles.length; i++) {
            if (haystack.contains(needles[i])) return true;
        }
        return false;
    }

    private static boolean containsWordAny(String haystack, String[] needles) {
        for (int i = 0; i < needles.length; i++) {
            if (containsWord(haystack, needles[i])) return true;
        }
        return false;
    }

    private static String firstWord(String haystack, String[] needles) {
        for (int i = 0; i < needles.length; i++) {
            if (containsWord(haystack, needles[i])) return needles[i];
        }
        return null;
    }

    private static boolean containsWord(String haystack, String word) {
        if (haystack == null || word == null || word.length() == 0) return false;
        int index = 0;
        while (index <= haystack.length() - word.length()) {
            int found = haystack.indexOf(word, index);
            if (found == -1) return false;
            int before = found - 1;
            int after = found + word.length();
            boolean leftOk = before < 0 || !isWordChar(haystack.charAt(before));
            boolean rightOk = after >= haystack.length() || !isWordChar(haystack.charAt(after));
            if (leftOk && rightOk) return true;
            index = found + 1;
        }
        return false;
    }

    private static boolean isWordChar(char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
            (c >= '0' && c <= '9') || c == '_';
    }

    private static boolean overlaps(List<int[]> spans, int start, int end) {
        for (int i = 0; i < spans.size(); i++) {
            int[] span = spans.get(i);
            if (start < span[1] && end > span[0]) return true;
        }
        return false;
    }

    private static List<String> unique(List<String> values) {
        List<String> out = new ArrayList<String>();
        for (int i = 0; i < values.size(); i++) {
            if (!out.contains(values.get(i))) out.add(values.get(i));
        }
        return out;
    }

    private static int parseInt(String value) {
        try {
            return Integer.parseInt(value);
        } catch (RuntimeException e) {
            return -1;
        }
    }

    private static String pad2(int value) {
        return value < 10 ? "0" + value : String.valueOf(value);
    }

    private static String pad4(int value) {
        if (value >= 1000) return String.valueOf(value);
        if (value >= 100) return "0" + value;
        if (value >= 10) return "00" + value;
        return "000" + value;
    }

    private static String truncate(String value, int max) {
        if (value == null) return "";
        if (value.length() <= max) return value;
        return value.substring(0, max);
    }
}
