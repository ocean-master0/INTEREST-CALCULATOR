/*
 * ICExpenseStore - encrypted IndexedDB repository for the expense tracker.
 *
 * One encrypted blob per local calendar month, plus encrypted catalog and
 * settings metadata and encrypted OCR drafts. Cryptography is injected by
 * scripts.js so this module never holds a raw key and never writes plaintext
 * records to disk.
 *
 * UMD, ES5 syntax plus Promises. IndexedDB and DOM globals are only touched
 * after init(), never at load time.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./expense-core.js'));
    } else {
        root.ICExpenseStore = factory(root.ICExpensesCore);
    }
}(typeof self !== 'undefined' ? self : this, function (core) {
    'use strict';

    if (!core) throw new Error('ICExpensesCore is required by ICExpenseStore');

    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------

    var VERSION = '1.0.0';
    var DB_VERSION = 1;
    var SCHEMA_VERSION = 1;
    var MONTH_BLOB_VERSION = 1;
    var DEFAULT_DB_NAME = 'ic_expenses_v1';
    var STORE_META = 'meta';
    var STORE_MONTHS = 'months';
    var STORE_DRAFTS = 'drafts';
    var REPOSITORY_REVISION_KEY = '__expense_store_revision__';
    var STORE_GENERATION_KEY = '__expense_store_generation__';
    var FALLBACK_LOCK_KEY = '__expense_store_fallback_lock__';
    var FALLBACK_LOCK_LEASE_MS = 30000;
    var FALLBACK_LOCK_RETRY_MS = 40;

    var DRAFT_LIMIT = 20;
    var DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    var MONTH_RECORD_LIMIT = 5000;
    var MONTH_RECORD_WARN = 4000;
    var MONTH_BLOB_WARN_BYTES = 5 * 1024 * 1024;
    var TOTAL_RECORD_LIMIT = core.MAX_TRANSACTIONS || 50000;
    var BACKUP_MAX_EXPENSES = core.BACKUP_MAX_EXPENSES || 20000;

    var UNSPECIFIED_ACCOUNT_ID = 'acc_unspecified';
    var FALLBACK_EXPENSE_CATEGORY = 'other_expense';
    var FALLBACK_INCOME_CATEGORY = 'other_income';

    var DRAFT_STATUSES = ['review', 'failed', 'saved', 'discarded'];
    var SETTING_VIEWS = ['home', 'transactions', 'budgets', 'recurring', 'people', 'reports'];
    var BUDGETS_META_KEY = 'budgets';
    var RECURRING_META_KEY = 'recurring';
    var PEOPLE_META_KEY = 'people';
    var SETTING_SORTS = ['newest', 'oldest', 'highest', 'lowest', 'merchant'];
    var SETTING_RETENTION = ['compressed', 'original', 'ask'];

    var globalIndexedDB = (typeof indexedDB !== 'undefined') ? indexedDB : null;

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    function StoreError(code, message, details) {
        this.name = 'ExpenseStoreError';
        this.code = code || 'STORE_ERROR';
        this.message = message || this.code;
        this.details = details || null;
        if (Error.captureStackTrace) Error.captureStackTrace(this, StoreError);
    }
    StoreError.prototype = Object.create(Error.prototype);
    StoreError.prototype.constructor = StoreError;

    function isStoreError(value) {
        return !!(value && value.name === 'ExpenseStoreError' && value.code);
    }

    // ---------------------------------------------------------------------
    // Small helpers (ES5, Chrome 58 safe)
    // ---------------------------------------------------------------------

    function isPlainObject(value) {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    function hasOwn(object, key) {
        return Object.prototype.hasOwnProperty.call(object, key);
    }

    function isSafeKey(key) {
        return key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
    }

    function cloneJson(value) {
        if (value == null) return value;
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (e) {
            return null;
        }
    }

    function nowMs(value) {
        var ms;
        if (value == null) ms = Date.now();
        else if (value instanceof Date) ms = value.getTime();
        else if (typeof value === 'number') ms = value;
        else ms = new Date(value).getTime();
        return isFinite(ms) ? ms : Date.now();
    }

    function parseIsoMs(value) {
        if (typeof value !== 'string' || !value) return 0;
        var ms = Date.parse(value);
        return isFinite(ms) ? ms : 0;
    }

    function pad2(value) {
        return value < 10 ? '0' + value : String(value);
    }

    function cleanId(value) {
        return typeof value === 'string' ? value.replace(/^\s+|\s+$/g, '') : '';
    }

    function isMonthKey(value) {
        return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
    }

    function compareText(a, b) {
        var left = a == null ? '' : String(a);
        var right = b == null ? '' : String(b);
        if (left < right) return -1;
        if (left > right) return 1;
        return 0;
    }

    function sortByUpdatedNewest(a, b) {
        var diff = (b.updatedAt || 0) - (a.updatedAt || 0);
        if (diff) return diff;
        return compareText(a.id, b.id);
    }

    function defaultSettings(now) {
        var today = core.todayIso(now);
        return {
            version: SCHEMA_VERSION,
            hideAmounts: false,
            defaultAccountId: 'acc_cash',
            receiptRetention: 'compressed',
            keepReceiptsAfterSave: true,
            lastView: 'home',
            lastMonth: today ? today.slice(0, 7) : '',
            sort: 'newest'
        };
    }

    function normalizeSettings(raw, now) {
        var out = defaultSettings(now);
        if (!isPlainObject(raw)) return out;

        var key;
        for (key in raw) {
            if (hasOwn(raw, key) && key !== 'version' && isSafeKey(key)) {
                var value = raw[key];
                if (value !== undefined) out[key] = cloneJson(value);
            }
        }

        out.version = SCHEMA_VERSION;
        out.hideAmounts = raw.hideAmounts === true;
        out.defaultAccountId = cleanId(raw.defaultAccountId) || 'acc_cash';
        out.receiptRetention = SETTING_RETENTION.indexOf(raw.receiptRetention) === -1
            ? 'compressed' : raw.receiptRetention;
        out.keepReceiptsAfterSave = raw.keepReceiptsAfterSave !== false;
        out.lastView = SETTING_VIEWS.indexOf(raw.lastView) === -1 ? 'home' : raw.lastView;
        out.lastMonth = isMonthKey(raw.lastMonth)
            ? raw.lastMonth
            : (core.todayIso(now) ? core.todayIso(now).slice(0, 7) : '');
        out.sort = SETTING_SORTS.indexOf(raw.sort) === -1 ? 'newest' : raw.sort;
        return out;
    }

    function emptyBudgetValue() {
        return {
            version: SCHEMA_VERSION,
            budgets: []
        };
    }

    function normalizeBudgetValue(raw) {
        var source = Array.isArray(raw)
            ? raw
            : (isPlainObject(raw) && Array.isArray(raw.budgets) ? raw.budgets : []);
        return {
            version: SCHEMA_VERSION,
            budgets: core.normalizeBudgets(source)
        };
    }

    function emptyRecurringValue() {
        return {
            version: SCHEMA_VERSION,
            rules: []
        };
    }

    function normalizeRecurringValue(raw) {
        var source = Array.isArray(raw)
            ? raw
            : (isPlainObject(raw) && Array.isArray(raw.rules) ? raw.rules : []);
        return {
            version: SCHEMA_VERSION,
            rules: core.normalizeRecurringRules(source)
        };
    }

    function emptyPeopleValue() {
        return {
            version: SCHEMA_VERSION,
            people: []
        };
    }

    function normalizePeopleValue(raw) {
        var source = Array.isArray(raw)
            ? raw
            : (isPlainObject(raw) && Array.isArray(raw.people) ? raw.people : []);
        return {
            version: SCHEMA_VERSION,
            people: core.normalizePeople(source)
        };
    }

    function defaultCatalogValue() {
        var seed = core.defaultCatalog();
        return {
            version: SCHEMA_VERSION,
            categories: seed.categories || [],
            accounts: seed.accounts || []
        };
    }

    function normalizeCatalogValue(raw) {
        var source = isPlainObject(raw) ? raw : {};
        var categories = [];
        var accounts = [];
        var i;

        if (Array.isArray(source.categories)) {
            for (i = 0; i < source.categories.length; i++) {
                var category = core.normalizeCategory(source.categories[i]);
                if (category) categories.push(category);
            }
        }
        if (Array.isArray(source.accounts)) {
            for (i = 0; i < source.accounts.length; i++) {
                var account = core.normalizeAccount(source.accounts[i]);
                if (account) accounts.push(account);
            }
        }

        return {
            version: SCHEMA_VERSION,
            categories: categories,
            accounts: accounts
        };
    }

    function catalogById(catalog, kind, id) {
        if (!catalog || !Array.isArray(catalog[kind]) || !id) return null;
        for (var i = 0; i < catalog[kind].length; i++) {
            if (catalog[kind][i] && catalog[kind][i].id === id) return catalog[kind][i];
        }
        return null;
    }

    function findDefaultCategory(id) {
        var defaults = core.defaultCategories();
        for (var i = 0; i < defaults.length; i++) {
            if (defaults[i].id === id) return defaults[i];
        }
        return null;
    }

    function unspecifiedAccount() {
        return {
            id: UNSPECIFIED_ACCOUNT_ID,
            name: 'Unspecified',
            nameHi: '\u0905\u0928\u093F\u0930\u094D\u0926\u093F\u0937\u094D\u091F',
            accountType: 'other',
            institutionLabel: null,
            lastFour: null,
            currency: 'INR',
            openingBalanceMinor: null,
            isArchived: false,
            isDefault: false,
            createdAt: null,
            updatedAt: null
        };
    }

    function ensureCategoryInCatalog(catalog, id) {
        if (!catalog || !Array.isArray(catalog.categories) || !id) return false;
        if (catalogById(catalog, 'categories', id)) return false;
        var fallback = findDefaultCategory(id);
        if (!fallback) return false;
        catalog.categories.push(cloneJson(fallback));
        return true;
    }

    function ensureAccountInCatalog(catalog, id) {
        if (!catalog || !Array.isArray(catalog.accounts) || !id) return false;
        if (catalogById(catalog, 'accounts', id)) return false;
        if (id !== UNSPECIFIED_ACCOUNT_ID) return false;
        catalog.accounts.push(unspecifiedAccount());
        return true;
    }

    // ---------------------------------------------------------------------
    // IndexedDB primitives
    // ---------------------------------------------------------------------

    function mapIdbError(error, fallbackCode, fallbackMessage) {
        if (isStoreError(error)) return error;
        var name = error && error.name ? String(error.name) : '';
        if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
            return new StoreError(
                'QUOTA_EXCEEDED',
                'There is not enough storage space for this change',
                { reason: name }
            );
        }
        return new StoreError(
            fallbackCode || 'DB_WRITE_FAILED',
            fallbackMessage || 'The expense database could not be updated',
            { reason: name || String(error && error.message ? error.message : error) }
        );
    }

    function requestToPromise(request, code, message) {
        return new Promise(function (resolve, reject) {
            request.onsuccess = function () {
                resolve(request.result);
            };
            request.onerror = function () {
                reject(mapIdbError(request.error, code, message));
            };
        });
    }

    function transactionDone(tx, code, message) {
        return new Promise(function (resolve, reject) {
            tx.oncomplete = function () {
                resolve();
            };
            tx.onerror = function () {
                reject(mapIdbError(tx.error, code, message));
            };
            tx.onabort = function () {
                reject(mapIdbError(tx.error, code, message));
            };
        });
    }

    function createRepository(options) {
        var opts = isPlainObject(options) ? options : {};
        var idb = opts.idb || globalIndexedDB;
        var dbName = typeof opts.dbName === 'string' && opts.dbName ? opts.dbName : DEFAULT_DB_NAME;

        var state = {
            db: null,
            dbPromise: null,
            initPromise: null,
            ready: false,
            initError: null,
            locked: false,
            blockedError: null,
            monthEntries: [],
            monthCount: 0,
            totalCount: 0,
            cache: Object.create(null),
            monthChains: Object.create(null),
            writeChain: Promise.resolve(),
            revision: null,
            storeGeneration: null,
            fallbackLockToken: null,
            draftChain: null,
            budgetChain: null,
            recurringChain: null,
            peopleChain: null,
            catalog: null,
            settings: null,
            budgets: null,
            recurring: null,
            people: null
        };

        function currentTime() {
            var value = opts.now;
            if (typeof value === 'function') value = value();
            return nowMs(value);
        }

        function canWriteNow() {
            if (state.locked) return false;
            if (typeof opts.canWrite !== 'function') return true;
            try {
                return !!opts.canWrite();
            } catch (e) {
                return false;
            }
        }

        function blockStore(code, message, details) {
            if (!state.blockedError) {
                state.locked = true;
                state.blockedError = new StoreError(code, message, details);
                if (typeof opts.onLocked === 'function') {
                    try {
                        opts.onLocked(state.blockedError);
                    } catch (e) {
                        // A UI callback must never break storage state.
                    }
                }
            }
            return state.blockedError;
        }

        function lockedError(reason) {
            return blockStore(
                'VAULT_LOCKED',
                'Expense data is locked. Unlock the vault or start fresh.',
                reason ? { reason: String(reason) } : null
            );
        }

        function requireWritable() {
            return ensureReady().then(function () {
                if (!canWriteNow()) throw lockedError('Vault is read-only');
                return true;
            });
        }

        // -----------------------------------------------------------------
        // Database open and store access
        // -----------------------------------------------------------------

        function openDatabase() {
            if (state.db) return Promise.resolve(state.db);
            if (state.dbPromise) return state.dbPromise;
            if (!idb) {
                return Promise.reject(new StoreError(
                    'STORE_UNAVAILABLE',
                    'IndexedDB is not available on this device'
                ));
            }

            state.dbPromise = new Promise(function (resolve, reject) {
                var request;
                try {
                    request = idb.open(dbName, DB_VERSION);
                } catch (e) {
                    reject(mapIdbError(e, 'DB_OPEN_FAILED', 'The expense database could not be opened'));
                    return;
                }

                request.onupgradeneeded = function () {
                    var db = request.result;
                    if (!db.objectStoreNames.contains(STORE_META)) {
                        db.createObjectStore(STORE_META, { keyPath: 'k' });
                    }
                    if (!db.objectStoreNames.contains(STORE_MONTHS)) {
                        db.createObjectStore(STORE_MONTHS, { keyPath: 'm' });
                    }
                    var drafts;
                    if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
                        drafts = db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
                    } else {
                        drafts = request.transaction.objectStore(STORE_DRAFTS);
                    }
                    if (drafts && !drafts.indexNames.contains('status')) {
                        drafts.createIndex('status', 'status', { unique: false });
                    }
                };
                request.onsuccess = function () {
                    state.db = request.result;
                    state.db.onversionchange = function () {
                        try {
                            state.db.close();
                        } catch (e) {
                            // Ignore close failures during an upgrade.
                        }
                        state.db = null;
                        state.dbPromise = null;
                    };
                    resolve(state.db);
                };
                request.onerror = function () {
                    reject(mapIdbError(request.error, 'DB_OPEN_FAILED', 'The expense database could not be opened'));
                };
                request.onblocked = function () {
                    reject(new StoreError(
                        'DB_BLOCKED',
                        'Close other app windows before opening the expense database'
                    ));
                };
            }).then(function (db) {
                state.dbPromise = null;
                return db;
            }, function (error) {
                state.dbPromise = null;
                throw error;
            });

            return state.dbPromise;
        }

        function getObjectStore(name, mode) {
            return state.db.transaction(name, mode || 'readonly').objectStore(name);
        }

        function idbGet(name, key) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readonly');
                return requestToPromise(tx.objectStore(name).get(key), 'DB_READ_FAILED', 'The expense database could not be read');
            });
        }

        function idbGetAll(name) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readonly');
                var store = tx.objectStore(name);
                if (typeof store.getAll === 'function') {
                    return requestToPromise(store.getAll(), 'DB_READ_FAILED', 'The expense database could not be read');
                }
                return new Promise(function (resolve, reject) {
                    var out = [];
                    var request = store.openCursor();
                    request.onsuccess = function () {
                        var cursor = request.result;
                        if (!cursor) {
                            resolve(out);
                            return;
                        }
                        out.push(cursor.value);
                        cursor.continue();
                    };
                    request.onerror = function () {
                        reject(mapIdbError(request.error, 'DB_READ_FAILED', 'The expense database could not be read'));
                    };
                });
            });
        }

        function idbWriteOperation(name, operation) {
            return openDatabase().then(function () {
                var lockToken = state.fallbackLockToken;
                var names = lockToken && name !== STORE_META
                    ? [name, STORE_META]
                    : [name];
                var tx = state.db.transaction(names, 'readwrite');
                var done = transactionDone(
                    tx,
                    'DB_WRITE_FAILED',
                    'The expense database could not be updated'
                );
                var lostLock = false;
                var operationError = null;

                function perform() {
                    try {
                        operation(tx.objectStore(name));
                    } catch (error) {
                        operationError = error;
                        try { tx.abort(); } catch (e) {}
                    }
                }

                if (!lockToken) {
                    perform();
                } else {
                    var lockStore = tx.objectStore(STORE_META);
                    var request = lockStore.get(FALLBACK_LOCK_KEY);
                    request.onsuccess = function () {
                        var lease = request.result;
                        if (!lease || lease.owner !== lockToken) {
                            lostLock = true;
                            try { tx.abort(); } catch (e) {}
                            return;
                        }
                        lease.expiresAt = Date.now() + FALLBACK_LOCK_LEASE_MS;
                        lockStore.put(lease);
                        perform();
                    };
                }

                return done.then(function (result) {
                    notifyChanged(name);
                    return result;
                }, function (error) {
                    if (lostLock) {
                        throw new StoreError(
                            'DB_LOCK_LOST',
                            'The expense database lock expired before this change could be saved'
                        );
                    }
                    if (operationError) {
                        throw mapIdbError(
                            operationError,
                            'DB_WRITE_FAILED',
                            'The expense database could not be updated'
                        );
                    }
                    throw error;
                });
            });
        }

        function idbPut(name, value) {
            return idbWriteOperation(name, function (store) {
                store.put(value);
            });
        }

        function idbDelete(name, key) {
            return idbWriteOperation(name, function (store) {
                store.delete(key);
            });
        }

        function idbClear(name) {
            return idbWriteOperation(name, function (store) {
                store.clear();
            });
        }

        function notifyChanged(name) {
            if (name === STORE_DRAFTS || typeof opts.onChange !== 'function') return;
            try { opts.onChange(name); } catch (e) {}
        }

        function idbCountIndex(name, indexName, key) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readonly');
                return requestToPromise(
                    tx.objectStore(name).index(indexName).count(key),
                    'DB_READ_FAILED',
                    'The expense database could not be read'
                );
            });
        }

        // -----------------------------------------------------------------
        // Encryption boundary
        // -----------------------------------------------------------------

        function encryptJson(value) {
            if (state.locked) return Promise.reject(state.blockedError || lockedError());
            if (typeof opts.encrypt !== 'function') {
                return Promise.reject(new StoreError(
                    'ENCRYPTION_UNAVAILABLE',
                    'Encryption is not available on this device'
                ));
            }

            return Promise.resolve().then(function () {
                return opts.encrypt(JSON.stringify(value));
            }).then(function (encrypted) {
                if (typeof encrypted !== 'string' || !encrypted) {
                    throw new StoreError(
                        'ENCRYPTION_UNAVAILABLE',
                        'Encryption is not available on this device'
                    );
                }
                return encrypted;
            }, function (error) {
                if (isStoreError(error)) throw error;
                throw new StoreError(
                    'ENCRYPTION_UNAVAILABLE',
                    'Encryption is not available on this device',
                    { reason: String(error && error.message ? error.message : error) }
                );
            });
        }

        function decryptJson(raw) {
            if (typeof opts.decrypt !== 'function') {
                return Promise.reject(new StoreError(
                    'ENCRYPTION_UNAVAILABLE',
                    'Encryption is not available on this device'
                ));
            }
            return Promise.resolve().then(function () {
                return opts.decrypt(raw);
            }).then(function (value) {
                if (typeof value === 'string') {
                    try {
                        return JSON.parse(value);
                    } catch (e) {
                        throw new StoreError('CORRUPT_DATA', 'Encrypted expense data is not readable');
                    }
                }
                return value;
            });
        }

        // -----------------------------------------------------------------
        // Lifecycle
        // -----------------------------------------------------------------

        function init() {
            if (state.ready) return Promise.resolve();
            if (state.initPromise) return state.initPromise;

            state.initPromise = doInit().then(function () {
                state.ready = true;
                state.initPromise = null;
            }, function (error) {
                state.initError = error;
                state.initPromise = null;
                throw error;
            });
            return state.initPromise;
        }

        function doInit() {
            return openDatabase().then(function () {
                return idbGet(STORE_META, 'schema');
            }).then(function (schema) {
                var version = schema && schema.version != null ? Number(schema.version) : 0;
                if (!isFinite(version)) version = 0;
                if (version > SCHEMA_VERSION) {
                    blockStore(
                        'SCHEMA_UNSUPPORTED',
                        'Expense data was created by a newer app version',
                        { version: version, supported: SCHEMA_VERSION }
                    );
                    return null;
                }
                if (!schema && canWriteNow()) {
                    return idbPut(STORE_META, {
                        k: 'schema',
                        version: SCHEMA_VERSION,
                        createdAt: new Date(currentTime()).toISOString(),
                        appVersion: typeof opts.appVersion === 'string' ? opts.appVersion : ''
                    });
                }
                return null;
            }).then(function () {
                if (!canWriteNow()) {
                    lockedError('Vault is read-only');
                    return refreshMonthMeta();
                }
                if (state.locked) return null;
                return readMetaJson('catalog').then(function (payload) {
                    if (payload != null) {
                        if (!isPlainObject(payload)) {
                            blockStore('CORRUPT_DATA', 'Expense catalog has an invalid payload');
                            return null;
                        }
                        state.catalog = normalizeCatalogValue(payload);
                    }
                    return null;
                }, function (error) {
                    if (state.locked) return null;
                    throw error;
                });
            }).then(function () {
                if (state.locked) return null;
                return readMetaJson('settings').then(function (payload) {
                    if (payload != null) {
                        if (!isPlainObject(payload)) {
                            blockStore('CORRUPT_DATA', 'Expense settings have an invalid payload');
                            return null;
                        }
                        state.settings = normalizeSettings(payload, currentTime());
                    }
                    return null;
                }, function (error) {
                    if (state.locked) return null;
                    throw error;
                });
            }).then(function () {
                return readStoreGeneration().then(function (generation) {
                    state.storeGeneration = generation;
                    return refreshMonthMeta();
                });
            }).then(function (entries) {
                if (state.locked) return null;
                if (!canWriteNow()) {
                    lockedError('Vault is read-only');
                    return null;
                }
                if (!entries.length) return null;
                // A single decrypt proves that the current vault key can read
                // existing expense data before any write is attempted.
                return loadMonthInternal(entries[0].m).then(function () {
                    return null;
                }, function (error) {
                    if (!state.locked) lockedError(error && error.message);
                    return null;
                });
            });
        }

        function ensureReady() {
            return init().then(function () {
                if (state.locked) {
                    throw state.blockedError || lockedError('Store is locked');
                }
                return true;
            });
        }

        function isLocked() {
            return state.locked;
        }

        // -----------------------------------------------------------------
        // Month metadata and write serialization
        // -----------------------------------------------------------------

        function monthEntryCount(entry) {
            var count = entry && entry.count != null ? Number(entry.count) : 0;
            return isFinite(count) && count > 0 ? Math.floor(count) : 0;
        }

        function refreshMonthMeta() {
            return idbGetAll(STORE_MONTHS).then(function (entries) {
                var valid = [];
                var total = 0;
                for (var i = 0; i < entries.length; i++) {
                    var entry = entries[i];
                    if (!entry || !isMonthKey(entry.m)) continue;
                    valid.push(entry);
                    total += monthEntryCount(entry);
                }
                valid.sort(function (a, b) {
                    return compareText(b.m, a.m);
                });
                state.monthEntries = valid;
                state.monthCount = valid.length;
                state.totalCount = total;
                return valid;
            });
        }

        function waitMonthWrite(month) {
            var chain = state.monthChains[month];
            if (!chain) return Promise.resolve();
            return chain.then(function () {
                return waitMonthWrite(month);
            });
        }

        function runChained(months, task) {
            var unique = [];
            var i;
            for (i = 0; i < months.length; i++) {
                if (isMonthKey(months[i]) && unique.indexOf(months[i]) === -1) {
                    unique.push(months[i]);
                }
            }

            var waits = [];
            for (i = 0; i < unique.length; i++) {
                waits.push(state.monthChains[unique[i]] || Promise.resolve());
            }

            var previous = waits.length ? Promise.all(waits) : Promise.resolve();
            var next = previous.then(function () {
                return task();
            });
            var tail = next.then(function () { return null; }, function () { return null; });

            for (i = 0; i < unique.length; i++) {
                state.monthChains[unique[i]] = tail;
            }
            tail.then(function () {
                for (var j = 0; j < unique.length; j++) {
                    if (state.monthChains[unique[j]] === tail) {
                        delete state.monthChains[unique[j]];
                    }
                }
            });

            return next;
        }

        function waitDraftWrite() {
            var chain = state.draftChain;
            if (!chain) return Promise.resolve();
            return chain.then(function () {
                return waitDraftWrite();
            });
        }

        function runDraftTask(task) {
            var previous = state.draftChain || Promise.resolve();
            var next = previous.then(function () {
                return task();
            });
            var tail = next.then(function () { return null; }, function () { return null; });
            state.draftChain = tail;
            tail.then(function () {
                if (state.draftChain === tail) state.draftChain = null;
            });
            return next;
        }

        function invalidateRepositoryCache() {
            state.cache = Object.create(null);
            state.catalog = null;
            state.settings = null;
            state.budgets = null;
            state.recurring = null;
            state.people = null;
            return true;
        }

        function readRepositoryRevision() {
            return idbGet(STORE_META, REPOSITORY_REVISION_KEY).then(function (record) {
                if (!record) return 0;
                var revision = Number(record.revision);
                if (!isFinite(revision) || revision < 0 ||
                    Math.floor(revision) !== revision || revision > 9007199254740991) {
                    throw new StoreError('DB_CORRUPT', 'The expense store revision is invalid');
                }
                return revision;
            });
        }

        function readStoreGeneration() {
            return idbGet(STORE_META, STORE_GENERATION_KEY).then(function (record) {
                if (!record) return 0;
                var generation = Number(record.generation);
                if (!isFinite(generation) || generation < 0 ||
                    Math.floor(generation) !== generation || generation > 9007199254740991) {
                    throw new StoreError('DB_CORRUPT', 'The expense store generation is invalid');
                }
                return generation;
            });
        }

        function writeStoreGeneration(generation) {
            return idbPut(STORE_META, {
                k: STORE_GENERATION_KEY,
                generation: generation
            });
        }

        function advanceStoreGeneration() {
            return readStoreGeneration().then(function (generation) {
                var nextGeneration = generation + 1;
                if (!isFinite(nextGeneration) || nextGeneration > 9007199254740991) {
                    throw new StoreError(
                        'DB_LIMIT_REACHED',
                        'The expense store generation limit was reached'
                    );
                }
                return writeStoreGeneration(nextGeneration).then(function () {
                    state.storeGeneration = nextGeneration;
                    return nextGeneration;
                });
            });
        }

        function writeRepositoryRevision(revision) {
            return idbPut(STORE_META, {
                k: REPOSITORY_REVISION_KEY,
                revision: revision
            });
        }

        function sharedLockManager() {
            if (opts.locks !== undefined) return opts.locks;
            if (typeof navigator !== 'undefined' && navigator.locks) {
                return navigator.locks;
            }
            return null;
        }

        function executeWithRepositoryRevision(task, lockOptions) {
            return readRepositoryRevision().then(function (revision) {
                return readStoreGeneration().then(function (storeGeneration) {
                    if (state.revision !== revision ||
                        state.storeGeneration !== storeGeneration) {
                        state.storeGeneration = storeGeneration;
                        return invalidateRepositoryCache();
                    }
                    state.storeGeneration = storeGeneration;
                    return false;
                }).then(function (stale) {
                    if (stale) {
                        return refreshMonthMeta().then(function () {
                            state.revision = revision;
                            return runTaskWithRevision(task, revision, lockOptions);
                        });
                    }
                    return runTaskWithRevision(task, revision, lockOptions);
                });
            });
        }

        function tryAcquireFallbackLock(token) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(STORE_META, 'readwrite');
                var done = transactionDone(
                    tx,
                    'DB_LOCK_FAILED',
                    'Could not coordinate access to the expense database'
                );
                var acquired = false;
                var store = tx.objectStore(STORE_META);
                var request = store.get(FALLBACK_LOCK_KEY);
                request.onsuccess = function () {
                    var lease = request.result;
                    var now = Date.now();
                    if (!lease || !lease.owner ||
                        !isFinite(Number(lease.expiresAt)) ||
                        Number(lease.expiresAt) <= now) {
                        acquired = true;
                        store.put({
                            k: FALLBACK_LOCK_KEY,
                            owner: token,
                            expiresAt: now + FALLBACK_LOCK_LEASE_MS
                        });
                    }
                };
                return done.then(function () {
                    return acquired;
                });
            });
        }

        function acquireFallbackLock(token) {
            function attempt() {
                return tryAcquireFallbackLock(token).then(function (acquired) {
                    if (acquired) return true;
                    return new Promise(function (resolve) {
                        setTimeout(resolve, FALLBACK_LOCK_RETRY_MS);
                    }).then(attempt);
                });
            }
            return attempt();
        }

        function renewFallbackLock(token) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(STORE_META, 'readwrite');
                var done = transactionDone(
                    tx,
                    'DB_LOCK_FAILED',
                    'Could not renew access to the expense database'
                );
                var renewed = false;
                var store = tx.objectStore(STORE_META);
                var request = store.get(FALLBACK_LOCK_KEY);
                request.onsuccess = function () {
                    var lease = request.result;
                    if (!lease || lease.owner !== token) return;
                    lease.expiresAt = Date.now() + FALLBACK_LOCK_LEASE_MS;
                    renewed = true;
                    store.put(lease);
                };
                return done.then(function () {
                    return renewed;
                });
            });
        }

        function releaseFallbackLock(token) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(STORE_META, 'readwrite');
                var done = transactionDone(
                    tx,
                    'DB_LOCK_FAILED',
                    'Could not release access to the expense database'
                );
                var released = false;
                var store = tx.objectStore(STORE_META);
                var request = store.get(FALLBACK_LOCK_KEY);
                request.onsuccess = function () {
                    var lease = request.result;
                    if (!lease || lease.owner !== token) return;
                    released = true;
                    store.delete(FALLBACK_LOCK_KEY);
                };
                return done.then(function () {
                    return released;
                });
            });
        }

        function runWithFallbackDatabaseLock(task, lockOptions) {
            var token = 'exp-lock-' + Date.now().toString(36) + '-' +
                Math.random().toString(36).slice(2);
            var heartbeat = null;
            return acquireFallbackLock(token).then(function () {
                state.fallbackLockToken = token;
                heartbeat = setInterval(function () {
                    renewFallbackLock(token).catch(function () {
                        // The operation checks its fencing token before each write.
                    });
                }, Math.floor(FALLBACK_LOCK_LEASE_MS / 3));

                return executeWithRepositoryRevision(task, lockOptions).then(function (result) {
                    return renewFallbackLock(token).then(function (held) {
                        if (!held) {
                            throw new StoreError(
                                'DB_LOCK_LOST',
                                'Access to the expense database changed before the operation finished'
                            );
                        }
                        return result;
                    });
                }).then(function (result) {
                    clearInterval(heartbeat);
                    heartbeat = null;
                    state.fallbackLockToken = null;
                    return releaseFallbackLock(token).then(function () {
                        return result;
                    }, function () {
                        // The lease expires automatically if its release cannot be recorded.
                        return result;
                    });
                }, function (error) {
                    if (heartbeat != null) clearInterval(heartbeat);
                    state.fallbackLockToken = null;
                    return releaseFallbackLock(token).then(function () {
                        throw error;
                    }, function () {
                        throw error;
                    });
                });
            });
        }

        function runWithSharedDatabaseLock(task, lockOptions) {
            lockOptions = lockOptions || {};
            var manager = sharedLockManager();
            if (!manager || typeof manager.request !== 'function') {
                // IndexedDB serializes read-write transactions across tabs. The
                // persisted lease below extends that coordination across the
                // multiple transactions used by a repository operation.
                return runWithFallbackDatabaseLock(task, lockOptions);
            }

            return Promise.resolve().then(function () {
                return manager.request(
                    'ic-expense-store:' + dbName,
                    { mode: lockOptions.mode === 'shared' ? 'shared' : 'exclusive' },
                    function () {
                        return executeWithRepositoryRevision(task, lockOptions);
                    }
                );
            });
        }

        function runTaskWithRevision(task, revision, lockOptions) {
            if (lockOptions.bumpRevision === false) {
                state.revision = revision;
                return task();
            }

            var nextRevision = revision + 1;
            if (!isFinite(nextRevision) || nextRevision > 9007199254740991) {
                return Promise.reject(new StoreError(
                    'DB_LIMIT_REACHED',
                    'The expense store revision limit was reached'
                ));
            }
            return writeRepositoryRevision(nextRevision).then(function () {
                state.revision = nextRevision;
                return task();
            });
        }

        function serializeRead(method, transform) {
            return function () {
                var args = arguments;
                var previousWrites = state.writeChain || Promise.resolve();
                return previousWrites.then(function () {
                    return ensureReady();
                }).then(function () {
                    return runWithSharedDatabaseLock(function () {
                        return Promise.resolve(method.apply(null, args)).then(function (result) {
                            return typeof transform === 'function' ? transform(result) : result;
                        });
                    }, { bumpRevision: false, mode: 'shared' });
                });
            };
        }

        function serializeWrite(method, lockOptions) {
            lockOptions = lockOptions || {};
            return function () {
                var args = arguments;
                var previous = state.writeChain || Promise.resolve();
                var next = previous.then(function () {
                    return runWithSharedDatabaseLock(function () {
                        return method.apply(null, args);
                    }, lockOptions);
                }, function () {
                    return runWithSharedDatabaseLock(function () {
                        return method.apply(null, args);
                    }, lockOptions);
                });
                state.writeChain = next.then(function () {
                    return null;
                }, function () {
                    return null;
                });
                return next;
            };
        }

        function hasPendingWrites() {
            return Object.keys(state.monthChains).length > 0 || !!state.draftChain;
        }

        function flush() {
            var waits = [];
            var keys = Object.keys(state.monthChains);
            var i;
            for (i = 0; i < keys.length; i++) {
                waits.push(state.monthChains[keys[i]]);
            }
            if (state.draftChain) waits.push(state.draftChain);
            if (!waits.length) return Promise.resolve();

            return Promise.all(waits).then(function () {
                if (hasPendingWrites()) return flush();
                return null;
            });
        }

        // -----------------------------------------------------------------
        // Encrypted month blobs
        // -----------------------------------------------------------------

        function cleanRecords(list) {
            var out = [];
            var index = Object.create(null);
            for (var i = 0; i < list.length; i++) {
                var record = list[i];
                if (!isPlainObject(record)) continue;
                var id = cleanId(record.id);
                if (!id) continue;
                if (!hasOwn(index, id)) {
                    index[id] = out.length;
                    out.push(record);
                    continue;
                }
                var existing = out[index[id]];
                if (parseIsoMs(record.updatedAt) > parseIsoMs(existing.updatedAt)) {
                    out[index[id]] = record;
                }
            }
            return out;
        }

        function monthDecryptFailure(error) {
            if (isStoreError(error) && error.code === 'ENCRYPTION_UNAVAILABLE') return error;
            if (isStoreError(error) && error.code === 'STORE_UNAVAILABLE') return error;
            return lockedError(error && error.message ? error.message : 'Decryption failed');
        }

        function loadMonthInternal(month) {
            if (!isMonthKey(month)) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Month must be YYYY-MM'));
            }
            if (hasOwn(state.cache, month)) {
                return Promise.resolve(state.cache[month].slice());
            }

            return idbGet(STORE_MONTHS, month).then(function (entry) {
                if (!entry) {
                    state.cache[month] = [];
                    return [];
                }
                if (typeof entry.enc !== 'string' || !entry.enc) {
                    throw blockStore('CORRUPT_DATA', 'An expense month is not readable');
                }
                return decryptJson(entry.enc).then(function (payload) {
                    if (!isPlainObject(payload) || !Array.isArray(payload.records)) {
                        throw blockStore('CORRUPT_DATA', 'An expense month has an invalid payload');
                    }
                    var version = payload.schemaVersion == null ? MONTH_BLOB_VERSION : Number(payload.schemaVersion);
                    if (!isFinite(version) || version > MONTH_BLOB_VERSION) {
                        throw blockStore(
                            'SCHEMA_UNSUPPORTED',
                            'Expense data was created by a newer app version',
                            { month: month, version: payload.schemaVersion }
                        );
                    }
                    var records = cleanRecords(payload.records);
                    state.cache[month] = records;
                    return records.slice();
                }, function (error) {
                    throw monthDecryptFailure(error);
                });
            });
        }

        function persistMonth(month, records) {
            if (!records || !records.length) {
                return idbDelete(STORE_MONTHS, month).then(function () {
                    delete state.cache[month];
                    return { warning: null, count: 0, deleted: true };
                });
            }

            var payload = {
                schemaVersion: MONTH_BLOB_VERSION,
                month: month,
                records: records
            };
            var json;
            try {
                json = JSON.stringify(payload);
            } catch (e) {
                return Promise.reject(new StoreError(
                    'INVALID_INPUT',
                    'Expense records could not be serialized'
                ));
            }

            var plainWarning = json.length > MONTH_BLOB_WARN_BYTES;

            return encryptJson(payload).then(function (encrypted) {
                var warning = null;
                if (plainWarning || encrypted.length > MONTH_BLOB_WARN_BYTES) {
                    warning = {
                        code: 'MONTH_TOO_LARGE',
                        message: 'This month is above 5 MB. Export a backup and archive old records.'
                    };
                }
                return idbPut(STORE_MONTHS, {
                    m: month,
                    v: MONTH_BLOB_VERSION,
                    enc: encrypted,
                    updatedAt: currentTime(),
                    count: records.length
                }).then(function () {
                    state.cache[month] = records.slice();
                    return { warning: warning, count: records.length, deleted: false };
                });
            });
        }

        function writeMonthBlob(month, records) {
            return persistMonth(month, records).then(function (result) {
                return refreshMonthMeta().then(function () {
                    return result;
                });
            });
        }

        function encodeAtomicExpenseChanges(monthChanges, metaValues) {
            var encodedMonths = [];
            var encodedMeta = [];
            return sequence(monthChanges || [], function (change) {
                var month = change && change.month;
                var records = change && Array.isArray(change.records) ? change.records : [];
                if (!isMonthKey(month)) {
                    throw new StoreError('INVALID_INPUT', 'Atomic expense change has an invalid month');
                }
                if (!records.length) {
                    encodedMonths.push({
                        month: month,
                        record: null,
                        records: [],
                        warning: null
                    });
                    return null;
                }

                var payload = {
                    schemaVersion: MONTH_BLOB_VERSION,
                    month: month,
                    records: records
                };
                var serialized;
                try {
                    serialized = JSON.stringify(payload);
                } catch (error) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Expense records could not be serialized'
                    );
                }
                var oversized = serialized.length > MONTH_BLOB_WARN_BYTES;
                return encryptJson(payload).then(function (encrypted) {
                    var warning = oversized || encrypted.length > MONTH_BLOB_WARN_BYTES
                        ? {
                            code: 'MONTH_TOO_LARGE',
                            message: 'This month is above 5 MB. Export a backup and archive old records.'
                        }
                        : null;
                    encodedMonths.push({
                        month: month,
                        record: {
                            m: month,
                            v: MONTH_BLOB_VERSION,
                            enc: encrypted,
                            updatedAt: currentTime(),
                            count: records.length
                        },
                        records: records.slice(),
                        warning: warning
                    });
                });
            }).then(function () {
                return sequence(metaValues || [], function (entry) {
                    if (!entry || typeof entry.key !== 'string' || !entry.key) {
                        throw new StoreError(
                            'INVALID_INPUT',
                            'Atomic expense metadata has an invalid key'
                        );
                    }
                    return encryptJson(entry.value).then(function (encrypted) {
                        encodedMeta.push({
                            k: entry.key,
                            enc: encrypted,
                            updatedAt: currentTime()
                        });
                    });
                });
            }).then(function () {
                return {
                    months: encodedMonths,
                    meta: encodedMeta
                };
            });
        }

        function commitAtomicExpenseChanges(encoded, options) {
            options = options || {};
            return openDatabase().then(function () {
                var tx = state.db.transaction([STORE_MONTHS, STORE_META], 'readwrite');
                var done = transactionDone(
                    tx,
                    'DB_WRITE_FAILED',
                    'The expense data could not be updated atomically'
                );
                var months = tx.objectStore(STORE_MONTHS);
                var meta = tx.objectStore(STORE_META);
                var token = state.fallbackLockToken;
                var advanceGeneration = options.advanceGeneration === true;
                var lockLost = false;
                var commitError = null;
                var loaded = 0;
                var requiredReads = (token ? 1 : 0) + (advanceGeneration ? 1 : 0);
                var lease = null;
                var currentGeneration = 0;
                var nextGeneration = null;

                function abortWith(error, lost) {
                    commitError = error;
                    lockLost = !!lost;
                    try { tx.abort(); } catch (e) {}
                }

                function commit() {
                    if (token && (!lease || lease.owner !== token)) {
                        abortWith(new StoreError(
                            'DB_LOCK_LOST',
                            'The expense database lock changed before the atomic update could be saved'
                        ), true);
                        return;
                    }
                    if (advanceGeneration) {
                        if (!isFinite(currentGeneration) || currentGeneration < 0 ||
                            Math.floor(currentGeneration) !== currentGeneration ||
                            currentGeneration >= 9007199254740991) {
                            abortWith(new StoreError(
                                'DB_CORRUPT',
                                'The expense store generation is invalid'
                            ));
                            return;
                        }
                        nextGeneration = currentGeneration + 1;
                    }

                    try {
                        if (lease) {
                            lease.expiresAt = Date.now() + FALLBACK_LOCK_LEASE_MS;
                            meta.put(lease);
                        }
                        if (advanceGeneration) {
                            meta.put({
                                k: STORE_GENERATION_KEY,
                                generation: nextGeneration
                            });
                        }
                        for (var i = 0; i < encoded.months.length; i++) {
                            var change = encoded.months[i];
                            if (change.record) months.put(change.record);
                            else months.delete(change.month);
                        }
                        for (var j = 0; j < encoded.meta.length; j++) {
                            meta.put(encoded.meta[j]);
                        }
                    } catch (error) {
                        abortWith(error);
                    }
                }

                function onLoaded() {
                    loaded += 1;
                    if (loaded === requiredReads) commit();
                }

                if (token) {
                    var lockRequest = meta.get(FALLBACK_LOCK_KEY);
                    lockRequest.onsuccess = function () {
                        lease = lockRequest.result || null;
                        onLoaded();
                    };
                }
                if (advanceGeneration) {
                    var generationRequest = meta.get(STORE_GENERATION_KEY);
                    generationRequest.onsuccess = function () {
                        var record = generationRequest.result;
                        currentGeneration = record ? Number(record.generation) : 0;
                        onLoaded();
                    };
                }
                if (!requiredReads) commit();

                return done.then(function () {
                    for (var i = 0; i < encoded.months.length; i++) {
                        var change = encoded.months[i];
                        if (change.record) state.cache[change.month] = change.records.slice();
                        else delete state.cache[change.month];
                    }
                    if (advanceGeneration) state.storeGeneration = nextGeneration;
                    if (encoded.months.length) notifyChanged(STORE_MONTHS);
                    if (encoded.meta.length || advanceGeneration) notifyChanged(STORE_META);
                    var warnings = [];
                    for (var j = 0; j < encoded.months.length; j++) {
                        if (encoded.months[j].warning) warnings.push(encoded.months[j].warning);
                    }
                    return {
                        generation: nextGeneration,
                        warnings: warnings
                    };
                }, function (error) {
                    if (lockLost) throw commitError;
                    if (commitError) throw commitError;
                    throw error;
                });
            });
        }

        function persistAtomicExpenseChanges(monthChanges, metaValues, options) {
            return encodeAtomicExpenseChanges(monthChanges, metaValues).then(function (encoded) {
                return commitAtomicExpenseChanges(encoded, options);
            });
        }

        // -----------------------------------------------------------------
        // Metadata blobs (catalog and settings)
        // -----------------------------------------------------------------

        function metaFailure(error) {
            if (isStoreError(error) && error.code === 'ENCRYPTION_UNAVAILABLE') return error;
            if (isStoreError(error) && error.code === 'STORE_UNAVAILABLE') return error;
            return lockedError(error && error.message ? error.message : 'Decryption failed');
        }

        function readMetaJson(key) {
            return idbGet(STORE_META, key).then(function (record) {
                if (!record) return null;
                if (typeof record.enc !== 'string' || !record.enc) {
                    throw blockStore('CORRUPT_DATA', 'Expense metadata is not readable');
                }
                return decryptJson(record.enc).then(function (value) {
                    return value;
                }, function (error) {
                    throw metaFailure(error);
                });
            });
        }

        function writeMetaJson(key, value) {
            return encryptJson(value).then(function (encrypted) {
                return idbPut(STORE_META, {
                    k: key,
                    enc: encrypted,
                    updatedAt: currentTime()
                });
            });
        }

        function loadCatalog() {
            if (state.catalog) return Promise.resolve(state.catalog);
            return readMetaJson('catalog').then(function (payload) {
                if (payload == null) {
                    var seed = defaultCatalogValue();
                    state.catalog = seed;
                    return seed;
                }
                var catalog = normalizeCatalogValue(payload);
                state.catalog = catalog;
                return catalog;
            });
        }

        function getCatalog() {
            return ensureReady().then(function () {
                return loadCatalog();
            }).then(function (catalog) {
                return cloneJson(catalog);
            });
        }

        function saveCatalog(catalog) {
            return requireWritable().then(function () {
                if (!isPlainObject(catalog)) {
                    throw new StoreError('INVALID_INPUT', 'Catalog must be an object');
                }
                var normalized = normalizeCatalogValue(catalog);
                return writeMetaJson('catalog', normalized).then(function () {
                    state.catalog = normalized;
                    return cloneJson(normalized);
                });
            });
        }

        function loadSettings() {
            if (state.settings) return Promise.resolve(state.settings);
            return readMetaJson('settings').then(function (payload) {
                if (payload == null) {
                    var seed = defaultSettings(currentTime());
                    state.settings = seed;
                    return seed;
                }
                var settings = normalizeSettings(payload, currentTime());
                state.settings = settings;
                return settings;
            });
        }

        function getSettings() {
            return ensureReady().then(function () {
                return loadSettings();
            }).then(function (settings) {
                return cloneJson(settings);
            });
        }

        function saveSettings(patch) {
            return requireWritable().then(function () {
                if (patch != null && !isPlainObject(patch)) {
                    throw new StoreError('INVALID_INPUT', 'Settings patch must be an object');
                }
                return loadSettings().then(function (current) {
                    var merged = cloneJson(current) || defaultSettings(currentTime());
                    if (isPlainObject(patch)) {
                        for (var key in patch) {
                            if (hasOwn(patch, key) && key !== 'version' && isSafeKey(key)) {
                                merged[key] = cloneJson(patch[key]);
                            }
                        }
                    }
                    var normalized = normalizeSettings(merged, currentTime());
                    return writeMetaJson('settings', normalized).then(function () {
                        state.settings = normalized;
                        return cloneJson(normalized);
                    });
                });
            });
        }

        function loadBudgets() {
            if (state.budgets) return Promise.resolve(state.budgets);
            return readMetaJson(BUDGETS_META_KEY).then(function (payload) {
                var value = normalizeBudgetValue(payload);
                state.budgets = value;
                return value;
            });
        }

        function getBudgets() {
            return ensureReady().then(function () {
                return loadBudgets();
            }).then(function (value) {
                return cloneJson(value.budgets);
            });
        }

        function queueBudgetTask(task) {
            var run = function () {
                return requireWritable().then(function () {
                    return loadBudgets();
                }).then(task);
            };
            var next = (state.budgetChain || Promise.resolve()).then(run, run);
            state.budgetChain = next.then(function () {
                return null;
            }, function () {
                return null;
            });
            return next;
        }

        function saveBudget(budget) {
            return queueBudgetTask(function (current) {
                var normalized = core.normalizeBudget(budget, currentTime());
                if (!normalized) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Budget details are invalid',
                        { reason: 'BUDGET_INVALID' }
                    );
                }
                var list = current.budgets.slice();
                var index = -1;
                for (var i = 0; i < list.length; i++) {
                    if (list[i].id === normalized.id) {
                        index = i;
                        break;
                    }
                }
                if (index === -1 && list.length >= (core.BUDGET_MAX_BUDGETS || 100)) {
                    throw new StoreError(
                        'LIMIT_REACHED',
                        'The budget limit is reached',
                        { limit: core.BUDGET_MAX_BUDGETS || 100 }
                    );
                }
                normalized.updatedAt = new Date(currentTime()).toISOString();
                normalized.createdAt = normalized.createdAt || normalized.updatedAt;
                if (index === -1) list.push(normalized);
                else list[index] = normalized;
                var payload = {
                    version: SCHEMA_VERSION,
                    budgets: list
                };
                return writeMetaJson(BUDGETS_META_KEY, payload).then(function () {
                    state.budgets = payload;
                    return cloneJson(normalized);
                });
            });
        }

        function deleteBudget(id) {
            var budgetId = cleanId(id);
            if (!budgetId) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Budget id is required'));
            }
            return queueBudgetTask(function (current) {
                var list = [];
                var removed = false;
                for (var i = 0; i < current.budgets.length; i++) {
                    if (current.budgets[i].id === budgetId) {
                        removed = true;
                        continue;
                    }
                    list.push(current.budgets[i]);
                }
                if (!removed) return false;
                var payload = {
                    version: SCHEMA_VERSION,
                    budgets: list
                };
                return writeMetaJson(BUDGETS_META_KEY, payload).then(function () {
                    state.budgets = payload;
                    return true;
                });
            });
        }

        function loadRecurring() {
            if (state.recurring) return Promise.resolve(state.recurring);
            return readMetaJson(RECURRING_META_KEY).then(function (payload) {
                var value = normalizeRecurringValue(payload);
                state.recurring = value;
                return value;
            });
        }

        function loadPeople() {
            if (state.people) return Promise.resolve(state.people);
            return readMetaJson(PEOPLE_META_KEY).then(function (payload) {
                var value = normalizePeopleValue(payload);
                state.people = value;
                return value;
            });
        }

        function getRecurringRules() {
            return ensureReady().then(function () {
                return loadRecurring();
            }).then(function (value) {
                return cloneJson(value.rules);
            });
        }

        function queueRecurringTask(task) {
            var run = function () {
                return requireWritable().then(function () {
                    return loadRecurring();
                }).then(task);
            };
            var next = (state.recurringChain || Promise.resolve()).then(run, run);
            state.recurringChain = next.then(function () {
                return null;
            }, function () {
                return null;
            });
            return next;
        }

        function saveRecurringRule(rule) {
            return queueRecurringTask(function (current) {
                var validation = core.validateRecurringRule(rule, currentTime());
                if (!validation.ok) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Recurring rule details are invalid',
                        { reason: 'RECURRING_INVALID', errors: validation.errors }
                    );
                }
                var normalized = validation.out;
                var list = current.rules.slice();
                var index = -1;
                for (var i = 0; i < list.length; i++) {
                    if (list[i].id === normalized.id) {
                        index = i;
                        break;
                    }
                }
                if (index === -1 && list.length >= (core.RECURRING_MAX_RULES || 100)) {
                    throw new StoreError(
                        'LIMIT_REACHED',
                        'The recurring rule limit is reached',
                        { limit: core.RECURRING_MAX_RULES || 100 }
                    );
                }
                normalized.updatedAt = new Date(currentTime()).toISOString();
                if (index === -1) {
                    normalized.createdAt = normalized.createdAt || normalized.updatedAt;
                } else {
                    normalized.createdAt = normalized.createdAt ||
                        list[index].createdAt || normalized.updatedAt;
                    list[index] = normalized;
                }
                if (index === -1) list.push(normalized);
                var payload = {
                    version: SCHEMA_VERSION,
                    rules: list
                };
                return writeMetaJson(RECURRING_META_KEY, payload).then(function () {
                    state.recurring = payload;
                    return cloneJson(normalized);
                });
            });
        }

        function deleteRecurringRule(id) {
            var ruleId = cleanId(id);
            if (!ruleId) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Recurring rule id is required'));
            }
            return queueRecurringTask(function (current) {
                var list = [];
                var removed = false;
                for (var i = 0; i < current.rules.length; i++) {
                    if (current.rules[i].id === ruleId) {
                        removed = true;
                        continue;
                    }
                    list.push(current.rules[i]);
                }
                if (!removed) return false;
                var payload = {
                    version: SCHEMA_VERSION,
                    rules: list
                };
                return writeMetaJson(RECURRING_META_KEY, payload).then(function () {
                    state.recurring = payload;
                    return true;
                });
            });
        }

        function getPeople() {
            return ensureReady().then(function () {
                return loadPeople();
            }).then(function (value) {
                return cloneJson(value.people);
            });
        }

        function queuePeopleTask(task) {
            var run = function () {
                return requireWritable().then(function () {
                    return loadPeople();
                }).then(task);
            };
            var next = (state.peopleChain || Promise.resolve()).then(run, run);
            state.peopleChain = next.then(function () {
                return null;
            }, function () {
                return null;
            });
            return next;
        }

        function savePerson(person) {
            return queuePeopleTask(function (current) {
                var validation = core.validatePerson(person, currentTime(), {
                    people: current.people
                });
                if (!validation.ok) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Person details are invalid',
                        { reason: 'PERSON_INVALID', errors: validation.errors }
                    );
                }
                var normalized = validation.out;
                var list = current.people.slice();
                var index = -1;
                for (var i = 0; i < list.length; i++) {
                    if (list[i].id === normalized.id) {
                        index = i;
                        break;
                    }
                }
                if (index === -1 && list.length >= (core.PEOPLE_MAX_PEOPLE || 100)) {
                    throw new StoreError(
                        'LIMIT_REACHED',
                        'The people limit is reached',
                        { limit: core.PEOPLE_MAX_PEOPLE || 100 }
                    );
                }
                normalized.updatedAt = new Date(currentTime()).toISOString();
                if (index === -1) {
                    normalized.createdAt = normalized.createdAt || normalized.updatedAt;
                    list.push(normalized);
                } else {
                    normalized.createdAt = normalized.createdAt ||
                        list[index].createdAt || normalized.updatedAt;
                    list[index] = normalized;
                }
                var payload = {
                    version: SCHEMA_VERSION,
                    people: core.normalizePeople(list)
                };
                return writeMetaJson(PEOPLE_META_KEY, payload).then(function () {
                    state.people = payload;
                    return cloneJson(normalized);
                });
            });
        }

        function deletePerson(id) {
            var personId = cleanId(id);
            if (!personId) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Person id is required'));
            }
            return queuePeopleTask(function (current) {
                var list = [];
                var removed = false;
                for (var i = 0; i < current.people.length; i++) {
                    if (current.people[i].id === personId) {
                        removed = true;
                        continue;
                    }
                    list.push(current.people[i]);
                }
                if (!removed) return false;
                var payload = {
                    version: SCHEMA_VERSION,
                    people: list
                };
                return writeMetaJson(PEOPLE_META_KEY, payload).then(function () {
                    state.people = payload;
                    return true;
                });
            });
        }

        function listMonths() {
            return ensureReady().then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                var months = [];
                for (var i = 0; i < entries.length; i++) months.push(entries[i].m);
                return months;
            });
        }

        function monthCount() {
            return ensureReady().then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                return entries.length;
            });
        }

        // -----------------------------------------------------------------
        // Small sequencing helpers
        // -----------------------------------------------------------------

        function sequence(list, iterator) {
            var index = 0;
            function next() {
                if (index >= list.length) return Promise.resolve();
                var item = list[index];
                index += 1;
                return Promise.resolve(iterator(item)).then(next);
            }
            return next();
        }

        function indexOfRecord(list, id) {
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].id === id) return i;
            }
            return -1;
        }

        // -----------------------------------------------------------------
        // Month reads
        // -----------------------------------------------------------------

        function loadMonth(month) {
            if (!isMonthKey(month)) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Month must be YYYY-MM'));
            }
            return ensureReady().then(function () {
                return waitMonthWrite(month);
            }).then(function () {
                return loadMonthInternal(month);
            });
        }

        function cachedMonthForId(id) {
            var keys = Object.keys(state.cache);
            for (var i = 0; i < keys.length; i++) {
                if (indexOfRecord(state.cache[keys[i]], id) !== -1) return keys[i];
            }
            return null;
        }

        function decorateTransactionForRead(record) {
            if (!record) return null;
            var copy = cloneJson(record);
            if (state.storeGeneration != null) {
                try {
                    Object.defineProperty(copy, core.STORE_GENERATION_MARKER, {
                        value: state.storeGeneration,
                        configurable: true,
                        enumerable: false
                    });
                } catch (e) {
                    // A read without an optimistic token remains readable.
                }
            }
            return copy;
        }

        function decorateTransactionsForRead(records) {
            var list = Array.isArray(records) ? records : [];
            var out = [];
            for (var i = 0; i < list.length; i++) {
                out.push(decorateTransactionForRead(list[i]));
            }
            return out;
        }

        function findMonthForId(id) {
            var cached = cachedMonthForId(id);
            if (cached) return Promise.resolve(cached);

            return refreshMonthMeta().then(function (entries) {
                var index = 0;
                function next() {
                    if (index >= entries.length) return Promise.resolve(null);
                    var entry = entries[index];
                    index += 1;
                    if (hasOwn(state.cache, entry.m)) {
                        if (indexOfRecord(state.cache[entry.m], id) !== -1) {
                            return Promise.resolve(entry.m);
                        }
                        return next();
                    }
                    return loadMonthInternal(entry.m).then(function (records) {
                        if (indexOfRecord(records, id) !== -1) return entry.m;
                        return next();
                    });
                }
                return next();
            });
        }

        function getTransaction(id) {
            var recordId = cleanId(id);
            if (!recordId) return Promise.reject(new StoreError('INVALID_INPUT', 'Transaction id is required'));

            return ensureReady().then(function () {
                return flush();
            }).then(function () {
                return findMonthForId(recordId);
            }).then(function (month) {
                if (!month) return null;
                var records = state.cache[month] || [];
                var index = indexOfRecord(records, recordId);
                return index === -1 ? null : records[index];
            });
        }

        function listRange(fromMonth, toMonth) {
            // Raw records, including soft-deleted tombstones. Callers pass the
            // result through core.visibleTransactions() before display.
            var from = isMonthKey(fromMonth) ? fromMonth : '0000-00';
            var to = isMonthKey(toMonth) ? toMonth : '9999-99';
            if (from > to) {
                var swap = from;
                from = to;
                to = swap;
            }

            return ensureReady().then(function () {
                return flush();
            }).then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                var selected = [];
                for (var i = 0; i < entries.length; i++) {
                    if (entries[i].m >= from && entries[i].m <= to) selected.push(entries[i]);
                }
                var out = [];
                return sequence(selected, function (entry) {
                    return loadMonthInternal(entry.m).then(function (records) {
                        for (var j = 0; j < records.length; j++) out.push(records[j]);
                    });
                }).then(function () {
                    return out;
                });
            });
        }

        function allTransactions() {
            return ensureReady().then(function () {
                return flush();
            }).then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                var out = [];
                return sequence(entries, function (entry) {
                    return loadMonthInternal(entry.m).then(function (records) {
                        for (var i = 0; i < records.length; i++) out.push(records[i]);
                    });
                }).then(function () {
                    return out;
                });
            });
        }

        function countTransactions() {
            return ensureReady().then(function () {
                return flush();
            }).then(function () {
                return refreshMonthMeta();
            }).then(function () {
                return state.totalCount;
            });
        }

        // -----------------------------------------------------------------
        // Transaction writes
        // -----------------------------------------------------------------

        function validateRefundForWrite(record) {
            if (!record) {
                return Promise.resolve();
            }
            if (record.type !== 'refund' && record.type !== 'reversal') {
                if (Number(record.revision) > 1 || record.deletedAt || cachedMonthForId(record.id)) {
                    return validateExistingRefundsForOriginal(record);
                }
                return Promise.resolve();
            }
            return allTransactions().then(function (records) {
                var original = null;
                for (var i = 0; i < records.length; i++) {
                    if (records[i] && records[i].id === record.originalTransactionId) {
                        original = records[i];
                        break;
                    }
                }
                var check = core.validateRefundLink(
                    original,
                    record.amountMinor,
                    records,
                    { excludeId: record.id }
                );
                if (!check.ok) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Refund is not valid for the original expense',
                        { errors: check.errors }
                    );
                }
            });
        }

        function validateExistingRefundsForOriginal(original) {
            return allTransactions().then(function (records) {
                var linked = [];
                for (var i = 0; i < records.length; i++) {
                    var candidate = records[i];
                    if (!candidate || candidate.deletedAt ||
                        (candidate.type !== 'refund' && candidate.type !== 'reversal') ||
                        candidate.originalTransactionId !== original.id) {
                        continue;
                    }
                    linked.push(candidate);
                }
                if (!linked.length) return;

                for (var j = 0; j < linked.length; j++) {
                    var check = core.validateRefundLink(
                        original,
                        linked[j].amountMinor,
                        records,
                        { excludeId: linked[j].id }
                    );
                    if (!check.ok) {
                        throw new StoreError(
                            'REFUND_ORIGINAL_PROTECTED',
                            'The original transaction change would invalidate a linked refund',
                            {
                                originalId: original.id,
                                refundId: linked[j].id,
                                errors: check.errors
                            }
                        );
                    }
                }
            });
        }

        function validateOriginalCanBeDeleted(original) {
            if (!original) return Promise.resolve();
            return allTransactions().then(function (records) {
                var linkedIds = [];
                for (var i = 0; i < records.length; i++) {
                    var candidate = records[i];
                    if (candidate && !candidate.deletedAt &&
                        (candidate.type === 'refund' || candidate.type === 'reversal') &&
                        candidate.originalTransactionId === original.id) {
                        linkedIds.push(candidate.id);
                    }
                }
                if (linkedIds.length) {
                    throw new StoreError(
                        'REFUND_ORIGINAL_PROTECTED',
                        'Delete or void linked refunds before deleting the original expense',
                        { originalId: original.id, refundIds: linkedIds }
                    );
                }
            });
        }

        function putTransaction(transaction, options) {
            var putOptions = isPlainObject(options) ? options : {};
            var expectedStoreGeneration = transaction && transaction[core.STORE_GENERATION_MARKER];

            return requireWritable().then(function () {
                if (!isPlainObject(transaction)) {
                    throw new StoreError('INVALID_INPUT', 'Transaction must be an object');
                }
                if (expectedStoreGeneration != null &&
                    Number(expectedStoreGeneration) !== state.storeGeneration) {
                    throw new StoreError(
                        'STALE_RECORD',
                        'This transaction changed during a restore. Reload it before saving.',
                        {
                            expectedGeneration: Number(expectedStoreGeneration),
                            currentGeneration: state.storeGeneration
                        }
                    );
                }

                var record = core.normalizeTransaction(transaction);
                if (!record) {
                    throw new StoreError('INVALID_INPUT', 'Transaction could not be normalized');
                }
                delete record[core.STORE_GENERATION_MARKER];
                var validation = core.validateTransaction(record);
                if (!validation.ok) {
                    throw new StoreError('INVALID_INPUT', 'Transaction is invalid', {
                        errors: validation.errors,
                        warnings: validation.warnings
                    });
                }

                return validateRefundForWrite(record).then(function () {
                    var month = core.monthKey(record.date);
                    if (!month) {
                        throw new StoreError('INVALID_INPUT', 'Transaction date is invalid', {
                            errors: [{ field: 'date', code: 'DATE_INVALID', message: 'Date is invalid' }]
                        });
                    }

                    var previousMonth = cleanId(putOptions.previousMonth);
                    if (previousMonth && !isMonthKey(previousMonth)) {
                        throw new StoreError('INVALID_INPUT', 'previousMonth must be YYYY-MM');
                    }

                    var revision = Number(record.revision);
                    if (!isFinite(revision) || revision < 1) revision = 1;

                    var findPrevious;
                    if (previousMonth) {
                        findPrevious = Promise.resolve(previousMonth);
                    } else {
                        var cachedMonth = cachedMonthForId(record.id);
                        if (cachedMonth) {
                            findPrevious = Promise.resolve(cachedMonth);
                        } else if (revision > 1) {
                            findPrevious = flush().then(function () {
                                return findMonthForId(record.id);
                            });
                        } else {
                            findPrevious = Promise.resolve(null);
                        }
                    }

                    return findPrevious.then(function (oldMonth) {
                        if (!isMonthKey(oldMonth)) oldMonth = null;
                        var months = oldMonth && oldMonth !== month ? [month, oldMonth] : [month];
                        return runChained(months, function () {
                            return putTransactionLocked(
                                record,
                                month,
                                oldMonth,
                                validation.warnings
                            );
                        });
                    });
                });
            });
        }

        function putTransactionLocked(record, month, oldMonth, baseWarnings) {
            var warnings = Array.isArray(baseWarnings) ? baseWarnings.slice() : [];

            return loadMonthInternal(month).then(function (loaded) {
                var destination = loaded.slice();
                var at = indexOfRecord(destination, record.id);
                var isNew = at === -1 && !oldMonth;

                if (isNew && state.totalCount >= TOTAL_RECORD_LIMIT) {
                    throw new StoreError(
                        'LIMIT_REACHED',
                        'The expense limit is reached. Export a backup and archive old records.',
                        { limit: TOTAL_RECORD_LIMIT, count: state.totalCount }
                    );
                }
                if (at === -1 && destination.length >= MONTH_RECORD_LIMIT) {
                    throw new StoreError(
                        'MONTH_LIMIT_REACHED',
                        'This month has reached its transaction limit.',
                        { limit: MONTH_RECORD_LIMIT, month: month }
                    );
                }
                if (at === -1 && destination.length >= MONTH_RECORD_WARN) {
                    warnings.push({
                        code: 'MONTH_RECORD_WARNING',
                        message: 'This month is getting large. Consider exporting a backup.'
                    });
                }

                if (at === -1) destination.push(record);
                else destination[at] = record;

                var result = {
                    ok: true,
                    record: record,
                    month: month,
                    previousMonth: oldMonth || null,
                    moved: !!(oldMonth && oldMonth !== month),
                    warnings: warnings
                };

                if (!oldMonth || oldMonth === month) {
                    return persistMonth(month, destination).then(function (written) {
                        if (written.warning) warnings.push(written.warning);
                        return refreshMonthMeta().then(function () {
                            return result;
                        });
                    });
                }

                return loadMonthInternal(oldMonth).then(function (sourceLoaded) {
                    var source = sourceLoaded.slice();
                    var sourceAt = indexOfRecord(source, record.id);
                    var changes = [{ month: month, records: destination }];
                    if (sourceAt !== -1) {
                        source.splice(sourceAt, 1);
                        changes.push({ month: oldMonth, records: source });
                    }
                    return persistAtomicExpenseChanges(changes, [], {}).then(function (written) {
                        warnings.push.apply(warnings, written.warnings);
                        return refreshMonthMeta().then(function () {
                            return result;
                        });
                    });
                });
            });
        }

        function deleteTransaction(id, month, hard, expectedStoreGeneration) {
            var recordId = cleanId(id);
            if (!recordId) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Transaction id is required'));
            }

            var permanent = hard === true;
            var useMonth = isMonthKey(month) ? month : null;

            return requireWritable().then(function () {
                if (useMonth) return useMonth;
                return flush().then(function () {
                    return findMonthForId(recordId);
                });
            }).then(function (targetMonth) {
                if (!isMonthKey(targetMonth)) {
                    throw new StoreError('NOT_FOUND', 'Transaction was not found');
                }
                return loadMonthInternal(targetMonth).then(function (records) {
                    var targetAt = indexOfRecord(records, recordId);
                    if (targetAt === -1) {
                        throw new StoreError('NOT_FOUND', 'Transaction was not found', {
                            id: recordId,
                            month: targetMonth
                        });
                    }
                    if (expectedStoreGeneration != null &&
                        Number(expectedStoreGeneration) !== state.storeGeneration) {
                        throw new StoreError(
                            'STALE_RECORD',
                            'This transaction changed during a restore. Reload it before deleting.',
                            {
                                expectedGeneration: Number(expectedStoreGeneration),
                                currentGeneration: state.storeGeneration
                            }
                        );
                    }
                    return validateOriginalCanBeDeleted(records[targetAt]).then(function () {
                        return targetMonth;
                    });
                });
            }).then(function (targetMonth) {
                if (!isMonthKey(targetMonth)) {
                    throw new StoreError('NOT_FOUND', 'Transaction was not found');
                }

                return runChained([targetMonth], function () {
                    return loadMonthInternal(targetMonth).then(function (loaded) {
                        var records = loaded.slice();
                        var at = indexOfRecord(records, recordId);
                        if (at === -1) {
                            throw new StoreError('NOT_FOUND', 'Transaction was not found', {
                                id: recordId,
                                month: targetMonth
                            });
                        }

                        var target = records[at];
                        var ids = [recordId];
                        if (target.type === 'transfer' && target.transferGroupId) {
                            ids = [];
                            for (var i = 0; i < records.length; i++) {
                                var candidate = records[i];
                                if (candidate && candidate.type === 'transfer' &&
                                    candidate.transferGroupId === target.transferGroupId) {
                                    ids.push(candidate.id);
                                }
                            }
                        }

                        var changed = [];
                        if (permanent) {
                            for (var j = records.length - 1; j >= 0; j--) {
                                if (ids.indexOf(records[j].id) !== -1) records.splice(j, 1);
                            }
                        } else {
                            for (var k = 0; k < ids.length; k++) {
                                var index = indexOfRecord(records, ids[k]);
                                if (index === -1) continue;
                                if (records[index].deletedAt) {
                                    changed.push(records[index]);
                                    continue;
                                }
                                records[index] = core.softDeleteTransaction(records[index], currentTime());
                                changed.push(records[index]);
                            }
                        }

                        return persistMonth(targetMonth, records).then(function () {
                            return refreshMonthMeta();
                        }).then(function () {
                            return {
                                ok: true,
                                id: recordId,
                                ids: ids,
                                month: targetMonth,
                                hard: permanent,
                                records: permanent ? [] : changed
                            };
                        });
                    });
                });
            });
        }

        function purgeDeleted(days, now) {
            var dayCount = days == null ? 30 : Number(days);
            if (!isFinite(dayCount) || dayCount < 0) dayCount = 30;
            var nowTs = now == null ? currentTime() : nowMs(now);
            var cutoff = nowTs - Math.floor(dayCount * 24 * 60 * 60 * 1000);
            var removed = 0;
            var protectedOriginals = Object.create(null);

            return requireWritable().then(function () {
                return flush();
            }).then(function () {
                return allTransactions();
            }).then(function (allRecords) {
                for (var i = 0; i < allRecords.length; i++) {
                    var candidate = allRecords[i];
                    if (candidate && !candidate.deletedAt &&
                        (candidate.type === 'refund' || candidate.type === 'reversal') &&
                        candidate.originalTransactionId) {
                        protectedOriginals[candidate.originalTransactionId] = true;
                    }
                }
                return refreshMonthMeta();
            }).then(function (entries) {
                return sequence(entries, function (entry) {
                    return runChained([entry.m], function () {
                        return loadMonthInternal(entry.m).then(function (records) {
                            var kept = [];
                            var changed = false;
                            for (var j = 0; j < records.length; j++) {
                                var record = records[j];
                                var hasLiveRefund = record && protectedOriginals[record.id];
                                if (record && record.deletedAt &&
                                    parseIsoMs(record.deletedAt) <= cutoff && !hasLiveRefund) {
                                    removed += 1;
                                    changed = true;
                                } else {
                                    kept.push(record);
                                }
                            }
                            if (!changed) return null;
                            return persistMonth(entry.m, kept);
                        });
                    });
                });
            }).then(function () {
                return refreshMonthMeta();
            }).then(function () {
                return {
                    ok: true,
                    removed: removed,
                    cutoff: new Date(cutoff).toISOString()
                };
            });
        }

        // -----------------------------------------------------------------
        // Drafts
        // -----------------------------------------------------------------

        function draftUpdatedMs(draft) {
            var updated = draft && draft.updatedAt != null ? Number(draft.updatedAt) : 0;
            if (isFinite(updated) && updated > 0) return updated;
            return parseIsoMs(draft && draft.createdAt);
        }

        function purgeDraftsInternal(nowTs) {
            return idbGetAll(STORE_DRAFTS).then(function (drafts) {
                var expired = [];
                var remaining = [];
                var i;
                for (i = 0; i < drafts.length; i++) {
                    var draft = drafts[i];
                    if (!draft || !cleanId(draft.id)) continue;
                    var updated = draftUpdatedMs(draft);
                    if (!updated || nowTs - updated > DRAFT_TTL_MS) expired.push(draft);
                    else remaining.push(draft);
                }

                return sequence(expired, function (draft) {
                    return idbDelete(STORE_DRAFTS, draft.id);
                }).then(function () {
                    var terminal = [];
                    for (i = 0; i < remaining.length; i++) {
                        if (remaining[i].status === 'discarded' || remaining[i].status === 'failed') {
                            terminal.push(remaining[i]);
                        }
                    }
                    terminal.sort(function (a, b) {
                        var diff = draftUpdatedMs(a) - draftUpdatedMs(b);
                        return diff || compareText(a.id, b.id);
                    });

                    var removeCount = remaining.length - DRAFT_LIMIT;
                    var remove = removeCount > 0 ? terminal.slice(0, removeCount) : [];

                    return sequence(remove, function (draft) {
                        return idbDelete(STORE_DRAFTS, draft.id);
                    }).then(function () {
                        return {
                            removedExpired: expired.length,
                            removedForCap: remove.length,
                            remaining: remaining.length - remove.length,
                            overCap: (remaining.length - remove.length) > DRAFT_LIMIT
                        };
                    });
                });
            });
        }

        function purgeExpiredDrafts(now) {
            var nowTs = now == null ? currentTime() : nowMs(now);
            return init().then(function () {
                if (state.locked || !canWriteNow()) {
                    return {
                        removedExpired: 0,
                        removedForCap: 0,
                        remaining: 0,
                        overCap: false,
                        skipped: true
                    };
                }
                return runDraftTask(function () {
                    return purgeDraftsInternal(nowTs);
                });
            });
        }

        function putDraft(draft) {
            return requireWritable().then(function () {
                if (!isPlainObject(draft)) {
                    throw new StoreError('INVALID_INPUT', 'Draft must be an object');
                }

                return runDraftTask(function () {
                    var nowTs = currentTime();
                    var id = cleanId(draft.id) || core.newId('draft', nowTs);
                    var status = DRAFT_STATUSES.indexOf(draft.status) === -1 ? 'review' : draft.status;

                    return purgeDraftsInternal(nowTs).then(function (purged) {
                        return idbGet(STORE_DRAFTS, id).then(function (existing) {
                            if (!existing && purged.remaining >= DRAFT_LIMIT) {
                                throw new StoreError(
                                    'DRAFT_LIMIT',
                                    'There are too many scan drafts. Review or discard one first.',
                                    { limit: DRAFT_LIMIT, remaining: purged.remaining }
                                );
                            }

                            var payload = cloneJson(draft) || {};
                            payload.id = id;
                            payload.status = status;
                            payload.schemaVersion = payload.schemaVersion == null
                                ? 1
                                : payload.schemaVersion;
                            if (!payload.createdAt) {
                                payload.createdAt = new Date(nowTs).toISOString();
                            }
                            payload.updatedAt = new Date(nowTs).toISOString();

                            var createdAt = existing && existing.createdAt
                                ? existing.createdAt
                                : (parseIsoMs(payload.createdAt) || nowTs);

                            return encryptJson(payload).then(function (encrypted) {
                                return idbPut(STORE_DRAFTS, {
                                    id: id,
                                    enc: encrypted,
                                    createdAt: createdAt,
                                    updatedAt: nowTs,
                                    status: status
                                });
                            }).then(function () {
                                return cloneJson(payload);
                            });
                        });
                    });
                });
            });
        }

        function getDraft(id) {
            var draftId = cleanId(id);
            if (!draftId) return Promise.reject(new StoreError('INVALID_INPUT', 'Draft id is required'));

            return ensureReady().then(function () {
                return waitDraftWrite();
            }).then(function () {
                return idbGet(STORE_DRAFTS, draftId);
            }).then(function (record) {
                if (!record) return null;
                if (typeof record.enc !== 'string' || !record.enc) {
                    throw blockStore('CORRUPT_DATA', 'A scan draft is not readable');
                }
                return decryptJson(record.enc).then(function (payload) {
                    return cloneJson(payload);
                }, function (error) {
                    throw metaFailure(error);
                });
            });
        }

        function listDrafts() {
            return ensureReady().then(function () {
                return waitDraftWrite();
            }).then(function () {
                return idbGetAll(STORE_DRAFTS);
            }).then(function (records) {
                records.sort(function (a, b) {
                    var diff = (b.updatedAt || 0) - (a.updatedAt || 0);
                    return diff || compareText(a.id, b.id);
                });
                var out = [];
                return sequence(records, function (record) {
                    if (typeof record.enc !== 'string' || !record.enc) {
                        throw blockStore('CORRUPT_DATA', 'A scan draft is not readable');
                    }
                    return decryptJson(record.enc).then(function (payload) {
                        out.push(cloneJson(payload));
                    }, function (error) {
                        throw metaFailure(error);
                    });
                }).then(function () {
                    return out;
                });
            });
        }

        function deleteDraft(id) {
            var draftId = cleanId(id);
            if (!draftId) {
                return Promise.reject(new StoreError('INVALID_INPUT', 'Draft id is required'));
            }
            return requireWritable().then(function () {
                return runDraftTask(function () {
                    return idbGet(STORE_DRAFTS, draftId).then(function (record) {
                        if (!record) return false;
                        return idbDelete(STORE_DRAFTS, draftId).then(function () {
                            return true;
                        });
                    });
                });
            });
        }

        function countDrafts(status) {
            return init().then(function () {
                if (status && DRAFT_STATUSES.indexOf(status) !== -1) {
                    return idbCountIndex(STORE_DRAFTS, 'status', status);
                }
                return openDatabase().then(function () {
                    var tx = state.db.transaction(STORE_DRAFTS, 'readonly');
                    return requestToPromise(
                        tx.objectStore(STORE_DRAFTS).count(),
                        'DB_READ_FAILED',
                        'The expense database could not be read'
                    );
                });
            });
        }

        // -----------------------------------------------------------------
        // Backup helpers
        // -----------------------------------------------------------------

        function validateBackupPayload(backup, options) {
            var validation = core.validateExpenseBackup(backup, options);
            if (!validation.ok) {
                var code = 'BACKUP_INVALID';
                for (var i = 0; i < validation.errors.length; i++) {
                    if (validation.errors[i].code === 'BACKUP_VERSION') {
                        code = 'BACKUP_VERSION';
                        break;
                    }
                }
                throw new StoreError(code, 'Expense backup is not valid', {
                    errors: validation.errors,
                    warnings: validation.warnings
                });
            }
            return validation;
        }

        function mergeCatalogValues(current, incoming) {
            var out = normalizeCatalogValue(current);
            if (!incoming) return out;
            var extra = normalizeCatalogValue(incoming);

            for (var i = 0; i < extra.categories.length; i++) {
                if (!catalogById(out, 'categories', extra.categories[i].id)) {
                    out.categories.push(extra.categories[i]);
                }
            }
            for (var j = 0; j < extra.accounts.length; j++) {
                if (!catalogById(out, 'accounts', extra.accounts[j].id)) {
                    out.accounts.push(extra.accounts[j]);
                }
            }
            return out;
        }

        function mergeSettingsValues(current, incoming) {
            var merged = cloneJson(current) || defaultSettings(currentTime());
            if (isPlainObject(incoming)) {
                for (var key in incoming) {
                    if (hasOwn(incoming, key) && key !== 'version' && isSafeKey(key)) {
                        merged[key] = cloneJson(incoming[key]);
                    }
                }
            }
            return normalizeSettings(merged, currentTime());
        }

        function prepareImportedData(validation, baseCatalog, baseSettings, options) {
            options = options || {};
            var catalog = normalizeCatalogValue(baseCatalog);
            var months = {};
            var keys = Object.keys(validation.months).sort();
            var count = 0;
            var mappedCategories = 0;
            var mappedAccounts = 0;

            for (var i = 0; i < keys.length; i++) {
                var key = keys[i];
                var incoming = validation.months[key];
                if (!Array.isArray(incoming)) continue;
                var list = [];

                for (var j = 0; j < incoming.length; j++) {
                    var record = cloneJson(incoming[j]);
                    if (!isPlainObject(record)) continue;

                    if (!options.preserveAttachments) record.attachmentId = null;
                    record.evidence = null;
                    record.confidence = null;

                    if (record.type !== 'transfer' &&
                        !catalogById(catalog, 'categories', record.categoryId)) {
                        record.categoryId = record.type === 'income'
                            ? FALLBACK_INCOME_CATEGORY
                            : FALLBACK_EXPENSE_CATEGORY;
                        ensureCategoryInCatalog(catalog, record.categoryId);
                        mappedCategories += 1;
                    }
                    if (!catalogById(catalog, 'accounts', record.accountId)) {
                        record.accountId = UNSPECIFIED_ACCOUNT_ID;
                        ensureAccountInCatalog(catalog, UNSPECIFIED_ACCOUNT_ID);
                        mappedAccounts += 1;
                    }
                    list.push(record);
                }

                if (list.length) {
                    months[key] = list;
                    count += list.length;
                }
            }

            var warnings = Array.isArray(validation.warnings) ? validation.warnings.slice() : [];
            if (mappedCategories) {
                warnings.push({
                    code: 'MAPPED_CATEGORY',
                    message: 'Mapped ' + mappedCategories + ' transactions to Other'
                });
            }
            if (mappedAccounts) {
                warnings.push({
                    code: 'MAPPED_ACCOUNT',
                    message: 'Mapped ' + mappedAccounts + ' transactions to Unspecified'
                });
            }

            return {
                months: months,
                catalog: catalog,
                settings: normalizeSettings(baseSettings, currentTime()),
                warnings: warnings,
                count: count,
                mappedCategories: mappedCategories,
                mappedAccounts: mappedAccounts
            };
        }

        function stripRecordForBackup(record, includeAttachments) {
            var copy = cloneJson(record) || {};
            if (!includeAttachments) {
                copy.attachmentId = null;
                if (hasOwn(copy, 'hasReceipt')) copy.hasReceipt = false;
            }
            copy.evidence = null;
            copy.confidence = null;
            return copy;
        }

        function exportBackup(options) {
            options = options || {};
            var includeAttachments = options.includeAttachments === true;
            return flush().then(function () {
                return ensureReady();
            }).then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                var months = {};
                var total = 0;

                return sequence(entries, function (entry) {
                    return loadMonthInternal(entry.m).then(function (records) {
                        var list = [];
                        for (var i = 0; i < records.length; i++) {
                            list.push(stripRecordForBackup(records[i], includeAttachments));
                        }
                        if (list.length) {
                            months[entry.m] = list;
                            total += list.length;
                        }
                    });
                }).then(function () {
                    if (total > BACKUP_MAX_EXPENSES) {
                        throw new StoreError(
                            'BACKUP_TOO_LARGE',
                            'The backup contains more than ' + BACKUP_MAX_EXPENSES +
                            ' transactions. Export CSV and archive old records first.',
                            { count: total, limit: BACKUP_MAX_EXPENSES }
                        );
                    }
                    return getCatalog();
                }).then(function (catalog) {
                    return getSettings().then(function (settings) {
                        return getBudgets().then(function (budgets) {
                            return getRecurringRules().then(function (recurring) {
                                return getPeople().then(function (people) {
                                    return {
                                        schemaVersion: SCHEMA_VERSION,
                                        months: months,
                                        catalog: catalog,
                                        settings: settings,
                                        budgets: budgets,
                                        recurring: recurring,
                                        people: people
                                    };
                                });
                            });
                        });
                    });
                });
            });
        }

        // -----------------------------------------------------------------
        // Raw snapshots for restore rollback
        // -----------------------------------------------------------------

        function snapshotRaw(includeDrafts) {
            return Promise.all([
                idbGetAll(STORE_MONTHS),
                idbGet(STORE_META, 'catalog'),
                idbGet(STORE_META, 'settings'),
                idbGet(STORE_META, BUDGETS_META_KEY),
                idbGet(STORE_META, RECURRING_META_KEY),
                idbGet(STORE_META, PEOPLE_META_KEY),
                idbGet(STORE_META, STORE_GENERATION_KEY),
                includeDrafts ? idbGetAll(STORE_DRAFTS) : Promise.resolve(null)
            ]).then(function (values) {
                return {
                    months: values[0] || [],
                    catalog: values[1] || null,
                    settings: values[2] || null,
                    budgets: values[3] || null,
                    recurring: values[4] || null,
                    people: values[5] || null,
                    storeGeneration: values[6] || null,
                    drafts: values[7]
                };
            });
        }

        function restoreMetaRaw(key, record) {
            if (record) return idbPut(STORE_META, record);
            return idbDelete(STORE_META, key);
        }

        function restoreRaw(snapshot) {
            return idbClear(STORE_MONTHS).then(function () {
                return sequence(snapshot.months, function (entry) {
                    return idbPut(STORE_MONTHS, entry);
                });
            }).then(function () {
                return restoreMetaRaw('catalog', snapshot.catalog);
            }).then(function () {
                return restoreMetaRaw('settings', snapshot.settings);
            }).then(function () {
                return restoreMetaRaw(BUDGETS_META_KEY, snapshot.budgets);
            }).then(function () {
                return restoreMetaRaw(RECURRING_META_KEY, snapshot.recurring);
            }).then(function () {
                return restoreMetaRaw(PEOPLE_META_KEY, snapshot.people);
            }).then(function () {
                return restoreMetaRaw(STORE_GENERATION_KEY, snapshot.storeGeneration);
            }).then(function () {
                if (!snapshot.drafts) return null;
                return idbClear(STORE_DRAFTS).then(function () {
                    return sequence(snapshot.drafts, function (draft) {
                        return idbPut(STORE_DRAFTS, draft);
                    });
                });
            }).then(function () {
                state.cache = Object.create(null);
                state.catalog = null;
                state.settings = null;
                state.budgets = null;
                state.recurring = null;
                state.people = null;
                var generation = snapshot.storeGeneration
                    ? Number(snapshot.storeGeneration.generation)
                    : 0;
                state.storeGeneration = isFinite(generation) && generation >= 0
                    ? generation : 0;
                return refreshMonthMeta();
            });
        }

        function runWithRollback(task, includeDrafts) {
            return snapshotRaw(includeDrafts).then(function (snapshot) {
                return advanceStoreGeneration().then(task).then(function (result) {
                    return result;
                }, function (error) {
                    return restoreRaw(snapshot).then(function () {
                        throw error;
                    }, function () {
                        throw error;
                    });
                });
            });
        }

        function encodeReplacement(prepared, validation) {
            var warnings = prepared.warnings.slice();
            var monthRecords = [];
            var metaRecords = [];
            var monthKeys = Object.keys(prepared.months).sort();
            var metaValues = [
                { key: 'catalog', value: prepared.catalog },
                { key: 'settings', value: prepared.settings },
                {
                    key: BUDGETS_META_KEY,
                    value: {
                        version: SCHEMA_VERSION,
                        budgets: core.normalizeBudgets(validation.budgets || [])
                    }
                },
                {
                    key: RECURRING_META_KEY,
                    value: {
                        version: SCHEMA_VERSION,
                        rules: core.normalizeRecurringRules(validation.recurring || [])
                    }
                },
                {
                    key: PEOPLE_META_KEY,
                    value: {
                        version: SCHEMA_VERSION,
                        people: core.normalizePeople(validation.people || [])
                    }
                }
            ];

            return sequence(monthKeys, function (month) {
                var records = prepared.months[month];
                var payload = {
                    schemaVersion: MONTH_BLOB_VERSION,
                    month: month,
                    records: records
                };
                var serialized;
                try {
                    serialized = JSON.stringify(payload);
                } catch (error) {
                    throw new StoreError(
                        'INVALID_INPUT',
                        'Expense records could not be serialized'
                    );
                }
                var plainWarning = serialized.length > MONTH_BLOB_WARN_BYTES;
                return encryptJson(payload).then(function (encrypted) {
                    if (plainWarning || encrypted.length > MONTH_BLOB_WARN_BYTES) {
                        warnings.push({
                            code: 'MONTH_TOO_LARGE',
                            message: 'This month is above 5 MB. Export a backup and archive old records.'
                        });
                    }
                    monthRecords.push({
                        m: month,
                        v: MONTH_BLOB_VERSION,
                        enc: encrypted,
                        updatedAt: currentTime(),
                        count: records.length
                    });
                });
            }).then(function () {
                return sequence(metaValues, function (entry) {
                    return encryptJson(entry.value).then(function (encrypted) {
                        metaRecords.push({
                            k: entry.key,
                            enc: encrypted,
                            updatedAt: currentTime()
                        });
                    });
                });
            }).then(function () {
                return {
                    monthRecords: monthRecords,
                    metaRecords: metaRecords,
                    warnings: warnings,
                    budgetValue: metaValues[2].value,
                    recurringValue: metaValues[3].value,
                    peopleValue: metaValues[4].value
                };
            });
        }

        function commitReplacementAtomically(encoded) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(
                    [STORE_MONTHS, STORE_META, STORE_DRAFTS],
                    'readwrite'
                );
                var done = transactionDone(
                    tx,
                    'DB_WRITE_FAILED',
                    'The expense backup could not be restored'
                );
                var months = tx.objectStore(STORE_MONTHS);
                var meta = tx.objectStore(STORE_META);
                var drafts = tx.objectStore(STORE_DRAFTS);
                var token = state.fallbackLockToken;
                var lockLost = false;
                var commitError = null;
                var loaded = 0;
                var requiredReads = token ? 3 : 2;
                var currentRevision = 0;
                var currentGeneration = 0;
                var lease = null;
                var nextRevision = 0;
                var nextGeneration = 0;

                function abortWith(error, lost) {
                    commitError = error;
                    lockLost = !!lost;
                    try { tx.abort(); } catch (e) {}
                }

                function beginCommit() {
                    if (token && (!lease || lease.owner !== token)) {
                        abortWith(new StoreError(
                            'DB_LOCK_LOST',
                            'The expense database lock changed before the backup could be restored'
                        ), true);
                        return;
                    }

                    if (!isFinite(currentRevision) || currentRevision < 0 ||
                        Math.floor(currentRevision) !== currentRevision ||
                        currentRevision >= 9007199254740991 ||
                        !isFinite(currentGeneration) || currentGeneration < 0 ||
                        Math.floor(currentGeneration) !== currentGeneration ||
                        currentGeneration >= 9007199254740991) {
                        abortWith(new StoreError(
                            'DB_CORRUPT',
                            'The expense store revision or generation is invalid'
                        ));
                        return;
                    }

                    nextRevision = currentRevision + 1;
                    nextGeneration = currentGeneration + 1;
                    if (lease) {
                        lease.expiresAt = Date.now() + FALLBACK_LOCK_LEASE_MS;
                        meta.put(lease);
                    }

                    months.clear();
                    drafts.clear();
                    function shouldPreserveMeta(entry) {
                        return !entry || entry.k === 'schema' ||
                            entry.k === REPOSITORY_REVISION_KEY ||
                            entry.k === STORE_GENERATION_KEY ||
                            entry.k === FALLBACK_LOCK_KEY;
                    }

                    function writeReplacementRecords() {
                        for (var j = 0; j < encoded.monthRecords.length; j++) {
                            months.put(encoded.monthRecords[j]);
                        }
                        for (var k = 0; k < encoded.metaRecords.length; k++) {
                            meta.put(encoded.metaRecords[k]);
                        }
                        meta.put({
                            k: REPOSITORY_REVISION_KEY,
                            revision: nextRevision
                        });
                        meta.put({
                            k: STORE_GENERATION_KEY,
                            generation: nextGeneration
                        });
                    }

                    if (typeof meta.getAll === 'function') {
                        var entriesRequest = meta.getAll();
                        entriesRequest.onsuccess = function () {
                            var entries = entriesRequest.result || [];
                            for (var i = 0; i < entries.length; i++) {
                                if (!shouldPreserveMeta(entries[i])) {
                                    meta.delete(entries[i].k);
                                }
                            }
                            writeReplacementRecords();
                        };
                    } else {
                        var cursorRequest = meta.openCursor();
                        cursorRequest.onsuccess = function () {
                            var cursor = cursorRequest.result;
                            if (!cursor) {
                                writeReplacementRecords();
                                return;
                            }
                            if (!shouldPreserveMeta(cursor.value)) {
                                cursor.delete();
                            }
                            cursor.continue();
                        };
                    }
                }

                function onLoaded() {
                    loaded += 1;
                    if (loaded === requiredReads) beginCommit();
                }

                var revisionRequest = meta.get(REPOSITORY_REVISION_KEY);
                revisionRequest.onsuccess = function () {
                    var record = revisionRequest.result;
                    currentRevision = record ? Number(record.revision) : 0;
                    onLoaded();
                };
                var generationRequest = meta.get(STORE_GENERATION_KEY);
                generationRequest.onsuccess = function () {
                    var record = generationRequest.result;
                    currentGeneration = record ? Number(record.generation) : 0;
                    onLoaded();
                };
                if (token) {
                    var lockRequest = meta.get(FALLBACK_LOCK_KEY);
                    lockRequest.onsuccess = function () {
                        lease = lockRequest.result || null;
                        onLoaded();
                    };
                }

                return done.then(function () {
                    notifyChanged(STORE_MONTHS);
                    notifyChanged(STORE_META);
                    return {
                        revision: nextRevision,
                        generation: nextGeneration
                    };
                }, function (error) {
                    if (lockLost) throw commitError;
                    if (commitError) throw commitError;
                    throw error;
                });
            });
        }

        function replaceAllWithoutSharedLocks(prepared, validation) {
            var warnings = [];
            return encodeReplacement(prepared, validation).then(function (encoded) {
                warnings = encoded.warnings;
                return commitReplacementAtomically(encoded);
            }).then(function (versions) {
                state.revision = versions.revision;
                state.storeGeneration = versions.generation;
                state.cache = Object.create(null);
                var monthKeys = Object.keys(prepared.months);
                for (var i = 0; i < monthKeys.length; i++) {
                    state.cache[monthKeys[i]] = prepared.months[monthKeys[i]].slice();
                }
                state.catalog = prepared.catalog;
                state.settings = validation.settings || defaultSettings(currentTime());
                state.budgets = {
                    version: SCHEMA_VERSION,
                    budgets: core.normalizeBudgets(validation.budgets || [])
                };
                state.recurring = {
                    version: SCHEMA_VERSION,
                    rules: core.normalizeRecurringRules(validation.recurring || [])
                };
                state.people = {
                    version: SCHEMA_VERSION,
                    people: core.normalizePeople(validation.people || [])
                };
                return refreshMonthMeta().then(function () {
                    return {
                        ok: true,
                        replaced: true,
                        empty: false,
                        count: prepared.count,
                        months: Object.keys(prepared.months).length,
                        skipped: validation.skipped,
                        truncated: validation.truncated,
                        warnings: warnings,
                        mappedCategories: prepared.mappedCategories,
                        mappedAccounts: prepared.mappedAccounts
                    };
                });
            });
        }

        // -----------------------------------------------------------------
        // Restore and erase
        // -----------------------------------------------------------------

        function replaceAll(backup, options) {
            options = options || {};
            return requireWritable().then(function () {
                return flush();
            }).then(function () {
                var validation = validateBackupPayload(backup, options);
                if (validation.empty) {
                    return {
                        ok: true,
                        replaced: false,
                        empty: true,
                        count: 0,
                        months: 0,
                        skipped: 0,
                        truncated: false,
                        warnings: []
                    };
                }

                var baseCatalog = validation.catalog
                    ? normalizeCatalogValue(validation.catalog)
                    : defaultCatalogValue();
                var baseSettings = validation.settings || defaultSettings(currentTime());
                var prepared = prepareImportedData(validation, baseCatalog, baseSettings, options);

                var manager = sharedLockManager();
                if (!manager || typeof manager.request !== 'function') {
                    return replaceAllWithoutSharedLocks(prepared, validation);
                }

                return runWithRollback(function () {
                    return idbClear(STORE_MONTHS).then(function () {
                        state.cache = Object.create(null);
                        return idbClear(STORE_DRAFTS);
                    }).then(function () {
                        return sequence(Object.keys(prepared.months).sort(), function (month) {
                            return persistMonth(month, prepared.months[month]).then(function (written) {
                                if (written.warning) prepared.warnings.push(written.warning);
                            });
                        });
                    }).then(function () {
                        return writeMetaJson('catalog', prepared.catalog);
                    }).then(function () {
                        state.catalog = prepared.catalog;
                        return writeMetaJson('settings', prepared.settings);
                    }).then(function () {
                        state.settings = prepared.settings;
                        var budgetValue = {
                            version: SCHEMA_VERSION,
                            budgets: core.normalizeBudgets(validation.budgets || [])
                        };
                        return writeMetaJson(BUDGETS_META_KEY, budgetValue).then(function () {
                            state.budgets = budgetValue;
                            var recurringValue = {
                                version: SCHEMA_VERSION,
                                rules: core.normalizeRecurringRules(validation.recurring || [])
                            };
                            return writeMetaJson(RECURRING_META_KEY, recurringValue).then(function () {
                                state.recurring = recurringValue;
                                var peopleValue = {
                                    version: SCHEMA_VERSION,
                                    people: core.normalizePeople(validation.people || [])
                                };
                                return writeMetaJson(PEOPLE_META_KEY, peopleValue).then(function () {
                                    state.people = peopleValue;
                                });
                            });
                        });
                    }).then(function () {
                        return refreshMonthMeta();
                    }).then(function () {
                        return {
                            ok: true,
                            replaced: true,
                            empty: false,
                            count: prepared.count,
                            months: Object.keys(prepared.months).length,
                            skipped: validation.skipped,
                            truncated: validation.truncated,
                            warnings: prepared.warnings,
                            mappedCategories: prepared.mappedCategories,
                            mappedAccounts: prepared.mappedAccounts
                        };
                    });
                }, true);
            });
        }

        function validateMergedRefundRelationships(months) {
            var records = core.flattenExpenseMonths(months);
            var recordsById = Object.create(null);
            var completedRefundTotals = Object.create(null);
            var warnings = [];
            var i;

            for (i = 0; i < records.length; i++) {
                if (records[i] && records[i].id) {
                    recordsById[records[i].id] = records[i];
                }
            }

            for (i = 0; i < records.length; i++) {
                var record = records[i];
                if (!record || (record.type !== 'refund' && record.type !== 'reversal')) continue;

                var original = recordsById[record.originalTransactionId];
                var linkCheck = core.validateRefundLink(
                    original,
                    record.amountMinor,
                    [],
                    {}
                );
                if (!linkCheck.ok) {
                    warnings.push({
                        code: 'SKIPPED_REFUND',
                        message: 'Merged data contains an invalid refund ' + record.id
                    });
                }

                if (record.deletedAt || record.status !== 'completed') continue;
                var amount = Number(record.amountMinor);
                if (!isFinite(amount) || amount <= 0 || Math.floor(amount) !== amount) continue;
                var originalId = record.originalTransactionId;
                completedRefundTotals[originalId] =
                    (completedRefundTotals[originalId] || 0) + amount;
            }

            var originalIds = Object.keys(completedRefundTotals);
            for (i = 0; i < originalIds.length; i++) {
                var id = originalIds[i];
                var originalRecord = recordsById[id];
                var originalAmount = Number(originalRecord && originalRecord.amountMinor);
                if (!originalRecord || !isFinite(originalAmount) ||
                    completedRefundTotals[id] > originalAmount) {
                    warnings.push({
                        code: 'SKIPPED_REFUND',
                        message: 'Merged refunds exceed the original transaction amount ' + id
                    });
                }
            }

            return warnings;
        }

        function mergeAll(backup, options) {
            options = options || {};
            return requireWritable().then(function () {
                return flush();
            }).then(function () {
                var validation = validateBackupPayload(backup, options);
                if (validation.empty) {
                    return {
                        ok: true,
                        merged: false,
                        empty: true,
                        added: 0,
                        updated: 0,
                        kept: 0,
                        months: 0,
                        warnings: []
                    };
                }

                return Promise.all([loadCatalog(), loadSettings(), loadBudgets(), loadRecurring(), loadPeople()]).then(function (values) {
                    var currentCatalog = cloneJson(values[0]) || defaultCatalogValue();
                    var currentSettings = cloneJson(values[1]) || defaultSettings(currentTime());
                    var currentBudgets = cloneJson(values[2]) || emptyBudgetValue();
                    var currentRecurring = cloneJson(values[3]) || emptyRecurringValue();
                    var currentPeople = cloneJson(values[4]) || emptyPeopleValue();
                    var mergedCatalog = mergeCatalogValues(currentCatalog, validation.catalog);
                    var prepared = prepareImportedData(validation, mergedCatalog, null, options);
                    var finalSettings = validation.settings
                        ? mergeSettingsValues(currentSettings, validation.settings)
                        : currentSettings;
                    var finalBudgets = validation.budgets == null
                        ? currentBudgets
                        : {
                            version: SCHEMA_VERSION,
                            budgets: core.mergeBudgets(
                                currentBudgets.budgets,
                                validation.budgets
                            ).budgets
                        };
                    var finalRecurring = validation.recurring == null
                        ? currentRecurring
                        : {
                            version: SCHEMA_VERSION,
                            rules: core.mergeRecurringRules(
                                currentRecurring.rules,
                                validation.recurring
                            ).rules
                        };
                    var finalPeople = validation.people == null
                        ? currentPeople
                        : {
                            version: SCHEMA_VERSION,
                            people: core.mergePeople(
                                currentPeople.people,
                                validation.people
                            ).people
                        };

                    return refreshMonthMeta().then(function (entries) {
                        var currentMonths = {};
                        return sequence(entries, function (entry) {
                            return loadMonthInternal(entry.m).then(function (records) {
                                currentMonths[entry.m] = records;
                            });
                        }).then(function () {
                            var merged = core.mergeExpenseMonths(currentMonths, prepared.months);
                            var monthKeys = Object.keys(merged.months).sort();
                            var staleMonths = [];
                            var currentKeys = Object.keys(currentMonths);
                            for (var c = 0; c < currentKeys.length; c++) {
                                if (!hasOwn(merged.months, currentKeys[c])) {
                                    staleMonths.push(currentKeys[c]);
                                }
                            }

                            var mergedTotal = 0;
                            for (var i = 0; i < monthKeys.length; i++) {
                                mergedTotal += merged.months[monthKeys[i]].length;
                            }
                            if (mergedTotal > TOTAL_RECORD_LIMIT) {
                                throw new StoreError(
                                    'LIMIT_REACHED',
                                    'The merged expense data would exceed the transaction limit.',
                                    { count: mergedTotal, limit: TOTAL_RECORD_LIMIT }
                                );
                            }

                            var refundWarnings = validateMergedRefundRelationships(merged.months);
                            if (refundWarnings.length) {
                                throw new StoreError(
                                    'INVALID_INPUT',
                                    'The merged expense data contains an invalid refund relationship',
                                    {
                                        warnings: refundWarnings
                                    }
                                );
                            }

                            var monthChanges = [];
                            if (prepared.count > 0) {
                                for (var m = 0; m < monthKeys.length; m++) {
                                    monthChanges.push({
                                        month: monthKeys[m],
                                        records: merged.months[monthKeys[m]]
                                    });
                                }
                            }
                            for (var d = 0; d < staleMonths.length; d++) {
                                monthChanges.push({
                                    month: staleMonths[d],
                                    records: []
                                });
                            }

                            return persistAtomicExpenseChanges(monthChanges, [
                                { key: 'catalog', value: prepared.catalog },
                                { key: 'settings', value: finalSettings },
                                { key: BUDGETS_META_KEY, value: finalBudgets },
                                { key: RECURRING_META_KEY, value: finalRecurring },
                                { key: PEOPLE_META_KEY, value: finalPeople }
                            ], { advanceGeneration: true }).then(function (written) {
                                prepared.warnings.push.apply(prepared.warnings, written.warnings);
                                state.catalog = prepared.catalog;
                                state.settings = finalSettings;
                                state.budgets = finalBudgets;
                                state.recurring = finalRecurring;
                                state.people = finalPeople;
                                return refreshMonthMeta().then(function () {
                                    return merged;
                                });
                            }).then(function (result) {
                                return {
                                    ok: true,
                                    merged: true,
                                    empty: false,
                                    added: result.added,
                                    updated: result.updated,
                                    kept: result.kept,
                                    months: Object.keys(result.months).length,
                                    skipped: validation.skipped,
                                    truncated: validation.truncated,
                                    warnings: prepared.warnings,
                                    mappedCategories: prepared.mappedCategories,
                                    mappedAccounts: prepared.mappedAccounts
                                };
                            });
                        });
                    });
                });
            });
        }

        function deleteAll() {
            var inFlight = state.initPromise
                ? state.initPromise.then(function () { return null; }, function () { return null; })
                : Promise.resolve();

            return inFlight.then(function () {
                return state.dbPromise ? state.dbPromise.then(function () { return null; }, function () { return null; }) : null;
            }).then(function () {
                return flush();
            }).then(function () {
                return advanceStoreGeneration().then(function () {
                    return idbClear(STORE_MONTHS);
                }).then(function () {
                    return idbClear(STORE_DRAFTS);
                }).then(function () {
                    return idbGetAll(STORE_META);
                }).then(function (entries) {
                    return sequence(entries, function (entry) {
                        if (!entry || entry.k === 'schema' ||
                            entry.k === REPOSITORY_REVISION_KEY ||
                            entry.k === STORE_GENERATION_KEY ||
                            entry.k === FALLBACK_LOCK_KEY) {
                            return null;
                        }
                        return idbDelete(STORE_META, entry.k);
                    });
                });
            }).then(function () {
                if (state.db) {
                    try { state.db.close(); } catch (e) {}
                }
                state.db = null;
                state.dbPromise = null;
                state.initPromise = null;
                state.ready = false;
                state.initError = null;
                state.locked = false;
                state.blockedError = null;
                state.monthEntries = [];
                state.monthCount = 0;
                state.totalCount = 0;
                state.cache = Object.create(null);
                state.monthChains = Object.create(null);
                state.draftChain = null;
                state.budgetChain = null;
                state.recurringChain = null;
                state.peopleChain = null;
                state.catalog = null;
                state.settings = null;
                state.budgets = null;
                state.recurring = null;
                state.people = null;

                return { ok: true, blocked: false };
            });
        }

        function decoratePutResult(result) {
            if (result && result.record) {
                result.record = decorateTransactionForRead(result.record);
            }
            return result;
        }

        // -----------------------------------------------------------------
        // Public repository
        // -----------------------------------------------------------------

        return {
            init: init,
            ensureReady: ensureReady,
            isLocked: isLocked,
            getBlockedError: function () { return state.blockedError; },

            getCatalog: serializeRead(getCatalog),
            saveCatalog: serializeWrite(saveCatalog),
            getSettings: serializeRead(getSettings),
            saveSettings: serializeWrite(saveSettings),

            getBudgets: serializeRead(getBudgets),
            saveBudget: serializeWrite(saveBudget),
            deleteBudget: serializeWrite(deleteBudget),

            getRecurringRules: serializeRead(getRecurringRules),
            saveRecurringRule: serializeWrite(saveRecurringRule),
            deleteRecurringRule: serializeWrite(deleteRecurringRule),

            getPeople: serializeRead(getPeople),
            savePerson: serializeWrite(savePerson),
            deletePerson: serializeWrite(deletePerson),

            listMonths: serializeRead(listMonths),
            monthCount: serializeRead(monthCount),
            loadMonth: serializeRead(loadMonth, decorateTransactionsForRead),
            putTransaction: serializeWrite(function (transaction, options) {
                return putTransaction(transaction, options).then(decoratePutResult);
            }),
            getTransaction: serializeRead(getTransaction, decorateTransactionForRead),
            deleteTransaction: serializeWrite(deleteTransaction),
            listRange: serializeRead(listRange, decorateTransactionsForRead),
            allTransactions: serializeRead(allTransactions, decorateTransactionsForRead),
            countTransactions: serializeRead(countTransactions),
            purgeDeleted: serializeWrite(purgeDeleted),

            putDraft: serializeWrite(putDraft),
            getDraft: serializeRead(getDraft),
            listDrafts: serializeRead(listDrafts),
            deleteDraft: serializeWrite(deleteDraft),
            purgeExpiredDrafts: serializeWrite(purgeExpiredDrafts),
            countDrafts: serializeRead(countDrafts),

            exportBackup: serializeWrite(exportBackup, { bumpRevision: false }),
            replaceAll: serializeWrite(replaceAll, { bumpRevision: false }),
            mergeAll: serializeWrite(mergeAll),
            deleteAll: serializeWrite(deleteAll),
            flush: flush
        };

    }

    return {
        VERSION: VERSION,
        StoreError: StoreError,
        create: createRepository
    };
}));
