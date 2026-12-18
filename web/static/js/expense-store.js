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

        function idbPut(name, value) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readwrite');
                var done = transactionDone(tx, 'DB_WRITE_FAILED', 'The expense database could not be updated');
                tx.objectStore(name).put(value);
                return done.then(function (result) {
                    notifyChanged(name);
                    return result;
                });
            });
        }

        function idbDelete(name, key) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readwrite');
                var done = transactionDone(tx, 'DB_WRITE_FAILED', 'The expense database could not be updated');
                tx.objectStore(name).delete(key);
                return done.then(function (result) {
                    notifyChanged(name);
                    return result;
                });
            });
        }

        function idbClear(name) {
            return openDatabase().then(function () {
                var tx = state.db.transaction(name, 'readwrite');
                var done = transactionDone(tx, 'DB_WRITE_FAILED', 'The expense database could not be updated');
                tx.objectStore(name).clear();
                return done.then(function (result) {
                    notifyChanged(name);
                    return result;
                });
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
                return refreshMonthMeta();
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
                    if (!canWriteNow()) throw lockedError('Vault is read-only');
                    var seed = defaultCatalogValue();
                    return writeMetaJson('catalog', seed).then(function () {
                        state.catalog = seed;
                        return seed;
                    });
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
                    if (!canWriteNow()) throw lockedError('Vault is read-only');
                    var seed = defaultSettings(currentTime());
                    return writeMetaJson('settings', seed).then(function () {
                        state.settings = seed;
                        return seed;
                    });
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
            return state.monthCount;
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

        function putTransaction(transaction, options) {
            var putOptions = isPlainObject(options) ? options : {};

            return requireWritable().then(function () {
                if (!isPlainObject(transaction)) {
                    throw new StoreError('INVALID_INPUT', 'Transaction must be an object');
                }

                var record = core.normalizeTransaction(transaction);
                if (!record) {
                    throw new StoreError('INVALID_INPUT', 'Transaction could not be normalized');
                }
                var validation = core.validateTransaction(record);
                if (!validation.ok) {
                    throw new StoreError('INVALID_INPUT', 'Transaction is invalid', {
                        errors: validation.errors,
                        warnings: validation.warnings
                    });
                }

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

                return persistMonth(month, destination).then(function (written) {
                    if (written.warning) warnings.push(written.warning);

                    var result = {
                        ok: true,
                        record: record,
                        month: month,
                        previousMonth: oldMonth || null,
                        moved: !!(oldMonth && oldMonth !== month),
                        warnings: warnings
                    };

                    if (!oldMonth || oldMonth === month) {
                        return refreshMonthMeta().then(function () {
                            return result;
                        });
                    }

                    return loadMonthInternal(oldMonth).then(function (sourceLoaded) {
                        var source = sourceLoaded.slice();
                        var sourceAt = indexOfRecord(source, record.id);
                        if (sourceAt === -1) {
                            return refreshMonthMeta().then(function () {
                                return result;
                            });
                        }
                        source.splice(sourceAt, 1);
                        return persistMonth(oldMonth, source).then(function () {
                            return refreshMonthMeta().then(function () {
                                return result;
                            });
                        });
                    });
                });
            });
        }

        function deleteTransaction(id, month, hard) {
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

            return requireWritable().then(function () {
                return flush();
            }).then(function () {
                return refreshMonthMeta();
            }).then(function (entries) {
                return sequence(entries, function (entry) {
                    return runChained([entry.m], function () {
                        return loadMonthInternal(entry.m).then(function (records) {
                            var kept = [];
                            var changed = false;
                            for (var i = 0; i < records.length; i++) {
                                var record = records[i];
                                if (record && record.deletedAt &&
                                    parseIsoMs(record.deletedAt) <= cutoff) {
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
                includeDrafts ? idbGetAll(STORE_DRAFTS) : Promise.resolve(null)
            ]).then(function (values) {
                return {
                    months: values[0] || [],
                    catalog: values[1] || null,
                    settings: values[2] || null,
                    budgets: values[3] || null,
                    recurring: values[4] || null,
                    people: values[5] || null,
                    drafts: values[6]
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
                return refreshMonthMeta();
            });
        }

        function runWithRollback(task, includeDrafts) {
            return snapshotRaw(includeDrafts).then(function (snapshot) {
                return task().then(function (result) {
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

                            return runWithRollback(function () {
                                var writeMonths = prepared.count > 0
                                    ? sequence(monthKeys, function (month) {
                                        return persistMonth(month, merged.months[month]);
                                    })
                                    : Promise.resolve();

                                return writeMonths.then(function () {
                                    return sequence(staleMonths, function (month) {
                                        return idbDelete(STORE_MONTHS, month).then(function () {
                                            delete state.cache[month];
                                        });
                                    });
                                }).then(function () {
                                    return writeMetaJson('catalog', prepared.catalog);
                                }).then(function () {
                                    state.catalog = prepared.catalog;
                                    return writeMetaJson('settings', finalSettings);
                                }).then(function () {
                                    state.settings = finalSettings;
                                    return writeMetaJson(BUDGETS_META_KEY, finalBudgets);
                                }).then(function () {
                                    state.budgets = finalBudgets;
                                    return writeMetaJson(RECURRING_META_KEY, finalRecurring);
                                }).then(function () {
                                    state.recurring = finalRecurring;
                                    return writeMetaJson(PEOPLE_META_KEY, finalPeople);
                                }).then(function () {
                                    state.people = finalPeople;
                                    return refreshMonthMeta();
                                }).then(function () {
                                    return merged;
                                });
                            }, false).then(function (result) {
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
                if (state.db) {
                    try {
                        state.db.close();
                    } catch (e) {
                        // The connection is being discarded anyway.
                    }
                }
                state.db = null;
                state.dbPromise = null;

                if (!idb) return { blocked: false };

                return new Promise(function (resolve, reject) {
                    var request;
                    try {
                        request = idb.deleteDatabase(dbName);
                    } catch (e) {
                        reject(mapIdbError(e, 'DB_DELETE_FAILED', 'The expense database could not be deleted'));
                        return;
                    }

                    var settled = false;
                    function finish(result) {
                        if (settled) return;
                        settled = true;
                        resolve(result);
                    }

                    request.onsuccess = function () {
                        finish({ blocked: false });
                    };
                    request.onerror = function () {
                        if (settled) return;
                        settled = true;
                        reject(mapIdbError(request.error, 'DB_DELETE_FAILED', 'The expense database could not be deleted'));
                    };
                    request.onblocked = function () {
                        finish({ blocked: true });
                    };
                });
            }).then(function (result) {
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

                return { ok: true, blocked: !!(result && result.blocked) };
            });
        }

        // -----------------------------------------------------------------
        // Public repository
        // -----------------------------------------------------------------

        return {
            init: init,
            ensureReady: ensureReady,
            isLocked: isLocked,
            getBlockedError: function () { return state.blockedError; },

            getCatalog: getCatalog,
            saveCatalog: saveCatalog,
            getSettings: getSettings,
            saveSettings: saveSettings,

            getBudgets: getBudgets,
            saveBudget: saveBudget,
            deleteBudget: deleteBudget,

            getRecurringRules: getRecurringRules,
            saveRecurringRule: saveRecurringRule,
            deleteRecurringRule: deleteRecurringRule,

            getPeople: getPeople,
            savePerson: savePerson,
            deletePerson: deletePerson,

            listMonths: listMonths,
            monthCount: monthCount,
            loadMonth: loadMonth,
            putTransaction: putTransaction,
            getTransaction: getTransaction,
            deleteTransaction: deleteTransaction,
            listRange: listRange,
            allTransactions: allTransactions,
            countTransactions: countTransactions,
            purgeDeleted: purgeDeleted,

            putDraft: putDraft,
            getDraft: getDraft,
            listDrafts: listDrafts,
            deleteDraft: deleteDraft,
            purgeExpiredDrafts: purgeExpiredDrafts,
            countDrafts: countDrafts,

            exportBackup: exportBackup,
            replaceAll: replaceAll,
            mergeAll: mergeAll,
            deleteAll: deleteAll,
            flush: flush
        };

    }

    return {
        VERSION: VERSION,
        StoreError: StoreError,
        create: createRepository
    };
}));
