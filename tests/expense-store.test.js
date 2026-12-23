const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../web/static/js/expense-core.js');
const storeFactory = require('../web/static/js/expense-store.js');

// ---------------------------------------------------------------------------
// Minimal in-memory IndexedDB driver
// ---------------------------------------------------------------------------

function clone(value) {
    if (value == null) return value;
    return JSON.parse(JSON.stringify(value));
}

class FakeObjectStore {
    constructor(name, options) {
        this.name = name;
        this.keyPath = options && options.keyPath;
        this.data = new Map();
        this.indexes = new Map();
        this.indexNames = {
            contains: (indexName) => this.indexes.has(indexName)
        };
    }

    createIndex(name, keyPath) {
        this.indexes.set(name, keyPath);
        return { name: name, keyPath: keyPath };
    }

    _put(value, db) {
        if (db.failNextPut && db.failNextPut(this.name, value)) {
            db.failNextPut = null;
            throw new Error('injected put failure');
        }
        const key = value[this.keyPath];
        this.data.set(key, clone(value));
        return key;
    }

    _get(key) {
        return clone(this.data.get(key));
    }

    _getAll() {
        const out = [];
        this.data.forEach((value) => out.push(clone(value)));
        return out;
    }

    _delete(key) {
        this.data.delete(key);
    }

    _clear() {
        this.data.clear();
    }

    _count() {
        return this.data.size;
    }

    _indexCount(indexName, key) {
        const keyPath = this.indexes.get(indexName);
        if (!keyPath) throw new Error('missing index ' + indexName);
        let count = 0;
        this.data.forEach((value) => {
            if (value[keyPath] === key) count += 1;
        });
        return count;
    }

    _index(indexName, tx) {
        this.indexes.get(indexName);
        const base = this;
        return {
            count: (key) => tx._request(() => base._indexCount(indexName, key)),
            getAll: () => tx._request(() => {
                const keyPath = base.indexes.get(indexName);
                const out = [];
                base.data.forEach((value) => {
                    if (value[keyPath] !== undefined) out.push(clone(value));
                });
                return out;
            })
        };
    }
}

class FakeTransaction {
    constructor(db, names, mode, ready, release) {
        this.db = db;
        this.mode = mode;
        this.ready = ready || Promise.resolve();
        this.release = release || function () {};
        this.released = false;
        this.pending = 0;
        this.done = false;
        this.error = null;
        this.oncomplete = null;
        this.onerror = null;
        this.onabort = null;
        this._wrappers = Object.create(null);
    }

    objectStore(name) {
        if (this._wrappers[name]) return this._wrappers[name];
        const base = this.db.store(name);
        const tx = this;
        const wrapper = {
            get: (key) => tx._request(() => base._get(key)),
            put: (value) => tx._request(() => base._put(value, tx.db)),
            delete: (key) => tx._request(() => base._delete(key)),
            clear: () => tx._request(() => base._clear()),
            count: () => tx._request(() => base._count()),
            openCursor: () => tx._openCursor(base),
            index: (indexName) => base._index(indexName, tx)
        };
        if (!this.db.withoutGetAll) {
            wrapper.getAll = () => tx._request(() => base._getAll());
        }
        this._wrappers[name] = wrapper;
        return wrapper;
    }

    _openCursor(base) {
        this.pending += 1;
        const request = {
            result: null,
            error: null,
            onsuccess: null,
            onerror: null
        };
        const entries = Array.from(base.data.entries());
        let index = 0;
        const schedule = () => {
            setTimeout(() => {
                this.ready.then(() => {
                    if (this.done) return;
                    if (index >= entries.length) {
                        request.result = null;
                        this.pending -= 1;
                    } else {
                        const [key, value] = entries[index];
                        request.result = {
                            value: clone(value),
                            delete: () => base._delete(key),
                            continue: () => {
                                index += 1;
                                schedule();
                            }
                        };
                    }
                    if (request.onsuccess) {
                        try { request.onsuccess({ target: request }); } catch (ignored) {}
                    }
                    if (this.pending === 0) setTimeout(() => this._complete(), 0);
                });
            }, 0);
        };
        schedule();
        return request;
    }

    _request(operation) {
        this.pending += 1;
        const request = {
            result: undefined,
            error: null,
            onsuccess: null,
            onerror: null
        };
        setTimeout(() => {
            this.ready.then(() => {
                if (this.done) return;
                let result;
                try {
                    result = operation();
                } catch (error) {
                    request.error = error;
                    this.error = error;
                    this._abort();
                    if (request.onerror) {
                        try { request.onerror({ target: request }); } catch (ignored) {}
                    }
                    return;
                }
                request.result = result;
                this.pending -= 1;
                if (request.onsuccess) {
                    try { request.onsuccess({ target: request }); } catch (ignored) {}
                }
                if (this.pending === 0) setTimeout(() => this._complete(), 0);
            });
        }, 0);
        return request;
    }

    _release() {
        if (this.released) return;
        this.released = true;
        this.release();
    }

    _abort() {
        if (this.done) return;
        this.done = true;
        this._release();
        if (this.onabort) {
            try { this.onabort({ target: this }); } catch (ignored) {}
        }
        if (this.onerror) {
            try { this.onerror({ target: this }); } catch (ignored) {}
        }
    }

    _complete() {
        if (this.done) return;
        this.done = true;
        this._release();
        if (this.oncomplete) {
            try { this.oncomplete({ target: this }); } catch (ignored) {}
        }
    }
}

class FakeDatabase {
    constructor(name, version) {
        this.name = name;
        this.version = version;
        this.stores = new Map();
        this.readwriteTails = new Map();
        this.withoutGetAll = false;
        this.failNextPut = null;
        this.objectStoreNames = {
            contains: (storeName) => this.stores.has(storeName)
        };
    }

    createObjectStore(name, options) {
        const store = new FakeObjectStore(name, options || {});
        this.stores.set(name, store);
        return store;
    }

    store(name) {
        const store = this.stores.get(name);
        if (!store) throw new Error('missing object store ' + name);
        return store;
    }

    transaction(names, mode) {
        const list = Array.isArray(names) ? names : [names];
        list.forEach((name) => this.store(name));
        const transactionMode = mode || 'readonly';
        if (transactionMode !== 'readwrite') {
            return new FakeTransaction(this, list, transactionMode);
        }

        const uniqueNames = Array.from(new Set(list));
        const predecessors = uniqueNames.map((name) =>
            this.readwriteTails.get(name) || Promise.resolve()
        );
        let finish;
        const completed = new Promise((resolve) => { finish = resolve; });
        const ready = Promise.all(predecessors);
        const tail = ready.then(() => completed);
        uniqueNames.forEach((name) => this.readwriteTails.set(name, tail));
        return new FakeTransaction(this, list, transactionMode, ready, finish);
    }

    close() {}
}

class FakeIndexedDB {
    constructor() {
        this.databases = new Map();
    }

    open(name, version) {
        const request = {
            result: null,
            error: null,
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null,
            onblocked: null,
            transaction: null
        };
        setTimeout(() => {
            let db = this.databases.get(name);
            let isNew = false;
            if (!db) {
                db = new FakeDatabase(name, version || 1);
                this.databases.set(name, db);
                isNew = true;
            }
            request.result = db;
            if (isNew) {
                request.transaction = {
                    objectStore: (storeName) => db.store(storeName)
                };
                if (request.onupgradeneeded) {
                    request.onupgradeneeded({
                        target: request,
                        oldVersion: 0,
                        newVersion: db.version
                    });
                }
            }
            if (request.onsuccess) request.onsuccess({ target: request });
        }, 0);
        return request;
    }

    deleteDatabase(name) {
        const request = {
            result: null,
            error: null,
            onsuccess: null,
            onerror: null,
            onblocked: null
        };
        setTimeout(() => {
            this.databases.delete(name);
            if (request.onsuccess) request.onsuccess({ target: request });
        }, 0);
        return request;
    }

    database(name) {
        return this.databases.get(name);
    }
}

class FakeLockManager {
    constructor() {
        this.queues = new Map();
    }

