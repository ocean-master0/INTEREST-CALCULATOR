'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/static/js/calc-core.js');

function near(actual, expected, epsilon = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= epsilon,
        `expected ${actual} to be within ${epsilon} of ${expected}`);
}

test('simple interest: standard case', () => {
    const out = core.simpleInterest(100000, 10, 2);
    near(out.interest, 20000);
    near(out.total, 120000);
});

test('simple interest: zero rate and zero time', () => {
    near(core.simpleInterest(50000, 0, 5).interest, 0);
    near(core.simpleInterest(50000, 12, 0).interest, 0);
});

test('compound interest: annual compounding', () => {
    const out = core.compoundInterest(100000, 10, 2, 'Annually');
    near(out.interest, 21000);
    near(out.total, 121000);
});

test('compound interest: quarterly compounding', () => {
    const out = core.compoundInterest(100000, 12, 1, 'Quarterly');
    near(out.interest, 12550.881, 1e-6);
    near(out.total, 112550.881, 1e-6);
});

test('compound interest: zero rate returns principal', () => {
    const out = core.compoundInterest(100000, 0, 5, 'Monthly');
    near(out.interest, 0);
    near(out.total, 100000);
});

test('calculateInterest: monthly is better than annual for the same rate', () => {
    const annual = core.calculateInterest({
        principal: 100000, rate: 12, time: 1, timeUnit: 'Years',
        type: 'compound', frequency: 'Annually'
    });
    const monthly = core.calculateInterest({
        principal: 100000, rate: 12, time: 1, timeUnit: 'Years',
        type: 'compound', frequency: 'Monthly'
    });
    assert.ok(monthly.interest > annual.interest);
});

test('calculateInterest: time unit conversion (months)', () => {
    const out = core.calculateInterest({
        principal: 120000, rate: 10, time: 6, timeUnit: 'Months', type: 'simple'
    });
    near(out.interest, 6000);
    near(out.timeInYears, 0.5);
});

test('calculateInterest: max time guard', () => {
    const out = core.calculateInterest({
        principal: 1000, rate: 10, time: 1001, timeUnit: 'Years', type: 'simple'
    });
    assert.match(out.error, /too long/i);
});

test('calculateInterest: negative and missing values', () => {
    assert.match(core.calculateInterest({
        principal: -1, rate: 10, time: 1, timeUnit: 'Years', type: 'simple'
    }).error, /negative/i);
    assert.match(core.calculateInterest({
        principal: 1, rate: 10, time: 1, timeUnit: '', type: 'simple'
    }).error, /time unit/i);
});

test('EMI: standard loan', () => {
    const out = core.emi(500000, 8.5, 60);
    near(out.emi, 10258.27, 0.05);
    near(out.totalPayment, out.emi * 60, 1e-6);
    near(out.totalInterest, out.totalPayment - 500000, 1e-6);
});

test('EMI: zero percent loan', () => {
    const out = core.emi(120000, 0, 12);
    near(out.emi, 10000);
    near(out.totalInterest, 0);
    near(out.totalPayment, 120000);
});

test('EMI: invalid inputs', () => {
    assert.equal(core.emi(0, 10, 12).error, 'Please enter valid values');
    assert.equal(core.emi(1000, -1, 12).error, 'Please enter valid values');
    assert.equal(core.emi(1000, 10, 0).error, 'Please enter valid values');
    assert.equal(core.emi(1000, 10, 2.5).error, 'Please enter valid values');
});

test('settlement forward: deducted equals charges, not settlenow', () => {
    const out = core.settlementForward(10000, 250, 100);
    near(out.deducted, 250);
    near(out.available, 9750);
    near(out.percent, 2.5);
});

test('settlement forward: zero collection', () => {
    const out = core.settlementForward(0, 0, 0);
    near(out.available, 0);
    near(out.percent, 0);
});

test('settlement reverse: derives deduction from available amount', () => {
    const out = core.settlementReverse(10000, 9750);
    near(out.deducted, 250);
    near(out.percent, 2.5);
});

test('settlement reverse: rejects available greater than collection', () => {
    assert.ok(core.settlementReverse(1000, 1001).error);
});

test('split: equal shares with tax and tip', () => {
    const out = core.splitBill({
        total: 1000, discount: 100, taxPct: 5, tipPct: 10,
        count: 3, mode: 'equal'
    });
    near(out.subtotal, 900);
    near(out.taxAmount, 45);
    near(out.tipAmount, 90);
    near(out.grandTotal, 1035);
    out.shares.forEach((share) => near(share, 345));
});

test('split: equal rounding adds up to the rounded grand total', () => {
    const out = core.splitBill({
        total: 1000, count: 4, mode: 'equal', roundOff: true
    });
    near(out.grandTotal, 1000);
    assert.equal(out.shares.reduce((a, b) => a + b, 0), 1000);
    assert.deepEqual(out.shares, [250, 250, 250, 250]);
});

test('split: equal rounding handles an uneven total', () => {
    const out = core.splitBill({
        total: 1000, count: 3, mode: 'equal', roundOff: true
    });
    assert.equal(out.shares.reduce((a, b) => a + b, 0), 1000);
    assert.equal(out.shares[0], 334);
});

test('split: custom amounts are normalised to the grand total', () => {
    const out = core.splitBill({
        total: 1000, count: 3, mode: 'custom', values: [1, 2, 3]
    });
    near(out.shares[0], 1000 / 6, 1e-9);
    near(out.shares[1], 2000 / 6, 1e-9);
    near(out.shares[2], 3000 / 6, 1e-9);
    near(out.shares.reduce((a, b) => a + b, 0), 1000, 1e-9);
});

test('split: percentages and ratios', () => {
    const percent = core.splitBill({
        total: 1000, count: 2, mode: 'percent', values: [50, 50]
    });
    near(percent.shares[0], 500);
    near(percent.shares[1], 500);

    const ratio = core.splitBill({
        total: 900, count: 3, mode: 'ratio', values: [1, 1, 1]
    });
    ratio.shares.forEach((share) => near(share, 300));
});

test('split: items with proportional tax', () => {
    const out = core.splitBill({
        total: 1000, taxPct: 10, count: 2, mode: 'items',
        itemShares: [600, 400], proportional: true
    });
    near(out.grandTotal, 1100);
    near(out.shares[0], 660);
    near(out.shares[1], 440);
});

test('split: items with equally shared tax and discount', () => {
    const out = core.splitBill({
        total: 1000, discount: 100, taxPct: 10, count: 2, mode: 'items',
        itemShares: [600, 400], proportional: false
    });
    near(out.subtotal, 900);
    near(out.taxAmount, 90);
    near(out.grandTotal, 990);
    near(out.shares[0], 585);
    near(out.shares[1], 405);
    near(out.shares.reduce((a, b) => a + b, 0), 990);
});

test('split: discount is clamped to the total', () => {
    const out = core.splitBill({
        total: 500, discount: 900, count: 2, mode: 'equal'
    });
    near(out.discount, 500);
    near(out.grandTotal, 0);
});

test('split: invalid and empty custom values', () => {
    assert.ok(core.splitBill({ total: 0, count: 2, mode: 'equal' }).error);
    assert.equal(core.splitBill({ total: 100, count: 2, mode: 'custom', values: [0, 0] }).error, 'empty');
    assert.equal(core.splitBill({ total: 100, count: 2, mode: 'items', itemShares: [0, 0] }).error, 'empty');
});
