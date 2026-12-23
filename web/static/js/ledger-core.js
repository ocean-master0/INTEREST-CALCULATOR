/*
 * Pure ledger (Khata) logic for the interest calculator.
 *
 * Kept as a small UMD module so the Android WebView (including Chrome 58 /
 * Android 8) and the Node test suite share the same money and status rules.
 * No optional chaining or nullish coalescing here: this file is loaded
 * without Babel.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICLedgerCore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MODES = ['Cash', 'UPI', 'Card'];

    var TEXT = {
        en: {
            statement: 'KHATA STATEMENT',
            asOf: 'As of',
            phone: 'Phone',
            bill: 'Bill',
            total: 'Total',
            paid: 'Paid',
            due: 'Due',
            dueDate: 'Due date',
            payments: 'Payments',
            noDue: 'No due date',
            noPayments: 'No payments yet',
            totalBilled: 'Total billed',
            totalPaid: 'Total paid',
            pending: 'Pending',
            status: 'Status',
            statusUnpaid: 'Unpaid',
            statusPartial: 'Partially paid',
            statusPaid: 'Paid'
        },
        hi: {
            statement: 'खाता स्टेटमेंट',
            asOf: 'तारीख',
            phone: 'फोन',
            bill: 'बिल',
            total: 'कुल',
            paid: 'जमा',
            due: 'बाकी',
            dueDate: 'देय तिथि',
            payments: 'भुगतान',
            noDue: 'कोई देय तिथि नहीं',
            noPayments: 'अभी कोई भुगतान नहीं',
            totalBilled: 'कुल बिल',
            totalPaid: 'कुल जमा',
            pending: 'बाकी',
            status: 'स्थिति',
            statusUnpaid: 'बाकी',
            statusPartial: 'कुछ जमा',
            statusPaid: 'चुकता'
        }
    };

    function roundMoney(value) {
        var n = Number(value);
        if (!Number.isFinite(n)) return 0;
        var scaled = Math.abs(n) * 100;
        if (!Number.isFinite(scaled)) return n;
        var rounded = Math.floor(
            scaled + 0.5 + Number.EPSILON * Math.max(1, scaled)
        );
        return (n < 0 ? -rounded : rounded) / 100;
    }

    function toAmount(value) {
        var n = typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : Number(value);
        if (!Number.isFinite(n) || n < 0) return 0;
        return roundMoney(n);
    }

    function formatMoney(value) {
        var n = roundMoney(value);
        try {
            return '\u20B9' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
        } catch (e) {
            return '\u20B9' + String(n);
        }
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
        var text = String(value == null ? '' : value).trim();
        if (!text) return '';
        var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
        if (match) {
            if (!isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
                return '';
            }
            return match[1] + '-' + match[2] + '-' + match[3];
        }
        var d = new Date(text);
        if (Number.isNaN(d.getTime())) return '';
        var year = d.getFullYear();
        if (!isValidCalendarDate(year, d.getMonth() + 1, d.getDate())) return '';
        return year + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function dateFromIso(iso) {
        var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
        if (!match || !isValidCalendarDate(
            Number(match[1]),
            Number(match[2]),
            Number(match[3])
        )) return null;
        var d = new Date(0);
        d.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        d.setHours(12, 0, 0, 0);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    function formatDate(value, lang) {
        var d = value instanceof Date ? value : dateFromIso(normalizeDate(value));
        if (!d || Number.isNaN(d.getTime())) return '';
        try {
            return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            });
        } catch (e) {
            return d.getDate() + ' ' + (d.getMonth() + 1) + ' ' + d.getFullYear();
        }
    }

    function normalizeMode(value) {
        var text = String(value == null ? '' : value).trim();
        for (var i = 0; i < MODES.length; i++) {
            if (MODES[i].toLowerCase() === text.toLowerCase()) return MODES[i];
        }
        return 'Cash';
    }

    function cleanText(value, max) {
        return String(value == null ? '' : value).trim().slice(0, max || 300);
    }

    function normalizePayment(raw, fallbackId) {
        if (!raw || typeof raw !== 'object') return null;
        var amount = toAmount(raw.amount);
        if (!(amount > 0)) return null;
        var id = Math.floor(Number(raw.id));
        if (!Number.isFinite(id) || id <= 0) id = Math.floor(Number(fallbackId)) || Date.now();
        var at = Number(raw.at);
        if (!Number.isFinite(at) || at <= 0) {
            var parsed = Date.parse(raw.date || '');
            at = Number.isFinite(parsed) ? parsed : Date.now();
        }
        return {
            id: id,
            amount: amount,
            at: at,
            mode: normalizeMode(raw.mode),
            note: cleanText(raw.note, 160)
        };
    }

    function normalizeBill(raw) {
        if (!raw || typeof raw !== 'object') return null;
        var id = Math.floor(Number(raw.id));
        if (!Number.isFinite(id) || id <= 0) id = Date.now();
        var createdAt = Number(raw.createdAt);
        if (!Number.isFinite(createdAt) || createdAt <= 0) createdAt = Date.now();
        var updatedAt = Number(raw.updatedAt);
        if (!Number.isFinite(updatedAt) || updatedAt <= 0) updatedAt = createdAt;

        var payments = [];
        var used = {};
        var source = Array.isArray(raw.payments) ? raw.payments.slice(0, 500) : [];
        for (var i = 0; i < source.length; i++) {
            var payment = normalizePayment(source[i], createdAt + i + 1);
            if (!payment) continue;
            while (used[payment.id]) payment.id += 1;
            used[payment.id] = true;
            payments.push(payment);
        }
        payments.sort(function (a, b) { return a.at - b.at || a.id - b.id; });

        return {
            id: id,
            party: cleanText(raw.party, 80),
            phone: cleanText(raw.phone, 24),
            number: cleanText(raw.number, 40),
            total: toAmount(raw.total),
            dueDate: normalizeDate(raw.dueDate),
            mode: normalizeMode(raw.mode),
            notes: cleanText(raw.notes, 300),
            payments: payments,
            createdAt: createdAt,
            updatedAt: updatedAt
        };
    }

    function paidAmount(bill) {
        if (!bill || !Array.isArray(bill.payments)) return 0;
        var sum = 0;
        for (var i = 0; i < bill.payments.length; i++) sum += toAmount(bill.payments[i].amount);
        return roundMoney(sum);
    }

    function remainingAmount(bill) {
        if (!bill) return 0;
        return roundMoney(Math.max(0, toAmount(bill.total) - paidAmount(bill)));
    }

    function statusKey(bill) {
        var paid = paidAmount(bill);
        var total = toAmount(bill && bill.total);
        if (!(paid > 0)) return 'unpaid';
        if (paid + 0.004 >= total) return 'paid';
        return 'partial';
    }

    function isOverdue(bill, now) {
        if (!bill || statusKey(bill) === 'paid' || !bill.dueDate) return false;
        return bill.dueDate < todayIso(now);
    }

    function partyKey(bill) {
        if (!bill) return 'unknown';
        var phone = normalizePhone(bill.phone);
        if (phone.length >= 10) return 'p:' + phone.slice(-10);
        var name = String(bill.party || '').trim().toLowerCase().replace(/\s+/g, ' ');
        return 'n:' + (name || 'unknown');
    }

    function partyName(bill) {
        return cleanText(bill && (bill.party || bill.phone), 80) || 'Party';
    }

    function normalizePhone(value) {
        var digits = String(value == null ? '' : value).replace(/\D/g, '');
        if (!digits) return '';
        while (digits.charAt(0) === '0') digits = digits.slice(1);
        if (digits.length === 10) return '91' + digits;
        if (digits.length === 12 && digits.slice(0, 2) === '91') return digits;
        if (digits.length > 12 && digits.slice(0, 2) === '91') return digits.slice(0, 15);
        if (digits.length >= 11 && digits.length <= 15) return digits;
        return digits.length >= 10 ? digits.slice(-12) : '';
    }

    function whatsappUrl(phone, text) {
        var number = normalizePhone(phone);
        var body = encodeURIComponent(String(text == null ? '' : text));
        return number
            ? 'https://api.whatsapp.com/send?phone=' + number + '&text=' + body
            : 'https://api.whatsapp.com/send?text=' + body;
    }

    function billLabel(bill) {
        if (!bill) return '';
        return bill.number ? String(bill.number) : '#' + String(bill.id).slice(-5);
    }

    function summary(bills, now) {
        var list = Array.isArray(bills) ? bills : [];
        var result = {
            billCount: list.length,
            totalBilled: 0,
            collected: 0,
            pending: 0,
            overdueAmount: 0,
            overdueBills: 0,
            openBills: 0,
            parties: 0,
            totalParties: 0,
            unpaidCount: 0,
            partialCount: 0,
            paidCount: 0
        };
        var partySeen = {};
        var allPartySeen = {};
        for (var i = 0; i < list.length; i++) {
            var bill = list[i];
            var total = toAmount(bill.total);
            var paid = paidAmount(bill);
            var remaining = remainingAmount(bill);
            var status = statusKey(bill);
            var allKey = partyKey(bill);
            if (!allPartySeen[allKey]) {
                allPartySeen[allKey] = true;
                result.totalParties += 1;
            }
            result.totalBilled = roundMoney(result.totalBilled + total);
            result.collected = roundMoney(result.collected + paid);
            if (status === 'paid') {
                result.paidCount += 1;
            } else {
                result.openBills += 1;
                result.pending = roundMoney(result.pending + remaining);
                if (status === 'unpaid') result.unpaidCount += 1;
                else result.partialCount += 1;
                var key = partyKey(bill);
                if (!partySeen[key]) {
                    partySeen[key] = true;
                    result.parties += 1;
                }
                if (isOverdue(bill, now)) {
                    result.overdueBills += 1;
                    result.overdueAmount = roundMoney(result.overdueAmount + remaining);
                }
            }
        }
        return result;
    }

    function groupByParty(bills) {
        var list = Array.isArray(bills) ? bills : [];
        var groups = [];
        var index = {};
        for (var i = 0; i < list.length; i++) {
            var bill = list[i];
            var key = partyKey(bill);
            if (!index[key]) {
                index[key] = {
                    key: key,
                    name: partyName(bill),
                    phone: bill.phone || '',
                    bills: [],
                    pending: 0,
                    collected: 0,
                    overdue: 0
                };
                groups.push(index[key]);
            }
            var group = index[key];
            group.bills.push(bill);
            group.collected = roundMoney(group.collected + paidAmount(bill));
            group.pending = roundMoney(group.pending + remainingAmount(bill));
            if (isOverdue(bill, Date.now())) group.overdue = roundMoney(group.overdue + remainingAmount(bill));
            if (!group.phone && bill.phone) group.phone = bill.phone;
            if (bill.dueDate) {
                if (!group.nextDue || bill.dueDate < group.nextDue) group.nextDue = bill.dueDate;
            }
        }
        groups.sort(function (a, b) {
            if ((a.pending > 0) !== (b.pending > 0)) return a.pending > 0 ? -1 : 1;
            if (b.pending !== a.pending) return b.pending - a.pending;
            return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
        });
        return groups;
    }

    function matchesQuery(bill, tokens) {
        if (!tokens || !tokens.length) return true;
        var parts = [
            bill.party, bill.phone, bill.number, bill.notes, bill.mode,
            statusKey(bill), formatMoney(bill.total), formatMoney(paidAmount(bill)),
            formatMoney(remainingAmount(bill)), bill.dueDate
        ];
        var payments = Array.isArray(bill.payments) ? bill.payments : [];
        for (var i = 0; i < payments.length; i++) {
            parts.push(payments[i].note, payments[i].mode, formatMoney(payments[i].amount));
        }
        var haystack = parts.join(' ').toLowerCase();
        for (var t = 0; t < tokens.length; t++) {
            if (haystack.indexOf(tokens[t]) === -1) return false;
        }
        return true;
    }

    function filterBills(bills, filter, query, now) {
        var list = Array.isArray(bills) ? bills : [];
        var tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
        var mode = filter || 'all';
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var bill = list[i];
            if (mode === 'overdue') {
                if (!isOverdue(bill, now)) continue;
            } else if (mode !== 'all' && statusKey(bill) !== mode) {
                continue;
            }
            if (!matchesQuery(bill, tokens)) continue;
            out.push(bill);
        }
        return out;
    }

    function sortBills(bills, now) {
        var list = Array.isArray(bills) ? bills.slice() : [];
        return list.sort(function (a, b) {
            var aPaid = statusKey(a) === 'paid';
            var bPaid = statusKey(b) === 'paid';
            if (aPaid !== bPaid) return aPaid ? 1 : -1;
            var aOver = isOverdue(a, now);
            var bOver = isOverdue(b, now);
            if (aOver !== bOver) return aOver ? -1 : 1;
            if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
            if (a.dueDate && !b.dueDate) return -1;
            if (!a.dueDate && b.dueDate) return 1;
            return (b.createdAt || 0) - (a.createdAt || 0);
        });
    }

    function statusLabel(bill, lang) {
        var text = TEXT[lang === 'hi' ? 'hi' : 'en'];
        var status = statusKey(bill);
        if (status === 'paid') return text.statusPaid;
        if (status === 'partial') return text.statusPartial;
        return text.statusUnpaid;
    }

    function statementText(bills, options) {
        var opts = options || {};
        var lang = opts.lang === 'hi' ? 'hi' : 'en';
        var text = TEXT[lang];
        var list = Array.isArray(bills) ? bills.slice() : [];
        list.sort(function (a, b) {
            return (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.id - b.id;
        });
        var group = list.length ? groupByParty(list)[0] : null;
        var name = opts.party || (group && group.name) || 'Party';
        var phone = opts.phone || (group && group.phone) || '';
        var totals = summary(list, opts.now);
        var lines = [];
        lines.push('*' + text.statement + '*');
        lines.push(name);
        if (phone) lines.push(text.phone + ': ' + phone);
        lines.push(text.asOf + ' ' + formatDate(new Date(opts.now || Date.now()), lang));
        lines.push('');

        for (var i = 0; i < list.length; i++) {
            var bill = list[i];
            lines.push((i + 1) + '. ' + text.bill + ' ' + billLabel(bill));
            lines.push(text.total + ': ' + formatMoney(bill.total));
            lines.push(text.paid + ': ' + formatMoney(paidAmount(bill)));
            lines.push(text.due + ': ' + formatMoney(remainingAmount(bill)));
            lines.push(text.dueDate + ': ' + (bill.dueDate ? formatDate(bill.dueDate, lang) : text.noDue));
            lines.push(text.status + ': ' + statusLabel(bill, lang));
            var payments = Array.isArray(bill.payments) ? bill.payments : [];
            if (payments.length) {
                lines.push(text.payments + ':');
                for (var p = 0; p < payments.length; p++) {
                    var payment = payments[p];
                    lines.push('  \u2022 ' + formatDate(new Date(payment.at), lang) + ' \u2014 ' +
                        formatMoney(payment.amount) + ' (' + payment.mode + ')' +
                        (payment.note ? ' \u2013 ' + payment.note : ''));
                }
            } else {
                lines.push(text.noPayments);
            }
            lines.push('');
        }

        lines.push(text.totalBilled + ': ' + formatMoney(totals.totalBilled));
        lines.push(text.totalPaid + ': ' + formatMoney(totals.collected));
        lines.push(text.pending + ': ' + formatMoney(totals.pending));
        return lines.join('\n');
    }

    return {
        MODES: MODES,
        roundMoney: roundMoney,
        toAmount: toAmount,
        formatMoney: formatMoney,
        todayIso: todayIso,
        normalizeDate: normalizeDate,
        dateFromIso: dateFromIso,
        formatDate: formatDate,
        normalizeMode: normalizeMode,
        normalizeBill: normalizeBill,
        paidAmount: paidAmount,
        remainingAmount: remainingAmount,
        statusKey: statusKey,
        statusLabel: statusLabel,
        isOverdue: isOverdue,
        partyKey: partyKey,
        partyName: partyName,
        normalizePhone: normalizePhone,
        whatsappUrl: whatsappUrl,
        billLabel: billLabel,
        summary: summary,
        groupByParty: groupByParty,
        matchesQuery: matchesQuery,
        filterBills: filterBills,
        sortBills: sortBills,
        statementText: statementText
    };
}));