    request(name, options, callback) {
        const previous = this.queues.get(name) || Promise.resolve();
        const next = previous.then(() => callback({ name: name, mode: options.mode }));
        this.queues.set(name, next.then(() => null, () => null));
        return next;
    }
}

let storeCounter = 0;

function makeStore(onChange, overrides) {
    const idb = new FakeIndexedDB();
    const dbName = 'test_expenses_' + (++storeCounter);
    const locks = overrides && Object.prototype.hasOwnProperty.call(overrides, 'locks')
        ? overrides.locks
        : new FakeLockManager();
    const options = Object.assign({
        idb: idb,
        dbName: dbName,
        locks: locks,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => {
            if (typeof raw !== 'string' || raw.indexOf('enc:') !== 0) {
                throw new Error('not encrypted by the test driver');
            }
            return raw.slice(4);
        },
        onChange: onChange,
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    }, overrides || {});
    const store = storeFactory.create(options);
    return { idb: idb, dbName: dbName, locks: locks, store: store };
}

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
        notes: 'Dinner',
        tags: ['dinner'],
        createdAt: '2026-12-10T15:15:00.000Z',
        updatedAt: '2026-12-10T15:15:00.000Z'
    }, overrides || {}));
}

function monthBlob(month, records) {
    return {
        m: month,
        v: 1,
        enc: 'enc:' + JSON.stringify({
            schemaVersion: 1,
            month: month,
            records: records
        }),
        updatedAt: Date.parse('2026-12-12T10:00:00.000Z'),
        count: records.length
    };
}

function seedMonths(fakeStore, months) {
    const db = fakeStore.idb.database(fakeStore.dbName);
    const store = db.store('months');
    Object.keys(months).forEach((month) => {
        const blob = monthBlob(month, months[month]);
        store.data.set(month, blob);
    });
}

test('expense-store reports committed data changes but excludes OCR draft writes', async () => {
    const changes = [];
    const repo = makeStore((storeName) => changes.push(storeName));
    await repo.store.init();
    changes.length = 0;

    await repo.store.putTransaction(txn());
    await repo.store.saveSettings({ hideAmounts: true });
    await repo.store.putDraft({
        id: 'draft_1',
        status: 'review',
        createdAt: Date.parse('2026-12-12T10:00:00.000Z'),
        updatedAt: Date.parse('2026-12-12T10:00:00.000Z')
    });

    assert.ok(changes.includes('months'));
    assert.ok(changes.includes('meta'));
    assert.equal(changes.includes('drafts'), false);
});

test('expense-store rejects missing-original and cumulatively oversized refunds', async () => {
    const repo = makeStore();
    await repo.store.init();
    await repo.store.putTransaction(txn({ id: 'refund_store_original', amountMinor: 1000 }));

    await assert.rejects(
        repo.store.putTransaction(txn({
            id: 'refund_missing_original',
            type: 'refund',
            amountMinor: 100,
            originalTransactionId: 'not_present'
        })),
        (error) => error && error.code === 'INVALID_INPUT'
    );

    await repo.store.putTransaction(txn({
        id: 'refund_store_first',
        type: 'refund',
        amountMinor: 600,
        originalTransactionId: 'refund_store_original'
    }));
    await assert.rejects(
        repo.store.putTransaction(txn({
            id: 'refund_store_over',
            type: 'refund',
            amountMinor: 401,
            originalTransactionId: 'refund_store_original'
        })),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    assert.equal(await repo.store.getTransaction('refund_store_over'), null);
});

test('expense-store blocks original edits and deletes that invalidate live refunds', async () => {
    const repo = makeStore();
    await repo.store.init();
    await repo.store.putTransaction(txn({ id: 'linked_original', amountMinor: 1000 }));
    await repo.store.putTransaction(txn({
        id: 'linked_refund',
        type: 'refund',
        amountMinor: 600,
        originalTransactionId: 'linked_original'
    }));

    const original = await repo.store.getTransaction('linked_original');
    await assert.rejects(
        repo.store.putTransaction(Object.assign({}, original, {
            amountMinor: 500,
            revision: original.revision + 1
        })),
        (error) => error && error.code === 'REFUND_ORIGINAL_PROTECTED' &&
            error.details && error.details.refundId === 'linked_refund'
    );
    assert.equal((await repo.store.getTransaction('linked_original')).amountMinor, 1000);

    await assert.rejects(
        repo.store.putTransaction(Object.assign({}, original, {
            type: 'income',
            revision: original.revision + 1
        })),
        (error) => error && error.code === 'REFUND_ORIGINAL_PROTECTED'
    );
    assert.equal((await repo.store.getTransaction('linked_original')).type, 'expense');

    await assert.rejects(
        repo.store.deleteTransaction('linked_original', '2026-12'),
        (error) => error && error.code === 'REFUND_ORIGINAL_PROTECTED'
    );
    await assert.rejects(
        repo.store.deleteTransaction('linked_original', '2026-12', true),
        (error) => error && error.code === 'REFUND_ORIGINAL_PROTECTED'
    );
    assert.ok(await repo.store.getTransaction('linked_original'));

    const linkedRefund = await repo.store.getTransaction('linked_refund');
    await assert.rejects(
        repo.store.putTransaction(Object.assign({}, linkedRefund, {
            amountMinor: 1200,
            revision: linkedRefund.revision + 1
        })),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    assert.equal((await repo.store.getTransaction('linked_refund')).amountMinor, 600);

    await repo.store.deleteTransaction('linked_refund', '2026-12');
    await repo.store.deleteTransaction('linked_original', '2026-12', true);
    assert.equal(await repo.store.getTransaction('linked_original'), null);
});

test('expense-store purge keeps deleted originals with active refunds', async () => {
    const repo = makeStore();
    await repo.store.init();
    seedMonths(repo, {
        '2026-12': [
            txn({
                id: 'purge_linked_original',
                deletedAt: '2026-12-01T10:00:00.000Z',
                updatedAt: '2026-12-01T10:00:00.000Z'
            }),
            txn({
                id: 'purge_linked_refund',
                type: 'refund',
                amountMinor: 100,
                originalTransactionId: 'purge_linked_original'
            })
        ]
    });

    const result = await repo.store.purgeDeleted(0, Date.parse('2026-12-12T10:00:00.000Z'));
    assert.equal(result.removed, 0);
    assert.ok(await repo.store.getTransaction('purge_linked_original'));
});

test('expense-store rolls back destination when a cross-month source write fails', async () => {
    const repo = makeStore();
    await repo.store.init();
    await repo.store.putTransaction(txn({ id: 'moving_record' }));
    await repo.store.putTransaction(txn({ id: 'staying_record' }));

    const moving = await repo.store.getTransaction('moving_record');
    const db = repo.idb.database(repo.dbName);
    db.failNextPut = (storeName, value) =>
        storeName === 'months' && value.m === '2026-12';

    await assert.rejects(
        repo.store.putTransaction(Object.assign({}, moving, {
            date: '2027-01-02',
            updatedAt: '2027-01-02T10:00:00.000Z',
            revision: moving.revision + 1
        })),
        (error) => error && error.code === 'DB_WRITE_FAILED'
    );

    assert.equal((await repo.store.getTransaction('moving_record')).date, '2026-12-10');
    assert.equal((await repo.store.getTransaction('staying_record')).date, '2026-12-10');
    assert.deepEqual(await repo.store.listRange('2027-01', '2027-01'), []);
});

test('expense-store cross-month moves are atomic after fallback lease takeover', async () => {
    let releaseEncoding;
    let encodingStarted;
    const started = new Promise((resolve) => { encodingStarted = resolve; });
    const gate = new Promise((resolve) => { releaseEncoding = resolve; });
    let pauseMove = false;
    const target = makeStore(null, {
        locks: null,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseMove && parsed.records &&
                parsed.records.some((record) => record.id === 'atomic_move')) {
                pauseMove = false;
                encodingStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => raw.slice(4),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });
    const original = txn({
        id: 'atomic_move',
        date: '2026-11-12',
        updatedAt: '2026-11-12T10:00:00.000Z'
    });

    await target.store.init();
    await peer.init();
    await target.store.putTransaction(original);
    pauseMove = true;
    const moving = target.store.putTransaction(
        Object.assign({}, original, { date: '2026-12-12' }),
        { previousMonth: '2026-11' }
    );
    await started;

    const database = target.idb.database(target.dbName);
    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'move-takeover',
        expiresAt: Date.now() + 60000
    }, database);
    releaseEncoding();
    await assert.rejects(moving, (error) => error && error.code === 'DB_LOCK_LOST');

    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'move-takeover',
        expiresAt: Date.now() - 1
    }, database);
    const records = await peer.allTransactions();
    assert.equal(records.length, 1);
    assert.equal(records[0].id, 'atomic_move');
    assert.equal(records[0].date, '2026-11-12');
});

