const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/static/js/expense-core.js');

const CATALOG = core.defaultCatalog();

function txn(overrides) {
    return core.normalizeTransaction(Object.assign({
        id: 'exp_1',
        type: 'expense',
        status: 'completed',
        amountMinor: 58600,
        date: '2026-12-10',
        time: '20:45',
        categoryId: 'food_dining',
        accountId: 'acc_cash',
        merchant: 'ABC Restaurant',
        reference: 'UTR123456',
        notes: 'Dinner',
        tags: ['family', 'dinner'],
        createdAt: '2026-12-10T15:15:00.000Z',
        updatedAt: '2026-12-10T15:15:00.000Z'
    }, overrides || {}));
}

function errorCodes(result) {
    return result.errors.map(function (e) { return e.code; });
}

function warningCodes(result) {
    return result.warnings.map(function (w) { return w.code; });
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

test('expense-core money: parses Indian currency formats to paise', () => {
    assert.equal(core.parseAmountToMinor('\u20B91,25,000.50'), 12500050);
    assert.equal(core.parseAmountToMinor('Rs. 586'), 58600);
    assert.equal(core.parseAmountToMinor('INR 0.01'), 1);
    assert.equal(core.parseAmountToMinor('\u20B9\u096B\u096E\u096C.\u0966\u0966'), 58600);
    assert.equal(core.parseAmountToMinor(' 1,25,000 '), 12500000);
    assert.equal(core.parseAmountToMinor(586), 58600);
    assert.equal(core.parseAmountToMinor('+586'), 58600);
});

test('expense-core money: rejects invalid and above-cap values', () => {
    assert.equal(core.parseAmountToMinor(''), null);
    assert.equal(core.parseAmountToMinor('abc'), null);
    assert.equal(core.parseAmountToMinor('-5'), null);
    assert.equal(core.parseAmountToMinor('\u20B90.00'), null);
    assert.equal(core.parseAmountToMinor('100000000.01'), null);
    assert.equal(core.parseAmountToMinor(NaN), null);
    assert.equal(core.parseAmountToMinor(Infinity), null);
    assert.equal(core.parseAmountToMinor('1e3'), null);
    assert.equal(core.parseAmountToMinor('100000000'), 10000000000);
});

test('expense-core money: rounds more than two decimals half-up', () => {
    assert.equal(core.parseAmountToMinor('1,2,3.456'), 12346);
    assert.equal(core.parseAmountToMinor('0.005'), 1);
    assert.equal(core.parseAmountToMinor('1.004'), 100);
    assert.equal(core.parseAmountToMinor('1.005'), 101);
});

test('expense-core money: formats Indian grouping and plain decimals', () => {
    assert.equal(core.formatAmountMinor(12500050), '\u20B91,25,000.50');
    assert.equal(core.formatAmountMinor(0), '\u20B90.00');
    assert.equal(core.formatAmountMinor(-58600), '-\u20B9586.00');
    assert.equal(core.formatAmountMinor(58600, { plain: true }), '586.00');
    assert.equal(core.formatAmountMinor(1), '\u20B90.01');
    assert.equal(core.minorToDecimalString(1), '0.01');
    assert.equal(core.minorToDecimalString(10000000000), '100000000.00');
});

// ---------------------------------------------------------------------------
// Dates and times
// ---------------------------------------------------------------------------

test('expense-core dates: validates real calendar dates and leap years', () => {
    assert.equal(core.isValidDate('2024-02-29'), true);
    assert.equal(core.isValidDate('2026-02-29'), false);
    assert.equal(core.isValidDate('31/02/2026'), false);
    assert.equal(core.isValidDate('1999-12-31'), false);
    assert.equal(core.isValidDate('2101-01-01'), false);
    assert.equal(core.isValidDate('2026-04-31'), false);
});

test('expense-core dates: normalizes local Date without timezone shift', () => {
    var local = new Date(2026, 11, 10, 23, 30, 0, 0);
    assert.equal(core.normalizeDate(local), '2026-12-10');
    assert.equal(core.normalizeDate('2026-12-10T23:30:00.000Z'), '2026-12-10');
    assert.equal(core.monthKey('2026-12-31'), '2026-12');
});

test('expense-core time: accepts 24-hour values only and pads', () => {
    assert.equal(core.normalizeTime('8:05'), '08:05');
    assert.equal(core.normalizeTime('20:45'), '20:45');
    assert.equal(core.normalizeTime('20:45:10'), '20:45');
    assert.equal(core.normalizeTime('24:00'), null);
    assert.equal(core.normalizeTime('8pm'), null);
    assert.equal(core.normalizeTime(''), null);
});

test('expense-core dates: add, diff, month bounds and report presets', () => {
    assert.equal(core.addDaysIso('2026-12-31', 1), '2027-01-01');
    assert.equal(core.addDaysIso('2024-02-28', 1), '2024-02-29');
    assert.equal(core.dateDiffDays('2026-12-10', '2026-12-12'), 2);
    assert.deepEqual(core.monthBounds('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
    assert.deepEqual(core.monthBounds('2026-12'), { from: '2026-12-01', to: '2026-12-31' });
    assert.deepEqual(core.rangeForPreset('last_month', new Date(2026, 0, 15)),
        { from: '2025-12-01', to: '2025-12-31' });
    assert.deepEqual(core.rangeForPreset('last_3_months', new Date(2026, 0, 15)),
        { from: '2025-11-01', to: '2026-01-31' });
    assert.deepEqual(core.rangeForPreset('this_year', new Date(2026, 5, 15)),
        { from: '2026-01-01', to: '2026-12-31' });
    assert.equal(core.rangeForPreset('custom', new Date(2026, 5, 15)), null);
});

// ---------------------------------------------------------------------------
// Default catalog
// ---------------------------------------------------------------------------

test('expense-core catalog: seeds required expense and income categories', () => {
    var categories = core.defaultCategories();
    var requiredExpense = [
        'food_dining', 'groceries', 'shopping', 'travel_transport', 'bills_utilities',
        'education', 'healthcare', 'entertainment', 'personal_care', 'rent',
        'family', 'gifts_donations', 'fees_charges', 'business_work', 'other_expense'
    ];
    var requiredIncome = [
        'salary', 'freelance', 'business_income', 'interest_income',
        'refund_income', 'gift_income', 'other_income'
    ];
    requiredExpense.forEach(function (id) {
        assert.ok(core.categoryById(categories, id), 'missing expense category ' + id);
    });
    requiredIncome.forEach(function (id) {
        assert.ok(core.categoryById(categories, id), 'missing income category ' + id);
    });
    assert.equal(core.categoryById(categories, 'food_dining').nameHi, '\u0916\u093E\u0928\u093E \u0914\u0930 \u092D\u094B\u091C\u0928');
    assert.equal(core.categoryById(categories, 'salary').nameHi, '\u0935\u0947\u0924\u0928');
    assert.equal(core.categoryById(categories, 'restaurant').parentId, 'food_dining');
});

test('expense-core catalog: seeds accounts without fabricated balances', () => {
    var accounts = core.defaultAccounts();
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0].id, 'acc_cash');
    assert.equal(accounts[0].nameHi, '\u0928\u0915\u0926');
    assert.equal(accounts[0].openingBalanceMinor, null);
    assert.equal(accounts[1].accountType, 'bank');
});

test('expense-core catalog: archived categories are hidden but resolvable', () => {
    var categories = core.defaultCategories();
    var groceries = core.categoryById(categories, 'groceries');
    groceries.isArchived = true;
    var active = core.activeCategories(categories, 'expense');
    assert.equal(active.some(function (c) { return c.id === 'groceries'; }), false);
    assert.ok(core.categoryById(categories, 'groceries'));
    assert.ok(core.activeCategories(categories, 'income').every(function (c) { return c.type === 'income'; }));
});

test('expense-core catalog: normalizes user-created categories and accounts', () => {
    var category = core.normalizeCategory({ name: 'Pets', nameHi: '\u092A\u093E\u0932\u0924\u0942 \u091C\u093E\u0928\u0935\u0930' });
    assert.ok(category.id.indexOf('cat_') === 0);
    assert.equal(category.type, 'expense');
    assert.equal(category.isDefault, false);
    var account = core.normalizeAccount({ name: 'Wallet', nameHi: '\u0935\u0949\u0932\u0947\u091F', accountType: 'wallet' });
    assert.ok(account.id.indexOf('acc_') === 0);
    assert.equal(account.accountType, 'wallet');
    assert.equal(core.categoryLabel(category, 'hi'), '\u092A\u093E\u0932\u0924\u0942 \u091C\u093E\u0928\u0935\u0930');
    assert.equal(core.accountLabel(account, 'hi'), '\u0935\u0949\u0932\u0947\u091F');
});

test('expense-core catalog: default catalog returns fresh copies', () => {
    var first = core.defaultCatalog();
    first.categories.push({ id: 'temp' });
    var second = core.defaultCatalog();
    assert.equal(second.categories.some(function (c) { return c.id === 'temp'; }), false);
});

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

function rawRecord(overrides) {
    return Object.assign({
        id: 'raw_1',
        type: 'expense',
        status: 'completed',
        source: 'manual',
        amountMinor: 10000,
        date: '2026-12-10',
        categoryId: 'food_dining',
        accountId: 'acc_cash'
    }, overrides || {});
}

test('expense-core normalize: fills defaults and parses amount text', () => {
    var record = core.normalizeTransaction({
        amount: 'Rs. 586.00',
        merchant: '  ABC   Restaurant ',
        tags: [' Food ', 'food', 'x'.repeat(40)]
    });
    assert.equal(record.amountMinor, 58600);
    assert.equal(record.type, 'expense');
    assert.equal(record.status, 'completed');
    assert.equal(record.source, 'manual');
    assert.equal(record.currency, 'INR');
    assert.equal(record.merchant, 'ABC Restaurant');
    assert.equal(record.time, null);
    assert.equal(record.categoryId, null);
    assert.ok(record.id.indexOf('exp_') === 0);
    assert.equal(record.tags.length, 2);
    assert.equal(record.tags[0], 'Food');
    assert.equal(record.tags[1].length, 24);
});

test('expense-core normalize: caps tags at ten unique entries', () => {
    var tags = [];
    for (var i = 0; i < 14; i++) tags.push('tag' + i);
    var record = core.normalizeTransaction({ tags: tags });
    assert.equal(record.tags.length, 10);
});

test('expense-core normalize: transfer fields only apply to transfers', () => {
    var expense = core.normalizeTransaction({
        type: 'expense',
        transferAccountId: 'acc_bank',
        transferGroupId: 'group_1',
        transferDirection: 'out'
    });
    assert.equal(expense.transferAccountId, null);
    assert.equal(expense.transferGroupId, null);
    assert.equal(expense.transferDirection, null);

    var transfer = core.normalizeTransaction({
        type: 'transfer',
        categoryId: 'food_dining',
        transferAccountId: 'acc_bank',
        transferDirection: 'in'
    });
    assert.equal(transfer.categoryId, null);
    assert.equal(transfer.transferDirection, 'in');
});

test('expense-core normalize: createTransaction always generates a new id', () => {
    var input = { type: 'expense', amountMinor: 500, date: '2026-12-10', categoryId: 'food_dining', accountId: 'acc_cash' };
    var first = core.createTransaction(input);
    var second = core.createTransaction(input);
    assert.ok(first.id.indexOf('exp_') === 0);
    assert.ok(second.id.indexOf('exp_') === 0);
    assert.notEqual(first.id, second.id);
    assert.equal(first.revision, 1);
});

test('expense-core normalize: unknown enums are preserved for validation', () => {
    var record = core.normalizeTransaction({
        type: 'lending',
        status: 'settled',
        source: 'bank',
        paymentApp: 'someapp'
    });
    assert.equal(record.type, 'lending');
    assert.equal(record.status, 'settled');
    assert.equal(record.source, 'bank');
    assert.equal(record.paymentApp, 'someapp');
    var codes = errorCodes(core.validateTransaction(record));
    assert.ok(codes.indexOf('TYPE_INVALID') !== -1);
    assert.ok(codes.indexOf('STATUS_INVALID') !== -1);
    assert.ok(codes.indexOf('SOURCE_INVALID') !== -1);
    assert.ok(codes.indexOf('PAYMENT_APP_INVALID') !== -1);
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

test('expense-core validation: a complete record passes', () => {
    var result = core.validateTransaction(txn(), {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.errors, []);
});

test('expense-core validation: amount rules', () => {
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ amountMinor: 0 }))).indexOf('AMOUNT_REQUIRED') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ amountMinor: -1 }))).indexOf('AMOUNT_INVALID') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ amountMinor: 1.5 }))).indexOf('AMOUNT_INVALID') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ amountMinor: 10000000001 }))).indexOf('AMOUNT_TOO_LARGE') !== -1);
    var missing = rawRecord();
    delete missing.amountMinor;
    assert.ok(errorCodes(core.validateTransaction(missing)).indexOf('AMOUNT_REQUIRED') !== -1);
});

test('expense-core validation: category and account rules', () => {
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ categoryId: null }))).indexOf('CATEGORY_REQUIRED') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ categoryId: 'nope' }), {
        categories: CATALOG.categories
    })).indexOf('CATEGORY_UNKNOWN') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ accountId: '' }))).indexOf('ACCOUNT_REQUIRED') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ accountId: 'nope' }), {
        accounts: CATALOG.accounts
    })).indexOf('ACCOUNT_UNKNOWN') !== -1);

    var categories = core.defaultCategories();
    categories.forEach(function (category) {
        if (category.id === 'groceries') category.isArchived = true;
    });
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ categoryId: 'groceries' }), {
        categories: categories
    })).indexOf('CATEGORY_ARCHIVED') !== -1);
});

test('expense-core validation: transfer needs two different accounts', () => {
    var same = rawRecord({
        type: 'transfer',
        categoryId: null,
        transferAccountId: 'acc_cash'
    });
    assert.ok(errorCodes(core.validateTransaction(same)).indexOf('TRANSFER_SAME_ACCOUNT') !== -1);
    var missing = rawRecord({ type: 'transfer', categoryId: null });
    assert.ok(errorCodes(core.validateTransaction(missing)).indexOf('TRANSFER_ACCOUNT_REQUIRED') !== -1);
    var valid = rawRecord({
        type: 'transfer',
        categoryId: null,
        transferAccountId: 'acc_bank',
        transferDirection: 'out'
    });
    assert.equal(core.validateTransaction(valid, { requireTransferDirection: true }).ok, true);
});

test('expense-core validation: date and time rules', () => {
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ date: '2026-02-30' }))).indexOf('DATE_INVALID') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ date: '1999-12-31' }))).indexOf('DATE_OUT_OF_RANGE') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ time: '25:00' }))).indexOf('TIME_INVALID') !== -1);
});

test('expense-core validation: text and tag limits', () => {
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ notes: 'x'.repeat(501) }))).indexOf('NOTES_TOO_LONG') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ merchant: 'x'.repeat(121) }))).indexOf('MERCHANT_TOO_LONG') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ reference: 'x'.repeat(41) }))).indexOf('REFERENCE_TOO_LONG') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ personName: 'x'.repeat(81) }))).indexOf('PERSON_TOO_LONG') !== -1);
    var eleven = [];
    for (var i = 0; i < 11; i++) eleven.push('t' + i);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ tags: eleven }))).indexOf('TAGS_TOO_MANY') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ tags: ['x'.repeat(25)] }))).indexOf('TAG_TOO_LONG') !== -1);
    assert.ok(errorCodes(core.validateTransaction(rawRecord({ tags: 'nope' }))).indexOf('TAGS_INVALID') !== -1);
});

