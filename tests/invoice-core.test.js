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

test('invoice: rupee inputs use half-up rounding at half-paise boundaries', () => {
    assert.equal(core.round2('1.005'), 1.01);
    assert.equal(core.round2('1.004'), 1);
});

test('invoice: amount in words uses Indian groups and preserves paise', () => {
    assert.equal(core.amountInWords(0), 'Rupees Zero Only');
    assert.equal(core.amountInWords(200), 'Rupees Two Hundred Only');
    assert.equal(core.amountInWords(236.05), 'Rupees Two Hundred Thirty Six and Five Paise Only');
    assert.equal(core.amountInWords(12345678), 'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only');
    assert.equal(core.amountInWords(1.01), 'Rupee One and One Paisa Only');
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

test('invoice: invalid dates and item counts are rejected instead of normalized or truncated', () => {
    assert.equal(core.normalizeDate('2026-02-31'), '');
    assert.equal(core.normalizeDate('2024-02-29'), '2024-02-29');
    assert.equal(core.normalizeInvoice(invoice({
        items: Array.from({ length: core.MAX_ITEMS + 1 }, () => ({ desc: 'Item', qty: 1, rate: 1 }))
    })), null);
    assert.equal(core.calculateInvoice(invoice({
        items: Array.from({ length: core.MAX_ITEMS + 1 }, () => ({ desc: 'Item', qty: 1, rate: 1 }))
    })).error, 'invalid');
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

test('invoice: signature is bounded, normalized, and optional for legacy invoices', () => {
    const signature = 'data:image/png;base64,Zm9v';
    assert.equal(core.normalizeProfile({ name: 'Shop', signature }).signature, signature);
    assert.equal(core.normalizeProfile({ signature: 'javascript:alert(1)' }).signature, '');
    assert.equal(core.normalizeProfile({
        signature: 'data:image/png;base64,' + 'a'.repeat(160001)
    }).signature, '');
    assert.equal(core.normalizeInvoice(invoice()).business.signature, '');
    assert.equal(core.normalizeInvoice(invoice({
        business: { name: 'Shop', signature }
    })).business.signature, signature);
});

test('invoice: watermark accepts bounded image data and rejects unsafe or oversized values', () => {
    const watermark = 'data:image/png;base64,Zm9v';
    assert.equal(core.normalizeInvoice(invoice({ watermark })).watermark, watermark);
    assert.equal(core.normalizeInvoice(invoice({ watermark: 'javascript:alert(1)' })).watermark, '');
    assert.equal(core.normalizeInvoice(invoice({ watermark: 'data:image/png;base64,' + 'a'.repeat(160001) })).watermark, '');
    assert.equal(core.normalizeInvoice(invoice()).watermark, '');
});

test('invoice: share text includes totals and items', () => {
    const inv = core.normalizeInvoice(invoice());
    const text = core.invoiceText(inv, core.calculateInvoice(inv), 'en');
    assert.match(text, /INVOICE INV-261209-001/);
    assert.match(text, /Rice/);
    assert.match(text, /Total: \u20B9236/);
});

test('invoice: item-wise GST taxes every line at its own rate', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        items: [
            { desc: 'Rice', qty: 1, rate: 100, gstRate: 5 },
            { desc: 'Soap', qty: 1, rate: 100, gstRate: 12 }
        ]
    }));
    assert.equal(result.error, null);
    assert.equal(result.subtotal, 200);
    assert.equal(result.taxable, 200);
    assert.equal(result.tax, 17);
    assert.equal(result.cgst, 8.5);
    assert.equal(result.sgst, 8.5);
    assert.equal(result.total, 217);
    assert.deepEqual(result.gstRates, [5, 12]);
    assert.equal(result.mixedGst, true);
    assert.equal(result.gstScope, 'item');
    assert.equal(result.groups[0].tax, 5);
    assert.equal(result.groups[1].tax, 12);
});

test('invoice: item-wise inclusive GST is extracted per rate', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        gstMode: 'inclusive',
        items: [
            { desc: '5% item', qty: 1, rate: 105, gstRate: 5 },
            { desc: '12% item', qty: 1, rate: 112, gstRate: 12 }
        ]
    }));
    assert.equal(result.subtotal, 217);
    assert.equal(result.taxable, 200);
    assert.equal(result.tax, 17);
    assert.equal(result.total, 217);
    assert.equal(result.groups[0].taxable, 100);
    assert.equal(result.groups[1].taxable, 100);
});