// ---------------------------------------------------------------------------
// Backup round-trip
// ---------------------------------------------------------------------------

test('expense-store backup: export/import round-trip keeps months and settings', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.putTransaction(txn({
        attachmentId: 'att_1',
        hasReceipt: true,
        evidence: { text: 'raw ocr text' },
        confidence: 0.91
    }));
    const settings = await first.store.getSettings();
    settings.hideAmounts = true;
    await first.store.saveSettings(settings);

    const backup = await first.store.exportBackup();
    assert.equal(backup.schemaVersion, 1);
    assert.equal(backup.months['2026-12'].length, 1);
    assert.equal(backup.months['2026-12'][0].attachmentId, null);
    assert.ok(!backup.months['2026-12'][0].hasReceipt);
    assert.equal(backup.months['2026-12'][0].evidence, null);
    assert.equal(backup.months['2026-12'][0].confidence, null);
    assert.equal(backup.settings.hideAmounts, true);

    const withAttachments = await first.store.exportBackup({ includeAttachments: true });
    assert.equal(withAttachments.months['2026-12'][0].attachmentId, 'att_1');

    const attachmentRestore = makeStore();
    await attachmentRestore.store.init();
    await attachmentRestore.store.replaceAll(withAttachments, { preserveAttachments: true });
    const restoredAttachments = await attachmentRestore.store.exportBackup({ includeAttachments: true });
    assert.equal(restoredAttachments.months['2026-12'][0].attachmentId, 'att_1');

    const second = makeStore();
    await second.store.init();
    await second.store.replaceAll(backup);
    const copy = await second.store.exportBackup();
    assert.deepEqual(copy.months, backup.months);
    assert.deepEqual(
        copy.catalog.categories.map((item) => item.id).sort(),
        backup.catalog.categories.map((item) => item.id).sort()
    );
    assert.equal(copy.settings.hideAmounts, true);
});

test('expense-store backup: drafts are excluded and replace purges them', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.putTransaction(txn());
    await first.store.putDraft({ id: 'draft_1', status: 'review', merchant: 'Scan me' });

    const backup = await first.store.exportBackup();
    assert.equal(backup.drafts, undefined);

    const second = makeStore();
    await second.store.init();
    await second.store.putDraft({ id: 'draft_2', status: 'review', merchant: 'Old draft' });
    assert.equal(await second.store.countDrafts(), 1);
    await second.store.replaceAll(backup);
    assert.equal(await second.store.countDrafts(), 0);
    assert.equal((await second.store.exportBackup()).months['2026-12'].length, 1);
});

// ---------------------------------------------------------------------------
// Scan drafts (Phase 1B)
// ---------------------------------------------------------------------------

function scanDraft(id, overrides) {
    return Object.assign({
        id: id,
        status: 'review',
        imageToken: 'img_' + id + '.jpg',
        imageSha256: 'a'.repeat(64),
        fields: {
            type: 'expense',
            amountMinor: 4500,
            date: '2026-12-12',
            status: 'completed'
        }
    }, overrides || {});
}

test('expense-store drafts: round-trip, list, count and delete', async () => {
    const first = makeStore();
    await first.store.init();

    const saved = await first.store.putDraft(scanDraft('round'));
    assert.equal(saved.id, 'round');
    assert.equal(saved.schemaVersion, 1);
    assert.equal(saved.fields.amountMinor, 4500);
    assert.equal(saved.createdAt, '2026-12-12T10:00:00.000Z');

    const got = await first.store.getDraft('round');
    assert.equal(got.imageToken, 'img_round.jpg');
    assert.equal(got.status, 'review');

    const list = await first.store.listDrafts();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'round');
    assert.equal(await first.store.countDrafts(), 1);
    assert.equal(await first.store.countDrafts('review'), 1);
    assert.equal(await first.store.countDrafts('discarded'), 0);

    // The raw row must not expose the draft payload in clear text.
    const raw = first.idb.database(first.dbName).store('drafts').data.get('round');
    assert.equal(typeof raw.enc, 'string');
    assert.ok(raw.enc.indexOf('enc:') === 0);
    assert.ok(raw.enc.indexOf('img_round.jpg') !== -1);

    assert.equal(await first.store.deleteDraft('round'), true);
    assert.equal(await first.store.deleteDraft('round'), false);
    assert.equal(await first.store.getDraft('round'), null);
    assert.equal(await first.store.countDrafts(), 0);
});

test('expense-store drafts: input validation and status normalisation', async () => {
    const first = makeStore();
    await first.store.init();

    await assert.rejects(
        first.store.putDraft(null),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await assert.rejects(
        first.store.getDraft(''),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await assert.rejects(
        first.store.deleteDraft(''),
        (error) => error && error.code === 'INVALID_INPUT'
    );

    const saved = await first.store.putDraft(scanDraft('status', {
        status: 'not-a-status'
    }));
    assert.equal(saved.status, 'review');
});

test('expense-store drafts: purge removes entries older than seven days', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.putDraft(scanDraft('old'));
    await first.store.putDraft(scanDraft('fresh'));

    const sixDays = Date.parse('2026-12-18T10:00:00.000Z');
    let result = await first.store.purgeExpiredDrafts(sixDays);
    assert.equal(result.removedExpired, 0);
    assert.equal(await first.store.countDrafts(), 2);

    // Manually age only the "old" row; the store keeps numeric timestamps.
    const rawOld = first.idb.database(first.dbName).store('drafts').data.get('old');
    rawOld.updatedAt = Date.parse('2026-12-01T10:00:00.000Z');

    result = await first.store.purgeExpiredDrafts(Date.parse('2026-12-12T10:00:01.000Z'));
    assert.equal(result.removedExpired, 1);
    assert.equal(result.remaining, 1);
    assert.equal(await first.store.getDraft('old'), null);
    assert.ok(await first.store.getDraft('fresh'));
});

test('expense-store drafts: cap rejects new drafts but allows updates', async () => {
    const first = makeStore();
    await first.store.init();

    for (let i = 1; i <= 20; i++) {
        await first.store.putDraft(scanDraft('cap_' + i));
    }
    assert.equal(await first.store.countDrafts(), 20);

    await assert.rejects(
        first.store.putDraft(scanDraft('cap_21')),
        (error) => error && error.code === 'DRAFT_LIMIT' && error.details.limit === 20
    );
    assert.equal(await first.store.countDrafts(), 20);

    // Updating an existing draft at the cap must still work.
    const updated = await first.store.putDraft(scanDraft('cap_1', {
        fields: { type: 'income', amountMinor: 9900, date: '2026-12-12', status: 'completed' }
    }));
    assert.equal(updated.fields.type, 'income');
    assert.equal(await first.store.countDrafts(), 20);

    await first.store.deleteDraft('cap_2');
    await first.store.putDraft(scanDraft('cap_21'));
    assert.equal(await first.store.countDrafts(), 20);
});

test('expense-store drafts: purge drops terminal drafts before live reviews at the cap', async () => {
    const first = makeStore();
    await first.store.init();
    for (let i = 1; i <= 20; i++) {
        await first.store.putDraft(scanDraft('mix_' + i, i === 1 ? { status: 'discarded' } : null));
    }
    const result = await first.store.purgeExpiredDrafts();
    assert.equal(result.removedForCap, 0);
    assert.equal(result.remaining, 20);

    // A 21st draft still fails because the terminal row is only removed
    // once the live cap is exceeded; verify the purge path trims it when
    // the cap is one over.
    const raw = first.idb.database(first.dbName).store('drafts');
    raw.data.set('extra', {
        id: 'extra',
        enc: 'enc:' + JSON.stringify(scanDraft('extra')),
        createdAt: Date.parse('2026-12-12T10:00:00.000Z'),
        updatedAt: Date.parse('2026-12-12T10:00:00.000Z'),
        status: 'review'
    });
    const trimmed = await first.store.purgeExpiredDrafts();
    assert.equal(trimmed.removedForCap, 1);
    assert.equal(trimmed.remaining, 20);
    assert.equal(await first.store.getDraft('mix_1'), null);
});

// ---------------------------------------------------------------------------
// Merge and replace semantics
// ---------------------------------------------------------------------------

test('expense-store backup: merge prefers newer updatedAt and keeps existing rows', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.putTransaction(txn({
        id: 'same',
        amountMinor: 100,
        updatedAt: '2026-12-10T10:00:00.000Z'
    }));
    await target.store.putTransaction(txn({
        id: 'keep',
        amountMinor: 500,
        updatedAt: '2026-12-10T10:00:00.000Z'
    }));

    const result = await target.store.mergeAll({
        schemaVersion: 1,
        months: {
            '2026-12': [
                txn({
                    id: 'same',
                    amountMinor: 200,
                    updatedAt: '2026-12-11T10:00:00.000Z'
                }),
                txn({
                    id: 'keep',
                    amountMinor: 999,
                    updatedAt: '2026-12-09T10:00:00.000Z'
                }),
                txn({ id: 'new', amountMinor: 300 })
            ]
        }
    });

    assert.equal(result.added, 1);
    assert.equal(result.updated, 1);
    assert.equal(result.kept, 1);
    assert.equal((await target.store.getTransaction('same')).amountMinor, 200);
    assert.equal((await target.store.getTransaction('keep')).amountMinor, 500);
    assert.equal((await target.store.getTransaction('new')).amountMinor, 300);
});