test('expense-core validation: soft warnings do not block save', () => {
    var now = new Date(2026, 11, 10, 12, 0, 0, 0);
    var future = core.validateTransaction(txn({ date: '2026-12-20' }), { now: now });
    assert.equal(future.ok, true);
    assert.ok(warningCodes(future).indexOf('FUTURE_DATE') !== -1);

    var tomorrow = core.validateTransaction(txn({ date: '2026-12-11' }), { now: now });
    assert.equal(warningCodes(tomorrow).indexOf('FUTURE_DATE'), -1);

    var large = core.validateTransaction(txn({ amountMinor: 100000001 }));
    assert.ok(warningCodes(large).indexOf('LARGE_AMOUNT') !== -1);

    var review = core.validateTransaction(txn({ status: 'needs_review' }));
    assert.ok(warningCodes(review).indexOf('NEEDS_REVIEW') !== -1);

    var low = core.validateTransaction(txn({ confidence: { amount: 'low' } }));
    assert.ok(warningCodes(low).indexOf('LOW_CONFIDENCE') !== -1);

    var duplicate = core.validateTransaction(txn(), { duplicates: [{ strength: 'high' }] });
    assert.ok(warningCodes(duplicate).indexOf('DUPLICATE') !== -1);
});

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

test('expense-core transfer: creates two linked legs', () => {
    var pair = core.createTransferPair({
        amountMinor: 20000,
        date: '2026-12-11',
        time: '09:30',
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_bank',
        notes: 'Deposit'
    });
    assert.equal(pair.ok, true);
    assert.equal(pair.out.type, 'transfer');
    assert.equal(pair.in.type, 'transfer');
    assert.equal(pair.out.transferDirection, 'out');
    assert.equal(pair.in.transferDirection, 'in');
    assert.equal(pair.out.accountId, 'acc_cash');
    assert.equal(pair.out.transferAccountId, 'acc_bank');
    assert.equal(pair.in.accountId, 'acc_bank');
    assert.equal(pair.in.transferAccountId, 'acc_cash');
    assert.equal(pair.out.transferGroupId, pair.in.transferGroupId);
    assert.notEqual(pair.out.id, pair.in.id);
    assert.equal(pair.out.categoryId, null);
    assert.equal(pair.out.amountMinor, 20000);
});

test('expense-core transfer: rejects same or missing accounts', () => {
    var same = core.createTransferPair({
        amountMinor: 100,
        date: '2026-12-11',
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_cash'
    });
    assert.equal(same.ok, false);
    assert.ok(same.errors.some(function (e) { return e.code === 'TRANSFER_SAME_ACCOUNT'; }));

    var missing = core.createTransferPair({
        amountMinor: 100,
        date: '2026-12-11',
        fromAccountId: 'acc_cash'
    });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some(function (e) { return e.code === 'TRANSFER_ACCOUNT_REQUIRED'; }));

    var noDate = core.createTransferPair({
        amountMinor: 100,
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_bank'
    });
    assert.equal(noDate.ok, false);
    assert.ok(noDate.errors.some(function (e) { return e.code === 'DATE_INVALID'; }));
});

test('expense-core transfer: both legs validate and are excluded from totals', () => {
    var pair = core.createTransferPair({
        amountMinor: 20000,
        date: '2026-12-11',
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_bank'
    });
    var validation = core.validateTransaction(pair.out, {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        requireTransferDirection: true
    });
    assert.equal(validation.ok, true);
    var summary = core.summarize([pair.out, pair.in]);
    assert.equal(summary.spentMinor, 0);
    assert.equal(summary.receivedMinor, 0);
    assert.equal(summary.transferCount, 1);
    assert.equal(summary.count, 1);
});

// ---------------------------------------------------------------------------
// Edit, delete and restore
// ---------------------------------------------------------------------------

test('expense-core edit: bumps revision and keeps the id', () => {
    var original = txn();
    var updated = core.updateTransaction(original, {
        amountMinor: 1000,
        date: '2026-11-05'
    }, new Date('2026-12-12T00:00:00.000Z'));
    assert.equal(updated.id, original.id);
    assert.equal(updated.amountMinor, 1000);
    assert.equal(updated.date, '2026-11-05');
    assert.equal(updated.revision, 2);
    assert.equal(updated.updatedAt, '2026-12-12T00:00:00.000Z');
});

test('expense-core delete: soft delete and restore keep the record', () => {
    var original = txn();
    var deleted = core.softDeleteTransaction(original, new Date('2026-12-12T00:00:00.000Z'));
    assert.equal(core.isDeleted(deleted), true);
    assert.equal(deleted.revision, 2);
    var restored = core.restoreTransaction(deleted, new Date('2026-12-13T00:00:00.000Z'));
    assert.equal(core.isDeleted(restored), false);
    assert.equal(restored.revision, 3);
});

test('expense-core delete: visibleTransactions hides deleted and transfer-in legs', () => {
    var normal = txn({ id: 'v1' });
    var deleted = txn({ id: 'v2', deletedAt: '2026-12-12T00:00:00.000Z' });
    var transferIn = txn({
        id: 'v3',
        type: 'transfer',
        transferDirection: 'in',
        accountId: 'acc_bank',
        transferAccountId: 'acc_cash',
        categoryId: null
    });
    assert.equal(core.visibleTransactions([normal, deleted, transferIn]).length, 1);
    assert.equal(core.visibleTransactions([normal, deleted, transferIn], { includeDeleted: true }).length, 2);
    assert.equal(core.visibleTransactions([normal, deleted, transferIn], { includeTransferIn: true }).length, 2);
});

// ---------------------------------------------------------------------------
// Summaries and reports
// ---------------------------------------------------------------------------

function summaryFixture() {
    return [
        txn({ id: 's1', amountMinor: 10000 }),
        txn({ id: 's2', type: 'income', categoryId: 'salary', amountMinor: 50000 }),
        txn({ id: 's3', status: 'pending', amountMinor: 999 }),
        txn({ id: 's4', status: 'failed', amountMinor: 888 }),
        txn({ id: 's5', status: 'needs_review', amountMinor: 777 }),
        txn({
            id: 't1', type: 'transfer', categoryId: null, transferDirection: 'out',
            transferAccountId: 'acc_bank', amountMinor: 20000, date: '2026-12-11'
        }),
        txn({
            id: 't2', type: 'transfer', categoryId: null, transferDirection: 'in',
            accountId: 'acc_bank', transferAccountId: 'acc_cash', amountMinor: 20000, date: '2026-12-11'
        }),
        txn({ id: 'd1', amountMinor: 5000, deletedAt: '2026-12-12T00:00:00.000Z' })
    ];
}

test('expense-core summary: only completed expenses and income count', () => {
    var summary = core.summarize(summaryFixture());
    assert.equal(summary.count, 6);
    assert.equal(summary.expenseCount, 1);
    assert.equal(summary.incomeCount, 1);
    assert.equal(summary.transferCount, 1);
    assert.equal(summary.spentMinor, 10000);
    assert.equal(summary.receivedMinor, 50000);
    assert.equal(summary.netMinor, 40000);
    assert.equal(summary.toReviewCount, 1);
    assert.equal(summary.pendingCount, 1);
    assert.equal(summary.failedCount, 1);
});

test('expense-core summary: category breakdown excludes non-expenses', () => {
    var list = [
        txn({ id: 'c1', amountMinor: 10000, categoryId: 'food_dining' }),
        txn({ id: 'c2', amountMinor: 5000, categoryId: 'food_dining' }),
        txn({ id: 'c3', amountMinor: 5000, categoryId: 'groceries' }),
        txn({ id: 'c4', type: 'income', categoryId: 'salary', amountMinor: 99999 }),
        txn({ id: 'c5', status: 'pending', amountMinor: 777 })
    ];
    var breakdown = core.categoryBreakdown(list, CATALOG.categories);
    assert.equal(breakdown.length, 2);
    assert.equal(breakdown[0].categoryId, 'food_dining');
    assert.equal(breakdown[0].amountMinor, 15000);
    assert.equal(breakdown[0].count, 2);
    assert.equal(breakdown[0].name, 'Food & Dining');
    assert.equal(breakdown[0].share, 0.75);
    assert.equal(breakdown[1].categoryId, 'groceries');
    assert.equal(breakdown[1].share, 0.25);

    var unknown = core.categoryBreakdown([txn({ categoryId: null })], CATALOG.categories);
    assert.equal(unknown[0].categoryId, 'other_expense');
    assert.equal(unknown[0].name, 'Other');
});

test('expense-core summary: daily totals include zero days', () => {
    var list = [
        txn({ id: 'd1', date: '2026-12-10', amountMinor: 1000 }),
        txn({ id: 'd2', date: '2026-12-10', amountMinor: 2000 }),
        txn({ id: 'd3', type: 'income', categoryId: 'salary', date: '2026-12-10', amountMinor: 5000 }),
        txn({ id: 'd4', date: '2026-12-12', amountMinor: 3000 }),
        txn({ id: 'd5', date: '2026-12-11', status: 'pending', amountMinor: 999 })
    ];
    var days = core.dailyTotals(list, '2026-12-10', '2026-12-12');
    assert.equal(days.length, 3);
    assert.deepEqual(days[0], { date: '2026-12-10', spentMinor: 3000, receivedMinor: 5000, count: 3 });
    assert.deepEqual(days[1], { date: '2026-12-11', spentMinor: 0, receivedMinor: 0, count: 0 });
    assert.deepEqual(days[2], { date: '2026-12-12', spentMinor: 3000, receivedMinor: 0, count: 1 });
    assert.deepEqual(core.dailyTotals(list, '2026-12-12', '2026-12-10'), []);
});

test('expense-core summary: groupByDate is newest first and hides transfer-in', () => {
    var list = summaryFixture();
    var groups = core.groupByDate(list);
    assert.equal(groups[0].date, '2026-12-11');
    assert.equal(groups.filter(function (group) { return group.date === '2026-12-12'; }).length, 0);
    var tenth = groups.filter(function (group) { return group.date === '2026-12-10'; })[0];
    assert.ok(tenth);
    assert.equal(tenth.spentMinor, 10000);
    assert.equal(tenth.receivedMinor, 50000);
    assert.equal(tenth.records.some(function (r) { return r.id === 't2'; }), false);
});

test('expense-core summary: groupByDate counts partial and full refunds across dates', () => {
    var records = [
        txn({ id: 'partial_original', amountMinor: 1000, status: 'partially_refunded', date: '2026-12-10' }),
        txn({
            id: 'partial_refund', type: 'refund', amountMinor: 400,
            originalTransactionId: 'partial_original', date: '2026-12-11'
        }),
        txn({ id: 'full_original', amountMinor: 700, status: 'refunded', date: '2026-12-08' }),
        txn({
            id: 'full_refund', type: 'refund', amountMinor: 700,
            originalTransactionId: 'full_original', date: '2026-12-12'
        }),
        txn({ id: 'same_day_original', amountMinor: 900, status: 'partially_refunded', date: '2026-12-09' }),
        txn({
            id: 'same_day_refund', type: 'refund', amountMinor: 300,
            originalTransactionId: 'same_day_original', date: '2026-12-09'
        })
    ];
    var groups = core.groupByDate(records);
    var spentOn = function (date) {
        return groups.find(function (group) { return group.date === date; }).spentMinor;
    };
    assert.equal(spentOn('2026-12-10'), 1000);
    assert.equal(spentOn('2026-12-11'), 0);
    assert.equal(spentOn('2026-12-08'), 700);
    assert.equal(spentOn('2026-12-12'), 0);
    assert.equal(spentOn('2026-12-09'), 600);
});

test('expense-core summary: account flows use transfer out leg only', () => {
    var list = [
        txn({ id: 'a1', amountMinor: 10000, accountId: 'acc_cash' }),
        txn({ id: 'a2', type: 'income', categoryId: 'salary', amountMinor: 5000, accountId: 'acc_cash' }),
        txn({
            id: 'a3', type: 'transfer', categoryId: null, transferDirection: 'out',
            accountId: 'acc_cash', transferAccountId: 'acc_bank', amountMinor: 20000
        }),
        txn({
            id: 'a4', type: 'transfer', categoryId: null, transferDirection: 'in',
            accountId: 'acc_bank', transferAccountId: 'acc_cash', amountMinor: 20000
        })
    ];
    var flows = core.accountFlows(list, CATALOG.accounts);
    var cash = flows.filter(function (flow) { return flow.accountId === 'acc_cash'; })[0];
    var bank = flows.filter(function (flow) { return flow.accountId === 'acc_bank'; })[0];
    assert.equal(cash.inflowMinor, 5000);
    assert.equal(cash.outflowMinor, 30000);
    assert.equal(cash.netMinor, -25000);
    assert.equal(cash.count, 3);
    assert.equal(bank.inflowMinor, 20000);
    assert.equal(bank.outflowMinor, 0);
    assert.equal(bank.count, 1);
    assert.equal(flows.length, 2);
});

test('expense-core summary: merchant and payment breakdowns', () => {
    var list = [
        txn({ id: 'm1', merchant: 'ABC Restaurant Pvt Ltd', amountMinor: 10000, paymentApp: 'phonepe', paymentMethod: 'upi' }),
        txn({ id: 'm2', merchant: 'abc restaurant', amountMinor: 5000, paymentApp: 'phonepe', paymentMethod: 'upi' }),
        txn({ id: 'm3', merchant: 'XYZ', amountMinor: 5000, paymentApp: 'gpay', paymentMethod: 'card' }),
        txn({ id: 'm4', merchant: '', amountMinor: 999 })
    ];
    var merchants = core.merchantBreakdown(list);
    assert.equal(merchants.length, 2);
    assert.equal(merchants[0].label, 'ABC Restaurant Pvt Ltd');
    assert.equal(merchants[0].amountMinor, 15000);
    assert.equal(merchants[0].share, 0.75);

    var apps = core.paymentAppBreakdown(list);
    assert.equal(apps[0].key, 'phonepe');
    assert.equal(apps[0].amountMinor, 15000);
    var methods = core.paymentMethodBreakdown(list);
    assert.equal(methods[0].key, 'upi');
    assert.equal(methods[0].amountMinor, 15000);
});

// ---------------------------------------------------------------------------
// Filters, sorting and pagination
// ---------------------------------------------------------------------------

function filterFixture() {
    return [
        txn({ id: 'f1', merchant: 'ABC Restaurant', categoryId: 'food_dining', date: '2026-12-10', amountMinor: 10000 }),
        txn({ id: 'f2', merchant: 'XYZ Store', categoryId: 'shopping', date: '2026-12-11', amountMinor: 20000 }),
        txn({ id: 'f3', type: 'income', categoryId: 'salary', merchant: 'Employer', date: '2026-12-05', amountMinor: 50000 }),
        txn({ id: 'f4', status: 'pending', merchant: 'ABC Restaurant', date: '2026-12-12', amountMinor: 3000 })
    ];
}

test('expense-core filters: type, status, query and date range compose', () => {
    var list = filterFixture();
    var expenses = core.filterTransactions(list, { type: 'expense', status: 'completed' });
    assert.deepEqual(expenses.map(function (r) { return r.id; }), ['f1', 'f2']);

    var search = core.filterTransactions(list, { query: 'abc' });
    assert.deepEqual(search.map(function (r) { return r.id; }), ['f1', 'f4']);

    var hindi = core.filterTransactions([list[0]], {
        query: '\u0916\u093E\u0928\u093E',
        categories: CATALOG.categories
    });
    assert.equal(hindi.length, 1);

    var ranged = core.filterTransactions(list, { from: '2026-12-09', to: '2026-12-11' });
    assert.deepEqual(ranged.map(function (r) { return r.id; }), ['f1', 'f2']);
});

