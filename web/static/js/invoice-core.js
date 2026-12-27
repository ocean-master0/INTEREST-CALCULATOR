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
        var scaled = Math.abs(n) * 100;
        if (!Number.isFinite(scaled)) return n;
        var rounded = Math.floor(
            scaled + 0.5 + Number.EPSILON * Math.max(1, scaled)
        );
        return (n < 0 ? -rounded : rounded) / 100;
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

    function integerInWords(value) {
        var units = [
            'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
            'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
            'Seventeen', 'Eighteen', 'Nineteen'
        ];
        var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        var scales = [
            ['Padma', 1000000000000000],
            ['Neel', 10000000000000],
            ['Kharab', 100000000000],
            ['Arab', 1000000000],
            ['Crore', 10000000],
            ['Lakh', 100000],
            ['Thousand', 1000]
        ];
        var number = Math.floor(Math.max(0, Number(value) || 0));
        var words = [];
        var i;
        if (number === 0) return units[0];
        for (i = 0; i < scales.length; i++) {
            var scale = scales[i];
            if (number < scale[1]) continue;
            var group = Math.floor(number / scale[1]);
            words.push(integerInWords(group) + ' ' + scale[0]);
            number %= scale[1];
        }
        if (number >= 100) {
            words.push(units[Math.floor(number / 100)] + ' Hundred');
            number %= 100;
        }
        if (number >= 20) {
            words.push(tens[Math.floor(number / 10)] + (number % 10 ? ' ' + units[number % 10] : ''));
        } else if (number > 0) {
            words.push(units[number]);
        }
        return words.join(' ');
    }

    function amountInWords(value) {
        var amount = Math.max(0, round2(value));
        var rupees = Math.floor(amount);
        var paise = Math.round((amount - rupees) * 100);
        if (paise === 100) {
            rupees++;
            paise = 0;
        }
        var words = (rupees === 1 ? 'Rupee ' : 'Rupees ') + integerInWords(rupees);
        if (paise) {
            words += ' and ' + integerInWords(paise) + (paise === 1 ? ' Paisa' : ' Paise');
        }
        return words + ' Only';
    }

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function isValidCalendarDate(year, month, day) {
        if (year < 1 || year > 9999 || month < 1 || month > 12) return false;
        var leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
        var days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        return day >= 1 && day <= days[month - 1];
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
        if (match) {
            if (!isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
                return '';
            }
            return match[1] + '-' + match[2] + '-' + match[3];
        }
        var d = new Date(raw);
        if (Number.isNaN(d.getTime())) return '';
        var year = d.getFullYear();
        if (!isValidCalendarDate(year, d.getMonth() + 1, d.getDate())) return '';
        return year + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function normalizeImage(value) {
        var raw = String(value == null ? '' : value).trim();
        if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(raw)) return '';
        if (raw.length > 160000) return '';
        return raw;
    }

    function normalizeLogo(value) {
        return normalizeImage(value);
    }

    function normalizeProfile(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        return {
            name: text(raw.name, 80),
            phone: text(raw.phone, 24),
            address: text(raw.address, 200),
            gstin: text(raw.gstin, 20).toUpperCase(),
            upi: text(raw.upi, 80),
            logo: normalizeLogo(raw.logo),
            signature: normalizeImage(raw.signature)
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
        // null means "use the bill-level rate". Explicit 0 is a real 0% line.
        var gstRate = null;
        if (raw.gstRate != null && raw.gstRate !== '') {
            gstRate = clamp(toAmount(raw.gstRate), 0, 100);
        }
        return {
            desc: desc || ('Item ' + (index + 1)),
            qty: qty,
            rate: rate,
            gstRate: gstRate
        };
    }

    function normalizeInvoice(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        if (Array.isArray(raw.items) && raw.items.length > MAX_ITEMS) return null;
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
        var gstScope = raw.gstScope === 'item' ? 'item' : 'bill';
        var gstMode = raw.gstMode === 'inclusive' ? 'inclusive' : 'exclusive';
        var gstType = raw.gstType === 'igst' ? 'igst' : 'cgst_sgst';
        var discount = clamp(toAmount(raw.discount), 0, MAX_AMOUNT);
        var roundOff = raw.roundOff === true;
        return {
            version: 2,
            number: text(raw.number, 40),
            date: normalizeDate(raw.date),
            dueDate: normalizeDate(raw.dueDate),
            business: business || {
                name: '', phone: '', address: '', gstin: '', upi: '', logo: '', signature: ''
            },
            customer: {
                name: text(customer.name, 80),
                phone: text(customer.phone, 24),
                address: text(customer.address, 200),
                gstin: text(customer.gstin, 20).toUpperCase()
            },
            items: items,
            gstRate: gstRate,
            gstScope: gstScope,
            gstMode: gstMode,
            gstType: gstType,
            discount: discount,
            roundOff: roundOff,
            notes: text(raw.notes, 300),
            watermark: normalizeImage(raw.watermark)
        };
    }

    /*
     * Compute the complete bill.
     *
     * Bill-level GST: one rate is applied to the discounted taxable value.
     * Item-level GST: every line can carry its own rate. The bill discount is
     * shared across rate groups in proportion to their line value, each group
     * is rounded to paise, and the grand total is then rounded only when the
     * round-off switch is on.
     *
     * A single-rate bill takes exactly the same path as before, so existing
     * saved invoices keep their old totals.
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
            var lineRate = invoice.gstScope === 'item'
                ? (item.gstRate == null ? invoice.gstRate : item.gstRate)
                : invoice.gstRate;
            lineRate = clamp(lineRate, 0, 100);
            subtotal = round2(subtotal + amount);
            lines.push({
                desc: item.desc,
                qty: item.qty,
                rate: item.rate,
                amount: amount,
                gstRate: lineRate
            });
        }
        if (subtotal <= 0) return { error: 'empty' };

        var discount = clamp(round2(invoice.discount), 0, subtotal);

        // Group lines by GST rate so each rate is taxed and rounded on its own
        // taxable value (the way a rate-wise GST summary is prepared).
        var groups = [];
        var groupIndex = {};
        for (j = 0; j < lines.length; j++) {
            var line = lines[j];
            var key = String(line.gstRate);
            if (!Object.prototype.hasOwnProperty.call(groupIndex, key)) {
                groupIndex[key] = groups.length;
                groups.push({
                    rate: line.gstRate,
                    amount: 0,
                    discount: 0,
                    taxable: 0,
                    tax: 0,
                    cgst: 0,
                    sgst: 0,
                    igst: 0
                });
            }
            var group = groups[groupIndex[key]];
            group.amount = round2(group.amount + line.amount);
        }

        // Allocate the bill discount by value. Flooring to paise on every
        // group except the last prevents the shares from adding up to more
        // than the discount; the last group receives the exact remainder.
        var allocated = 0;
        var i;
        for (i = 0; i < groups.length; i++) {
            var g = groups[i];
            if (i === groups.length - 1) {
                g.discount = round2(discount - allocated);
            } else {
                g.discount = Math.floor((discount * g.amount / subtotal) * 100 + 1e-9) / 100;
                allocated = round2(allocated + g.discount);
            }
            if (g.discount < 0) g.discount = 0;
            if (g.discount > g.amount) g.discount = g.amount;
        }

        // Clamping the last group can leave a paisa of discount unallocated on
        // very small lines. Hand any remainder to groups that still have room
        // so the discount on the paper always equals the entered discount.
        var allocatedTotal = 0;
        for (i = 0; i < groups.length; i++) {
            allocatedTotal = round2(allocatedTotal + groups[i].discount);
        }
        var left = round2(discount - allocatedTotal);
        if (left > 0) {
            for (i = 0; i < groups.length && left > 0; i++) {
                var room = round2(groups[i].amount - groups[i].discount);
                if (room <= 0) continue;
                var add = room < left ? room : left;
                groups[i].discount = round2(groups[i].discount + add);
                left = round2(left - add);
            }
        } else if (left < 0) {
            for (i = 0; i < groups.length && left < 0; i++) {
                if (groups[i].discount <= 0) continue;
                var take = groups[i].discount < -left ? groups[i].discount : -left;
                groups[i].discount = round2(groups[i].discount - take);
                left = round2(left + take);
            }
        }

        var taxable = 0;
        var tax = 0;
        var cgst = 0;
        var sgst = 0;
        var igst = 0;
        var gstRates = [];
        for (i = 0; i < groups.length; i++) {
            var current = groups[i];
            var net = round2(current.amount - current.discount);
            if (current.rate > 0) {
                if (invoice.gstMode === 'inclusive') {
                    current.taxable = round2(net * 100 / (100 + current.rate));
                    current.tax = round2(net - current.taxable);
                } else {
                    current.taxable = net;
                    current.tax = round2(net * current.rate / 100);
                }
            } else {
                current.taxable = net;
                current.tax = 0;
            }
            taxable = round2(taxable + current.taxable);
            tax = round2(tax + current.tax);
            if (current.tax > 0) {
                gstRates.push(current.rate);
                if (invoice.gstType === 'igst') {
                    current.igst = current.tax;
                    igst = round2(igst + current.igst);
                } else {
                    current.cgst = round2(current.tax / 2);
                    current.sgst = round2(current.tax - current.cgst);
                    cgst = round2(cgst + current.cgst);
                    sgst = round2(sgst + current.sgst);
                }
            }
        }

        var totalBeforeRound = round2(taxable + tax);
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
            gstRate: gstRates.length === 1 ? gstRates[0] : invoice.gstRate,
            gstRates: gstRates,
            mixedGst: gstRates.length > 1,
            gstScope: invoice.gstScope,
            gstMode: invoice.gstMode,
            gstType: invoice.gstType,
            groups: groups,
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
            var lineText = (j + 1) + '. ' + item.desc + ' \u00D7 ' + item.qty + ' @ ' + money(item.rate) + ' = ' + money(item.amount);
            if (t.gstScope === 'item') lineText += ' (GST ' + item.gstRate + '%)';
            lines.push(lineText);
        }
        lines.push('');
        lines.push((hi ? '\u0938\u092C\u091F\u094B\u091F\u0932: ' : 'Subtotal: ') + money(t.subtotal));
        if (t.discount > 0) lines.push((hi ? '\u091B\u0942\u091F: ' : 'Discount: ') + money(t.discount));
        if (t.tax > 0) {
            if (t.mixedGst) {
                for (j = 0; j < t.groups.length; j++) {
                    var group = t.groups[j];
                    if (group.tax <= 0) continue;
                    if (t.gstType === 'igst') {
                        lines.push('IGST (' + group.rate + '%): ' + money(group.igst));
                    } else {
                        lines.push('CGST (' + (group.rate / 2) + '%): ' + money(group.cgst));
                        lines.push('SGST (' + (group.rate / 2) + '%): ' + money(group.sgst));
                    }
                }
            } else if (t.gstType === 'igst') {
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
        amountInWords: amountInWords,
        todayIso: todayIso,
        normalizeDate: normalizeDate,
        normalizeProfile: normalizeProfile,
        normalizeInvoice: normalizeInvoice,
        calculateInvoice: calculateInvoice,
        upiUri: upiUri,
        invoiceText: invoiceText
    };
}));