test('expense-store mergeAll rejects cumulative refunds over the original without changing local data', async () => {
    const target = makeStore();
    await target.store.init();
    const original = txn({
        id: 'merge_refund_original',
        amountMinor: 1000,
        date: '2026-11-10',
        updatedAt: '2026-11-10T10:00:00.000Z'
    });
    await target.store.putTransaction(original);
    await target.store.putTransaction(txn({
        id: 'merge_refund_local_700',
        type: 'refund',
        amountMinor: 700,
        originalTransactionId: original.id,
        date: '2026-11-11',
        updatedAt: '2026-11-11T10:00:00.000Z'
    }));
    const before = await target.store.exportBackup();

    await assert.rejects(
        target.store.mergeAll({
            schemaVersion: 1,
            months: {
                '2026-11': [original],
                '2026-12': [txn({
                    id: 'merge_refund_incoming_400',
                    type: 'refund',
                    amountMinor: 400,
                    originalTransactionId: original.id,
                    date: '2026-12-01',
                    updatedAt: '2026-12-01T10:00:00.000Z'
                })]
            }
        }),
        (error) => error && error.code === 'INVALID_INPUT' &&
            error.details && Array.isArray(error.details.warnings) &&
            error.details.warnings.some((warning) => warning.code === 'SKIPPED_REFUND')
    );

    assert.deepEqual(await target.store.exportBackup(), before);
    const refunds = (await target.store.allTransactions())
        .filter((record) => record.type === 'refund');
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0].amountMinor, 700);
});

test('expense-store mergeAll validates refund totals beyond the backup validation cap', async () => {
    const target = makeStore();
    await target.store.init();
    const seededMonths = {};
    const fillerMonthKeys = [
        '2030-12',
        '2030-11',
        '2030-10',
        '2030-09',
        '2030-08'
    ];
    for (const month of fillerMonthKeys) {
        seededMonths[month] = [];
        for (let index = 0; index < 4000; index += 1) {
            seededMonths[month].push(txn({
                id: 'refund_prefix_' + month + '_' + index,
                amountMinor: 100,
                date: month + '-10',
                updatedAt: month + '-10T10:00:00.000Z'
            }));
        }
    }

    const original = txn({
        id: 'large_merge_refund_original',
        amountMinor: 1000,
        date: '2026-07-10',
        updatedAt: '2026-07-10T10:00:00.000Z'
    });
    seededMonths['2026-07'] = [
        original,
        txn({
            id: 'large_merge_refund_local_700',
            type: 'refund',
            amountMinor: 700,
            originalTransactionId: original.id,
            date: '2026-07-11',
            updatedAt: '2026-07-11T10:00:00.000Z'
        })
    ];
    seedMonths(target, seededMonths);
    const monthStore = target.idb.database(target.dbName).store('months');
    const before = monthStore._getAll();

    await assert.rejects(
        target.store.mergeAll({
            schemaVersion: 1,
            months: {
                '2026-07': [original],
                '2026-12': [txn({
                    id: 'large_merge_refund_incoming_400',
                    type: 'refund',
                    amountMinor: 400,
                    originalTransactionId: original.id,
                    date: '2026-12-01',
                    updatedAt: '2026-12-01T10:00:00.000Z'
                })]
            }
        }),
        (error) => error && error.code === 'INVALID_INPUT' &&
            error.details && Array.isArray(error.details.warnings) &&
            error.details.warnings.some((warning) => warning.code === 'SKIPPED_REFUND')
    );

    assert.deepEqual(monthStore._getAll(), before);
});

test('expense-store mergeAll does not partially commit after fallback lease takeover', async () => {
    let releaseEncoding;
    let encodingStarted;
    const started = new Promise((resolve) => { encodingStarted = resolve; });
    const gate = new Promise((resolve) => { releaseEncoding = resolve; });
    let pauseMerge = false;
    const target = makeStore(null, {
        locks: null,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseMerge && parsed.records &&
                parsed.records.some((record) => record.id === 'merge_atomic_new')) {
                pauseMerge = false;
                encodingStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => raw.slice(4),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });
    await target.store.init();
    await peer.init();
    await target.store.putTransaction(txn({
        id: 'merge_atomic_existing',
        date: '2026-11-12'
    }));
    const before = await peer.exportBackup();
    pauseMerge = true;

    const merging = target.store.mergeAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({
                id: 'merge_atomic_new',
                date: '2026-12-12'
            })]
        },
        settings: { hideAmounts: true }
    });
    await started;

    const database = target.idb.database(target.dbName);
    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'merge-takeover',
        expiresAt: Date.now() + 60000
    }, database);
    releaseEncoding();
    await assert.rejects(merging, (error) => error && error.code === 'DB_LOCK_LOST');

    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'merge-takeover',
        expiresAt: Date.now() - 1
    }, database);
    const after = await peer.exportBackup();
    assert.deepEqual(after, before);
});

test('expense-store backup: tombstones participate in merge', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.putTransaction(txn({
        id: 'gone',
        updatedAt: '2026-12-10T10:00:00.000Z'
    }));

    await target.store.mergeAll({
        schemaVersion: 1,
        months: {
            '2026-12': [
                txn({
                    id: 'gone',
                    deletedAt: '2026-12-12T10:00:00.000Z',
                    updatedAt: '2026-12-12T10:00:00.000Z'
                })
            ]
        }
    });

    const record = await target.store.getTransaction('gone');
    assert.equal(record.deletedAt, '2026-12-12T10:00:00.000Z');
});

test('expense-store backup: replace maps missing category and account references', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [
                txn({
                    id: 'mapped',
                    categoryId: 'missing_category',
                    accountId: 'missing_account'
                })
            ]
        }
    });

    const record = await target.store.getTransaction('mapped');
    assert.equal(record.categoryId, 'other_expense');
    assert.equal(record.accountId, 'acc_unspecified');
});

