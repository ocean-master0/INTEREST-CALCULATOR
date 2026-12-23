const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../web/static/js/ledger-core.js');

function bill(overrides) {
    return ledger.normalizeBill(Object.assign({
        id: 1001,
        party: 'Sharma ji',
        phone: '9876543210',
        number: 'A-12',
        total: 10000,
        dueDate: '2026-12-15',
        mode: 'UPI',
        notes: 'Monthly stock',
        payments: [],
        createdAt: Date.parse('2026-12-01T10:00:00+05:30'),
        updatedAt: Date.parse('2026-12-01T10:00:00+05:30')
    }, overrides || {}));
}

test('ledger: new bill is unpaid and rounds money', () => {
    const b = bill({ total: 999.999 });
    assert.equal(b.total, 1000);
    assert.equal(ledger.paidAmount(b), 0);
    assert.equal(ledger.remainingAmount(b), 1000);
    assert.equal(ledger.statusKey(b), 'unpaid');
});

test('ledger: rupee inputs use half-up rounding at half-paise boundaries', () => {
    assert.equal(ledger.toAmount('1.005'), 1.01);
    assert.equal(ledger.toAmount('1.004'), 1);
});

test('ledger: impossible dates are rejected before overdue comparisons', () => {
    assert.equal(ledger.normalizeDate('2026-02-31'), '');
    assert.equal(ledger.dateFromIso('2026-02-31'), null);
    assert.equal(ledger.normalizeDate('2024-02-29'), '2024-02-29');
    assert.equal(ledger.isOverdue(bill({ dueDate: '2026-02-31' }), new Date(2026, 2, 4)), false);
});

test('ledger: partial payment changes status and remaining', () => {
    const b = bill({
        payments: [
            { id: 1, amount: 2500, at: Date.parse('2026-12-03T10:00:00+05:30'), mode: 'UPI' },
            { id: 2, amount: 500, at: Date.parse('2026-12-04T10:00:00+05:30'), mode: 'Cash' }
        ]
    });
    assert.equal(ledger.paidAmount(b), 3000);
    assert.equal(ledger.remainingAmount(b), 7000);
    assert.equal(ledger.statusKey(b), 'partial');
    assert.equal(ledger.statusLabel(b, 'en'), 'Partially paid');
    assert.equal(ledger.statusLabel(b, 'hi'), 'कुछ जमा');
});

test('ledger: full payment closes the bill even with paise rounding', () => {
    const b = bill({
        total: 100.1,
        payments: [
            { id: 1, amount: 50.05, at: Date.now(), mode: 'Cash' },
            { id: 2, amount: 50.05, at: Date.now(), mode: 'UPI' }
        ]
    });
    assert.equal(ledger.remainingAmount(b), 0);
    assert.equal(ledger.statusKey(b), 'paid');
});

test('ledger: overpayment is clamped in remaining but kept in paid total', () => {
    const b = bill({
        payments: [{ id: 1, amount: 12000, at: Date.now(), mode: 'Card' }]
    });
    assert.equal(ledger.paidAmount(b), 12000);
    assert.equal(ledger.remainingAmount(b), 0);
    assert.equal(ledger.statusKey(b), 'paid');
});

test('ledger: invalid payments are ignored and ids stay unique', () => {
    const b = bill({
        payments: [
            { id: 7, amount: 0, at: Date.now(), mode: 'Cash' },
            { id: 7, amount: 100, at: Date.now(), mode: 'UPI' },
            { id: 7, amount: 200, at: Date.now(), mode: 'UPI' },
            { amount: -5, at: Date.now(), mode: 'Cash' }
        ]
    });
    assert.equal(b.payments.length, 2);
    assert.notEqual(b.payments[0].id, b.payments[1].id);
    assert.equal(ledger.paidAmount(b), 300);
});

test('ledger: overdue ignores paid bills and respects local date', () => {
    const partial = bill({ payments: [{ id: 1, amount: 100, at: Date.now(), mode: 'Cash' }] });
    assert.equal(ledger.isOverdue(partial, new Date(2026, 11, 16)), true);
    const paid = bill({ payments: [{ id: 1, amount: 10000, at: Date.now(), mode: 'Cash' }] });
    assert.equal(ledger.isOverdue(paid, new Date(2026, 11, 16)), false);
    const future = bill({ dueDate: '2026-12-20' });
    assert.equal(ledger.isOverdue(future, new Date(2026, 11, 16)), false);
    const dueToday = bill({ dueDate: '2026-12-16' });
    assert.equal(ledger.isOverdue(dueToday, new Date(2026, 11, 16)), false);
});

test('ledger: summary counts pending parties and overdue amount', () => {
    const now = new Date(2026, 11, 16);
    const list = [
        bill({ id: 1, dueDate: '2026-12-10', total: 1000, payments: [{ id: 11, amount: 400, at: Date.now(), mode: 'Cash' }] }),
        bill({ id: 2, dueDate: '2026-12-20', total: 2000 }),
        bill({ id: 3, party: 'Verma ji', phone: '9123456780', total: 500, payments: [{ id: 31, amount: 500, at: Date.now(), mode: 'UPI' }] }),
        bill({ id: 4, party: 'Gupta ji', phone: '', number: '', total: 800, dueDate: '' })
    ];
    const s = ledger.summary(list, now);
    assert.equal(s.billCount, 4);
    assert.equal(s.totalBilled, 4300);
    assert.equal(s.collected, 900);
    assert.equal(s.pending, 3400);
    assert.equal(s.parties, 2);
    assert.equal(s.totalParties, 3);
    assert.equal(s.openBills, 3);
    assert.equal(s.unpaidCount, 2);
    assert.equal(s.partialCount, 1);
    assert.equal(s.paidCount, 1);
    assert.equal(s.overdueBills, 1);
    assert.equal(s.overdueAmount, 600);
});