test('expense-core filters: account matches both transfer sides', () => {
    var transfer = txn({
        id: 'ft1', type: 'transfer', categoryId: null, transferDirection: 'out',
        accountId: 'acc_cash', transferAccountId: 'acc_bank', amountMinor: 500
    });
    var result = core.filterTransactions([transfer], { accountId: 'acc_bank' });
    assert.equal(result.length, 1);
});

test('expense-core filters: sort is deterministic and pagination does not skip', () => {
    var list = filterFixture();
    var sorted = core.sortTransactions(list, 'amount_desc');
    assert.deepEqual(sorted.map(function (r) { return r.id; }), ['f3', 'f2', 'f1', 'f4']);

    var first = core.paginate(list, 0, 2);
    var second = core.paginate(list, 2, 2);
    var third = core.paginate(list, 4, 2);
    assert.equal(first.items.length, 2);
    assert.equal(first.hasMore, true);
    assert.equal(second.items.length, 2);
    assert.equal(second.hasMore, false);
    assert.equal(third.items.length, 0);
    assert.equal(new Set(first.items.concat(second.items).map(function (r) { return r.id; })).size, 4);
});

// ---------------------------------------------------------------------------
// Duplicates
// ---------------------------------------------------------------------------

test('expense-core duplicates: reference and fuzzy matches', () => {
    var candidate = txn({
        id: 'dup1', merchant: 'ABC Restaurant Pvt Ltd',
        reference: 'UTR-1234-5678', amountMinor: 58600, date: '2026-12-10'
    });
    var sameRef = txn({
        id: 'dup2', type: 'income', categoryId: 'salary',
        reference: 'utr12345678', amountMinor: 58600, date: '2026-12-20'
    });
    var medium = txn({
        id: 'dup3', merchant: 'abc restaurant', reference: 'OTHER',
        amountMinor: 58600, date: '2026-12-11'
    });
    var low = txn({
        id: 'dup4', merchant: 'ABC Restaurant', reference: 'X',
        amountMinor: 58600, date: '2026-12-12'
    });
    var far = txn({
        id: 'dup5', merchant: 'ABC Restaurant', reference: 'Y',
        amountMinor: 58600, date: '2026-12-15'
    });
    var different = txn({
        id: 'dup6', merchant: 'ABC Restaurant', reference: 'UTR12345678', amountMinor: 100
    });
    var deleted = txn({
        id: 'dup7', merchant: 'ABC Restaurant', reference: 'UTR12345678',
        amountMinor: 58600, deletedAt: '2026-12-12T00:00:00.000Z'
    });

    assert.equal(core.duplicateMatch(candidate, sameRef).strength, 'high');
    assert.equal(core.duplicateMatch(candidate, medium).strength, 'medium');
    assert.equal(core.duplicateMatch(candidate, low).strength, 'low');
    assert.equal(core.duplicateMatch(candidate, far), null);
    assert.equal(core.duplicateMatch(candidate, different), null);
    assert.equal(core.duplicateMatch(candidate, deleted), null);

    var found = core.findDuplicates(candidate, [sameRef, medium, low, far, different, deleted]);
    assert.equal(found.length, 3);
    assert.equal(found[0].strength, 'high');
    assert.equal(found[1].strength, 'medium');
    assert.equal(found[2].strength, 'low');
});

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

test('expense-core csv: row matches the required columns', () => {
    var row = core.toCsvRow(txn(), {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        lang: 'en'
    });
    assert.equal(row.id, 'exp_1');
    assert.equal(row.amount, '586.00');
    assert.equal(row.amount_minor, 58600);
    assert.equal(row.currency, 'INR');
    assert.equal(row.category, 'Food & Dining');
    assert.equal(row.category_id, 'food_dining');
    assert.equal(row.account, 'Cash');
    assert.equal(row.account_id, 'acc_cash');
    assert.equal(row.transfer_account, '');
    assert.equal(row.tags, 'family; dinner');
    assert.equal(row.is_verified, 'yes');
    assert.equal(row.attachment, 'no');
    assert.equal(row.time, '20:45');

    var hindi = core.toCsvRow(txn(), {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        lang: 'hi'
    });
    assert.equal(hindi.category, '\u0916\u093E\u0928\u093E \u0914\u0930 \u092D\u094B\u091C\u0928');
    assert.equal(hindi.account, '\u0928\u0915\u0926');
});

test('expense-core csv: transfer row names the destination account', () => {
    var pair = core.createTransferPair({
        amountMinor: 20000,
        date: '2026-12-11',
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_bank'
    });
    var row = core.toCsvRow(pair.out, {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        lang: 'en'
    });
    assert.equal(row.category, '');
    assert.equal(row.account, 'Cash');
    assert.equal(row.transfer_account, 'Bank account');
    assert.equal(core.EXPENSE_CSV_COLUMNS.length, 26);
    assert.deepEqual(core.EXPENSE_CSV_COLUMNS.slice(0, 3), ['id', 'date', 'time']);
});

test('expense-core csv: export builder escapes formulas, quotes and newlines', () => {
    var row = core.toCsvRow(txn({
        id: 'exp_csv',
        merchant: '=HYPERLINK("http://evil")',
        notes: 'line one\nline two, with comma',
        tags: ['+tag', '@cmd']
    }), {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        lang: 'en'
    });
    var csv = core.buildExpenseCsv(
        [row],
        core.EXPENSE_CSV_COLUMNS,
        core.EXPENSE_CSV_NUMERIC_COLUMNS
    );
    assert.equal(csv[0], '\uFEFF');
    assert.ok(csv.indexOf(core.EXPENSE_CSV_COLUMNS.join(',')) === 1);
    assert.ok(csv.indexOf('"\'=HYPERLINK(""http://evil"")"') !== -1);
    // Newlines inside a cell are quoted and normalised to CRLF. The record
    // normalizer collapses whitespace, so exercise the builder directly too.
    var multiline = core.buildExpenseCsv(
        [{ id: 'line', notes: 'line one\nline two, with comma' }],
        ['id', 'notes'],
        []
    );
    assert.ok(multiline.indexOf('"line one\r\nline two, with comma"') !== -1);
    assert.ok(csv.indexOf("'+tag; @cmd") !== -1);
    assert.ok(csv.indexOf('\r\n') !== -1);
    assert.ok(csv.slice(-2) === '\r\n');

    // amount_minor stays a raw number; amount stays a decimal string.
    var cells = csv.split('\r\n')[1].split(',');
    assert.equal(cells[core.EXPENSE_CSV_COLUMNS.indexOf('amount_minor')], '58600');
    assert.equal(cells[core.EXPENSE_CSV_COLUMNS.indexOf('amount')], '586.00');

    // Empty input still emits the header with a BOM.
    var empty = core.buildExpenseCsv([], core.EXPENSE_CSV_COLUMNS, core.EXPENSE_CSV_NUMERIC_COLUMNS);
    assert.equal(empty, '\uFEFF' + core.EXPENSE_CSV_COLUMNS.join(',') + '\r\n');
});

test('expense-core csv: export excludes deleted records and the hidden transfer leg', () => {
    var pair = core.createTransferPair({
        amountMinor: 20000,
        date: '2026-12-11',
        fromAccountId: 'acc_cash',
        toAccountId: 'acc_bank'
    });
    var records = [
        txn({ id: 'live_expense' }),
        txn({ id: 'removed', deletedAt: '2026-12-11T10:00:00.000Z' }),
        pair.out,
        pair.in
    ];
    var exported = core.filterTransactions(records, {
        includeDeleted: false,
        includeTransferIn: false,
        sort: 'date_asc'
    });
    var ids = exported.map(function (record) { return record.id; });
    assert.equal(ids.indexOf('live_expense') !== -1, true);
    assert.equal(ids.indexOf('removed'), -1);
    assert.equal(ids.indexOf(pair.out.id) !== -1, true);
    assert.equal(ids.indexOf(pair.in.id), -1);

    var transferRow = core.toCsvRow(pair.out, {
        categories: CATALOG.categories,
        accounts: CATALOG.accounts,
        lang: 'en'
    });
    assert.equal(transferRow.transfer_account, 'Bank account');
    assert.equal(transferRow.category, '');
});

// ---------------------------------------------------------------------------
// Backup validation and merge
// ---------------------------------------------------------------------------

function backupRecord(overrides) {
    return Object.assign({
        id: 'b1',
        type: 'expense',
        status: 'completed',
        amountMinor: 10000,
        date: '2026-12-10',
        categoryId: 'food_dining',
        accountId: 'acc_cash',
        createdAt: '2026-12-10T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z'
    }, overrides || {});
}

test('expense-core backup: accepts valid months and normalizes catalog', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-12': [
                backupRecord({
                    id: 'b1',
                    attachmentId: 'att_1',
                    evidence: { line: 4, text: 'Paid Rs. 100' },
                    confidence: { amount: 'high' }
                }),
                backupRecord({ id: 'b2', type: 'income', categoryId: 'salary', amountMinor: 50000 })
            ]
        },
        catalog: {
            categories: [{ id: 'food_dining', name: 'Food & Dining', type: 'expense' }],
            accounts: [{ id: 'acc_cash', name: 'Cash', accountType: 'cash' }]
        },
        settings: { currency: 'INR' }
    });
    assert.equal(result.ok, true);
    assert.equal(result.empty, false);
    assert.equal(result.count, 2);
    assert.equal(result.months['2026-12'].length, 2);
    assert.equal(result.catalog.categories.length, 1);
    assert.equal(result.catalog.accounts.length, 1);
    assert.deepEqual(result.settings, { currency: 'INR' });
    assert.equal(result.months['2026-12'][0].attachmentId, null);
    assert.equal(result.months['2026-12'][0].evidence, null);
    assert.equal(result.months['2026-12'][0].confidence, null);
    assert.equal(result.attachmentsStripped, 1);
});

test('expense-core backup: null backup is empty but valid', () => {
    var result = core.validateExpenseBackup(null);
    assert.equal(result.ok, true);
    assert.equal(result.empty, true);
    assert.equal(result.count, 0);
});

test('expense-core backup: rejects invalid shapes and versions', () => {
    assert.equal(core.validateExpenseBackup('nope').ok, false);
    assert.ok(core.validateExpenseBackup('nope').errors.some(function (e) { return e.code === 'BACKUP_INVALID'; }));

    var version = core.validateExpenseBackup({ schemaVersion: 2, months: {} });
    assert.equal(version.ok, false);
    assert.ok(version.errors.some(function (e) { return e.code === 'BACKUP_VERSION'; }));

    var months = core.validateExpenseBackup({ schemaVersion: 1 });
    assert.equal(months.ok, false);
    assert.ok(months.errors.some(function (e) { return e.code === 'BACKUP_MONTHS'; }));

    var list = core.validateExpenseBackup({ schemaVersion: 1, months: { '2026-12': 'nope' } });
    assert.equal(list.ok, false);
    assert.ok(list.errors.some(function (e) { return e.code === 'MONTH_RECORDS_INVALID'; }));
});

test('expense-core backup: skips bad records and warns about mappings', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-12': [
                backupRecord({ id: 'good' }),
                backupRecord({ id: 'badDate', date: '2026-02-30' }),
                backupRecord({ id: 'noAmount', amountMinor: 0 }),
                backupRecord({ id: 'overCap', amountMinor: core.MAX_AMOUNT_MINOR + 1 }),
                backupRecord({ id: 'badType', type: 'lending' }),
                backupRecord({ id: 'badTransfer', type: 'transfer', categoryId: null }),
                backupRecord({ id: 'noCategory', categoryId: null }),
                { id: 'noIdShape' }
            ]
        }
    });
    var ids = result.months['2026-12'].map(function (r) { return r.id; });
    assert.equal(ids.indexOf('good') !== -1, true);
    assert.equal(ids.indexOf('badDate'), -1);
    assert.equal(ids.indexOf('noAmount'), -1);
    assert.equal(ids.indexOf('overCap'), -1);
    assert.equal(ids.indexOf('badType'), -1);
    assert.equal(ids.indexOf('badTransfer'), -1);
    assert.ok(ids.indexOf('noCategory') !== -1);

    var categories = result.months['2026-12'].filter(function (r) { return r.id === 'noCategory'; });
    assert.equal(categories[0].categoryId, 'other_expense');

    var codes = result.warnings.map(function (w) { return w.code; });
    assert.ok(codes.indexOf('SKIPPED_RECORD') !== -1);
    assert.ok(codes.indexOf('SKIPPED_TRANSFER') !== -1);
    assert.ok(codes.indexOf('MISSING_CATEGORY') !== -1);
    assert.equal(result.skipped, 6);
});

test('expense-core backup: month mismatch is recomputed', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-11': [backupRecord({ id: 'move', date: '2026-12-05' })]
        }
    });
    assert.equal(result.ok, true);
    assert.equal(result.months['2026-12'].length, 1);
    assert.equal(result.months['2026-11'], undefined);
    assert.ok(result.warnings.some(function (w) { return w.code === 'MONTH_MISMATCH'; }));
});

test('expense-core backup: duplicate ids keep the newer record', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-12': [
                backupRecord({ id: 'dupe', amountMinor: 100, updatedAt: '2026-12-10T10:00:00.000Z' }),
                backupRecord({ id: 'dupe', amountMinor: 200, updatedAt: '2026-12-11T10:00:00.000Z' })
            ]
        }
    });
    assert.equal(result.count, 1);
    assert.equal(result.months['2026-12'][0].amountMinor, 200);
    assert.ok(result.warnings.some(function (w) { return w.code === 'DUPLICATE_ID'; }));
});

test('expense-core backup: caps records at the documented limit', () => {
    assert.equal(core.BACKUP_MAX_EXPENSES, 20000);
    var records = [];
    for (var i = 0; i < 20001; i++) {
        records.push(backupRecord({ id: 'cap' + i }));
    }
    var result = core.validateExpenseBackup({ schemaVersion: 1, months: { '2026-12': records } });
    assert.equal(result.ok, true);
    assert.equal(result.count, 20000);
    assert.equal(result.truncated, true);
    assert.ok(result.warnings.some(function (w) { return w.code === 'TRUNCATED'; }));
});

test('expense-core merge: newer records replace and older ones are kept', () => {
    var current = {
        '2026-12': [
            backupRecord({ id: 'keep', amountMinor: 100, updatedAt: '2026-12-10T10:00:00.000Z' }),
            backupRecord({ id: 'update', amountMinor: 200, updatedAt: '2026-12-10T10:00:00.000Z' })
        ]
    };
    var incoming = {
        '2026-12': [
            backupRecord({ id: 'keep', amountMinor: 999, updatedAt: '2026-12-09T10:00:00.000Z' }),
            backupRecord({ id: 'update', amountMinor: 300, updatedAt: '2026-12-11T10:00:00.000Z' }),
            backupRecord({ id: 'new', amountMinor: 400 })
        ]
    };
    var merged = core.mergeExpenseMonths(current, incoming);
    var ids = merged.months['2026-12'].map(function (r) { return r.id; });
    assert.equal(merged.added, 1);
    assert.equal(merged.updated, 1);
    assert.equal(merged.kept, 1);
    assert.equal(ids.length, 3);
    assert.equal(merged.months['2026-12'].filter(function (r) { return r.id === 'keep'; })[0].amountMinor, 100);
    assert.equal(merged.months['2026-12'].filter(function (r) { return r.id === 'update'; })[0].amountMinor, 300);
    assert.equal(merged.months['2026-12'].filter(function (r) { return r.id === 'new'; })[0].amountMinor, 400);
    // The input months stay untouched.
    assert.equal(current['2026-12'].length, 2);
});

