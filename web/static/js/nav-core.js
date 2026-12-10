/*
 * Adaptive bottom-navigation rules for the interest calculator.
 *
 * Kept as a small UMD module so the Android WebView (including Chrome 58 /
 * Android 8) and the Node test suite share the same promotion rules.
 * No optional chaining or nullish coalescing here: this file is loaded
 * without Babel.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICNavCore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var TABS = [
        { key: 'interest', en: 'Interest', hi: '\u092C\u094D\u092F\u093E\u091C', icon: 'bi-percent' },
        { key: 'emi', en: 'EMI', hi: 'EMI', icon: 'bi-bank' },
        { key: 'settlement', en: 'Settle', hi: '\u0938\u0947\u091F\u0932', icon: 'bi-wallet2' },
        { key: 'split', en: 'Split', hi: '\u0938\u094D\u092A\u094D\u0932\u093F\u091F', icon: 'bi-people-fill' },
        { key: 'discount', en: 'Discount', hi: '\u091B\u0942\u091F', icon: 'bi-tags-fill' },
        { key: 'invoice', en: 'Invoice', hi: '\u092C\u093F\u0932', icon: 'bi-receipt-cutoff' },
        { key: 'compare', en: 'Compare', hi: '\u0924\u0941\u0932\u0928\u093E', icon: 'bi-bar-chart-line' },
        { key: 'normal', en: 'Calc', hi: '\u0915\u0948\u0932\u094D\u0915', icon: 'bi-calculator' }
    ];

    var KEYS = [];
    var INDEX = {};
    var META = {};
    var i;
    for (i = 0; i < TABS.length; i++) {
        KEYS.push(TABS[i].key);
        INDEX[TABS[i].key] = i;
        META[TABS[i].key] = TABS[i];
    }

    var DEFAULT_QUICK = ['interest', 'emi', 'settlement', 'split', 'discount'];
    var QUICK_COUNT = 5;
    var STATE_VERSION = 1;

    // A menu tab must be used at least this many times, and must lead the
    // weakest quick tab by this margin, before it can take a quick slot.
    // The margin is the hysteresis that stops tabs flipping on every tap.
    var MIN_PROMOTE_USES = 3;
    var PROMOTE_MARGIN = 2;

    var HISTORY_KEYS = {
        'Interest': 'interest',
        'EMI': 'emi',
        'Settlement': 'settlement',
        'Bill Split': 'split',
        'Discount': 'discount',
        'Invoice': 'invoice',
        'Comparison': 'compare',
        'Calculator': 'normal',
        'interest': 'interest',
        'emi': 'emi',
        'settlement': 'settlement',
        'split': 'split',
        'discount': 'discount',
        'invoice': 'invoice',
        'compare': 'compare',
        'normal': 'normal'
    };

    function isTab(key) {
        return typeof key === 'string' && Object.prototype.hasOwnProperty.call(INDEX, key);
    }

    function canonicalOrder(keys) {
        var seen = {};
        var picked = [];
        var j;
        for (j = 0; j < keys.length; j++) {
            var key = keys[j];
            if (isTab(key) && !seen[key]) {
                seen[key] = true;
                picked.push(key);
            }
        }
        picked.sort(function (a, b) { return INDEX[a] - INDEX[b]; });
        return picked;
    }

    function normalizeQuick(rawQuick) {
        var selected = [];
        var j;
        if (Array.isArray(rawQuick)) {
            for (j = 0; j < rawQuick.length; j++) {
                var key = rawQuick[j];
                if (isTab(key) && selected.indexOf(key) === -1) selected.push(key);
            }
        }
        selected = canonicalOrder(selected);
        if (selected.length > QUICK_COUNT) selected = selected.slice(0, QUICK_COUNT);

        for (j = 0; j < DEFAULT_QUICK.length && selected.length < QUICK_COUNT; j++) {
            if (selected.indexOf(DEFAULT_QUICK[j]) === -1) selected.push(DEFAULT_QUICK[j]);
        }
        for (j = 0; j < KEYS.length && selected.length < QUICK_COUNT; j++) {
            if (selected.indexOf(KEYS[j]) === -1) selected.push(KEYS[j]);
        }
        return canonicalOrder(selected);
    }

    function normalizeCounts(rawCounts) {
        var counts = {};
        var j;
        for (j = 0; j < KEYS.length; j++) {
            var value = rawCounts && rawCounts[KEYS[j]];
            var n = Number(value);
            counts[KEYS[j]] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
        }
        return counts;
    }

    function defaultState() {
        return {
            v: STATE_VERSION,
            counts: normalizeCounts(null),
            quick: DEFAULT_QUICK.slice()
        };
    }

    function normalizeState(raw) {
        if (!raw || typeof raw !== 'object') return defaultState();
        return {
            v: STATE_VERSION,
            counts: normalizeCounts(raw.counts),
            quick: normalizeQuick(raw.quick)
        };
    }

    function weakestQuick(state) {
        var weakest = state.quick[0];
        var j;
        for (j = 1; j < state.quick.length; j++) {
            if (state.counts[state.quick[j]] < state.counts[weakest]) {
                weakest = state.quick[j];
            }
        }
        return weakest;
    }

    /*
     * Return a new state with one usage recorded. The quick set only changes
     * when a menu tab clears both the minimum-use and the margin threshold.
     */
    function recordUsage(state, key) {
        var next = normalizeState(state);
        if (!isTab(key)) return next;

        next.counts[key] = (next.counts[key] || 0) + 1;
        if (next.quick.indexOf(key) !== -1) return next;

        var weakest = weakestQuick(next);
        if (next.counts[key] >= MIN_PROMOTE_USES &&
            next.counts[key] >= next.counts[weakest] + PROMOTE_MARGIN) {
            var nextQuick = [];
            var j;
            for (j = 0; j < next.quick.length; j++) {
                if (next.quick[j] !== weakest) nextQuick.push(next.quick[j]);
            }
            nextQuick.push(key);
            next.quick = canonicalOrder(nextQuick);
        }
        return next;
    }

    function quickTabs(state) {
        return normalizeState(state).quick.slice();
    }

    function menuTabs(state) {
        var quick = quickTabs(state);
        var menu = [];
        var j;
        for (j = 0; j < KEYS.length; j++) {
            if (quick.indexOf(KEYS[j]) === -1) menu.push(KEYS[j]);
        }
        return menu;
    }

    function tabMeta(key) {
        if (!isTab(key)) return null;
        var meta = META[key];
        return { key: meta.key, en: meta.en, hi: meta.hi, icon: meta.icon };
    }

    function historyKey(type) {
        if (typeof type !== 'string') return null;
        return HISTORY_KEYS[type] || null;
    }

    function resetState() {
        return defaultState();
    }

    return {
        TABS: TABS,
        DEFAULT_QUICK: DEFAULT_QUICK,
        QUICK_COUNT: QUICK_COUNT,
        MIN_PROMOTE_USES: MIN_PROMOTE_USES,
        PROMOTE_MARGIN: PROMOTE_MARGIN,
        isTab: isTab,
        canonicalOrder: canonicalOrder,
        defaultState: defaultState,
        normalizeState: normalizeState,
        recordUsage: recordUsage,
        quickTabs: quickTabs,
        menuTabs: menuTabs,
        tabMeta: tabMeta,
        historyKey: historyKey,
        resetState: resetState
    };
}));
