/*
 * Pure GST invoice logic for the interest calculator.
 *
 * Kept as a small UMD module so the Android WebView (including Chrome 58 /
 * Android 8) and the Node test suite share the same money, GST and UPI rules.
 * No optional chaining or nullish coalescing here: this file is loaded
 * without Babel.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICInvoiceCore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MAX_ITEMS = 100;
    var MAX_QTY = 999999;
    var MAX_RATE = 9999999;
    var MAX_AMOUNT = 99999999;
    var GST_RATES = [0, 5, 12, 18, 28];

    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    function round2(value) {
        var n = Number(value);
        if (!Number.isFinite(n)) return 0;
        return Math.round(n * 100) / 100;
    }

    function clamp(value, min, max) {
        var n = Number(value);
        if (!Number.isFinite(n)) return min;
        if (n < min) return min;
        if (n > max) return max;
        return n;
    }

    function text(value, max) {
        return String(value == null ? '' : value).trim().slice(0, max);
    }

    function toAmount(value) {
        var n = typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : Number(value);
        if (!Number.isFinite(n) || n < 0) return 0;
        return round2(n);
    }

    function money(value) {
        var n = round2(value);
        try {
            return '\u20B9' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
        } catch (e) {
            return '\u20B9' + String(n);
        }
    }

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function todayIso(now) {
        var d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
        if (Number.isNaN(d.getTime())) d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function normalizeDate(value) {
        var raw = String(value == null ? '' : value).trim();
        if (!raw) return '';
        var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
        if (match) return match[1] + '-' + match[2] + '-' + match[3];
        var d = new Date(raw);
        if (Number.isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function normalizeLogo(value) {
        var raw = String(value == null ? '' : value).trim();
        if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(raw)) return '';
        if (raw.length > 160000) return '';
        return raw;
    }

    function normalizeProfile(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        return {
            name: text(raw.name, 80),
            phone: text(raw.phone, 24),
            address: text(raw.address, 200),
            gstin: text(raw.gstin, 20).toUpperCase(),
            upi: text(raw.upi, 80),
            logo: normalizeLogo(raw.logo)
        };
    }

    function normalizeItem(raw, index) {
        if (!raw || typeof raw !== 'object') {
            return null;
        }
        var desc = text(raw.desc, 120);
        var qty = clamp(toAmount(raw.qty == null || raw.qty === '' ? 1 : raw.qty), 0, MAX_QTY);
        var rate = clamp(toAmount(raw.rate), 0, MAX_RATE);
        if (!desc && qty <= 0 && rate <= 0) return null;
        return {
            desc: desc || ('Item ' + (index + 1)),
            qty: qty,
            rate: rate
        };
    }

    function normalizeInvoice(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var items = [];
        if (Array.isArray(raw.items)) {
            var j;
            for (j = 0; j < raw.items.length && items.length < MAX_ITEMS; j++) {
                var item = normalizeItem(raw.items[j], items.length);
                if (item) items.push(item);
            }
        }
        var business = normalizeProfile(raw.business);
        var customer = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
        var gstRate = clamp(toAmount(raw.gstRate), 0, 100);
        var gstMode = raw.gstMode === 'inclusive' ? 'inclusive' : 'exclusive';
        var gstType = raw.gstType === 'igst' ? 'igst' : 'cgst_sgst';
        var discount = clamp(toAmount(raw.discount), 0, MAX_AMOUNT);
        var roundOff = raw.roundOff === true;
        return {
            version: 1,
            number: text(raw.number, 40),
            date: normalizeDate(raw.date),
            dueDate: normalizeDate(raw.dueDate),
            business: business || {
                name: '', phone: '', address: '', gstin: '', upi: '', logo: ''
            },
            customer: {
                name: text(customer.name, 80),
                phone: text(customer.phone, 24),
                address: text(customer.address, 200),
                gstin: text(customer.gstin, 20).toUpperCase()
            },
            items: items,
            gstRate: gstRate,
            gstMode: gstMode,
            gstType: gstType,
            discount: discount,
            roundOff: roundOff,
            notes: text(raw.notes, 300)
        };
    }

    /*
     * Compute the complete bill. GST is rounded once on the taxable value,
     * then split into CGST/SGST halves. The grand total is rounded only when
     * roundOff is on, and the exact adjustment is returned for the bill.
     */
    function calculateInvoice(raw) {
        var invoice = normalizeInvoice(raw);
        if (!invoice) return { error: 'invalid' };
        if (!invoice.items.length) return { error: 'empty' };

        var lines = [];
        var subtotal = 0;
        var j;
        for (j = 0; j < invoice.items.length; j++) {
            var item = invoice.items[j];
            var amount = round2(item.qty * item.rate);
            subtotal = round2(subtotal + amount);
            lines.push({
                desc: item.desc,
                qty: item.qty,
                rate: item.rate,
                amount: amount
            });
        }
        if (subtotal <= 0) return { error: 'empty' };

        var discount = clamp(round2(invoice.discount), 0, subtotal);
        var base = round2(subtotal - discount);
        var rate = clamp(invoice.gstRate, 0, 100);
        var tax = 0;
        var taxable = base;
        var totalBeforeRound = base;

        if (rate > 0) {
            if (invoice.gstMode === 'inclusive') {
                taxable = round2(base * 100 / (100 + rate));
                tax = round2(base - taxable);
                totalBeforeRound = base;
            } else {
                tax = round2(base * rate / 100);
                totalBeforeRound = round2(base + tax);
            }
        }

        var cgst = 0;
        var sgst = 0;
        var igst = 0;
        if (tax > 0) {
            if (invoice.gstType === 'igst') {
                igst = tax;
            } else {
                cgst = round2(tax / 2);
                sgst = round2(tax - cgst);
            }
        }

        var total = totalBeforeRound;
        var roundOffAmount = 0;
        if (invoice.roundOff) {
            total = Math.round(totalBeforeRound);
            roundOffAmount = round2(total - totalBeforeRound);
        }

        return {
            items: lines,
            subtotal: subtotal,
            discount: discount,
            taxable: taxable,
            gstRate: rate,
            gstMode: invoice.gstMode,
            gstType: invoice.gstType,
            tax: tax,
            cgst: cgst,
            sgst: sgst,
            igst: igst,
            totalBeforeRound: totalBeforeRound,
            roundOff: roundOffAmount,
            total: round2(total),
            error: null
        };
    }

    function upiUri(invoice, amount) {
        var inv = invoice && typeof invoice === 'object' ? invoice : {};
        var business = inv.business && typeof inv.business === 'object' ? inv.business : {};
        var pa = text(business.upi || inv.upi, 80);
        if (!pa) return '';
        var params = ['pa=' + encodeURIComponent(pa)];
        var pn = text(business.name || inv.businessName, 80);
        if (pn) params.push('pn=' + encodeURIComponent(pn));
        var am = toAmount(amount == null ? inv.total : amount);
        if (am > 0) params.push('am=' + am.toFixed(2));
        params.push('cu=INR');
        var note = text(inv.number ? 'Bill ' + inv.number : '', 50);
        if (note) params.push('tn=' + encodeURIComponent(note));
        return 'upi://pay?' + params.join('&');
    }

    function invoiceText(invoice, totals, lang) {
        var inv = normalizeInvoice(invoice);
        if (!inv) return '';
        var t = totals || calculateInvoice(inv);
        if (!t || t.error) return '';
        var hi = lang === 'hi';
        var lines = [];
        lines.push((hi ? '\u0907\u0928\u0935\u0949\u0907\u0938 ' : 'INVOICE ') + (inv.number || ''));
        if (inv.business.name) lines.push(inv.business.name);
        if (inv.date) lines.push((hi ? '\u0924\u093E\u0930\u0940\u0916: ' : 'Date: ') + inv.date);
        if (inv.customer.name) lines.push((hi ? '\u0917\u094D\u0930\u093E\u0939\u0915: ' : 'Bill to: ') + inv.customer.name);
        lines.push('');
        var j;
        for (j = 0; j < t.items.length; j++) {
            var item = t.items[j];
            lines.push((j + 1) + '. ' + item.desc + ' \u00D7 ' + item.qty + ' @ ' + money(item.rate) + ' = ' + money(item.amount));
        }
        lines.push('');
        lines.push((hi ? '\u0938\u092C\u091F\u094B\u091F\u0932: ' : 'Subtotal: ') + money(t.subtotal));
        if (t.discount > 0) lines.push((hi ? '\u091B\u0942\u091F: ' : 'Discount: ') + money(t.discount));
        if (t.tax > 0) {
            if (t.gstType === 'igst') {
                lines.push('IGST (' + t.gstRate + '%): ' + money(t.igst));
            } else {
                lines.push('CGST (' + (t.gstRate / 2) + '%): ' + money(t.cgst));
                lines.push('SGST (' + (t.gstRate / 2) + '%): ' + money(t.sgst));
            }
        }
        if (t.roundOff !== 0) lines.push((hi ? '\u0930\u093E\u0909\u0902\u0921 \u0911\u092B: ' : 'Round off: ') + money(t.roundOff));
        lines.push((hi ? '\u0915\u0941\u0932: ' : 'Total: ') + money(t.total));
        if (inv.business.upi) lines.push((hi ? 'UPI: ' : 'UPI: ') + inv.business.upi);
        lines.push('');
        lines.push(hi ? '\u0927\u0928\u094D\u092F\u0935\u093E\u0926!' : 'Thank you!');
        return lines.join('\n');
    }

    return {
        MAX_ITEMS: MAX_ITEMS,
        GST_RATES: GST_RATES,
        round2: round2,
        clamp: clamp,
        money: money,
        todayIso: todayIso,
        normalizeDate: normalizeDate,
        normalizeProfile: normalizeProfile,
        normalizeInvoice: normalizeInvoice,
        calculateInvoice: calculateInvoice,
        upiUri: upiUri,
        invoiceText: invoiceText
    };
}));