test('expense-core merge: newer tombstone wins and moves months when needed', () => {
    var current = {
        '2026-11': [
            backupRecord({ id: 'move', date: '2026-11-20', updatedAt: '2026-12-10T10:00:00.000Z' }),
            backupRecord({ id: 'tomb', date: '2026-11-21', updatedAt: '2026-12-10T10:00:00.000Z' })
        ]
    };
    var incoming = {
        '2026-11': [
            backupRecord({ id: 'move', date: '2026-12-05', amountMinor: 555, updatedAt: '2026-12-11T10:00:00.000Z' }),
            backupRecord({
                id: 'tomb',
                date: '2026-11-21',
                deletedAt: '2026-12-12T10:00:00.000Z',
                updatedAt: '2026-12-12T10:00:00.000Z'
            })
        ]
    };
    var merged = core.mergeExpenseMonths(current, incoming);
    assert.equal(merged.months['2026-12'].length, 1);
    assert.equal(merged.months['2026-12'][0].id, 'move');
    assert.equal(merged.months['2026-11'].length, 1);
    assert.equal(merged.months['2026-11'][0].id, 'tomb');
    assert.equal(core.isDeleted(merged.months['2026-11'][0]), true);
});

test('expense-core merge: invalid or empty input returns empty months', () => {
    assert.deepEqual(core.mergeExpenseMonths(null, null), { months: {}, added: 0, updated: 0, kept: 0 });
    var merged = core.mergeExpenseMonths({ 'bad-key': [backupRecord()] }, {});
    assert.deepEqual(merged.months, {});
});

test('expense-core backup helpers: flatten, count and summary', () => {
    var months = {
        '2026-11': [backupRecord({ id: 'h1' })],
        '2026-12': [backupRecord({ id: 'h2' }), backupRecord({ id: 'h3' })]
    };
    assert.equal(core.countExpenseRecords(months), 3);
    assert.equal(core.countExpenseRecords(null), 0);
    assert.equal(core.flattenExpenseMonths(months).length, 3);
    assert.deepEqual(core.flattenExpenseMonths(null), []);

    var summary = core.expenseBackupSummary({
        months: months,
        catalog: { categories: [{ id: 'a' }], accounts: [{ id: 'b' }, { id: 'c' }] }
    });
    assert.equal(summary.transactions, 3);
    assert.equal(summary.months, 2);
    assert.equal(summary.categories, 1);
    assert.equal(summary.accounts, 2);
    assert.equal(core.expenseBackupSummary(null).transactions, 0);
});




// ---------------------------------------------------------------------------
// Category suggestions and scan drafts
// ---------------------------------------------------------------------------

test('expense-core suggestions: keywords map to active categories', () => {
    assert.equal(core.suggestCategory('ABC Restaurant', CATALOG.categories, 'expense').categoryId, 'food_dining');
    assert.equal(core.suggestCategory('BigBasket Order', CATALOG.categories, 'expense').categoryId, 'groceries');
    assert.equal(core.suggestCategory('Uber trip', CATALOG.categories, 'expense').categoryId, 'travel_transport');
    assert.equal(core.suggestCategory('Salary December', CATALOG.categories, 'income').categoryId, 'salary');
    assert.equal(core.suggestCategory('Random Shop', CATALOG.categories, 'income'), null);
    assert.equal(core.suggestCategory('', CATALOG.categories, 'expense'), null);
});

test('expense-core suggestions: archived or missing categories are skipped', () => {
    var categories = core.defaultCategories().map(function (cat) {
        if (cat.id === 'food_dining') cat.isArchived = true;
        return cat;
    });
    assert.equal(core.suggestCategory('ABC Restaurant', categories, 'expense'), null);
    assert.equal(core.suggestCategory('ABC Restaurant', [], 'expense'), null);
});

test('expense-core parser fields: blank date stays blank and missing status needs review', () => {
    var fields = core.fieldsFromParser({
        amountMinor: 58600,
        amountText: 'Rs 586',
        date: '31/02/2026',
        time: '8.45 pm',
        merchant: ' ABC   Restaurant ',
        reference: 'utr 123',
        status: 'unknown',
        paymentApp: '',
        paymentMethod: 'UPI',
        incomeHint: false
    }, { categoryId: 'food_dining', accountId: 'acc_cash' });
    assert.equal(fields.amountMinor, 58600);
    assert.equal(fields.date, '');
    assert.equal(fields.time, null);
    assert.equal(fields.merchant, 'ABC Restaurant');
    assert.equal(fields.reference, 'utr 123');
    assert.equal(fields.status, 'needs_review');
    assert.equal(fields.paymentApp, 'unknown');
    assert.equal(fields.paymentMethod, 'upi');
    assert.equal(fields.categoryId, 'food_dining');
    assert.equal(fields.accountId, 'acc_cash');
    assert.equal(fields.type, 'expense');
});

test('expense-core parser fields: income hint and amount cap', () => {
    var income = core.fieldsFromParser({ amountMinor: 100, incomeHint: true, status: 'completed' });
    assert.equal(income.type, 'income');
    assert.equal(income.status, 'completed');
    var tooLarge = core.fieldsFromParser({ amountMinor: 10000000001 });
    assert.equal(tooLarge.amountMinor, null);
    var negative = core.fieldsFromParser({ amountMinor: -1 });
    assert.equal(negative.amountMinor, null);
});

test('expense-core scan drafts: sanitizes tokens, previews, warnings and fields', () => {
    var sha = new Array(65).join('A');
    var draft = core.normalizeScanDraft({
        id: 'draft_1',
        status: 'other',
        imagePath: '../secret.jpg',
        imageSha256: sha,
        previewDataUrl: 'javascript:alert(1)',
        warnings: ['amount_missing', 'amount_missing', '', 'date_ambiguous'],
        ocrText: 'Paid to ABC',
        fields: {
            amountMinor: 0,
            date: '2026-02-31',
            status: 'weird',
            merchant: ' ABC Restaurant ',
            reference: 'UTR 123'
        },
        confidence: { amount: 'high', date: 'nonsense', status: 'missing' },
        evidence: { amount: { line: 2, text: 'Paid Rs 586', score: 70 } }
    });
    assert.equal(draft.id, 'draft_1');
    assert.equal(draft.status, 'review');
    assert.equal(draft.imageToken, '');
    assert.equal(draft.imageSha256, sha.toLowerCase());
    assert.equal(draft.previewDataUrl, '');
    assert.deepEqual(draft.warnings, ['amount_missing', 'date_ambiguous']);
    assert.equal(draft.fields.amountMinor, null);
    assert.equal(draft.fields.date, '');
    assert.equal(draft.fields.status, 'needs_review');
    assert.equal(draft.fields.merchant, 'ABC Restaurant');
    assert.deepEqual(draft.confidence, { amount: 'high', status: 'missing' });
    assert.equal(draft.evidence.amount.text, 'Paid Rs 586');
});