test('expense-store backup: a concurrent save waits until replacement restore finishes', async () => {
    let releaseRestore;
    let restoreStarted;
    const started = new Promise((resolve) => { restoreStarted = resolve; });
    const gate = new Promise((resolve) => { releaseRestore = resolve; });
    let pauseRestore = false;
    const target = makeStore(null, {
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseRestore && parsed.records &&
                parsed.records.some((record) => record.id === 'restored')) {
                pauseRestore = false;
                restoreStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    await target.store.init();
    await target.store.putTransaction(txn({ id: 'before_restore' }));
    pauseRestore = true;

    const restoring = target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({ id: 'restored' })]
        }
    });
    await started;
    const concurrentWrite = target.store.putTransaction(txn({ id: 'written_during_restore' }));
    releaseRestore();
    await Promise.all([restoring, concurrentWrite]);

    assert.equal(await target.store.getTransaction('before_restore'), null);
    assert.ok(await target.store.getTransaction('restored'));
    assert.ok(await target.store.getTransaction('written_during_restore'));
});

test('expense-store backup: restore coordinates shared repositories and backup exports', async () => {
    let releaseRestore;
    let restoreStarted;
    const started = new Promise((resolve) => { restoreStarted = resolve; });
    const gate = new Promise((resolve) => { releaseRestore = resolve; });
    let pauseRestore = false;
    const locks = new FakeLockManager();
    const target = makeStore(null, {
        locks: locks,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseRestore && parsed.records &&
                parsed.records.some((record) => record.id === 'restored')) {
                pauseRestore = false;
                restoreStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: locks,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => {
            if (typeof raw !== 'string' || raw.indexOf('enc:') !== 0) {
                throw new Error('not encrypted by the test driver');
            }
            return raw.slice(4);
        },
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });

    await target.store.init();
    await peer.init();
    await target.store.putTransaction(txn({ id: 'before_restore' }));
    // Prime the second repository with data that replacement is meant to remove.
    assert.ok(await peer.getTransaction('before_restore'));
    pauseRestore = true;

    const restoring = target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({ id: 'restored' })]
        }
    });
    await started;
    const concurrentWrite = peer.putTransaction(txn({ id: 'written_during_restore' }));
    const concurrentExport = peer.exportBackup();
    releaseRestore();

    await restoring;
    await concurrentWrite;
    const backup = await concurrentExport;
    const restoredIds = backup.months['2026-12'].map((record) => record.id);
    assert.deepEqual(restoredIds, ['restored', 'written_during_restore']);
});

test('expense-store backup: reads wait for restore and stale records cannot overwrite or return', async () => {
    let releaseRestore;
    let restoreStarted;
    const started = new Promise((resolve) => { restoreStarted = resolve; });
    const restoreGate = new Promise((resolve) => { releaseRestore = resolve; });
    let pauseRestore = false;
    const locks = new FakeLockManager();
    const target = makeStore(null, {
        locks: locks,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseRestore && parsed.records &&
                parsed.records.some((record) => record.id === 'restore_same')) {
                pauseRestore = false;
                restoreStarted();
                await restoreGate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: locks,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => {
            if (typeof raw !== 'string' || raw.indexOf('enc:') !== 0) {
                throw new Error('not encrypted by the test driver');
            }
            return raw.slice(4);
        },
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });

    await target.store.init();
    await peer.init();
    await target.store.putTransaction(txn({ id: 'restore_same', amountMinor: 100 }));
    await target.store.putTransaction(txn({ id: 'restore_removed', amountMinor: 200 }));
    const staleSame = await peer.getTransaction('restore_same');
    const staleRemoved = await peer.getTransaction('restore_removed');

    pauseRestore = true;
    const restoring = target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({ id: 'restore_same', amountMinor: 250 })]
        }
    });
    await started;

    let readFinished = false;
    const readDuringRestore = peer.allTransactions().then((records) => {
        readFinished = true;
        return records;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(readFinished, false);

    releaseRestore();
    await restoring;
    const recordsAfterRestore = await readDuringRestore;
    assert.deepEqual(recordsAfterRestore.map((record) => record.id), ['restore_same']);
    assert.equal(recordsAfterRestore[0].amountMinor, 250);

    const staleUpdate = core.updateTransaction(staleSame, { notes: 'old tab edit' });
    const staleResurrection = core.updateTransaction(staleRemoved, { notes: 'old tab edit' });
    await assert.rejects(
        peer.putTransaction(staleUpdate),
        (error) => error && error.code === 'STALE_RECORD'
    );
    await assert.rejects(
        peer.putTransaction(staleResurrection),
        (error) => error && error.code === 'STALE_RECORD'
    );
    await assert.rejects(
        peer.deleteTransaction(
            staleSame.id,
            '2026-12',
            true,
            staleSame[core.STORE_GENERATION_MARKER]
        ),
        (error) => error && error.code === 'STALE_RECORD'
    );
    assert.equal((await peer.getTransaction('restore_same')).amountMinor, 250);
    assert.equal(await peer.getTransaction('restore_removed'), null);
});

test('expense-store serializes concurrent repository writes when Web Locks are unavailable', async () => {
    let releaseFirstWrite;
    let firstWriteStarted;
    const started = new Promise((resolve) => { firstWriteStarted = resolve; });
    const gate = new Promise((resolve) => { releaseFirstWrite = resolve; });
    let pauseFirstWrite = false;
    const target = makeStore(null, {
        locks: null,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseFirstWrite && parsed.records &&
                parsed.records.some((record) => record.id === 'fallback_first')) {
                pauseFirstWrite = false;
                firstWriteStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => raw.slice(4),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });

    await target.store.init();
    await peer.init();
    pauseFirstWrite = true;
    const firstWrite = target.store.putTransaction(txn({ id: 'fallback_first' }));
    await started;

    let peerWriteFinished = false;
    const secondWrite = peer.putTransaction(txn({ id: 'fallback_second' })).then((result) => {
        peerWriteFinished = true;
        return result;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(peerWriteFinished, false);

    releaseFirstWrite();
    await Promise.all([firstWrite, secondWrite]);
    const records = await peer.allTransactions();
    assert.deepEqual(records.map((record) => record.id).sort(), [
        'fallback_first',
        'fallback_second'
    ]);
});

test('expense-store rejects writes after a fallback lock lease is taken over', async () => {
    let releaseFirstWrite;
    let firstWriteStarted;
    const started = new Promise((resolve) => { firstWriteStarted = resolve; });
    const gate = new Promise((resolve) => { releaseFirstWrite = resolve; });
    let pauseFirstWrite = false;
    const repo = makeStore(null, {
        locks: null,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseFirstWrite && parsed.records &&
                parsed.records.some((record) => record.id === 'lost_lock_write')) {
                pauseFirstWrite = false;
                firstWriteStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    await repo.store.init();
    pauseFirstWrite = true;
    const writing = repo.store.putTransaction(txn({ id: 'lost_lock_write' }));
    await started;

    const database = repo.idb.database(repo.dbName);
    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'replacement-owner',
        expiresAt: Date.now() + 60000
    }, database);
    releaseFirstWrite();

    await assert.rejects(
        writing,
        (error) => error && error.code === 'DB_LOCK_LOST'
    );
    database.store('meta')._put({
        k: '__expense_store_fallback_lock__',
        owner: 'replacement-owner',
        expiresAt: Date.now() - 1
    }, database);
    assert.deepEqual(await repo.store.allTransactions(), []);
});

test('expense-store supports replacement restore without Web Locks and coordinates peers', async () => {
    let releaseRestore;
    let restoreStarted;
    const started = new Promise((resolve) => { restoreStarted = resolve; });
    const gate = new Promise((resolve) => { releaseRestore = resolve; });
    let pauseRestore = false;
    const target = makeStore(null, {
        locks: null,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseRestore && parsed.records &&
                parsed.records.some((record) => record.id === 'fallback_restored')) {
                pauseRestore = false;
                restoreStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => raw.slice(4),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });

    await target.store.init();
    await peer.init();
    await target.store.putTransaction(txn({ id: 'fallback_before' }));
    assert.ok(await peer.getTransaction('fallback_before'));
    target.idb.database(target.dbName).withoutGetAll = true;
    pauseRestore = true;

    const restoring = target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({ id: 'fallback_restored' })]
        }
    });
    await started;

    let readFinished = false;
    let writeFinished = false;
    const writing = peer.putTransaction(txn({ id: 'fallback_during_restore' })).then((result) => {
        writeFinished = true;
        return result;
    });
    const reading = peer.allTransactions().then((records) => {
        readFinished = true;
        return records;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(readFinished, false);
    assert.equal(writeFinished, false);

    releaseRestore();
    await restoring;
    await writing;
    const records = await reading;
    assert.deepEqual(records.map((record) => record.id).sort(), [
        'fallback_during_restore',
        'fallback_restored'
    ]);
});

