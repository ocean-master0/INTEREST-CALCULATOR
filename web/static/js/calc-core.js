/*
 * Pure calculation core for Interest Calculator.
 *
 * Kept as a small UMD module so the same code can run in the Android
 * WebView (including Chrome 58 / Android 8) and in Node tests without
 * a DOM. No optional chaining or nullish coalescing here: this file is
 * intentionally ES2017-compatible and is not passed through Babel.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICCalcCore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var TIME_CONVERSIONS = {
        'Years': 1,
        'Months': 1 / 12,
        'Days': 1 / 365,
        'Minutes': 1 / 525600,
        'Seconds': 1 / 31536000
    };

    var COMPOUND_FREQUENCIES = {
        'Annually': 1,
        'Semi-Annually': 2,
        'Quarterly': 4,
        'Monthly': 12
    };

    var MAX_TIME_YEARS = 1000;

    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function simpleInterest(principal, rate, years) {
        var interest = (principal * rate * years) / 100;
        return { interest: interest, total: principal + interest };
    }

    function compoundInterest(principal, rate, years, frequency) {
        var n = typeof frequency === 'number'
            ? frequency
            : COMPOUND_FREQUENCIES[frequency];
        if (!n || !Number.isFinite(n) || n <= 0) {
            throw new Error('Please select a valid compounding frequency.');
        }
        var amount = principal * Math.pow(1 + (rate / (100 * n)), n * years);
        if (!Number.isFinite(amount)) {
            throw new Error('Result too large to calculate.');
        }
        return { interest: amount - principal, total: amount };
    }

    /*
     * Full interest calculation, including the same validation order and
     * error strings the app has always shown. `time` is the raw number in
     * the selected unit; `type` is "simple" or "compound".
     */
    function calculateInterest(input) {
        input = input || {};
        var principal = input.principal;
        var rate = input.rate;
        var time = input.time;
        var timeUnit = input.timeUnit || '';
        var type = input.type || '';
        var frequency = input.frequency || 'Annually';

        if (!timeUnit) return { error: 'Please select a time unit.' };
        if (!type) return { error: 'Please select an interest type.' };
        if (!(timeUnit in TIME_CONVERSIONS)) {
            return { error: 'Please select a valid time unit.' };
        }
        if (type === 'compound' && !(frequency in COMPOUND_FREQUENCIES)) {
            return { error: 'Please select a valid compounding frequency.' };
        }
        if (!(isFiniteNumber(principal) && isFiniteNumber(rate) && isFiniteNumber(time))) {
            return { error: 'Please enter valid, finite numbers.' };
        }
        if (principal < 0 || rate < 0 || time < 0) {
            return { error: 'Negative values are not allowed.' };
        }

        var timeInYears = time * TIME_CONVERSIONS[timeUnit];
        if (timeInYears > MAX_TIME_YEARS) {
            return { error: 'Time period is too long (max ' + MAX_TIME_YEARS + ' years).' };
        }

        var result;
        try {
            result = type === 'simple'
                ? simpleInterest(principal, rate, timeInYears)
                : type === 'compound'
                    ? compoundInterest(principal, rate, timeInYears, frequency)
                    : null;
        } catch (e) {
            return { error: e.message };
        }
        if (!result || !(isFiniteNumber(result.interest) && isFiniteNumber(result.total))) {
            return { error: 'Result too large to calculate.' };
        }
        return {
            interest: result.interest,
            total: result.total,
            timeInYears: timeInYears,
            frequency: frequency
        };
    }

    /*
     * EMI = P * r * (1 + r)^n / ((1 + r)^n - 1)
     * A 0% loan has no interest component: EMI is principal / months.
     */
    function emi(principal, annualRatePercent, months) {
        if (!(isFiniteNumber(principal) && isFiniteNumber(annualRatePercent) && isFiniteNumber(months)) ||
            principal <= 0 || annualRatePercent < 0 || months <= 0 ||
            !Number.isInteger(months)) {
            return { error: 'Please enter valid values' };
        }
        var monthlyRate = annualRatePercent / 12 / 100;
        var monthly = monthlyRate > 0
            ? principal * monthlyRate * Math.pow(1 + monthlyRate, months) /
                (Math.pow(1 + monthlyRate, months) - 1)
            : principal / months;
        var totalPayment = monthly * months;
        var totalInterest = Math.max(0, totalPayment - principal);
        if (!(isFiniteNumber(monthly) && isFiniteNumber(totalPayment) && isFiniteNumber(totalInterest))) {
            return { error: 'Values are too large to calculate' };
        }
        return {
            emi: monthly,
            totalPayment: totalPayment,
            totalInterest: totalInterest
        };
    }

    /*
     * Forward settlement: the total charges are deducted from the
     * collection amount. SettleNow charges are display-only and do not
     * change the deduction (deducted = charges).
     */
    function settlementForward(collection, charges, settlenow) {
        if (!(isFiniteNumber(collection) && isFiniteNumber(charges) && isFiniteNumber(settlenow)) ||
            collection < 0 || charges < 0 || settlenow < 0) {
            return { error: 'Please enter valid values' };
        }
        var deducted = charges;
        var available = collection - deducted;
        var percent = collection > 0 ? (deducted / collection) * 100 : 0;
        return {
            collection: collection,
            charges: charges,
            settlenow: settlenow,
            deducted: deducted,
            available: available,
            percent: percent
        };
    }

    function settlementReverse(collection, available) {
        if (!(isFiniteNumber(collection) && isFiniteNumber(available)) ||
            collection < 0 || available < 0 || available > collection) {
            return { error: 'Please enter valid values' };
        }
        var deducted = collection - available;
        var percent = collection > 0 ? (deducted / collection) * 100 : 0;
        return {
            collection: collection,
            available: available,
            deducted: deducted,
            percent: percent
        };
    }

    /*
     * Bill split. `values` is used by custom/percent/ratio modes; for
     * items mode pass `itemShares` (already assigned per person). The
     * function returns display-ready shares and the totals used by the
     * summary cards.
     */
    function splitBill(options) {
        options = options || {};
        var total = options.total;
        var count = options.count;
        var mode = options.mode || 'equal';
        var roundOff = !!options.roundOff;
        var proportional = !!options.proportional;

        if (!isFiniteNumber(total) || total <= 0 ||
            !isFiniteNumber(count) || count < 1 || Math.floor(count) !== count) {
            return { error: 'Please enter valid values' };
        }

        var taxPct = isFiniteNumber(options.taxPct) ? Math.max(0, options.taxPct) : 0;
        var tipPct = isFiniteNumber(options.tipPct) ? Math.max(0, options.tipPct) : 0;
        var discount = isFiniteNumber(options.discount)
            ? Math.max(0, Math.min(options.discount, total))
            : 0;
        var subtotal = total - discount;
        var taxAmount = subtotal * taxPct / 100;
        var tipAmount = subtotal * tipPct / 100;
        var grandTotal = subtotal + taxAmount + tipAmount;

        var shares = [];
        var personValues = null;
        var i;

        if (mode === 'equal') {
            var perPerson = grandTotal / count;
            for (i = 0; i < count; i++) {
                shares.push(roundOff ? Math.round(perPerson) : perPerson);
            }
        } else if (mode === 'custom' || mode === 'percent' || mode === 'ratio') {
            var values = Array.isArray(options.values) ? options.values : [];
            var valuesTotal = 0;
            var clean = [];
            for (i = 0; i < count; i++) {
                var raw = Number(values[i]);
                var value = isFiniteNumber(raw) ? Math.max(0, raw) : 0;
                clean.push(value);
                valuesTotal += value;
            }
            if (valuesTotal <= 0) return { error: 'empty' };
            personValues = clean;
            for (i = 0; i < count; i++) {
                var share;
                if (mode === 'custom') {
                    share = clean[i] * (grandTotal / valuesTotal);
                } else if (mode === 'percent') {
                    var factor = 100 / valuesTotal;
                    share = grandTotal * (clean[i] * factor) / 100;
                } else {
                    share = grandTotal * (clean[i] / valuesTotal);
                }
                shares.push(roundOff ? Math.round(share) : share);
            }
        } else if (mode === 'items') {
            var itemShares = Array.isArray(options.itemShares) ? options.itemShares : [];
            var itemTotal = 0;
            var items = [];
            for (i = 0; i < count; i++) {
                var itemRaw = Number(itemShares[i]);
                var itemValue = isFiniteNumber(itemRaw) ? Math.max(0, itemRaw) : 0;
                items.push(itemValue);
                itemTotal += itemValue;
            }
            if (itemTotal <= 0) return { error: 'empty' };
            personValues = items;
            if (proportional) {
                var itemFactor = grandTotal / itemTotal;
                for (i = 0; i < count; i++) {
                    shares.push(roundOff ? Math.round(items[i] * itemFactor) : items[i] * itemFactor);
                }
            } else {
                var baseFactor = itemTotal > 0 ? subtotal / itemTotal : 0;
                var taxTipPerPerson = (taxAmount + tipAmount) / count;
                for (i = 0; i < count; i++) {
                    var itemShare = items[i] * baseFactor + taxTipPerPerson;
                    shares.push(roundOff ? Math.round(itemShare) : itemShare);
                }
            }
        } else {
            return { error: 'Please select a valid split mode' };
        }

        if (roundOff) {
            var sumRounded = shares.reduce(function (a, b) { return a + b; }, 0);
            var diff = Math.round(grandTotal) - sumRounded;
            if (diff !== 0 && shares.length > 0) shares[0] += diff;
        }

        return {
            shares: shares,
            subtotal: subtotal,
            taxAmount: taxAmount,
            tipAmount: tipAmount,
            discount: discount,
            grandTotal: grandTotal,
            personValues: personValues
        };
    }

    return {
        TIME_CONVERSIONS: TIME_CONVERSIONS,
        COMPOUND_FREQUENCIES: COMPOUND_FREQUENCIES,
        MAX_TIME_YEARS: MAX_TIME_YEARS,
        simpleInterest: simpleInterest,
        compoundInterest: compoundInterest,
        calculateInterest: calculateInterest,
        emi: emi,
        settlementForward: settlementForward,
        settlementReverse: settlementReverse,
        splitBill: splitBill
    };
}));
