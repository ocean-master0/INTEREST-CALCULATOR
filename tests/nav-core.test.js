const test = require('node:test');
const assert = require('node:assert/strict');
const nav = require('../web/static/js/nav-core.js');

test('nav: default quick set keeps the five primary calculators', () => {
    const state = nav.defaultState();
    assert.deepEqual(state.quick, ['interest', 'emi', 'settlement', 'split', 'discount']);
    assert.deepEqual(nav.menuTabs(state), ['invoice', 'compare', 'normal']);
    assert.equal(state.counts.interest, 0);
});

test('nav: normalizeState repairs duplicates, unknown keys and short lists', () => {
    const state = nav.normalizeState({
        quick: ['compare', 'compare', 'interest', 'unknown'],
        counts: { interest: 4.9, emi: -2, bad: 100 }
    });
    assert.deepEqual(state.quick, ['interest', 'emi', 'settlement', 'split', 'compare']);
    assert.equal(state.counts.interest, 4);
    assert.equal(state.counts.emi, 0);
    assert.equal(state.counts.bad, undefined);
});

test('nav: normalizeState trims an overlong quick list to the first five canonical tabs', () => {
    const state = nav.normalizeState({
        quick: ['compare', 'normal', 'discount', 'split', 'settlement', 'emi', 'interest']
    });
    assert.deepEqual(state.quick, ['interest', 'emi', 'settlement', 'split', 'discount']);
    assert.deepEqual(nav.menuTabs(state), ['invoice', 'compare', 'normal']);
});

test('nav: using a quick tab only increments its counter', () => {
    const state = nav.recordUsage(nav.defaultState(), 'split');
    assert.equal(state.counts.split, 1);
    assert.deepEqual(state.quick, nav.DEFAULT_QUICK);
});

test('nav: menu tab needs the minimum uses before promotion', () => {
    let state = nav.defaultState();
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    assert.equal(state.counts.compare, 2);
    assert.equal(state.quick.indexOf('compare'), -1);
});

test('nav: menu tab is promoted once it clears uses and margin', () => {
    let state = nav.defaultState();
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    assert.equal(state.counts.compare, 3);
    assert.deepEqual(state.quick, ['emi', 'settlement', 'split', 'discount', 'compare']);
    assert.deepEqual(nav.menuTabs(state), ['interest', 'invoice', 'normal']);
});

test('nav: margin prevents a busy but not-dominant tab from displacing one', () => {
    let state = nav.defaultState();
    state.counts = {
        interest: 2,
        emi: 2,
        settlement: 2,
        split: 2,
        discount: 2,
        compare: 2,
        normal: 0
    };
    state = nav.recordUsage(state, 'compare');
    assert.equal(state.counts.compare, 3);
    assert.equal(state.quick.indexOf('compare'), -1);
});

test('nav: promotion replaces the weakest quick tab, not a random one', () => {
    let state = nav.defaultState();
    state.counts = {
        interest: 1,
        emi: 9,
        settlement: 4,
        split: 6,
        discount: 2,
        compare: 0,
        normal: 0
    };
    state.counts.compare = 3;
    state = nav.recordUsage(state, 'compare'); // 4 uses, weakest interest = 1
    assert.deepEqual(state.quick, ['emi', 'settlement', 'split', 'discount', 'compare']);
});

test('nav: hysteresis stops a demoted tab bouncing back immediately', () => {
    let state = nav.defaultState();
    state.counts = {
        interest: 0,
        emi: 2,
        settlement: 2,
        split: 2,
        discount: 2,
        compare: 0,
        normal: 0
    };
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare'); // 3 uses vs weakest interest 0 -> promote
    assert.deepEqual(state.quick, ['emi', 'settlement', 'split', 'discount', 'compare']);

    state = nav.recordUsage(state, 'interest'); // 1 use: not enough to return
    assert.equal(state.quick.indexOf('interest'), -1);
    assert.deepEqual(state.quick, ['emi', 'settlement', 'split', 'discount', 'compare']);
});

test('nav: the menu-only calculators can all reach the bar', () => {
    let state = nav.defaultState();
    state.counts = {
        interest: 0,
        emi: 0,
        settlement: 0,
        split: 0,
        discount: 0,
        compare: 0,
        normal: 0
    };
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    assert.deepEqual(state.quick, ['emi', 'settlement', 'split', 'discount', 'compare']);

    state = nav.recordUsage(state, 'normal');
    state = nav.recordUsage(state, 'normal');
    state = nav.recordUsage(state, 'normal');
    assert.deepEqual(state.quick, ['settlement', 'split', 'discount', 'compare', 'normal']);
    assert.deepEqual(nav.menuTabs(state), ['interest', 'emi', 'invoice']);
});

test('nav: quick tabs stay in canonical order regardless of use order', () => {
    let state = nav.defaultState();
    state = nav.recordUsage(state, 'normal');
    state = nav.recordUsage(state, 'normal');
    state = nav.recordUsage(state, 'normal');
    assert.deepEqual(state.quick, [
        'emi', 'settlement', 'split', 'discount', 'normal'
    ]);
    assert.deepEqual(nav.quickTabs(state), nav.canonicalOrder(state.quick));
});

test('nav: history types map to calculator tabs', () => {
    assert.equal(nav.historyKey('Interest'), 'interest');
    assert.equal(nav.historyKey('EMI'), 'emi');
    assert.equal(nav.historyKey('Settlement'), 'settlement');
    assert.equal(nav.historyKey('Bill Split'), 'split');
    assert.equal(nav.historyKey('Discount'), 'discount');
    assert.equal(nav.historyKey('Invoice'), 'invoice');
    assert.equal(nav.historyKey('Comparison'), 'compare');
    assert.equal(nav.historyKey('Calculator'), 'normal');
    assert.equal(nav.historyKey('Something else'), null);
    assert.equal(nav.historyKey(null), null);
});

test('nav: invalid usage keys do not change counts', () => {
    const before = nav.defaultState();
    const after = nav.recordUsage(before, 'settings');
    assert.deepEqual(after, before);
});

test('nav: reset returns a clean default state', () => {
    let state = nav.recordUsage(nav.defaultState(), 'compare');
    state = nav.recordUsage(state, 'compare');
    state = nav.recordUsage(state, 'compare');
    const fresh = nav.resetState();
    assert.deepEqual(fresh, nav.defaultState());
    assert.equal(fresh.counts.compare, 0);
});

test('nav: tabMeta returns labels and icons for every calculator', () => {
    nav.TABS.forEach((tab) => {
        const meta = nav.tabMeta(tab.key);
        assert.equal(meta.key, tab.key);
        assert.equal(meta.en, tab.en);
        assert.equal(meta.hi, tab.hi);
        assert.match(meta.icon, /^bi-/);
    });
    assert.equal(nav.tabMeta('missing'), null);
});