test('expense-store erase keeps fallback coordination available to other repositories', async () => {
    const target = makeStore(null, { locks: null });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: (raw) => raw.slice(4),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });
    await target.store.init();
    await peer.init();
    await target.store.putTransaction(txn({ id: 'erase_me' }));

    const erased = await target.store.deleteAll();
    assert.equal(erased.ok, true);
    assert.equal((await peer.allTransactions()).length, 0);

    await peer.putTransaction(txn({ id: 'after_erase' }));
    assert.deepEqual(
        (await target.store.allTransactions()).map((record) => record.id),
        ['after_erase']
    );
});

test('expense-store can erase locked expense blobs before the vault key is removed', async () => {
    const seed = makeStore(null, { locks: null });
    await seed.store.init();
    await seed.store.putTransaction(txn({ id: 'locked_expense' }));

    const locked = storeFactory.create({
        idb: seed.idb,
        dbName: seed.dbName,
        locks: null,
        encrypt: (value) => 'enc:' + value,
        decrypt: () => Promise.reject(new Error('vault key unavailable')),
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });
    await locked.init();
    assert.equal(locked.isLocked(), true);

    const erased = await locked.deleteAll();
    assert.equal(erased.ok, true);
    assert.equal(seed.idb.database(seed.dbName).store('months')._count(), 0);
    assert.equal(
        seed.idb.database(seed.dbName).store('meta')._getAll()
            .some((entry) => typeof entry.enc === 'string'),
        false
    );
    assert.deepEqual(await locked.allTransactions(), []);
});

test('vault reset propagates expense erase failure before removing encryption keys', () => {
    const source = fs.readFileSync(
        path.join(__dirname, '..', 'web', 'static', 'js', 'scripts.js'),
        'utf8'
    );
    const eraseStart = source.indexOf('async function deleteExpenseDataForReset()');
    const eraseEnd = source.indexOf('\n    function bindExpensesShellEvents', eraseStart);
    const resetStart = source.indexOf('async function vaultStartFresh()');
    const resetEnd = source.indexOf('\n    async function vaultWipe()', resetStart);
    const wipeStart = resetEnd + 1;
    const wipeEnd = source.indexOf('\n    async function ', wipeStart + 1);
    assert.ok(eraseStart >= 0 && eraseEnd > eraseStart);
    assert.ok(resetStart >= 0 && resetEnd > resetStart && wipeEnd > wipeStart);

    const eraseHook = source.slice(eraseStart, eraseEnd);
    assert.match(eraseHook, /if \(expenseStore\) await expenseStore\.deleteAll\(\);/);
    assert.doesNotMatch(eraseHook, /expenseStore\.deleteAll\(\)[\s\S]{0,80}catch/);

    const startFresh = source.slice(resetStart, resetEnd);
    const wipe = source.slice(wipeStart, wipeEnd);
    assert.ok(
        startFresh.indexOf('await deleteExpenseDataForReset();') <
            startFresh.indexOf('VAULT_KEY_NAMES.forEach')
    );
    assert.ok(
        wipe.indexOf('await deleteExpenseDataForReset();') <
            wipe.indexOf('VAULT_KEY_NAMES.forEach')
    );
});

test('expense-store reads wait for writes already queued in the same repository', async () => {
    let releaseFirstWrite;
    let firstWriteStarted;
    const started = new Promise((resolve) => { firstWriteStarted = resolve; });
    const gate = new Promise((resolve) => { releaseFirstWrite = resolve; });
    let pauseFirstWrite = false;
    const repo = makeStore(null, {
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseFirstWrite && parsed.records &&
                parsed.records.some((record) => record.id === 'queued_first')) {
                pauseFirstWrite = false;
                firstWriteStarted();
                await gate;
            }
            return 'enc:' + value;
        }
    });
    await repo.store.init();
    pauseFirstWrite = true;

    const firstWrite = repo.store.putTransaction(txn({ id: 'queued_first' }));
    await started;
    const laterWrite = repo.store.putTransaction(txn({ id: 'queued_later' }));
    let readFinished = false;
    const reading = repo.store.allTransactions().then((records) => {
        readFinished = true;
        return records;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(readFinished, false);

    releaseFirstWrite();
    await Promise.all([firstWrite, laterWrite]);
    const records = await reading;
    assert.deepEqual(records.map((record) => record.id).sort(), [
        'queued_first',
        'queued_later'
    ]);
});

test('expense-store backup: lazy metadata getters cannot overwrite concurrent restore', async () => {
    let releaseRestore;
    let restoreStarted;
    const started = new Promise((resolve) => { restoreStarted = resolve; });
    const restoreGate = new Promise((resolve) => { releaseRestore = resolve; });
    let pauseRestore = false;
    let lazyWriteCount = 0;
    const locks = new FakeLockManager();
    const target = makeStore(null, {
        locks: locks,
        encrypt: async (value) => {
            const parsed = JSON.parse(value);
            if (pauseRestore && parsed.records &&
                parsed.records.some((record) => record.id === 'restored_metadata')) {
                pauseRestore = false;
                restoreStarted();
                await restoreGate;
            }
            return 'enc:' + value;
        }
    });
    const peer = storeFactory.create({
        idb: target.idb,
        dbName: target.dbName,
        locks: locks,
        encrypt: (value) => {
            lazyWriteCount += 1;
            return 'enc:' + value;
        },
        decrypt: (raw) => {
            if (typeof raw !== 'string' || raw.indexOf('enc:') !== 0) {
                throw new Error('not encrypted by the test driver');
            }
            return raw.slice(4);
        },
        now: () => Date.parse('2026-12-12T10:00:00.000Z')
    });

    await target.store.init();
    await peer.init();
    pauseRestore = true;
    const restoring = target.store.replaceAll({
        schemaVersion: 1,
        months: {
            '2026-12': [txn({ id: 'restored_metadata' })]
        },
        settings: { hideAmounts: true }
    });
    await started;

    let gettersFinished = false;
    const readingMetadata = Promise.all([peer.getCatalog(), peer.getSettings()])
        .then((values) => {
            gettersFinished = true;
            return values;
        });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(gettersFinished, false);

    releaseRestore();
    await restoring;
    const values = await readingMetadata;

    assert.equal(lazyWriteCount, 0);
    assert.equal(values[1].hideAmounts, true);
});

// ---------------------------------------------------------------------------
// Guards and rollback
// ---------------------------------------------------------------------------

test('expense-store backup: rejects unsupported schema without changing data', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.putTransaction(txn({ id: 'keep_me' }));

    await assert.rejects(
        target.store.replaceAll({ schemaVersion: 2, months: {} }),
        (error) => error && error.code === 'BACKUP_VERSION'
    );
    const backup = await target.store.exportBackup();
    assert.deepEqual(backup.months['2026-12'].map((item) => item.id), ['keep_me']);
});

test('expense-store backup: export fails above the 20,000 record cap', async () => {
    const target = makeStore();
    await target.store.init();
    const months = {};
    for (let i = 0; i < 5; i += 1) {
        const month = '2026-0' + (i + 1);
        const records = [];
        for (let j = 0; j < 4001; j += 1) {
            records.push(txn({
                id: 'cap_' + i + '_' + j,
                date: month + '-10',
                updatedAt: '2026-12-10T10:00:00.000Z'
            }));
        }
        months[month] = records;
    }
    seedMonths(target, months);

    await assert.rejects(
        target.store.exportBackup(),
        (error) => error && error.code === 'BACKUP_TOO_LARGE' &&
            error.details && error.details.limit === 20000
    );
});