test('expense-core scan drafts: accepts valid JPEG previews and tokens only', () => {
    var draft = core.normalizeScanDraft({
        imageToken: 'img_123e4567-e89b-12d3-a456-426614174000.jpg',
        previewDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        fields: { amountMinor: 58600, date: '2026-12-10', status: 'completed' }
    });
    assert.equal(draft.imageToken, 'img_123e4567-e89b-12d3-a456-426614174000.jpg');
    assert.equal(draft.previewDataUrl, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    assert.equal(draft.fields.amountMinor, 58600);
    assert.equal(draft.fields.date, '2026-12-10');
});

// ---------------------------------------------------------------------------
// Budgets (Phase 2, WP-26)
// ---------------------------------------------------------------------------

function budgetTxn(id, overrides) {
    return txn(Object.assign({
        id: id,
        amountMinor: 100000,
        categoryId: 'restaurant',
        date: '2026-12-10'
    }, overrides || {}));
}

test('expense-core budgets: normalizes monthly defaults and thresholds', () => {
    var budget = core.normalizeBudget({
        name: '  Food and dining  ',
        categoryId: 'food_dining',
        amountMinor: 500000,
        periodType: 'monthly',
        alertThresholds: [100, 50, 50, '75', 33],
        lastAlertedThreshold: 75,
        lastAlertedPeriod: '2026-12'
    }, new Date(2026, 11, 13, 10, 0, 0));
    assert.equal(budget.name, 'Food and dining');
    assert.equal(budget.categoryId, 'food_dining');
    assert.equal(budget.limitMinor, 500000);
    assert.equal(budget.currency, 'INR');
    assert.equal(budget.periodType, 'monthly');
    assert.equal(budget.startDate, '2026-12-01');
    assert.deepEqual(budget.alertThresholds, [50, 75, 100]);
    assert.equal(budget.lastAlertedThreshold, 75);
    assert.equal(budget.lastAlertedPeriod, '2026-12');
    assert.equal(budget.isActive, true);

    var weekly = core.normalizeBudget({
        name: 'Week', limitMinor: 200000, periodType: 'weekly',
        alertThresholds: []
    }, new Date(2026, 11, 13, 10, 0, 0));
    assert.equal(weekly.startDate, '2026-12-07');
    assert.deepEqual(weekly.alertThresholds, [50, 75, 90, 100]);

    assert.equal(core.normalizeBudget({ name: 'Zero', limitMinor: 0 }), null);
    assert.equal(core.normalizeBudget({ name: 'Big', limitMinor: 10000000001 }), null);
    assert.equal(core.normalizeBudget({
        name: 'Bad custom', limitMinor: 1000, periodType: 'custom',
        startDate: '2026-12-10', endDate: '2026-12-01'
    }), null);
});

test('expense-core budgets: validation reports field errors', () => {
    var missing = core.validateBudget({ periodType: 'monthly' });
    assert.equal(missing.ok, false);
    assert.ok(errorCodes(missing).indexOf('NAME_REQUIRED') !== -1);
    assert.ok(errorCodes(missing).indexOf('LIMIT_REQUIRED') !== -1);

    var badPeriod = core.validateBudget({
        name: 'Bad', limitMinor: 5000, periodType: 'yearly'
    });
    assert.equal(badPeriod.ok, false);
    assert.ok(errorCodes(badPeriod).indexOf('PERIOD_INVALID') !== -1);

    var badCustom = core.validateBudget({
        name: 'Range', limitMinor: 5000, periodType: 'custom',
        startDate: '2026-01-01'
    });
    assert.equal(badCustom.ok, false);
    assert.ok(errorCodes(badCustom).indexOf('DATE_REQUIRED') !== -1);

    var reversed = core.validateBudget({
        name: 'Range', limitMinor: 5000, periodType: 'custom',
        startDate: '2026-02-01', endDate: '2026-01-01'
    });
    assert.equal(reversed.ok, false);
    assert.ok(errorCodes(reversed).indexOf('DATE_ORDER') !== -1);

    var tooLong = core.validateBudget({
        name: 'Range', limitMinor: 5000, periodType: 'custom',
        startDate: '2025-01-01', endDate: '2026-06-01'
    });
    assert.equal(tooLong.ok, false);
    assert.ok(errorCodes(tooLong).indexOf('DATE_RANGE') !== -1);

    var valid = core.validateBudget({
        name: 'Food', limitMinor: 5000, periodType: 'monthly'
    }, new Date(2026, 11, 13, 10, 0, 0));
    assert.equal(valid.ok, true);
    assert.equal(valid.out.startDate, '2026-12-01');
});

test('expense-core budgets: period bounds follow month, week and custom ranges', () => {
    var now = new Date(2026, 11, 13, 10, 0, 0);
    var monthly = core.normalizeBudget({
        name: 'Month', limitMinor: 500000, periodType: 'monthly',
        startDate: '2026-11-01'
    }, now);
    var monthBounds = core.budgetPeriodBounds(monthly, now);
    assert.equal(monthBounds.from, '2026-12-01');
    assert.equal(monthBounds.to, '2026-12-31');
    assert.equal(monthBounds.periodKey, '2026-12');
    assert.equal(monthBounds.status, 'active');

    var weekly = core.normalizeBudget({
        name: 'Week', limitMinor: 100000, periodType: 'weekly'
    }, now);
    var weekBounds = core.budgetPeriodBounds(weekly, now);
    assert.equal(weekBounds.from, '2026-12-07');
    assert.equal(weekBounds.to, '2026-12-13');
    assert.equal(weekBounds.periodKey, 'w_2026-12-07');

    var custom = core.normalizeBudget({
        name: 'Trip', limitMinor: 300000, periodType: 'custom',
        startDate: '2026-12-10', endDate: '2026-12-20'
    }, now);
    var customBounds = core.budgetPeriodBounds(custom, now);
    assert.equal(customBounds.from, '2026-12-10');
    assert.equal(customBounds.to, '2026-12-20');
    assert.equal(customBounds.periodKey, 'c_2026-12-10_2026-12-20');
    assert.equal(customBounds.status, 'active');

    var early = core.normalizeBudget({
        name: 'Later', limitMinor: 300000, periodType: 'custom',
        startDate: '2026-12-20', endDate: '2026-12-28'
    }, now);
    assert.equal(core.budgetPeriodBounds(early, now).status, 'upcoming');

    var ended = core.normalizeBudget({
        name: 'Past', limitMinor: 300000, periodType: 'custom',
        startDate: '2026-12-01', endDate: '2026-12-05'
    }, now);
    assert.equal(core.budgetPeriodBounds(ended, now).status, 'ended');

    var paused = core.normalizeBudget({
        name: 'Paused', limitMinor: 300000, periodType: 'monthly',
        isActive: false
    }, now);
    assert.equal(core.budgetPeriodBounds(paused, now).status, 'paused');
});

test('expense-core budgets: spent counts completed category-subtree expenses only', () => {
    var now = new Date(2026, 11, 13, 10, 0, 0);
    var budget = core.normalizeBudget({
        name: 'Food', categoryId: 'food_dining', limitMinor: 500000,
        periodType: 'monthly', startDate: '2026-12-01'
    }, now);
    var records = [
        budgetTxn('a', { amountMinor: 200000, categoryId: 'restaurant' }),
        budgetTxn('b', { amountMinor: 100000, categoryId: 'food_dining' }),
        budgetTxn('c', { amountMinor: 50000, categoryId: 'groceries' }),
        budgetTxn('d', { amountMinor: 900000, type: 'income', categoryId: 'other_income' }),
        budgetTxn('e', { amountMinor: 70000, status: 'needs_review', categoryId: 'cafe' }),
        budgetTxn('f', { amountMinor: 80000, categoryId: 'cafe', date: '2026-11-30' }),
        budgetTxn('g', { amountMinor: 60000, categoryId: 'cafe', deletedAt: '2026-12-11T00:00:00.000Z' })
    ];
    var progress = core.budgetProgress(records, budget, CATALOG.categories, now);
    assert.equal(progress.spentMinor, 300000);
    assert.equal(progress.limitMinor, 500000);
    assert.equal(progress.remainingMinor, 200000);
    assert.equal(progress.percent, 60);
    assert.equal(progress.threshold, 50);
    assert.equal(progress.level, 'watch');
    assert.equal(progress.isOver, false);

    var all = core.normalizeBudget({
        name: 'All', limitMinor: 400000, periodType: 'monthly',
        startDate: '2026-12-01'
    }, now);
    assert.equal(core.budgetProgress(records, all, CATALOG.categories, now).spentMinor, 350000);

    var over = core.normalizeBudget({
        name: 'Tight', categoryId: 'food_dining', limitMinor: 100000,
        periodType: 'monthly', startDate: '2026-12-01'
    }, now);
    var overProgress = core.budgetProgress(records, over, CATALOG.categories, now);
    assert.equal(overProgress.threshold, 100);
    assert.equal(overProgress.level, 'over');
    assert.equal(overProgress.isOver, true);
    assert.equal(overProgress.remainingMinor, -200000);
});

test('expense-core budgets: thresholds and alerts advance per period', () => {
    var now = new Date(2026, 11, 13, 10, 0, 0);
    var budget = core.normalizeBudget({
        name: 'Food', categoryId: 'food_dining', limitMinor: 100000,
        periodType: 'monthly', startDate: '2026-12-01'
    }, now);
    var records = [budgetTxn('a', { amountMinor: 96000 })];
    var progress = core.budgetProgress(records, budget, CATALOG.categories, now);
    assert.equal(progress.threshold, 90);
    assert.equal(core.budgetNextAlert(progress, 0), 90);
    assert.equal(core.budgetNextAlert(progress, 90), null);
    assert.equal(core.budgetNextAlert(progress, 75), 90);
    assert.equal(core.budgetNextAlert(progress, 100), null);

    budget.lastAlertedThreshold = 50;
    budget.lastAlertedPeriod = '2026-12';
    // UI compares the stored period first; a new period restarts at zero.
    assert.equal(budget.lastAlertedPeriod, '2026-12');
    assert.equal(progress.bounds.periodKey, '2026-12');
});

test('expense-core budgets: list and merge keep newer entries', () => {
    var current = [{
        id: 'budget_1', name: 'Old', limitMinor: 100000, periodType: 'monthly',
        startDate: '2026-12-01', updatedAt: '2026-12-01T00:00:00.000Z'
    }];
    var incoming = [
        {
            id: 'budget_1', name: 'New', limitMinor: 200000, periodType: 'monthly',
            startDate: '2026-12-01', updatedAt: '2026-12-05T00:00:00.000Z'
        },
        {
            id: 'budget_2', name: 'Added', limitMinor: 300000, periodType: 'weekly',
            startDate: '2026-12-07', updatedAt: '2026-12-05T00:00:00.000Z'
        }
    ];
    var merged = core.mergeBudgets(current, incoming);
    assert.equal(merged.added, 1);
    assert.equal(merged.updated, 1);
    assert.equal(merged.budgets.length, 2);
    assert.equal(merged.budgets[0].name, 'New');
    assert.equal(merged.budgets[1].id, 'budget_2');

    var older = core.mergeBudgets(merged.budgets, [{
        id: 'budget_1', name: 'Stale', limitMinor: 1, periodType: 'monthly',
        startDate: '2026-12-01', updatedAt: '2026-11-01T00:00:00.000Z'
    }]);
    assert.equal(older.kept, 1);
    assert.equal(older.budgets[0].name, 'New');

    var progressList = core.budgetProgressList(
        [budgetTxn('a')],
        core.normalizeBudgets(merged.budgets),
        CATALOG.categories,
        new Date(2026, 11, 13, 10, 0, 0)
    );
    assert.equal(progressList.length, 2);
});

test('expense-core budgets: backup validation keeps budgets and summary counts them', () => {
    var backup = {
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        budgets: [
            {
                id: 'budget_1', name: 'Food', limitMinor: 500000,
                periodType: 'monthly', startDate: '2026-12-01'
            },
            { id: 'budget_bad', name: 'Bad', limitMinor: 0 }
        ]
    };
    var result = core.validateExpenseBackup(backup);
    assert.equal(result.ok, true);
    assert.equal(result.budgets.length, 1);
    assert.equal(result.budgets[0].id, 'budget_1');
    assert.ok(warningCodes(result).indexOf('SKIPPED_BUDGET') !== -1);

    var summary = core.expenseBackupSummary({
        months: {},
        budgets: result.budgets
    });
    assert.equal(summary.budgets, 1);
});

// ---------------------------------------------------------------------------
// Recurring rules (Phase 2, WP-27)
// ---------------------------------------------------------------------------

function recurringRule(overrides) {
    return core.normalizeRecurringRule(Object.assign({
        id: 'rule_1',
        name: 'Rent',
        type: 'expense',
        amountMinor: 1500000,
        categoryId: 'rent',
        accountId: 'acc_bank',
        merchant: 'Landlord',
        frequency: 'monthly',
        intervalValue: 1,
        dayOfMonth: 31,
        nextDueDate: '2026-01-31',
        reminder: { enabled: true, daysBefore: 1, time: '09:00' },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
    }, overrides || {}));
}

test('expense-core recurring: normalizes defaults, intervals and reminders', () => {
    var rule = recurringRule({
        name: '  House rent  ',
        intervalValue: 0,
        reminder: { enabled: true, daysBefore: 99, time: '9:05' },
        endDate: '2025-12-01'
    });
    assert.equal(rule.name, 'House rent');
    assert.equal(rule.type, 'expense');
    assert.equal(rule.currency, 'INR');
    assert.equal(rule.intervalValue, 1);
    assert.equal(rule.dayOfMonth, 31);
    assert.equal(rule.nextDueDate, '2026-01-31');
    assert.equal(rule.endDate, '2025-12-01');
    assert.equal(rule.reminder.daysBefore, 30);
    assert.equal(rule.reminder.time, '09:05');

    var fallback = core.normalizeRecurringRule({
        name: 'Salary',
        type: 'income',
        amountMinor: 5000000,
        frequency: 'daily',
        nextDueDate: '2026-03-04'
    });
    assert.equal(fallback.categoryId, 'other_income');
    assert.equal(fallback.accountId, 'acc_cash');
    assert.equal(fallback.dayOfMonth, 4);
    assert.equal(fallback.intervalValue, 1);
    assert.equal(fallback.reminder.enabled, false);
});

test('expense-core recurring: validation reports field errors', () => {
    var bad = core.validateRecurringRule({
        name: '',
        type: 'transfer',
        amountMinor: 0,
        frequency: 'hourly',
        intervalValue: 0,
        nextDueDate: 'not-a-date',
        endDate: '2026-01-01',
        reminder: { enabled: true, daysBefore: 45, time: '25:00' }
    });
    assert.equal(bad.ok, false);
    var fields = bad.errors.map(function (e) { return e.field; });
    assert.ok(fields.indexOf('name') !== -1);
    assert.ok(fields.indexOf('type') !== -1);
    assert.ok(fields.indexOf('amountMinor') !== -1);
    assert.ok(fields.indexOf('frequency') !== -1);
    assert.ok(fields.indexOf('intervalValue') !== -1);
    assert.ok(fields.indexOf('nextDueDate') !== -1);
    assert.ok(fields.indexOf('reminderDays') !== -1);
    assert.ok(fields.indexOf('reminderTime') !== -1);

    var order = core.validateRecurringRule({
        name: 'Rent',
        type: 'expense',
        amountMinor: 100000,
        frequency: 'monthly',
        intervalValue: 1,
        nextDueDate: '2026-06-01',
        endDate: '2026-05-01'
    });
    assert.equal(order.ok, false);
    assert.ok(errorCodes(order).indexOf('DATE_ORDER') !== -1);
    assert.equal(order.errors[0].field, 'endDate');

    var inactive = core.validateRecurringRule({
        name: 'Rent',
        type: 'expense',
        amountMinor: 100000,
        frequency: 'monthly',
        intervalValue: 1,
        nextDueDate: '2026-06-01',
        endDate: '2026-05-01',
        isActive: false
    });
    assert.equal(inactive.ok, true);
    assert.equal(inactive.out.isActive, false);
});

test('expense-core recurring: daily, weekly, monthly, yearly and custom advance', () => {
    var daily = recurringRule({
        frequency: 'daily', intervalValue: 3, nextDueDate: '2026-01-05', dayOfMonth: 5
    });
    assert.equal(core.recurringAdvanceDate(daily, '2026-01-05'), '2026-01-08');

    var weekly = recurringRule({
        frequency: 'weekly', intervalValue: 2, nextDueDate: '2026-01-05', dayOfMonth: 5
    });
    assert.equal(core.recurringAdvanceDate(weekly, '2026-01-05'), '2026-01-19');

    var monthly = recurringRule();
    assert.equal(core.recurringAdvanceDate(monthly, '2026-01-31'), '2026-02-28');
    assert.equal(core.recurringAdvanceDate(monthly, '2026-02-28'), '2026-03-31');
    assert.equal(core.recurringAdvanceDate(monthly, '2026-03-31'), '2026-04-30');
    assert.equal(core.recurringAdvanceDate(monthly, '2026-04-30'), '2026-05-31');

    var yearly = recurringRule({
        frequency: 'yearly', intervalValue: 2,
        nextDueDate: '2024-02-29', dayOfMonth: 29
    });
    assert.equal(core.recurringAdvanceDate(yearly, '2024-02-29'), '2026-02-28');
    assert.equal(core.recurringAdvanceDate(yearly, '2026-02-28'), '2028-02-29');

    var custom = recurringRule({
        frequency: 'custom', intervalValue: 10,
        nextDueDate: '2026-01-05', dayOfMonth: 5
    });
    assert.equal(core.recurringAdvanceDate(custom, '2026-01-05'), '2026-01-15');
});

test('expense-core recurring: record advances one cycle, skip jumps past today', () => {
    var rule = recurringRule();
    var recorded = core.recurringAdvanceRule(rule, new Date(2026, 2, 15, 10, 0, 0));
    assert.equal(recorded.nextDueDate, '2026-02-28');
    assert.equal(recorded.isActive, true);

    var skipped = core.recurringSkipRule(rule, new Date(2026, 2, 15, 10, 0, 0));
    assert.equal(skipped.nextDueDate, '2026-03-31');

    var endedSource = recurringRule({ endDate: '2026-01-31' });
    var ended = core.recurringAdvanceRule(endedSource, new Date(2026, 0, 31, 10, 0, 0));
    assert.equal(ended.nextDueDate, '2026-02-28');
    assert.equal(ended.endDate, '2026-01-31');
    assert.equal(ended.isActive, false);
    assert.equal(core.recurringRuleStatus(ended, new Date(2026, 1, 1)), 'ended');
});

test('expense-core recurring: plan, reminders and month-end safety', () => {
    var rule = recurringRule();
    var plan = core.recurringPlan(rule, new Date(2026, 0, 30, 12, 0, 0));
    assert.equal(plan.status, 'upcoming');
    assert.equal(plan.daysUntilDue, 1);
    assert.equal(plan.reminderDate, '2026-01-30');
    assert.equal(plan.reminderAt.time, '09:00');
    assert.equal(plan.reminderAt.at, new Date(2026, 0, 30, 9, 0, 0).getTime());

    var due = core.recurringPlan(rule, new Date(2026, 1, 2, 12, 0, 0));
    assert.equal(due.status, 'due');
    assert.equal(due.isOverdue, true);
    assert.equal(due.daysUntilDue, -2);

    var paused = recurringRule({ isActive: false });
    assert.equal(core.recurringRuleStatus(paused, new Date(2026, 0, 1)), 'paused');

    var large = recurringRule({ dayOfMonth: 31, nextDueDate: '2026-02-28' });
    assert.equal(large.dayOfMonth, 31);
    assert.equal(core.recurringAdvanceDate(large, '2026-02-28'), '2026-03-31');
});

test('expense-core recurring: recorded transaction is explicit and linked to the rule', () => {
    var rule = recurringRule();
    var record = core.recurringRecordedTransaction(rule, new Date(2026, 0, 31, 10, 0, 0));
    assert.ok(record);
    assert.equal(record.type, 'expense');
    assert.equal(record.status, 'completed');
    assert.equal(record.amountMinor, 1500000);
    assert.equal(record.date, '2026-01-31');
    assert.equal(record.categoryId, 'rent');
    assert.equal(record.accountId, 'acc_bank');
    assert.equal(record.merchant, 'Landlord');
    assert.equal(record.notes, 'Rent');
    assert.equal(record.source, 'recurring');
    assert.equal(record.recurringRuleId, 'rule_1');
    assert.equal(record.isVerified, true);

    var income = recurringRule({
        type: 'income', categoryId: 'salary', accountId: 'acc_bank', merchant: ''
    });
    var salary = core.recurringRecordedTransaction(income, new Date(2026, 0, 31, 10, 0, 0));
    assert.equal(salary.type, 'income');
    assert.equal(salary.merchant, 'Rent');
    assert.equal(salary.categoryId, 'salary');
});

test('expense-core recurring: merge keeps newer rules and adds fresh ones', () => {
    var current = [
        recurringRule({ updatedAt: '2026-01-01T00:00:00.000Z', name: 'Old' }),
        recurringRule({ id: 'rule_keep', name: 'Keep', updatedAt: '2026-01-01T00:00:00.000Z' })
    ];
    var incoming = [
        recurringRule({ updatedAt: '2026-02-01T00:00:00.000Z', name: 'New' }),
        recurringRule({ id: 'rule_added', name: 'Added' }),
        recurringRule({ id: 'rule_keep', name: 'Stale', updatedAt: '2025-12-01T00:00:00.000Z' })
    ];
    var merged = core.mergeRecurringRules(current, incoming);
    assert.equal(merged.rules.length, 3);
    assert.equal(merged.added, 1);
    assert.equal(merged.updated, 1);
    assert.equal(merged.kept, 1);
    var byId = {};
    merged.rules.forEach(function (item) { byId[item.id] = item; });
    assert.equal(byId.rule_1.name, 'New');
    assert.equal(byId.rule_added.name, 'Added');
    assert.equal(byId.rule_keep.name, 'Keep');
});

test('expense-core recurring: backup validation keeps rules and summary counts them', () => {
    var backup = {
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        recurring: [
            {
                id: 'rule_1', name: 'Rent', type: 'expense', amountMinor: 1500000,
                frequency: 'monthly', intervalValue: 1, nextDueDate: '2026-01-31',
                dayOfMonth: 31
            },
            { id: 'rule_bad', name: 'Bad', amountMinor: 0 }
        ]
    };
    var result = core.validateExpenseBackup(backup);
    assert.equal(result.ok, true);
    assert.equal(result.recurring.length, 1);
    assert.equal(result.recurring[0].id, 'rule_1');
    assert.equal(result.recurring[0].dayOfMonth, 31);
    assert.ok(warningCodes(result).indexOf('SKIPPED_RECURRING') !== -1);

    var summary = core.expenseBackupSummary({
        months: {},
        recurring: result.recurring
    });
    assert.equal(summary.recurring, 1);

    var invalid = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {},
        recurring: 'nope'
    });
    assert.equal(invalid.ok, true);
    assert.ok(warningCodes(invalid).indexOf('RECURRING_INVALID') !== -1);
});

// ---------------------------------------------------------------------------
// People and Khata links (Phase 2, WP-28)
// ---------------------------------------------------------------------------

function person(overrides) {
    return core.normalizePerson(Object.assign({
        id: 'person_1',
        displayName: 'Ravi Kumar',
        phoneLabel: '98765 43210',
        notes: 'Shop next door',
        ledgerPartyKey: 'p:9876543210',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
    }, overrides || {}));
}

function khataBill(overrides) {
    return Object.assign({
        id: 1,
        party: 'Ravi Kumar',
        phone: '98765 43210',
        total: 1500,
        dueDate: '2026-12-20',
        payments: [],
        createdAt: 1764547200000
    }, overrides || {});
}

