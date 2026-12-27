package com.oceanmaster0.interestcalculator;

import org.junit.Test;

import java.util.Calendar;
import java.util.Locale;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * JVM fixtures for the deterministic payment parser.
 *
 * These tests do not need Android: PaymentParser is plain Java. They are the
 * guardrail for amount/date/merchant/reference extraction and for the rule
 * that a missing value stays missing.
 */
public class PaymentParserTest {

    private static Calendar now() {
        Calendar calendar = Calendar.getInstance(Locale.US);
        calendar.clear();
        calendar.set(2026, Calendar.DECEMBER, 13, 12, 0, 0);
        return calendar;
    }

    private static PaymentParser.Result parse(String text) {
        return PaymentParser.parse(text, now());
    }

    @Test
    public void phonePeScreenshotIsFullyParsed() {
        PaymentParser.Result result = parse(
            "PhonePe\n" +
            "Paid to ABC Restaurant\n" +
            "\u20B9586.00\n" +
            "10 Dec 2026, 8:45 PM\n" +
            "Transaction ID 123456789012\n" +
            "Payment Successful");

        assertTrue(result.hasAmount);
        assertEquals(58600L, result.amountMinor.longValue());
        assertEquals("high", result.amountConfidence);
        assertEquals("2026-12-10", result.date);
        assertEquals("20:45", result.time);
        assertEquals("ABC Restaurant", result.merchant);
        assertEquals("123456789012", result.reference);
        assertEquals("completed", result.status);
        assertEquals("phonepe", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertFalse(result.incomeHint);
    }

    @Test
    public void paidToLabelOnOwnLineUsesNextLineAndSkipsStatusBarTime() {
        PaymentParser.Result result = parse(
            "9:41\n" +
            "PhonePe\n" +
            "Paid to\n" +
            "ABC Restaurant\n" +
            "\u20B9586.00\n" +
            "10 Dec 2026, 8:45 PM\n" +
            "Payment Successful\n" +
            "Transaction ID 123456789012");

        assertEquals(58600L, result.amountMinor.longValue());
        assertEquals("ABC Restaurant", result.merchant);
        assertEquals("high", result.merchantConfidence);
        assertEquals("20:45", result.time);
        assertEquals("high", result.timeConfidence);
        assertEquals("2026-12-10", result.date);
    }

    @Test
    public void statusBarAmTimeDoesNotBeatDatedTransactionTime() {
        PaymentParser.Result result = parse(
            "9:41 AM\n" +
            "Google Pay\n" +
            "Paid to\n" +
            "Rahul Sharma\n" +
            "Rs. 1,250.50\n" +
            "11 Dec 2026 09:15 AM\n" +
            "UTR: 987654321012\n" +
            "Success");

        assertEquals("Rahul Sharma", result.merchant);
        assertEquals("09:15", result.time);
    }

    @Test
    public void googlePayHandlesCommaAndDecimals() {
        PaymentParser.Result result = parse(
            "Google Pay\n" +
            "Paid to Rahul Sharma\n" +
            "Rs. 1,250.50\n" +
            "11 Dec 2026 09:15 AM\n" +
            "UTR: 987654321012\n" +
            "HDFC Bank\n" +
            "Success");

        assertEquals(125050L, result.amountMinor.longValue());
        assertEquals("gpay", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertEquals("2026-12-11", result.date);
        assertEquals("09:15", result.time);
        assertEquals("987654321012", result.reference);
    }

    @Test
    public void cashbackIsNotChosenAsAmount() {
        PaymentParser.Result result = parse(
            "Paytm\n" +
            "Paid to Big Bazaar\n" +
            "\u20B92,499.00\n" +
            "Cashback \u20B950\n" +
            "12 Dec 2026\n" +
            "Completed");

        assertEquals(249900L, result.amountMinor.longValue());
    }

    @Test
    public void availableBalanceIsNotChosenAsAmount() {
        PaymentParser.Result result = parse(
            "HDFC Bank\n" +
            "INR 2,500.00 debited from A/c XX1234\n" +
            "Available Balance INR 8,000.00\n" +
            "10-12-2026\n" +
            "Transaction ID HDFC123456");

        assertEquals(250000L, result.amountMinor.longValue());
        assertEquals("2026-12-10", result.date);
        assertEquals("HDFC123456", result.reference);
    }

    @Test
    public void failedPaymentStillReportsAmountButStatusFailed() {
        PaymentParser.Result result = parse(
            "PhonePe\n" +
            "Paid to ABC Restaurant\n" +
            "\u20B9586.00\n" +
            "10 Dec 2026\n" +
            "Payment Failed");

        assertEquals(58600L, result.amountMinor.longValue());
        assertEquals("failed", result.status);
        assertEquals("high", result.statusConfidence);
    }

    @Test
    public void pendingPaymentKeepsMissingDateMissing() {
        PaymentParser.Result result = parse(
            "Google Pay\n" +
            "Paid to XYZ\n" +
            "\u20B9300.00\n" +
            "Pending");

        assertEquals(30000L, result.amountMinor.longValue());
        assertEquals("pending", result.status);
        assertNull(result.date);
        assertTrue(result.warnings.contains("date_missing"));
    }

    @Test
    public void receivedFromSetsIncomeHint() {
        PaymentParser.Result result = parse(
            "Google Pay\n" +
            "Received from Rahul\n" +
            "\u20B9500.00\n" +
            "10 Dec 2026\n" +
            "Payment successful");

        assertEquals(50000L, result.amountMinor.longValue());
        assertTrue(result.incomeHint);
        assertEquals("Rahul", result.merchant);
    }

    @Test
    public void missingAmountIsNullAndFlagged() {
        PaymentParser.Result result = parse(
            "PhonePe\n" +
            "Paid to ABC Restaurant\n" +
            "10 Dec 2026\n" +
            "Payment Successful");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
        assertEquals("missing", result.amountConfidence);
        assertTrue(result.warnings.contains("amount_not_found"));
    }

    @Test
    public void invalidDateIsRejected() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "31/02/2026\n" +
            "Success");

        assertNull(result.date);
        assertTrue(result.warnings.contains("date_invalid"));
    }