test('expense-store backup: replace rolls back on an injected write failure', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.putTransaction(txn({ id: 'original', amountMinor: 111 }));

    const db = target.idb.database(target.dbName);
    db.failNextPut = (storeName) => storeName === 'months';

    await assert.rejects(
        target.store.replaceAll({
            schemaVersion: 1,
            months: {
                '2026-12': [txn({ id: 'replacement', amountMinor: 222 })]
            }
        })
    );

    const backup = await target.store.exportBackup();
    assert.deepEqual(backup.months['2026-12'].map((item) => item.id), ['original']);
    assert.equal(backup.months['2026-12'][0].amountMinor, 111);
    assert.equal(await target.store.getTransaction('replacement'), null);
});

// ---------------------------------------------------------------------------
// Budgets (Phase 2, WP-26)
// ---------------------------------------------------------------------------

function budget(overrides) {
    return Object.assign({
        id: 'budget_1',
        name: 'Food budget',
        categoryId: 'food_dining',
        limitMinor: 500000,
        periodType: 'monthly',
        startDate: '2026-12-01',
        alertThresholds: [50, 75, 90, 100],
        isActive: true
    }, overrides || {});
}

test('expense-store budgets: save, update, list and delete stay encrypted', async () => {
    const first = makeStore();
    await first.store.init();

    const saved = await first.store.saveBudget(budget());
    assert.equal(saved.name, 'Food budget');
    assert.equal(saved.limitMinor, 500000);
    assert.ok(saved.createdAt);
    assert.ok(saved.updatedAt);

    const raw = first.idb.database(first.dbName).store('meta').data.get('budgets');
    assert.ok(raw);
    assert.equal(raw.k, 'budgets');
    assert.ok(raw.enc.indexOf('enc:') === 0);

    const list = await first.store.getBudgets();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'budget_1');

    const updated = await first.store.saveBudget(budget({
        id: 'budget_1', name: 'Food and dining', limitMinor: 750000
    }));
    assert.equal(updated.name, 'Food and dining');
    assert.equal((await first.store.getBudgets()).length, 1);
    assert.equal((await first.store.getBudgets())[0].limitMinor, 750000);

    await first.store.saveBudget(budget({ id: 'budget_2', name: 'Weekly' }));
    assert.equal((await first.store.getBudgets()).length, 2);

    assert.equal(await first.store.deleteBudget('budget_1'), true);
    assert.equal(await first.store.deleteBudget('budget_1'), false);
    const remaining = await first.store.getBudgets();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'budget_2');
});

test('expense-store budgets: invalid input is rejected without writing', async () => {
    const target = makeStore();
    await target.store.init();
    await assert.rejects(
        target.store.saveBudget({ name: '', limitMinor: 0 }),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await assert.rejects(
        target.store.deleteBudget(''),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    assert.deepEqual(await target.store.getBudgets(), []);
});

test('expense-store budgets: backup round-trip includes budgets', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.saveBudget(budget());
    await first.store.putTransaction(txn());

    const backup = await first.store.exportBackup();
    assert.equal(Array.isArray(backup.budgets), true);
    assert.equal(backup.budgets.length, 1);
    assert.equal(backup.budgets[0].name, 'Food budget');

    const second = makeStore();
    await second.store.init();
    await second.store.saveBudget(budget({ id: 'budget_old', name: 'Old' }));
    await second.store.replaceAll(backup);
    const copy = await second.store.getBudgets();
    assert.equal(copy.length, 1);
    assert.equal(copy[0].id, 'budget_1');
    assert.equal(copy[0].name, 'Food budget');
    assert.equal(copy[0].startDate, '2026-12-01');
    assert.deepEqual(
        (await second.store.exportBackup()).budgets.map((item) => item.id),
        ['budget_1']
    );
});

test('expense-store budgets: merge keeps current and incoming newer budgets', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.saveBudget(budget({ id: 'budget_1', name: 'Current' }));
    await target.store.saveBudget(budget({ id: 'budget_keep', name: 'Keep me' }));

    const result = await target.store.mergeAll({
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        budgets: [
            budget({
                id: 'budget_1',
                name: 'Newer',
                updatedAt: '2026-12-13T00:00:00.000Z'
            }),
            budget({
                id: 'budget_added',
                name: 'Added',
                updatedAt: '2026-12-13T00:00:00.000Z'
            }),
            budget({
                id: 'budget_keep',
                name: 'Stale',
                updatedAt: '2026-01-01T00:00:00.000Z'
            })
        ]
    });
    assert.equal(result.ok, true);
    const list = await target.store.getBudgets();
    const byId = {};
    list.forEach((item) => { byId[item.id] = item; });
    assert.equal(byId.budget_1.name, 'Newer');
    assert.equal(byId.budget_added.name, 'Added');
    assert.equal(byId.budget_keep.name, 'Keep me');
});

test('expense-store budgets: lastView budgets is accepted by settings', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.saveSettings({ lastView: 'budgets' });
    assert.equal((await target.store.getSettings()).lastView, 'budgets');
});

// ---------------------------------------------------------------------------
// Recurring rules (Phase 2, WP-27)
// ---------------------------------------------------------------------------

function recurringRule(overrides) {
    return Object.assign({
        id: 'rule_1',
        name: 'Rent',
        type: 'expense',
        amountMinor: 1500000,
        categoryId: 'rent',
        accountId: 'acc_bank',
        merchant: 'Landlord',
        frequency: 'monthly',
        intervalValue: 1,
        dayOfMonth: 1,
        nextDueDate: '2027-01-01',
        reminder: { enabled: true, daysBefore: 1, time: '09:00' },
        isActive: true
    }, overrides || {});
}

test('expense-store recurring: save, update, list and delete stay encrypted', async () => {
    const first = makeStore();
    await first.store.init();

    const saved = await first.store.saveRecurringRule(recurringRule());
    assert.equal(saved.name, 'Rent');
    assert.equal(saved.amountMinor, 1500000);
    assert.equal(saved.dayOfMonth, 1);
    assert.ok(saved.createdAt);
    assert.ok(saved.updatedAt);

    const raw = first.idb.database(first.dbName).store('meta').data.get('recurring');
    assert.ok(raw);
    assert.equal(raw.k, 'recurring');
    assert.ok(raw.enc.indexOf('enc:') === 0);

    const list = await first.store.getRecurringRules();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'rule_1');

    const updated = await first.store.saveRecurringRule(recurringRule({
        name: 'House rent', amountMinor: 1750000
    }));
    assert.equal(updated.name, 'House rent');
    assert.equal(updated.createdAt, saved.createdAt);
    assert.equal((await first.store.getRecurringRules()).length, 1);
    assert.equal((await first.store.getRecurringRules())[0].amountMinor, 1750000);

    await first.store.saveRecurringRule(recurringRule({
        id: 'rule_2', name: 'Milk', frequency: 'daily', nextDueDate: '2027-01-02'
    }));
    assert.equal((await first.store.getRecurringRules()).length, 2);

    assert.equal(await first.store.deleteRecurringRule('rule_1'), true);
    assert.equal(await first.store.deleteRecurringRule('rule_1'), false);
    const remaining = await first.store.getRecurringRules();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'rule_2');
});

