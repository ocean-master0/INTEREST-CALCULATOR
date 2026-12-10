const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/static/js/invoice-core.js');

function invoice(overrides) {
    return Object.assign({
        number: 'INV-261209-001',
        date: '2026-12-09',
        business: {
            name: 'Sharma Traders',
            phone: '98765 43210',
            address: 'Main Market',
            gstin: '22AAAAA0000A1Z5',
            upi: 'sharma@upi',
            logo: ''
        },
        customer: { name: 'Ravi', phone: '9999999999', address: '', gstin: '' },
        items: [{ desc: 'Rice', qty: 2, rate: 100 }],
        gstRate: 18,
        gstMode: 'exclusive',
        gstType: 'cgst_sgst',
        discount: 0,
        roundOff: false,
        notes: ''
    }, overrides || {});
}

test('invoice: exclusive GST splits into CGST and SGST', () => {
    const result = core.calculateInvoice(invoice());
    assert.equal(result.error, null);
    assert.equal(result.subtotal, 200);
    assert.equal(result.taxable, 200);
    assert.equal(result.tax, 36);
    assert.equal(result.cgst, 18);
    assert.equal(result.sgst, 18);
    assert.equal(result.igst, 0);
    assert.equal(result.total, 236);
});

test('invoice: inclusive GST is extracted from the entered amount', () => {
    const result = core.calculateInvoice(invoice({
        items: [{ desc: 'Rice', qty: 1, rate: 236 }],
        gstMode: 'inclusive'
    }));
    assert.equal(result.subtotal, 236);
    assert.equal(result.taxable, 200);
    assert.equal(result.tax, 36);
    assert.equal(result.total, 236);
});

test('invoice: IGST keeps the whole tax in one line', () => {
    const result = core.calculateInvoice(invoice({ gstType: 'igst' }));
    assert.equal(result.igst, 36);
    assert.equal(result.cgst, 0);
    assert.equal(result.sgst, 0);
    assert.equal(result.total, 236);
});

test('invoice: bill discount applies before GST', () => {
    const result = core.calculateInvoice(invoice({ discount: 20 }));
    assert.equal(result.discount, 20);
    assert.equal(result.taxable, 180);
    assert.equal(result.tax, 32.4);
    assert.equal(result.total, 212.4);
});

test('invoice: round-off shows the exact adjustment', () => {
    const result = core.calculateInvoice(invoice({ discount: 20, roundOff: true }));
    assert.equal(result.totalBeforeRound, 212.4);
    assert.equal(result.total, 212);
    assert.equal(result.roundOff, -0.4);
});

test('invoice: a zero rate never creates tax lines', () => {
    const result = core.calculateInvoice(invoice({ gstRate: 0 }));
    assert.equal(result.tax, 0);
    assert.equal(result.cgst, 0);
    assert.equal(result.sgst, 0);
    assert.equal(result.total, 200);
});

test('invoice: empty and invalid bills fail safely', () => {
    assert.equal(core.calculateInvoice(invoice({ items: [] })).error, 'empty');
    assert.equal(core.calculateInvoice(invoice({ items: [{ desc: '', qty: 0, rate: 0 }] })).error, 'empty');
    assert.equal(core.calculateInvoice(null).error, 'invalid');
});

test('invoice: normalizeInvoice caps text and repairs numeric values', () => {
    const inv = core.normalizeInvoice({
        number: 'x'.repeat(80),
        business: { name: 'Shop', upi: 'shop@upi' },
        customer: { name: 'A' },
        items: [{ desc: 'x'.repeat(200), qty: '2.5', rate: '10' }],
        gstRate: '18',
        discount: '5',
        gstMode: 'banana',
        gstType: 'banana',
        roundOff: 1
    });
    assert.equal(inv.number.length, 40);
    assert.equal(inv.items[0].desc.length, 120);
    assert.equal(inv.items[0].qty, 2.5);
    assert.equal(inv.gstMode, 'exclusive');
    assert.equal(inv.gstType, 'cgst_sgst');
    assert.equal(inv.roundOff, false);
});

test('invoice: UPI URI carries payee, amount and bill note', () => {
    const inv = core.normalizeInvoice(invoice());
    const uri = core.upiUri(inv, 236);
    assert.match(uri, /^upi:\/\/pay\?/);
    assert.match(uri, /pa=sharma%40upi/);
    assert.match(uri, /pn=Sharma%20Traders/);
    assert.match(uri, /am=236\.00/);
    assert.match(uri, /cu=INR/);
    assert.match(uri, /tn=Bill%20INV-261209-001/);
    assert.equal(core.upiUri({ business: {} }, 10), '');
});

test('invoice: profile rejects unsafe logo values', () => {
    assert.equal(core.normalizeProfile({ name: 'Shop', logo: 'javascript:alert(1)' }).logo, '');
    assert.equal(core.normalizeProfile(null), null);
});

test('invoice: share text includes totals and items', () => {
    const inv = core.normalizeInvoice(invoice());
    const text = core.invoiceText(inv, core.calculateInvoice(inv), 'en');
    assert.match(text, /INVOICE INV-261209-001/);
    assert.match(text, /Rice/);
    assert.match(text, /Total: \u20B9236/);
});