    @Test
    public void ambiguousNumericDateIsDayFirstAndFlagged() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "05/06/2026\n" +
            "Success");

        assertEquals("2026-06-05", result.date);
        assertEquals("medium", result.dateConfidence);
        assertTrue(result.dateAmbiguous);
        assertTrue(result.warnings.contains("date_ambiguous"));
    }

    @Test
    public void namedDateWithoutYearRollsBackWhenItWouldBeTooFarAhead() {
        Calendar january = Calendar.getInstance(Locale.US);
        january.clear();
        january.set(2026, Calendar.JANUARY, 2, 12, 0, 0);

        PaymentParser.Result result = PaymentParser.parse(
            "Paid \u20B9100\n28 Dec\nSuccess", january);

        assertEquals("2025-12-28", result.date);
    }

    @Test
    public void devanagariDigitsAreNormalized() {
        PaymentParser.Result result = parse(
            "Paid \u20B9\u096B\u096E\u096C.\u0966\u0966\n" +
            "10 Dec 2026\n" +
            "Success");

        assertEquals(58600L, result.amountMinor.longValue());
    }

    @Test
    public void twoCompetingCurrencyAmountsAreAmbiguous() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "Received \u20B9200\n" +
            "Success");

        assertEquals(10000L, result.amountMinor.longValue());
        assertTrue(result.amountAmbiguous);
        assertTrue(result.warnings.contains("amount_ambiguous"));
    }

    @Test
    public void phoneNumberIsNotUsedAsAmount() {
        PaymentParser.Result result = parse(
            "Paid to 9876543210\n" +
            "10 Dec 2026\n" +
            "Success");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
    }

    @Test
    public void tenDigitUtrIsNotTreatedAsReference() {
        PaymentParser.Result result = parse(
            "UTR 9876543210\n" +
            "Paid \u20B9100\n" +
            "10 Dec 2026\n" +
            "Success");

        assertNull(result.reference);
    }

    @Test
    public void labelledTransactionIdIsKept() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "10 Dec 2026\n" +
            "Txn ID: ABC123456\n" +
            "Success");

        assertEquals("ABC123456", result.reference);
    }

    @Test
    public void merchantUpiSuffixIsStripped() {
        PaymentParser.Result result = parse(
            "Paid to ABC Restaurant @ybl\n" +
            "\u20B9586\n" +
            "10 Dec 2026\n" +
            "Success");

        assertEquals("ABC Restaurant", result.merchant);
        assertEquals("ABC Restaurant @ybl", result.counterpartyRaw);
    }

    @Test
    public void genericMerchantLabelIsRejected() {
        PaymentParser.Result result = parse(
            "Paid to UPI\n" +
            "\u20B9100\n" +
            "10 Dec 2026\n" +
            "Success");

        assertNull(result.merchant);
    }

    @Test
    public void merchantClosestToAmountWins() {
        PaymentParser.Result result = parse(
            "Paid to Shop A\n" +
            "10 Dec 2026\n" +
            "Paid to Shop B\n" +
            "\u20B9200\n" +
            "Success");

        assertEquals("Shop B", result.merchant);
    }

    @Test
    public void twelveHourTimeIsConvertedTo24Hour() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "10 Dec 2026, 8.45 pm\n" +
            "Success");

        assertEquals("20:45", result.time);
    }

    @Test
    public void twentyFourHourTimeIsKept() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "10 Dec 2026 21:05\n" +
            "Success");

        assertEquals("21:05", result.time);
    }

    @Test
    public void isoDateIsParsed() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "2026-12-10\n" +
            "Success");

        assertEquals("2026-12-10", result.date);
        assertEquals("high", result.dateConfidence);
    }

    @Test
    public void missingStatusFallsBackToNeedsReview() {
        PaymentParser.Result result = parse(
            "\u20B9100\n" +
            "10 Dec 2026");

        assertEquals("needs_review", result.status);
        assertEquals("missing", result.statusConfidence);
        assertTrue(result.warnings.contains("status_missing"));
    }

    @Test
    public void noAmountAndNoStatusProducesWarnings() {
        PaymentParser.Result result = parse("");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
        assertNull(result.date);
        assertEquals("needs_review", result.status);
        assertNotNull(result.warnings);
        assertTrue(result.warnings.contains("amount_not_found"));
        assertTrue(result.warnings.contains("date_missing"));
        assertTrue(result.warnings.contains("status_missing"));
    }

    @Test
    public void amountAtTenCroreCapIsAccepted() {
        PaymentParser.Result result = parse(
            "Paid \u20B910,00,00,000\n" +
            "10 Dec 2026\n" +
            "Success");

        assertEquals(10000000000L, result.amountMinor.longValue());
    }

    @Test
    public void amountAboveTenCroreCapIsRejected() {
        PaymentParser.Result result = parse(
            "Paid \u20B910,00,00,001\n" +
            "10 Dec 2026\n" +
            "Success");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
    }

    @Test
    public void parserVersionAndRawTextAreExposed() {
        PaymentParser.Result result = parse(
            "Paid \u20B9100\n" +
            "10 Dec 2026\n" +
            "Success");

        assertEquals(2, result.parserVersion);
        assertTrue(result.rawText.contains("Paid"));
        assertNotNull(result.evidence.get("amount"));
        assertNotNull(result.evidence.get("date"));
        assertEquals("high", result.statusConfidence);
    }

    @Test
    public void receiptTotalAndMerchantAreParsedWhenLabelsSplitFromAmounts() {
        PaymentParser.Result result = parse(
            "ABC Restaurant\n" +
            "TAX INVOICE\n" +
            "Paneer Tikka\n" +
            "Dal Makhani\n" +
            "Butter Naan\n" +
            "Total\n" +
            "Rs. 280.00\n" +
            "Rs. 210.00\n" +
            "Rs. 96.00\n" +
            "Rs. 586.00\n" +
            "10 Dec 2026, 8:45 PM\n" +
            "Payment Successful\n" +
            "WP-25 QA fixture - synthetic receipt");

        assertTrue(result.hasAmount);
        assertEquals(58600L, result.amountMinor.longValue());
        assertEquals("Rs. 586.00", result.amountText);
        assertEquals("high", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
        assertEquals("ABC Restaurant", result.merchant);
        assertEquals("2026-12-10", result.date);
        assertEquals("20:45", result.time);
        assertEquals("completed", result.status);
    }

    @Test
    public void inlineGrandTotalBeatsEarlierTaxAmountsWithoutCurrencySymbols() {
        PaymentParser.Result result = parse(
            "CGST 6.00, SGST 6.00, Grand Total 252.00");

        assertEquals(25200L, result.amountMinor.longValue());
        assertEquals("high", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
    }

    @Test
    public void inlineGrandTotalBeatsEarlierTaxAmountsWithCurrencySymbols() {
        PaymentParser.Result result = parse(
            "CGST \u20B96.00, SGST \u20B96.00, Grand Total \u20B9252.00");

        assertEquals(25200L, result.amountMinor.longValue());
        assertEquals("high", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
    }

    @Test
    public void bankAppAndCardMethodAreDetected() {
        PaymentParser.Result result = parse(
            "ICICI Bank\n" +
            "Paid \u20B9250 using credit card ending 1234\n" +
            "10 Dec 2026\n" +
            "Success");

        assertEquals("bankapp", result.paymentApp);
        assertEquals("card", result.paymentMethod);
    }

    @Test
    public void realPhonePeLayoutWithOrphanedBareAmountIsParsed() {
        PaymentParser.Result result = parse(
            "8:46\n" +
            "Transaction Successful\n" +
            "06:27 pm on 17 Dec 2026\n" +
            "Received from\n" +
            "Asha Devi\n" +
            "+91\u2022\u2022\u2022\u2022 2843\n" +
            "Banking Na... : Asha Kumari\n" +
            "Transfer Details\n" +
            "PhonePe Transaction ID\n" +
            "T2612171827452677652392\n" +
            "Credited to\n" +
            "Paytm \u2022 asha.270@ptyes 170\n" +
            "UTR: 566499702713\n" +
            "View History\n" +
            "Contact PhonePe\n" +
            "Support\n" +
            "170\n" +
            "Share\n" +
            "Receipt");

        assertTrue(result.hasAmount);
        assertEquals(17000L, result.amountMinor.longValue());
        assertEquals("medium", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
        assertEquals("Asha Devi", result.merchant);
        assertEquals("2026-12-17", result.date);
        assertEquals("18:27", result.time);
        assertEquals("566499702713", result.reference);
        assertEquals("phonepe", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertTrue(result.incomeHint);
    }

    @Test
    public void realCredQrLayoutWithoutRupeeGlyphParsesMerchantAmountAndSplitTxn() {
        PaymentParser.Result result = parse(
            "Asha Devi paid\n" +
            "Shree Kirana Bhandar\n" +
            "shop-9000000000 aboi\n" +
            "36,000\n" +
            "MERCHANT QR\n" +
            "paid securely by\n" +
            "CRED\n" +
            "powered by LPI\n" +
            "11 DEC 2026, 5:58PM I TXN ID: 912345678 901");

        assertTrue(result.hasAmount);
        assertEquals(3600000L, result.amountMinor.longValue());
        assertEquals("medium", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
        assertEquals("Shree Kirana Bhandar", result.merchant);
        assertEquals("cred", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertEquals("2026-12-11", result.date);
        assertEquals("17:58", result.time);
        assertEquals("912345678901", result.reference);
        assertEquals("completed", result.status);
    }

    @Test
    public void realPaytmStarAmountAndAmountInWordsAreParsed() {
        PaymentParser.Result result = parse(
            "Paytm\n" +
            "Asha Kumari\n" +
            "******8779@yescred on CRED\n" +
            "*12,345\n" +
            "Twelve Thousand Three Hundred\n" +
            "Forty Five Rupees\n" +
            "Paid Successfully\n" +
            "From\n" +
            "Mr Sample Kumar\n" +
            "Slice Small Finance Bank Ltd - 8321\n" +
            "6 Oct, 06:05 PM | Ref No: 6154 786...");

        assertTrue(result.hasAmount);
        assertEquals(1234500L, result.amountMinor.longValue());
        assertEquals("medium", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
        assertEquals("Mr Sample Kumar", result.merchant);
        assertEquals("2026-10-06", result.date);
        assertEquals("18:05", result.time);
        assertEquals("paytm", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertEquals("completed", result.status);
        assertNull(result.reference);
    }

    @Test
    public void realPhonePeLayoutWithoutRupeeGlyphParsesFormattedAmount() {
        PaymentParser.Result result = parse(
            "1,300\n" +
            "Paid to\n" +
            "SAMPLE KUMAR\n" +
            "PhonePe \u2022 7900000000@ybl\n" +
            "4 October 2026, 9:42 pm\n" +
            "POWERED BY\n" +
            "UPI");

        assertTrue(result.hasAmount);
        assertEquals(130000L, result.amountMinor.longValue());
        assertEquals("medium", result.amountConfidence);
        assertEquals("SAMPLE KUMAR", result.merchant);
        assertEquals("2026-10-04", result.date);
        assertEquals("21:42", result.time);
        assertEquals("phonepe", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertEquals("completed", result.status);
    }

    @Test
    public void amountInWordsIsUsedWhenDigitsAreMissing() {
        PaymentParser.Result result = parse(
            "Paytm\n" +
            "Paid Successfully\n" +
            "Twelve Thousand Three Hundred Forty Five Rupees\n" +
            "6 Oct 2026, 06:05 PM");

        assertTrue(result.hasAmount);
        assertEquals(1234500L, result.amountMinor.longValue());
        assertEquals("medium", result.amountConfidence);
        assertFalse(result.amountAmbiguous);
    }

    @Test
    public void dottedDateAndTimeAreNotMistakenForStandaloneAmounts() {
        PaymentParser.Result result = parse(
            "PhonePe\n" +
            "Paid to ABC\n" +
            "10.12.2026, 8.45 pm\n" +
            "Success");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
        assertTrue(result.warnings.contains("amount_not_found"));
    }

    @Test
    public void hindiPhonePeLayoutParses() {
        PaymentParser.Result result = parse(
            "\u092B\u094B\u0928\u092A\u0947\n" +
            "\u0906\u092A\u0928\u0947 \u0930\u093E\u0915\u0947\u0936 \u0938\u094D\u091F\u094B\u0930 \u0915\u094B \u20B9586.00 \u0915\u093E \u092D\u0941\u0917\u0924\u093E\u0928 \u0915\u093F\u092F\u093E\n" +
            "10 \u0926\u093F\u0938\u0902\u092C\u0930 2026, 8:45 PM\n" +
            "\u092D\u0941\u0917\u0924\u093E\u0928 \u0938\u092B\u0932\n" +
            "UPI \u0932\u0947\u0928-\u0926\u0947\u0928 \u0906\u0908\u0921\u0940: 123456789012"
        );

        assertTrue(result.hasAmount);
        assertEquals(58600L, result.amountMinor.longValue());
        assertEquals("\u0930\u093E\u0915\u0947\u0936 \u0938\u094D\u091F\u094B\u0930", result.merchant);
        assertEquals("2026-12-10", result.date);
        assertEquals("20:45", result.time);
        assertEquals("completed", result.status);
        assertEquals("phonepe", result.paymentApp);
        assertEquals("upi", result.paymentMethod);
        assertEquals("123456789012", result.reference);
    }

    @Test
    public void hindiFailedStatusIsNotCompleted() {
        PaymentParser.Result result = parse(
            "\u092B\u094B\u0928\u092A\u0947\n" +
            "\u0906\u092A\u0928\u0947 \u0930\u093E\u0915\u0947\u0936 \u0938\u094D\u091F\u094B\u0930 \u0915\u094B \u20B9586.00 \u0915\u093E \u092D\u0941\u0917\u0924\u093E\u0928 \u0915\u093F\u092F\u093E\n" +
            "10 \u0926\u093F\u0938\u0902\u092C\u0930 2026, 8:45 PM\n" +
            "\u092D\u0941\u0917\u0924\u093E\u0928 \u0905\u0938\u092B\u0932"
        );

        assertEquals("failed", result.status);
    }

    @Test
    public void hindiPendingStatusIsPending() {
        PaymentParser.Result result = parse(
            "\u092B\u094B\u0928\u092A\u0947\n" +
            "\u0906\u092A\u0928\u0947 \u0930\u093E\u0915\u0947\u0936 \u0938\u094D\u091F\u094B\u0930 \u0915\u094B \u20B9586.00 \u0915\u093E \u092D\u0941\u0917\u0924\u093E\u0928 \u0915\u093F\u092F\u093E\n" +
            "10 \u0926\u093F\u0938\u0902\u092C\u0930 2026, 8:45 PM\n" +
            "\u092D\u0941\u0917\u0924\u093E\u0928 \u0932\u0902\u092C\u093F\u0924"
        );

        assertEquals("pending", result.status);
    }

    @Test
    public void devanagariDigitsInAmountAreNormalized() {
        PaymentParser.Result result = parse(
            "PhonePe\n" +
            "Paid to ABC Restaurant\n" +
            "\u20B9\u096B\u096E\u096C.\u0966\u0966\n" +
            "10 Dec 2026, 8:45 PM\n" +
            "Success"
        );

        assertTrue(result.hasAmount);
        assertEquals(58600L, result.amountMinor.longValue());
    }

    @Test
    public void digitsInsideUpiVpaAreNotAmounts() {
        PaymentParser.Result result = parse(
            "Paid to\n" +
            "ABC Store\n" +
            "shop.9876543210@ybl\n" +
            "10 Dec 2026\n" +
            "Success");

        assertFalse(result.hasAmount);
        assertNull(result.amountMinor);
    }
}