test('expense-store recurring: invalid input is rejected without writing', async () => {
    const target = makeStore();
    await target.store.init();
    await assert.rejects(
        target.store.saveRecurringRule({ name: '', amountMinor: 0, nextDueDate: '' }),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await assert.rejects(
        target.store.saveRecurringRule(recurringRule({
            nextDueDate: '2027-01-01', endDate: '2026-01-01'
        })),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await assert.rejects(
        target.store.deleteRecurringRule(''),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    assert.deepEqual(await target.store.getRecurringRules(), []);
});

test('expense-store recurring: the 101st active rule is rejected with LIMIT_REACHED', async () => {
    const target = makeStore();
    await target.store.init();
    for (let i = 0; i < 100; i += 1) {
        await target.store.saveRecurringRule(recurringRule({
            id: 'rule_' + i,
            name: 'Rule ' + i,
            nextDueDate: '2027-01-01'
        }));
    }
    await assert.rejects(
        target.store.saveRecurringRule(recurringRule({
            id: 'rule_extra', name: 'One too many'
        })),
        (error) => error && error.code === 'LIMIT_REACHED'
    );
    assert.equal((await target.store.getRecurringRules()).length, 100);
});

test('expense-store recurring: backup round-trip includes recurring rules', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.saveRecurringRule(recurringRule());
    await first.store.putTransaction(txn());

    const backup = await first.store.exportBackup();
    assert.equal(Array.isArray(backup.recurring), true);
    assert.equal(backup.recurring.length, 1);
    assert.equal(backup.recurring[0].name, 'Rent');

    const second = makeStore();
    await second.store.init();
    await second.store.saveRecurringRule(recurringRule({
        id: 'rule_old', name: 'Old', nextDueDate: '2027-02-01'
    }));
    await second.store.replaceAll(backup);
    const copy = await second.store.getRecurringRules();
    assert.equal(copy.length, 1);
    assert.equal(copy[0].id, 'rule_1');
    assert.equal(copy[0].name, 'Rent');
    assert.equal(copy[0].reminder.enabled, true);
    assert.deepEqual(
        (await second.store.exportBackup()).recurring.map((item) => item.id),
        ['rule_1']
    );
});

test('expense-store recurring: merge keeps current and incoming newer rules', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.saveRecurringRule(recurringRule({ id: 'rule_1', name: 'Current' }));
    await target.store.saveRecurringRule(recurringRule({
        id: 'rule_keep', name: 'Keep me', nextDueDate: '2027-01-05'
    }));

    const result = await target.store.mergeAll({
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        recurring: [
            recurringRule({
                id: 'rule_1',
                name: 'Newer',
                updatedAt: '2026-12-13T00:00:00.000Z'
            }),
            recurringRule({
                id: 'rule_added',
                name: 'Added',
                nextDueDate: '2027-01-09',
                updatedAt: '2026-12-13T00:00:00.000Z'
            }),
            recurringRule({
                id: 'rule_keep',
                name: 'Stale',
                nextDueDate: '2027-01-05',
                updatedAt: '2026-01-01T00:00:00.000Z'
            })
        ]
    });
    assert.equal(result.ok, true);
    const list = await target.store.getRecurringRules();
    const byId = {};
    list.forEach((item) => { byId[item.id] = item; });
    assert.equal(byId.rule_1.name, 'Newer');
    assert.equal(byId.rule_added.name, 'Added');
    assert.equal(byId.rule_keep.name, 'Keep me');
});

test('expense-store recurring: lastView recurring is accepted by settings', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.saveSettings({ lastView: 'recurring' });
    assert.equal((await target.store.getSettings()).lastView, 'recurring');
});

// ---------------------------------------------------------------------------
// People and Khata links (Phase 2, WP-28)
// ---------------------------------------------------------------------------

function person(overrides) {
    return Object.assign({
        id: 'person_1',
        displayName: 'Ravi Kumar',
        phoneLabel: '98765 43210',
        notes: 'Shop next door',
        ledgerPartyKey: 'p:9876543210',
        isArchived: false
    }, overrides || {});
}

test('expense-store people: save, update, list and delete stay encrypted', async () => {
    const first = makeStore();
    await first.store.init();

    const saved = await first.store.savePerson(person());
    assert.equal(saved.displayName, 'Ravi Kumar');
    assert.equal(saved.ledgerPartyKey, 'p:9876543210');
    assert.ok(saved.createdAt);
    assert.ok(saved.updatedAt);

    const raw = first.idb.database(first.dbName).store('meta').data.get('people');
    assert.ok(raw);
    assert.equal(raw.k, 'people');
    assert.ok(raw.enc.indexOf('enc:') === 0);

    const list = await first.store.getPeople();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'person_1');

    const updated = await first.store.savePerson(person({ displayName: 'Ravi K' }));
    assert.equal(updated.displayName, 'Ravi K');
    assert.equal(updated.createdAt, saved.createdAt);
    assert.equal((await first.store.getPeople()).length, 1);

    await first.store.savePerson(person({
        id: 'person_2', displayName: 'Sita',
        phoneLabel: '9123456780', ledgerPartyKey: 'p:9123456780'
    }));
    assert.equal((await first.store.getPeople()).length, 2);

    assert.equal(await first.store.deletePerson('person_1'), true);
    assert.equal(await first.store.deletePerson('person_1'), false);
    const remaining = await first.store.getPeople();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'person_2');
});

test('expense-store people: invalid input and duplicate Khata links are rejected', async () => {
    const target = makeStore();
    await target.store.init();
    await assert.rejects(
        target.store.savePerson({ displayName: '' }),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    await target.store.savePerson(person());
    await assert.rejects(
        target.store.savePerson(person({ id: 'person_2', displayName: 'Copy' })),
        (error) => error && error.code === 'INVALID_INPUT' &&
            error.details.errors.some((item) => item.code === 'LEDGER_ALREADY_LINKED')
    );
    await assert.rejects(
        target.store.deletePerson(''),
        (error) => error && error.code === 'INVALID_INPUT'
    );
    assert.equal((await target.store.getPeople()).length, 1);
});

test('expense-store people: backup round-trip includes people', async () => {
    const first = makeStore();
    await first.store.init();
    await first.store.savePerson(person());

    const backup = await first.store.exportBackup();
    assert.equal(Array.isArray(backup.people), true);
    assert.equal(backup.people.length, 1);
    assert.equal(backup.people[0].displayName, 'Ravi Kumar');

    const second = makeStore();
    await second.store.init();
    await second.store.savePerson(person({
        id: 'person_old', displayName: 'Old',
        phoneLabel: '9000000000', ledgerPartyKey: 'p:9000000000'
    }));
    await second.store.replaceAll(backup);
    const copy = await second.store.getPeople();
    assert.equal(copy.length, 1);
    assert.equal(copy[0].id, 'person_1');
    assert.equal(copy[0].ledgerPartyKey, 'p:9876543210');
    assert.deepEqual(
        (await second.store.exportBackup()).people.map((item) => item.id),
        ['person_1']
    );
});

test('expense-store people: merge keeps current and incoming newer people', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.savePerson(person({ id: 'person_1', displayName: 'Current' }));
    await target.store.savePerson(person({
        id: 'person_keep', displayName: 'Keep me',
        phoneLabel: '9000000000', ledgerPartyKey: 'p:9000000000'
    }));

    const result = await target.store.mergeAll({
        schemaVersion: 1,
        months: {},
        catalog: { version: 1, categories: [], accounts: [] },
        settings: {},
        people: [
            person({
                id: 'person_1', displayName: 'Newer',
                updatedAt: '2099-01-01T00:00:00.000Z'
            }),
            person({
                id: 'person_added', displayName: 'Added',
                phoneLabel: '9111111111', ledgerPartyKey: 'p:9111111111'
            }),
            person({
                id: 'person_keep', displayName: 'Stale',
                phoneLabel: '9000000000', ledgerPartyKey: 'p:9000000000',
                updatedAt: '2026-01-01T00:00:00.000Z'
            })
        ]
    });
    assert.equal(result.ok, true);
    const list = await target.store.getPeople();
    const byId = {};
    list.forEach((item) => { byId[item.id] = item; });
    assert.equal(byId.person_1.displayName, 'Newer');
    assert.equal(byId.person_added.displayName, 'Added');
    assert.equal(byId.person_keep.displayName, 'Keep me');
});

test('expense-store people: lastView people is accepted by settings', async () => {
    const target = makeStore();
    await target.store.init();
    await target.store.saveSettings({ lastView: 'people' });
    assert.equal((await target.store.getSettings()).lastView, 'people');
});