test('expense-core people: party keys match Khata phone and name rules', () => {
    assert.equal(core.personPartyKeyFromName('Ravi', '098765 43210'), 'p:9876543210');
    assert.equal(core.personPartyKeyFromName('Ravi', '+91 98765 43210'), 'p:9876543210');
    assert.equal(core.personPartyKeyFromName(' Ravi   Kumar ', ''), 'n:ravi kumar');
    assert.equal(core.personPartyKeyFromName('', ''), '');
    assert.equal(core.ledgerBillPartyKey(khataBill()), 'p:9876543210');
    assert.equal(
        core.ledgerBillPartyKey(khataBill({ phone: '' })),
        'n:ravi kumar'
    );
});

test('expense-core people: normalization trims fields and drops duplicate links', () => {
    var list = core.normalizePeople([
        person({ displayName: '  Ravi Kumar  ', notes: '  hello  ' }),
        person({ id: 'person_2', displayName: 'Copy', ledgerPartyKey: 'p:9876543210' }),
        person({ id: 'person_1', displayName: 'Duplicate id' }),
        { displayName: '   ' },
        person({ id: 'person_3', displayName: 'No link', ledgerPartyKey: 'bad' })
    ]);
    assert.equal(list.length, 3);
    assert.equal(list[0].displayName, 'Ravi Kumar');
    assert.equal(list[0].notes, 'hello');
    assert.equal(list[1].ledgerPartyKey, null);
    assert.equal(list[2].ledgerPartyKey, null);
    assert.equal(core.normalizePerson(null), null);
});

test('expense-core people: validation reports field errors and duplicate links', () => {
    var bad = core.validatePerson({ displayName: '', phoneLabel: '1'.repeat(30) });
    assert.equal(bad.ok, false);
    assert.ok(errorCodes(bad).indexOf('NAME_REQUIRED') !== -1);
    assert.ok(errorCodes(bad).indexOf('PHONE_TOO_LONG') !== -1);

    var duplicate = core.validatePerson({
        id: 'person_2',
        displayName: 'Second',
        ledgerPartyKey: 'p:9876543210'
    }, new Date(2026, 11, 14), { people: [person()] });
    assert.equal(duplicate.ok, false);
    assert.ok(errorCodes(duplicate).indexOf('LEDGER_ALREADY_LINKED') !== -1);

    var same = core.validatePerson({
        id: 'person_1',
        displayName: 'Renamed',
        ledgerPartyKey: 'p:9876543210'
    }, new Date(2026, 11, 14), { people: [person()] });
    assert.equal(same.ok, true);
    assert.equal(same.out.displayName, 'Renamed');
});

test('expense-core people: Khata balances count each linked bill once', () => {
    var bills = [
        khataBill(),
        khataBill({ id: 2, total: 500, payments: [{ amount: 200, at: 1 }], dueDate: '2026-12-01' }),
        khataBill({ id: 3, party: 'Other', phone: '9000000000', total: 999 }),
        khataBill({ id: 1, total: 1500 }),
        null
    ];
    var stats = core.personKhataStats(person(), bills, new Date(2026, 11, 14));
    assert.equal(stats.linked, true);
    assert.equal(stats.billCount, 2);
    assert.equal(stats.openBills, 2);
    assert.equal(stats.totalMinor, 200000);
    assert.equal(stats.paidMinor, 20000);
    assert.equal(stats.pendingMinor, 180000);
    assert.equal(stats.overdueBills, 1);
    assert.equal(stats.overdueMinor, 30000);
    assert.equal(stats.nextDueDate, '2026-12-01');

    var unlinked = core.personKhataStats(person({ ledgerPartyKey: null }), bills);
    assert.equal(unlinked.linked, false);
    assert.equal(unlinked.pendingMinor, 0);
});

test('expense-core people: directory summary and sorting keep archived last', () => {
    var bills = [khataBill(), khataBill({
        id: 4, party: 'Sita', phone: '9123456780', total: 700
    })];
    var people = [
        person({ id: 'person_2', displayName: 'Sita', phoneLabel: '9123456780', ledgerPartyKey: 'p:9123456780' }),
        person({ id: 'person_3', displayName: 'Archived', isArchived: true, ledgerPartyKey: null }),
        person({ id: 'person_4', displayName: 'No Khata', ledgerPartyKey: null }),
        person()
    ];
    var rows = core.peopleWithBalances(people, bills, new Date(2026, 11, 14));
    assert.deepEqual(rows.map(function (row) { return row.person.id; }),
        ['person_1', 'person_2', 'person_4', 'person_3']);
    var summary = core.peopleSummary(people, bills, new Date(2026, 11, 14));
    assert.equal(summary.people, 4);
    assert.equal(summary.active, 3);
    assert.equal(summary.archived, 1);
    assert.equal(summary.linked, 2);
    assert.equal(summary.unlinked, 2);
    assert.equal(summary.pendingMinor, 220000);
});

test('expense-core people: Khata party picker flags linked parties', () => {
    var parties = core.khataPartySummaries([
        khataBill(),
        khataBill({ id: 2, total: 500, payments: [{ amount: 500, at: 1 }] }),
        khataBill({ id: 5, party: 'Other', phone: '', total: 100 })
    ], [person()], new Date(2026, 11, 14));
    assert.equal(parties.length, 2);
    assert.equal(parties[0].key, 'p:9876543210');
    assert.equal(parties[0].linked, true);
    assert.equal(parties[0].billCount, 2);
    assert.equal(parties[0].pendingMinor, 150000);
    assert.equal(parties[1].linked, false);
});

test('expense-core people: tagged transaction totals never touch Khata balance', () => {
    var stats = core.personTaggedStats([
        txn({ id: 'exp_1', personId: 'person_1', amountMinor: 50000 }),
        txn({ id: 'exp_2', type: 'income', personId: 'person_1', amountMinor: 20000 }),
        txn({ id: 'exp_3', personId: 'person_2' }),
        txn({ id: 'exp_4', personId: 'person_1', status: 'pending' })
    ], 'person_1');
    assert.equal(stats.count, 2);
    assert.equal(stats.expenseMinor, 50000);
    assert.equal(stats.incomeMinor, 20000);
});

test('expense-core people: merge keeps newer people and prevents double links', () => {
    var merged = core.mergePeople([
        person({ id: 'person_1', displayName: 'Old' }),
        person({ id: 'person_keep', displayName: 'Keep', ledgerPartyKey: null })
    ], [
        person({ id: 'person_1', displayName: 'New', updatedAt: '2026-12-10T00:00:00.000Z' }),
        person({ id: 'person_keep', displayName: 'Stale', updatedAt: '2026-01-01T00:00:00.000Z' }),
        person({ id: 'person_added', displayName: 'Added', ledgerPartyKey: null }),
        person({ id: 'person_extra', displayName: 'Extra', updatedAt: '2026-12-10T00:00:00.000Z' })
    ]);
    assert.equal(merged.people.length, 4);
    assert.equal(merged.added, 2);
    assert.equal(merged.updated, 1);
    assert.equal(merged.kept, 1);
    // The duplicate incoming link is stripped before the merge, so no
    // existing person loses a link here.
    assert.equal(merged.unlinked, 0);
    var byId = {};
    merged.people.forEach(function (item) { byId[item.id] = item; });
    assert.equal(byId.person_1.displayName, 'New');
    assert.equal(byId.person_keep.displayName, 'Keep');
    assert.equal(byId.person_extra.ledgerPartyKey, null);
});

test('expense-core people: backup validation keeps people and summary counts them', () => {
    var backup = {
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        people: [
            {
                id: 'person_1', displayName: 'Ravi',
                ledgerPartyKey: 'p:9876543210'
            },
            { id: 'person_bad', displayName: '' },
            {
                id: 'person_dup', displayName: 'Duplicate',
                ledgerPartyKey: 'p:9876543210'
            }
        ]
    };
    var result = core.validateExpenseBackup(backup);
    assert.equal(result.ok, true);
    assert.equal(result.people.length, 2);
    assert.equal(result.people[1].ledgerPartyKey, null);
    assert.ok(warningCodes(result).indexOf('SKIPPED_PERSON') !== -1);
    assert.ok(warningCodes(result).indexOf('DUPLICATE_KHATA_LINK') !== -1);

    var summary = core.expenseBackupSummary({ months: {}, people: result.people });
    assert.equal(summary.people, 2);

    var invalid = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {},
        people: 'nope'
    });
    assert.equal(invalid.ok, true);
    assert.ok(warningCodes(invalid).indexOf('PEOPLE_INVALID') !== -1);
});

// ---------------------------------------------------------------------------
// Splits and refunds (WP-29)
// ---------------------------------------------------------------------------

test('expense-core split: equal shares use largest remainder deterministically', () => {
    var three = core.splitEvenShares(10000, 3);
    assert.equal(three.ok, true);
    assert.deepEqual(three.shares, [3334, 3333, 3333]);
    assert.equal(three.remainderMinor, 1);

    var two = core.splitEvenShares(999, 2);
    assert.deepEqual(two.shares, [500, 499]);
    var tiny = core.splitEvenShares(1, 3);
    assert.deepEqual(tiny.shares, [1, 0, 0]);
    var exact = core.splitEvenShares(120000, 4);
    assert.deepEqual(exact.shares, [30000, 30000, 30000, 30000]);
    assert.equal(exact.remainderMinor, 0);

    var badCount = core.splitEvenShares(10000, 1);
    assert.equal(badCount.ok, false);
    assert.ok(badCount.errors.some(function (e) { return e.code === 'SPLIT_PARTICIPANTS_INVALID'; }));
    var tooMany = core.splitEvenShares(10000, core.SPLIT_MAX_PARTICIPANTS + 1);
    assert.equal(tooMany.ok, false);
});

test('expense-core split: percentages convert to paise with deterministic rounding', () => {
    var thirds = core.splitPercentageShares(10000, [33.33, 33.33, 33.34]);
    assert.equal(thirds.ok, true);
    assert.deepEqual(thirds.shares, [3333, 3333, 3334]);
    assert.equal(thirds.remainderMinor, 0);

    var half = core.splitPercentageShares(999, [50, 50]);
    assert.deepEqual(half.shares, [500, 499]);

    var sum = half.shares.reduce(function (a, b) { return a + b; }, 0);
    assert.equal(sum, 999);

    var bad = core.splitPercentageShares(1000, [40, 40]);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some(function (e) { return e.code === 'SPLIT_PERCENT_SUM'; }));
    var invalid = core.splitPercentageShares(1000, [120, -20]);
    assert.equal(invalid.ok, false);
    assert.ok(invalid.errors.some(function (e) { return e.code === 'SPLIT_PERCENT_INVALID'; }));
});

test('expense-core split: percentage validation reports the percentage total', () => {
    var split = core.normalizeSplit({
        mode: 'percentage',
        participants: [
            { name: 'A', percent: 50 },
            { name: 'B', percent: 30 },
            { name: 'C', percent: 10 }
        ]
    }, 10000, 'expense');
    var check = core.validateSplit(split, 10000);
    assert.equal(check.ok, false);
    assert.equal(check.errors[0].code, 'SPLIT_PERCENT_SUM');
});

test('expense-core split: custom shares must add up to the total', () => {
    var good = core.splitCustomShares(10000, [3333, 3333, 3334]);
    assert.equal(good.ok, true);
    assert.deepEqual(good.shares, [3333, 3333, 3334]);
    assert.equal(good.remainderMinor, 0);

    var short = core.splitCustomShares(10000, [5000, 4000]);
    assert.equal(short.ok, false);
    assert.equal(short.remainderMinor, 1000);
    assert.ok(short.errors.some(function (e) { return e.code === 'SPLIT_SUM_MISMATCH'; }));

    var negative = core.splitCustomShares(10000, [12000, -2000]);
    assert.equal(negative.ok, false);
    assert.ok(negative.errors.some(function (e) { return e.code === 'SPLIT_SHARE_INVALID'; }));
});

test('expense-core split: normalize recomputes shares and validates the total', () => {
    var record = txn({
        id: 'split_1',
        amountMinor: 10000,
        split: {
            mode: 'equal',
            participants: [{ name: 'Asha' }, { name: 'Ben' }, { name: '' }]
        }
    });
    assert.equal(record.split.mode, 'equal');
    assert.equal(record.split.participants.length, 3);
    assert.equal(record.split.participants[0].name, 'Asha');
    assert.equal(record.split.participants[2].name, 'Person 3');
    assert.deepEqual(record.split.participants.map(function (p) { return p.amountMinor; }),
        [3334, 3333, 3333]);
    assert.equal(record.split.remainderMinor, 0);
    assert.equal(core.validateSplit(record.split, 10000).ok, true);

    var percent = txn({
        id: 'split_2',
        amountMinor: 999,
        split: {
            mode: 'percentage',
            participants: [
                { name: 'A', percent: 50 },
                { name: 'B', percent: 50 }
            ]
        }
    });
    assert.deepEqual(percent.split.participants.map(function (p) { return p.amountMinor; }), [500, 499]);
    assert.deepEqual(percent.split.participants.map(function (p) { return p.percentBasis; }), [5000, 5000]);
    assert.equal(core.validateSplit(percent.split, 999).ok, true);

    var stale = txn({
        id: 'split_3',
        amountMinor: 12000,
        split: {
            mode: 'equal',
            participants: [{ name: 'A' }, { name: 'B' }]
        }
    });
    var mismatch = core.validateSplit(stale.split, 10000);
    assert.equal(mismatch.ok, false);
    assert.ok(mismatch.errors.some(function (e) { return e.code === 'SPLIT_TOTAL_MISMATCH'; }));

    var transferSplit = core.normalizeTransaction({
        id: 'split_4',
        type: 'transfer',
        amountMinor: 1000,
        date: '2026-12-10',
        accountId: 'acc_cash',
        transferAccountId: 'acc_bank',
        transferDirection: 'out',
        split: { mode: 'equal', participants: [{ name: 'A' }, { name: 'B' }] }
    });
    assert.equal(transferSplit.split, null);
});

test('expense-core split: transaction validation accepts a valid split and rejects bad ones', () => {
    var valid = txn({
        split: {
            mode: 'equal',
            participants: [{ name: 'A' }, { name: 'B' }]
        }
    });
    assert.equal(core.validateTransaction(valid).ok, true);

    // Stale split data must survive to validation: overwrite after normalize.
    var wrongTotal = Object.assign(txn({ amountMinor: 10000 }), {
        split: {
            mode: 'custom',
            totalMinor: 5000,
            participants: [
                { name: 'A', amountMinor: 5000 },
                { name: 'B', amountMinor: 5000 }
            ]
        }
    });
    var codes = errorCodes(core.validateTransaction(wrongTotal));
    assert.ok(codes.indexOf('SPLIT_TOTAL_MISMATCH') !== -1);

    var badShares = Object.assign(txn({ amountMinor: 10000 }), {
        split: {
            mode: 'custom',
            totalMinor: 10000,
            participants: [
                { name: 'A', amountMinor: 4000 },
                { name: 'B', amountMinor: 4000 }
            ]
        }
    });
    assert.ok(errorCodes(core.validateTransaction(badShares)).indexOf('SPLIT_SUM_MISMATCH') !== -1);

    var tooFew = txn({
        amountMinor: 10000,
        split: {
            mode: 'equal',
            participants: [{ name: 'A' }]
        }
    });
    assert.ok(errorCodes(core.validateTransaction(tooFew)).indexOf('SPLIT_PARTICIPANTS_INVALID') !== -1);
});