test('invoice: bill discount is shared across item GST rates by value', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        discount: 40,
        items: [
            { desc: '5% item', qty: 1, rate: 100, gstRate: 5 },
            { desc: '12% item', qty: 1, rate: 300, gstRate: 12 }
        ]
    }));
    assert.equal(result.discount, 40);
    assert.equal(result.groups[0].discount, 10);
    assert.equal(result.groups[1].discount, 30);
    assert.equal(result.taxable, 360);
    assert.equal(result.tax, 36.9);
    assert.equal(result.cgst, 18.45);
    assert.equal(result.sgst, 18.45);
    assert.equal(result.total, 396.9);
});

test('invoice: a near-total discount is allocated down to the last paisa', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        discount: 99.99,
        items: [
            { desc: 'A', qty: 1, rate: 33.33, gstRate: 5 },
            { desc: 'B', qty: 1, rate: 33.33, gstRate: 12 },
            { desc: 'C', qty: 1, rate: 33.34, gstRate: 18 }
        ]
    }));
    const allocated = result.groups.reduce((sum, group) => sum + group.discount, 0);
    assert.equal(result.subtotal, 100);
    assert.equal(result.discount, 99.99);
    assert.equal(Math.round(allocated * 100) / 100, 99.99);
    assert.equal(result.taxable, 0.01);
    assert.equal(result.total, 0.01);
    result.groups.forEach((group) => {
        assert.ok(group.discount <= group.amount);
    });
});

test('invoice: item-wise IGST stays in one tax bucket per rate', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        gstType: 'igst',
        items: [
            { desc: '5% item', qty: 1, rate: 100, gstRate: 5 },
            { desc: '12% item', qty: 1, rate: 100, gstRate: 12 }
        ]
    }));
    assert.equal(result.igst, 17);
    assert.equal(result.cgst, 0);
    assert.equal(result.sgst, 0);
    assert.equal(result.total, 217);
});

test('invoice: a missing item rate falls back to the bill rate, explicit 0% stays 0%', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        gstRate: 18,
        items: [
            { desc: 'Default rate', qty: 1, rate: 100 },
            { desc: 'Zero rate', qty: 1, rate: 100, gstRate: 0 }
        ]
    }));
    assert.equal(result.taxable, 200);
    assert.equal(result.tax, 18);
    assert.equal(result.total, 218);
    assert.deepEqual(result.gstRates, [18]);
    assert.equal(result.groups.length, 2);
});

test('invoice: item-wise mixed rates still round off the grand total exactly', () => {
    const result = core.calculateInvoice(invoice({
        gstScope: 'item',
        roundOff: true,
        items: [
            { desc: '5% item', qty: 1, rate: 99.99, gstRate: 5 },
            { desc: '12% item', qty: 1, rate: 99.99, gstRate: 12 }
        ]
    }));
    assert.equal(result.subtotal, 199.98);
    assert.equal(result.tax, 17);
    assert.equal(result.totalBeforeRound, 216.98);
    assert.equal(result.total, 217);
    assert.equal(result.roundOff, 0.02);
});

test('invoice: normalizeInvoice keeps item GST scope and per-item rates', () => {
    const next = core.normalizeInvoice({
        items: [
            { desc: 'A', qty: 1, rate: 100, gstRate: '12.5' },
            { desc: 'B', qty: 1, rate: 100 }
        ],
        gstScope: 'item'
    });
    assert.equal(next.version, 2);
    assert.equal(next.gstScope, 'item');
    assert.equal(next.items[0].gstRate, 12.5);
    assert.equal(next.items[1].gstRate, null);

    const legacy = core.normalizeInvoice({
        items: [{ desc: 'A', qty: 1, rate: 100 }]
    });
    assert.equal(legacy.gstScope, 'bill');
    assert.equal(legacy.items[0].gstRate, null);
});

test('invoice: single-rate bill keeps the old tax and total path', () => {
    const bill = invoice({ discount: 20 });
    const result = core.calculateInvoice(bill);
    assert.equal(result.subtotal, 200);
    assert.equal(result.discount, 20);
    assert.equal(result.taxable, 180);
    assert.equal(result.tax, 32.4);
    assert.equal(result.total, 212.4);
    assert.equal(result.groups.length, 1);
    assert.deepEqual(result.gstRates, [18]);
    assert.equal(result.mixedGst, false);
});

test('invoice: mixed-rate share text lists each CGST and SGST slab', () => {
    const bill = invoice({
        gstScope: 'item',
        items: [
            { desc: 'Rice', qty: 1, rate: 100, gstRate: 5 },
            { desc: 'Soap', qty: 1, rate: 100, gstRate: 12 }
        ]
    });
    const text = core.invoiceText(bill, core.calculateInvoice(bill), 'en');
    assert.match(text, /GST 5%/);
    assert.match(text, /CGST \(2\.5%\)/);
    assert.match(text, /SGST \(6%\)/);
    assert.match(text, /Total: \u20B9217/);
});