test('ledger: party grouping merges bills by phone', () => {
    const list = [
        bill({ id: 1, party: 'Sharma Ji', total: 1000 }),
        bill({ id: 2, party: 'Sharma ji', total: 2000, phone: '+91 98765 43210' }),
        bill({ id: 3, party: 'Verma ji', phone: '9123456780', total: 500 })
    ];
    const groups = ledger.groupByParty(list);
    const sharma = groups.find(g => g.name.toLowerCase().indexOf('sharma') === 0);
    assert.ok(sharma);
    assert.equal(sharma.bills.length, 2);
    assert.equal(sharma.pending, 3000);
    assert.equal(groups.length, 2);
});

test('ledger: filter by status, overdue and search tokens', () => {
    const now = new Date(2026, 11, 16);
    const list = [
        bill({ id: 1, dueDate: '2026-12-10' }),
        bill({ id: 2, dueDate: '2026-12-20', total: 2000, payments: [{ id: 21, amount: 500, at: Date.now(), mode: 'Cash' }] }),
        bill({ id: 3, party: 'Verma ji', phone: '9123456780', number: '', total: 500, payments: [{ id: 31, amount: 500, at: Date.now(), mode: 'UPI' }] })
    ];
    assert.deepEqual(ledger.filterBills(list, 'overdue', '', now).map(b => b.id), [1]);
    assert.deepEqual(ledger.filterBills(list, 'partial', '', now).map(b => b.id), [2]);
    assert.deepEqual(ledger.filterBills(list, 'paid', '', now).map(b => b.id), [3]);
    assert.deepEqual(ledger.filterBills(list, 'all', 'verma upi', now).map(b => b.id), [3]);
    assert.deepEqual(ledger.filterBills(list, 'all', 'a-12', now).map(b => b.id), [1, 2]);
});

test('ledger: sort puts overdue first, paid last', () => {
    const now = new Date(2026, 11, 16);
    const list = [
        bill({ id: 1, dueDate: '2026-12-20' }),
        bill({ id: 2, dueDate: '2026-12-10' }),
        bill({ id: 3, dueDate: '', payments: [{ id: 31, amount: 10000, at: Date.now(), mode: 'UPI' }] }),
        bill({ id: 4, dueDate: '2026-12-18' })
    ];
    assert.deepEqual(ledger.sortBills(list, now).map(b => b.id), [2, 4, 1, 3]);
});

test('ledger: phone normalization and WhatsApp URL', () => {
    assert.equal(ledger.normalizePhone('98765 43210'), '919876543210');
    assert.equal(ledger.normalizePhone('+91 98765 43210'), '919876543210');
    assert.equal(ledger.normalizePhone('09876543210'), '919876543210');
    assert.equal(ledger.normalizePhone(''), '');
    const url = ledger.whatsappUrl('9876543210', 'Hello & welcome');
    assert.ok(url.indexOf('phone=919876543210') !== -1);
    assert.ok(url.indexOf('Hello%20%26%20welcome') !== -1);
    assert.ok(ledger.whatsappUrl('', 'Hi').indexOf('text=Hi') !== -1);
});

test('ledger: statement contains party, bills, payments and totals', () => {
    const list = [
        bill({
            id: 1,
            total: 10000,
            dueDate: '2026-12-15',
            payments: [{ id: 11, amount: 4000, at: Date.parse('2026-12-03T10:00:00+05:30'), mode: 'UPI', note: 'Advance' }]
        }),
        bill({
            id: 2,
            number: 'A-13',
            total: 2500,
            dueDate: '2026-12-20',
            payments: []
        })
    ];
    const text = ledger.statementText(list, {
        lang: 'en',
        party: 'Sharma ji',
        phone: '9876543210',
        now: new Date(2026, 11, 9)
    });
    assert.ok(text.indexOf('KHATA STATEMENT') !== -1);
    assert.ok(text.indexOf('Sharma ji') !== -1);
    assert.ok(text.indexOf('A-12') !== -1);
    assert.ok(text.indexOf('A-13') !== -1);
    assert.ok(text.indexOf('Advance') !== -1);
    assert.ok(text.indexOf('Total billed:') !== -1);
    assert.ok(text.indexOf('Pending:') !== -1);
    assert.ok(text.indexOf('Partially paid') !== -1);
});

test('ledger: Hindi statement uses Hindi labels', () => {
    const text = ledger.statementText([bill()], {
        lang: 'hi',
        party: 'शर्मा जी',
        now: new Date(2026, 11, 9)
    });
    assert.ok(text.indexOf('खाता स्टेटमेंट') !== -1);
    assert.ok(text.indexOf('कुल बिल') !== -1);
    assert.ok(text.indexOf('बाकी') !== -1);
});

test('ledger: normalization caps text and fills a missing id', () => {
    const b = ledger.normalizeBill({
        party: 'x'.repeat(200),
        phone: '9'.repeat(80),
        number: 'n'.repeat(100),
        notes: 'z'.repeat(900),
        total: -10
    });
    assert.ok(b);
    assert.equal(b.party.length, 80);
    assert.equal(b.phone.length, 24);
    assert.equal(b.number.length, 40);
    assert.equal(b.notes.length, 300);
    assert.equal(b.total, 0);
    assert.ok(b.id > 0);
});