test('expense-core refund: creation copies the original category and account', () => {
    var original = txn({ id: 'exp_original', amountMinor: 10000, merchant: 'Sharma Store' });
    var refund = core.createRefundTransaction(original, {
        amountMinor: 3000,
        date: '2026-12-12',
        notes: 'Returned one item'
    });
    assert.equal(refund.type, 'refund');
    assert.equal(refund.status, 'completed');
    assert.equal(refund.originalTransactionId, 'exp_original');
    assert.equal(refund.categoryId, 'food_dining');
    assert.equal(refund.accountId, 'acc_cash');
    assert.equal(refund.merchant, 'Sharma Store');
    assert.equal(refund.amountMinor, 3000);
    assert.equal(refund.notes, 'Returned one item');
    assert.ok(refund.id.indexOf('rfd_') === 0);

    var reversal = core.createRefundTransaction(original, {
        kind: 'reversal',
        amountMinor: 10000,
        date: '2026-12-13'
    });
    assert.equal(reversal.type, 'reversal');
    assert.ok(reversal.id.indexOf('rvl_') === 0);
});

test('expense-core refund: remaining amount ignores deleted and unfinished refunds', () => {
    var original = txn({ id: 'exp_refundable', amountMinor: 10000 });
    var partial = txn({
        id: 'r1', type: 'refund', originalTransactionId: 'exp_refundable',
        amountMinor: 2500, categoryId: 'food_dining'
    });
    var pending = txn({
        id: 'r2', type: 'refund', originalTransactionId: 'exp_refundable',
        amountMinor: 4000, status: 'pending', categoryId: 'food_dining'
    });
    var deleted = txn({
        id: 'r3', type: 'refund', originalTransactionId: 'exp_refundable',
        amountMinor: 3000, categoryId: 'food_dining',
        deletedAt: '2026-12-12T00:00:00.000Z'
    });
    var other = txn({
        id: 'r4', type: 'refund', originalTransactionId: 'exp_other',
        amountMinor: 5000, categoryId: 'food_dining'
    });
    var list = [original, partial, pending, deleted, other];

    assert.equal(core.refundedMinorFor('exp_refundable', list), 2500);
    assert.equal(core.refundRemainingMinor(original, list), 7500);
    assert.equal(core.refundStatusFor(original, list), 'partially_refunded');
    assert.equal(core.refundedMinorFor('exp_refundable', list, { excludeId: 'r1' }), 0);
    assert.equal(core.refundStatusFor(original, list, { excludeId: 'r1' }), 'completed');
});

test('expense-core refund: link validation covers type, status, limits and full refunds', () => {
    var original = txn({ id: 'exp_link', amountMinor: 10000 });
    var partial = txn({
        id: 'r_link', type: 'refund', originalTransactionId: 'exp_link',
        amountMinor: 4000, categoryId: 'food_dining'
    });
    var ok = core.validateRefundLink(original, 6000, [partial]);
    assert.equal(ok.ok, true);
    assert.equal(ok.remainingMinor, 6000);

    var tooLarge = core.validateRefundLink(original, 7000, [partial]);
    assert.equal(tooLarge.ok, false);
    assert.ok(tooLarge.errors.some(function (e) { return e.code === 'REFUND_TOO_LARGE'; }));

    var full = core.validateRefundLink(original, 100, [partial], { excludeId: 'r_link' });
    assert.equal(full.ok, true);

    var noOriginal = core.validateRefundLink(null, 100, []);
    assert.equal(noOriginal.ok, false);
    assert.ok(noOriginal.errors.some(function (e) { return e.code === 'REFUND_ORIGINAL_REQUIRED'; }));

    var income = txn({ id: 'inc_link', type: 'income', categoryId: 'salary', amountMinor: 10000 });
    var wrongType = core.validateRefundLink(income, 100, []);
    assert.equal(wrongType.ok, false);
    assert.ok(wrongType.errors.some(function (e) { return e.code === 'REFUND_ORIGINAL_TYPE'; }));

    var deleted = txn({ id: 'exp_deleted', deletedAt: '2026-12-12T00:00:00.000Z' });
    assert.ok(core.validateRefundLink(deleted, 100, []).errors
        .some(function (e) { return e.code === 'REFUND_ORIGINAL_DELETED'; }));

    var failed = txn({ id: 'exp_failed', status: 'failed' });
    assert.ok(core.validateRefundLink(failed, 100, []).errors
        .some(function (e) { return e.code === 'REFUND_ORIGINAL_STATUS'; }));

    var fullyRefunded = txn({
        id: 'r_full', type: 'refund', originalTransactionId: 'exp_link',
        amountMinor: 10000, categoryId: 'food_dining'
    });
    assert.ok(core.validateRefundLink(original, 100, [fullyRefunded]).errors
        .some(function (e) { return e.code === 'REFUND_ALREADY_FULL'; }));
});

test('expense-core refund: validation requires an original link and keeps the category', () => {
    var linked = txn({
        type: 'refund',
        originalTransactionId: 'exp_original'
    });
    assert.equal(core.validateTransaction(linked).ok, true);

    var missing = txn({ type: 'refund' });
    var codes = errorCodes(core.validateTransaction(missing));
    assert.ok(codes.indexOf('REFUND_ORIGINAL_REQUIRED') !== -1);

    var noCategory = txn({ type: 'reversal', originalTransactionId: 'exp_original', categoryId: null });
    assert.ok(errorCodes(core.validateTransaction(noCategory)).indexOf('CATEGORY_REQUIRED') !== -1);
});

test('expense-core refund: summary nets refunds without counting them as income', () => {
    var original = txn({ id: 'net_1', amountMinor: 10000, categoryId: 'food_dining', merchant: 'ABC' });
    var partial = txn({
        id: 'net_r1', type: 'refund', originalTransactionId: 'net_1',
        amountMinor: 2500, categoryId: 'food_dining', merchant: 'ABC',
        date: '2026-12-12'
    });
    var pendingRefund = txn({
        id: 'net_r2', type: 'refund', originalTransactionId: 'net_1',
        amountMinor: 1000, status: 'pending', categoryId: 'food_dining', merchant: 'ABC'
    });
    var summary = core.summarize([original, partial, pendingRefund]);
    assert.equal(summary.expenseCount, 1);
    assert.equal(summary.refundCount, 1);
    assert.equal(summary.grossSpentMinor, 10000);
    assert.equal(summary.refundedMinor, 2500);
    assert.equal(summary.spentMinor, 7500);
    assert.equal(summary.receivedMinor, 0);
    assert.equal(summary.netMinor, -7500);

    var fullRefund = txn({
        id: 'net_r3', type: 'refund', originalTransactionId: 'net_1',
        amountMinor: 10000, categoryId: 'food_dining', merchant: 'ABC'
    });
    var full = core.summarize([original, fullRefund]);
    assert.equal(full.spentMinor, 0);
    assert.equal(full.refundedMinor, 10000);
    assert.equal(full.netMinor, 0);
});

test('expense-core refund: category, day, budget and account reports subtract refunds', () => {
    var original = txn({
        id: 'report_1', amountMinor: 10000, categoryId: 'food_dining',
        date: '2026-12-01', merchant: 'ABC', paymentApp: 'phonepe',
        paymentMethod: 'upi', accountId: 'acc_cash'
    });
    var refund = txn({
        id: 'report_r1', type: 'refund', originalTransactionId: 'report_1',
        amountMinor: 4000, categoryId: 'food_dining', date: '2026-12-12',
        merchant: 'ABC', paymentApp: 'phonepe', paymentMethod: 'upi',
        accountId: 'acc_cash'
    });
    var list = [original, refund];

    var categories = core.categoryBreakdown(list, CATALOG.categories);
    assert.equal(categories.length, 1);
    assert.equal(categories[0].categoryId, 'food_dining');
    assert.equal(categories[0].amountMinor, 6000);
    assert.equal(categories[0].refundedMinor, 4000);
    assert.equal(categories[0].share, 1);

    var days = core.dailyTotals(list, '2026-12-01', '2026-12-12');
    assert.equal(days[0].spentMinor, 10000);
    assert.equal(days[11].spentMinor, 0);

    var budget = core.normalizeBudget({
        id: 'b_refund', name: 'Food', amountMinor: 5000,
        periodType: 'monthly', categoryId: 'food_dining'
    }, new Date(2026, 11, 15));
    var spent = core.budgetSpentMinor(
        list, budget, CATALOG.categories,
        { from: '2026-12-01', to: '2026-12-31' }
    );
    assert.equal(spent, 6000);

    var merchants = core.merchantBreakdown(list);
    assert.equal(merchants[0].amountMinor, 6000);
    assert.equal(merchants[0].refundedMinor, 4000);

    var apps = core.paymentAppBreakdown(list);
    assert.equal(apps[0].amountMinor, 6000);
    var methods = core.paymentMethodBreakdown(list);
    assert.equal(methods[0].amountMinor, 6000);

    var flows = core.accountFlows(list, CATALOG.accounts);
    var cash = flows.filter(function (flow) { return flow.accountId === 'acc_cash'; })[0];
    assert.equal(cash.inflowMinor, 4000);
    assert.equal(cash.outflowMinor, 10000);
    assert.equal(cash.netMinor, -6000);
});

test('expense-core refund: category entry disappears when fully refunded', () => {
    var original = txn({ id: 'full_1', amountMinor: 5000, categoryId: 'groceries' });
    var refund = txn({
        id: 'full_r1', type: 'refund', originalTransactionId: 'full_1',
        amountMinor: 5000, categoryId: 'groceries'
    });
    assert.deepEqual(core.categoryBreakdown([original, refund], CATALOG.categories), []);
    var days = core.dailyTotals([original, refund], '2026-12-10', '2026-12-10');
    assert.equal(days[0].spentMinor, 0);
    assert.equal(days[0].count, 1);
});

test('expense-core refund: original status patch moves between completed, partial and refunded', () => {
    var original = txn({ id: 'patch_1', amountMinor: 10000, revision: 1 });
    var partial = txn({
        id: 'patch_r1', type: 'refund', originalTransactionId: 'patch_1',
        amountMinor: 3000, categoryId: 'food_dining'
    });
    var now = new Date('2026-12-12T10:00:00.000Z');

    var patched = core.refundOriginalPatch(original, [partial], now);
    assert.equal(patched.status, 'partially_refunded');
    assert.equal(patched.revision, 2);

    var full = txn({
        id: 'patch_r2', type: 'refund', originalTransactionId: 'patch_1',
        amountMinor: 7000, categoryId: 'food_dining'
    });
    var done = core.refundOriginalPatch(original, [partial, full], now);
    assert.equal(done.status, 'refunded');

    var unchanged = core.refundOriginalPatch(original, [], now);
    assert.equal(unchanged, original);
    assert.equal(unchanged.status, 'completed');
});

test('expense-core analytics: daily totals keep partly and fully refunded expense days', () => {
    var list = [
        txn({
            id: 'daily_partial', amountMinor: 10000, date: '2026-12-05',
            status: 'partially_refunded', categoryId: 'food_dining'
        }),
        txn({
            id: 'daily_pr', type: 'refund', originalTransactionId: 'daily_partial',
            amountMinor: 4000, date: '2026-12-17', categoryId: 'food_dining'
        }),
        txn({
            id: 'daily_full', amountMinor: 3000, date: '2026-12-10',
            status: 'refunded', categoryId: 'food_dining'
        }),
        txn({
            id: 'daily_fr', type: 'refund', originalTransactionId: 'daily_full',
            amountMinor: 3000, date: '2026-12-11', categoryId: 'food_dining'
        }),
        txn({
            id: 'daily_transfer', type: 'transfer', transferDirection: 'out',
            amountMinor: 7000, date: '2026-12-05', status: 'completed'
        }),
        txn({
            id: 'daily_pending', amountMinor: 9000, date: '2026-12-05', status: 'pending'
        }),
        txn({
            id: 'daily_pending_refund', type: 'refund', originalTransactionId: 'daily_partial',
            amountMinor: 1000, date: '2026-12-05', status: 'pending'
        })
    ];
    var days = core.dailyTotals(list, '2026-12-05', '2026-12-17');
    var byDate = {};
    days.forEach(function (day) { byDate[day.date] = day; });
    assert.equal(byDate['2026-12-05'].spentMinor, 10000);
    assert.equal(byDate['2026-12-05'].count, 1);
    assert.equal(byDate['2026-12-10'].spentMinor, 3000);
    assert.equal(byDate['2026-12-11'].spentMinor, 0);
    assert.equal(byDate['2026-12-17'].spentMinor, 0);
    var highest = null;
    days.forEach(function (day) {
        if (day.spentMinor > (highest ? highest.spentMinor : 0)) highest = day;
    });
    assert.equal(highest.date, '2026-12-05');
});

test('expense-core analytics: monthly totals bucket completed spend/income and net refunds', () => {
    var list = [
        txn({ id: 'm_oct', amountMinor: 20000, date: '2026-10-04' }),
        txn({ id: 'm_nov_inc', type: 'income', categoryId: 'salary', amountMinor: 50000, date: '2026-11-01' }),
        txn({ id: 'm_dec_exp', amountMinor: 10000, date: '2026-12-05' }),
        txn({
            id: 'm_dec_ref', type: 'refund', originalTransactionId: 'm_dec_exp',
            amountMinor: 4000, date: '2026-12-12'
        }),
        txn({ id: 'm_dec_inc', type: 'income', categoryId: 'salary', amountMinor: 30000, date: '2026-12-06' }),
        txn({ id: 'm_dec_transfer', type: 'transfer', transferDirection: 'out', amountMinor: 5000, date: '2026-12-07' }),
        txn({ id: 'm_dec_pending', status: 'pending', amountMinor: 9000, date: '2026-12-08' }),
        txn({
            id: 'm_dec_deleted', amountMinor: 7000, date: '2026-12-09',
            deletedAt: '2026-12-10T00:00:00.000Z'
        })
    ];
    var out = core.monthlyTotals(list, ['2026-12', '2026-10', '2026-09', '2026-11', '2026-12', 'bad']);
    assert.deepEqual(out.map(function (entry) { return entry.month; }),
        ['2026-09', '2026-10', '2026-11', '2026-12']);

    assert.deepEqual(
        [out[0].spentMinor, out[0].receivedMinor, out[0].netMinor, out[0].expenseCount, out[0].incomeCount],
        [0, 0, 0, 0, 0]
    );
    assert.deepEqual(
        [out[1].spentMinor, out[1].receivedMinor, out[1].netMinor, out[1].expenseCount],
        [20000, 0, -20000, 1]
    );
    assert.deepEqual(
        [out[2].spentMinor, out[2].receivedMinor, out[2].netMinor, out[2].incomeCount],
        [0, 50000, 50000, 1]
    );
    assert.deepEqual(
        [out[3].grossSpentMinor, out[3].refundedMinor, out[3].spentMinor,
            out[3].receivedMinor, out[3].netMinor, out[3].refundCount],
        [10000, 4000, 6000, 30000, 24000, 1]
    );
    assert.equal(out[3].expenseCount, 1);
    assert.equal(out[3].incomeCount, 1);
});

test('expense-core analytics: month-over-month deltas and zero-base percentages', () => {
    var mom = core.monthOverMonth(
        { spentMinor: 15000, receivedMinor: 50000, netMinor: 35000 },
        { spentMinor: 12000, receivedMinor: 40000, netMinor: 28000 }
    );
    assert.equal(mom.spent.deltaMinor, 3000);
    assert.equal(mom.spent.percent, 25);
    assert.equal(mom.received.deltaMinor, 10000);
    assert.equal(mom.received.percent, 25);
    assert.equal(mom.net.deltaMinor, 7000);
    assert.equal(mom.net.percent, 25);

    var down = core.monthOverMonth(
        { spentMinor: 1000, receivedMinor: 0, netMinor: -1000 },
        { spentMinor: 3000, receivedMinor: 0, netMinor: -3000 }
    );
    assert.equal(down.spent.deltaMinor, -2000);
    assert.equal(down.spent.percent, -66.7);
    assert.equal(down.received.percent, null);
    assert.equal(down.net.deltaMinor, 2000);
    assert.equal(down.net.percent, null);

    var zero = core.monthOverMonth({}, {});
    assert.equal(zero.spent.currentMinor, 0);
    assert.equal(zero.spent.previousMinor, 0);
    assert.equal(zero.spent.deltaMinor, 0);
    assert.equal(zero.spent.percent, null);
    assert.deepEqual(core.monthlyTotals(null, ['2026-01']).length, 1);
});

test('expense-core report: Rs. formatter avoids the rupee glyph and groups Indian digits', () => {
    assert.equal(core.formatAmountRs(12500050), 'Rs. 1,25,000.50');
    assert.equal(core.formatAmountRs(0), 'Rs. 0.00');
    assert.equal(core.formatAmountRs(-58600), '-Rs. 586.00');
    assert.equal(core.formatAmountRs(1), 'Rs. 0.01');
    assert.equal(core.formatAmountRs(12500050, { plain: true }), '1,25,000.50');
    assert.equal(core.formatAmountRs(12500050).indexOf('\u20B9'), -1);
    assert.equal(core.formatAmountRs(12500050).indexOf('Rs. '), 0);
    assert.equal(core.formatAmountRs(null), 'Rs. 0.00');
});

test('expense-core report: person breakdown resolves directory, nets refunds and shares', () => {
    var people = [
        { id: 'p1', displayName: 'Rahul' },
        { id: 'p2', displayName: 'Priya' }
    ];
    var list = [
        txn({ id: 'pb_1', amountMinor: 10000, personId: 'p1', personName: 'Rahul', date: '2026-12-01' }),
        txn({ id: 'pb_2', amountMinor: 5000, personId: 'p2', personName: 'Priya', date: '2026-12-02' }),
        txn({ id: 'pb_3', amountMinor: 3000, personId: 'p2', status: 'pending', date: '2026-12-03' }),
        txn({ id: 'pb_4', amountMinor: 4000, personName: 'Amit', date: '2026-12-04' }),
        txn({ id: 'pb_5', amountMinor: 2000, personId: 'p1', date: '2026-12-01', deletedAt: '2026-12-05T00:00:00.000Z' }),
        txn({ id: 'pb_6', type: 'income', categoryId: 'salary', amountMinor: 50000, personId: 'p1', date: '2026-12-05' }),
        txn({ id: 'pb_7', type: 'transfer', transferDirection: 'out', amountMinor: 7000, personId: 'p1', date: '2026-12-06' }),
        txn({
            id: 'pb_8', type: 'refund', originalTransactionId: 'pb_1', amountMinor: 4000,
            personId: 'p1', personName: 'Rahul', date: '2026-12-10'
        }),
        txn({ id: 'pb_9', amountMinor: 1000, date: '2026-12-07' }),
        txn({ id: 'pb_10', amountMinor: 1000, personId: 'p3', personName: 'Ghost', date: '2026-12-08' }),
        txn({
            id: 'pb_11', type: 'refund', status: 'pending', originalTransactionId: 'pb_1',
            amountMinor: 1000, personId: 'p1', date: '2026-12-11'
        })
    ];
    var rows = core.personBreakdown(list, people);
    assert.deepEqual(rows.map(function (r) { return r.name; }), ['Rahul', 'Priya', 'Amit', 'Ghost']);
    assert.deepEqual(rows.map(function (r) { return r.amountMinor; }), [6000, 5000, 4000, 1000]);
    assert.deepEqual(rows.map(function (r) { return r.count; }), [1, 1, 1, 1]);
    assert.deepEqual(rows.map(function (r) { return r.refundedMinor; }), [4000, 0, 0, 0]);
    assert.equal(rows[0].personId, 'p1');
    assert.equal(rows[1].personId, 'p2');
    assert.equal(rows[2].personId, '');
    assert.equal(rows[3].personId, 'p3');
    assert.equal(rows[0].share, 0.375);
    assert.equal(rows[1].share, 0.3125);
    assert.equal(rows[2].share, 0.25);
    assert.equal(rows[3].share, 0.0625);
    assert.deepEqual(core.personBreakdown(null, people), []);
    assert.deepEqual(core.personBreakdown([txn({ personName: '' })], people), []);
});

test('expense-core report: person refunds inherit original tag; splits are not person tags', () => {
    var people = [{ id: 'p1', displayName: 'Rahul' }];
    var split = core.normalizeSplit({
        mode: 'equal',
        participants: [{ name: 'Rahul' }, { name: 'Neha' }]
    }, 10000, 'expense');
    var list = [
        txn({ id: 'pi_1', amountMinor: 10000, personId: 'p1', split: split }),
        txn({ id: 'pi_r1', type: 'refund', originalTransactionId: 'pi_1', amountMinor: 10000 }),
        txn({ id: 'pi_2', amountMinor: 8000, split: split }),
        txn({
            id: 'pi_3', type: 'refund', originalTransactionId: 'pi_missing',
            amountMinor: 2000, personName: 'Rahul'
        })
    ];
    assert.deepEqual(core.personBreakdown(list, people), []);

    var partial = [
        txn({ id: 'pi_4', amountMinor: 10000, personId: 'p1' }),
        txn({ id: 'pi_r2', type: 'refund', originalTransactionId: 'pi_4', amountMinor: 2500 })
    ];
    var rows = core.personBreakdown(partial, people);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'Rahul');
    assert.equal(rows[0].amountMinor, 7500);
    assert.equal(rows[0].refundedMinor, 2500);
    assert.equal(rows[0].share, 1);

    var nameRows = core.personBreakdown([
        txn({ id: 'pn_1', amountMinor: 2000, personName: 'Amit' }),
        txn({ id: 'pn_2', amountMinor: 3000, personName: 'amit' }),
        txn({ id: 'pn_3', amountMinor: 1000, personName: 'Amit' })
    ], []);
    assert.equal(nameRows.length, 1);
    assert.equal(nameRows[0].name, 'Amit');
    assert.equal(nameRows[0].amountMinor, 6000);
    assert.equal(nameRows[0].count, 3);
});

test('expense-core report: person breakdown prioritises directory name and clamps excess refunds', () => {
    var people = [{ id: 'p1', displayName: 'Rahul Sharma' }];
    var list = [
        txn({ id: 'pc_1', amountMinor: 5000, personId: 'p1', personName: 'Old Tag', date: '2026-12-01' }),
        txn({ id: 'pc_2', amountMinor: 3000, status: 'failed', personId: 'p1', date: '2026-12-02' }),
        txn({ id: 'pc_3', amountMinor: 2000, personId: 'p9', personName: 'Neha', date: '2026-12-03' }),
        txn({ id: 'pc_4', amountMinor: 1000, personId: 'p7', date: '2026-12-04' }),
        txn({
            id: 'pc_5', type: 'refund', originalTransactionId: 'pc_1', amountMinor: 8000,
            personId: 'p1', date: '2026-12-05'
        }),
        txn({
            id: 'pc_6', type: 'refund', status: 'failed', originalTransactionId: 'pc_3',
            amountMinor: 500, personId: 'p9', date: '2026-12-06'
        })
    ];
    var rows = core.personBreakdown(list, people);
    assert.deepEqual(rows.map(function (r) { return r.name; }), ['Neha', 'p7']);
    assert.deepEqual(rows.map(function (r) { return r.amountMinor; }), [2000, 1000]);
    assert.equal(rows[0].personId, 'p9');
    assert.equal(rows[1].personId, 'p7');
    assert.equal(Math.round(rows[0].share * 1000) / 1000, 0.667);
    assert.equal(Math.round(rows[1].share * 1000) / 1000, 0.333);

    var directory = core.personBreakdown([
        txn({ id: 'pc_7', amountMinor: 5000, personId: 'p1', personName: 'Old Tag' })
    ], people);
    assert.equal(directory.length, 1);
    assert.equal(directory[0].name, 'Rahul Sharma');
    assert.equal(directory[0].share, 1);
});

test('expense-core report: shared tables net refunds consistently', () => {
    var people = [{ id: 'p1', displayName: 'Rahul' }];
    var list = [
        txn({
            id: 'rp_1', amountMinor: 10000, categoryId: 'food_dining', merchant: 'Cafe',
            paymentApp: 'phonepe', paymentMethod: 'upi', accountId: 'acc_cash',
            personId: 'p1', date: '2026-12-02'
        }),
        txn({
            id: 'rp_2', type: 'income', categoryId: 'salary', merchant: 'Employer',
            accountId: 'acc_bank', amountMinor: 40000, date: '2026-12-03'
        }),
        txn({
            id: 'rp_3', type: 'refund', originalTransactionId: 'rp_1', amountMinor: 2500,
            categoryId: 'food_dining', merchant: 'Cafe', paymentApp: 'phonepe',
            paymentMethod: 'upi', accountId: 'acc_cash', personId: 'p1', date: '2026-12-08'
        }),
        txn({
            id: 'rp_4', type: 'transfer', transferDirection: 'out', accountId: 'acc_bank',
            transferAccountId: 'acc_cash', amountMinor: 5000, date: '2026-12-09'
        }),
        txn({
            id: 'rp_5', status: 'failed', amountMinor: 9000, categoryId: 'shopping',
            personId: 'p1', date: '2026-12-04'
        })
    ];
    var summary = core.summarize(list);
    assert.equal(summary.spentMinor, 7500);
    assert.equal(summary.grossSpentMinor, 10000);
    assert.equal(summary.refundedMinor, 2500);
    assert.equal(summary.receivedMinor, 40000);
    assert.equal(summary.netMinor, 32500);

    var categories = core.categoryBreakdown(list, CATALOG.categories);
    assert.equal(categories.length, 1);
    assert.equal(categories[0].amountMinor, 7500);
    var persons = core.personBreakdown(list, people);
    assert.equal(persons.length, 1);
    assert.equal(persons[0].amountMinor, 7500);
    assert.equal(persons[0].share, 1);
    assert.equal(core.merchantBreakdown(list)[0].amountMinor, 7500);
    assert.equal(core.paymentAppBreakdown(list)[0].amountMinor, 7500);
    assert.equal(core.paymentMethodBreakdown(list)[0].amountMinor, 7500);

    var flows = core.accountFlows(list, CATALOG.accounts);
    var cash = flows.filter(function (f) { return f.accountId === 'acc_cash'; })[0];
    var bank = flows.filter(function (f) { return f.accountId === 'acc_bank'; })[0];
    assert.equal(cash.inflowMinor, 7500);
    assert.equal(cash.outflowMinor, 10000);
    assert.equal(cash.netMinor, -2500);
    assert.equal(bank.inflowMinor, 40000);
    assert.equal(bank.outflowMinor, 5000);
    assert.equal(bank.netMinor, 35000);
    assert.equal(core.formatAmountRs(summary.netMinor), 'Rs. 325.00');
    assert.equal(core.formatAmountRs(summary.netMinor).indexOf('\u20B9'), -1);
});

test('expense-core refund: backup validation keeps linked refunds and split data', () => {
    var backup = {
        schemaVersion: 1,
        months: {
            '2026-12': [
                {
                    id: 'bk_1', type: 'expense', status: 'completed',
                    amountMinor: 10000, date: '2026-12-01',
                    categoryId: 'food_dining', accountId: 'acc_cash',
                    split: {
                        mode: 'equal',
                        participants: [{ name: 'A' }, { name: 'B' }]
                    }
                },
                {
                    id: 'bk_r1', type: 'refund', status: 'completed',
                    amountMinor: 4000, date: '2026-12-12',
                    categoryId: 'food_dining', accountId: 'acc_cash',
                    originalTransactionId: 'bk_1'
                }
            ]
        }
    };
    var result = core.validateExpenseBackup(backup);
    assert.equal(result.ok, true);
    var ids = result.months['2026-12'].map(function (r) { return r.id; });
    assert.deepEqual(ids, ['bk_1', 'bk_r1']);
    assert.equal(result.months['2026-12'][1].originalTransactionId, 'bk_1');
    assert.equal(result.months['2026-12'][0].split.participants.length, 2);
});

test('expense-core refund: backup drops refunds without an original link', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-12': [{
                id: 'orphan_refund', type: 'refund', status: 'completed',
                amountMinor: 4000, date: '2026-12-12',
                categoryId: 'food_dining', accountId: 'acc_cash'
            }]
        }
    });
    assert.equal(result.ok, true);
    assert.equal(result.skipped, 1);
    assert.equal((result.months['2026-12'] || []).length, 0);
    assert.ok(warningCodes(result).indexOf('SKIPPED_REFUND') !== -1);
});

test('expense-core refund: backup validates cumulative amounts without dropping valid refunds', () => {
    var result = core.validateExpenseBackup({
        schemaVersion: 1,
        months: {
            '2026-12': [
                backupRecord({ id: 'refund_original', amountMinor: 1000 }),
                backupRecord({
                    id: 'refund_early', type: 'refund', amountMinor: 600,
                    originalTransactionId: 'refund_original', date: '2026-12-11'
                }),
                backupRecord({
                    id: 'refund_later', type: 'refund', amountMinor: 400,
                    originalTransactionId: 'refund_original', date: '2026-12-12'
                }),
                backupRecord({
                    id: 'refund_over', type: 'refund', amountMinor: 1,
                    originalTransactionId: 'refund_original', date: '2026-12-13'
                })
            ]
        }
    });
    var ids = result.months['2026-12'].map(function (record) { return record.id; });
    assert.deepEqual(ids, ['refund_original', 'refund_early', 'refund_later']);
    assert.equal(result.skipped, 1);
    assert.ok(warningCodes(result).indexOf('SKIPPED_REFUND') !== -1);
});

test('expense-core refund: creation honours status and report overrides', () => {
    var original = txn({
        id: 'exp_override', amountMinor: 10000, merchant: 'Store',
        paymentApp: 'phonepe', paymentMethod: 'upi'
    });
    var refund = core.createRefundTransaction(original, {
        amountMinor: 2500,
        status: 'pending',
        date: '2026-12-14',
        time: '09:15',
        accountId: 'acc_bank',
        notes: 'Waiting for credit'
    });
    assert.equal(refund.status, 'pending');
    assert.equal(refund.time, '09:15');
    assert.equal(refund.accountId, 'acc_bank');
    assert.equal(refund.paymentApp, 'phonepe');
    assert.equal(refund.paymentMethod, 'upi');
    assert.equal(refund.categoryId, 'food_dining');
    assert.equal(refund.isVerified, false);

    var income = txn({ id: 'inc_reverse', type: 'income', categoryId: 'salary' });
    var check = core.validateRefundLink(income, 100, []);
    assert.equal(check.ok, false);
    assert.ok(check.errors.some(function (e) { return e.code === 'REFUND_ORIGINAL_TYPE'; }));
});

test('expense-core refund: partially refunded originals still count as spend', () => {
    var original = txn({ id: 'partial_keep', amountMinor: 10000, status: 'partially_refunded' });
    var refund = txn({
        id: 'partial_refund', type: 'refund', originalTransactionId: 'partial_keep',
        amountMinor: 3000, categoryId: 'food_dining', status: 'completed'
    });
    var summary = core.summarize([original, refund]);
    assert.equal(summary.expenseCount, 1);
    assert.equal(summary.grossSpentMinor, 10000);
    assert.equal(summary.spentMinor, 7000);
    var categories = core.categoryBreakdown([original, refund], CATALOG.categories);
    assert.equal(categories[0].amountMinor, 7000);
});
