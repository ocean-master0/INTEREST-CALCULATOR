/**
 * Advanced Calculator Application
 * Features: Interest Calculator, EMI Calculator, Comparison Mode, Normal Calculator
 * With History, Charts, PDF Export, WhatsApp Share, Sound Effects
 */

document.addEventListener('DOMContentLoaded', () => {
    // ============================================================
    // HTML-escaping helper — always use this when interpolating
    // user-supplied text (e.g. bill-split person/item names) into
    // innerHTML. Without it, a name like "><img src=x onerror=...>"
    // typed into a text field would execute as script (self-XSS).
    // ============================================================

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ---------- language (declared early: init code below may translate) ----------

    const UI_LANG_KEY = 'ic_ui_lang';
    let uiLang = localStorage.getItem(UI_LANG_KEY) === 'hi' ? 'hi' : 'en';

    function L(en, hi) {
        return uiLang === 'hi' ? hi : en;
    }

    function setUiLang(lang) {
        uiLang = lang === 'hi' ? 'hi' : 'en';
        try { localStorage.setItem(UI_LANG_KEY, uiLang); } catch (e) {}
    }

    // ============================================================
    // Performance helpers (lazy vendor loading, tab-visibility handling)
    // ============================================================
    const VENDOR = { chart: 'static/vendor/chart.umd.min.js', jspdf: 'static/vendor/jspdf.umd.min.js' };
    const _vendorP = {};
    function loadVendor(name) {
        if (!_vendorP[name]) {
            _vendorP[name] = new Promise((res, rej) => {
                const s = document.createElement('script');
                s.src = VENDOR[name]; s.async = true;
                s.onload = res;
                s.onerror = () => { delete _vendorP[name]; rej(new Error('Could not load ' + name)); };
                document.head.appendChild(s);
            });
        }
        return _vendorP[name];
    }

    // Pause CSS animations + flush pending writes when the app is backgrounded
    function onAppHidden() { flushHistory(); flushResults(); fsFlush(); flushVault(); }
    document.addEventListener('visibilitychange', () => {
        document.documentElement.classList.toggle('app-hidden', document.hidden);
        if (document.hidden) onAppHidden();
    });
    addEventListener('pagehide', onAppHidden);

    // ============================================================
    // Splash Screen — Fade out on first paint
    // ============================================================
    
    requestAnimationFrame(() => setTimeout(() => {
        const splash = document.getElementById('splash-screen');
        if (splash) {
            splash.classList.add('hidden');
            // remove from DOM so its infinite animations stop costing battery
            setTimeout(() => splash.remove(), 600);
        }
    }, 350));
    
    // ============================================================
    // Service Worker Registration (PWA)
    // Inside the Capacitor APK everything is already bundled locally,
    // so a service worker adds nothing and risks serving stale cached
    // assets after an app update — only register it when running as a
    // plain browser PWA.
    // ============================================================

    const isCapacitor = typeof window !== 'undefined' && !!window.Capacitor;

    if ('serviceWorker' in navigator && !isCapacitor) {
        navigator.serviceWorker.register('/sw.js')
            .then((registration) => {
                // Auto-refresh when a new service worker takes control
                // (ensures users get updated assets like new manifest/icons)
                registration.addEventListener('updatefound', () => {
                    const newWorker = registration.installing;
                    if (!newWorker) return;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            newWorker.postMessage({ type: 'SKIP_WAITING' });
                        }
                    });
                });
            })
            .catch(() => {});

        navigator.serviceWorker.addEventListener('controllerchange', () => {
            window.location.reload();
        });
    }

    // ============================================================
    // DOM Element References
    // ============================================================
    
    const elements = {
        // Interest Calculator
        interestForm: document.getElementById('interest-form'),
        interestResult: document.getElementById('interest-result'),
        interestProgress: document.getElementById('interest-progress'),
        interestSkeleton: document.getElementById('interest-skeleton'),
        interestTypeInput: document.getElementById('interest_type'),
        frequencyGroup: document.getElementById('frequency-group'),
        sliderTrack: document.querySelector('.slider-track'),
        resultActions: document.getElementById('result-actions'),
        shareButton: document.getElementById('share-result'),
        whatsappButton: document.getElementById('whatsapp-share'),
        pdfButton: document.getElementById('download-pdf'),
        clearButton: document.getElementById('clear-interest'),
        breakdownContainer: document.getElementById('breakdown-container'),
        breakdownTable: document.getElementById('breakdown-table'),
        chartContainer: document.getElementById('chart-container'),
        
        // EMI Calculator
        emiForm: document.getElementById('emi-form'),
        emiResult: document.getElementById('emi-result'),
        emiSkeleton: document.getElementById('emi-skeleton'),
        emiBreakdown: document.getElementById('emi-breakdown'),
        emiMonthly: document.getElementById('emi-monthly'),
        emiTotalInterest: document.getElementById('emi-total-interest'),
        emiTotalPayment: document.getElementById('emi-total-payment'),
        emiChartContainer: document.getElementById('emi-chart-container'),
        emiWhatsapp: document.getElementById('emi-whatsapp'),
        emiPdf: document.getElementById('emi-pdf'),
        emiActions: document.getElementById('emi-actions'),
        clearEmi: document.getElementById('clear-emi'),
        
        // Comparison Mode
        compareForm: document.getElementById('compare-form'),
        compareResults: document.getElementById('compare-results'),
        compareSimpleInterest: document.getElementById('compare-simple-interest'),
        compareSimpleTotal: document.getElementById('compare-simple-total'),
        compareCompoundInterest: document.getElementById('compare-compound-interest'),
        compareCompoundTotal: document.getElementById('compare-compound-total'),
        compareDifference: document.getElementById('compare-difference-value'),
        compareDifferenceLabel: document.getElementById('compare-difference-label'),
        compareChartContainer: document.getElementById('compare-chart-container'),
        clearCompare: document.getElementById('clear-compare'),
        
        // Normal Calculator
        calcDisplay: document.getElementById('calc-display'),
        expressionSpan: document.getElementById('expression'),
        resultSpan: document.getElementById('result'),
        
        // History Sidebar
        historySidebar: document.getElementById('history-sidebar'),
        historyOverlay: document.getElementById('history-overlay'),
        historyList: document.getElementById('history-list'),
        historyCount: document.getElementById('history-count'),
        historySearchInput: document.getElementById('history-search-input'),
        historySearchClear: document.getElementById('history-search-clear'),
        openHistory: document.getElementById('open-history'),
        closeHistory: document.getElementById('close-history'),
        clearHistory: document.getElementById('clear-history'),
        
        // Sound Toggle
        soundToggle: document.getElementById('sound-toggle'),
        soundOnIcon: document.getElementById('sound-on-icon'),
        soundOffIcon: document.getElementById('sound-off-icon'),
        clickSound: document.getElementById('click-sound'),
        
        // Date Mode
        dateModeToggle: document.getElementById('date-mode-toggle'),
        togglePill: document.getElementById('toggle-pill'),
        dtIcon: document.getElementById('dt-icon'),
        manualTimeGroup: document.getElementById('manual-time-group'),
        dateRangeGroup: document.getElementById('date-range-group'),
        startDateInput: document.getElementById('start-date'),
        endDateInput: document.getElementById('end-date'),
        calculatedPeriod: document.getElementById('calculated-period'),
        periodText: document.getElementById('period-text'),
        periodSubText: document.getElementById('period-sub-text'),

        // Settlement
        collectionAmount: document.getElementById('collection-amount'),
        totalCharges: document.getElementById('total-charges'),
        settlenowCharges: document.getElementById('settlenow-charges'),
        sDisplayCollection: document.getElementById('s-display-collection'),
        sDisplayCharges: document.getElementById('s-display-charges'),
        sDisplaySettlenow: document.getElementById('s-display-settlenow'),
        sDisplayDeducted: document.getElementById('s-display-deducted'),
        sDisplaySettlement: document.getElementById('s-display-settlement'),
        sDisplayPercent: document.getElementById('s-display-percent'),
        settlementSummary: document.getElementById('settlement-summary'),
        settlementActions: document.getElementById('settlement-actions'),
        settlementPdf: document.getElementById('settlement-pdf'),
        settlementShare: document.getElementById('settlement-share'),
        settlementModeSlider: document.getElementById('settlement-mode-slider'),
        settlementModeInput: document.getElementById('settlement-mode'),
        settlementForward: document.getElementById('settlement-forward'),
        settlementReverse: document.getElementById('settlement-reverse'),

        // Reverse Settlement
        revCollectionAmount: document.getElementById('rev-collection-amount'),
        revAvailable: document.getElementById('rev-available'),
        rDisplayCollection: document.getElementById('r-display-collection'),
        rDisplayAvailable: document.getElementById('r-display-available'),
        rDisplayDeducted: document.getElementById('r-display-deducted'),
        rDisplayPercent: document.getElementById('r-display-percent'),
        reverseSummary: document.getElementById('reverse-summary'),
        revSettlementActions: document.getElementById('rev-settlement-actions'),
        revSettlementPdf: document.getElementById('rev-settlement-pdf'),
        revSettlementShare: document.getElementById('rev-settlement-share'),

        // Bill Split
        splitForm: document.getElementById('split-form'),
        splitTotal: document.getElementById('split-total'),
        splitPeople: document.getElementById('split-people'),
        peopleMinus: document.getElementById('people-minus'),
        peoplePlus: document.getElementById('people-plus'),
        peopleDetails: document.getElementById('people-details'),
        splitModeChips: document.getElementById('split-mode-chips'),
        splitModeInput: document.getElementById('split-mode'),
        itemsSection: document.getElementById('items-section'),
        itemsList: document.getElementById('items-list'),
        addItemBtn: document.getElementById('add-item-btn'),
        splitTax: document.getElementById('split-tax'),
        splitTip: document.getElementById('split-tip'),
        splitDiscount: document.getElementById('split-discount'),
        roundToggle: document.getElementById('round-toggle'),
        splitTaxToggle: document.getElementById('split-tax-toggle'),
        splitTaxMode: document.getElementById('split-tax-mode'),
        clearSplit: document.getElementById('clear-split'),
        splitResult: document.getElementById('split-result'),
        splitSkeleton: document.getElementById('split-skeleton'),
        splitBreakdown: document.getElementById('split-breakdown'),
        splitPeopleResult: document.getElementById('split-people-result'),
        splitSubtotal: document.getElementById('s-breakdown-subtotal'),
        splitTaxDisplay: document.getElementById('s-breakdown-tax'),
        splitTipDisplay: document.getElementById('s-breakdown-tip'),
        splitDiscountDisplay: document.getElementById('s-breakdown-discount'),
        splitTotalDisplay: document.getElementById('s-breakdown-total'),
        splitSettlement: document.getElementById('split-settlement'),
        splitSettlementBody: document.getElementById('split-settlement-body'),
        splitActions: document.getElementById('split-actions'),
        splitShare: document.getElementById('split-share'),
        splitWhatsapp: document.getElementById('split-whatsapp'),

        // Discount Calculator
        discountForm: document.getElementById('discount-form'),
        discountPrice: document.getElementById('discount-price'),
        discountPct: document.getElementById('discount-pct'),
        discountPresets: document.getElementById('discount-presets'),
        clearDiscount: document.getElementById('clear-discount'),
        discountResult: document.getElementById('discount-result'),
        dSavePct: document.getElementById('d-save-pct'),
        dSaveAmount: document.getElementById('d-save-amount'),
        dOriginal: document.getElementById('d-original'),
        dDiscountAmt: document.getElementById('d-discount-amt'),
        dFinal: document.getElementById('d-final'),
        discountActions: document.getElementById('discount-actions'),
        discountShare: document.getElementById('discount-share'),
        discountWhatsapp: document.getElementById('discount-whatsapp')
    };

    // ============================================================
    // Application State
    // ============================================================
    
    let calcState = {
        expression: '',
        isResultState: false
    };
    
    let splitState = {
        peopleCount: 2,
        personNames: ['Person 1', 'Person 2'],
        mode: 'equal',
        items: [],
        roundOff: false,
        proportionalTax: true,
        currentResult: null
    };

    let appState = {
        soundEnabled: localStorage.getItem('soundEnabled') !== 'false',
        history: [],
        currentResult: null,
        currentEmiResult: null,
        currentSettlementResult: null,
        currentRevSettlementResult: null,
        currentSplitResult: null,
        currentDiscountResult: null,
        interestChart: null,
        emiChart: null,
        compareChart: null,
        isDateMode: false
    };

    // Separate state for each settlement mode (Issue 3: preserve values on mode switch)
    let forwardState = { collectionAmount: '', totalCharges: '', settlenowCharges: '' };
    let reverseState = { collectionAmount: '', available: '' };

    // ============================================================
    // External File Mirror — non-sensitive settings only
    // History, last results and saved items live in the encrypted
    // vault now; nothing sensitive is written to external storage.
    // ============================================================

    const fsPlugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) || null;
    const FS_MIRRORED_KEYS = ['fontSize', 'soundEnabled'];

    const _fsPending = new Set();
    let _fsTimer = null;
    function fsMirror(key) {
        if (!fsPlugin || FS_MIRRORED_KEYS.indexOf(key) === -1) return;
        _fsPending.add(key);
        clearTimeout(_fsTimer);
        _fsTimer = setTimeout(fsFlush, 1500);   // batch disk writes
    }
    function fsFlush() {
        if (!fsPlugin) return;
        clearTimeout(_fsTimer);
        _fsPending.forEach(key => {
            const value = localStorage.getItem(key);
            if (value === null) return;
            fsPlugin.writeFile({ path: `${key}.json`, directory: 'EXTERNAL', data: value, encoding: 'utf8', recursive: true })
                .catch(() => { /* best-effort mirror */ });
        });
        _fsPending.clear();
    }

    // Remove plaintext history/results mirrors left by older builds.
    async function cleanupLegacyMirrors(force) {
        if (!fsPlugin) return;
        if (!force && localStorage.getItem('ic_mirror_cleanup_v1') === '1') return;
        for (const name of ['calcHistory.json', 'calcResults.json']) {
            try { await fsPlugin.deleteFile({ path: name, directory: 'EXTERNAL' }); } catch (e) { /* already gone */ }
        }
        try { localStorage.setItem('ic_mirror_cleanup_v1', '1'); } catch (e) {}
    }

    // ============================================================
    // Encrypted vault — saved items, history, last results
    // AES-GCM (WebCrypto), fresh 12-byte IV per write, versioned
    // payload, one serialized write queue per key. On Android the
    // raw key lives in the Android Keystore through SecureStorage;
    // browsers keep a non-extractable CryptoKey in IndexedDB.
    // ============================================================

    const VAULT_KEYS = {
        saved: 'ic_saved_v1',
        history: 'ic_history_v1',
        results: 'ic_results_v1',
        ledger: 'ic_ledger_v1'
    };
    const VAULT_KEY_NAMES = Object.keys(VAULT_KEYS);
    const VAULT_PREFIX = 'enc:v1:';
    const VAULT_LEGACY_PREFIX = 'enc:';
    const VAULT_BAK = '.bak';
    const VAULT_DB_NAME = 'ic_keys';
    const VAULT_DB_STORE = 'k';
    const VAULT_DB_KEY = 'main';
    const VAULT_SECURE_KEY = 'ic_vault_key_v1';
    const VAULT_SECURE_PREFIX = 'capacitor-storage_';
    const VAULT_SUPPORTED = !!(window.crypto && window.crypto.subtle && window.crypto.getRandomValues);

    let vaultCryptoKey = null;
    let vaultKeyPromise = null;
    let vaultReadOnly = false;
    let vaultLoadPromise = null;
    let vaultUsingNativeKey = false;
    let vaultWarned = false;
    let vaultDb = null;
    let vaultResults = null;
    let appLocked = false;

    const vaultChains = { saved: Promise.resolve(), history: Promise.resolve(), results: Promise.resolve(), ledger: Promise.resolve() };
    const vaultTimers = { saved: null, history: null, results: null, ledger: null };
    const vaultPending = { saved: null, history: null, results: null, ledger: null };

    function vaultNativePlugin() {
        const cap = window.Capacitor;
        if (!cap || !cap.Plugins) return null;
        const native = typeof cap.isNativePlatform === 'function'
            ? cap.isNativePlatform()
            : (cap.platform && cap.platform !== 'web');
        return native ? (cap.Plugins.SecureStorage || null) : null;
    }

    function vaultIdbOpen() {
        if (vaultDb) return Promise.resolve(vaultDb);
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(VAULT_DB_NAME, 1);
            req.onupgradeneeded = () => {
                if (!req.result.objectStoreNames.contains(VAULT_DB_STORE)) {
                    req.result.createObjectStore(VAULT_DB_STORE);
                }
            };
            req.onsuccess = () => {
                vaultDb = req.result;
                resolve(vaultDb);
            };
            req.onerror = () => reject(req.error);
        });
    }

    async function vaultIdbGet(create) {
        if (!window.indexedDB || !VAULT_SUPPORTED) return null;
        const db = await vaultIdbOpen();
        const existing = await new Promise((resolve, reject) => {
            const q = db.transaction(VAULT_DB_STORE).objectStore(VAULT_DB_STORE).get(VAULT_DB_KEY);
            q.onsuccess = () => resolve(q.result);
            q.onerror = () => reject(q.error);
        });
        if (existing) return existing;
        if (!create) return null;
        const key = await crypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
        );
        await new Promise((resolve) => {
            const tx = db.transaction(VAULT_DB_STORE, 'readwrite');
            tx.objectStore(VAULT_DB_STORE).put(key, VAULT_DB_KEY);
            tx.oncomplete = resolve;
            tx.onerror = resolve;
        });
        return key;
    }

    async function vaultDropIdbKey() {
        if (!window.indexedDB) return;
        try {
            // Do not create an empty key database on a fresh install.
            if (!vaultDb && indexedDB.databases) {
                const dbs = await indexedDB.databases();
                if (!dbs.some((db) => db.name === VAULT_DB_NAME)) return;
            }
            const db = vaultDb || await vaultIdbOpen();
            await new Promise((resolve) => {
                const tx = db.transaction(VAULT_DB_STORE, 'readwrite');
                tx.objectStore(VAULT_DB_STORE).delete(VAULT_DB_KEY);
                tx.oncomplete = resolve;
                tx.onerror = resolve;
            });
        } catch (e) { /* best effort */ }
    }

    async function vaultNativeRawKey(create) {
        const plugin = vaultNativePlugin();
        if (!plugin) return null;
        const prefixedKey = VAULT_SECURE_PREFIX + VAULT_SECURE_KEY;
        try {
            const res = await plugin.internalGetItem({ prefixedKey, sync: false });
            const data = res && res.data;
            if (typeof data === 'string' && data) return b64ToBytes(data);
            if (!create) return null;
            const raw = crypto.getRandomValues(new Uint8Array(32));
            await plugin.internalSetItem({ prefixedKey, data: bufToB64(raw.buffer), sync: false });
            return raw;
        } catch (e) {
            return null;
        }
    }

    async function vaultEnsureKey() {
        if (vaultCryptoKey) return vaultCryptoKey;
        if (!VAULT_SUPPORTED) return null;
        if (!vaultKeyPromise) {
            vaultKeyPromise = (async () => {
                const raw = await vaultNativeRawKey(true);
                if (raw) {
                    vaultUsingNativeKey = true;
                    return crypto.subtle.importKey(
                        'raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']
                    );
                }
                return vaultIdbGet(true);
            })().then((key) => {
                vaultCryptoKey = key;
                return key;
            }).catch(() => {
                vaultKeyPromise = null;
                return null;
            });
        }
        return vaultKeyPromise;
    }

    async function vaultEncryptJson(json) {
        const key = await vaultEnsureKey();
        if (!key) return null;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plain = new TextEncoder().encode('{"v":1,"d":' + json + '}');
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
        return VAULT_PREFIX + bufToB64(iv) + '.' + bufToB64(ct);
    }

    async function vaultDecryptRaw(raw, keyOverride) {
        const key = keyOverride || await vaultEnsureKey();
        if (!key) throw new Error('No vault key');
        let body = String(raw || '');
        if (body.indexOf(VAULT_PREFIX) === 0) body = body.slice(VAULT_PREFIX.length);
        else if (body.indexOf(VAULT_LEGACY_PREFIX) === 0) body = body.slice(VAULT_LEGACY_PREFIX.length);
        else throw new Error('Not encrypted');
        const parts = body.split('.');
        if (parts.length !== 2) throw new Error('Bad vault format');
        const plain = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: b64ToBytes(parts[0]) },
            key,
            b64ToBytes(parts[1])
        );
        const parsed = JSON.parse(new TextDecoder().decode(plain));
        if (parsed && typeof parsed === 'object' && parsed.v === 1 &&
            Object.prototype.hasOwnProperty.call(parsed, 'd')) {
            return parsed.d;
        }
        return parsed;
    }

    // Decrypt with the current key, falling back to the old IDB-only
    // key so an interrupted native-key migration never loses data.
    async function vaultDecryptStored(raw) {
        try {
            return { value: await vaultDecryptRaw(raw), legacy: false };
        } catch (e) {
            const legacyKey = await vaultIdbGet(false);
            if (!legacyKey) throw e;
            return { value: await vaultDecryptRaw(raw, legacyKey), legacy: true };
        }
    }

    // Migration helper: throws on failure so callers can keep the
    // plaintext original instead of deleting it.
    async function vaultWriteImmediate(kind, json) {
        if (vaultReadOnly) throw new Error('Vault is read-only');
        const enc = await vaultEncryptJson(json);
        if (!enc) throw new Error('Encryption unavailable');
        localStorage.setItem(VAULT_KEYS[kind], enc);
    }

    function vaultWriteNow(kind, json) {
        const run = vaultChains[kind].then(async () => {
            if (vaultReadOnly) return false;
            try {
                const enc = await vaultEncryptJson(json);
                // Fail closed: never fall back to a plaintext blob.
                if (!enc) throw new Error('Encryption unavailable');
                localStorage.setItem(VAULT_KEYS[kind], enc);
                return true;
            } catch (e) {
                // Keep the newest value in memory and retry on the next
                // save/flush instead of writing unencrypted data.
                vaultPending[kind] = json;
                if (!vaultWarned) {
                    vaultWarned = true;
                    showAppToast(L('Could not save securely — will retry', 'सुरक्षित सेव नहीं हो सका — फिर कोशिश होगी'));
                }
                return false;
            }
        }).catch(() => false);
        vaultChains[kind] = run;
        return run;
    }

    // Immediate write used by actions that must know whether the data
    // actually reached the encrypted vault (e.g. saving a new item).
    function vaultSetNow(kind, value) {
        if (vaultReadOnly || !VAULT_KEYS[kind]) return Promise.resolve(false);
        let json;
        try { json = JSON.stringify(value); } catch (e) { return Promise.resolve(false); }
        if (vaultTimers[kind]) {
            clearTimeout(vaultTimers[kind]);
            vaultTimers[kind] = null;
        }
        vaultPending[kind] = null;
        return vaultWriteNow(kind, json);
    }

    function vaultSet(kind, value) {
        if (vaultReadOnly || !VAULT_KEYS[kind]) return;
        let json;
        try { json = JSON.stringify(value); } catch (e) { return; }
        vaultPending[kind] = json;
        clearTimeout(vaultTimers[kind]);
        vaultTimers[kind] = setTimeout(() => {
            vaultTimers[kind] = null;
            const pending = vaultPending[kind];
            vaultPending[kind] = null;
            if (pending != null) vaultWriteNow(kind, pending);
        }, 300);
    }

    function flushVault(kind) {
        const kinds = kind ? [kind] : VAULT_KEY_NAMES;
        kinds.forEach((name) => {
            if (vaultTimers[name]) {
                clearTimeout(vaultTimers[name]);
                vaultTimers[name] = null;
            }
            if (vaultPending[name] != null) {
                const pending = vaultPending[name];
                vaultPending[name] = null;
                vaultWriteNow(name, pending);
            }
        });
    }

    function vaultFail(storageKey, raw) {
        vaultReadOnly = true;
        try {
            if (raw) localStorage.setItem(storageKey + VAULT_BAK, raw);
        } catch (e) { /* backup is best effort */ }
        showAppToast(L('Saved data could not be decrypted', 'सेव डेटा डिक्रिप्ट नहीं हो सका'));
    }

    async function vaultLoad() {
        if (vaultLoadPromise) return vaultLoadPromise;
        vaultLoadPromise = (async () => {
            // No eager key creation: an empty install (or a just-wiped
            // app) should not leave a fresh key in IndexedDB until the
            // user actually saves something.

            // ---- saved items ----
            const savedRaw = localStorage.getItem(VAULT_KEYS.saved);
            if (savedRaw) {
                try {
                    let parsed;
                    let rewrite = false;
                    if (savedRaw.indexOf(VAULT_PREFIX) === 0 ||
                        savedRaw.indexOf(VAULT_LEGACY_PREFIX) === 0) {
                        const decoded = await vaultDecryptStored(savedRaw);
                        parsed = decoded.value;
                        rewrite = decoded.legacy || savedRaw.indexOf(VAULT_PREFIX) !== 0;
                    } else {
                        parsed = JSON.parse(savedRaw);
                        rewrite = true;
                    }
                    if (Array.isArray(parsed)) {
                        savedItems = parsed.map(normalizeSavedItem).filter(Boolean);
                        if (rewrite) {
                            try { await vaultWriteImmediate('saved', JSON.stringify(parsed)); } catch (e) {}
                        }
                    }
                } catch (e) {
                    vaultFail(VAULT_KEYS.saved, savedRaw);
                }
            }

            // ---- history (plaintext migration is idempotent) ----
            let historyData = null;
            const histRaw = localStorage.getItem(VAULT_KEYS.history);
            if (histRaw) {
                try {
                    const decoded = await vaultDecryptStored(histRaw);
                    historyData = decoded.value;
                    if ((decoded.legacy || histRaw.indexOf(VAULT_PREFIX) !== 0) && Array.isArray(historyData)) {
                        try { await vaultWriteImmediate('history', JSON.stringify(historyData)); } catch (e) {}
                    }
                } catch (e) {
                    vaultFail(VAULT_KEYS.history, histRaw);
                }
            }
            if (!historyData) {
                const legacy = localStorage.getItem('calcHistory');
                if (legacy) {
                    try {
                        const parsed = JSON.parse(legacy);
                        if (Array.isArray(parsed)) {
                            historyData = parsed;
                            await vaultWriteImmediate('history', JSON.stringify(parsed));
                            localStorage.removeItem('calcHistory');
                        }
                    } catch (e) { /* keep plaintext for next run */ }
                }
            }
            if (Array.isArray(historyData)) appState.history = historyData;

            // ---- last results ----
            let resultsData = null;
            const resRaw = localStorage.getItem(VAULT_KEYS.results);
            if (resRaw) {
                try {
                    const decoded = await vaultDecryptStored(resRaw);
                    resultsData = decoded.value;
                    if ((decoded.legacy || resRaw.indexOf(VAULT_PREFIX) !== 0) &&
                        resultsData && typeof resultsData === 'object') {
                        try { await vaultWriteImmediate('results', JSON.stringify(resultsData)); } catch (e) {}
                    }
                } catch (e) {
                    vaultFail(VAULT_KEYS.results, resRaw);
                }
            }
            if (!resultsData) {
                const legacy = localStorage.getItem('calcResults');
                if (legacy) {
                    try {
                        const parsed = JSON.parse(legacy);
                        if (parsed && typeof parsed === 'object') {
                            resultsData = parsed;
                            await vaultWriteImmediate('results', JSON.stringify(parsed));
                            localStorage.removeItem('calcResults');
                        }
                    } catch (e) { /* keep plaintext for next run */ }
                }
            }
            if (resultsData && typeof resultsData === 'object') vaultResults = resultsData;

            // ---- khata / ledger ----
            const ledgerRaw = localStorage.getItem(VAULT_KEYS.ledger);
            if (ledgerRaw) {
                try {
                    const decoded = await vaultDecryptStored(ledgerRaw);
                    if (Array.isArray(decoded.value)) {
                        ledgerBills = decoded.value.map(normalizeLedgerBill).filter(Boolean);
                        if (decoded.legacy || ledgerRaw.indexOf(VAULT_PREFIX) !== 0) {
                            try { await vaultWriteImmediate('ledger', JSON.stringify(ledgerBills)); } catch (e) {}
                        }
                    }
                } catch (e) {
                    vaultFail(VAULT_KEYS.ledger, ledgerRaw);
                }
            }
            ledgerLoaded = true;

            // The native key replaced the old IDB-only key; remove it.
            if (vaultUsingNativeKey) await vaultDropIdbKey();

            savedLoaded = true;
            if (!appLocked) {
                renderSavedLists();
                renderLedger();
                renderHistory();
                if (vaultResults) restoreResultsFromStorage(vaultResults);
            }
        })();
        return vaultLoadPromise;
    }

    async function vaultStartFresh() {
        await Promise.all(Object.values(vaultChains));
        vaultReadOnly = false;
        VAULT_KEY_NAMES.forEach((kind) => {
            clearTimeout(vaultTimers[kind]);
            vaultTimers[kind] = null;
            vaultPending[kind] = null;
            try {
                localStorage.removeItem(VAULT_KEYS[kind]);
                localStorage.removeItem(VAULT_KEYS[kind] + VAULT_BAK);
            } catch (e) {}
        });
        ['calcHistory', 'calcResults'].forEach((key) => {
            try { localStorage.removeItem(key); } catch (e) {}
        });
        savedItems = [];
        appState.history = [];
        vaultResults = null;
        ledgerBills = [];
        vaultCryptoKey = null;
        vaultKeyPromise = null;
        await cleanupLegacyMirrors(true);
        await sweepExportCache();
        location.reload();
    }

    async function vaultWipe() {
        await Promise.all(Object.values(vaultChains));
        VAULT_KEY_NAMES.forEach((kind) => {
            clearTimeout(vaultTimers[kind]);
            vaultTimers[kind] = null;
            vaultPending[kind] = null;
            try {
                localStorage.removeItem(VAULT_KEYS[kind]);
                localStorage.removeItem(VAULT_KEYS[kind] + VAULT_BAK);
            } catch (e) {}
        });
        ['calcHistory', 'calcResults', 'ic_mirror_cleanup_v1'].forEach((key) => {
            try { localStorage.removeItem(key); } catch (e) {}
        });

        try {
            if (vaultDb) { vaultDb.close(); vaultDb = null; }
            await new Promise((resolve) => {
                const req = indexedDB.deleteDatabase(VAULT_DB_NAME);
                req.onsuccess = resolve;
                req.onerror = resolve;
                req.onblocked = resolve;
            });
        } catch (e) { /* best effort */ }

        const plugin = vaultNativePlugin();
        if (plugin) {
            try {
                await plugin.internalRemoveItem({
                    prefixedKey: VAULT_SECURE_PREFIX + VAULT_SECURE_KEY,
                    sync: false
                });
            } catch (e) { /* best effort */ }
        }

        await cleanupLegacyMirrors(true);
        await sweepExportCache();

        savedItems = [];
        appState.history = [];
        vaultResults = null;
        ledgerBills = [];
        vaultCryptoKey = null;
        vaultKeyPromise = null;
        location.reload();
    }

    // Initialize sound icon
    updateSoundIcon();

    // ============================================================
    // Result Persistence (Issue 8)
    // ============================================================

    var _resT = null;
    function saveResultsToStorage() { clearTimeout(_resT); _resT = setTimeout(() => { _resT = null; saveResultsNow(); }, 500); }
    function flushResults() { if (_resT) { clearTimeout(_resT); _resT = null; saveResultsNow(); } }
    function saveResultsNow() {
        try {
            const data = {
                currentResult: appState.currentResult ? { ...appState.currentResult, text: undefined } : null,
                currentEmiResult: appState.currentEmiResult ? { ...appState.currentEmiResult, text: undefined } : null,
                currentSettlementResult: appState.currentSettlementResult ? { ...appState.currentSettlementResult } : null,
                currentRevSettlementResult: appState.currentRevSettlementResult ? { ...appState.currentRevSettlementResult } : null,
                currentSplitResult: appState.currentSplitResult ? { ...appState.currentSplitResult, text: undefined } : null,
                currentDiscountResult: appState.currentDiscountResult ? { ...appState.currentDiscountResult, text: undefined } : null,
            };
            vaultResults = data;
            vaultSet('results', data);
        } catch (e) {}
    }

    function restoreResultsFromStorage(data) {
        try {
            if (!data || typeof data !== 'object') return;
            if (data.currentResult) {
                appState.currentResult = data.currentResult;
                appState.currentResult.text = '';
                if (elements.interestResult && data.currentResult.principal) {
                    const r0 = data.currentResult;
                    let it = r0.interest, tt = r0.total;
                    if (typeof it !== 'number' || typeof tt !== 'number') {   // older saved data: recompute with time + frequency
                        const U = { Years: 1, Months: 1 / 12, Days: 1 / 365, Minutes: 1 / 525600, Seconds: 1 / 31536000 };
                        const y = (r0.time || 0) * (U[r0.timeUnit] || 1);
                        const n = { Annually: 1, 'Semi-Annually': 2, Quarterly: 4, Monthly: 12 }[r0.frequency] || 1;
                        tt = r0.type === 'compound' ? r0.principal * Math.pow(1 + r0.rate / (100 * n), n * y) : r0.principal * (1 + r0.rate * y / 100);
                        it = tt - r0.principal;
                    }
                    const f = v => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    const typeLabel = r0.type === 'compound'
                        ? L('Compound Interest', 'चक्रवृद्धि ब्याज')
                        : L('Simple Interest', 'साधारण ब्याज');
                    elements.interestResult.innerHTML = `${typeLabel}: ₹${f(it)}<br>${L('Total Amount', 'कुल रकम')}: ₹${f(tt)}`;
                    elements.resultActions?.classList.remove('hidden');
                    // The saved copy strips share text; rebuild it so Share/WhatsApp
                    // still work after the app is reopened.
                    appState.currentResult.text = `${typeLabel}: ₹${f(it)}\n${L('Total Amount', 'कुल रकम')}: ₹${f(tt)}`;
                }
            }
            if (data.currentSplitResult) {
                appState.currentSplitResult = data.currentSplitResult;
                const r0 = data.currentSplitResult;
                if (Array.isArray(r0.shares)) {
                    appState.currentSplitResult.text = generateSplitText(
                        r0.shares, Number(r0.subtotal) || 0, Number(r0.taxAmt) || 0,
                        Number(r0.tipAmt) || 0, Number(r0.discount) || 0,
                        Number(r0.grandTotal) || 0, Array.isArray(r0.names) ? r0.names : splitState.personNames,
                        r0.mode || splitState.mode
                    );
                } else {
                    appState.currentSplitResult.text = '';
                }
            }
            if (data.currentEmiResult) {
                appState.currentEmiResult = data.currentEmiResult;
                const r0 = data.currentEmiResult;
                r0.text = '';
                if (elements.emiMonthly && isFinite(Number(r0.emi))) {
                    elements.emiMonthly.textContent = `₹${Number(r0.emi).toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
                    elements.emiTotalInterest.textContent = `₹${Number(r0.totalInterest).toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
                    elements.emiTotalPayment.textContent = `₹${Number(r0.totalPayment).toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
                    elements.emiBreakdown?.classList.remove('hidden');
                    elements.emiActions?.classList.remove('hidden');
                    r0.text = `EMI Calculator Result\nLoan: ₹${Number(r0.principal).toLocaleString('en-IN')}\nRate: ${r0.rate}% p.a.\nTenure: ${r0.tenure} months\n\nMonthly EMI: ₹${Number(r0.emi).toLocaleString('en-IN', {maximumFractionDigits: 0})}\nTotal Interest: ₹${Number(r0.totalInterest).toLocaleString('en-IN', {maximumFractionDigits: 0})}\nTotal Payment: ₹${Number(r0.totalPayment).toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
                }
            }
        } catch (e) {}
    }

    // ============================================================
    // Haptic Feedback (Issue 5)
    // ============================================================

    function vibrate(pattern = 10) {
        if (navigator.vibrate) {
            try { navigator.vibrate(pattern); } catch (e) {}
        }
    }

    // Wrap playClickSound to include haptics
    const _origPlayClick = playClickSound;
    playClickSound = function() {
        _origPlayClick();
        vibrate(8);
    };

    // ============================================================
    // Animated Number Transitions (Issue 2)
    // ============================================================

    const _anim = new WeakMap();
    function animateValue(element, start, end, prefix, suffix, duration = 300) {
        if (!element) return;
        const prevAnim = _anim.get(element);
        if (prevAnim) cancelAnimationFrame(prevAnim);
        const startTime = performance.now();
        const isFloat = (end % 1) !== 0;

        function step(currentTime) {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const ease = 1 - Math.pow(1 - progress, 3);
            const current = start + (end - start) * ease;

            if (isFloat) {
                element.textContent = (prefix || '') + current.toFixed(2) + (suffix || '');
            } else {
                element.textContent = (prefix || '') + Math.round(current).toLocaleString('en-IN') + (suffix || '');
            }

            if (progress < 1) {
                _anim.set(element, requestAnimationFrame(step));
            }
        }

        _anim.set(element, requestAnimationFrame(step));
    }

    function animateINR(element, newValue, duration = 400) {
        if (!element) return;
        const oldText = element.textContent.replace(/[₹,\s]/g, '') || '0';
        const oldValue = parseFloat(oldText);
        if (isNaN(oldValue)) { element.textContent = '₹' + Number(newValue).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2}); return; }
        animateValue(element, oldValue, newValue, '₹', '', duration);
    }

    function animatePercent(element, newValue, duration = 400) {
        if (!element) return;
        const oldText = element.textContent.replace(/[%,\s]/g, '') || '0';
        const oldValue = parseFloat(oldText);
        if (isNaN(oldValue)) { element.textContent = newValue.toFixed(2) + '%'; return; }
        animateValue(element, oldValue, newValue, '', '%', duration);
    }

    // ============================================================
    // Clear Buttons Inside Inputs (Issue 3)
    // ============================================================

    function addClearButtons() {
        document.querySelectorAll('.input-wrapper input, .input-with-prefix input').forEach(input => {
            if (input.closest('.no-clear')) return;
            const wrapper = input.closest('.input-wrapper') || input.closest('.input-with-prefix');
            if (!wrapper || wrapper.querySelector('.input-clear-btn')) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'input-clear-btn';
            btn.textContent = '\u00D7';
            btn.setAttribute('aria-label', 'Clear input');
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                input.value = '';
                wrapper.classList.remove('filled');
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('blur'));
                input.focus();
                vibrate(5);
            });

            wrapper.appendChild(btn);

            const showHide = () => {
                if (input.value.trim()) {
                    wrapper.classList.add('filled');
                } else {
                    wrapper.classList.remove('filled');
                }
            };

            input.addEventListener('input', showHide);
            input.addEventListener('change', showHide);
            showHide();
        });
    }

    addClearButtons();

    // ============================================================
    // Swipeable Tabs (Issue 1)
    // ============================================================

    function initSwipeTabs() {
        const wrapper = document.getElementById('tab-content-wrapper');
        if (!wrapper) return;

        const tabs = ['interest', 'emi', 'settlement', 'split', 'discount', 'compare', 'normal'];   // 'discount' was missing
        let startX = 0;
        let startY = 0;
        let isSwiping = false;

        wrapper.addEventListener('touchstart', (e) => {
            if (e.target.closest('input, select, textarea, table, canvas, .dp-modal')) { startX = 0; return; }
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            isSwiping = false;
        }, { passive: true });

        wrapper.addEventListener('touchmove', (e) => {
            if (!startX) return;
            const diffX = Math.abs(e.touches[0].clientX - startX);
            const diffY = Math.abs(e.touches[0].clientY - startY);
            if (diffX > diffY && diffX > 30) {
                isSwiping = true;
            }
        }, { passive: true });

        wrapper.addEventListener('touchend', (e) => {
            if (!isSwiping || !startX) return;
            const diffX = e.changedTouches[0].clientX - startX;
            const currentTab = document.querySelector('.tab-content.active')?.id;
            const idx = tabs.indexOf(currentTab);

            if (diffX < -50 && idx < tabs.length - 1) {
                switchToTab(tabs[idx + 1]);
            } else if (diffX > 50 && idx > 0) {
                switchToTab(tabs[idx - 1]);
            }

            startX = 0;
            startY = 0;
            isSwiping = false;
        }, { passive: true });
    }

    initSwipeTabs();

    // ============================================================
    // Font Size Settings (Issue 9)
    // ============================================================

    function applyFontSize(size) {
        const body = document.body;
        body.classList.remove('font-small', 'font-medium', 'font-large');
        body.classList.add('font-' + size);
        localStorage.setItem('fontSize', size);
        fsMirror('fontSize');

        document.querySelectorAll('.font-option').forEach(el => {
            el.classList.toggle('active', el.dataset.size === size);
        });
    }

    const savedFontSize = localStorage.getItem('fontSize') || 'medium';
    applyFontSize(savedFontSize);

    document.querySelectorAll('.font-option').forEach(el => {
        el.addEventListener('click', () => {
            applyFontSize(el.dataset.size);
            vibrate(5);
        });
    });

    // Settings panel toggle
    document.getElementById('settings-toggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const panel = document.getElementById('settings-panel');
        panel?.classList.toggle('hidden');
        vibrate(5);
    });

    document.addEventListener('click', (e) => {
        const panel = document.getElementById('settings-panel');
        const toggle = document.getElementById('settings-toggle');
        if (panel && !panel.classList.contains('hidden') && !panel.contains(e.target) && !toggle?.contains(e.target)) {
            panel.classList.add('hidden');
        }
    });

    // ============================================================
    // Scroll to Top on Tab Change (Issue 4)
    // ============================================================

    function scrollToTop() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function switchToTab(tabId) {
        // Menu-only calculators no longer have a permanent dock button, so
        // activate the panel directly instead of clicking a tab.
        if (!activateTab(tabId, true)) scrollToTop();
    }

    // ============================================================
    // History Restore (Issue 6)
    // ============================================================

    function restoreHistoryItem(item) {
        const data = item.data;
        if (!data) return;

        switch (item.type) {
            case 'Interest': {
                switchToTab('interest');
                if (appState.isDateMode) elements.dateModeToggle?.click();
                if (data.principal) {
                    document.getElementById('principal').value = Number(data.principal).toLocaleString('en-IN');
                    if (data.rate != null) document.getElementById('rate').value = data.rate;
                    if (data.time != null) document.getElementById('time').value = data.time;
                    if (data.timeUnit) document.getElementById('time_unit').value = data.timeUnit;
                    const isCompound = data.type === 'compound';
                    document.getElementById('interest_type').value = isCompound ? 'compound' : 'simple';
                    document.querySelector('.slider-track')?.classList.toggle('active-compound', isCompound);
                    document.getElementById('frequency-group').style.display = isCompound ? 'block' : 'none';
                    if (isCompound && data.frequency) {
                        document.getElementById('frequency').value = data.frequency;
                        document.querySelectorAll('.freq-chip').forEach(c => {
                            c.classList.toggle('active', c.dataset.value === data.frequency);
                        });
                    }
                    // Re-submit to recalculate
                    document.getElementById('interest-form')?.dispatchEvent(new Event('submit'));
                }
                break;
            }
            case 'EMI': {
                switchToTab('emi');
                if (data.principal) {
                    document.getElementById('emi-principal').value = Number(data.principal).toLocaleString('en-IN');
                    if (data.rate != null) document.getElementById('emi-rate').value = data.rate;
                    if (data.tenure) {
                        document.getElementById('emi-tenure').value = data.tenure;
                        document.getElementById('emi-tenure-unit').value = 'Months';
                    }
                    document.getElementById('emi-form')?.dispatchEvent(new Event('submit'));
                }
                break;
            }
            case 'Comparison': {
                switchToTab('compare');
                if (data.principal) {
                    document.getElementById('compare-principal').value = Number(data.principal).toLocaleString('en-IN');
                    if (data.rate) document.getElementById('compare-rate').value = data.rate;
                    if (data.time) document.getElementById('compare-time').value = data.time;
                    // Trigger auto-calc
                    ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
                        document.getElementById(id)?.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                }
                break;
            }
            case 'Bill Split': {
                switchToTab('split');
                if (Array.isArray(data.shares) && data.shares.length) {
                    const shares = data.shares;
                    const names = Array.isArray(data.names) && data.names.length
                        ? data.names.slice()
                        : shares.map((_, i) => `Person ${i + 1}`);
                    let count = parseInt(data.peopleCount, 10);
                    if (!Number.isInteger(count) || count < 2) count = names.length || shares.length;
                    count = Math.max(2, Math.min(10, count));
                    while (names.length < count) names.push(`Person ${names.length + 1}`);
                    names.length = count;

                    splitState.peopleCount = count;
                    splitState.personNames = names;
                    splitState.mode = ['equal', 'custom', 'percent', 'ratio', 'items'].includes(data.mode) ? data.mode : 'equal';
                    splitState.roundOff = !!data.roundOff;
                    splitState.proportionalTax = data.proportionalTax !== false;

                    // History stores the pre-discount total and percentage rates.
                    // Older entries only have absolute tax/tip amounts, so derive
                    // the rates from the stored subtotal instead.
                    const discountAmt = Math.max(0, Number(data.discount) || 0);
                    const storedInputTotal = data.inputTotal == null ? NaN : Number(data.inputTotal);
                    const baseTotal = Number.isFinite(storedInputTotal)
                        ? storedInputTotal
                        : (Number(data.subtotal) || 0) + discountAmt;
                    const storedSubtotal = Number(data.subtotal) || 0;
                    let taxPct = Number(data.taxPct);
                    if (!Number.isFinite(taxPct)) taxPct = storedSubtotal > 0 ? (Number(data.taxAmt) || 0) / storedSubtotal * 100 : 0;
                    let tipPct = Number(data.tipPct);
                    if (!Number.isFinite(tipPct)) tipPct = storedSubtotal > 0 ? (Number(data.tipAmt) || 0) / storedSubtotal * 100 : 0;

                    elements.splitTotal.value = baseTotal > 0 ? baseTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '';
                    elements.splitTax.value = taxPct > 0 ? trimNum(taxPct) : '';
                    elements.splitTip.value = tipPct > 0 ? trimNum(tipPct) : '';
                    elements.splitDiscount.value = discountAmt > 0 ? trimNum(discountAmt) : '';

                    // Mode chips and panels
                    document.querySelectorAll('.split-chip').forEach(c => {
                        c.classList.toggle('active', c.dataset.mode === splitState.mode);
                    });
                    elements.splitModeInput.value = splitState.mode;
                    elements.itemsSection?.classList.toggle('hidden', splitState.mode !== 'items');

                    // Toggles
                    elements.roundToggle.setAttribute('aria-checked', String(splitState.roundOff));
                    elements.roundToggle.classList.toggle('on', splitState.roundOff);
                    elements.roundToggle.querySelector('.toggle-pill')?.classList.toggle('on', splitState.roundOff);
                    elements.roundToggle.querySelector('.toggle-knob')?.classList.toggle('on', splitState.roundOff);
                    elements.splitTaxToggle.setAttribute('aria-checked', String(splitState.proportionalTax));
                    elements.splitTaxToggle.classList.toggle('on', splitState.proportionalTax);
                    elements.splitTaxToggle.querySelector('.toggle-pill')?.classList.toggle('on', splitState.proportionalTax);
                    elements.splitTaxToggle.querySelector('.toggle-knob')?.classList.toggle('on', splitState.proportionalTax);
                    elements.splitTaxMode.value = splitState.proportionalTax ? 'proportional' : 'equal';

                    // Items (old entries may store the assignee name instead of index)
                    elements.itemsList.innerHTML = '';
                    if (splitState.mode === 'items' && Array.isArray(data.items) && data.items.length) {
                        data.items.forEach(item => addItemRow(item.name || '', item.amount || '', item.assignee ?? 0));
                    } else {
                        addItemRow('Item 1', '', 0);
                    }

                    elements.splitPeople.value = String(count);
                    initSplitPeople();

                    if (Array.isArray(data.personValues) &&
                        (splitState.mode === 'custom' || splitState.mode === 'percent' || splitState.mode === 'ratio')) {
                        document.querySelectorAll('.person-value-input').forEach((input, i) => {
                            const v = Number(data.personValues[i]);
                            input.value = Number.isFinite(v) ? String(v) : '';
                        });
                    }

                    calculateSplit();
                }
                break;
            }
            case 'Discount': {
                switchToTab('discount');
                if (data.summary) {
                    if (data.price) elements.discountPrice.value = Number(data.price).toLocaleString('en-IN');
                    if (data.pct != null) {
                        elements.discountPct.value = data.pct;
                        document.querySelectorAll('.discount-chip').forEach(c => {
                            c.classList.toggle('active', c.dataset.pct === String(data.pct));
                        });
                    }
                    calculateDiscount();
                }
                break;
            }
            case 'Calculator': {
                switchToTab('normal');
                let expr = typeof data.expression === 'string' ? data.expression : '';
                if (!expr && typeof data.summary === 'string') {
                    // Older entries only stored the display summary; recover
                    // the raw expression and strip Indian digit grouping.
                    const at = data.summary.lastIndexOf(' = ');
                    if (at > 0) expr = data.summary.slice(0, at).replace(/,/g, '');
                }
                if (expr) {
                    calcState.expression = expr;
                    calcState.isResultState = true;
                    updateCalculatorDisplay(true);
                }
                break;
            }
            case 'Settlement': {
                switchToTab('settlement');
                if (data.mode === 'forward') {
                    // Switch to forward mode
                    const forwardOpt = document.querySelector('#settlement-mode-slider .slider-option[data-mode="forward"]');
                    if (forwardOpt) forwardOpt.click();
                    if (data.collection != null) document.getElementById('collection-amount').value = Number(data.collection).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
                    if (data.charges != null) document.getElementById('total-charges').value = Number(data.charges).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
                    if (data.settlenow != null) document.getElementById('settlenow-charges').value = Number(data.settlenow).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
                    ['collection-amount', 'total-charges', 'settlenow-charges'].forEach(id => {
                        document.getElementById(id)?.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                } else {
                    const reverseOpt = document.querySelector('#settlement-mode-slider .slider-option[data-mode="reverse"]');
                    if (reverseOpt) reverseOpt.click();
                    if (data.collection != null) document.getElementById('rev-collection-amount').value = Number(data.collection).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
                    if (data.available != null) document.getElementById('rev-available').value = Number(data.available).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
                    ['rev-collection-amount', 'rev-available'].forEach(id => {
                        document.getElementById(id)?.dispatchEvent(new Event('input', { bubbles: true }));
                    });
                }
                break;
            }
        }
    }

    // ============================================================
    // Local Interest Calculation (offline — replaces /calculate_interest)
    // Mirrors app.py's calculate_interest() route exactly: same parsing,
    // validation order, error strings and result formatting.
    // ============================================================

    // Pure math lives in calc-core.js so it can be tested in Node.
    const IC_CALC = window.ICCalcCore;

    function parseNumberLocal(value, fieldName) {
        const invalid = () => {
            const fieldHi = fieldName === 'amount' ? 'राशि'
                : fieldName === 'rate' ? 'दर'
                    : fieldName === 'time period' ? 'अवधि' : fieldName;
            return new Error(L(`Please enter a valid ${fieldName}`, `सही ${fieldHi} दर्ज करें`));
        };
        if (value === null || value === undefined) {
            throw invalid();
        }
        if (typeof value !== 'string' || !value.trim()) {
            throw invalid();
        }
        const parsed = parseFloat(value.replace(/,/g, ''));
        if (Number.isNaN(parsed)) {
            throw invalid();
        }
        return parsed;
    }

    // calc-core reports errors in English; localize the fixed strings for Hindi.
    function localizeCalcError(message) {
        if (uiLang !== 'hi' || !message) return message;
        const map = {
            'Please select a valid compounding frequency.': 'सही कंपाउंडिंग आवृत्ति चुनें।',
            'Please select a compounding frequency.': 'कंपाउंडिंग आवृत्ति चुनें।',
            'Result too large to calculate.': 'परिणाम बहुत बड़ा है, गणना नहीं हो सकती।',
            'Please select a time unit.': 'अवधि की इकाई चुनें।',
            'Please select an interest type.': 'ब्याज का प्रकार चुनें।',
            'Please select a valid time unit.': 'सही अवधि इकाई चुनें।',
            'Please enter valid, finite numbers.': 'सही संख्याएं दर्ज करें।',
            'Negative values are not allowed.': 'ऋणात्मक मान नहीं चलेंगे।',
            'Please enter valid values': 'सही मान दर्ज करें',
            'Values are too large to calculate': 'मान बहुत बड़े हैं, गणना नहीं हो सकती',
            'Please select a valid split mode': 'सही स्प्लिट मोड चुनें'
        };
        if (map[message]) return map[message];
        const years = /^Time period is too long \(max (\d+) years\)\.$/.exec(message);
        if (years) return `अवधि बहुत लंबी है (अधिकतम ${years[1]} साल)।`;
        return message;
    }

    // Plain 2-decimal number, Indian grouping (renamed from formatINR, which a second
    // function of the same name further down silently overrode -> "₹x INR" double symbol).
    function formatPlain(value) {
        return value.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function calculateInterestLocal(formData) {
        try {
            const principal = parseNumberLocal(formData.get('principal'), 'amount');
            const rate = parseNumberLocal(formData.get('rate'), 'rate');
            const timeInput = parseNumberLocal(formData.get('time'), 'time period');
            const timeUnit = formData.get('time_unit') || '';
            const interestType = formData.get('interest_type') || '';
            const frequency = formData.get('frequency') || 'Annually';

            const calc = IC_CALC.calculateInterest({
                principal,
                rate,
                time: timeInput,
                timeUnit,
                type: interestType,
                frequency
            });
            if (calc.error) return { error: localizeCalcError(calc.error) };

            const label = interestType === "simple"
                ? L('Simple Interest', 'साधारण ब्याज')
                : L('Compound Interest', 'चक्रवृद्धि ब्याज');
            return {
                result: `${label}: ₹${formatPlain(calc.interest)}<br>${L('Total Amount', 'कुल रकम')}: ₹${formatPlain(calc.total)}`,
                interest: calc.interest, total: calc.total, frequency
            };
        } catch (e) {
            return { error: e.message };
        }
    }

    // ============================================================
    // Sound Effects
    // ============================================================
    
    function playClickSound() {
        if (appState.soundEnabled && elements.clickSound) {
            elements.clickSound.currentTime = 0;
            elements.clickSound.play().catch(() => {});
        }
    }
    
    function updateSoundIcon() {
        if (appState.soundEnabled) {
            elements.soundOnIcon?.classList.remove('hidden');
            elements.soundOffIcon?.classList.add('hidden');
        } else {
            elements.soundOnIcon?.classList.add('hidden');
            elements.soundOffIcon?.classList.remove('hidden');
        }
    }
    
    elements.soundToggle?.addEventListener('click', () => {
        appState.soundEnabled = !appState.soundEnabled;
        localStorage.setItem('soundEnabled', appState.soundEnabled);
        fsMirror('soundEnabled');
        updateSoundIcon();
        playClickSound();
    });

    // ============================================================
    // Date Mode Toggle
    // ============================================================
    
    elements.dateModeToggle?.addEventListener('click', () => {
        playClickSound();
        appState.isDateMode = !appState.isDateMode;
        elements.dateModeToggle.setAttribute('aria-checked', appState.isDateMode);
        elements.togglePill?.classList.toggle('on', appState.isDateMode);
        elements.dateModeToggle?.classList.toggle('on', appState.isDateMode);
        elements.dtIcon?.classList.toggle('on', appState.isDateMode);
        
        if (appState.isDateMode) {
            elements.manualTimeGroup?.classList.add('hidden');
            elements.dateRangeGroup?.classList.add('visible');
            // Set default dates
            const today = new Date();
            if (elements.startDateInput && !elements.startDateInput.value) {
                elements.startDateInput.value = toISO(today);
                const disp = document.getElementById('start-date-display');
                if (disp) { disp.textContent = formatDisplay(today); disp.parentElement.classList.add('filled'); }
            }
            if (elements.endDateInput && !elements.endDateInput.value) {
                const nextYear = new Date(today);
                nextYear.setFullYear(nextYear.getFullYear() + 1);
                elements.endDateInput.value = toISO(nextYear);
                const disp = document.getElementById('end-date-display');
                if (disp) { disp.textContent = formatDisplay(nextYear); disp.parentElement.classList.add('filled'); }
            }
            calculateDateDiff();
        } else {
            elements.manualTimeGroup?.classList.remove('hidden');
            elements.dateRangeGroup?.classList.remove('visible');
            elements.calculatedPeriod?.classList.add('hidden');
        }
    });
    
    function calculateDateDiff() {
        if (!elements.startDateInput?.value || !elements.endDateInput?.value) return null;
        
        const start = new Date(elements.startDateInput.value);
        const end = new Date(elements.endDateInput.value);
        
        if (end <= start) {
            elements.calculatedPeriod?.classList.add('hidden');
            return null;
        }
        
        const diffMs = end - start;
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        const diffYears = diffDays / 365;
        
        elements.calculatedPeriod?.classList.remove('hidden');
        
        if (diffDays < 30) {
            elements.periodText.textContent = `${diffDays} days`;
        } else if (diffDays < 365) {
            const months = Math.round((diffDays / 30) * 10) / 10;
            elements.periodText.textContent = `${months} months  ·  ${diffDays} days`;
        } else {
            const yrs = Math.floor(diffYears);
            const remDays = diffDays - (yrs * 365);
            let text = `${yrs} Year${yrs > 1 ? 's' : ''}`;
            if (remDays > 0) text += `  ·  ${remDays} day${remDays > 1 ? 's' : ''}`;
            elements.periodText.textContent = text;
        }
        elements.periodSubText.textContent = 'Auto-calculated from selected dates';
        
        // Set hidden time fields for backend
        document.getElementById('time').value = diffDays;
        document.getElementById('time_unit').value = 'Days';
        
        return diffDays;
    }
    
    elements.startDateInput?.addEventListener('change', calculateDateDiff);
    elements.endDateInput?.addEventListener('change', calculateDateDiff);

    // ============================================================
    // Premium Date Picker — Year → Month → Day drill-down
    // ============================================================

    const dp = {
        target: null,          // 'start' | 'end'
        view: 'day',           // 'day' | 'month' | 'year'
        cursorYear: 2026,
        cursorMonth: 0,        // 0-11
        cursorDay: 1,
        tempDate: null,        // Date while picking (applied on Done)
        startDate: null,       // Date | null
        endDate: null,         // Date | null
    };

    const dpOverlay = document.getElementById('date-picker-overlay');
    const dpTitle = document.getElementById('dp-title');
    const dpLabel = document.getElementById('dp-label');
    const dpBody = document.getElementById('dp-body');
    const dpPrev = document.getElementById('dp-prev');
    const dpNext = document.getElementById('dp-next');
    const dpToday = document.getElementById('dp-today');
    const dpCancel = document.getElementById('dp-cancel');
    const dpDone = document.getElementById('dp-done');
    const dpClose = document.getElementById('dp-close');

    const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

    function parseISO(val) {
        if (!val) return null;
        const [y, m, d] = val.split('-').map(Number);
        return new Date(y, m - 1, d);
    }

    function toISO(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function formatDisplay(d) {
        if (!d) return 'Select date';
        const today = new Date();
        const sameYear = d.getFullYear() === today.getFullYear();
        const base = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
        return sameYear ? base : `${base} ${d.getFullYear()}`;
    }

    function openDatePicker(target) {
        dp.target = target;
        const existing = target === 'start' ? parseISO(elements.startDateInput.value) : parseISO(elements.endDateInput.value);
        const today = new Date();
        dp.cursorYear = existing ? existing.getFullYear() : today.getFullYear();
        dp.cursorMonth = existing ? existing.getMonth() : today.getMonth();
        dp.cursorDay = existing ? existing.getDate() : 1;
        dp.tempDate = existing ? new Date(existing) : null;
        dp.view = 'day';

        // Load current range
        dp.startDate = parseISO(elements.startDateInput.value);
        dp.endDate = parseISO(elements.endDateInput.value);

        dpTitle.textContent = target === 'start' ? 'Select Start Date' : 'Select End Date';
        dpOverlay.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        renderDatePicker();
    }

    function closeDatePicker() {
        dpOverlay.classList.add('hidden');
        document.body.style.overflow = '';
    }

    function renderDatePicker() {
        dpLabel.textContent = dp.view === 'day'
            ? `${MONTHS_FULL[dp.cursorMonth]} ${dp.cursorYear}`
            : dp.view === 'month'
                ? `${dp.cursorYear}`
                : `${dp.cursorYear - 6} – ${dp.cursorYear + 6}`;

        dpPrev.style.visibility = 'visible';
        dpNext.style.visibility = 'visible';

        if (dp.view === 'day') renderDays();
        else if (dp.view === 'month') renderMonths();
        else renderYears();
    }

    function renderDays() {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const first = new Date(dp.cursorYear, dp.cursorMonth, 1);
        const daysInMonth = new Date(dp.cursorYear, dp.cursorMonth + 1, 0).getDate();
        const startWeekday = first.getDay();

        const weekdays = ['Su','Mo','Tu','We','Th','Fr','Sa']
            .map(w => `<span>${w}</span>`).join('');
        const wkHeader = `<div class="dp-weekdays">${weekdays}</div>`;

        let cells = '';
        for (let i = 0; i < startWeekday; i++) {
            cells += `<button type="button" class="dp-day empty"></button>`;
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const date = new Date(dp.cursorYear, dp.cursorMonth, d);
            let cls = 'dp-day';
            if (toISO(date) === toISO(today)) cls += ' today';
            if (dp.tempDate && toISO(date) === toISO(dp.tempDate)) cls += ' selected';
            if (dp.startDate && dp.endDate && dp.startDate < date && date < dp.endDate) cls += ' in-range';
            if (dp.startDate && toISO(date) === toISO(dp.startDate)) cls += ' range-start';
            if (dp.endDate && toISO(date) === toISO(dp.endDate)) cls += ' range-end';
            cells += `<button type="button" class="${cls}" data-day="${d}">${d}</button>`;
        }

        dpBody.innerHTML = wkHeader + `<div class="dp-days">${cells}</div>`;
        dpBody.querySelectorAll('.dp-day[data-day]').forEach(btn => {
            btn.addEventListener('click', () => {
                dp.cursorDay = parseInt(btn.dataset.day, 10);
                dp.tempDate = new Date(dp.cursorYear, dp.cursorMonth, dp.cursorDay);
                renderDays();
            });
        });
    }

    function renderMonths() {
        let html = '<div class="dp-grid">';
        for (let m = 0; m < 12; m++) {
            const active = dp.tempDate && dp.tempDate.getFullYear() === dp.cursorYear && dp.tempDate.getMonth() === m;
            html += `<button type="button" class="dp-grid-item${active ? ' active' : ''}" data-month="${m}">${MONTHS_FULL[m].slice(0, 3)}</button>`;
        }
        html += '</div>';
        dpBody.innerHTML = html;
        dpBody.querySelectorAll('.dp-grid-item').forEach(btn => {
            btn.addEventListener('click', () => {
                dp.cursorMonth = parseInt(btn.dataset.month, 10);
                dp.cursorDay = Math.min(dp.cursorDay, new Date(dp.cursorYear, dp.cursorMonth + 1, 0).getDate());
                if (dp.tempDate) {
                    dp.tempDate = new Date(dp.cursorYear, dp.cursorMonth, dp.cursorDay);
                }
                dp.view = 'day';
                renderDatePicker();
            });
        });
    }

    function renderYears() {
        const center = dp.cursorYear;
        const startYear = center - 6;
        let html = '<div class="dp-grid">';
        for (let i = 0; i < 15; i++) {
            const y = startYear + i;
            const active = dp.tempDate && dp.tempDate.getFullYear() === y;
            const outside = y < 1990 || y > new Date().getFullYear() + 50;
            html += `<button type="button" class="dp-grid-item${active ? ' active' : ''}${outside ? ' outside' : ''}" data-year="${y}">${y}</button>`;
        }
        html += '</div>';
        dpBody.innerHTML = html;
        dpBody.querySelectorAll('.dp-grid-item').forEach(btn => {
            btn.addEventListener('click', () => {
                dp.cursorYear = parseInt(btn.dataset.year, 10);
                dp.view = 'month';
                renderDatePicker();
            });
        });
    }

    // Label click → drill down: day → year → month → day
    dpLabel?.addEventListener('click', () => {
        playClickSound();
        if (dp.view === 'day') {
            dp.view = 'year';
        } else if (dp.view === 'month') {
            dp.view = 'year';
        } else {
            dp.view = 'month';
        }
        renderDatePicker();
    });

    dpPrev?.addEventListener('click', () => {
        playClickSound();
        if (dp.view === 'day') {
            dp.cursorMonth--;
            if (dp.cursorMonth < 0) { dp.cursorMonth = 11; dp.cursorYear--; }
        } else if (dp.view === 'month') {
            dp.cursorYear--;
        } else {
            dp.cursorYear -= 15;
        }
        renderDatePicker();
    });

    dpNext?.addEventListener('click', () => {
        playClickSound();
        if (dp.view === 'day') {
            dp.cursorMonth++;
            if (dp.cursorMonth > 11) { dp.cursorMonth = 0; dp.cursorYear++; }
        } else if (dp.view === 'month') {
            dp.cursorYear++;
        } else {
            dp.cursorYear += 15;
        }
        renderDatePicker();
    });

    dpToday?.addEventListener('click', () => {
        playClickSound();
        const today = new Date();
        dp.tempDate = new Date(today);
        dp.cursorYear = today.getFullYear();
        dp.cursorMonth = today.getMonth();
        dp.cursorDay = today.getDate();
        dp.view = 'day';
        renderDatePicker();
        applyTempDate();
    });

    dpCancel?.addEventListener('click', () => {
        playClickSound();
        closeDatePicker();
    });

    dpClose?.addEventListener('click', () => {
        playClickSound();
        closeDatePicker();
    });

    function applyTempDate() {
        if (!dp.tempDate) return;
        if (dp.target === 'start') {
            elements.startDateInput.value = toISO(dp.tempDate);
            const disp = document.getElementById('start-date-display');
            if (disp) {
                disp.textContent = formatDisplay(dp.tempDate);
                disp.parentElement.classList.add('filled');
            }
        } else {
            elements.endDateInput.value = toISO(dp.tempDate);
            const disp = document.getElementById('end-date-display');
            if (disp) {
                disp.textContent = formatDisplay(dp.tempDate);
                disp.parentElement.classList.add('filled');
            }
        }
        calculateDateDiff();
    }

    dpDone?.addEventListener('click', () => {
        playClickSound();
        applyTempDate();
        closeDatePicker();
    });

    dpOverlay?.addEventListener('click', (e) => {
        if (e.target === dpOverlay) closeDatePicker();
    });

    document.getElementById('start-date-btn')?.addEventListener('click', () => {
        playClickSound();
        vibrate(8);
        openDatePicker('start');
    });

    document.getElementById('end-date-btn')?.addEventListener('click', () => {
        playClickSound();
        vibrate(8);
        openDatePicker('end');
    });

    // ============================================================
    // Frequency Chips
    // ============================================================
    
    document.querySelectorAll('.freq-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            playClickSound();
            document.querySelectorAll('.freq-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            const freqInput = document.getElementById('frequency');
            if (freqInput) freqInput.value = chip.dataset.value;
        });
    });

    // ============================================================
    // Adaptive bottom navigation (five quick tabs + all-calculator menu)
    // ============================================================

    const NAV_USAGE_KEY = 'ic_nav_usage_v1';

    function navCore() {
        return window.ICNavCore || null;
    }

    function readNavState() {
        const core = navCore();
        if (!core) return null;
        try {
            const raw = localStorage.getItem(NAV_USAGE_KEY);
            return raw ? core.normalizeState(JSON.parse(raw)) : core.defaultState();
        } catch (e) {
            return core.defaultState();
        }
    }

    function saveNavState() {
        if (!navState) return;
        try { localStorage.setItem(NAV_USAGE_KEY, JSON.stringify(navState)); } catch (e) {}
    }

    let navState = readNavState();
    let activeNavTab = (document.querySelector('.tab-content.active') || {}).id || 'interest';

    function navQuickKeys() {
        const core = navCore();
        return core && navState ? core.quickTabs(navState) : [];
    }

    function updateNavMenuBadge(btn) {
        if (!btn) return;
        const small = btn.querySelector('.nav-menu-copy small');
        if (!small) return;
        const key = btn.dataset.tab;
        const quick = navQuickKeys();
        let label = '';
        if (key === activeNavTab) label = L('Current', 'अभी');
        else if (quick.indexOf(key) !== -1) label = L('On bar', 'बार पर');
        small.textContent = label;
        small.hidden = !label;
    }

    function syncNavActiveState() {
        const quick = navQuickKeys();
        document.querySelectorAll('#tab-bar-bottom .tab-item[data-tab]').forEach((btn) => {
            const on = btn.dataset.tab === activeNavTab;
            btn.classList.toggle('active', on);
            if (on) btn.setAttribute('aria-current', 'page');
            else btn.removeAttribute('aria-current');
        });
        const menuBtn = document.getElementById('tab-menu-btn');
        if (menuBtn) {
            const inMenu = quick.indexOf(activeNavTab) === -1;
            menuBtn.classList.toggle('has-current', inMenu && !!navState);
            menuBtn.setAttribute('aria-label', inMenu
                ? L('Menu — current calculator is here', 'मेन्यू — मौजूदा कैलकुलेटर यहाँ है')
                : L('All calculators', 'सभी कैलकुलेटर'));
        }
        document.querySelectorAll('#nav-menu-grid .nav-menu-item').forEach((btn) => {
            const on = btn.dataset.tab === activeNavTab;
            btn.classList.toggle('active', on);
            if (on) btn.setAttribute('aria-current', 'page');
            else btn.removeAttribute('aria-current');
            updateNavMenuBadge(btn);
        });
    }

    function renderNavMenu() {
        const grid = document.getElementById('nav-menu-grid');
        const core = navCore();
        if (!grid || !core || !navState) return;
        grid.textContent = '';
        const frag = document.createDocumentFragment();
        core.TABS.forEach((tab) => {
            const meta = core.tabMeta(tab.key);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'nav-menu-item';
            btn.setAttribute('data-tab', tab.key);
            btn.innerHTML =
                '<span class="nav-menu-icon"><i class="bi ' + meta.icon + '" aria-hidden="true"></i></span>' +
                '<span class="nav-menu-copy"><b></b><small hidden></small></span>';
            btn.querySelector('.nav-menu-copy b').textContent = L(meta.en, meta.hi);
            frag.appendChild(btn);
        });
        grid.appendChild(frag);
        syncNavActiveState();
    }

    function renderBottomNav() {
        const bar = document.getElementById('tab-bar-bottom');
        const menuBtn = document.getElementById('tab-menu-btn');
        const core = navCore();
        if (!bar || !menuBtn) return;

        const menuLabel = menuBtn.querySelector('span');
        if (menuLabel) menuLabel.textContent = L('Menu', 'मेन्यू');

        if (!core || !navState) return;
        Array.prototype.slice.call(bar.querySelectorAll('.tab-item[data-tab]')).forEach((btn) => btn.remove());

        const frag = document.createDocumentFragment();
        core.quickTabs(navState).forEach((key) => {
            const meta = core.tabMeta(key);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tab-item';
            btn.setAttribute('data-tab', key);
            btn.innerHTML =
                '<i class="bi ' + meta.icon + '" aria-hidden="true"></i><span></span>';
            btn.querySelector('span').textContent = L(meta.en, meta.hi);
            frag.appendChild(btn);
        });
        bar.insertBefore(frag, menuBtn);
        renderNavMenu();
        syncNavActiveState();
    }

    function openNavMenu() {
        const overlay = savedEl('nav-menu-overlay');
        if (!overlay) return;
        playClickSound();
        renderNavMenu();
        overlay.classList.remove('hidden');
        syncSavedBodyLock();
    }

    function closeNavMenu() {
        const overlay = savedEl('nav-menu-overlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        overlay.classList.add('hidden');
        syncSavedBodyLock();
    }

    async function resetNavPersonalization() {
        const core = navCore();
        if (!core) return;
        const ok = await showConfirmModal(
            L('Reset the menu? The bar will start from the default five calculators.',
                'मेन्यू रीसेट करें? बार डिफ़ॉल्ट पाँच कैलकुलेटर से शुरू होगा।'),
            L('Reset', 'रीसेट'));
        if (!ok) return;
        navState = core.resetState();
        saveNavState();
        renderBottomNav();
        showAppToast(L('Menu reset', 'मेन्यू रीसेट हो गया'));
    }

    function recordNavUsage(type) {
        const core = navCore();
        if (!core || !navState) return;
        const key = core.historyKey(type);
        if (!key) return;
        const before = navState.quick.join('|');
        navState = core.recordUsage(navState, key);
        saveNavState();
        if (navState.quick.join('|') !== before) renderBottomNav();
        else syncNavActiveState();
    }

    function activateTab(tabId, silent) {
        const target = document.getElementById(tabId);
        if (!target || !target.classList.contains('tab-content')) return false;

        if (!silent) playClickSound();

        const currentTab = (document.querySelector('.tab-content.active') || {}).id;
        if (currentTab !== tabId) {
            if (currentTab === 'interest' && appState.interestChart) {
                appState.interestChart.destroy(); appState.interestChart = null;
            } else if (currentTab === 'emi' && appState.emiChart) {
                appState.emiChart.destroy(); appState.emiChart = null;
            } else if (currentTab === 'compare' && appState.compareChart) {
                appState.compareChart.destroy(); appState.compareChart = null;
            }
        }

        document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
        target.classList.add('active');
        activeNavTab = tabId;
        closeNavMenu();
        syncNavActiveState();

        // Scroll to top on tab change (Issue 4)
        scrollToTop();

        // Rebuild chart from cached data on re-entry (Issue 7)
        setTimeout(() => {
            if (tabId === 'interest' && appState.interestChartData && appState.interestChartData.result) {
                generateBreakdownTable(appState.interestChartData.result);
                generateInterestChart(appState.interestChartData.result);
            } else if (tabId === 'emi' && appState.emiChartData) {
                generateEmiChart(appState.emiChartData.principal, appState.emiChartData.interest);
            } else if (tabId === 'compare' && appState.compareChartData) {
                generateCompareChart(appState.compareChartData.principal, appState.compareChartData.time, appState.compareChartData.rate);
            }
        }, 50);
        return true;
    }

    // Delegated clicks keep working after the quick set is re-rendered.
    document.addEventListener('click', (e) => {
        const menuBtn = e.target.closest('[data-nav-menu]');
        if (menuBtn) {
            e.preventDefault();
            openNavMenu();
            return;
        }
        const tabBtn = e.target.closest('.tab-item[data-tab], .nav-menu-item[data-tab]');
        if (!tabBtn) return;
        e.preventDefault();
        activateTab(tabBtn.dataset.tab);
    });

    savedEl('nav-menu-close')?.addEventListener('click', closeNavMenu);
    savedEl('nav-menu-done')?.addEventListener('click', closeNavMenu);
    savedEl('nav-menu-reset')?.addEventListener('click', resetNavPersonalization);
    savedEl('nav-menu-overlay')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeNavMenu();
    });

    renderBottomNav();

    // ============================================================
    // History Management
    // ============================================================
    
    const COALESCE_TYPES = new Set(['Settlement', 'Bill Split']);   // live auto-calc tabs
    let _histTimer = null;
    function persistHistory() {
        clearTimeout(_histTimer);
        _histTimer = setTimeout(() => { _histTimer = null; writeHistory(); }, 600);
    }
    function writeHistory() {
        try { vaultSet('history', appState.history); } catch (e) {}
    }
    function flushHistory() { if (_histTimer) { clearTimeout(_histTimer); _histTimer = null; writeHistory(); } }

    function saveToHistory(type, data) {
        if (vaultReadOnly) return;
        const now = Date.now();
        const last = appState.history[0];
        const entry = { id: now, type: type, data: data, t: now, date: new Date().toLocaleString('en-IN') };
        if (last && COALESCE_TYPES.has(type) && last.type === type && now - (last.t || last.id) < 4000) {
            entry.id = last.id;            // same typing session: update, don't add one entry per keystroke
            appState.history[0] = entry;
        } else {
            appState.history.unshift(entry);
            if (appState.history.length > 50) appState.history.length = 50;
            // Only genuinely new entries count toward the adaptive dock;
            // coalesced live updates from Settlement / Bill Split should not.
            recordNavUsage(type);
        }
        persistHistory();
        if (elements.historySidebar?.classList.contains('open')) renderHistory();
    }
    
    let historyQuery = '';

    function renderHistory() {
        if (appLocked) return;
        if (!elements.historyList) return;

        const total = appState.history.length;
        const query = historyQuery.trim().toLowerCase();
        const rows = [];

        appState.history.forEach(item => {
            const display = historyDisplay(item);
            const haystack = [
                item.type,
                item.date,
                display.value,
                display.detail,
                item.data && item.data.summary
            ].join(' ').toLowerCase();
            if (query && haystack.indexOf(query) === -1) return;
            rows.push({ item, display, ts: historyTimestamp(item) });
        });

        rows.sort((a, b) => b.ts - a.ts);

        if (elements.historyCount) {
            if (!total) elements.historyCount.textContent = L('No calculations yet', 'अभी कोई गणना नहीं');
            else if (query) elements.historyCount.textContent = L(
                `${rows.length} of ${total} shown`,
                `${total} में से ${rows.length} दिख रहे हैं`);
            else elements.historyCount.textContent = L(
                `${total} calculation${total === 1 ? '' : 's'}`,
                `${total} ${total === 1 ? 'गणना' : 'गणनाएं'}`);
        }
        if (elements.clearHistory) elements.clearHistory.disabled = total === 0;
        elements.historySearchClear?.classList.toggle('hidden', !query);

        if (!total) {
            elements.historyList.innerHTML = historyEmptyMarkup(false);
            return;
        }
        if (!rows.length) {
            elements.historyList.innerHTML = historyEmptyMarkup(true);
            elements.historyList.querySelector('[data-hist-clear]')?.addEventListener('click', clearHistorySearch);
            return;
        }

        const groups = [];
        const groupIndex = {};
        rows.forEach(row => {
            const key = row.ts ? historyDayStart(row.ts) : 0;
            if (groupIndex[key] == null) {
                groupIndex[key] = groups.length;
                groups.push({ key, ts: row.ts, items: [] });
            }
            groups[groupIndex[key]].items.push(row);
        });

        elements.historyList.innerHTML = groups.map(group => `
            <div class="history-day">
                <span>${escapeHtml(historyDayLabel(group.ts))}</span>
                <span class="history-day-count">${group.items.length}</span>
            </div>
            ${group.items.map(({ item, display, ts }) => {
                const meta = historyTypeMeta(item.type);
                return `
                    <div class="history-item" data-id="${escapeHtml(String(item.id))}"
                         data-type="${historyTypeKey(item.type)}" role="button" tabindex="0"
                         aria-label="${L(`Reuse ${meta.label} calculation`, `${meta.label} गणना दोबारा इस्तेमाल करें`)}">
                        <span class="history-item-icon"><i class="bi ${meta.icon}"></i></span>
                        <span class="history-item-body">
                            <span class="history-item-top">
                                <span class="history-item-type">${escapeHtml(meta.label)}</span>
                                <span class="history-item-time">${escapeHtml(historyTimeLabel(ts))}</span>
                            </span>
                            <span class="history-item-value">${escapeHtml(display.value)}</span>
                            ${display.detail ? `<span class="history-item-sub">${escapeHtml(display.detail)}</span>` : ''}
                        </span>
                        <button type="button" class="history-item-delete" data-id="${escapeHtml(String(item.id))}"
                                aria-label="${L(`Delete ${meta.label} calculation`, `${meta.label} गणना हटाएं`)}">
                            <i class="bi bi-trash3"></i>
                        </button>
                    </div>
                `;
            }).join('')}
        `).join('');

        elements.historyList.querySelectorAll('.history-item-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = Number(btn.dataset.id);
                appState.history = appState.history.filter(h => Number(h.id) !== id);
                persistHistory();
                renderHistory();
                vibrate(8);
            });
        });

        elements.historyList.querySelectorAll('.history-item').forEach(itemEl => {
            const activate = () => {
                const entry = appState.history.find(h => Number(h.id) === Number(itemEl.dataset.id));
                if (!entry) return;
                restoreHistoryItem(entry);
                closeHistory();
                vibrate(10);
            };
            itemEl.addEventListener('click', (e) => {
                if (e.target.closest('.history-item-delete')) return;
                activate();
            });
            itemEl.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (e.target.closest('.history-item-delete')) return;
                e.preventDefault();
                activate();
            });
        });
    }

    const HISTORY_TYPE_META = {
        Interest: { icon: 'bi-percent', label: 'Interest' },
        EMI: { icon: 'bi-bank', label: 'EMI' },
        Settlement: { icon: 'bi-wallet2', label: 'Settlement' },
        'Bill Split': { icon: 'bi-people-fill', label: 'Bill Split' },
        Discount: { icon: 'bi-tags-fill', label: 'Discount' },
        Comparison: { icon: 'bi-bar-chart-line', label: 'Comparison' },
        Calculator: { icon: 'bi-grid-3x3-gap-fill', label: 'Calculator' }
    };

    const HISTORY_TYPE_HI = {
        Interest: 'ब्याज',
        EMI: 'EMI',
        Settlement: 'सेटलमेंट',
        'Bill Split': 'बिल स्प्लिट',
        Discount: 'छूट',
        Comparison: 'तुलना',
        Calculator: 'कैलकुलेटर'
    };

    function historyTypeMeta(type) {
        const meta = HISTORY_TYPE_META[type];
        if (!meta) return { icon: 'bi-clock-history', label: type || L('Calculation', 'गणना') };
        return { icon: meta.icon, label: L(meta.label, HISTORY_TYPE_HI[type] || meta.label) };
    }

    function historyTypeKey(type) {
        return String(type || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function historyInr(value) {
        const n = Number(value);
        return Number.isFinite(n)
            ? '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
            : '';
    }

    function historyInrFixed(value) {
        const n = Number(value);
        return Number.isFinite(n)
            ? '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : '';
    }

    function historyPersonName(name) {
        const m = /^Person (\d+)$/.exec(String(name || ''));
        return m ? L(`Person ${m[1]}`, `व्यक्ति ${m[1]}`) : String(name || '');
    }

    function historyTimeUnit(unit) {
        const map = {
            Years: 'साल', Year: 'साल',
            Months: 'महीने', Month: 'महीना',
            Days: 'दिन', Day: 'दिन'
        };
        return uiLang === 'hi' && map[unit] ? map[unit] : unit;
    }

    function historyTimestamp(item) {
        const t = Number(item && item.t);
        if (Number.isFinite(t) && t > 0) return t;
        const asId = Number(item && item.id);
        if (Number.isFinite(asId) && asId > 100000000000) return asId;
        const parsed = Date.parse(item && item.date);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function historyDisplay(item) {
        const d = item.data || {};
        const type = item.type || 'Calculation';
        let value = String(d.summary || historyTypeMeta(type).label);
        let detail = '';

        if (type === 'Interest') {
            if (d.total != null) value = historyInr(d.total);
            const bits = [];
            if (d.principal != null) bits.push(historyInr(d.principal));
            if (d.rate != null) bits.push(L(`${d.rate}% p.a.`, `${d.rate}% सालाना`));
            if (d.time != null) bits.push(`${d.time} ${historyTimeUnit(d.timeUnit || '')}`.trim());
            detail = bits.join(' · ');
        } else if (type === 'EMI') {
            if (d.emi != null) value = `${historyInr(d.emi)}${L('/month', '/महीना')}`;
            const bits = [];
            if (d.principal != null) bits.push(historyInr(d.principal));
            if (d.rate != null) bits.push(L(`${d.rate}% p.a.`, `${d.rate}% सालाना`));
            if (d.tenure != null) bits.push(
                d.tenureUnit === 'Years'
                    ? L(`${d.tenure} years`, `${d.tenure} साल`)
                    : L(`${d.tenure} months`, `${d.tenure} महीने`)
            );
            detail = bits.join(' · ');
        } else if (type === 'Comparison') {
            if (d.difference != null) value = `${L('Difference', 'अंतर')}: ${historyInr(d.difference)}`;
            const bits = [];
            if (d.principal != null) bits.push(historyInr(d.principal));
            if (d.rate != null) bits.push(L(`${d.rate}% p.a.`, `${d.rate}% सालाना`));
            if (d.time != null) bits.push(L(`${d.time} years`, `${d.time} साल`));
            detail = bits.join(' · ');
        } else if (type === 'Settlement') {
            const pct = d.percent != null ? `${Number(d.percent).toFixed(2)}%` : '';
            if (d.mode === 'reverse') {
                value = L(
                    `Deducted: ${historyInrFixed(d.deducted)}${pct ? ' @ ' + pct : ''}`,
                    `कटौती: ${historyInrFixed(d.deducted)}${pct ? ' @ ' + pct : ''}`);
            } else {
                value = L(
                    `Available: ${historyInrFixed(d.available)}${pct ? ' @ ' + pct : ''}`,
                    `उपलब्ध: ${historyInrFixed(d.available)}${pct ? ' @ ' + pct : ''}`);
            }
            detail = L(
                `${d.mode === 'reverse' ? 'Reverse' : 'Forward'} · Collection ${historyInr(d.collection)}`,
                `${d.mode === 'reverse' ? 'रिवर्स' : 'फॉरवर्ड'} · कलेक्शन ${historyInr(d.collection)}`);
        } else if (type === 'Bill Split') {
            const count = Number(d.peopleCount) || (Array.isArray(d.names) ? d.names.length : 0);
            if (count) value = `${count} ${L('people', 'लोग')} · ${historyInr(d.grandTotal)}`;
            if (Array.isArray(d.names) && d.names.length) {
                detail = d.names.slice(0, 3).map(historyPersonName).join(', ') + (d.names.length > 3 ? '…' : '');
            }
        } else if (type === 'Discount') {
            if (d.price != null && d.pct != null && d.finalPrice != null) {
                value = `${historyInr(d.price)} · ${d.pct}% ${L('off', 'छूट')} → ${historyInr(d.finalPrice)}`;
            }
            if (d.discountAmt != null) detail = L(
                `You save ${historyInr(d.discountAmt)}`,
                `आपकी बचत ${historyInr(d.discountAmt)}`);
        } else if (type === 'Calculator') {
            const summary = String(d.summary || '');
            const eq = summary.lastIndexOf(' = ');
            if (eq > 0) {
                detail = summary.slice(0, eq);
                value = summary.slice(eq + 3);
            }
        }

        return { value: value || historyTypeMeta(type).label, detail: detail || '' };
    }

    function historyDayStart(ts) {
        const d = new Date(ts);
        d.setHours(0, 0, 0, 0);
        return d.getTime();
    }

    function historyDayLabel(ts) {
        if (!ts) return L('Earlier', 'पहले');
        const day = historyDayStart(ts);
        const today = historyDayStart(Date.now());
        const diff = Math.round((today - day) / 86400000);
        if (diff === 0) return L('Today', 'आज');
        if (diff === 1) return L('Yesterday', 'कल');
        const d = new Date(day);
        const options = { weekday: 'short', day: 'numeric', month: 'short' };
        if (d.getFullYear() !== new Date(today).getFullYear()) options.year = 'numeric';
        return d.toLocaleDateString(uiLang === 'hi' ? 'hi-IN' : 'en-IN', options);
    }

    function historyTimeLabel(ts) {
        if (!ts) return '';
        try {
            return new Date(ts).toLocaleTimeString(uiLang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
        } catch (e) {
            return '';
        }
    }

    function historyEmptyMarkup(isSearch) {
        if (isSearch) {
            return `
                <div class="history-empty">
                    <span class="history-empty-icon"><i class="bi bi-search"></i></span>
                    <strong>${L('No matches', 'कोई मेल नहीं')}</strong>
                    <p>${L('Try a different name, amount or date.', 'दूसरा नाम, रकम या तारीख आज़माएं।')}</p>
                    <button type="button" class="history-empty-btn" data-hist-clear>${L('Clear search', 'खोज मिटाएं')}</button>
                </div>`;
        }
        return `
            <div class="history-empty">
                <span class="history-empty-icon"><i class="bi bi-clock-history"></i></span>
                <strong>${L('Nothing here yet', 'अभी कुछ नहीं')}</strong>
                <p>${L('Your calculations will appear here. Tap any entry to reuse it.', 'आपकी गणनाएं यहां दिखेंगी। किसी एंट्री पर टैप करके दोबारा इस्तेमाल करें।')}</p>
            </div>`;
    }

    function clearHistorySearch() {
        historyQuery = '';
        if (elements.historySearchInput) elements.historySearchInput.value = '';
        renderHistory();
    }

    function closeHistory() {
        elements.historySidebar?.classList.remove('open');
        elements.historyOverlay?.classList.remove('open');
    }

    elements.historySearchInput?.addEventListener('input', (e) => {
        historyQuery = e.target.value || '';
        renderHistory();
    });

    elements.historySearchClear?.addEventListener('click', clearHistorySearch);

    elements.openHistory?.addEventListener('click', () => {
        historyQuery = '';
        if (elements.historySearchInput) elements.historySearchInput.value = '';
        renderHistory();
        elements.historySidebar?.classList.add('open');
        elements.historyOverlay?.classList.add('open');
        playClickSound();
    });

    elements.closeHistory?.addEventListener('click', closeHistory);
    elements.historyOverlay?.addEventListener('click', closeHistory);

    function showConfirmModal(message, confirmLabel) {
        return new Promise((resolve) => {
            const overlay = document.getElementById('custom-modal-overlay');
            const msg = document.getElementById('modal-message');
            const confirmBtn = document.getElementById('modal-confirm');
            const cancelBtn = document.getElementById('modal-cancel');
            if (!overlay || !msg || !confirmBtn || !cancelBtn) { resolve(true); return; }
            msg.textContent = message;
            confirmBtn.textContent = confirmLabel || L('Confirm', 'पक्का करें');
            overlay.classList.remove('hidden');
            const cleanup = () => { overlay.classList.add('hidden'); };
            confirmBtn.onclick = () => { cleanup(); resolve(true); };
            cancelBtn.onclick = () => { cleanup(); resolve(false); };
            overlay.onclick = (e) => { if (e.target === overlay) { cleanup(); resolve(false); } };
        });
    }

    elements.clearHistory?.addEventListener('click', async () => {
        const confirmed = await showConfirmModal(L('Clear all history?', 'सारी हिस्ट्री हटाएं?'));
        if (confirmed) {
            appState.history = [];
            clearTimeout(_histTimer);
            _histTimer = null;
            writeHistory();
            flushVault();
            clearHistorySearch();
        }
    });
    
    // Initial render
    renderHistory();

    // Tab Navigation handled by Bottom Tab Bar above

    // ============================================================
    // Input Validation & Formatting
    // ============================================================
    
    function validateInput(input, min = 0, max = Infinity) {
        const wrapper = input.closest('.input-wrapper');
        const value = parseFloat(input.value.replace(/,/g, ''));
        
        if (isNaN(value) || value < min || value > max) {
            wrapper?.classList.remove('valid');
            wrapper?.classList.add('invalid');
            return false;
        } else {
            wrapper?.classList.remove('invalid');
            wrapper?.classList.add('valid');
            return true;
        }
    }
    
    function groupIN(intStr) {            // Indian grouping without parseInt (no precision loss on long numbers)
        intStr = intStr.replace(/^0+(?=\d)/, '');
        if (intStr.length <= 3) return intStr;
        return intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + intStr.slice(-3);
    }

    function formatInputValue(input) {
        const raw = input.value;
        const caret = input.selectionStart ?? raw.length;
        const keep = raw.slice(0, caret).replace(/[^\d.]/g, '').length;   // digits/dots left of caret

        let value = raw.replace(/,/g, '');
        if (!/^\d*\.?\d*$/.test(value)) {
            value = value.replace(/[^\d.]/g, '');
            const parts = value.split('.');
            if (parts.length > 2) value = parts[0] + '.' + parts.slice(1).join('');
        }
        if (value) {
            const parts = value.split('.');
            parts[0] = groupIN(parts[0] || '0');
            input.value = parts.join('.');
        } else {
            input.value = '';
        }
        if (document.activeElement === input) {          // keep the caret where the user is typing
            let seen = 0, pos = 0;
            const v = input.value;
            while (pos < v.length && seen < keep) { if (/[\d.]/.test(v[pos])) seen++; pos++; }
            try { input.setSelectionRange(pos, pos); } catch (e) {}
        }

        const errorSpan = document.getElementById(`${input.id}-error`);
        if (errorSpan) errorSpan.textContent = '';
        validateInput(input, 0);
    }

    // Attach validation to all number inputs
    ['principal', 'rate', 'time', 'emi-principal', 'emi-rate', 'emi-tenure', 
     'compare-principal', 'compare-rate', 'compare-time',
     'collection-amount', 'total-charges', 'settlenow-charges',
     'rev-collection-amount', 'rev-available',
     'split-total', 'split-tax', 'split-tip', 'split-discount'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', e => formatInputValue(e.target));
            el.addEventListener('blur', e => validateInput(e.target, 0));
        }
    });

    // ============================================================
    // Interest Type Toggle (Simple/Compound)
    // ============================================================
    
    elements.sliderTrack?.addEventListener('click', (e) => {
        const option = e.target.closest('.slider-option');
        if (!option) return;
        
        playClickSound();
        const type = option.dataset.type;
        elements.interestTypeInput.value = type;
        elements.sliderTrack.classList.toggle('active-compound', type === 'compound');
        elements.frequencyGroup.style.display = type === 'compound' ? 'block' : 'none';
    });

    // ============================================================
    // Interest Calculator Form Submission
    // ============================================================
    
    elements.interestForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        playClickSound();
        vibrate(15);
        
        // Date mode validation
        if (appState.isDateMode) {
            const diff = calculateDateDiff();
            if (!diff || diff <= 0) {
                elements.interestResult.innerHTML = `<p class="error">${L('Please select a valid date range', 'सही तारीख रेंज चुनें')}</p>`;
                return;
            }
        }
        
        // Show skeleton
        elements.interestSkeleton?.classList.remove('hidden');
        elements.interestResult.innerHTML = '';
        elements.resultActions?.classList.add('hidden');
        elements.breakdownContainer?.classList.add('hidden');
        elements.chartContainer?.classList.add('hidden');
        
        
        try {
            const formData = new FormData(elements.interestForm);
            // Fully offline: compute locally instead of POSTing to the server
            const data = calculateInterestLocal(formData);

            (() => {
                elements.interestProgress.style.display = 'none';
                elements.interestSkeleton?.classList.add('hidden');
                
                if (data.error) {
                    elements.interestResult.innerHTML = `<p class="error">${localizeCalcError(data.error)}</p>`;
                    elements.resultActions?.classList.add('hidden');
                } else {
                    elements.interestResult.innerHTML = data.result;
                    elements.resultActions?.classList.remove('hidden');
                    
                    // Store result for sharing
                    const tempDiv = document.createElement('div');
                    tempDiv.innerHTML = data.result.replace(/<br>/g, '\n');
                    appState.currentResult = {
                        text: tempDiv.textContent || '',
                        principal: parseFloat(formData.get('principal').replace(/,/g, '')),
                        rate: parseFloat(formData.get('rate').replace(/,/g, '')),
                        time: parseFloat(formData.get('time').replace(/,/g, '')),
                        timeUnit: formData.get('time_unit'),
                        type: formData.get('interest_type'),
                        frequency: formData.get('frequency') || 'Annually',
                        interest: data.interest,
                        total: data.total
                    };
                    
                    // Generate breakdown & chart for compound interest
                    if (formData.get('interest_type') === 'compound') {
                        appState.interestChartData = { result: appState.currentResult };
                        generateBreakdownTable(appState.currentResult);
                        generateInterestChart(appState.currentResult);
                    } else {
                        appState.interestChartData = null;
                    }
                    
                    // Save to history
                    saveToHistory('Interest', {
                        summary: `₹${appState.currentResult.principal.toLocaleString('en-IN')} @ ${appState.currentResult.rate}%`,
                        ...appState.currentResult
                    });
                    saveResultsToStorage();
                }
            })();
        } catch (error) {
            elements.interestProgress.style.display = 'none';
            elements.interestSkeleton?.classList.add('hidden');
            elements.interestResult.innerHTML = '<p class="error">An error occurred. Please try again.</p>';
        }
    });

    // ============================================================
    // Breakdown Table Generation (with Frequency Support)
    // ============================================================
    
    const _TU = { Years: 1, Months: 1 / 12, Days: 1 / 365, Minutes: 1 / 525600, Seconds: 1 / 31536000 };
    function interestSchedule(result, maxYears) {
        const years = (result.time || 0) * (_TU[result.timeUnit] || 1);
        const freq = result.frequency || document.getElementById('frequency')?.value;
        const n = { 'Annually': 1, 'Semi-Annually': 2, 'Quarterly': 4, 'Monthly': 12 }[freq] || 1;
        const rows = [];
        let bal = result.principal;
        const steps = Math.min(Math.ceil(years), maxYears);
        for (let i = 1; i <= steps; i++) {
            const span = Math.min(1, years - (i - 1));          // last year may be partial
            const open = bal;
            bal = open * Math.pow(1 + result.rate / (100 * n), n * span);
            rows.push({ year: i, open, interest: bal - open, close: bal });
        }
        return rows;
    }

    function generateBreakdownTable(result) {
        if (!elements.breakdownTable) return;
        const tbody = elements.breakdownTable.querySelector('tbody');
        const f = v => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
        tbody.innerHTML = interestSchedule(result, 30).map(r =>
            `<tr><td>${r.year}</td><td>${f(r.open)}</td><td>${f(r.interest)}</td><td>${f(r.close)}</td></tr>`).join('');
        elements.breakdownContainer?.classList.remove('hidden');
    }

    // ============================================================
    // Chart Generation
    // ============================================================
    
    function generateInterestChart(result) {
        if (!elements.chartContainer) return;
        if (typeof Chart === 'undefined') { loadVendor('chart').then(() => generateInterestChart(result)).catch(() => {}); return; }
        
        const ctx = document.getElementById('interest-chart')?.getContext('2d');
        if (!ctx) return;
        
        // Destroy previous chart
        if (appState.interestChart) appState.interestChart.destroy();
        
        let years = result.time;
        if (result.timeUnit === 'Months') years = result.time / 12;
        if (result.timeUnit === 'Days') years = result.time / 365;
        
        const sched = interestSchedule(result, 20);
        const yearsInt = sched.length;
        const labels = Array.from({length: yearsInt + 1}, (_, i) => `Year ${i}`);
        const principalData = Array(yearsInt + 1).fill(result.principal);
        const totalData = [result.principal, ...sched.map(r => r.close)];
        
        appState.interestChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Principal',
                        data: principalData,
                        borderColor: '#68BA7F',
                        borderWidth: 2.5,
                        backgroundColor: (context) => {
                            const chart = context.chart;
                            const { ctx: c, chartArea } = chart;
                            if (!chartArea) return 'rgba(104,186,127,0.1)';
                            const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                            g.addColorStop(0, 'rgba(104,186,127,0.25)');
                            g.addColorStop(1, 'rgba(104,186,127,0.02)');
                            return g;
                        },
                        fill: true,
                        tension: 0.4,
                        pointRadius: 4,
                        pointBackgroundColor: '#68BA7F',
                        pointBorderColor: '#253D2C',
                        pointBorderWidth: 2,
                        pointHoverRadius: 7,
                        pointHoverBackgroundColor: '#CFFFDC',
                        pointHoverBorderColor: '#2E6F40',
                        pointHoverBorderWidth: 3,
                        borderDash: [6, 3]
                    },
                    {
                        label: 'Total Amount',
                        data: totalData,
                        borderColor: '#CFFFDC',
                        borderWidth: 3,
                        backgroundColor: (context) => {
                            const chart = context.chart;
                            const { ctx: c, chartArea } = chart;
                            if (!chartArea) return 'rgba(207,255,220,0.1)';
                            const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                            g.addColorStop(0, 'rgba(207,255,220,0.3)');
                            g.addColorStop(0.7, 'rgba(46,111,64,0.08)');
                            g.addColorStop(1, 'rgba(46,111,64,0.01)');
                            return g;
                        },
                        fill: true,
                        tension: 0.4,
                        pointRadius: 5,
                        pointBackgroundColor: '#CFFFDC',
                        pointBorderColor: '#253D2C',
                        pointBorderWidth: 2,
                        pointHoverRadius: 8,
                        pointHoverBackgroundColor: '#fff',
                        pointHoverBorderColor: '#68BA7F',
                        pointHoverBorderWidth: 3
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: {
                        labels: {
                            color: '#CFFFDC',
                            font: { size: 11, weight: '600', family: 'DM Sans' },
                            usePointStyle: true,
                            pointStyle: 'circle',
                            padding: 16
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(37,61,44,0.92)',
                        titleColor: '#CFFFDC',
                        bodyColor: '#68BA7F',
                        borderColor: 'rgba(104,186,127,0.3)',
                        borderWidth: 1,
                        cornerRadius: 10,
                        padding: 12,
                        titleFont: { size: 12, weight: '700', family: 'DM Sans' },
                        bodyFont: { size: 11, family: 'DM Mono' },
                        displayColors: true,
                        boxPadding: 4,
                        callbacks: {
                            label: (item) => `${item.dataset.label}: ₹ ${item.raw.toLocaleString('en-IN', {maximumFractionDigits: 0})}`
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#68BA7F', font: { size: 10, family: 'DM Sans' } },
                        grid: { color: 'rgba(104,186,127,0.08)', drawBorder: false }
                    },
                    y: {
                        ticks: {
                            color: '#68BA7F',
                            font: { size: 10, family: 'DM Mono' },
                            callback: (v) => v >= 100000 ? (v/100000).toFixed(1)+'L' : v >= 1000 ? (v/1000).toFixed(0)+'K' : v
                        },
                        grid: { color: 'rgba(104,186,127,0.08)', drawBorder: false }
                    }
                }
            }
        });
        
        elements.chartContainer?.classList.remove('hidden');
    }

    // ============================================================
    // EMI Calculator
    // ============================================================
    
    let emiCalcSeq = 0;

    elements.emiForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        playClickSound();
        const seq = ++emiCalcSeq;
        
        elements.emiSkeleton?.classList.remove('hidden');
        elements.emiResult.innerHTML = '';
        elements.emiBreakdown?.classList.add('hidden');
        elements.emiChartContainer?.classList.add('hidden');
        elements.emiActions?.classList.add('hidden');
        
        const principal = parseFloat(document.getElementById('emi-principal').value.replace(/,/g, ''));
        const rate = parseFloat(document.getElementById('emi-rate').value.replace(/,/g, ''));
        let tenure = parseFloat(document.getElementById('emi-tenure').value.replace(/,/g, ''));
        const tenureUnit = document.getElementById('emi-tenure-unit').value;
        
        // Convert to months
        if (tenureUnit === 'Years') tenure *= 12;
        
        setTimeout(() => {
            if (seq !== emiCalcSeq) return;
            elements.emiSkeleton?.classList.add('hidden');
            
            if (isNaN(principal) || isNaN(rate) || isNaN(tenure) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(tenure) || principal <= 0 || rate < 0 || tenure <= 0) {
                elements.emiResult.innerHTML = `<p class="error">${L('Please enter valid values', 'सही मान दर्ज करें')}</p>`;
                return;
            }
            
            const calc = IC_CALC.emi(principal, rate, tenure);
            if (calc.error) {
                elements.emiResult.innerHTML = `<p class="error">${escapeHtml(localizeCalcError(calc.error))}</p>`;
                elements.emiActions?.classList.add('hidden');
                return;
            }
            const emi = calc.emi;
            const totalPayment = calc.totalPayment;
            const totalInterest = calc.totalInterest;
            
            elements.emiResult.innerHTML = `<p>Monthly EMI: <strong>₹${emi.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</strong></p>`;
            
            elements.emiMonthly.textContent = `₹${emi.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
            elements.emiTotalInterest.textContent = `₹${totalInterest.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
            elements.emiTotalPayment.textContent = `₹${totalPayment.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
            
            elements.emiBreakdown?.classList.remove('hidden');
            elements.emiActions?.classList.remove('hidden');
            
            // Store for sharing
            appState.currentEmiResult = {
                principal, rate, tenure, emi, totalInterest, totalPayment,
                tenureUnit: document.getElementById('emi-tenure-unit')?.value || 'Months',
                text: `EMI Calculator Result\nLoan: ₹${principal.toLocaleString('en-IN')}\nRate: ${rate}% p.a.\nTenure: ${tenure} months\n\nMonthly EMI: ₹${emi.toLocaleString('en-IN', {maximumFractionDigits: 0})}\nTotal Interest: ₹${totalInterest.toLocaleString('en-IN', {maximumFractionDigits: 0})}\nTotal Payment: ₹${totalPayment.toLocaleString('en-IN', {maximumFractionDigits: 0})}`
            };
            
            // Cache chart data and generate EMI Chart
            appState.emiChartData = { principal, interest: totalInterest };
            generateEmiChart(principal, totalInterest);
            
            // Save to history
            saveToHistory('EMI', {
                summary: `₹${emi.toLocaleString('en-IN', {maximumFractionDigits: 0})}/month`,
                ...appState.currentEmiResult
            });
            saveResultsToStorage();
        }, 500);
    });
    
    function generateEmiChart(principal, interest) {
        if (!elements.emiChartContainer) return;
        if (typeof Chart === 'undefined') { loadVendor('chart').then(() => generateEmiChart(principal, interest)).catch(() => {}); return; }
        
        const ctx = document.getElementById('emi-chart')?.getContext('2d');
        if (!ctx) return;
        
        if (appState.emiChart) appState.emiChart.destroy();
        
        appState.emiChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Principal', 'Interest'],
                datasets: [{
                    data: [principal, interest],
                    backgroundColor: ['#68BA7F', '#2E6F40'],
                    borderWidth: 0,
                    hoverBackgroundColor: ['#CFFFDC', '#68BA7F'],
                    hoverOffset: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '62%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: '#CFFFDC',
                            font: { size: 11, weight: '600', family: 'DM Sans' },
                            usePointStyle: true,
                            pointStyle: 'circle',
                            padding: 20
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(37,61,44,0.92)',
                        titleColor: '#CFFFDC',
                        bodyColor: '#68BA7F',
                        borderColor: 'rgba(104,186,127,0.3)',
                        borderWidth: 1,
                        cornerRadius: 10,
                        padding: 12,
                        titleFont: { size: 12, weight: '700', family: 'DM Sans' },
                        bodyFont: { size: 11, family: 'DM Mono' },
                        callbacks: {
                            label: (item) => ` ₹ ${item.raw.toLocaleString('en-IN', {maximumFractionDigits: 0})} (${((item.raw / (principal + interest)) * 100).toFixed(1)}%)`
                        }
                    }
                }
            }
        });
        
        elements.emiChartContainer?.classList.remove('hidden');
    }
    
    elements.clearEmi?.addEventListener('click', () => {
        playClickSound();
        emiCalcSeq++;
        elements.emiForm?.reset();
        elements.emiResult.innerHTML = '';
        elements.emiBreakdown?.classList.add('hidden');
        elements.emiChartContainer?.classList.add('hidden');
        elements.emiActions?.classList.add('hidden');
        if (appState.emiChart) appState.emiChart.destroy();
        appState.emiChart = null;
        appState.emiChartData = null;
        appState.currentEmiResult = null;
        saveResultsToStorage();
        
        ['emi-principal', 'emi-rate', 'emi-tenure'].forEach(id => {
            const el = document.getElementById(id);
            el?.closest('.input-wrapper')?.classList.remove('valid', 'invalid');
        });
    });

    // ============================================================
    // Bill Split Feature
    // ============================================================

    const PERSON_COLORS = ['#a67c52', '#b89068', '#c9a87a', '#dbb88a', '#8d6e4c', '#7a5e3f', '#6b4e34', '#5c3f28', '#a0916b', '#b3a07a'];

    function initSplitPeople() {
        const count = splitState.peopleCount;
        elements.peopleDetails.innerHTML = '';
        for (let i = 0; i < count; i++) {
            const name = splitState.personNames[i] || `Person ${i + 1}`;
            const color = PERSON_COLORS[i % PERSON_COLORS.length];
            const row = document.createElement('div');
            row.className = 'person-input-row';
            row.dataset.index = i;
            const showValue = splitState.mode === 'custom' || splitState.mode === 'percent' || splitState.mode === 'ratio';
            row.innerHTML = `
                <span class="person-color-dot" style="background:${color}"></span>
                <input type="text" class="person-name-input" value="${escapeHtml(name)}" placeholder="Name" data-index="${i}">
                ${showValue ? `<input type="text" inputmode="decimal" class="person-value-input" placeholder="${splitState.mode === 'percent' ? '%' : splitState.mode === 'ratio' ? 'Share' : '₹'}" data-index="${i}">` : ''}
                <span class="person-share-display" data-index="${i}"></span>
            `;
            elements.peopleDetails.appendChild(row);

            const nameInput = row.querySelector('.person-name-input');
            nameInput.addEventListener('input', () => {
                splitState.personNames[i] = nameInput.value || `Person ${i + 1}`;
                refreshItemAssignees();
                // Update the result cards and share text with the new name.
                if (elements.splitTotal?.value) autoCalculateSplit();
            });

            const valInput = row.querySelector('.person-value-input');
            if (valInput) {
                valInput.addEventListener('input', () => {
                    formatInputValue(valInput);
                    autoCalculateSplit();
                });
            }
        }
        refreshItemAssignees();
        if (splitState.mode !== 'equal' && splitState.mode !== 'items') {
            autoCalculateSplit();
        }
    }

    var _t_autoCalculateSplit;
    function autoCalculateSplit() { clearTimeout(_t_autoCalculateSplit); _t_autoCalculateSplit = setTimeout(autoCalculateSplitNow, 220); }
    function autoCalculateSplitNow() {
        const totalRaw = elements.splitTotal?.value.replace(/,/g, '') || '';
        const total = parseFloat(totalRaw);
        if (!totalRaw || isNaN(total) || !Number.isFinite(total) || total <= 0) {
            hideSplitResults();
            return;
        }
        calculateSplit();
    }

    function calculateSplit() {
        const totalRaw = elements.splitTotal?.value.replace(/,/g, '') || '';
        const total = parseFloat(totalRaw);
        if (!totalRaw || isNaN(total) || !Number.isFinite(total) || total <= 0) {
            hideSplitResults();
            return;
        }

        const taxRaw = elements.splitTax?.value.replace(/,/g, '') || '';
        const tipRaw = elements.splitTip?.value.replace(/,/g, '') || '';
        const discRaw = elements.splitDiscount?.value.replace(/,/g, '') || '';
        const taxPctRaw = parseFloat(taxRaw);
        const tipPctRaw = parseFloat(tipRaw);
        const taxPct = Number.isFinite(taxPctRaw) ? Math.max(0, taxPctRaw) : 0;
        const tipPct = Number.isFinite(tipPctRaw) ? Math.max(0, tipPctRaw) : 0;
        const discount = Math.max(0, Math.min(parseFloat(discRaw) || 0, total));
        const count = splitState.peopleCount;
        const roundOff = splitState.roundOff;
        const proportional = splitState.proportionalTax;

        let values = null;
        let itemShares = null;
        if (splitState.mode === 'custom' || splitState.mode === 'percent' || splitState.mode === 'ratio') {
            values = [];
            for (let i = 0; i < count; i++) {
                const input = document.querySelector(`.person-value-input[data-index="${i}"]`);
                values.push(Math.max(0, parseFloat(input?.value.replace(/,/g, '') || '0') || 0));
            }
        } else if (splitState.mode === 'items') {
            // Assign items by person index, not by name — two people can share a
            // name and renaming a person must never move/drop their items.
            itemShares = new Array(count).fill(0);
            for (const item of splitState.items) {
                const amt = Math.max(0, parseFloat(item.amount) || 0);
                let assignee = parseInt(item.assignee, 10);
                if (!Number.isInteger(assignee) || assignee < 0 || assignee >= count) assignee = 0;
                itemShares[assignee] += amt;
            }
        }

        const calc = IC_CALC.splitBill({
            total,
            taxPct,
            tipPct,
            discount,
            count,
            mode: splitState.mode,
            roundOff,
            proportional,
            values,
            itemShares
        });
        if (calc.error) { hideSplitResults(); return; }

        displaySplitResults(
            calc.shares, calc.subtotal, calc.taxAmount, calc.tipAmount,
            calc.discount, calc.grandTotal, calc.personValues
        );
    }

    function displaySplitResults(shares, subtotal, taxAmt, tipAmt, discount, grandTotal, personValues) {
        const count = splitState.peopleCount;
        const fmt = (v) => '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });
        const personName = (i) => splitState.personNames[i] || `Person ${i+1}`;

        // Update person share displays
        for (let i = 0; i < count; i++) {
            const display = document.querySelector(`.person-share-display[data-index="${i}"]`);
            if (display) display.textContent = fmt(shares[i]);
        }

        // Generate result summary
        let resultHTML = '<div class="result-pills">';
        for (let i = 0; i < count; i++) {
            const name = escapeHtml(personName(i));
            const color = PERSON_COLORS[i % PERSON_COLORS.length];
            resultHTML += `
                <div class="result-pill">
                    <div class="pill-label" style="color:${color}">${name}</div>
                    <div class="pill-value">${fmt(shares[i])}</div>
                </div>`;
        }
        resultHTML += '</div>';
        elements.splitResult.innerHTML = resultHTML;
        elements.splitSkeleton?.classList.add('hidden');

        // Breakdown cards
        let breakdownHTML = '';
        for (let i = 0; i < count; i++) {
            const name = escapeHtml(personName(i));
            const color = PERSON_COLORS[i % PERSON_COLORS.length];
            let detail = '';
            if (splitState.mode === 'equal') detail = 'Equal share';
            else if (splitState.mode === 'custom') detail = 'Custom amount (adjusted)';
            else if (splitState.mode === 'percent') detail = 'Percentage based';
            else if (splitState.mode === 'ratio') detail = 'Ratio based';
            else if (splitState.mode === 'items') detail = 'Items + shared extras';
            breakdownHTML += `
                <div class="split-person-card">
                    <div class="spc-left">
                        <span class="spc-dot" style="background:${color}"></span>
                        <div>
                            <div class="spc-name">${name}</div>
                            <div class="spc-detail">${detail}</div>
                        </div>
                    </div>
                    <div class="spc-amount">${fmt(shares[i])}</div>
                </div>`;
        }
        elements.splitPeopleResult.innerHTML = breakdownHTML;
        elements.splitBreakdown?.classList.remove('hidden');

        // Summary strip
        if (elements.splitSubtotal) elements.splitSubtotal.textContent = fmt(subtotal + discount);
        if (elements.splitTaxDisplay) elements.splitTaxDisplay.textContent = fmt(taxAmt);
        if (elements.splitTipDisplay) elements.splitTipDisplay.textContent = fmt(tipAmt);
        if (elements.splitDiscountDisplay) elements.splitDiscountDisplay.textContent = '-' + fmt(discount);
        if (elements.splitTotalDisplay) elements.splitTotalDisplay.textContent = fmt(grandTotal);

        // Settlement suggestions
        const avg = grandTotal / count;
        let settleHTML = '';
        const payments = [];
        for (let i = 0; i < count; i++) {
            const diff = shares[i] - avg;
            payments.push({ name: personName(i), diff });
        }
        const debtors = payments.filter(p => p.diff < 0).sort((a, b) => a.diff - b.diff);
        const creditors = payments.filter(p => p.diff > 0).sort((a, b) => b.diff - a.diff);
        let di = 0, ci = 0;
        while (di < debtors.length && ci < creditors.length) {
            const owed = -debtors[di].diff;
            const gets = creditors[ci].diff;
            const amount = Math.min(owed, gets);
            if (amount > 1) {
                settleHTML += `
                    <div class="settlement-suggestion">
                        <i class="bi bi-arrow-right-circle-fill ss-arrow"></i>
                        <span class="ss-text"><strong>${escapeHtml(debtors[di].name)}</strong> pays <strong>${escapeHtml(creditors[ci].name)}</strong></span>
                        <span class="ss-amount">${fmt(amount)}</span>
                    </div>`;
            }
            debtors[di].diff += amount;
            creditors[ci].diff -= amount;
            if (Math.abs(debtors[di].diff) < 1) di++;
            if (Math.abs(creditors[ci].diff) < 1) ci++;
        }
        if (settleHTML) {
            elements.splitSettlementBody.innerHTML = settleHTML;
            elements.splitSettlement?.classList.remove('hidden');
        } else {
            elements.splitSettlement?.classList.add('hidden');
        }

        elements.splitActions?.classList.remove('hidden');

        // Store result
        const taxPct = subtotal > 0 ? (taxAmt / subtotal) * 100 : 0;
        const tipPct = subtotal > 0 ? (tipAmt / subtotal) * 100 : 0;
        appState.currentSplitResult = {
            shares, subtotal, taxAmt, tipAmt, discount, grandTotal,
            taxPct, tipPct, inputTotal: subtotal + discount,
            names: [...splitState.personNames],
            mode: splitState.mode,
            roundOff: splitState.roundOff,
            proportionalTax: splitState.proportionalTax,
            peopleCount: count,
            personValues: personValues ? personValues.slice() : null,
            items: splitState.mode === 'items' ? splitState.items.map(item => ({ ...item })) : null,
            text: generateSplitText(shares, subtotal, taxAmt, tipAmt, discount, grandTotal)
        };

        saveToHistory('Bill Split', {
            summary: `${count} people · ${fmt(grandTotal)}`,
            ...appState.currentSplitResult
        });
        saveResultsToStorage();
    }

    function generateSplitText(shares, subtotal, taxAmt, tipAmt, discount, grandTotal, names = splitState.personNames, mode = splitState.mode) {
        const fmt = (v) => '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });
        let text = `📋 Bill Split Summary\n${'━'.repeat(28)}\n`;
        text += `Subtotal: ${fmt(subtotal + discount)}\n`;
        if (taxAmt > 0) text += `Tax: ${fmt(taxAmt)}\n`;
        if (tipAmt > 0) text += `Tip: ${fmt(tipAmt)}\n`;
        if (discount > 0) text += `Discount: -${fmt(discount)}\n`;
        text += `${'─'.repeat(28)}\n`;
        text += `Grand Total: ${fmt(grandTotal)}\n`;
        text += `${'━'.repeat(28)}\n`;
        text += `🧑 Split (${mode}):\n`;
        for (let i = 0; i < names.length; i++) {
            text += `  ${names[i]}: ${fmt(shares[i])}\n`;
        }
        return text;
    }

    function hideSplitResults() {
        elements.splitResult.innerHTML = '';
        elements.splitBreakdown?.classList.add('hidden');
        elements.splitSettlement?.classList.add('hidden');
        elements.splitActions?.classList.add('hidden');
        appState.currentSplitResult = null;
        for (let i = 0; i < splitState.peopleCount; i++) {
            const display = document.querySelector(`.person-share-display[data-index="${i}"]`);
            if (display) display.textContent = '';
        }
    }

    // --- People Count Buttons ---
    elements.peopleMinus?.addEventListener('click', () => {
        playClickSound();
        if (splitState.peopleCount > 2) {
            splitState.peopleCount--;
            splitState.personNames = splitState.personNames.slice(0, splitState.peopleCount);
            elements.splitPeople.value = splitState.peopleCount;
            initSplitPeople();
            if (elements.splitTotal?.value) autoCalculateSplit();
        } else {
            vibrate(20);
        }
    });

    elements.peoplePlus?.addEventListener('click', () => {
        playClickSound();
        if (splitState.peopleCount < 10) {
            splitState.peopleCount++;
            splitState.personNames.push(`Person ${splitState.peopleCount}`);
            elements.splitPeople.value = splitState.peopleCount;
            initSplitPeople();
            if (elements.splitTotal?.value) autoCalculateSplit();
        } else {
            vibrate(20);
        }
    });

    // The people count is also a text input — keep it in sync with state so a
    // typed value cannot silently disagree with the split that is calculated.
    function applySplitPeopleCount(rawCount) {
        let count = parseInt(rawCount, 10);
        if (!Number.isFinite(count)) count = splitState.peopleCount;
        count = Math.max(2, Math.min(10, count));
        if (count !== splitState.peopleCount) {
            splitState.peopleCount = count;
            splitState.personNames = splitState.personNames.slice(0, count);
            while (splitState.personNames.length < count) {
                splitState.personNames.push(`Person ${splitState.personNames.length + 1}`);
            }
            elements.splitPeople.value = String(count);
            initSplitPeople();
            if (elements.splitTotal?.value) autoCalculateSplit();
        } else {
            elements.splitPeople.value = String(count);
        }
    }

    elements.splitPeople?.addEventListener('change', () => applySplitPeopleCount(elements.splitPeople.value));
    elements.splitPeople?.addEventListener('blur', () => applySplitPeopleCount(elements.splitPeople.value));

    // --- Split Mode Chips ---
    elements.splitModeChips?.addEventListener('click', (e) => {
        const chip = e.target.closest('.split-chip');
        if (!chip) return;
        playClickSound();
        document.querySelectorAll('.split-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const mode = chip.dataset.mode;
        splitState.mode = mode;
        elements.splitModeInput.value = mode;
        elements.itemsSection?.classList.toggle('hidden', mode !== 'items');

        // Reload person inputs for new mode
        initSplitPeople();
        if (elements.splitTotal?.value) autoCalculateSplit();
    });

    // --- Items Management ---
    let itemIdCounter = 0;

    function addItemRow(name = '', amount = '', assignee = 0) {
        const row = document.createElement('div');
        row.className = 'item-row';
        row.dataset.itemId = itemIdCounter++;
        let selectedIndex = Number(assignee);
        if (!Number.isInteger(selectedIndex)) {
            selectedIndex = splitState.personNames.indexOf(String(assignee || ''));
        }
        if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= splitState.peopleCount) {
            selectedIndex = 0;
        }
        const personOpts = splitState.personNames.slice(0, splitState.peopleCount).map((n, i) =>
            `<option value="${i}" ${selectedIndex === i ? 'selected' : ''}>${escapeHtml(n || `Person ${i + 1}`)}</option>`
        ).join('');
        row.innerHTML = `
            <input type="text" class="item-name" placeholder="Item name" value="${escapeHtml(name)}">
            <div class="item-amount-wrap">
                <span class="item-currency">₹</span>
                <input type="text" inputmode="decimal" class="item-amount" placeholder="0.00" value="${escapeHtml(amount)}">
            </div>
            <select class="item-assignee">${personOpts}</select>
            <button type="button" class="item-remove-btn" aria-label="${L('Remove item', 'आइटम हटाएं')}"><i class="bi bi-dash-circle" aria-hidden="true"></i></button>
        `;
        elements.itemsList.appendChild(row);

        const nameInput = row.querySelector('.item-name');
        const amtInput = row.querySelector('.item-amount');
        const assignSelect = row.querySelector('.item-assignee');
        const removeBtn = row.querySelector('.item-remove-btn');

        nameInput.addEventListener('input', syncItems);
        amtInput.addEventListener('input', () => { formatInputValue(amtInput); syncItems(); autoCalculateSplit(); });
        assignSelect.addEventListener('change', () => { syncItems(); autoCalculateSplit(); });
        removeBtn.addEventListener('click', () => {
            row.remove();
            syncItems();
            autoCalculateSplit();
        });

        // Enable/disable remove buttons
        updateItemRemoveButtons();
        syncItems();
        autoCalculateSplit();
    }

    // Keep each item's person dropdown in sync with the current people list.
    // Values are person indexes, so renaming a person cannot detach their items.
    function refreshItemAssignees() {
        document.querySelectorAll('.item-row').forEach(row => {
            const select = row.querySelector('.item-assignee');
            if (!select) return;
            const current = parseInt(select.value, 10);
            select.innerHTML = splitState.personNames.slice(0, splitState.peopleCount).map((n, i) =>
                `<option value="${i}">${escapeHtml(n || `Person ${i + 1}`)}</option>`
            ).join('');
            select.value = String(Number.isInteger(current) && current >= 0 && current < splitState.peopleCount ? current : 0);
        });
        // Keep the in-memory items in step with the corrected dropdown values.
        syncItems();
    }

    function syncItems() {
        splitState.items = [];
        document.querySelectorAll('.item-row').forEach(row => {
            const name = row.querySelector('.item-name')?.value || '';
            const amount = row.querySelector('.item-amount')?.value.replace(/,/g, '') || '';
            const assignee = row.querySelector('.item-assignee')?.value || '0';
            splitState.items.push({ name, amount, assignee });
        });
        updateItemRemoveButtons();
    }

    function updateItemRemoveButtons() {
        const rows = document.querySelectorAll('.item-row');
        rows.forEach((row, i) => {
            const btn = row.querySelector('.item-remove-btn');
            if (btn) btn.disabled = rows.length <= 1;
        });
    }

    elements.addItemBtn?.addEventListener('click', () => {
        playClickSound();
        addItemRow();
    });

    // Init with one item row
    addItemRow('Item 1', '', 0);

    // --- Toggles ---
    elements.roundToggle?.addEventListener('click', () => {
        playClickSound();
        splitState.roundOff = !splitState.roundOff;
        elements.roundToggle.setAttribute('aria-checked', splitState.roundOff);
        elements.roundToggle.classList.toggle('on', splitState.roundOff);
        const pill = elements.roundToggle.querySelector('.toggle-pill');
        if (pill) pill.classList.toggle('on', splitState.roundOff);
        const knob = elements.roundToggle.querySelector('.toggle-knob');
        if (knob) knob.classList.toggle('on', splitState.roundOff);
        if (elements.splitTotal?.value) autoCalculateSplit();
    });

    elements.splitTaxToggle?.addEventListener('click', () => {
        playClickSound();
        splitState.proportionalTax = !splitState.proportionalTax;
        elements.splitTaxToggle.setAttribute('aria-checked', splitState.proportionalTax);
        elements.splitTaxToggle.classList.toggle('on', splitState.proportionalTax);
        const pill = elements.splitTaxToggle.querySelector('.toggle-pill');
        if (pill) pill.classList.toggle('on', splitState.proportionalTax);
        const knob = elements.splitTaxToggle.querySelector('.toggle-knob');
        if (knob) knob.classList.toggle('on', splitState.proportionalTax);
        elements.splitTaxMode.value = splitState.proportionalTax ? 'proportional' : 'equal';
        if (elements.splitTotal?.value) autoCalculateSplit();
    });

    // --- Auto-calculate on input ---
    elements.splitTotal?.addEventListener('input', () => { autoCalculateSplit(); });
    elements.splitTax?.addEventListener('input', () => { if (elements.splitTotal?.value) autoCalculateSplit(); });
    elements.splitTip?.addEventListener('input', () => { if (elements.splitTotal?.value) autoCalculateSplit(); });
    elements.splitDiscount?.addEventListener('input', () => { if (elements.splitTotal?.value) autoCalculateSplit(); });

    // --- Form Submit ---
    elements.splitForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        playClickSound();
        vibrate(15);
        elements.splitSkeleton?.classList.remove('hidden');
        elements.splitResult.innerHTML = '';
        elements.splitBreakdown?.classList.add('hidden');
        elements.splitSettlement?.classList.add('hidden');
        elements.splitActions?.classList.add('hidden');

        setTimeout(() => {
            calculateSplit();
        }, 300);
    });

    // --- Clear ---
    elements.clearSplit?.addEventListener('click', () => {
        playClickSound();
        elements.splitForm?.reset();
        elements.splitTotal.value = '';
        elements.splitTax.value = '';
        elements.splitTip.value = '';
        elements.splitDiscount.value = '';
        elements.splitResult.innerHTML = '';
        elements.splitBreakdown?.classList.add('hidden');
        elements.splitSettlement?.classList.add('hidden');
        elements.splitActions?.classList.add('hidden');
        elements.splitSkeleton?.classList.add('hidden');
        appState.currentSplitResult = null;
        saveResultsToStorage();

        splitState.peopleCount = 2;
        splitState.personNames = ['Person 1', 'Person 2'];
        splitState.mode = 'equal';
        splitState.roundOff = false;
        splitState.proportionalTax = true;
        splitState.items = [];
        elements.splitPeople.value = '2';

        // Reset mode chips
        document.querySelectorAll('.split-chip').forEach(c => c.classList.remove('active'));
        document.querySelector('.split-chip[data-mode="equal"]')?.classList.add('active');
        elements.splitModeInput.value = 'equal';
        elements.itemsSection?.classList.add('hidden');

        // Reset toggles
        elements.roundToggle.setAttribute('aria-checked', 'false');
        elements.roundToggle.classList.remove('on');
        const rPill = elements.roundToggle.querySelector('.toggle-pill');
        if (rPill) rPill.classList.remove('on');
        const rKnob = elements.roundToggle.querySelector('.toggle-knob');
        if (rKnob) rKnob.classList.remove('on');

        elements.splitTaxToggle.setAttribute('aria-checked', 'true');
        elements.splitTaxToggle.classList.add('on');
        const tPill = elements.splitTaxToggle.querySelector('.toggle-pill');
        if (tPill) tPill.classList.add('on');
        const tKnob = elements.splitTaxToggle.querySelector('.toggle-knob');
        if (tKnob) tKnob.classList.add('on');
        elements.splitTaxMode.value = 'proportional';

        // Reset items
        elements.itemsList.innerHTML = '';
        addItemRow('Item 1', '', 0);

        // Reset people
        initSplitPeople();

        ['split-total', 'split-tax', 'split-tip', 'split-discount'].forEach(id => {
            const el = document.getElementById(id);
            el?.closest('.input-wrapper')?.classList.remove('valid', 'invalid');
            el?.closest('.input-with-prefix')?.classList.remove('filled');
            const errorEl = document.getElementById(`${id}-error`);
            if (errorEl) errorEl.textContent = '';
        });
    });

    // --- Share & WhatsApp ---
    elements.splitShare?.addEventListener('click', async () => {
        playClickSound();
        const text = appState.currentSplitResult?.text || '';
        await shareContent('Bill Split', text);
    });

    elements.splitWhatsapp?.addEventListener('click', () => {
        playClickSound();
        const text = appState.currentSplitResult?.text || '';
        shareToWhatsApp(text);
    });

    // Init people on load
    initSplitPeople();

    // ============================================================
    // Discount Calculator
    // ============================================================

    function calculateDiscount() {
        const priceRaw = elements.discountPrice?.value.replace(/,/g, '') || '';
        const pctRaw = elements.discountPct?.value.replace(/,/g, '') || '';
        const price = parseFloat(priceRaw);
        const pct = parseFloat(pctRaw);

        if (!priceRaw || isNaN(price) || !Number.isFinite(price) || price < 0) {
            elements.discountResult?.classList.add('hidden');
            elements.discountActions?.classList.add('hidden');
            appState.currentDiscountResult = null;
            return;
        }

        // A discount over 100% would make the selling price negative.
        let p = isNaN(pct) || pct < 0 ? 0 : pct;
        const pctError = document.getElementById('discount-pct-error');
        if (pct > 100) {
            p = 100;
            if (pctError) pctError.textContent = 'Discount cannot exceed 100%';
        } else if (pctError) {
            pctError.textContent = '';
        }
        const discountAmt = price * p / 100;
        const finalPrice = Math.max(0, price - discountAmt);

        const fmtINR = (v) => '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        if (elements.dSavePct) elements.dSavePct.textContent = `${p.toLocaleString('en-IN')}% ${L('OFF', 'छूट')}`;
        if (elements.dSaveAmount) elements.dSaveAmount.textContent = fmtINR(discountAmt);
        if (elements.dOriginal) elements.dOriginal.textContent = fmtINR(price);
        if (elements.dDiscountAmt) elements.dDiscountAmt.textContent = '− ' + fmtINR(discountAmt);
        if (elements.dFinal) elements.dFinal.textContent = fmtINR(finalPrice);

        elements.discountResult?.classList.remove('hidden');
        elements.discountActions?.classList.remove('hidden');

        appState.currentDiscountResult = {
            price: price,
            pct: p,
            discountAmt: discountAmt,
            finalPrice: finalPrice,
            text: `Discount Calculator\nPrice: ${fmtINR(price)}\nDiscount: ${p}% (− ${fmtINR(discountAmt)})\nFinal Price: ${fmtINR(finalPrice)}`
        };

        saveResultsToStorage();
    }

    // Live auto-calc on input
    elements.discountPrice?.addEventListener('input', () => {
        playClickSound();
        vibrate(5);
        calculateDiscount();
    });

    elements.discountPct?.addEventListener('input', () => {
        playClickSound();
        vibrate(5);
        // Sync active preset chip
        document.querySelectorAll('.discount-chip').forEach(c => {
            c.classList.toggle('active', c.dataset.pct === elements.discountPct.value);
        });
        calculateDiscount();
    });

    // Preset chips
    elements.discountPresets?.addEventListener('click', (e) => {
        const chip = e.target.closest('.discount-chip');
        if (!chip) return;
        playClickSound();
        vibrate(8);
        document.querySelectorAll('.discount-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        elements.discountPct.value = chip.dataset.pct;
        calculateDiscount();
    });

    // Form submit
    elements.discountForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        playClickSound();
        vibrate(15);
        calculateDiscount();
        if (appState.currentDiscountResult) {
            const r = appState.currentDiscountResult;
            saveToHistory('Discount', {
                summary: `${r.price.toLocaleString('en-IN')} · ${r.pct}% off → ${'₹' + r.finalPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`,
                price: r.price,
                pct: r.pct,
                discountAmt: r.discountAmt,
                finalPrice: r.finalPrice
            });
            saveResultsToStorage();
        }
    });

    // Clear
    elements.clearDiscount?.addEventListener('click', () => {
        playClickSound();
        elements.discountForm?.reset();
        document.querySelectorAll('.discount-chip').forEach(c => c.classList.remove('active'));
        elements.discountResult?.classList.add('hidden');
        elements.discountActions?.classList.add('hidden');
        appState.currentDiscountResult = null;
        saveResultsToStorage();
        ['discount-price', 'discount-pct'].forEach(id => {
            const el = document.getElementById(id);
            el?.closest('.input-with-prefix')?.classList.remove('filled');
        });
        ['discount-price-error', 'discount-pct-error'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        });
    });

    // Share & WhatsApp
    elements.discountShare?.addEventListener('click', async () => {
        playClickSound();
        const text = appState.currentDiscountResult?.text || '';
        await shareContent('Discount Calculator', text);
    });

    elements.discountWhatsapp?.addEventListener('click', () => {
        playClickSound();
        const text = appState.currentDiscountResult?.text || '';
        shareToWhatsApp(text);
    });

    // ============================================================
    // Settlement Auto-Calculation (Forward & Reverse)
    // ============================================================

    function formatINR(val) {
        return '₹' + Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    // --- Mode Toggle with State Preservation & Smooth Transition ---
    elements.settlementModeSlider?.addEventListener('click', (e) => {
        const option = e.target.closest('.slider-option');
        if (!option) return;

        playClickSound();
        const mode = option.dataset.mode;
        elements.settlementModeInput.value = mode;
        elements.settlementModeSlider.classList.toggle('active-reverse', mode === 'reverse');

        // Save current mode state before switching
        saveForwardState();
        saveReverseState();

        // Hide current section with fade, show target
        if (mode === 'forward') {
            elements.settlementReverse?.classList.add('reverse-exit');
            setTimeout(() => {
                elements.settlementReverse?.classList.add('hidden');
                elements.settlementReverse?.classList.remove('reverse-exit');
                elements.settlementForward?.classList.remove('hidden', 'forward-exit');
                elements.settlementForward?.classList.add('forward-enter');
                setTimeout(() => {
                    elements.settlementForward?.classList.remove('forward-enter');
                    if (forwardState.collectionAmount || forwardState.totalCharges || forwardState.settlenowCharges) {
                        calculateSettlement();
                    }
                }, 10);
            }, 150);
        } else {
            elements.settlementForward?.classList.add('forward-exit');
            setTimeout(() => {
                elements.settlementForward?.classList.add('hidden');
                elements.settlementForward?.classList.remove('forward-exit');
                elements.settlementReverse?.classList.remove('hidden', 'reverse-exit');
                elements.settlementReverse?.classList.add('reverse-enter');
                setTimeout(() => {
                    elements.settlementReverse?.classList.remove('reverse-enter');
                    if (reverseState.collectionAmount || reverseState.available) {
                        calculateReverseSettlement();
                    }
                }, 10);
            }, 150);
        }
    });

    // --- State Save Functions ---
    function saveForwardState() {
        forwardState.collectionAmount = elements.collectionAmount?.value || '';
        forwardState.totalCharges = elements.totalCharges?.value || '';
        forwardState.settlenowCharges = elements.settlenowCharges?.value || '';
    }

    function saveReverseState() {
        reverseState.collectionAmount = elements.revCollectionAmount?.value || '';
        reverseState.available = elements.revAvailable?.value || '';
    }

    // --- Forward Mode ---
    var _t_calculateSettlement;
    function calculateSettlement() { clearTimeout(_t_calculateSettlement); _t_calculateSettlement = setTimeout(calculateSettlementNow, 220); }
    function calculateSettlementNow() {
        const collectRaw = elements.collectionAmount?.value.replace(/,/g, '') || '';
        const chargesRaw = elements.totalCharges?.value.replace(/,/g, '') || '';
        const settleRaw = elements.settlenowCharges?.value.replace(/,/g, '') || '';

        const collect = parseFloat(collectRaw);
        const charges = parseFloat(chargesRaw);
        const settle = parseFloat(settleRaw);

        if (!collectRaw || !chargesRaw || !settleRaw ||
            isNaN(collect) || isNaN(charges) || isNaN(settle) ||
            !Number.isFinite(collect) || !Number.isFinite(charges) || !Number.isFinite(settle) ||
            collect < 0 || charges < 0 || settle < 0) {
            elements.settlementSummary?.classList.add('hidden');
            elements.settlementActions?.classList.add('hidden');
            appState.currentSettlementResult = null;
            return;
        }

        const calc = IC_CALC.settlementForward(collect, charges, settle);
        if (calc.error) {
            elements.settlementSummary?.classList.add('hidden');
            elements.settlementActions?.classList.add('hidden');
            appState.currentSettlementResult = null;
            return;
        }
        const deducted = calc.deducted;
        const available = calc.available;
        const percent = calc.percent;

        if (elements.sDisplayCollection) animateINR(elements.sDisplayCollection, collect);
        if (elements.sDisplayCharges) animateINR(elements.sDisplayCharges, charges);
        if (elements.sDisplaySettlenow) animateINR(elements.sDisplaySettlenow, settle);
        if (elements.sDisplayDeducted) animateINR(elements.sDisplayDeducted, deducted);
        if (elements.sDisplaySettlement) animateINR(elements.sDisplaySettlement, Math.max(0, available));
        if (elements.sDisplayPercent) animatePercent(elements.sDisplayPercent, percent);

        elements.settlementSummary?.classList.remove('hidden');
        elements.settlementActions?.classList.remove('hidden');
        saveResultsToStorage();

        // Store current result for PDF/share
        appState.currentSettlementResult = {
            type: 'forward',
            collection: collect,
            charges: charges,
            settlenow: settle,
            deducted: deducted,
            available: available,
            percent: percent,
            text: `Settlement Summary\nCollection Amount: ${formatINR(collect)}\nTotal Charges: ${formatINR(charges)}\nSettleNow Charges: ${formatINR(settle)}\nTotal Charges Deducted: ${formatINR(deducted)}\nAvailable for Settlement: ${formatINR(Math.max(0, available))}\nEffective Charge %: ${percent.toFixed(2)}%`
        };

        saveToHistory('Settlement', {
            summary: `Available: ${formatINR(Math.max(0, available))} @ ${percent.toFixed(2)}%`,
            mode: 'forward',
            collection: collect,
            charges: charges,
            settlenow: settle,
            available: available,
            deducted: deducted,
            percent: percent
        });
    }

    elements.collectionAmount?.addEventListener('input', () => { saveForwardState(); calculateSettlement(); });
    elements.totalCharges?.addEventListener('input', () => { saveForwardState(); calculateSettlement(); });
    elements.settlenowCharges?.addEventListener('input', () => { saveForwardState(); calculateSettlement(); });

    // --- Reverse Mode ---
    var _t_calculateReverseSettlement;
    function calculateReverseSettlement() { clearTimeout(_t_calculateReverseSettlement); _t_calculateReverseSettlement = setTimeout(calculateReverseSettlementNow, 220); }
    function calculateReverseSettlementNow() {
        const collectRaw = elements.revCollectionAmount?.value.replace(/,/g, '') || '';
        const availableRaw = elements.revAvailable?.value.replace(/,/g, '') || '';

        const collect = parseFloat(collectRaw);
        const available = parseFloat(availableRaw);

        if (!collectRaw || !availableRaw ||
            isNaN(collect) || isNaN(available) ||
            !Number.isFinite(collect) || !Number.isFinite(available) ||
            collect < 0 || available < 0 || available > collect) {
            elements.reverseSummary?.classList.add('hidden');
            elements.revSettlementActions?.classList.add('hidden');
            appState.currentRevSettlementResult = null;
            return;
        }

        const calc = IC_CALC.settlementReverse(collect, available);
        if (calc.error) {
            elements.reverseSummary?.classList.add('hidden');
            elements.revSettlementActions?.classList.add('hidden');
            appState.currentRevSettlementResult = null;
            return;
        }
        const deducted = calc.deducted;
        const percent = calc.percent;

        if (elements.rDisplayCollection) animateINR(elements.rDisplayCollection, collect);
        if (elements.rDisplayAvailable) animateINR(elements.rDisplayAvailable, available);
        if (elements.rDisplayDeducted) animateINR(elements.rDisplayDeducted, deducted);
        if (elements.rDisplayPercent) animatePercent(elements.rDisplayPercent, percent);

        elements.reverseSummary?.classList.remove('hidden');
        elements.revSettlementActions?.classList.remove('hidden');
        saveResultsToStorage();

        // Store current result for PDF/share
        appState.currentRevSettlementResult = {
            type: 'reverse',
            collection: collect,
            available: available,
            deducted: deducted,
            percent: percent,
            text: `Reverse Settlement Summary\nCollection Amount: ${formatINR(collect)}\nAvailable for Settlement: ${formatINR(available)}\nTotal Charges Deducted: ${formatINR(deducted)}\nEffective Charge %: ${percent.toFixed(2)}%`
        };

        saveToHistory('Settlement', {
            summary: `Deducted: ${formatINR(deducted)} @ ${percent.toFixed(2)}%`,
            mode: 'reverse',
            collection: collect,
            available: available,
            deducted: deducted,
            percent: percent
        });
    }

    elements.revCollectionAmount?.addEventListener('input', () => { saveReverseState(); calculateReverseSettlement(); });
    elements.revAvailable?.addEventListener('input', () => { saveReverseState(); calculateReverseSettlement(); });

    // ============================================================
    // Settlement PDF & Share
    // ============================================================

    function getSettlementData(mode) {
        return mode === 'forward' ? appState.currentSettlementResult : appState.currentRevSettlementResult;
    }

    function generateSettlementPDF(mode) {
        if (typeof window.jspdf === 'undefined' && typeof jspdf === 'undefined') {
            loadVendor('jspdf').then(() => generateSettlementPDF(mode)).catch(() => alert(L('PDF library could not be loaded.', 'PDF लाइब्रेरी लोड नहीं हो सकी।')));
            return;
        }

        const data = getSettlementData(mode);
        if (!data) { alert(L('No settlement result to export. Please enter values first.', 'एक्सपोर्ट के लिए कोई सेटलमेंट परिणाम नहीं। पहले मान भरें।')); return; }

        const jspdfLib = window.jspdf || jspdf;
        const { jsPDF } = jspdfLib;
        const doc = new jsPDF();
        const pw = 210;
        const sid = 'STL-' + Date.now().toString(36).toUpperCase();

        const c = {
            deep:    [37, 61, 44],
            forest:  [46, 111, 64],
            sage:    [104, 186, 127],
            mint:    [207, 255, 220],
            white:   [255, 255, 255],
            offWhite:[248, 253, 249],
            light:   [235, 248, 238],
            divider: [210, 235, 216],
            text:    [37, 61, 44],
            muted:   [110, 140, 118],
            red:     [255, 90, 90],
            gold:    [218, 175, 70],
        };

        // Header
        doc.setFillColor(...c.deep);
        doc.rect(0, 0, pw, 48, 'F');
        doc.setFillColor(...c.sage);
        doc.rect(0, 48, pw, 1.5, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        doc.setTextColor(...c.white);
        doc.text('Settlement Receipt', 54, 24);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...c.sage);
        doc.text('Advanced Calculator  ·  Payment Summary', 54, 33);

        const dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

        // Settlement ID pill
        doc.setFillColor(...c.forest);
        doc.roundedRect(128, 12, 64, 10, 3, 3, 'F');
        doc.setFontSize(7);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...c.sage);
        doc.text('ID: ' + sid, 160, 18.5, { align: 'center' });

        // Date pill
        doc.setFillColor(...c.forest);
        doc.roundedRect(128, 26, 64, 10, 3, 3, 'F');
        doc.setFontSize(7);
        doc.setTextColor(...c.mint);
        doc.text(dateStr, 160, 32.5, { align: 'center' });

        // Helpers
        const sectionHead = (y, title) => {
            doc.setFillColor(...c.deep);
            doc.roundedRect(18, y, 174, 9, 2, 2, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(...c.mint);
            doc.text(title, 24, y + 6.5);
            return y + 14;
        };

        const dataRow = (y, label, value, alt = false) => {
            if (alt) { doc.setFillColor(...c.light); doc.rect(18, y - 4.5, 174, 10, 'F'); }
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.5);
            doc.setTextColor(...c.muted);
            doc.text(label, 24, y);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...c.text);
            doc.text(value, 188, y, { align: 'right' });
            return y + 11;
        };

        const resultCard = (y, label, value, highlight = false, color = null) => {
            if (highlight) {
                doc.setFillColor(...(color || c.forest));
                doc.roundedRect(18, y, 174, 24, 4, 4, 'F');
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(...c.mint);
                doc.text(label, 24, y + 8);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(16);
                doc.setTextColor(...c.white);
                doc.text(value, 24, y + 20);
            } else {
                doc.setFillColor(...c.light);
                doc.roundedRect(18, y, 174, 22, 4, 4, 'F');
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(...(color || c.muted));
                doc.text(label, 24, y + 7);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(14);
                doc.setTextColor(...c.text);
                doc.text(value, 24, y + 18);
            }
            return y + (highlight ? 30 : 27);
        };

        const drawFooter = () => {
            const ph = doc.internal.pageSize.height;
            doc.setDrawColor(...c.sage);
            doc.setLineWidth(0.8);
            doc.line(18, ph - 18, 192, ph - 18);
            doc.setFillColor(...c.sage);
            doc.circle(18, ph - 18, 1.5, 'F');
            doc.circle(192, ph - 18, 1.5, 'F');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(...c.muted);
            doc.text('Generated by Advanced Settlement Calculator  |  ' + sid, 105, ph - 11, { align: 'center' });
            doc.text('(c) ' + new Date().getFullYear() + '  |  This is a computer-generated receipt.', 105, ph - 6.5, { align: 'center' });
        };

        const fmt = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        // Content
        let y = 58;

        // Header label
        doc.setFillColor(...c.deep);
        doc.roundedRect(18, y, 100, 7, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...c.sage);
        doc.text(data.type === 'forward' ? 'FORWARD SETTLEMENT' : 'REVERSE SETTLEMENT', 68, y + 5, { align: 'center' });
        y += 16;

        // Details
        y = sectionHead(y, 'SETTLEMENT DETAILS');

        if (data.type === 'forward') {
            y = dataRow(y, 'Collection Amount', 'Rs. ' + fmt(data.collection), false);
            y = dataRow(y, 'Total Charges', 'Rs. ' + fmt(data.charges), true);
            y = dataRow(y, 'SettleNow Charges', 'Rs. ' + fmt(data.settlenow), false);
            y = dataRow(y, 'Total Charges Deducted', 'Rs. ' + fmt(data.deducted), true);
        } else {
            y = dataRow(y, 'Collection Amount', 'Rs. ' + fmt(data.collection), false);
            y = dataRow(y, 'Available for Settlement', 'Rs. ' + fmt(data.available), true);
            y = dataRow(y, 'Total Charges Deducted', 'Rs. ' + fmt(data.deducted), false);
        }
        y += 6;

        // Results
        y = sectionHead(y, 'SUMMARY');
        y += 4;
        y = resultCard(y, 'Available for Settlement', 'Rs. ' + fmt(Math.max(0, data.available)), true);
        y = resultCard(y, 'Total Charges Deducted', 'Rs. ' + fmt(data.deducted), false, c.red);
        y = resultCard(y, 'Effective Charge %', data.percent.toFixed(2) + '%', false, c.gold);

        drawFooter();
        doc.save('settlement-' + sid.toLowerCase() + '.pdf');
    }

    function shareSettlement(mode) {
        const data = getSettlementData(mode);
        if (!data) { alert(L('No settlement result to share. Please enter values first.', 'शेयर करने के लिए कोई सेटलमेंट परिणाम नहीं। पहले मान भरें।')); return; }

        const shareText = data.text || '';
        const shareData = { title: 'Settlement Summary', text: shareText, url: window.location.href };

        if (navigator.share) {
            navigator.share(shareData).catch(() => {});
        } else {
            copyTextSecurely(shareText, L('Settlement summary copied', 'सेटलमेंट सारांश कॉपी हो गया'));
        }
    }

    elements.settlementPdf?.addEventListener('click', () => { playClickSound(); generateSettlementPDF('forward'); });
    elements.settlementShare?.addEventListener('click', () => { playClickSound(); shareSettlement('forward'); });
    elements.revSettlementPdf?.addEventListener('click', () => { playClickSound(); generateSettlementPDF('reverse'); });
    elements.revSettlementShare?.addEventListener('click', () => { playClickSound(); shareSettlement('reverse'); });

    // ============================================================
    // Comparison Mode
    // ============================================================

    function showCompareDifference(difference) {
        if (!elements.compareDifference) return;
        const absDiff = Math.abs(difference);
        elements.compareDifference.textContent = `₹${absDiff.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
        if (!elements.compareDifferenceLabel) return;
        if (absDiff < 0.5) {
            elements.compareDifferenceLabel.innerHTML = `<i class="bi bi-dash-circle-fill"></i> ${L('Both earn the same', 'दोनों बराबर कमाते हैं')}`;
        } else if (difference > 0) {
            elements.compareDifferenceLabel.innerHTML = `<i class="bi bi-arrow-up-circle-fill"></i> ${L('CI earns more by', 'CI ज़्यादा देता है:')}`;
        } else {
            elements.compareDifferenceLabel.innerHTML = `<i class="bi bi-arrow-down-circle-fill"></i> ${L('SI earns more by', 'SI ज़्यादा देता है:')}`;
        }
    }
    
    elements.compareForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        playClickSound();
        
        document.getElementById('compare-skeleton')?.classList.remove('hidden');
        elements.compareResults?.classList.add('hidden');
        elements.compareChartContainer?.classList.add('hidden');

        setTimeout(() => {
            document.getElementById('compare-skeleton')?.classList.add('hidden');

            const principal = parseFloat(document.getElementById('compare-principal').value.replace(/,/g, ''));
            const rate = parseFloat(document.getElementById('compare-rate').value.replace(/,/g, ''));
            const time = parseFloat(document.getElementById('compare-time').value.replace(/,/g, ''));
            
            if (isNaN(principal) || isNaN(rate) || isNaN(time) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(time) || principal <= 0 || rate <= 0 || time <= 0) {
                return;
            }
            
            const simpleInterest = (principal * rate * time) / 100;
            const simpleTotal = principal + simpleInterest;
            const compoundTotal = principal * Math.pow(1 + rate / 100, time);
            const compoundInterest = compoundTotal - principal;
            const difference = compoundInterest - simpleInterest;
            
            if (!Number.isFinite(compoundTotal) || !Number.isFinite(difference)) {
                elements.compareResults?.classList.add('hidden');
                elements.compareChartContainer?.classList.add('hidden');
                return;
            }

            elements.compareSimpleInterest.textContent = `₹${simpleInterest.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
            elements.compareSimpleTotal.textContent = `₹${simpleTotal.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
            elements.compareCompoundInterest.textContent = `₹${compoundInterest.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
            elements.compareCompoundTotal.textContent = `₹${compoundTotal.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
            showCompareDifference(difference);
            
            elements.compareResults?.classList.remove('hidden');
            
            appState.compareChartData = { principal, time, rate };
            generateCompareChart(principal, time, rate);
            
            saveToHistory('Comparison', {
                summary: `Difference: ₹${difference.toLocaleString('en-IN', {maximumFractionDigits: 0})}`,
                principal: principal,
                rate: rate,
                time: time,
                simpleInterest: simpleInterest,
                compoundInterest: compoundInterest,
                difference: difference
            });
        }, 400);
    });
    
    function generateCompareChart(principal, years, rate) {
        if (!elements.compareChartContainer) return;
        if (typeof Chart === 'undefined') { loadVendor('chart').then(() => generateCompareChart(principal, years, rate)).catch(() => {}); return; }
        
        const ctx = document.getElementById('compare-chart')?.getContext('2d');
        if (!ctx) return;
        
        if (appState.compareChart) appState.compareChart.destroy();
        
        const steps = Math.max(1, Math.min(Math.ceil(years), 20));
        const stepYears = years / steps;
        const labels = Array.from({length: steps + 1}, (_, i) => {
            const t = Math.round(stepYears * i * 100) / 100;
            return `Year ${t}`;
        });
        
        const simpleData = [principal];
        const compoundData = [principal];
        
        for (let i = 1; i <= steps; i++) {
            const t = stepYears * i;
            simpleData.push(principal + (principal * rate * t / 100));
            compoundData.push(principal * Math.pow(1 + rate / 100, t));
        }
        
        appState.compareChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Simple Interest',
                        data: simpleData,
                        borderColor: '#68BA7F',
                        borderWidth: 2.5,
                        backgroundColor: (context) => {
                            const chart = context.chart;
                            const { ctx: c, chartArea } = chart;
                            if (!chartArea) return 'rgba(104,186,127,0.1)';
                            const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                            g.addColorStop(0, 'rgba(104,186,127,0.3)');
                            g.addColorStop(0.6, 'rgba(104,186,127,0.08)');
                            g.addColorStop(1, 'rgba(104,186,127,0.01)');
                            return g;
                        },
                        fill: true,
                        tension: 0.35,
                        pointRadius: 5,
                        pointBackgroundColor: '#68BA7F',
                        pointBorderColor: '#253D2C',
                        pointBorderWidth: 2.5,
                        pointHoverRadius: 8,
                        pointHoverBackgroundColor: '#CFFFDC',
                        pointHoverBorderColor: '#2E6F40',
                        pointHoverBorderWidth: 3,
                        borderDash: [6, 3]
                    },
                    {
                        label: 'Compound Interest',
                        data: compoundData,
                        borderColor: '#CFFFDC',
                        borderWidth: 3,
                        backgroundColor: (context) => {
                            const chart = context.chart;
                            const { ctx: c, chartArea } = chart;
                            if (!chartArea) return 'rgba(207,255,220,0.1)';
                            const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                            g.addColorStop(0, 'rgba(207,255,220,0.35)');
                            g.addColorStop(0.5, 'rgba(104,186,127,0.12)');
                            g.addColorStop(1, 'rgba(46,111,64,0.02)');
                            return g;
                        },
                        fill: true,
                        tension: 0.35,
                        pointRadius: 6,
                        pointBackgroundColor: '#CFFFDC',
                        pointBorderColor: '#253D2C',
                        pointBorderWidth: 2.5,
                        pointHoverRadius: 9,
                        pointHoverBackgroundColor: '#fff',
                        pointHoverBorderColor: '#68BA7F',
                        pointHoverBorderWidth: 3
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: {
                        labels: {
                            color: '#CFFFDC',
                            font: { size: 11, weight: '600', family: 'DM Sans' },
                            usePointStyle: true,
                            pointStyle: 'circle',
                            padding: 16
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(37,61,44,0.92)',
                        titleColor: '#CFFFDC',
                        bodyColor: '#68BA7F',
                        borderColor: 'rgba(104,186,127,0.3)',
                        borderWidth: 1,
                        cornerRadius: 10,
                        padding: 12,
                        titleFont: { size: 12, weight: '700', family: 'DM Sans' },
                        bodyFont: { size: 11, family: 'DM Mono' },
                        displayColors: true,
                        boxPadding: 4,
                        callbacks: {
                            label: (item) => `${item.dataset.label}: ₹ ${item.raw.toLocaleString('en-IN', {maximumFractionDigits: 0})}`
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#68BA7F', font: { size: 10, family: 'DM Sans' } },
                        grid: { color: 'rgba(104,186,127,0.08)', drawBorder: false }
                    },
                    y: {
                        ticks: {
                            color: '#68BA7F',
                            font: { size: 10, family: 'DM Mono' },
                            callback: (v) => v >= 100000 ? (v/100000).toFixed(1)+'L' : v >= 1000 ? (v/1000).toFixed(0)+'K' : v
                        },
                        grid: { color: 'rgba(104,186,127,0.08)', drawBorder: false }
                    }
                }
            }
        });
        
        elements.compareChartContainer?.classList.remove('hidden');
    }
    
    // Auto-calculate comparison on input change (Issue 9)
    var _t_autoCalculateCompare;
    function autoCalculateCompare() { clearTimeout(_t_autoCalculateCompare); _t_autoCalculateCompare = setTimeout(autoCalculateCompareNow, 220); }
    function autoCalculateCompareNow() {
        const principal = parseFloat(document.getElementById('compare-principal')?.value.replace(/,/g, '') || '');
        const rate = parseFloat(document.getElementById('compare-rate')?.value.replace(/,/g, '') || '');
        const time = parseFloat(document.getElementById('compare-time')?.value.replace(/,/g, '') || '');

        if (isNaN(principal) || isNaN(rate) || isNaN(time) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(time) || principal <= 0 || rate <= 0 || time <= 0) {
            elements.compareResults?.classList.add('hidden');
            elements.compareChartContainer?.classList.add('hidden');
            return;
        }

        const simpleInterest = (principal * rate * time) / 100;
        const simpleTotal = principal + simpleInterest;
        const compoundTotal = principal * Math.pow(1 + rate / 100, time);
        const compoundInterest = compoundTotal - principal;
        const difference = compoundInterest - simpleInterest;

        if (!Number.isFinite(compoundTotal) || !Number.isFinite(difference)) {
            elements.compareResults?.classList.add('hidden');
            elements.compareChartContainer?.classList.add('hidden');
            return;
        }

        elements.compareSimpleInterest.textContent = `₹${simpleInterest.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
        elements.compareSimpleTotal.textContent = `₹${simpleTotal.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
        elements.compareCompoundInterest.textContent = `₹${compoundInterest.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
        elements.compareCompoundTotal.textContent = `₹${compoundTotal.toLocaleString('en-IN', {maximumFractionDigits: 0})}`;
        showCompareDifference(difference);

        elements.compareResults?.classList.remove('hidden');

        appState.compareChartData = { principal, time, rate };
        generateCompareChart(principal, time, rate);
    }

    ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', () => {
                const p = document.getElementById('compare-principal')?.value.replace(/,/g, '') || '';
                const r = document.getElementById('compare-rate')?.value.replace(/,/g, '') || '';
                const t = document.getElementById('compare-time')?.value.replace(/,/g, '') || '';
                if (p && r && t) {
                    autoCalculateCompare();
                } else {
                    clearTimeout(_t_autoCalculateCompare);
                    elements.compareResults?.classList.add('hidden');
                    elements.compareChartContainer?.classList.add('hidden');
                }
            });
        }
    });

    // Clear Compare Form
    elements.clearCompare?.addEventListener('click', () => {
        playClickSound();
        elements.compareForm?.reset();
        elements.compareResults?.classList.add('hidden');
        elements.compareChartContainer?.classList.add('hidden');
        if (appState.compareChart) {
            appState.compareChart.destroy();
            appState.compareChart = null;
        }
        
        appState.compareChartData = null;
        
        ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
            const el = document.getElementById(id);
            el?.closest('.input-wrapper')?.classList.remove('valid', 'invalid');
        });
    });

    // ============================================================
    // Share & Export Functions
    // ============================================================
    
    elements.shareButton?.addEventListener('click', async () => {
        playClickSound();
        const text = appState.currentResult?.text || '';
        await shareContent('Interest Calculation', text);
    });
    
    elements.whatsappButton?.addEventListener('click', () => {
        playClickSound();
        const text = appState.currentResult?.text || '';
        shareToWhatsApp(text);
    });
    
    elements.emiWhatsapp?.addEventListener('click', () => {
        playClickSound();
        const text = appState.currentEmiResult?.text || '';
        shareToWhatsApp(text);
    });
    
    function shareToWhatsApp(text) {
        const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
        window.open(url, '_blank');
    }
    
    async function shareContent(title, text) {
        const shareData = { title, text, url: window.location.href };

        if (navigator.share) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                // User dismissed the share sheet — nothing to do.
            }
        } else {
            await copyTextSecurely(text, L('Copied to clipboard', 'क्लिपबोर्ड पर कॉपी हो गया'));
        }
    }

    // ============================================================
    // PDF Generation
    // ============================================================
    
    elements.pdfButton?.addEventListener('click', () => {
        playClickSound();
        generatePDF('interest');
    });
    
    elements.emiPdf?.addEventListener('click', () => {
        playClickSound();
        generatePDF('emi');
    });
    
    function generatePDF(type) {
        if (typeof window.jspdf === 'undefined' && typeof jspdf === 'undefined') {
            loadVendor('jspdf').then(() => generatePDF(type)).catch(() => alert(L('PDF library could not be loaded.', 'PDF लाइब्रेरी लोड नहीं हो सकी।')));
            return;
        }
        
        const jspdfLib = window.jspdf || jspdf;
        const { jsPDF } = jspdfLib;
        const doc = new jsPDF();
        const pw = 210; // page width
        
        // Lush Forest Palette for PDF
        const c = {
            deep:    [37, 61, 44],     // #253D2C
            forest:  [46, 111, 64],    // #2E6F40
            sage:    [104, 186, 127],  // #68BA7F
            mint:    [207, 255, 220],  // #CFFFDC
            white:   [255, 255, 255],
            offWhite:[248, 253, 249],
            light:   [235, 248, 238],
            divider: [210, 235, 216],
            text:    [37, 61, 44],
            muted:   [110, 140, 118],
            gold:    [218, 175, 70],
        };
        
        // ── Header ────────────────────────────────
        // Deep green header band
        doc.setFillColor(...c.deep);
        doc.rect(0, 0, pw, 48, 'F');
        
        // Thin accent line below header
        doc.setFillColor(...c.sage);
        doc.rect(0, 48, pw, 1.5, 'F');
        
        // Decorative circles (subtle)
        doc.setFillColor(42, 72, 50);
        doc.circle(185, 10, 28, 'F');
        doc.setFillColor(40, 68, 48);
        doc.circle(198, 38, 16, 'F');
        
        // Logo icon
        doc.setFillColor(...c.sage);
        doc.roundedRect(18, 10, 28, 28, 5, 5, 'F');
        doc.setFillColor(...c.deep);
        doc.roundedRect(23, 15, 18, 8, 2, 2, 'F');
        doc.setFillColor(...c.white);
        doc.roundedRect(24, 16, 16, 6, 1, 1, 'F');
        doc.setFillColor(...c.deep);
        for (let r = 0; r < 2; r++)
            for (let cl = 0; cl < 3; cl++)
                doc.roundedRect(23 + cl * 6.5, 26 + r * 5.5, 4.5, 3.5, 1, 1, 'F');
        
        // Title
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        doc.setTextColor(...c.white);
        doc.text('Financial Report', 54, 24);
        
        // Subtitle
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...c.sage);
        doc.text('Interest Calculator  ·  Premium Statement', 54, 33);
        
        // Date pill
        const dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        doc.setFillColor(...c.forest);
        doc.roundedRect(140, 14, 52, 10, 3, 3, 'F');
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...c.mint);
        doc.text(dateStr, 166, 20.5, { align: 'center' });
        
        // ── Helpers ────────────────────────────────
        const sectionHead = (y, title) => {
            doc.setFillColor(...c.deep);
            doc.roundedRect(18, y, 174, 9, 2, 2, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(...c.mint);
            doc.text(title, 24, y + 6.5);
            return y + 14;
        };
        
        const dataRow = (y, label, value, alt = false) => {
            if (alt) { doc.setFillColor(...c.light); doc.rect(18, y - 4.5, 174, 10, 'F'); }
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.5);
            doc.setTextColor(...c.muted);
            doc.text(label, 24, y);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...c.text);
            doc.text(value, 188, y, { align: 'right' });
            return y + 11;
        };
        
        const resultCard = (y, label, value, highlight = false) => {
            if (highlight) {
                doc.setFillColor(...c.forest);
                doc.roundedRect(18, y, 174, 24, 4, 4, 'F');
                // Decorative circle
                doc.setFillColor(56, 130, 76);
                doc.circle(182, y + 12, 14, 'F');
                doc.setFillColor(64, 140, 84);
                doc.circle(168, y + 12, 9, 'F');
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(...c.mint);
                doc.text(label, 24, y + 8);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(16);
                doc.setTextColor(...c.white);
                doc.text(value, 24, y + 20);
            } else {
                doc.setFillColor(...c.light);
                doc.roundedRect(18, y, 174, 22, 4, 4, 'F');
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(...c.muted);
                doc.text(label, 24, y + 7);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(14);
                doc.setTextColor(...c.text);
                doc.text(value, 24, y + 18);
            }
            return y + (highlight ? 30 : 27);
        };
        
        const infoCard = (x, y, w, title, value, accent) => {
            doc.setFillColor(...c.offWhite);
            doc.setDrawColor(...c.divider);
            doc.roundedRect(x, y, w, 30, 4, 4, 'FD');
            doc.setFillColor(...accent);
            doc.roundedRect(x, y, 3.5, 30, 2, 2, 'F');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(...c.muted);
            doc.text(title, x + 10, y + 11);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.setTextColor(...c.text);
            doc.text(value, x + 10, y + 23);
        };
        
        // ── Footer ────────────────────────────────
        const drawFooter = () => {
            const ph = doc.internal.pageSize.height;
            // Green gradient line
            doc.setDrawColor(...c.sage);
            doc.setLineWidth(0.8);
            doc.line(18, ph - 18, 192, ph - 18);
            // Small accent dot
            doc.setFillColor(...c.sage);
            doc.circle(18, ph - 18, 1.5, 'F');
            doc.circle(192, ph - 18, 1.5, 'F');
            // Text
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(...c.muted);
            doc.text('Generated by Advanced Financial Calculator  |  Lush Forest', 105, ph - 11, { align: 'center' });
            doc.text(`(c) ${new Date().getFullYear()}  |  This is an auto-generated report for reference only.`, 105, ph - 6.5, { align: 'center' });
        };
        
        // ── Content ────────────────────────────────
        let y = 58;
        
        if (type === 'interest' && appState.currentResult) {
            const r = appState.currentResult;
            if (!r.principal || !r.rate || !r.time) { alert(L('No calculation result. Please calculate first.', 'कोई गणना परिणाम नहीं। पहले गणना करें।')); return; }
            
            const timeConv = { 'Years': 1, 'Months': 1/12, 'Weeks': 1/52, 'Days': 1/365, 'Quarters': 0.25 };
            const tY = r.time * (timeConv[r.timeUnit] || 1);
            const freqSelect = document.getElementById('frequency');
            const freq = freqSelect ? freqSelect.value : 'Annually';
            const freqMap = { 'Annually': 1, 'Semi-Annually': 2, 'Quarterly': 4, 'Monthly': 12 };
            const n = freqMap[freq] || 1;
            let interest, total;
            if (r.type === 'compound') {
                total = r.principal * Math.pow(1 + (r.rate / 100) / n, n * tY);
                interest = total - r.principal;
            } else {
                interest = r.principal * r.rate * tY / 100;
                total = r.principal + interest;
            }
            const fmt = (v) => (v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
            
            // Info cards
            infoCard(18, y, 56, 'PRINCIPAL', `Rs. ${fmt(r.principal)}`, c.sage);
            infoCard(77, y, 56, 'RATE (P.A.)', `${r.rate}%`, c.gold);
            infoCard(136, y, 56, 'DURATION', `${r.time} ${r.timeUnit}`, c.forest);
            y += 38;
            
            // Type badge
            doc.setFillColor(...(r.type === 'compound' ? c.forest : c.sage));
            doc.roundedRect(18, y, 52, 7, 2, 2, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(...c.white);
            doc.text(r.type === 'compound' ? 'COMPOUND INTEREST' : 'SIMPLE INTEREST', 44, y + 5, { align: 'center' });
            if (r.type === 'compound') {
                doc.setFillColor(...c.gold);
                doc.roundedRect(74, y, 38, 7, 2, 2, 'F');
                doc.setTextColor(...c.deep);
                doc.text(freq.toUpperCase(), 93, y + 5, { align: 'center' });
            }
            y += 16;
            
            // Details
            y = sectionHead(y, 'CALCULATION DETAILS');
            y = dataRow(y, 'Principal Amount', `Rs. ${fmt(r.principal)}`, false);
            y = dataRow(y, 'Annual Interest Rate', `${r.rate}%`, true);
            y = dataRow(y, 'Time Period', `${r.time} ${r.timeUnit}`, false);
            y = dataRow(y, 'Type', r.type === 'compound' ? 'Compound Interest' : 'Simple Interest', true);
            if (r.type === 'compound') y = dataRow(y, 'Compounding', freq, false);
            y += 6;
            
            // Results
            y = sectionHead(y, 'RESULTS');
            y += 4;
            y = resultCard(y, 'Interest Earned', `Rs. ${fmt(interest)}`, false);
            y = resultCard(y, 'Total Amount (Principal + Interest)', `Rs. ${fmt(total)}`, true);
            
        } else if (type === 'emi' && appState.currentEmiResult) {
            const r = appState.currentEmiResult;
            const fmt = (v) => (v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
            
            // Info cards
            infoCard(18, y, 56, 'LOAN', `Rs. ${fmt(r.principal)}`, c.sage);
            infoCard(77, y, 56, 'RATE (P.A.)', `${r.rate}%`, c.gold);
            infoCard(136, y, 56, 'TENURE', `${r.tenure} mo`, c.forest);
            y += 38;
            
            // Badge
            doc.setFillColor(...c.deep);
            doc.roundedRect(18, y, 52, 7, 2, 2, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(...c.sage);
            doc.text('EMI CALCULATION', 44, y + 5, { align: 'center' });
            y += 16;
            
            // Details
            y = sectionHead(y, 'LOAN DETAILS');
            y = dataRow(y, 'Loan Principal', `Rs. ${fmt(r.principal)}`, false);
            y = dataRow(y, 'Annual Interest Rate', `${r.rate}%`, true);
            y = dataRow(y, 'Monthly Rate', `${(r.rate / 12).toFixed(3)}%`, false);
            y = dataRow(y, 'Tenure', `${r.tenure} months (${(r.tenure / 12).toFixed(1)} yrs)`, true);
            y += 6;
            
            // Payment Summary
            y = sectionHead(y, 'PAYMENT SUMMARY');
            y += 4;
            y = resultCard(y, 'Monthly EMI', `Rs. ${fmt(r.emi)}`, true);
            y = resultCard(y, 'Total Interest Payable', `Rs. ${fmt(r.totalInterest)}`, false);
            y = resultCard(y, 'Total Amount Payable', `Rs. ${fmt(r.totalPayment)}`, false);
            
            // Ratio bar
            y += 4;
            doc.setFillColor(...c.light);
            doc.roundedRect(18, y, 174, 18, 4, 4, 'F');
            doc.setFillColor(...c.divider);
            doc.roundedRect(24, y + 11, 164, 4, 2, 2, 'F');
            const pw2 = 164 * (r.principal / r.totalPayment);
            doc.setFillColor(...c.sage);
            doc.roundedRect(24, y + 11, pw2, 4, 2, 2, 'F');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(...c.muted);
            doc.text(`Principal: ${((r.principal / r.totalPayment) * 100).toFixed(1)}%`, 24, y + 7);
            doc.text(`Interest: ${((r.totalInterest / r.totalPayment) * 100).toFixed(1)}%`, 188, y + 7, { align: 'right' });
        } else {
            alert(L('No calculation result available. Please calculate first.', 'कोई गणना परिणाम उपलब्ध नहीं। पहले गणना करें।'));
            return;
        }
        
        drawFooter();
        doc.save(`financial-report-${Date.now()}.pdf`);
    }

    // ============================================================
    // Clear Interest Form
    // ============================================================
    
    elements.clearButton?.addEventListener('click', () => {
        playClickSound();
        elements.interestForm?.reset();
        elements.interestResult.innerHTML = '';
        elements.interestProgress.style.display = 'none';
        elements.resultActions?.classList.add('hidden');
        elements.breakdownContainer?.classList.add('hidden');
        elements.chartContainer?.classList.add('hidden');
        elements.frequencyGroup.style.display = 'none';
        elements.interestTypeInput.value = 'simple';
        elements.sliderTrack?.classList.remove('active-compound');
        
        // Reset date mode
        appState.isDateMode = false;
        elements.togglePill?.classList.remove('on');
        elements.dateModeToggle?.classList.remove('on');
        elements.dateModeToggle?.setAttribute('aria-checked', 'false');
        elements.dtIcon?.classList.remove('on');
        elements.manualTimeGroup?.classList.remove('hidden');
        elements.dateRangeGroup?.classList.remove('visible');
        elements.calculatedPeriod?.classList.add('hidden');
        elements.startDateInput.value = '';
        elements.endDateInput.value = '';
        const sdDisp = document.getElementById('start-date-display');
        if (sdDisp) { sdDisp.textContent = 'Select date'; sdDisp.parentElement.classList.remove('filled'); }
        const edDisp = document.getElementById('end-date-display');
        if (edDisp) { edDisp.textContent = 'Select date'; edDisp.parentElement.classList.remove('filled'); }
        
        // Reset freq chips
        document.querySelectorAll('.freq-chip').forEach(c => c.classList.remove('active'));
        document.querySelector('.freq-chip[data-value="Annually"]')?.classList.add('active');
        const freqInput = document.getElementById('frequency');
        if (freqInput) freqInput.value = 'Annually';
        
        ['principal', 'rate', 'time'].forEach(id => {
            const el = document.getElementById(id);
            el?.closest('.input-wrapper')?.classList.remove('valid', 'invalid');
            const errorEl = document.getElementById(`${id}-error`);
            if (errorEl) errorEl.textContent = '';
        });
        
        if (appState.interestChart) appState.interestChart.destroy();
        appState.interestChart = null;
        appState.interestChartData = null;
        appState.currentResult = null;
        localStorage.removeItem('calcResults');
        saveResultsToStorage();
    });

    // ============================================================
    // Normal Calculator Logic
    // ============================================================
    
    document.querySelectorAll('.calc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            playClickSound();
            handleCalculatorButton(btn.dataset.value);
        });
    });

    function handleCalculatorButton(value) {
        if (value !== '=') savedPillSuppressed = false;   // user changed the calculation again
        const wasFinal = calcState.isResultState;   // pressing = again must not duplicate history
        switch (value) {
            case 'C':
                calcState.expression = '';
                calcState.isResultState = false;
                updateCalculatorDisplay(false);
                break;
                
            case 'backspace':
                if (calcState.isResultState) {
                    calcState.expression = '';
                    calcState.isResultState = false;
                } else {
                    calcState.expression = calcState.expression.slice(0, -1);
                }
                updateCalculatorDisplay(false);
                break;
                
            case '=':
                updateCalculatorDisplay(true);
                calcState.isResultState = true;
                
                // Save to history (once per calculation)
                if (calcState.expression && !wasFinal) {
                    try {
                        const result = evaluateExpression(calcState.expression);
                        saveToHistory('Calculator', {
                            summary: `${formatExpression(calcState.expression)} = ${formatNumber(result)}`,
                            expression: calcState.expression
                        });
                    } catch (err) {
                        // Invalid expression — nothing to add to history.
                    }
                }
                break;
                
            case '%':
                handlePercentage();
                break;
                
            default:
                handleInput(value);
                break;
        }
    }

    function trimNum(v) { return v.toFixed(10).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''); }

    function handlePercentage() {
        // A + B% -> A + (A x B/100) using the value of EVERYTHING left of the operator
        // (old code only used the nearest number: 5 x 3 + 10% gave 5 x 3 + 0.3, now 15 + 1.5)
        const expr = calcState.expression;
        const m = expr.match(/^(.*\S)\s+([+\-×÷])\s+(-?\d*\.?\d+)$/);
        if (m) {
            const left = m[1], op = m[2], pct = parseFloat(m[3]);
            let val;
            if (op === '+' || op === '-') {
                let base;
                try { base = evaluateExpression(left); } catch { base = parseFloat(left); }
                val = base * pct / 100;
            } else {
                val = pct / 100;
            }
            if (Number.isFinite(val)) calcState.expression = `${left} ${op} ${trimNum(val)}`;
        } else {
            const mm = expr.match(/(-?\d*\.?\d+)$/);
            if (mm) calcState.expression = expr.slice(0, -mm[0].length) + trimNum(parseFloat(mm[0]) / 100);
        }
        if (calcState.isResultState) calcState.isResultState = false;
        updateCalculatorDisplay(false);
    }

    function handleInput(value) {
        const isNumber = /[\d.]/.test(value);
        const isOperator = /[+\-×÷]/.test(value);

        if (calcState.isResultState) {
            if (isNumber) {
                calcState.expression = value;
            } else {
                try {
                    const prevResult = evaluateExpression(calcState.expression);
                    calcState.expression = prevResult.toString() + ` ${value} `;
                } catch {
                    calcState.expression = value;
                }
            }
            calcState.isResultState = false;
        } else {
            if (value === '.') {
                const lastToken = calcState.expression.split(/[^0-9.]/).pop();
                if (lastToken.includes('.')) return;
            }

            if (isNumber) {
                calcState.expression += value;
            } else if (isOperator) {
                // Prevent multiple operators in a row (except minus for negative)
                const lastChar = calcState.expression.trim().slice(-1);
                if (/[+\-×÷]/.test(lastChar)) {
                    // If last char is operator, replace it (unless it's a minus after another operator)
                    if (value === '-' && /[×÷]/.test(lastChar)) {
                        // Allow negative number after × or ÷ (e.g., 5 × -3)
                        calcState.expression += ` ${value}`;
                    } else {
                        // Replace the last operator
                        calcState.expression = calcState.expression.trim().slice(0, -1) + ` ${value} `;
                    }
                } else if (calcState.expression.trim() === '' && value !== '-') {
                    // Don't allow operator at start (except minus)
                    return;
                } else {
                    calcState.expression += ` ${value} `;
                }
            } else {
                calcState.expression += value;
            }
        }
        updateCalculatorDisplay(false);
    }

    function updateCalculatorDisplay(isFinal) {
        const exprText = formatExpression(calcState.expression);
        elements.expressionSpan.textContent = exprText;

        // Auto-scroll expression to end
        if (elements.expressionSpan) {
            elements.expressionSpan.scrollLeft = elements.expressionSpan.scrollWidth;
        }

        // Toggle left-fade on expression when overflowed
        const exprWrap = elements.expressionSpan?.closest('.calc-expression-wrap');
        if (exprWrap) {
            const hasOverflow = elements.expressionSpan.scrollWidth > elements.expressionSpan.clientWidth;
            exprWrap.classList.toggle('is-scrolled', hasOverflow);
        }

        let value = '';
        try {
            if (calcState.expression) {
                value = evaluateExpression(calcState.expression);
            }
        } catch {
            value = '';
        }

        if (isFinal) {
            elements.calcDisplay?.classList.remove('typing-mode');
            const displayValue = value === '' ? 'Error' : formatNumber(value);
            elements.resultSpan.textContent = displayValue;
            applyResultFontSize(displayValue);
        } else {
            elements.calcDisplay?.classList.add('typing-mode');
            // Always show interim result unhighlighted below expression.
            // Let the small typing-mode CSS size apply instead of the
            // large final-result fit so both lines always have room.
            const displayValue = value !== '' ? formatNumber(value) : '';
            elements.resultSpan.textContent = displayValue;
            elements.resultSpan.style.fontSize = '';
        }

        // Auto-scroll result to end
        if (elements.resultSpan) {
            elements.resultSpan.scrollLeft = elements.resultSpan.scrollWidth;
        }

        // Show/hide the floating Save pill on the display card
        refreshSavePill(isFinal, value);

    }

    function applyResultFontSize(text) {
        if (!elements.resultSpan) return;
        const el = elements.resultSpan;

        if (!text || text === 'Error') {
            el.style.fontSize = '';
            return;
        }

        // Match the CSS breakpoint size first, then shrink only if this
        // particular number is still wider than the display.
        const base = window.innerWidth <= 350 ? 30
            : window.innerWidth <= 400 ? 34
            : window.innerWidth <= 540 ? 38
            : 48;
        const maxWidth = el.parentElement?.clientWidth || 300;
        const prevTransition = el.style.transition;

        // Measure without the font-size transition fighting the layout.
        el.style.transition = 'none';
        let size = base;
        el.style.fontSize = size + 'px';

        for (let i = 0; i < 3 && el.scrollWidth > maxWidth + 2 && size > 12; i++) {
            size = Math.max(12, Math.floor(size * maxWidth / el.scrollWidth) - 1);
            el.style.fontSize = size + 'px';
        }

        void el.offsetWidth;
        el.style.transition = prevTransition;
    }

    // ============================================================
    // Number Formatting Utilities
    // ============================================================
    
    function formatNumber(num) {
        if (num === 'Error' || (!num && num !== 0)) return num || '';
        const parsed = parseFloat(num);
        if (isNaN(parsed)) return num;
        if (Number.isInteger(parsed)) {
            return parsed.toLocaleString('en-IN');
        }
        return parsed.toLocaleString('en-IN', { maximumFractionDigits: 10 });
    }

    function formatExpression(expr) {
        try {
            return expr.replace(/\d+(\.\d*)?/g, match => {
                if (!match) return match;
                const hasTrailingDot = match.endsWith('.') && match.indexOf('.') === match.length - 1;
                const cleanMatch = hasTrailingDot ? match.slice(0, -1) : match;
                if (!cleanMatch) return match;
                const parsed = parseFloat(cleanMatch);
                if (isNaN(parsed)) return match;
                const formatted = parsed.toLocaleString('en-IN');
                return hasTrailingDot ? formatted + '.' : formatted;
            });
        } catch {
            return expr;
        }
    }

    function evaluateExpression(expr) {
        let cleanExpr = expr.replace(/×/g, '*').replace(/÷/g, '/');
        
        // Validate: only allow numbers, operators, parentheses, dots, spaces
        if (/[^0-9+\-*/().\s]/.test(cleanExpr)) {
            throw new Error('Invalid Input');
        }
        
        // Safe math parser instead of eval/new Function
        return safeMathEval(cleanExpr);
    }
    
    // Safe math expression evaluator without eval()
    function safeMathEval(expression) {
        const tokens = tokenize(expression);
        const postfix = infixToPostfix(tokens);
        return evaluatePostfix(postfix);
    }
    
    function tokenize(expr) {
        const tokens = [];
        let num = '';
        const flush = () => {
            if (num === '') return;
            const v = parseFloat(num);
            if (Number.isNaN(v)) throw new Error('Invalid number');
            tokens.push(v); num = '';
        };
        for (let i = 0; i < expr.length; i++) {
            const ch = expr[i];
            if (ch === ' ') continue;
            if (/[0-9.]/.test(ch)) { num += ch; continue; }
            if (!/[+\-*/()]/.test(ch)) continue;
            flush();
            const last = tokens[tokens.length - 1];
            const unary = (ch === '-' || ch === '+') && (last === undefined || (typeof last === 'string' && last !== ')'));
            if (unary) {
                if (ch === '+') continue;
                let j = i + 1; while (expr[j] === ' ') j++;
                if (expr[j] === '(') { tokens.push(-1, '*'); }   // -(3+2)  ->  -1 * (3+2)
                else num = '-';                                  // 5 x -3  ->  5 x (-3)
            } else {
                tokens.push(ch);
            }
        }
        flush();
        return tokens;
    }
    
    function infixToPostfix(tokens) {
        const output = [];
        const operators = [];
        const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
        
        for (const token of tokens) {
            if (typeof token === 'number') {
                output.push(token);
            } else if (token === '(') {
                operators.push(token);
            } else if (token === ')') {
                let found = false;
                while (operators.length && operators[operators.length - 1] !== '(') {
                    output.push(operators.pop());
                }
                if (operators.length) { operators.pop(); found = true; }
                if (!found) throw new Error('Mismatched parentheses');
            } else if ('+-*/'.includes(token)) {
                while (operators.length && 
                       operators[operators.length - 1] !== '(' &&
                       precedence[operators[operators.length - 1]] >= precedence[token]) {
                    output.push(operators.pop());
                }
                operators.push(token);
            }
        }
        
        if (operators.includes('(')) throw new Error('Mismatched parentheses');
        while (operators.length) output.push(operators.pop());
        return output;
    }
    
    function evaluatePostfix(postfix) {
        const stack = [];
        
        for (const token of postfix) {
            if (typeof token === 'number') {
                stack.push(token);
            } else {
                if (stack.length < 2) throw new Error('Invalid expression');
                const b = stack.pop();
                const a = stack.pop();
                switch (token) {
                    case '+': stack.push(a + b); break;
                    case '-': stack.push(a - b); break;
                    case '*': stack.push(a * b); break;
                    case '/': 
                        if (b === 0) {
                            throw new Error('Cannot divide by zero');
                        }
                        stack.push(a / b); 
                        break;
                }
            }
        }
        
        // 5(3+2) tokenizes to two adjacent numbers: reject instead of
        // silently returning the first operand.
        if (stack.length !== 1) throw new Error('Invalid expression');

        // Check for Infinity or NaN
        const result = stack[0];
        if (!isFinite(result)) {
            throw new Error('Result is too large or invalid');
        }
        
        return result;
    }

    // ============================================================
    // Keyboard Support for Normal Calculator
    // ============================================================
    
    document.addEventListener('keydown', (e) => {
        const activeTab = document.querySelector('.tab-content.active');
        if (activeTab?.id !== 'normal') return;
        // Never let calculator hotkeys fire while the Save sheet, a saved
        // page, the settings popover or a confirm dialog is open.
        if (isSavedUiBlocking()) return;
        
        const keyMap = {
            '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
            '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
            '.': '.', '+': '+', '-': '-', '*': '×', '/': '÷',
            'Enter': '=', '=': '=', 'Backspace': 'backspace',
            'Escape': 'C', 'Delete': 'C', '%': '%'
        };
        
        if (keyMap[e.key]) {
            e.preventDefault();
            playClickSound();
            handleCalculatorButton(keyMap[e.key]);
        }
    });

    // ============================================================
    // Save / Saved Calculations / Bill Clear
    // One list, two views. Items live in the encrypted vault above.
    // ============================================================

    const SAVED_TAGS = [
        ['Shopping', 'bi-cart3'],
        ['Bills', 'bi-credit-card-2-front'],
        ['Travel', 'bi-airplane'],
        ['Food', 'bi-egg-fried'],
        ['Work', 'bi-briefcase'],
        ['Home', 'bi-house-door'],
        ['Education', 'bi-mortarboard'],
        ['Entertainment', 'bi-tv']
    ];

    let savedItems = [];
    let savedLoaded = false;
    let savedForm = null;
    let savedSelectedTags = new Set();
    let savedFilterTags = new Set();
    let savedFilterFolders = new Set();
    let savedFilterQuery = '';
    let savedSortMode = localStorage.getItem('ic_saved_sort') || 'newest';
    let savedSearchTimer = null;
    let savedToastTimer = null;
    let savedPillSuppressed = false;
    let savedNotifWarned = false;
    let savedPageStack = [];
    let savedSelectMode = false;
    let savedSelection = new Set();
    let savedLastFiltered = { saved: [], bill: [] };

    // Khata / ledger state (separate encrypted vault key)
    let ledgerBills = [];
    let ledgerLoaded = false;
    let ledgerFilter = 'all';
    let ledgerQuery = '';
    let ledgerSearchTimer = null;
    let ledgerDraft = null;
    let ledgerSaving = false;

    const SAVED_SORT_OPTIONS = ['newest', 'oldest', 'title', 'amount'];
    if (SAVED_SORT_OPTIONS.indexOf(savedSortMode) === -1) savedSortMode = 'newest';

    function savedEl(id) {
        return document.getElementById(id);
    }

    // ---------- crypto helpers ----------

    function bufToB64(buf) {
        const bytes = new Uint8Array(buf);
        let binary = '';
        // Chunked so a large saved list can never blow the call stack
        for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(binary);
    }

    function b64ToBytes(str) {
        return Uint8Array.from(atob(str), c => c.charCodeAt(0));
    }

    // ---------- encrypted persistence (debounced + serialized) ----------

    function scheduleSavedPersist() {
        vaultSet('saved', savedItems);
    }

    function persistSavedNow() {
        return vaultSetNow('saved', savedItems);
    }

    function flushSavedPersist() {
        flushVault('saved');
    }

    function invoiceCore() {
        return window.ICInvoiceCore || null;
    }

    function normalizeSavedItem(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const id = Math.floor(Number(raw.id));
        if (!Number.isFinite(id)) return null;
        const result = Number(raw.result);
        const savedAt = Number(raw.savedAt) || Date.now();
        // Invoices reuse the saved-item schema: `kind: 'invoice'` carries the
        // GST payload so Saved/Bill Clear, backup, merge and undo keep working
        // exactly as they do for ordinary calculations.
        const core = invoiceCore();
        const invoice = raw.kind === 'invoice' && core ? core.normalizeInvoice(raw.invoice) : null;
        return {
            id,
            kind: invoice ? 'invoice' : '',
            invoice: invoice,
            title: String(raw.title || '').slice(0, 80),
            expr: String(raw.expr || '').slice(0, 500),
            result: Number.isFinite(result) ? result : 0,
            desc: String(raw.desc || '').slice(0, 300),
            reminder: String(raw.reminder || '').slice(0, 40),
            tags: Array.isArray(raw.tags)
                ? raw.tags.filter(t => typeof t === 'string').slice(0, 20).map(t => t.slice(0, 24))
                : [],
            folder: String(raw.folder || '').trim().slice(0, 40),
            party: String(raw.party || '').trim().slice(0, 80),
            pinned: raw.pinned === true,
            savedAt,
            updatedAt: Number(raw.updatedAt) || savedAt,
            clearedAt: raw.clearedAt == null ? null : (Number(raw.clearedAt) || Date.now())
        };
    }

    async function loadSavedItems() {
        await vaultLoad();
        // Existing reminders can be lost after an update, reboot or a change
        // to Android's exact-alarm setting; re-arm them silently on startup.
        resyncSavedNotifications();
    }

    // ---------- khata / ledger persistence ----------

    function ledgerCore() {
        return window.ICLedgerCore || null;
    }

    function normalizeLedgerBill(raw) {
        const core = ledgerCore();
        return core ? core.normalizeBill(raw) : null;
    }

    function scheduleLedgerPersist() {
        vaultSet('ledger', ledgerBills);
    }

    function persistLedgerNow() {
        return vaultSetNow('ledger', ledgerBills);
    }

    function flushLedgerPersist() {
        flushVault('ledger');
    }

    async function loadLedger() {
        await vaultLoad();
    }

    // ---------- toast ----------

    function toastICon(message) {
        return /could not|error|not available|wrong|locked|off\b|fail|too large|no |nothing/i.test(String(message || ''))
            ? 'bi-exclamation-triangle-fill'
            : 'bi-check2-circle';
    }

    function hideAppToast() {
        const toast = savedEl('app-toast');
        if (!toast) return;
        toast.classList.remove('on');
    }

    function showAppToast(message, actionLabel, action) {
        const toast = savedEl('app-toast');
        if (!toast) return;
        const duration = actionLabel ? 5200 : 3000;
        clearTimeout(savedToastTimer);
        toast.classList.remove('on');
        toast.innerHTML =
            `<span class="toast-ico" aria-hidden="true"><i class="bi ${toastICon(message)}"></i></span>` +
            `<span class="toast-msg">${escapeHtml(message)}</span>` +
            (actionLabel ? `<button type="button" class="toast-act">${escapeHtml(actionLabel)}</button>` : '') +
            `<button type="button" class="toast-x" aria-label="Dismiss"><i class="bi bi-x-lg"></i></button>` +
            `<span class="toast-bar" aria-hidden="true" style="animation-duration:${duration}ms"></span>`;
        // Restart the entrance animation even when a toast is already visible.
        void toast.offsetWidth;
        toast.classList.add('on');

        if (actionLabel && action) {
            const btn = toast.querySelector('.toast-act');
            if (btn) {
                btn.onclick = () => {
                    hideAppToast();
                    action();
                };
            }
        }
        const close = toast.querySelector('.toast-x');
        if (close) close.onclick = hideAppToast;
        savedToastTimer = setTimeout(hideAppToast, duration);
    }

    // ---------- reminders (native local notifications) ----------

    const SAVED_NOTIF_CHANNEL = 'saved_reminders';
    const SAVED_NOTIF_ICON = 'ic_stat_reminder';
    const SAVED_EXACT_ASKED_KEY = 'ic_notif_exact_asked_v1';
    let savedNotifChannelPromise = null;
    let savedNotifResyncAt = 0;
    let savedNotifResyncing = false;

    function savedNotifPlugin() {
        return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) || null;
    }

    function savedNotificationId(itemId) {
        return (Math.abs(Math.floor(Number(itemId))) % 2147483646) + 1;
    }

    function savedReminderTime(item) {
        if (!item || item.clearedAt != null || !item.reminder) return null;
        const when = new Date(item.reminder);
        if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return null;
        return when;
    }

    async function ensureSavedNotifChannel(ln) {
        if (!savedNotifChannelPromise) {
            savedNotifChannelPromise = (async () => {
                try {
                    await ln.createChannel({
                        id: SAVED_NOTIF_CHANNEL,
                        name: L('Saved reminders', 'सेव रिमाइंडर'),
                        description: L('Alerts for saved calculations and bills',
                            'सेव कैलकुलेशन और बिल के अलर्ट'),
                        importance: 4,
                        visibility: 1,
                        lights: true,
                        lightColor: '#A9703F',
                        vibration: true
                    });
                } catch (e) {
                    // Channels are Android 8+; other platforms can ignore this.
                }
            })();
        }
        return savedNotifChannelPromise;
    }

    async function savedNotifPermission() {
        const ln = savedNotifPlugin();
        if (!ln) return 'unavailable';
        try {
            const check = await ln.checkPermissions();
            return (check && check.display) || 'denied';
        } catch (e) {
            return 'denied';
        }
    }

    async function ensureSavedNotifPermission() {
        const ln = savedNotifPlugin();
        if (!ln) return false;
        try {
            const check = await ln.checkPermissions();
            if (check && check.display === 'granted') return true;
            if (check && check.display === 'denied') return false;
            const req = await ln.requestPermissions();
            return !!(req && req.display === 'granted');
        } catch (e) {
            return false;
        }
    }

    async function cancelSavedNotification(item) {
        const ln = savedNotifPlugin();
        if (!ln || !item) return;
        try {
            await ln.cancel({ notifications: [{ id: savedNotificationId(item.id) }] });
        } catch (e) { /* nothing scheduled */ }
    }

    async function scheduleSavedNotification(ln, item, when) {
        await ensureSavedNotifChannel(ln);
        await ln.schedule({
            notifications: [{
                id: savedNotificationId(item.id),
                title: item.title || L('Saved calculation', 'सेव कैलकुलेशन'),
                body: `${formatExpression(item.expr)} = ${formatNumber(item.result)}`,
                channelId: SAVED_NOTIF_CHANNEL,
                smallIcon: SAVED_NOTIF_ICON,
                iconColor: '#A9703F',
                schedule: { at: when, allowWhileIdle: true }
            }]
        });
    }

    function savedExactAlarmAsked() {
        try {
            return localStorage.getItem(SAVED_EXACT_ASKED_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    async function offerSavedExactAlarms(ln) {
        if (!ln.checkExactNotificationSetting || !ln.changeExactNotificationSetting) return;
        if (savedExactAlarmAsked()) return;
        let state = null;
        try { state = await ln.checkExactNotificationSetting(); } catch (e) { return; }
        if (!state || state.exact_alarm === 'granted') return;
        try { localStorage.setItem(SAVED_EXACT_ASKED_KEY, '1'); } catch (e) { return; }
        showAppToast(
            L('For on-time reminders, allow Alarms & reminders for this app',
                'समय पर रिमाइंडर के लिए इस ऐप को अलार्म और रिमाइंडर की अनुमति दें'),
            L('Open settings', 'सेटिंग खोलें'),
            async () => {
                try { await ln.changeExactNotificationSetting(); } catch (e) {}
                // The activity callback fires when the user returns, so re-arm
                // the existing reminders immediately if they allowed it.
                savedNotifResyncAt = 0;
                resyncSavedNotifications();
            }
        );
    }

    async function syncSavedNotification(item) {
        const ln = savedNotifPlugin();
        if (!ln || !item) return;
        await cancelSavedNotification(item);

        // Cleared bills, past reminders and empty reminders must never notify
        const when = savedReminderTime(item);
        if (!when) return;

        const granted = await ensureSavedNotifPermission();
        if (!granted) {
            if (!savedNotifWarned) {
                savedNotifWarned = true;
                showAppToast(L('Notifications are off - enable them in Android Settings > Apps > Interest Calculator',
                    'नोटिफिकेशन बंद हैं — Android सेटिंग > ऐप > Interest Calculator में चालू करें'));
            }
            return;
        }
        try {
            await scheduleSavedNotification(ln, item, when);
            offerSavedExactAlarms(ln);
        } catch (e) {
            showAppToast(L('Could not schedule reminder', 'रिमाइंडर शेड्यूल नहीं हो सका'));
        }
    }

    // Re-arm reminders after an app update, restore, reboot or an exact-alarm
    // permission change. Startup/resume resync never asks for permission.
    async function resyncSavedNotifications() {
        const ln = savedNotifPlugin();
        if (!ln || !savedLoaded || savedNotifResyncing) return;
        if (Date.now() - savedNotifResyncAt < 60 * 1000) return;
        savedNotifResyncing = true;
        try {
            const display = await savedNotifPermission();
            savedNotifResyncAt = Date.now();
            if (display !== 'granted') return;
            await ensureSavedNotifChannel(ln);
            for (let i = 0; i < savedItems.length; i++) {
                const item = savedItems[i];
                const when = savedReminderTime(item);
                if (!when) continue;
                try {
                    await cancelSavedNotification(item);
                    await scheduleSavedNotification(ln, item, when);
                } catch (e) { /* keep re-arming the rest */ }
            }
        } finally {
            savedNotifResyncing = false;
        }
    }

    // ---------- share ----------

    async function shareSavedItem(item) {
        const text = `${item.title}\n${formatExpression(item.expr)} = ${formatNumber(item.result)}` +
            (item.desc ? `\n${item.desc}` : '');
        const capShare = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share;
        try {
            if (capShare && capShare.share) {
                await capShare.share({ title: item.title, text });
                return;
            }
            if (navigator.share) {
                await navigator.share({ title: item.title, text });
                return;
            }
            if (await copyTextSecurely(text, L('Copied to clipboard', 'क्लिपबोर्ड पर कॉपी हो गया'))) return;
            throw new Error('share unavailable');
        } catch (e) {
            const msg = String((e && e.message) || '');
            if (/abort|cancel/i.test(msg)) return;   // user closed the share sheet
            showAppToast(L('Sharing not available', 'शेयर उपलब्ध नहीं है'));
        }
    }

    // ---------- formatting helpers ----------

    function savedFormatDateTime(value) {
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return String(value || '');
        return d.toLocaleString(uiLang === 'hi' ? 'hi-IN' : 'en-IN', {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: 'numeric', minute: '2-digit'
        });
    }

    function savedFormatDate(value) {
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return String(value || '');
        return d.toLocaleDateString(uiLang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function savedTagIcon(name) {
        const found = SAVED_TAGS.find(t => t[0] === name);
        return found ? found[1] : 'bi-tag-fill';
    }

    // ---------- list rendering ----------

    function savedSavedItems() {
        return savedItems.filter(i => i.clearedAt == null);
    }

    function savedBillItems() {
        return savedItems.filter(i => i.clearedAt != null);
    }

    function updateSavedCounts() {
        const savedCount = savedEl('saved-count-badge');
        const billCount = savedEl('bill-count-badge');
        if (savedCount) savedCount.textContent = String(savedSavedItems().length);
        if (billCount) billCount.textContent = String(savedBillItems().length);
        const exportBadge = savedEl('export-count-badge');
        if (exportBadge) exportBadge.textContent = String(savedItems.length);
        updateExportPage();
    }

    function savedRecoveryHtml() {
        if (!vaultReadOnly) return '';
        return `<div class="vault-recovery" role="alert">
            <i class="bi bi-shield-exclamation"></i>
            <div><b>${L('Saved data is locked', 'सेव डेटा लॉक है')}</b><small>${L('We could not decrypt it. A backup copy is kept.', 'हम इसे डिक्रिप्ट नहीं कर सके। बैकअप कॉपी रखी गई है।')}</small></div>
            <button type="button" data-vault-reset>${L('Start fresh', 'नई शुरुआत')}</button>
        </div>`;
    }

    function savedActionButton(act, label, icon) {
        return `<button type="button" data-sact="${act}" aria-label="${label}" title="${label}"><i class="bi ${icon}"></i></button>`;
    }

    function savedCardHtml(item, isBill) {
        if (item.kind === 'invoice' && item.invoice) {
            return savedInvoiceCardHtml(item, isBill);
        }
        const tokens = savedQueryTokens();
        const reminderTime = item.reminder ? new Date(item.reminder).getTime() : NaN;
        const hasReminder = Number.isFinite(reminderTime);
        const late = hasReminder && !isBill && reminderTime < Date.now();
        const pinned = !isBill && item.pinned === true;
        const selected = savedSelectMode && savedSelection.has(Number(item.id));
        const reminderChip = hasReminder
            ? `<span class="saved-chip${late ? ' late' : ''}"><i class="bi bi-bell-fill"></i>${escapeHtml(savedFormatDateTime(item.reminder))}</span>`
            : '';
        const folderChip = item.folder
            ? `<span class="saved-chip folder"><i class="bi bi-folder-fill"></i>${savedHighlight(item.folder, tokens)}</span>`
            : '';
        const partyChip = item.party
            ? `<span class="saved-chip party"><i class="bi bi-person-fill"></i>${savedHighlight(item.party, tokens)}</span>`
            : '';
        const pinChip = pinned
            ? `<span class="saved-chip pin"><i class="bi bi-pin-angle-fill"></i>${L('Pinned', 'पिन किया')}</span>`
            : '';
        const tagChips = (item.tags || []).map(t =>
            `<span class="saved-chip"><i class="bi ${savedTagIcon(t)}"></i>${savedHighlight(t, tokens)}</span>`
        ).join('');
        const actions = isBill
            ? savedActionButton('edit', L('Edit', 'बदलें'), 'bi-pencil-fill') +
              savedActionButton('back', L('Move back to Saved', 'सेव में वापस'), 'bi-arrow-counterclockwise') +
              savedActionButton('del', L('Delete', 'हटाएं'), 'bi-trash3-fill')
            : savedActionButton('pin', pinned ? L('Unpin', 'अनपिन') : L('Pin', 'पिन'), pinned ? 'bi-pin-angle-fill' : 'bi-pin-angle') +
              savedActionButton('share', L('Share', 'शेयर'), 'bi-share-fill') +
              savedActionButton('edit', L('Edit', 'बदलें'), 'bi-pencil-fill') +
              savedActionButton('del', L('Delete', 'हटाएं'), 'bi-trash3-fill');
        const check = savedSelectMode
            ? `<span class="saved-check${selected ? ' on' : ''}" aria-hidden="true"><i class="bi bi-check-lg"></i></span>`
            : '';

        return `<article class="saved-item${isBill ? ' bill' : ''}${pinned ? ' pinned' : ''}${selected ? ' selected' : ''}${savedSelectMode ? ' selectable' : ''}" data-id="${Number(item.id)}">
            ${isBill ? `<span class="saved-chip ok"><i class="bi bi-check2-circle"></i>${L('Cleared', 'क्लियर')} · ${escapeHtml(savedFormatDate(item.clearedAt))}</span>` : ''}
            <div class="saved-acts">${actions}</div>
            ${check}
            <h3>${savedHighlight(item.title, tokens)}</h3>
            <p class="saved-expr">${savedHighlight(formatExpression(item.expr), tokens)}</p>
            <div class="saved-result">= ${savedHighlight(formatNumber(item.result), tokens)}</div>
            ${item.desc ? `<p class="saved-desc">${savedHighlight(item.desc, tokens)}</p>` : ''}
            <div>${pinChip}${folderChip}${partyChip}${tagChips}${reminderChip}</div>
            <small>${L('Saved:', 'सेव:')} ${escapeHtml(savedFormatDateTime(item.savedAt))}</small>
        </article>`;
    }

    function savedInvoiceCardHtml(item, isBill) {
        const core = invoiceCore();
        const inv = core ? core.normalizeInvoice(item.invoice) : null;
        const totals = inv ? core.calculateInvoice(inv) : null;
        if (!inv || !totals || totals.error) return '';
        const tokens = savedQueryTokens();
        const selected = savedSelectMode && savedSelection.has(Number(item.id));
        const business = inv.business.name || L('GST Invoice', 'जीएसटी बिल');
        const customer = inv.customer.name;
        const dateLabel = invoiceDateDisplay(inv.date || item.savedAt);
        const actions = isBill
            ? savedActionButton('edit', L('Open', 'खोलें'), 'bi-pencil-fill') +
              savedActionButton('share', L('Share', 'शेयर'), 'bi-share-fill') +
              savedActionButton('back', L('Move back to Saved', 'सेव में वापस'), 'bi-arrow-counterclockwise') +
              savedActionButton('del', L('Delete', 'हटाएं'), 'bi-trash3-fill')
            : savedActionButton('edit', L('Open', 'खोलें'), 'bi-pencil-fill') +
              savedActionButton('share', L('Share', 'शेयर'), 'bi-share-fill') +
              savedActionButton('paid', L('Mark as Paid', 'भुगतान हुआ'), 'bi-check2-circle') +
              savedActionButton('del', L('Delete', 'हटाएं'), 'bi-trash3-fill');
        const check = savedSelectMode
            ? `<span class="saved-check${selected ? ' on' : ''}" aria-hidden="true"><i class="bi bi-check-lg"></i></span>`
            : '';
        const itemCount = (inv.items || []).length;
        const gstChip = totals.tax > 0
            ? `<span class="saved-chip inv"><i class="bi bi-percent"></i>GST ${escapeHtml(invoiceRateLabel(totals))}%</span>`
            : '';
        const upiChip = inv.business.upi
            ? `<span class="saved-chip inv"><i class="bi bi-qr-code"></i>UPI</span>`
            : '';

        return `<article class="saved-item invoice${isBill ? ' bill' : ''}${selected ? ' selected' : ''}${savedSelectMode ? ' selectable' : ''}" data-id="${Number(item.id)}">
            ${isBill ? `<span class="saved-chip ok"><i class="bi bi-check2-circle"></i>${L('Paid', 'भुगतान')} · ${escapeHtml(savedFormatDate(item.clearedAt))}</span>` : ''}
            <div class="saved-acts">${actions}</div>
            ${check}
            <h3>${savedHighlight(business, tokens)}</h3>
            <p class="saved-expr">${savedHighlight(inv.number || L('No bill number', 'बिल नंबर नहीं'), tokens)} · ${escapeHtml(dateLabel)}</p>
            <div class="saved-result">= ${escapeHtml(core.money(totals.total))}</div>
            ${customer ? `<p class="saved-desc">${L('Bill to', 'ग्राहक')}: ${savedHighlight(customer, tokens)}</p>` : ''}
            <div>
                <span class="saved-chip inv"><i class="bi bi-receipt-cutoff"></i>${escapeHtml(String(itemCount))} ${L(itemCount === 1 ? 'item' : 'items', 'आइटम')}</span>
                ${gstChip}${upiChip}
            </div>
            <small>${L('Saved:', 'सेव:')} ${escapeHtml(savedFormatDateTime(item.savedAt))}</small>
        </article>`;
    }

    // ---------- search / filter ----------

    function savedSearchInputs() {
        return ['saved-search-input', 'bill-search-input']
            .map(id => savedEl(id))
            .filter(Boolean);
    }

    function syncSavedSearchInputs(except) {
        savedSearchInputs().forEach(input => {
            if (input !== except && input.value !== savedFilterQuery) {
                input.value = savedFilterQuery;
            }
        });
    }

    function savedQueryTokens() {
        return savedFilterQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    }

    // Highlight every search token inside already-escaped-safe segments.
    // Works on raw text, escapes each slice, so user input can never inject HTML.
    function savedHighlight(value, tokens) {
        const raw = String(value == null ? '' : value);
        if (!tokens || !tokens.length) return escapeHtml(raw);
        const lower = raw.toLowerCase();
        const ranges = [];
        tokens.forEach((token) => {
            if (!token) return;
            let from = 0;
            while (from <= lower.length) {
                const at = lower.indexOf(token, from);
                if (at === -1) break;
                ranges.push([at, Math.min(lower.length, at + token.length)]);
                from = at + Math.max(1, token.length);
            }
        });
        if (!ranges.length) return escapeHtml(raw);
        ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const merged = [];
        ranges.forEach((range) => {
            const last = merged[merged.length - 1];
            if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
            else merged.push(range.slice());
        });
        let out = '';
        let cursor = 0;
        merged.forEach(([start, end]) => {
            out += escapeHtml(raw.slice(cursor, start));
            out += `<mark class="saved-hit">${escapeHtml(raw.slice(start, end))}</mark>`;
            cursor = end;
        });
        out += escapeHtml(raw.slice(cursor));
        return out;
    }

    function savedFiltersActive() {
        return savedFilterTags.size > 0 || savedFilterFolders.size > 0 ||
            savedFilterQuery.trim() !== '';
    }

    function savedItemHaystack(item) {
        const parts = [
            item.title,
            item.expr,
            formatExpression(item.expr),
            item.desc,
            item.folder,
            item.party,
            (item.tags || []).join(' '),
            String(item.result),
            formatNumber(item.result)
        ];
        if (item.pinned) parts.push('pinned');
        if (item.reminder) parts.push(savedFormatDateTime(item.reminder));
        if (item.clearedAt != null) parts.push(savedFormatDate(item.clearedAt));
        if (item.kind === 'invoice' && item.invoice) {
            const inv = item.invoice;
            parts.push('invoice', 'gst', 'bill');
            if (inv.number) parts.push(inv.number);
            if (inv.date) parts.push(inv.date, invoiceDateDisplay(inv.date));
            if (inv.business && inv.business.name) parts.push(inv.business.name);
            if (inv.business && inv.business.upi) parts.push(inv.business.upi);
            if (inv.customer) {
                parts.push(inv.customer.name, inv.customer.phone, inv.customer.gstin);
            }
            (inv.items || []).forEach((line) => { if (line.desc) parts.push(line.desc); });
        }
        return parts.join(' ').toLowerCase();
    }

    function savedMatchesFilters(item, tokens) {
        if (tokens.length) {
            const haystack = savedItemHaystack(item);
            // Every word must match somewhere, so "shop bill" also finds
            // an item whose title and description use the words separately.
            if (!tokens.every(token => haystack.indexOf(token) !== -1)) return false;
        }
        if (savedFilterTags.size && !(item.tags || []).some(tag => savedFilterTags.has(tag))) {
            return false;
        }
        if (savedFilterFolders.size && !savedFilterFolders.has(item.folder || '')) {
            return false;
        }
        return true;
    }

    function savedKnownFolders() {
        const seen = new Set();
        savedItems.forEach((item) => {
            const folder = String(item.folder || '').trim();
            if (folder) seen.add(folder);
        });
        return [...seen].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    }

    function savedSortSelects() {
        return ['saved-sort', 'bill-sort'].map(savedEl).filter(Boolean);
    }

    function syncSavedSortSelects() {
        savedSortSelects().forEach((select) => {
            if (select.value !== savedSortMode) select.value = savedSortMode;
        });
    }

    function savedSortTime(item, isBill) {
        return isBill ? (item.clearedAt || 0) : (item.savedAt || 0);
    }

    function sortSavedList(list, isBill) {
        return list.slice().sort((a, b) => {
            if (!isBill && (a.pinned === true) !== (b.pinned === true)) {
                return a.pinned === true ? -1 : 1;
            }
            if (savedSortMode === 'oldest') {
                return savedSortTime(a, isBill) - savedSortTime(b, isBill);
            }
            if (savedSortMode === 'title') {
                const byTitle = String(a.title || '').localeCompare(
                    String(b.title || ''), 'en', { sensitivity: 'base' }
                );
                if (byTitle !== 0) return byTitle;
                return savedSortTime(b, isBill) - savedSortTime(a, isBill);
            }
            if (savedSortMode === 'amount') {
                const byAmount = (Number(b.result) || 0) - (Number(a.result) || 0);
                if (byAmount !== 0) return byAmount;
                return savedSortTime(b, isBill) - savedSortTime(a, isBill);
            }
            return savedSortTime(b, isBill) - savedSortTime(a, isBill);
        });
    }

    function savedFilteredItems(isBill) {
        const tokens = savedQueryTokens();
        return (isBill ? savedBillItems() : savedSavedItems())
            .filter(item => savedMatchesFilters(item, tokens));
    }

    function activeSavedPageId() {
        const ids = ['saved-page', 'bill-page'];
        for (const id of ids) {
            const page = savedEl(id);
            if (page && !page.classList.contains('hidden')) return id;
        }
        return null;
    }

    function savedEmptyHtml(isBill, total) {
        if (!total) {
            return `<div class="saved-empty">${isBill
                ? L('No cleared bills', 'कोई क्लियर बिल नहीं')
                : L('Nothing saved yet', 'अभी कुछ सेव नहीं')}</div>`;
        }
        if (savedFiltersActive()) {
            return `<div class="saved-empty">${L('No matches', 'कोई मैच नहीं')}<button type="button" class="saved-clear-filters" data-saved-filter-clear>${L('Clear filters', 'फ़िल्टर हटाएं')}</button></div>`;
        }
        return `<div class="saved-empty">${L('No matches', 'कोई मैच नहीं')}</div>`;
    }

    function clearSavedFilters() {
        clearTimeout(savedSearchTimer);
        savedFilterQuery = '';
        savedFilterTags.clear();
        savedFilterFolders.clear();
        savedSelection.clear();
        savedSearchInputs().forEach(input => { input.value = ''; });
        renderSavedFilterPanels();
        renderSavedLists();
    }

    function renderSavedLists() {
        if (appLocked) return;
        updateSavedCounts();
        if (!savedLoaded) return;

        syncSavedSearchInputs(null);
        syncSavedSortSelects();
        renderSavedFilterPanels();
        renderSavedFolderOptions();
        updateBackupReminder();

        const active = savedFiltersActive();
        const saved = savedSavedItems();
        const bill = savedBillItems();
        const filteredSaved = sortSavedList(savedFilteredItems(false), false);
        const filteredBill = sortSavedList(savedFilteredItems(true), true);
        savedLastFiltered = { saved: filteredSaved, bill: filteredBill };

        // Drop selections for items that no longer exist.
        const existingIds = new Set(savedItems.map(item => Number(item.id)));
        savedSelection.forEach((id) => {
            if (!existingIds.has(Number(id))) savedSelection.delete(id);
        });

        const recovery = savedRecoveryHtml();
        const savedList = savedEl('saved-list');
        if (savedList) {
            savedList.innerHTML = recovery + (filteredSaved.length
                ? filteredSaved.map(item => savedCardHtml(item, false)).join('')
                : savedEmptyHtml(false, saved.length));
        }

        const billList = savedEl('bill-list');
        if (billList) {
            billList.innerHTML = recovery + (filteredBill.length
                ? filteredBill.map(item => savedCardHtml(item, true)).join('')
                : savedEmptyHtml(true, bill.length));
        }

        const savedStatus = savedEl('saved-filter-status');
        if (savedStatus) {
            savedStatus.hidden = !active || saved.length === 0;
            savedStatus.textContent = active
                ? L(`${filteredSaved.length} of ${saved.length} saved calculation${saved.length === 1 ? '' : 's'}`,
                    `${saved.length} में से ${filteredSaved.length} सेव कैलकुलेशन`)
                : '';
        }

        const billStatus = savedEl('bill-filter-status');
        if (billStatus) {
            billStatus.hidden = !active || bill.length === 0;
            billStatus.textContent = active
                ? L(`${filteredBill.length} of ${bill.length} paid bill${bill.length === 1 ? '' : 's'}`,
                    `${bill.length} में से ${filteredBill.length} चुकता बिल`)
                : '';
        }

        renderSavedBulkBar();
    }

    // ---------- bulk selection ----------

    function savedSelectedItems() {
        return savedItems.filter(item => savedSelection.has(Number(item.id)));
    }

    function renderSavedBulkBar() {
        const bar = savedEl('saved-bulkbar');
        const page = activeSavedPageId();
        const active = savedSelectMode && (page === 'saved-page' || page === 'bill-page');
        document.body.classList.toggle('saved-selecting', active);
        ['saved-select-toggle', 'bill-select-toggle'].forEach((id) => {
            const btn = savedEl(id);
            if (!btn) return;
            btn.textContent = savedSelectMode ? L('Done', 'हो गया') : L('Select', 'चुनें');
            btn.setAttribute('aria-pressed', savedSelectMode ? 'true' : 'false');
        });
        if (!bar) return;
        bar.classList.toggle('hidden', !active);
        if (!active) return;

        const isBill = page === 'bill-page';
        const count = savedSelection.size;
        const countEl = savedEl('saved-bulk-count');
        if (countEl) countEl.textContent = L(`${count} selected`, `${count} ${count === 1 ? 'चुना गया' : 'चुने गए'}`);

        const allPinned = count > 0 &&
            savedSelectedItems().every(item => item.pinned === true);
        const actions = isBill
            ? [
                ['restore', L('Move to Saved', 'सेव में भेजें'), 'bi-arrow-counterclockwise'],
                ['export', L('Export CSV', 'CSV एक्सपोर्ट'), 'bi-download'],
                ['delete', L('Delete', 'हटाएं'), 'bi-trash3-fill']
            ]
            : [
                ['clear', L('Bill Clear', 'बिल क्लियर'), 'bi-check2-circle'],
                ['pin', allPinned ? L('Unpin', 'अनपिन') : L('Pin', 'पिन'), allPinned ? 'bi-pin-angle' : 'bi-pin-angle-fill'],
                ['export', L('Export CSV', 'CSV एक्सपोर्ट'), 'bi-download'],
                ['delete', L('Delete', 'हटाएं'), 'bi-trash3-fill']
            ];
        const actionsEl = savedEl('saved-bulk-actions');
        if (actionsEl) {
            actionsEl.innerHTML = actions.map(([act, label, icon]) =>
                `<button type="button" data-bulk="${act}"${count ? '' : ' disabled'}><i class="bi ${icon}"></i>${label}</button>`
            ).join('');
        }

        const allBtn = savedEl('saved-bulk-all');
        const visible = isBill ? savedLastFiltered.bill : savedLastFiltered.saved;
        const allSelected = visible.length > 0 && visible.every(item => savedSelection.has(Number(item.id)));
        if (allBtn) {
            allBtn.textContent = allSelected ? L('Clear all', 'सब हटाएं') : L('Select all', 'सब चुनें');
            allBtn.disabled = visible.length === 0;
        }
    }

    function toggleSavedSelectMode(force) {
        savedSelectMode = typeof force === 'boolean' ? force : !savedSelectMode;
        if (!savedSelectMode) savedSelection.clear();
        renderSavedLists();
    }

    function toggleSavedSelection(id) {
        id = Number(id);
        if (!Number.isFinite(id)) return;
        if (savedSelection.has(id)) savedSelection.delete(id);
        else savedSelection.add(id);
        renderSavedLists();
    }

    function selectAllVisibleSaved() {
        const page = activeSavedPageId();
        if (!page) return;
        const visible = page === 'bill-page' ? savedLastFiltered.bill : savedLastFiltered.saved;
        if (!visible.length) return;
        const allSelected = visible.every(item => savedSelection.has(Number(item.id)));
        visible.forEach((item) => {
            if (allSelected) savedSelection.delete(Number(item.id));
            else savedSelection.add(Number(item.id));
        });
        renderSavedLists();
    }

    async function runSavedBulkAction(action) {
        const selected = savedSelectedItems();
        if (!selected.length) return;

        if (action === 'export') {
            const isBill = activeSavedPageId() === 'bill-page';
            const exported = await exportSavedCsv(isBill ? 'bill' : 'saved', selected, true);
            if (exported) {
                savedSelection.clear();
                savedSelectMode = false;
                renderSavedLists();
            }
            return;
        }

        if (action === 'delete') {
            const ok = await showConfirmModal(
                L(`Delete ${selected.length} selected calculation${selected.length === 1 ? '' : 's'}? You can undo right after deleting.`,
                    `${selected.length} ${selected.length === 1 ? 'चुना कैलकुलेशन' : 'चुने कैलकुलेशन'} हटाएं? हटाने के तुरंत बाद अनडू कर सकते हैं।`),
                L('Delete', 'हटाएं')
            );
            if (!ok) return;
            const before = savedItems.slice();
            const removed = new Set(selected.map(item => item));
            savedItems = savedItems.filter(item => !removed.has(item));
            if (savedForm && removed.has(savedForm.item)) closeSavedSheet();
            selected.forEach(cancelSavedNotification);
            const saved = await persistSavedNow();
            if (!saved) {
                savedItems = before;
                showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
                return;
            }
            savedSelection.clear();
            savedSelectMode = false;
            renderSavedLists();
            showAppToast(L(`Deleted ${selected.length}`, `${selected.length} हटाए गए`), L('Undo', 'अनडू'), async () => {
                savedItems = before;
                await persistSavedNow();
                renderSavedLists();
                showAppToast(L('Restored', 'वापस आ गया'));
            });
            return;
        }

        const snapshot = selected.map(item => ({
            item,
            clearedAt: item.clearedAt,
            pinned: item.pinned
        }));

        if (action === 'clear') {
            const now = Date.now();
            selected.forEach((item) => {
                item.clearedAt = now;
                cancelSavedNotification(item);
            });
        } else if (action === 'restore') {
            selected.forEach((item) => {
                item.clearedAt = null;
                syncSavedNotification(item);
            });
        } else if (action === 'pin') {
            const pin = selected.some(item => item.pinned !== true);
            selected.forEach((item) => { item.pinned = pin; });
        }

        const saved = await persistSavedNow();
        if (!saved) {
            snapshot.forEach(({ item, clearedAt, pinned }) => {
                item.clearedAt = clearedAt;
                item.pinned = pinned;
            });
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        savedSelection.clear();
        savedSelectMode = false;
        renderSavedLists();
        const label = action === 'clear' ? L('Moved to Bill Clear', 'बिल क्लियर में भेजा')
            : action === 'restore' ? L('Moved back to Saved', 'सेव में वापस भेजा')
                : L('Pin updated', 'पिन बदला');
        showAppToast(label, L('Undo', 'अनडू'), async () => {
            snapshot.forEach(({ item, clearedAt, pinned }) => {
                item.clearedAt = clearedAt;
                item.pinned = pinned;
                if (clearedAt == null) syncSavedNotification(item);
                else cancelSavedNotification(item);
            });
            await persistSavedNow();
            renderSavedLists();
            showAppToast(L('Undone', 'अनडू हो गया'));
        });
    }

    // ---------- CSV export ----------

    const CSV_SAVED_COLUMNS = ['id', 'title', 'expression', 'result', 'description', 'tags', 'reminder', 'saved_at', 'folder', 'party', 'pinned'];
    const CSV_BILL_COLUMNS = CSV_SAVED_COLUMNS.concat('cleared_at');
    const CSV_NUMERIC_COLUMNS = new Set(['id', 'result']);

    // Local time with an explicit UTC offset, e.g. 2026-11-27T15:58:00+05:30
    function csvIsoDate(value) {
        if (value == null || value === '') return '';
        const d = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(d.getTime())) return '';
        const pad = (n) => String(n).padStart(2, '0');
        const offset = -d.getTimezoneOffset();
        const sign = offset >= 0 ? '+' : '-';
        const abs = Math.abs(offset);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
            `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
            `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
    }

    // RFC-4180 quoting + CSV-injection guard. Text cells that start
    // with = + - @ TAB or CR get a leading apostrophe; numeric columns
    // (id, result) are always written as plain numbers.
    function csvCell(value, numeric) {
        if (numeric) {
            const n = Number(value);
            return Number.isFinite(n) ? String(n) : '';
        }
        let text = String(value == null ? '' : value);
        if (/^[=+\-@\t\r\n]/.test(text)) text = "'" + text;
        text = text.replace(/\r\n|\r|\n/g, '\r\n');
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }

    function buildCsvWithColumns(rows, columns, numericColumns) {
        const list = Array.isArray(rows) ? rows : [];
        const cols = Array.isArray(columns) ? columns : [];
        const numeric = numericColumns instanceof Set ? numericColumns : new Set();
        const lines = [cols.join(',')];
        list.forEach((row) => {
            lines.push(cols.map((column) =>
                csvCell(row ? row[column] : '', numeric.has(column))
            ).join(','));
        });
        return '\uFEFF' + lines.join('\r\n') + '\r\n';
    }

    function buildCsv(rows) {
        const list = Array.isArray(rows) ? rows : [];
        const hasBill = list.some((row) =>
            row && Object.prototype.hasOwnProperty.call(row, 'cleared_at')
        );
        const columns = hasBill ? CSV_BILL_COLUMNS : CSV_SAVED_COLUMNS;
        return buildCsvWithColumns(list, columns, CSV_NUMERIC_COLUMNS);
    }

    // Test seam: the pure formatter is intentionally reachable from
    // automated tests without exporting the whole app closure.
    try { window.__icBuildCsv = buildCsv; } catch (e) {}

    function csvFileName(prefix) {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${prefix}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
            `_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
    }

    function savedCsvRow(item, isBill) {
        const row = {
            id: item.id,
            title: item.title || '',
            expression: item.expr || '',
            result: item.result,
            description: item.desc || '',
            tags: (item.tags || []).join('; '),
            reminder: csvIsoDate(item.reminder),
            saved_at: csvIsoDate(item.savedAt),
            folder: item.folder || '',
            party: item.party || '',
            pinned: item.pinned ? 'yes' : ''
        };
        if (isBill) row.cleared_at = csvIsoDate(item.clearedAt);
        return row;
    }

    function updateExportPage() {
        const savedCount = savedSavedItems().length;
        const billCount = savedBillItems().length;
        const ledgerCount = ledgerBills.length;
        const savedBtn = savedEl('export-saved-btn');
        const billBtn = savedEl('export-bill-btn');
        const khataBtn = savedEl('export-khata-btn');
        const savedText = savedEl('export-saved-count');
        const billText = savedEl('export-bill-count');
        const khataText = savedEl('export-khata-count');
        const lockNote = savedEl('export-lock-note');
        const fmt = (n) => n
            ? L(`${n} item${n === 1 ? '' : 's'}`, `${n} आइटम`)
            : L('Nothing to export', 'एक्सपोर्ट के लिए कुछ नहीं');
        const locked = L('Data locked', 'डेटा लॉक है');
        if (savedBtn) savedBtn.disabled = vaultReadOnly || savedCount === 0;
        if (billBtn) billBtn.disabled = vaultReadOnly || billCount === 0;
        if (khataBtn) khataBtn.disabled = vaultReadOnly || ledgerCount === 0;
        if (savedText) savedText.textContent = vaultReadOnly ? locked : fmt(savedCount);
        if (billText) billText.textContent = vaultReadOnly ? locked : fmt(billCount);
        if (khataText) khataText.textContent = vaultReadOnly ? locked : fmt(ledgerCount);
        if (lockNote) lockNote.classList.toggle('hidden', !vaultReadOnly);
    }

    // Only remove export/backup files this app created; never touch
    // unrelated cache files.
    const EXPORT_CACHE_RE = /^(?:(?:saved-calculations|saved-selected|bill-clear|khata-ledger)_.*\.csv|interest-calculator-backup_.*\.icbackup)$/i;

    async function sweepExportCache() {
        const cap = window.Capacitor;
        const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        if (!fs || !fs.readdir) return;
        try {
            const listing = await fs.readdir({ path: '', directory: 'CACHE' });
            const files = (listing && listing.files) || [];
            for (const file of files) {
                const name = typeof file === 'string' ? file : file.name;
                if (name && EXPORT_CACHE_RE.test(name)) {
                    try { await fs.deleteFile({ path: name, directory: 'CACHE' }); } catch (e) {}
                }
            }
        } catch (e) { /* cache may not exist yet */ }
    }

    async function exportSavedCsv(kind, onlyList, selectedMode) {
        const isBill = kind === 'bill';
        const base = Array.isArray(onlyList)
            ? onlyList
            : (isBill ? savedBillItems() : savedSavedItems());
        const list = base.slice()
            .sort(isBill
                ? (a, b) => (b.clearedAt || 0) - (a.clearedAt || 0)
                : (a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        if (!list.length) return false;

        const confirmed = await showConfirmModal(
            L('CSV file is not encrypted. Anyone who gets this file can read it.',
                'CSV फाइल एन्क्रिप्टेड नहीं है। जिसके पास होगी वह पढ़ सकता है।'),
            L('Export', 'एक्सपोर्ट')
        );
        if (!confirmed) return false;

        const csv = buildCsv(list.map((item) => savedCsvRow(item, isBill)));
        const filename = csvFileName(
            isBill ? 'bill-clear' : selectedMode ? 'saved-selected' : 'saved-calculations'
        );
        const title = selectedMode
            ? L(`${list.length} selected item${list.length === 1 ? '' : 's'}`, `${list.length} चुने आइटम`)
            : isBill ? L('Bill Clear', 'बिल क्लियर') : L('Saved Calculations', 'सेव कैलकुलेशन');
        const cap = window.Capacitor;
        const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        const share = cap && cap.Plugins && cap.Plugins.Share;
        let written = false;

        try {
            if (fs && fs.writeFile && share && share.share) {
                const result = await fs.writeFile({
                    path: filename,
                    data: csv,
                    directory: 'CACHE',
                    encoding: 'utf8'
                });
                written = true;
                await share.share({ title, files: [result.uri] });
                showAppToast(L('CSV shared', 'CSV शेयर हो गई'));
                return true;
            }

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            showAppToast(L('CSV downloaded', 'CSV डाउनलोड हो गई'));
            return true;
        } catch (e) {
            const msg = String((e && e.message) || '');
            if (!/abort|cancel/i.test(msg)) showAppToast(L('Could not export CSV', 'CSV एक्सपोर्ट नहीं हो सकी'));
            return false;
        } finally {
            if (written) {
                try { await fs.deleteFile({ path: filename, directory: 'CACHE' }); } catch (e) {}
            }
        }
    }

    async function confirmVaultReset() {
        const ok = await showConfirmModal(
            L('Saved data could not be decrypted. Start fresh and delete the unreadable data? This cannot be undone.',
                'सेव डेटा डिक्रिप्ट नहीं हो सका। नई शुरुआत करके अनपढ़ डेटा हटाएं? इसे वापस नहीं लाया जा सकता।'),
            L('Start fresh', 'नई शुरुआत')
        );
        if (ok) await vaultStartFresh();
    }

    async function confirmEraseAll() {
        const first = await showConfirmModal(
            L('Erase all saved calculations, bills, history, results and the encryption key? This cannot be undone.',
                'सारे सेव कैलकुलेशन, बिल, हिस्ट्री, रिजल्ट और एन्क्रिप्शन key मिटाएं? इसे वापस नहीं लाया जा सकता।'),
            L('Continue', 'जारी रखें')
        );
        if (!first) return;
        const second = await showConfirmModal(
            L('Last chance — every saved item and the key will be permanently deleted.',
                'आखिरी मौका — हर सेव आइटम और key हमेशा के लिए मिट जाएंगे।'),
            L('Erase everything', 'सब कुछ मिटाएं')
        );
        if (second) await vaultWipe();
    }

    // ---------- privacy screen + app lock ----------

    const APP_LOCK_KEY = 'ic_app_lock';
    const PRIVACY_KEY = 'ic_privacy_screen';
    const AUTO_LOCK_KEY = 'ic_auto_lock_ms';
    const AUTO_LOCK_DEFAULT = 30000;
    const AUTO_LOCK_VALUES = [0, 30000, 60000, 300000];
    const CLIPBOARD_CLEAR_MS = 60000;
    let appLockEnabled = false;
    let appHiddenAt = 0;
    let appScreenOff = false;
    let appLockGraceUntil = 0;
    let copiedClipboardText = '';
    let copiedClipboardTimer = null;

    function getAutoLockMs() {
        const raw = localStorage.getItem(AUTO_LOCK_KEY);
        if (raw == null) return AUTO_LOCK_DEFAULT;
        const value = Number(raw);
        return AUTO_LOCK_VALUES.indexOf(value) === -1 ? AUTO_LOCK_DEFAULT : value;
    }

    function updateAutoLockUi() {
        const select = savedEl('auto-lock-select');
        const row = savedEl('auto-lock-row');
        const hint = savedEl('auto-lock-hint');
        if (select) {
            select.value = String(getAutoLockMs());
            select.disabled = !appLockEnabled;
        }
        if (row) row.classList.toggle('disabled', !appLockEnabled);
        if (hint) {
            hint.textContent = appLockEnabled
                ? L('Also locks when the screen turns off', 'स्क्रीन बंद होने पर भी लॉक होगा')
                : L('Turn on App Lock first', 'पहले ऐप लॉक चालू करें');
        }
    }

    function clipboardPlugin() {
        const cap = window.Capacitor;
        if (!cap || !cap.Plugins) return null;
        const native = typeof cap.isNativePlatform === 'function'
            ? cap.isNativePlatform()
            : (cap.platform && cap.platform !== 'web');
        return native ? (cap.Plugins.Clipboard || null) : null;
    }

    async function copyTextSecurely(text, successMessage) {
        if (!text) return false;
        copiedClipboardText = text;
        clearTimeout(copiedClipboardTimer);
        copiedClipboardTimer = setTimeout(() => { clearCopiedClipboard(); }, CLIPBOARD_CLEAR_MS);
        const plugin = clipboardPlugin();
        try {
            if (plugin && plugin.write) {
                await plugin.write({ text });
            } else if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                throw new Error('Clipboard unavailable');
            }
            showAppToast(successMessage || L('Copied to clipboard', 'क्लिपबोर्ड पर कॉपी हो गया'));
            return true;
        } catch (e) {
            copiedClipboardText = '';
            clearTimeout(copiedClipboardTimer);
            copiedClipboardTimer = null;
            showAppToast(L('Could not copy to clipboard', 'क्लिपबोर्ड पर कॉपी नहीं हो सका'));
            return false;
        }
    }

    async function clearCopiedClipboard() {
        clearTimeout(copiedClipboardTimer);
        copiedClipboardTimer = null;
        const text = copiedClipboardText;
        copiedClipboardText = '';
        if (!text) return;
        const plugin = clipboardPlugin();
        try {
            if (plugin && plugin.clearIfMatches) {
                await plugin.clearIfMatches({ text });
                return;
            }
            if (navigator.clipboard && navigator.clipboard.readText && navigator.clipboard.writeText) {
                const current = await navigator.clipboard.readText();
                if (current === text) await navigator.clipboard.writeText('');
            }
        } catch (e) {
            // Clipboard reads are blocked on some Android versions. Never
            // wipe a value that may belong to another app.
        }
    }

    function appLockPlugin() {
        const cap = window.Capacitor;
        if (!cap || !cap.Plugins) return null;
        const native = typeof cap.isNativePlatform === 'function'
            ? cap.isNativePlatform()
            : (cap.platform && cap.platform !== 'web');
        return native ? (cap.Plugins.BiometricAuthNative || null) : null;
    }

    function setToggleRow(id, on) {
        const row = savedEl(id);
        if (row) row.setAttribute('aria-checked', on ? 'true' : 'false');
    }

    async function applyPrivacyScreen(on) {
        const cap = window.Capacitor;
        const plugin = cap && cap.Plugins && cap.Plugins.PrivacyScreen;
        if (!plugin) return false;
        try {
            if (on && plugin.enable) await plugin.enable();
            else if (!on && plugin.disable) await plugin.disable();
            return true;
        } catch (e) {
            return false;
        }
    }

    async function togglePrivacyScreen() {
        const row = savedEl('privacy-screen-row');
        if (!row) return;
        const on = row.getAttribute('aria-checked') !== 'true';
        try { localStorage.setItem(PRIVACY_KEY, on ? '1' : '0'); } catch (e) {}
        setToggleRow('privacy-screen-row', on);
        const applied = await applyPrivacyScreen(on);
        if (!applied) {
            showAppToast(L('Privacy screen needs the Android app', 'प्राइवेसी स्क्रीन के लिए Android ऐप चाहिए'));
        } else {
            showAppToast(on
                ? L('Privacy screen on', 'प्राइवेसी स्क्रीन चालू')
                : L('Privacy screen off', 'प्राइवेसी स्क्रीन बंद'));
        }
    }

    function lockApp() {
        if (!appLockEnabled) return;
        appLocked = true;
        document.body.classList.add('app-locked');
        savedEl('app-lock')?.classList.remove('hidden');
        savedEl('app-lock-disable')?.classList.add('hidden');
        const savedList = savedEl('saved-list');
        const billList = savedEl('bill-list');
        const khataList = savedEl('khata-list');
        if (savedList) savedList.innerHTML = '';
        if (billList) billList.innerHTML = '';
        if (khataList) khataList.innerHTML = '';
        if (elements.historyList) elements.historyList.innerHTML = '';
        closeLedgerSheet();
        clearCopiedClipboard();
        requestAppUnlock();
    }

    function unlockApp() {
        appLocked = false;
        document.body.classList.remove('app-locked');
        savedEl('app-lock')?.classList.add('hidden');
        // A biometric prompt can briefly hide the WebView. Without this
        // grace period, "lock immediately" would re-lock right after a
        // successful unlock.
        appHiddenAt = 0;
        appScreenOff = false;
        appLockGraceUntil = Date.now() + 1500;
        renderSavedLists();
        renderHistory();
        if (vaultResults) restoreResultsFromStorage(vaultResults);
        maybeShowBackupReminder();
    }

    async function requestAppUnlock() {
        const plugin = appLockPlugin();
        const msg = savedEl('app-lock-msg');
        if (!plugin) {
            unlockApp();
            return;
        }
        let info = null;
        try { info = await plugin.checkBiometry(); } catch (e) { info = null; }
        if (!info || !info.deviceIsSecure) {
            if (msg) msg.textContent = L('No screen lock is set. Add a PIN, pattern or fingerprint in Android settings, then try again.',
                'कोई स्क्रीन लॉक सेट नहीं है। Android सेटिंग्स में PIN, पैटर्न या फिंगरप्रिंट जोड़ें, फिर कोशिश करें।');
            savedEl('app-lock-disable')?.classList.remove('hidden');
            return;
        }
        if (msg) msg.textContent = L('Unlock to view your saved data.', 'सेव डेटा देखने के लिए अनलॉक करें।');
        try {
            await plugin.internalAuthenticate({
                reason: L('Unlock Interest Calculator', 'इंटरेस्ट कैलकुलेटर अनलॉक करें'),
                androidTitle: L('Unlock Interest Calculator', 'इंटरेस्ट कैलकुलेटर अनलॉक करें'),
                androidSubtitle: L('Use your fingerprint, face or screen lock', 'फिंगरप्रिंट, चेहरा या स्क्रीन लॉक इस्तेमाल करें'),
                cancelTitle: L('Cancel', 'रद्द करें'),
                allowDeviceCredential: true,
                androidBiometryStrength: 1,
                androidConfirmationRequired: false
            });
            unlockApp();
        } catch (e) {
            if (msg) msg.textContent = L('Authentication failed. Tap Unlock to try again.',
                'ऑथेंटिकेशन नहीं हो सका। दोबारा कोशिश के लिए अनलॉक दबाएं।');
        }
    }

    async function toggleAppLock() {
        if (appLockEnabled) {
            const ok = await showConfirmModal(
                L('Turn off App Lock? The app will open without fingerprint or PIN.',
                    'ऐप लॉक बंद करें? ऐप बिना फिंगरप्रिंट या PIN के खुलेगा।'),
                L('Turn off', 'बंद करें')
            );
            if (!ok) return;
            appLockEnabled = false;
            try { localStorage.setItem(APP_LOCK_KEY, '0'); } catch (e) {}
            setToggleRow('app-lock-row', false);
            updateAutoLockUi();
            showAppToast(L('App Lock off', 'ऐप लॉक बंद'));
            return;
        }

        const plugin = appLockPlugin();
        let info = null;
        if (plugin) {
            try { info = await plugin.checkBiometry(); } catch (e) { info = null; }
        }
        if (!plugin || !info || !info.deviceIsSecure) {
            showAppToast(L('Set a PIN, pattern or fingerprint first', 'पहले PIN, पैटर्न या फिंगरप्रिंट सेट करें'));
            return;
        }
        appLockEnabled = true;
        try { localStorage.setItem(APP_LOCK_KEY, '1'); } catch (e) {}
        setToggleRow('app-lock-row', true);
        updateAutoLockUi();
        showAppToast(L('App Lock on', 'ऐप लॉक चालू'));
    }

    function initSecurityFeatures() {
        const privacyOn = localStorage.getItem(PRIVACY_KEY) !== '0';
        setToggleRow('privacy-screen-row', privacyOn);
        applyPrivacyScreen(privacyOn);
        savedEl('privacy-screen-row')?.addEventListener('click', () => {
            playClickSound();
            togglePrivacyScreen();
        });

        appLockEnabled = localStorage.getItem(APP_LOCK_KEY) === '1';
        setToggleRow('app-lock-row', appLockEnabled);
        savedEl('app-lock-row')?.addEventListener('click', () => {
            playClickSound();
            toggleAppLock();
        });
        savedEl('app-lock-unlock')?.addEventListener('click', requestAppUnlock);
        savedEl('app-lock-disable')?.addEventListener('click', () => {
            appLockEnabled = false;
            try { localStorage.setItem(APP_LOCK_KEY, '0'); } catch (e) {}
            setToggleRow('app-lock-row', false);
            updateAutoLockUi();
            unlockApp();
            showAppToast(L('App Lock off', 'ऐप लॉक बंद'));
        });
        updateAutoLockUi();
        savedEl('auto-lock-select')?.addEventListener('change', (e) => {
            const value = Number(e.target.value);
            if (AUTO_LOCK_VALUES.indexOf(value) === -1) return;
            try { localStorage.setItem(AUTO_LOCK_KEY, String(value)); } catch (err) {}
            showAppToast(value === 0
                ? L('App will lock immediately when hidden', 'ऐप छिपते ही तुरंत लॉक होगा')
                : L(`Auto-lock after ${value === 30000 ? '30 seconds' : value === 60000 ? '1 minute' : '5 minutes'}`,
                    `${value === 30000 ? '30 सेकंड' : value === 60000 ? '1 मिनट' : '5 मिनट'} बाद लॉक`));
        });

        savedEl('open-export-page')?.addEventListener('click', () => {
            playClickSound();
            updateExportPage();
            openSavedPage('export-page');
        });
        savedEl('export-saved-btn')?.addEventListener('click', () => exportSavedCsv('saved'));
        savedEl('export-bill-btn')?.addEventListener('click', () => exportSavedCsv('bill'));
        savedEl('open-erase-data')?.addEventListener('click', confirmEraseAll);

        document.querySelectorAll('.saved-page').forEach((page) => {
            page.addEventListener('click', (e) => {
                if (e.target.closest('[data-vault-reset]')) confirmVaultReset();
            });
        });

        // The native layer remembers ACTION_SCREEN_OFF and sends this event
        // when the activity resumes, so the lock appears even if the WebView
        // was paused and missed visibilitychange.
        window.addEventListener('ic-screen-off', () => {
            appScreenOff = true;
            if (!document.hidden && appLockEnabled && !appLocked) {
                appScreenOff = false;
                appHiddenAt = 0;
                lockApp();
            }
        });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                // While the lock screen is already showing, a hidden event
                // usually comes from the biometric prompt itself. Recording
                // it would make an "immediately" timeout lock again as soon
                // as the user unlocks.
                if (!appLocked && !appHiddenAt) appHiddenAt = Date.now();
                return;
            }
            const elapsed = appHiddenAt ? Date.now() - appHiddenAt : 0;
            const timeout = getAutoLockMs();
            if (appLockEnabled && !appLocked && Date.now() >= appLockGraceUntil &&
                (appScreenOff || (appHiddenAt && elapsed >= timeout))) {
                lockApp();
            }
            appHiddenAt = 0;
            appScreenOff = false;
        });

        window.addEventListener('pagehide', clearCopiedClipboard);

        if (appLockEnabled) lockApp();
    }

    // ---------- tags ----------

    function renderSavedTagPicker() {
        const picker = savedEl('saved-tag-picker');
        if (!picker) return;
        picker.innerHTML = SAVED_TAGS.map(([name, icon]) =>
            `<button type="button" class="saved-tag${savedSelectedTags.has(name) ? ' on' : ''}" data-saved-tag="${escapeHtml(name)}"><i class="bi ${icon}"></i>${escapeHtml(name)}</button>`
        ).join('');
    }

    function renderSavedFolderOptions() {
        const list = savedEl('saved-folder-list');
        if (!list) return;
        list.innerHTML = savedKnownFolders()
            .map(folder => `<option value="${escapeHtml(folder)}"></option>`)
            .join('');
    }

    function renderSavedFilterPanels() {
        const activeCount = savedFilterTags.size + savedFilterFolders.size;
        const clearChip = activeCount
            ? `<button type="button" class="saved-tag saved-tag-clear" data-saved-filter-clear aria-label="${L('Clear all filters', 'सभी फ़िल्टर हटाएं')}"><i class="bi bi-x-circle"></i>${L('Clear', 'साफ करें')}</button>`
            : '';
        const tagHtml = SAVED_TAGS.map(([name, icon]) => {
            const on = savedFilterTags.has(name);
            return `<button type="button" class="saved-tag${on ? ' on' : ''}" data-saved-filter="${escapeHtml(name)}" aria-pressed="${on ? 'true' : 'false'}"><i class="bi ${icon}"></i>${escapeHtml(name)}</button>`;
        }).join('');
        const folders = savedKnownFolders();
        const folderHtml = folders.length
            ? `<span class="saved-fpanel-label">${L('Folders', 'फोल्डर')}</span>` + folders.map((folder) => {
                const on = savedFilterFolders.has(folder);
                return `<button type="button" class="saved-tag${on ? ' on' : ''}" data-saved-folder-filter="${escapeHtml(folder)}" aria-pressed="${on ? 'true' : 'false'}"><i class="bi bi-folder-fill"></i>${escapeHtml(folder)}</button>`;
            }).join('')
            : '';
        const html = clearChip + `<span class="saved-fpanel-label">${L('Tags', 'टैग')}</span>` + tagHtml + folderHtml;

        ['saved-filter-panel', 'bill-filter-panel'].forEach(id => {
            const panel = savedEl(id);
            if (panel) panel.innerHTML = html;
        });

        ['saved-filter-badge', 'bill-filter-badge'].forEach(id => {
            const badge = savedEl(id);
            if (!badge) return;
            badge.textContent = String(activeCount);
            badge.hidden = activeCount === 0;
        });

        ['saved-filter-toggle', 'bill-filter-toggle'].forEach(id => {
            const btn = savedEl(id);
            if (!btn) return;
            const baseLabel = id === 'bill-filter-toggle'
                ? L('Filter bills by tag or folder', 'बिल को टैग या फोल्डर से फ़िल्टर करें')
                : L('Filter by tag or folder', 'टैग या फोल्डर से फ़िल्टर करें');
            btn.setAttribute('aria-label', activeCount
                ? L(`${baseLabel} (${activeCount} selected)`, `${baseLabel} (${activeCount} चुने)`)
                : baseLabel);
        });
    }

    // ---------- pages ----------

    function isSavedPageOpen() {
        return Array.prototype.some.call(document.querySelectorAll('.saved-page'), p => !p.classList.contains('hidden'));
    }

    function syncSavedBodyLock() {
        const sheetOpen = ['saved-sheet-overlay', 'ledger-sheet-overlay', 'help-sheet-overlay', 'nav-menu-overlay']
            .some((id) => {
                const el = savedEl(id);
                return !!(el && !el.classList.contains('hidden'));
            });
        const tourOpen = !!savedEl('app-tour') && !savedEl('app-tour').classList.contains('hidden');
        document.body.classList.toggle('saved-locked', isSavedPageOpen() || sheetOpen || tourOpen);
    }

    function openSavedPage(pageId) {
        const previous = activeSavedPageId();
        if (previous && previous !== pageId && savedSelectMode) {
            savedSelectMode = false;
            savedSelection.clear();
        }
        if (savedPageStack[savedPageStack.length - 1] !== pageId) savedPageStack.push(pageId);
        document.querySelectorAll('.saved-page').forEach(p => p.classList.add('hidden'));
        const page = savedEl(pageId);
        if (page) page.classList.remove('hidden');
        savedEl('settings-panel')?.classList.add('hidden');
        renderSavedLists();
        if (pageId === 'khata-page') renderLedger();
        if (pageId === 'backup-page') updateBackupPage();
        syncSavedBodyLock();
    }

    function closeSavedPage() {
        const active = document.activeElement;
        if (active && active.closest && active.closest('.saved-page')) active.blur();
        // Never leave a typed backup password sitting in the DOM after the
        // user leaves the page.
        const backupPage = savedEl('backup-page');
        if (backupPage && !backupPage.classList.contains('hidden')) {
            ['backup-password', 'backup-password-confirm', 'restore-password'].forEach((id) => {
                const input = savedEl(id);
                if (input) input.value = '';
            });
            updateBackupPage();
        }
        if (savedSelectMode) {
            savedSelectMode = false;
            savedSelection.clear();
            renderSavedLists();
        }
        savedPageStack.pop();
        document.querySelectorAll('.saved-page').forEach(p => p.classList.add('hidden'));
        const prev = savedPageStack[savedPageStack.length - 1];
        if (prev) {
            const prevPage = savedEl(prev);
            if (prevPage) prevPage.classList.remove('hidden');
        }
        syncSavedBodyLock();
    }

    // ---------- save / edit sheet ----------

    function openSavedSheet(mode, item) {
        const isEdit = mode === 'edit';
        savedForm = { mode, item: isEdit ? item : null, snapshot: isEdit ? null : { expr: item.expr, result: item.result } };
        savedSelectedTags = new Set(isEdit ? (item.tags || []) : []);

        // The body is reused by save and edit modes — reset its scroll after
        // unhiding (scrollTop cannot be set while display:none).
        const sheetBody = document.querySelector('#saved-sheet-overlay .saved-sbody');

        const titleEl = savedEl('saved-sheet-title');
        const preview = savedEl('saved-preview');
        const exprField = savedEl('saved-expr-field');
        const note = savedEl('saved-lock-note');
        const titleInput = savedEl('saved-title-input');
        const exprInput = savedEl('saved-expr-input');
        const descInput = savedEl('saved-desc-input');
        const reminderInput = savedEl('saved-reminder-input');
        const folderInput = savedEl('saved-folder-input');
        const partyInput = savedEl('saved-party-input');
        const titleField = savedEl('saved-title-field');
        const foot = savedEl('saved-sheet-foot');

        if (titleEl) titleEl.textContent = isEdit
            ? L('Edit Calculation', 'कैलकुलेशन बदलें')
            : L('Save Calculation', 'कैलकुलेशन सेव करें');
        if (preview) preview.classList.toggle('hidden', isEdit);
        if (exprField) exprField.classList.toggle('hidden', !isEdit);
        if (note) note.classList.toggle('hidden', isEdit);
        if (titleField) titleField.classList.remove('bad');

        if (titleInput) titleInput.value = isEdit ? (item.title || '') : '';
        if (exprInput) exprInput.value = isEdit ? (item.expr || '') : (savedForm.snapshot.expr || '');
        if (descInput) descInput.value = isEdit ? (item.desc || '') : '';
        if (reminderInput) reminderInput.value = isEdit ? (item.reminder || '') : '';
        if (folderInput) {
            folderInput.value = isEdit
                ? (item.folder || '')
                : (savedFilterFolders.size === 1 ? [...savedFilterFolders][0] : '');
        }
        if (partyInput) partyInput.value = isEdit ? (item.party || '') : '';
        renderSavedFolderOptions();

        if (!isEdit) {
            const previewExpr = savedEl('saved-preview-expr');
            const previewResult = savedEl('saved-preview-result');
            if (previewExpr) previewExpr.textContent = formatExpression(savedForm.snapshot.expr);
            if (previewResult) previewResult.textContent = '= ' + formatNumber(savedForm.snapshot.result);
        }

        renderSavedTagPicker();

        if (foot) {
            if (isEdit) {
                const isBill = item.clearedAt != null;
                foot.innerHTML =
                    `<button type="button" class="saved-btn danger" id="saved-delete-btn">${L('Delete', 'हटाएं')}</button>` +
                    `<button type="button" class="saved-btn soft saved-icon-btn" id="saved-dup-btn" aria-label="${L('Duplicate', 'कॉपी बनाएं')}" title="${L('Duplicate', 'कॉपी बनाएं')}"><i class="bi bi-files"></i></button>` +
                    `<button type="button" class="saved-btn green" id="saved-toggle-btn">${isBill ? L('Move to Saved', 'सेव में भेजें') : L('Bill Clear', 'बिल क्लियर')}</button>` +
                    `<button type="button" class="saved-btn primary" id="saved-update-btn">${L('Update', 'अपडेट करें')}</button>`;
                const delBtn = savedEl('saved-delete-btn');
                const dupBtn = savedEl('saved-dup-btn');
                const toggleBtn = savedEl('saved-toggle-btn');
                const updateBtn = savedEl('saved-update-btn');
                if (delBtn) delBtn.onclick = () => confirmDeleteSaved(item);
                if (dupBtn) dupBtn.onclick = () => duplicateSavedItem(item);
                if (toggleBtn) toggleBtn.onclick = () => commitSavedSheet(true);
                if (updateBtn) updateBtn.onclick = () => commitSavedSheet(false);
                updateSavedLiveResult();
            } else {
                foot.innerHTML =
                    `<button type="button" class="saved-btn soft" id="saved-cancel-btn">${L('Cancel', 'रद्द')}</button>` +
                    `<button type="button" class="saved-btn primary grow" id="saved-save-btn"><i class="bi bi-shield-lock-fill"></i>${L('Save Securely', 'सुरक्षित सेव करें')}</button>`;
                const cancelBtn = savedEl('saved-cancel-btn');
                const saveBtn = savedEl('saved-save-btn');
                if (cancelBtn) cancelBtn.onclick = closeSavedSheet;
                if (saveBtn) saveBtn.onclick = () => commitSavedSheet(false);
            }
        }

        savedEl('saved-sheet-overlay')?.classList.remove('hidden');
        if (sheetBody) sheetBody.scrollTop = 0;
        syncSavedBodyLock();

        if (isEdit) {
            updateSavedLiveResult();
        } else if (titleInput) {
            setTimeout(() => {
                if (savedEl('saved-sheet-overlay') && !savedEl('saved-sheet-overlay').classList.contains('hidden')) {
                    titleInput.focus();
                }
            }, 250);
        }
    }

    function closeSavedSheet() {
        const active = document.activeElement;
        if (active && active.closest && active.closest('#saved-sheet-overlay')) active.blur();
        savedEl('saved-sheet-overlay')?.classList.add('hidden');
        savedForm = null;
        syncSavedBodyLock();
    }

    function updateSavedLiveResult() {
        const input = savedEl('saved-expr-input');
        const live = savedEl('saved-live-result');
        const updateBtn = savedEl('saved-update-btn');
        const toggleBtn = savedEl('saved-toggle-btn');
        if (!input || !live) return false;

        const raw = input.value.trim();
        let ok = false;
        if (!raw) {
            live.classList.add('bad');
            live.textContent = L('Enter an expression', 'एक्सप्रेशन डालें');
        } else {
            try {
                const value = evaluateExpression(raw);
                live.classList.remove('bad');
                live.textContent = '= ' + formatNumber(value);
                ok = true;
            } catch (err) {
                live.classList.add('bad');
                live.textContent = /divide by zero/i.test(err.message)
                    ? L('Cannot divide by zero', 'शून्य से भाग नहीं हो सकता')
                    : L('Invalid expression', 'गलत एक्सप्रेशन');
            }
        }
        if (updateBtn) updateBtn.disabled = !ok;
        if (toggleBtn) toggleBtn.disabled = !ok;
        return ok;
    }

    function validateSavedTitle() {
        const field = savedEl('saved-title-field');
        const input = savedEl('saved-title-input');
        if (!field || !input) return false;
        const ok = !!input.value.trim();
        field.classList.remove('bad');
        if (!ok) {
            void field.offsetWidth;   // restart the shake animation
            field.classList.add('bad');
            input.focus();
        }
        return ok;
    }

    function nextSavedId() {
        let id = Date.now();
        while (savedItems.some(item => item.id === id)) id++;
        return id;
    }

    async function commitSavedSheet(toggleBill) {
        if (!savedForm) return;
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'सेव डेटा लॉक है — पहले नई शुरुआत करें'));
            return;
        }
        if (!validateSavedTitle()) return;

        const title = savedEl('saved-title-input').value.trim();
        const desc = savedEl('saved-desc-input').value.trim();
        const reminder = savedEl('saved-reminder-input').value || '';
        const tags = [...savedSelectedTags];
        const folder = (savedEl('saved-folder-input')?.value || '').trim();
        const party = (savedEl('saved-party-input')?.value || '').trim();

        if (savedForm.mode === 'save') {
            const snapshot = savedForm.snapshot || {};
            let result = Number(snapshot.result);
            if (!Number.isFinite(result)) {
                try { result = evaluateExpression(snapshot.expr); } catch (e) { return; }
            }
            const now = Date.now();
            const item = normalizeSavedItem({
                id: nextSavedId(),
                title,
                expr: snapshot.expr,
                result,
                desc,
                reminder,
                tags,
                folder,
                party,
                savedAt: now,
                updatedAt: now,
                clearedAt: null
            });
            if (!item) return;
            savedItems.push(item);
            const saved = await persistSavedNow();
            if (!saved) {
                const index = savedItems.indexOf(item);
                if (index !== -1) savedItems.splice(index, 1);
                showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
                return;
            }
            closeSavedSheet();
            renderSavedLists();
            savedPillSuppressed = true;
            hideSavePill();
            showAppToast(L('Saved securely', 'सुरक्षित सेव हो गया'));
            syncSavedNotification(item);
            return;
        }

        const item = savedForm.item;
        if (!item) { closeSavedSheet(); return; }
        const expr = savedEl('saved-expr-input').value.trim();
        let result;
        try {
            result = evaluateExpression(expr);
        } catch (e) {
            updateSavedLiveResult();
            return;
        }

        const before = {
            title: item.title,
            expr: item.expr,
            result: item.result,
            desc: item.desc,
            reminder: item.reminder,
            tags: (item.tags || []).slice(),
            folder: item.folder,
            party: item.party,
            updatedAt: item.updatedAt,
            clearedAt: item.clearedAt
        };
        Object.assign(item, {
            title, expr, result, desc, reminder, tags, folder, party,
            updatedAt: Date.now()
        });
        if (toggleBill) {
            item.clearedAt = item.clearedAt == null ? Date.now() : null;
        }
        const saved = await persistSavedNow();
        if (!saved) {
            Object.assign(item, before);
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        closeSavedSheet();
        renderSavedLists();
        if (toggleBill) {
            showAppToast(item.clearedAt != null
                ? L('Moved to Bill Clear', 'बिल क्लियर में भेजा')
                : L('Moved to Saved Calculations', 'सेव कैलकुलेशन में भेजा'));
        } else {
            showAppToast(L('Updated', 'अपडेट हो गया'));
        }
        syncSavedNotification(item);
    }

    function confirmDeleteSaved(item) {
        showConfirmModal(L('Delete this calculation? You can undo right after deleting.',
            'यह कैलकुलेशन हटाएं? हटाने के तुरंत बाद अनडू कर सकते हैं।'),
            L('Delete', 'हटाएं')).then((confirmed) => {
            if (!confirmed) return;
            const index = savedItems.indexOf(item);
            if (index === -1) return;
            savedItems.splice(index, 1);
            if (savedForm && savedForm.item === item) closeSavedSheet();
            cancelSavedNotification(item);
            scheduleSavedPersist();
            renderSavedLists();
            showAppToast(L('Deleted', 'हटाया गया'), L('Undo', 'अनडू'), () => {
                if (savedItems.indexOf(item) !== -1) return;
                const restoreAt = Math.min(index, savedItems.length);
                savedItems.splice(restoreAt, 0, item);
                scheduleSavedPersist();
                renderSavedLists();
                showAppToast(L('Restored', 'वापस आ गया'));
                syncSavedNotification(item);
            });
        });
    }

    function moveSavedBackToSaved(item) {
        item.clearedAt = null;
        item.updatedAt = Date.now();
        if (item.kind === 'invoice' && invoiceSavedId === item.id) {
            invoicePaid = false;
            if (invoiceCurrent) {
                invoiceRenderPaper();
                invoicePaidSync();
            }
        }
        scheduleSavedPersist();
        renderSavedLists();
        showAppToast(L('Moved back to Saved Calculations', 'सेव कैलकुलेशन में वापस भेजा'));
        syncSavedNotification(item);
    }

    async function toggleSavedPin(item) {
        const next = item.pinned !== true;
        item.pinned = next;
        item.updatedAt = Date.now();
        const saved = await persistSavedNow();
        if (!saved) {
            item.pinned = !next;
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        renderSavedLists();
        showAppToast(next
            ? L('Pinned to top', 'ऊपर पिन किया')
            : L('Unpinned', 'अनपिन किया'));
    }

    async function duplicateSavedItem(item) {
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'सेव डेटा लॉक है — पहले नई शुरुआत करें'));
            return;
        }
        const copy = normalizeSavedItem({
            id: nextSavedId(),
            title: `${item.title || L('Calculation', 'कैलकुलेशन')} ${L('(copy)', '(कॉपी)')}`.slice(0, 80),
            expr: item.expr,
            result: item.result,
            desc: item.desc,
            reminder: '',
            tags: (item.tags || []).slice(),
            folder: item.folder,
            party: item.party,
            pinned: false,
            savedAt: Date.now(),
            updatedAt: Date.now(),
            clearedAt: null
        });
        if (!copy) return;
        savedItems.push(copy);
        const saved = await persistSavedNow();
        if (!saved) {
            const index = savedItems.indexOf(copy);
            if (index !== -1) savedItems.splice(index, 1);
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        closeSavedSheet();
        renderSavedLists();
        showAppToast(L('Duplicated', 'कॉपी बन गई'), L('Undo', 'अनडू'), async () => {
            const index = savedItems.indexOf(copy);
            if (index === -1) return;
            savedItems.splice(index, 1);
            await persistSavedNow();
            renderSavedLists();
            showAppToast(L('Undone', 'अनडू हो गया'));
        });
    }

    function onSavedAction(action, item) {
        if (item.kind === 'invoice' && item.invoice) {
            if (action === 'edit') { openInvoiceFromSaved(item); return; }
            if (action === 'share') { shareInvoiceSavedItem(item); return; }
            if (action === 'paid') { markInvoiceSavedItemPaid(item); return; }
        }
        if (action === 'edit') openSavedSheet('edit', item);
        else if (action === 'del') confirmDeleteSaved(item);
        else if (action === 'back') moveSavedBackToSaved(item);
        else if (action === 'share') shareSavedItem(item);
        else if (action === 'pin') toggleSavedPin(item);
        else if (action === 'dup') duplicateSavedItem(item);
    }

    // ============================================================
    // GST Invoice / Bill
    // ============================================================

    let invoiceCurrent = null;
    let invoiceTotals = null;
    let invoiceSavedId = null;
    let invoicePaid = false;
    let invoiceLogoData = '';
    let invoiceAutoNumber = '';

    function invoiceEl(id) {
        return document.getElementById(id);
    }

    function invoicePad(value, width) {
        let out = String(value);
        while (out.length < width) out = '0' + out;
        return out;
    }

    function invoiceMoney(value) {
        const core = invoiceCore();
        return core ? core.money(value) : '\u20B9' + Number(value || 0).toFixed(2);
    }

    function invoiceDateDisplay(value) {
        if (value == null || value === '') return '';
        const raw = String(value);
        const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
        if (!iso) return raw;
        const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
        if (isNaN(d.getTime())) return iso[1] + '-' + iso[2] + '-' + iso[3];
        try {
            return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        } catch (e) {
            return iso[1] + '-' + iso[2] + '-' + iso[3];
        }
    }

    function invoiceNumberForToday() {
        const core = invoiceCore();
        const iso = core ? core.todayIso() : new Date().toISOString().slice(0, 10);
        const prefix = 'INV-' + iso.slice(2).replace(/-/g, '') + '-';
        const safePrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp('^' + safePrefix + '(\\d{1,5})$');
        let max = 0;
        savedItems.forEach((item) => {
            if (!item || item.kind !== 'invoice' || !item.invoice || !item.invoice.number) return;
            const match = pattern.exec(String(item.invoice.number));
            if (match) max = Math.max(max, Number(match[1]) || 0);
        });
        return prefix + invoicePad(max + 1, 3);
    }

    function invoiceReadNumberInput() {
        const input = invoiceEl('inv-number');
        return input ? input.value.trim() : '';
    }

    function invoiceGstScope() {
        const btn = document.querySelector('#inv-gst-scope .on');
        return btn && btn.dataset.scope === 'item' ? 'item' : 'bill';
    }

    function invoiceGstOptions(selected) {
        const core = invoiceCore();
        const rates = core && core.GST_RATES ? core.GST_RATES.slice() : [0, 5, 12, 18, 28];
        const wanted = Number(selected);
        if (Number.isFinite(wanted) && rates.indexOf(wanted) === -1) rates.push(wanted);
        rates.sort((a, b) => a - b);
        return rates.map((rate) => {
            const on = Number(selected) === rate ? ' selected' : '';
            return `<option value="${rate}"${on}>${rate}%</option>`;
        }).join('');
    }

    function invoiceSetItemGstValue(select, rate) {
        if (!select) return;
        const value = String(rate == null || rate === '' ? 18 : rate);
        const exists = Array.prototype.some.call(select.options, (option) => option.value === value);
        if (!exists) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value + '%';
            select.appendChild(option);
        }
        select.value = value;
    }

    function invoiceRateLabel(totals) {
        if (!totals) return '';
        if (totals.mixedGst && totals.gstRates && totals.gstRates.length) {
            return totals.gstRates.join('/');
        }
        if (totals.gstRates && totals.gstRates.length) return String(totals.gstRates[0]);
        return String(totals.gstRate == null ? 0 : totals.gstRate);
    }

    // One place for the tax rows shown on the paper, PDF, image and share text.
    // Mixed-rate bills list CGST/SGST for every slab so the split always adds
    // up to the total tax exactly.
    function invoiceTaxRows(totals) {
        const rows = [];
        if (!totals || !(totals.tax > 0)) return rows;
        if (totals.mixedGst) {
            (totals.groups || []).forEach((group) => {
                if (!(group.tax > 0)) return;
                if (totals.gstType === 'igst') {
                    rows.push({ label: 'IGST (' + group.rate + '%)', value: group.igst });
                } else {
                    rows.push({ label: 'CGST (' + (group.rate / 2) + '%)', value: group.cgst });
                    rows.push({ label: 'SGST (' + (group.rate / 2) + '%)', value: group.sgst });
                }
            });
        } else if (totals.gstType === 'igst') {
            rows.push({ label: 'IGST (' + totals.gstRate + '%)', value: totals.igst });
        } else {
            rows.push({ label: 'CGST (' + (totals.gstRate / 2) + '%)', value: totals.cgst });
            rows.push({ label: 'SGST (' + (totals.gstRate / 2) + '%)', value: totals.sgst });
        }
        return rows;
    }

    function invoiceApplyGstScope(scope, skipRows) {
        const next = scope === 'item' ? 'item' : 'bill';
        invoiceSetSegment('inv-gst-scope', 'scope', next);
        const form = invoiceEl('invoice-form');
        if (form) form.classList.toggle('inv-per-item', next === 'item');
        if (next === 'item' && !skipRows) {
            const rateInput = invoiceEl('inv-gst-rate');
            const fallback = rateInput && String(rateInput.value).trim() !== ''
                ? Number(String(rateInput.value).replace(/,/g, ''))
                : 18;
            const rows = document.querySelectorAll('#inv-items .inv-item');
            Array.prototype.forEach.call(rows, (row) => {
                const select = row.querySelector('[data-inv-gst]');
                if (select && select.dataset.custom !== '1') {
                    invoiceSetItemGstValue(select, Number.isFinite(fallback) ? fallback : 18);
                }
            });
        }
        if (!skipRows) invoiceUpdateLive();
    }

    function invoiceFormValues() {
        const valueOf = (id) => {
            const el = invoiceEl(id);
            return el ? el.value : '';
        };
        const gstModeBtn = document.querySelector('#inv-gst-mode .on');
        const gstTypeBtn = document.querySelector('#inv-gst-type .on');
        const roundToggle = invoiceEl('inv-round-toggle');
        return {
            number: invoiceReadNumberInput(),
            date: valueOf('inv-date'),
            business: {
                name: valueOf('inv-biz-name'),
                phone: valueOf('inv-biz-phone'),
                address: valueOf('inv-biz-address'),
                gstin: valueOf('inv-biz-gstin'),
                upi: valueOf('inv-biz-upi'),
                logo: invoiceLogoData
            },
            customer: {
                name: valueOf('inv-customer'),
                phone: valueOf('inv-customer-phone'),
                address: valueOf('inv-customer-address'),
                gstin: valueOf('inv-customer-gstin')
            },
            items: invoiceCollectItems(),
            gstRate: valueOf('inv-gst-rate'),
            gstScope: invoiceGstScope(),
            gstMode: gstModeBtn ? gstModeBtn.dataset.mode : 'exclusive',
            gstType: gstTypeBtn ? gstTypeBtn.dataset.type : 'cgst_sgst',
            discount: valueOf('inv-discount'),
            roundOff: !!(roundToggle && roundToggle.getAttribute('aria-checked') === 'true'),
            notes: valueOf('inv-notes')
        };
    }

    function invoiceCollectItems() {
        const rows = document.querySelectorAll('#inv-items .inv-item');
        const items = [];
        Array.prototype.forEach.call(rows, (row) => {
            const desc = row.querySelector('[data-inv-desc]');
            const qty = row.querySelector('[data-inv-qty]');
            const rate = row.querySelector('[data-inv-rate]');
            const gst = row.querySelector('[data-inv-gst]');
            items.push({
                desc: desc ? desc.value : '',
                qty: qty ? qty.value : '',
                rate: rate ? rate.value : '',
                gstRate: gst ? gst.value : ''
            });
        });
        return items;
    }

    function invoiceAppendItem(item, box) {
        const billRateInput = invoiceEl('inv-gst-rate');
        const billRate = billRateInput && String(billRateInput.value).trim() !== ''
            ? billRateInput.value
            : '18';
        const itemRate = item && item.gstRate != null && item.gstRate !== ''
            ? item.gstRate
            : billRate;
        const row = document.createElement('div');
        row.className = 'inv-item';
        row.innerHTML =
            `<div class="inv-item-top">` +
                `<input type="text" data-inv-desc maxlength="120" autocomplete="off">` +
                `<button type="button" class="inv-item-del" data-inv-del aria-label="${escapeHtml(L('Remove item', 'आइटम हटाएं'))}"><i class="bi bi-x-lg"></i></button>` +
            `</div>` +
            `<div class="inv-item-fields">` +
                `<label><span>${escapeHtml(L('Qty', 'मात्रा'))}</span><input type="text" inputmode="decimal" data-inv-qty autocomplete="off"></label>` +
                `<label><span>${escapeHtml(L('Rate', 'दर'))} \u20B9</span><input type="text" inputmode="decimal" data-inv-rate autocomplete="off" placeholder="0"></label>` +
                `<div class="inv-item-amount"><span>${escapeHtml(L('Amount', 'रकम'))}</span><b>\u20B90.00</b></div>` +
            `</div>` +
            `<div class="inv-item-gst-row">` +
                `<label class="inv-item-gst"><span>${escapeHtml(L('GST %', 'GST %'))}</span><select data-inv-gst>${invoiceGstOptions(itemRate)}</select></label>` +
                `<small>${escapeHtml(L('Tax rate on this item', 'इस आइटम पर टैक्स दर'))}</small>` +
            `</div>`;
        const desc = row.querySelector('[data-inv-desc]');
        const qty = row.querySelector('[data-inv-qty]');
        const rate = row.querySelector('[data-inv-rate]');
        const gst = row.querySelector('[data-inv-gst]');
        if (desc) {
            desc.value = item && item.desc ? item.desc : '';
            desc.placeholder = L('Item name', 'आइटम का नाम');
        }
        if (qty) qty.value = item && item.qty != null && item.qty !== '' ? item.qty : '1';
        if (rate) rate.value = item && item.rate != null && item.rate !== '' ? item.rate : '';
        if (gst) {
            invoiceSetItemGstValue(gst, itemRate);
            // A stored per-item rate is a deliberate choice only when the
            // invoice itself is in per-item mode. Whole-bill invoices keep
            // following the bill rate when switched to per-item mode.
            if (invoiceGstScope() === 'item' &&
                item && item.gstRate != null && item.gstRate !== '') {
                gst.dataset.custom = '1';
            }
        }
        box.appendChild(row);
    }

    function invoiceRenderItems(items) {
        const box = invoiceEl('inv-items');
        if (!box) return;
        const form = invoiceEl('invoice-form');
        if (form) form.classList.toggle('inv-per-item', invoiceGstScope() === 'item');
        box.innerHTML = '';
        const list = Array.isArray(items) && items.length ? items : [{ desc: '', qty: 1, rate: '' }];
        list.forEach((item) => invoiceAppendItem(item, box));
        invoiceRefreshItemAmounts();
        invoiceUpdateLive();
    }

    function invoiceRefreshItemAmounts() {
        const core = invoiceCore();
        const rows = document.querySelectorAll('#inv-items .inv-item');
        Array.prototype.forEach.call(rows, (row) => {
            const qty = Number(String(row.querySelector('[data-inv-qty]').value || '').replace(/,/g, ''));
            const rate = Number(String(row.querySelector('[data-inv-rate]').value || '').replace(/,/g, ''));
            const amount = Number.isFinite(qty) && Number.isFinite(rate) ? core.round2(qty * rate) : 0;
            const out = row.querySelector('.inv-item-amount b');
            if (out) out.textContent = invoiceMoney(amount);
        });
    }

    function invoiceCalculateDraft() {
        const core = invoiceCore();
        if (!core) return null;
        const raw = invoiceFormValues();
        if (!raw.date) raw.date = core.todayIso();
        const invoice = core.normalizeInvoice(raw);
        const totals = core.calculateInvoice(raw);
        return { invoice, totals };
    }

    function invoiceUpdateLive() {
        const live = invoiceEl('invoice-live-totals');
        if (!live) return;
        const core = invoiceCore();
        const parsed = invoiceCalculateDraft();
        if (!core || !parsed || !parsed.totals || parsed.totals.error) {
            live.innerHTML = `<div class="inv-live-empty">${escapeHtml(L('Add an item to see the bill total', 'बिल टोटल देखने के लिए आइटम जोड़ें'))}</div>`;
            return;
        }
        const t = parsed.totals;
        let html =
            `<div class="inv-live-item"><span>${escapeHtml(L('Subtotal', 'सबटोटल'))}</span><b>${escapeHtml(invoiceMoney(t.subtotal))}</b></div>`;
        if (t.discount > 0) {
            html += `<div class="inv-live-item"><span>${escapeHtml(L('Discount', 'छूट'))}</span><b>- ${escapeHtml(invoiceMoney(t.discount))}</b></div>`;
        }
        if (t.tax > 0) {
            if (t.mixedGst) {
                (t.groups || []).forEach((group) => {
                    if (!(group.tax > 0)) return;
                    const label = t.gstType === 'igst' ? 'IGST' : 'GST';
                    html += `<div class="inv-live-item"><span>${label} ${escapeHtml(String(group.rate))}%</span><b>${escapeHtml(invoiceMoney(group.tax))}</b></div>`;
                });
            } else {
                const label = t.gstType === 'igst' ? 'IGST' : 'GST';
                html += `<div class="inv-live-item"><span>${label} ${escapeHtml(String(t.gstRate))}%</span><b>${escapeHtml(invoiceMoney(t.tax))}</b></div>`;
            }
        }
        if (t.roundOff !== 0) {
            html += `<div class="inv-live-item"><span>${escapeHtml(L('Round off', 'राउंड ऑफ'))}</span><b>${t.roundOff > 0 ? '+' : ''}${escapeHtml(invoiceMoney(t.roundOff))}</b></div>`;
        }
        html += `<div class="inv-live-item total"><span>${escapeHtml(L('Total', 'कुल'))}</span><b>${escapeHtml(invoiceMoney(t.total))}</b></div>`;
        live.innerHTML = html;
    }

    function invoiceSyncRateChip() {
        const input = invoiceEl('inv-gst-rate');
        if (!input) return;
        const rate = Number(String(input.value || '').replace(/,/g, ''));
        const chips = document.querySelectorAll('#inv-gst-rates .inv-chip');
        Array.prototype.forEach.call(chips, (chip) => {
            chip.classList.toggle('on', Number(chip.dataset.rate) === rate);
        });
    }

    function invoiceSetSegment(containerId, dataKey, value) {
        const box = invoiceEl(containerId);
        if (!box) return;
        const buttons = box.querySelectorAll('button[data-' + dataKey + ']');
        Array.prototype.forEach.call(buttons, (btn) => {
            const on = btn.dataset[dataKey] === value;
            btn.classList.toggle('on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    function invoiceRoundButtonSync() {
        const toggle = invoiceEl('inv-round-toggle');
        if (!toggle) return;
        const on = toggle.getAttribute('aria-checked') === 'true';
        toggle.classList.toggle('on', on);
        const pill = toggle.querySelector('.toggle-pill');
        if (pill) pill.classList.toggle('on', on);
    }

    function invoiceBuildQr(invoice, amount) {
        const core = invoiceCore();
        if (!core || !invoice) return '';
        const uri = core.upiUri(invoice, amount);
        if (!uri || typeof qrcode === 'undefined') return '';
        try {
            const qr = qrcode(0, 'M');
            qr.addData(uri);
            qr.make();
            return qr.createDataURL(5, 8);
        } catch (e) {
            return '';
        }
    }

    function invoicePaidSync() {
        const paidBtn = invoiceEl('inv-paid');
        if (paidBtn) {
            paidBtn.disabled = invoicePaid;
            paidBtn.innerHTML = invoicePaid
                ? `<i class="bi bi-check2-circle"></i> ${escapeHtml(L('Paid', 'भुगतान हो गया'))}`
                : `<i class="bi bi-check2-circle"></i> ${escapeHtml(L('Mark as Paid', 'भुगतान हुआ'))}`;
        }
        const saveBtn = invoiceEl('inv-save');
        if (saveBtn) {
            saveBtn.innerHTML = invoiceSavedId
                ? `<i class="bi bi-pencil-square"></i> ${escapeHtml(L('Update Bill', 'बिल अपडेट करें'))}`
                : `<i class="bi bi-bookmark-plus-fill"></i> ${escapeHtml(L('Save Bill', 'बिल सेव करें'))}`;
        }
    }

    function invoiceRenderPaper() {
        const paper = invoiceEl('invoice-paper');
        const result = invoiceEl('invoice-result');
        if (!paper || !result || !invoiceCurrent || !invoiceTotals || invoiceTotals.error) return;
        const core = invoiceCore();
        const inv = invoiceCurrent;
        const t = invoiceTotals;
        const business = inv.business || {};
        const customer = inv.customer || {};
        const businessName = business.name || L('Your Business', 'आपका व्यवसाय');
        const docTitle = t.tax > 0 ? L('TAX INVOICE', 'जीएसटी बिल') : L('INVOICE', 'बिल');
        const customerName = customer.name || L('Walk-in customer', 'ग्राहक');
        const logo = business.logo
            ? `<img class="inv-brand-logo" src="${escapeHtml(business.logo)}" alt="">`
            : '';
        const qr = invoiceBuildQr(inv, t.total);
        const qrHtml = qr
            ? `<div class="inv-qr"><img src="${escapeHtml(qr)}" alt="${escapeHtml(L('UPI payment QR', 'UPI भुगतान QR'))}"><small>${escapeHtml(L('Scan to pay', 'भुगतान के लिए स्कैन करें'))}</small><span>${escapeHtml(business.upi || '')}</span></div>`
            : `<div class="inv-qr"><div class="inv-qr-empty">${escapeHtml(L('Add a UPI ID to show the payment QR', 'भुगतान QR के लिए UPI ID जोड़ें'))}</div></div>`;

        const itemRows = t.items.map((line) =>
            `<tr>
                <td>${escapeHtml(line.desc)}${inv.gstScope === 'item'
                    ? `<small class="inv-line-gst">GST ${escapeHtml(String(line.gstRate))}%</small>`
                    : ''}</td>
                <td class="num">${escapeHtml(String(line.qty))}</td>
                <td class="num">${escapeHtml(core.money(line.rate))}</td>
                <td class="num">${escapeHtml(core.money(line.amount))}</td>
            </tr>`
        ).join('');

        const totalRows = [];
        totalRows.push(`<div class="inv-total-row"><span>${escapeHtml(L('Subtotal', 'सबटोटल'))}</span><b>${escapeHtml(core.money(t.subtotal))}</b></div>`);
        if (t.discount > 0) {
            totalRows.push(`<div class="inv-total-row"><span>${escapeHtml(L('Discount', 'छूट'))}</span><b>- ${escapeHtml(core.money(t.discount))}</b></div>`);
        }
        invoiceTaxRows(t).forEach((row) => {
            totalRows.push(`<div class="inv-total-row"><span>${escapeHtml(row.label)}</span><b>${escapeHtml(core.money(row.value))}</b></div>`);
        });
        if (t.roundOff !== 0) {
            totalRows.push(`<div class="inv-total-row"><span>${escapeHtml(L('Round off', 'राउंड ऑफ'))}</span><b>${t.roundOff > 0 ? '+' : ''}${escapeHtml(core.money(t.roundOff))}</b></div>`);
        }
        totalRows.push(`<div class="inv-total-row grand"><span>${escapeHtml(L('Total', 'कुल'))}</span><b>${escapeHtml(core.money(t.total))}</b></div>`);

        const businessMeta = [business.address, business.phone, business.gstin ? 'GSTIN: ' + business.gstin : '']
            .filter(Boolean).map(escapeHtml).join(' · ');
        const customerMeta = [customer.phone, customer.address, customer.gstin ? 'GSTIN: ' + customer.gstin : '']
            .filter(Boolean).map(escapeHtml).join(' · ');

        paper.innerHTML =
            `<div class="inv-paper-head">
                <div class="inv-brand">
                    ${logo}
                    <div class="inv-brand-copy">
                        <h3>${escapeHtml(businessName)}</h3>
                        ${businessMeta ? `<p>${businessMeta}</p>` : ''}
                    </div>
                </div>
                <div class="inv-doc">
                    <span class="inv-doc-title">${escapeHtml(docTitle)}</span>
                    <b>${escapeHtml(inv.number || '')}</b>
                    <small>${escapeHtml(invoiceDateDisplay(inv.date) || L('No date', 'तारीख नहीं'))}</small>
                </div>
            </div>
            <div class="inv-billto">
                <div>
                    <small>${escapeHtml(L('Bill to', 'ग्राहक'))}</small>
                    <b>${escapeHtml(customerName)}</b>
                    ${customerMeta ? `<p>${customerMeta}</p>` : ''}
                </div>
                ${invoicePaid
                    ? `<span class="inv-paid-stamp">${escapeHtml(L('PAID', 'भुगतान'))}</span>`
                    : `<span class="inv-unpaid-stamp">${escapeHtml(L('PAYMENT DUE', 'बाकी'))}</span>`}
            </div>
            <table class="inv-table">
                <thead><tr>
                    <th class="inv-col-desc">${escapeHtml(L('Item', 'आइटम'))}</th>
                    <th class="inv-col-qty num">${escapeHtml(L('Qty', 'मात्रा'))}</th>
                    <th class="inv-col-rate num">${escapeHtml(L('Rate', 'दर'))}</th>
                    <th class="inv-col-amt num">${escapeHtml(L('Amount', 'रकम'))}</th>
                </tr></thead>
                <tbody>${itemRows || `<tr class="inv-empty-row"><td colspan="4">${escapeHtml(L('No items', 'कोई आइटम नहीं'))}</td></tr>`}</tbody>
            </table>
            <div class="inv-bottom">
                ${qrHtml}
                <div class="inv-totals">${totalRows.join('')}</div>
            </div>
            ${inv.notes ? `<div class="inv-notes">${escapeHtml(inv.notes)}</div>` : ''}
            <div class="inv-paper-foot">${escapeHtml(L('Computer-generated invoice · Thank you!', 'कंप्यूटर से बना बिल · धन्यवाद!'))}</div>`;

        result.classList.remove('hidden');
        invoicePaidSync();
    }

    function invoiceGenerate() {
        const core = invoiceCore();
        const numberInput = invoiceEl('inv-number');
        if (numberInput && !numberInput.value.trim()) {
            invoiceAutoNumber = invoiceNumberForToday();
            numberInput.value = invoiceAutoNumber;
        }
        const parsed = invoiceCalculateDraft();
        if (!core || !parsed || !parsed.invoice) {
            showAppToast(L('Invoice tools are not ready yet', 'बिल टूल अभी तैयार नहीं है'));
            return;
        }
        if (parsed.totals.error) {
            showAppToast(L('Add at least one item with quantity and rate',
                'कम से कम एक आइटम मात्रा और दर के साथ जोड़ें'));
            return;
        }
        invoiceCurrent = parsed.invoice;
        invoiceTotals = parsed.totals;
        let savedItem = null;
        if (invoiceSavedId) {
            savedItem = savedItems.find((item) => item.id === invoiceSavedId) || null;
        }
        invoicePaid = !!(savedItem && savedItem.clearedAt != null);
        invoiceRenderPaper();
        invoiceSyncRateChip();
        invoiceUpdateLive();
        recordNavUsage('Invoice');
        vibrate(10);
        const result = invoiceEl('invoice-result');
        if (result) {
            setTimeout(() => {
                try { result.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
            }, 80);
        }
    }

    // Keep the generated bill in sync when the merchant edits a field after
    // pressing Generate (Save / PDF / Image / Share should never use stale data).
    function invoiceSyncFormDraft() {
        const parsed = invoiceCalculateDraft();
        if (!parsed || !parsed.invoice || !parsed.totals || parsed.totals.error) {
            showAppToast(L('Add at least one item with quantity and rate',
                'कम से कम एक आइटम मात्रा और दर के साथ जोड़ें'));
            return false;
        }
        invoiceCurrent = parsed.invoice;
        invoiceTotals = parsed.totals;
        invoiceRenderPaper();
        return true;
    }

    function invoiceProfileFromForm() {
        return {
            name: (invoiceEl('inv-biz-name') || {}).value || '',
            phone: (invoiceEl('inv-biz-phone') || {}).value || '',
            address: (invoiceEl('inv-biz-address') || {}).value || '',
            gstin: (invoiceEl('inv-biz-gstin') || {}).value || '',
            upi: (invoiceEl('inv-biz-upi') || {}).value || '',
            logo: invoiceLogoData
        };
    }

    function invoiceApplyLogo(dataUrl, previewOnly) {
        invoiceLogoData = dataUrl || '';
        const preview = invoiceEl('inv-logo-preview');
        const remove = invoiceEl('inv-logo-remove');
        if (preview) {
            preview.innerHTML = invoiceLogoData
                ? `<img src="${escapeHtml(invoiceLogoData)}" alt="">`
                : '<i class="bi bi-image"></i>';
        }
        if (remove) remove.classList.toggle('hidden', !invoiceLogoData);
        if (!previewOnly && invoiceCurrent) {
            invoiceCurrent.business = invoiceCurrent.business || {};
            invoiceCurrent.business.logo = invoiceLogoData;
        }
    }

    function invoiceApplyProfile(profile) {
        if (!profile) return;
        const set = (id, value) => {
            const el = invoiceEl(id);
            if (el) el.value = value == null ? '' : value;
        };
        set('inv-biz-name', profile.name);
        set('inv-biz-phone', profile.phone);
        set('inv-biz-address', profile.address);
        set('inv-biz-gstin', profile.gstin);
        set('inv-biz-upi', profile.upi);
        invoiceApplyLogo(profile.logo || '', true);
    }

    function invoicePrefillFromSaved() {
        if (!invoiceEl('invoice-form')) return;
        const latest = savedItems
            .filter((item) => item && item.kind === 'invoice' && item.invoice)
            .sort((a, b) => (b.updatedAt || b.savedAt || 0) - (a.updatedAt || a.savedAt || 0))[0];
        if (latest && latest.invoice && latest.invoice.business) {
            const nameInput = invoiceEl('inv-biz-name');
            if (!nameInput || !nameInput.value.trim()) {
                invoiceApplyProfile(latest.invoice.business);
            }
            if (latest.invoice.gstRate >= 0 && invoiceEl('inv-gst-rate') &&
                !invoiceEl('inv-gst-rate').value.trim()) {
                invoiceEl('inv-gst-rate').value = String(latest.invoice.gstRate);
            }
            invoiceSyncRateChip();
        }
        const numberInput = invoiceEl('inv-number');
        if (numberInput && (!numberInput.value.trim() || numberInput.value === invoiceAutoNumber)) {
            invoiceAutoNumber = invoiceNumberForToday();
            numberInput.value = invoiceAutoNumber;
        }
    }

    async function invoiceSaveCurrent(options) {
        const opts = options || {};
        if (!invoiceCurrent || !invoiceTotals || invoiceTotals.error) {
            if (!opts.silent) showAppToast(L('Generate the bill first', 'पहले बिल बनाएं'));
            return null;
        }
        if (!invoiceSyncFormDraft()) return null;
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'सेव डेटा लॉक है — पहले नई शुरुआत करें'));
            return null;
        }
        const inv = invoiceCurrent;
        const now = Date.now();
        let item = invoiceSavedId
            ? savedItems.find((entry) => entry.id === invoiceSavedId) || null
            : null;
        const isNew = !item;
        if (!item) {
            item = {
                id: nextSavedId(),
                kind: 'invoice',
                invoice: null,
                title: '',
                expr: '',
                result: 0,
                desc: '',
                reminder: '',
                tags: [],
                folder: '',
                party: '',
                pinned: false,
                savedAt: now,
                updatedAt: now,
                clearedAt: null
            };
        }
        const count = inv.items.length;
        item.kind = 'invoice';
        item.invoice = inv;
        item.title = ('Bill ' + (inv.number || '') + (inv.customer.name ? ' · ' + inv.customer.name : '')).slice(0, 80);
        item.expr = 'GST ' + (invoiceTotals ? invoiceRateLabel(invoiceTotals) : inv.gstRate) + '% · ' +
            count + (count === 1 ? ' item' : ' items');
        item.result = invoiceTotals.total;
        item.desc = inv.customer.name ? 'Bill to ' + inv.customer.name : '';
        item.party = inv.customer.name || '';
        item.updatedAt = now;
        if (invoicePaid && item.clearedAt == null) item.clearedAt = now;
        if (isNew) savedItems.push(item);
        const saved = await persistSavedNow();
        if (!saved) {
            if (isNew) {
                const index = savedItems.indexOf(item);
                if (index !== -1) savedItems.splice(index, 1);
            }
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return null;
        }
        invoiceSavedId = item.id;
        invoiceAutoNumber = invoiceNumberForToday();
        renderSavedLists();
        updateSavedCounts();
        invoicePaidSync();
        if (!opts.silent) {
            showAppToast(
                L(isNew ? 'Bill saved' : 'Bill updated', isNew ? 'बिल सेव हो गया' : 'बिल अपडेट हो गया'),
                L('View', 'देखें'),
                () => openSavedPage('saved-page')
            );
        }
        return item;
    }

    async function invoiceMarkPaid() {
        if (!invoiceCurrent || !invoiceTotals || invoiceTotals.error) {
            showAppToast(L('Generate the bill first', 'पहले बिल बनाएं'));
            return;
        }
        if (invoicePaid) {
            showAppToast(L('This bill is already marked paid', 'यह बिल पहले ही भुगतान हो चुका है'));
            return;
        }
        let item = invoiceSavedId
            ? savedItems.find((entry) => entry.id === invoiceSavedId) || null
            : null;
        if (!item) item = await invoiceSaveCurrent({ silent: true });
        if (!item) return;
        item.clearedAt = Date.now();
        item.updatedAt = item.clearedAt;
        const saved = await persistSavedNow();
        if (!saved) {
            item.clearedAt = null;
            showAppToast(L('Could not update the bill', 'बिल अपडेट नहीं हो सका'));
            return;
        }
        invoicePaid = true;
        invoiceRenderPaper();
        renderSavedLists();
        updateSavedCounts();
        showAppToast(
            L('Payment received — moved to Bill Clear', 'भुगतान मिला — बिल क्लियर में भेजा'),
            L('Undo', 'अनडू'),
            async () => {
                item.clearedAt = null;
                item.updatedAt = Date.now();
                if (invoiceSavedId === item.id) invoicePaid = invoiceCurrent ? false : invoicePaid;
                await persistSavedNow();
                renderSavedLists();
                updateSavedCounts();
                if (invoiceSavedId === item.id && invoiceCurrent) invoiceRenderPaper();
                showAppToast(L('Moved back to Saved', 'सेव में वापस'));
            }
        );
    }

    function invoiceShareText(inv, totals) {
        const core = invoiceCore();
        if (!core || !inv || !totals || totals.error) return;
        const text = core.invoiceText(inv, totals, uiLang);
        if (!text) return;
        const title = 'Bill ' + (inv.number || '');
        const cap = window.Capacitor;
        const capShare = cap && cap.Plugins && cap.Plugins.Share;
        (async () => {
            try {
                if (capShare && capShare.share) {
                    await capShare.share({ title, text });
                    return;
                }
                if (navigator.share) {
                    await navigator.share({ title, text });
                    return;
                }
                await copyTextSecurely(text, L('Bill copied', 'बिल कॉपी हो गया'));
            } catch (e) {
                const msg = String((e && e.message) || '');
                if (/abort|cancel/i.test(msg)) return;
                copyTextSecurely(text, L('Bill copied', 'बिल कॉपी हो गया'));
            }
        })();
    }

    function invoiceFileName(number, extension) {
        const safe = String(number || 'bill')
            .replace(/[^A-Za-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48) || 'bill';
        return 'invoice-' + safe + '.' + extension;
    }

    async function invoiceShareFile(filename, base64, mime, title) {
        const cap = window.Capacitor;
        const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        const share = cap && cap.Plugins && cap.Plugins.Share;
        let written = false;
        try {
            if (fs && fs.writeFile && share && share.share) {
                const result = await fs.writeFile({
                    path: filename,
                    data: base64,
                    directory: 'CACHE'
                });
                written = true;
                await share.share({ title, files: [result.uri] });
                return;
            }
            const link = document.createElement('a');
            link.href = 'data:' + mime + ';base64,' + base64;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            showAppToast(L('File downloaded', 'फाइल डाउनलोड हो गई'));
        } catch (e) {
            const msg = String((e && e.message) || '');
            if (!/abort|cancel/i.test(msg)) {
                showAppToast(L('Could not share the file', 'फाइल शेयर नहीं हो सकी'));
            }
        } finally {
            if (written) {
                try { await fs.deleteFile({ path: filename, directory: 'CACHE' }); } catch (e) {}
            }
        }
    }

    function invoiceDocMoney(value) {
        const n = Number(value || 0);
        return 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function invoiceLogoImageType(dataUrl) {
        return /^data:image\/png/i.test(String(dataUrl || '')) ? 'PNG' : 'JPEG';
    }

    async function invoiceSharePdf(inv, totals) {
        if (!inv || !totals || totals.error) {
            showAppToast(L('Generate the bill first', 'पहले बिल बनाएं'));
            return;
        }
        if (typeof window.jspdf === 'undefined' && typeof jspdf === 'undefined') {
            try {
                await loadVendor('jspdf');
            } catch (e) {
                showAppToast(L('PDF library could not be loaded', 'PDF लाइब्रेरी लोड नहीं हो सकी'));
                return;
            }
        }
        const lib = window.jspdf || (typeof jspdf !== 'undefined' ? jspdf : null);
        if (!lib || !lib.jsPDF) {
            showAppToast(L('PDF library could not be loaded', 'PDF लाइब्रेरी लोड नहीं हो सकी'));
            return;
        }
        try {
            const doc = new lib.jsPDF({ unit: 'mm', format: 'a4' });
            const M = 14;
            const PW = 210;
            const PH = doc.internal.pageSize.height;
            const copper = [169, 112, 63];
            const dark = [90, 59, 34];
            const green = [47, 125, 91];
            const muted = [124, 100, 78];
            const lineColor = [224, 205, 182];
            const paper = [255, 253, 247];

            doc.setFillColor(paper[0], paper[1], paper[2]);
            doc.rect(0, 0, PW, PH, 'F');
            doc.setFillColor(dark[0], dark[1], dark[2]);
            doc.rect(0, 0, PW, 42, 'F');
            doc.setFillColor(copper[0], copper[1], copper[2]);
            doc.rect(0, 42, PW, 2.5, 'F');

            const business = inv.business || {};
            const customer = inv.customer || {};
            const businessName = business.name || 'Your Business';
            const logo = business.logo || '';
            let brandX = M;
            if (logo) {
                try {
                    doc.addImage(logo, invoiceLogoImageType(logo), M, 10, 22, 22);
                    brandX = M + 27;
                } catch (e) { brandX = M; }
            } else {
                doc.setFillColor(255, 248, 236);
                doc.roundedRect(M, 10, 22, 22, 4, 4, 'F');
                doc.setTextColor(dark[0], dark[1], dark[2]);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(15);
                doc.text(String(businessName).slice(0, 1).toUpperCase(), M + 11, 25, { align: 'center' });
                brandX = M + 27;
            }

            doc.setTextColor(255, 248, 236);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(15);
            doc.text(String(businessName).slice(0, 40), brandX, 18);
            const meta = [business.address, business.phone, business.gstin ? 'GSTIN: ' + business.gstin : '']
                .filter(Boolean).join('  ·  ');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(236, 220, 200);
            if (meta) {
                const metaLines = doc.splitTextToSize(meta, PW - brandX - M - 38).slice(0, 3);
                metaLines.forEach((line, index) => doc.text(line, brandX, 24 + index * 3.6));
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(14);
            doc.setTextColor(242, 211, 164);
            doc.text(totals.tax > 0 ? 'TAX INVOICE' : 'INVOICE', PW - M, 16, { align: 'right' });
            doc.setFontSize(8);
            doc.setTextColor(255, 248, 236);
            doc.text('No: ' + (inv.number || '-'), PW - M, 23, { align: 'right' });
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.text('Date: ' + (invoiceDateDisplay(inv.date) || '-'), PW - M, 28, { align: 'right' });
            if (invoicePaid) {
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(126, 219, 174);
                doc.text('PAID', PW - M, 36, { align: 'right' });
            }

            let y = 52;
            doc.setFillColor(252, 247, 238);
            doc.setDrawColor(lineColor[0], lineColor[1], lineColor[2]);
            doc.roundedRect(M, y, 106, 27, 3, 3, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.5);
            doc.setTextColor(copper[0], copper[1], copper[2]);
            doc.text('BILL TO', M + 5, y + 6.5);
            doc.setFontSize(10.5);
            doc.setTextColor(dark[0], dark[1], dark[2]);
            doc.text(String(customer.name || 'Walk-in customer').slice(0, 40), M + 5, y + 13);
            const customerMeta = [customer.phone, customer.address, customer.gstin ? 'GSTIN: ' + customer.gstin : '']
                .filter(Boolean).join('  ·  ');
            if (customerMeta) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7);
                doc.setTextColor(muted[0], muted[1], muted[2]);
                const lines = doc.splitTextToSize(customerMeta, 96).slice(0, 2);
                lines.forEach((line, index) => doc.text(line, M + 5, y + 18 + index * 3.4));
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.5);
            doc.setTextColor(copper[0], copper[1], copper[2]);
            doc.text('BILL DATE', PW - M - 58, y + 6.5);
            doc.setFontSize(9);
            doc.setTextColor(dark[0], dark[1], dark[2]);
            doc.text(invoiceDateDisplay(inv.date) || '-', PW - M, y + 7, { align: 'right' });
            if (inv.dueDate) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7);
                doc.setTextColor(muted[0], muted[1], muted[2]);
                doc.text('Due: ' + invoiceDateDisplay(inv.dueDate), PW - M, y + 12, { align: 'right' });
            }
            y += 34;

            const descWidth = 98;
            const colQty = 128;
            const colRate = 158;
            const colAmount = PW - M;
            const tableHead = () => {
                doc.setFillColor(copper[0], copper[1], copper[2]);
                doc.rect(M, y, PW - M * 2, 8.5, 'F');
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7);
                doc.setTextColor(255, 248, 236);
                doc.text('ITEM', M + 3, y + 5.8);
                doc.text('QTY', colQty, y + 5.8, { align: 'right' });
                doc.text('RATE', colRate, y + 5.8, { align: 'right' });
                doc.text('AMOUNT', colAmount, y + 5.8, { align: 'right' });
                y += 8.5;
            };
            tableHead();

            totals.items.forEach((line, index) => {
                const descLines = doc.splitTextToSize(String(line.desc || 'Item'), descWidth);
                const itemGst = inv.gstScope === 'item' ? 'GST ' + line.gstRate + '%' : '';
                const rowHeight = Math.max(8.5, descLines.length * 3.8 + 4.5 + (itemGst ? 3.2 : 0));
                if (y + rowHeight > 252) {
                    doc.addPage();
                    doc.setFillColor(paper[0], paper[1], paper[2]);
                    doc.rect(0, 0, PW, PH, 'F');
                    y = 18;
                    tableHead();
                }
                if (index % 2 === 1) {
                    doc.setFillColor(250, 245, 235);
                    doc.rect(M, y, PW - M * 2, rowHeight, 'F');
                }
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(dark[0], dark[1], dark[2]);
                descLines.forEach((textLine, li) => {
                    doc.text(textLine, M + 3, y + 5.4 + li * 3.8);
                });
                if (itemGst) {
                    doc.setFontSize(6.3);
                    doc.setTextColor(muted[0], muted[1], muted[2]);
                    doc.text(itemGst, M + 3, y + 5.4 + descLines.length * 3.8);
                    doc.setFontSize(8);
                }
                doc.setTextColor(muted[0], muted[1], muted[2]);
                doc.text(String(line.qty), colQty, y + 5.4, { align: 'right' });
                doc.text(invoiceDocMoney(line.rate), colRate, y + 5.4, { align: 'right' });
                doc.setTextColor(dark[0], dark[1], dark[2]);
                doc.text(invoiceDocMoney(line.amount), colAmount, y + 5.4, { align: 'right' });
                y += rowHeight;
            });
            doc.setDrawColor(lineColor[0], lineColor[1], lineColor[2]);
            doc.setLineWidth(0.3);
            doc.line(M, y, PW - M, y);
            y += 7;

            if (y > 215) {
                doc.addPage();
                doc.setFillColor(paper[0], paper[1], paper[2]);
                doc.rect(0, 0, PW, PH, 'F');
                y = 20;
            }

            const qr = invoiceBuildQr(inv, totals.total);
            const qrTop = y;
            if (qr) {
                try {
                    // qrcode-generator returns a GIF data URL; jsPDF decodes
                    // GIF87a/89a itself, but the format hint must match.
                    doc.addImage(qr, /^data:image\/gif/i.test(qr) ? 'GIF' : 'PNG', M, y, 33, 33);
                } catch (e) {}
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(6.5);
                doc.setTextColor(green[0], green[1], green[2]);
                doc.text('SCAN TO PAY', M, y + 38);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(6.5);
                doc.setTextColor(muted[0], muted[1], muted[2]);
                doc.text(String(business.upi || ''), M, y + 42);
            }

            const tx = 112;
            let ty = y;
            const totalLine = (label, value, bold) => {
                doc.setFont('helvetica', bold ? 'bold' : 'normal');
                doc.setFontSize(bold ? 9 : 8);
                doc.setTextColor(bold ? dark[0] : muted[0], bold ? dark[1] : muted[1], bold ? dark[2] : muted[2]);
                doc.text(label, tx, ty);
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(dark[0], dark[1], dark[2]);
                doc.text(value, PW - M, ty, { align: 'right' });
                ty += bold ? 6 : 5.2;
            };
            totalLine('Subtotal', invoiceDocMoney(totals.subtotal));
            if (totals.discount > 0) totalLine('Discount', '- ' + invoiceDocMoney(totals.discount));
            invoiceTaxRows(totals).forEach((row) => {
                totalLine(row.label, invoiceDocMoney(row.value));
            });
            if (totals.roundOff !== 0) {
                totalLine('Round off', (totals.roundOff > 0 ? '+ ' : '- ') + invoiceDocMoney(Math.abs(totals.roundOff)));
            }
            ty += 1.5;
            doc.setFillColor(dark[0], dark[1], dark[2]);
            doc.roundedRect(tx, ty - 5, PW - M - tx, 11, 2, 2, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(242, 211, 164);
            doc.text('TOTAL', tx + 3, ty + 2);
            doc.setFontSize(10);
            doc.setTextColor(255, 248, 236);
            doc.text(invoiceDocMoney(totals.total), PW - M - 3, ty + 2, { align: 'right' });
            ty += 11;

            y = Math.max(qrTop + (qr ? 44 : 0), ty) + 6;

            if (inv.notes) {
                if (y > 258) {
                    doc.addPage();
                    doc.setFillColor(paper[0], paper[1], paper[2]);
                    doc.rect(0, 0, PW, PH, 'F');
                    y = 20;
                }
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(6.5);
                doc.setTextColor(copper[0], copper[1], copper[2]);
                doc.text('NOTES', M, y);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.5);
                doc.setTextColor(muted[0], muted[1], muted[2]);
                const noteLines = doc.splitTextToSize(String(inv.notes), PW - M * 2);
                noteLines.forEach((textLine, index) => doc.text(textLine, M, y + 4 + index * 3.6));
                y += 4 + noteLines.length * 3.6;
            }

            const pageCount = doc.getNumberOfPages();
            for (let p = 1; p <= pageCount; p++) {
                doc.setPage(p);
                const footerY = doc.internal.pageSize.height - 12;
                doc.setDrawColor(lineColor[0], lineColor[1], lineColor[2]);
                doc.setLineWidth(0.3);
                doc.line(M, footerY - 3, PW - M, footerY - 3);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(6.5);
                doc.setTextColor(muted[0], muted[1], muted[2]);
                doc.text('Computer-generated invoice  ·  ' + businessName, M, footerY + 1);
                doc.text('Page ' + p + ' of ' + pageCount, PW - M, footerY + 1, { align: 'right' });
            }

            const dataUri = doc.output('datauristring');
            const base64 = dataUri.slice(dataUri.indexOf('base64,') + 7);
            await invoiceShareFile(
                invoiceFileName(inv.number, 'pdf'),
                base64,
                'application/pdf',
                'Bill ' + (inv.number || '')
            );
        } catch (e) {
            showAppToast(L('Could not create the PDF', 'PDF नहीं बन सका'));
        }
    }

    function invoiceLoadImage(src) {
        return new Promise((resolve) => {
            if (!src) { resolve(null); return; }
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    function invoiceCanvasWrap(ctx, text, maxWidth, maxLines) {
        const words = String(text == null ? '' : text).split(/\s+/).filter(Boolean);
        const lines = [];
        let current = '';
        words.forEach((word) => {
            const next = current ? current + ' ' + word : word;
            if (ctx.measureText(next).width <= maxWidth || !current) {
                current = next;
            } else {
                lines.push(current);
                current = word;
            }
        });
        if (current) lines.push(current);
        if (maxLines && lines.length > maxLines) {
            const trimmed = lines.slice(0, maxLines);
            trimmed[maxLines - 1] = trimmed[maxLines - 1].replace(/\s+$/, '') + '…';
            return trimmed;
        }
        return lines;
    }

    function invoiceCanvasRoundRect(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    async function invoiceCreateCanvas(inv, totals) {
        const W = 1080;
        const M = 64;
        const core = invoiceCore();
        const business = inv.business || {};
        const customer = inv.customer || {};
        const businessName = business.name || 'Your Business';
        const contentWidth = W - M * 2;
        const measure = document.createElement('canvas').getContext('2d');
        const sans = 'Manrope, "Segoe UI", sans-serif';
        const serif = 'Georgia, "Times New Roman", serif';

        measure.font = '600 26px ' + sans;
        const prepared = totals.items.map((line) => {
            measure.font = '600 26px ' + sans;
            const descLines = invoiceCanvasWrap(measure, line.desc || 'Item', 560, 4);
            const itemGst = inv.gstScope === 'item' ? 'GST ' + line.gstRate + '%' : '';
            return {
                line,
                descLines,
                itemGst,
                height: Math.max(62, descLines.length * 34 + 24 + (itemGst ? 26 : 0))
            };
        });
        const itemHeight = prepared.reduce((sum, row) => sum + row.height, 0);
        measure.font = '500 24px ' + sans;
        const noteLines = inv.notes ? invoiceCanvasWrap(measure, inv.notes, contentWidth - 40, 5) : [];
        const taxRows = invoiceTaxRows(totals);
        const totalsRows = 1 +
            (totals.discount > 0 ? 1 : 0) +
            taxRows.length +
            (totals.roundOff !== 0 ? 1 : 0);
        const qrBlockHeight = business.upi ? 330 : 0;
        const totalsHeight = totalsRows * 40 + 80;
        const bottomHeight = Math.max(qrBlockHeight, totalsHeight);
        const height = 300 + 150 + 60 + itemHeight + 40 + bottomHeight + (noteLines.length ? noteLines.length * 36 + 70 : 0) + 110;

        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = Math.ceil(height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFDF7';
        ctx.fillRect(0, 0, W, canvas.height);

        ctx.fillStyle = '#5A3B22';
        ctx.fillRect(0, 0, W, 210);
        ctx.fillStyle = '#A9703F';
        ctx.fillRect(0, 210, W, 8);

        const logo = await invoiceLoadImage(business.logo || '');
        let brandX = M;
        if (logo) {
            ctx.fillStyle = '#FFF8EC';
            invoiceCanvasRoundRect(ctx, M, 38, 118, 118, 18);
            ctx.fill();
            ctx.save();
            invoiceCanvasRoundRect(ctx, M + 6, 44, 106, 106, 14);
            ctx.clip();
            ctx.drawImage(logo, M + 6, 44, 106, 106);
            ctx.restore();
            brandX = M + 142;
        } else {
            ctx.fillStyle = '#FFF8EC';
            invoiceCanvasRoundRect(ctx, M, 38, 118, 118, 18);
            ctx.fill();
            ctx.fillStyle = '#5A3B22';
            ctx.font = '700 62px ' + serif;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(businessName).slice(0, 1).toUpperCase(), M + 59, 100);
            brandX = M + 142;
        }

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#FFF8EC';
        ctx.font = '700 48px ' + serif;
        const brandLines = invoiceCanvasWrap(ctx, businessName, 600, 2);
        brandLines.forEach((textLine, index) => ctx.fillText(textLine, brandX, 82 + index * 52));

        const meta = [business.address, business.phone, business.gstin ? 'GSTIN: ' + business.gstin : '']
            .filter(Boolean).join('  ·  ');
        if (meta) {
            ctx.fillStyle = '#EADCC8';
            ctx.font = '500 22px ' + sans;
            const metaLines = invoiceCanvasWrap(ctx, meta, 600, 3);
            metaLines.forEach((textLine, index) => ctx.fillText(textLine, brandX, 150 + index * 28));
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = '#F2D3A4';
        ctx.font = '700 30px ' + sans;
        ctx.fillText(totals.tax > 0 ? 'TAX INVOICE' : 'INVOICE', W - M, 66);
        ctx.fillStyle = '#FFF8EC';
        ctx.font = '600 26px ' + sans;
        ctx.fillText(inv.number || '', W - M, 106);
        ctx.fillStyle = '#EADCC8';
        ctx.font = '500 24px ' + sans;
        ctx.fillText(invoiceDateDisplay(inv.date) || '', W - M, 142);
        if (invoicePaid) {
            ctx.fillStyle = '#2F7D5B';
            invoiceCanvasRoundRect(ctx, W - M - 96, 160, 96, 34, 10);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '700 20px ' + sans;
            ctx.textAlign = 'center';
            ctx.fillText('PAID', W - M - 48, 184);
            ctx.textAlign = 'right';
        }

        let y = 262;
        ctx.fillStyle = '#FBF5EA';
        invoiceCanvasRoundRect(ctx, M, y, contentWidth, 132, 18);
        ctx.fill();
        ctx.fillStyle = '#A9703F';
        ctx.font = '700 20px ' + sans;
        ctx.textAlign = 'left';
        ctx.fillText('BILL TO', M + 24, y + 34);
        ctx.fillStyle = '#2A1A0E';
        ctx.font = '700 32px ' + sans;
        ctx.fillText(String(customer.name || 'Walk-in customer').slice(0, 44), M + 24, y + 74);
        const customerMeta = [customer.phone, customer.address, customer.gstin ? 'GSTIN: ' + customer.gstin : '']
            .filter(Boolean).join('  ·  ');
        if (customerMeta) {
            ctx.fillStyle = '#7C6450';
            ctx.font = '500 21px ' + sans;
            const customerLines = invoiceCanvasWrap(ctx, customerMeta, contentWidth - 60, 2);
            customerLines.forEach((textLine, index) => ctx.fillText(textLine, M + 24, y + 104 + index * 25));
        }
        y += 156;

        ctx.fillStyle = '#A9703F';
        ctx.fillRect(M, y, contentWidth, 54);
        ctx.fillStyle = '#FFF8EC';
        ctx.font = '700 20px ' + sans;
        ctx.fillText('ITEM', M + 18, y + 34);
        ctx.textAlign = 'right';
        ctx.fillText('QTY', 708, y + 34);
        ctx.fillText('RATE', 860, y + 34);
        ctx.fillText('AMOUNT', W - M - 18, y + 34);
        y += 54;

        prepared.forEach((row, index) => {
            if (index % 2 === 1) {
                ctx.fillStyle = '#FAF5EB';
                ctx.fillRect(M, y, contentWidth, row.height);
            }
            ctx.fillStyle = '#2A1A0E';
            ctx.font = '600 25px ' + sans;
            ctx.textAlign = 'left';
            row.descLines.forEach((textLine, li) => {
                ctx.fillText(textLine, M + 18, y + 40 + li * 32);
            });
            if (row.itemGst) {
                ctx.fillStyle = '#A08A72';
                ctx.font = '600 18px ' + sans;
                ctx.fillText(row.itemGst, M + 18, y + 40 + row.descLines.length * 32 - 4);
            }
            ctx.fillStyle = '#6F5640';
            ctx.font = '500 24px ' + sans;
            ctx.textAlign = 'right';
            ctx.fillText(String(row.line.qty), 708, y + 40);
            ctx.fillText(invoiceMoney(row.line.rate), 860, y + 40);
            ctx.fillStyle = '#2A1A0E';
            ctx.font = '600 24px ' + sans;
            ctx.fillText(invoiceMoney(row.line.amount), W - M - 18, y + 40);
            y += row.height;
        });

        ctx.strokeStyle = '#E0CDB6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(M, y);
        ctx.lineTo(W - M, y);
        ctx.stroke();
        y += 30;

        const qr = invoiceBuildQr(inv, totals.total);
        const qrImg = qr ? await invoiceLoadImage(qr) : null;
        if (qrImg) {
            ctx.fillStyle = '#FFFFFF';
            invoiceCanvasRoundRect(ctx, M, y, 250, 250, 14);
            ctx.fill();
            ctx.drawImage(qrImg, M + 10, y + 10, 230, 230);
            ctx.textAlign = 'left';
            ctx.fillStyle = '#2F7D5B';
            ctx.font = '700 20px ' + sans;
            ctx.fillText('SCAN TO PAY', M, y + 278);
            ctx.fillStyle = '#7C6450';
            ctx.font = '500 20px ' + sans;
            ctx.fillText(String(business.upi || ''), M, y + 304);
        }

        let ty = y + 16;
        const row = (label, value, strong) => {
            ctx.textAlign = 'left';
            ctx.fillStyle = strong ? '#5A3B22' : '#7C6450';
            ctx.font = (strong ? '700 ' : '500 ') + (strong ? 28 : 24) + 'px ' + sans;
            ctx.fillText(label, 620, ty);
            ctx.textAlign = 'right';
            ctx.fillStyle = strong ? '#5A3B22' : '#2A1A0E';
            ctx.font = (strong ? '700 ' : '600 ') + (strong ? 28 : 24) + 'px ' + sans;
            ctx.fillText(value, W - M, ty);
            ty += strong ? 46 : 36;
        };
        row('Subtotal', invoiceMoney(totals.subtotal));
        if (totals.discount > 0) row('Discount', '- ' + invoiceMoney(totals.discount));
        taxRows.forEach((taxRow) => {
            row(taxRow.label, invoiceMoney(taxRow.value));
        });
        if (totals.roundOff !== 0) {
            row('Round off', (totals.roundOff > 0 ? '+ ' : '- ') + invoiceMoney(Math.abs(totals.roundOff)));
        }
        ty += 8;
        ctx.fillStyle = '#5A3B22';
        invoiceCanvasRoundRect(ctx, 604, ty - 32, W - M - 604, 56, 12);
        ctx.fill();
        ctx.fillStyle = '#F2D3A4';
        ctx.font = '700 20px ' + sans;
        ctx.textAlign = 'left';
        ctx.fillText('TOTAL', 624, ty + 3);
        ctx.fillStyle = '#FFF8EC';
        ctx.font = '700 28px ' + sans;
        ctx.textAlign = 'right';
        ctx.fillText(invoiceMoney(totals.total), W - M - 20, ty + 3);
        ty += 44;

        y = Math.max(y + (qrImg ? 320 : 0), ty) + 18;

        if (noteLines.length) {
            ctx.fillStyle = '#A9703F';
            ctx.font = '700 20px ' + sans;
            ctx.textAlign = 'left';
            ctx.fillText('NOTES', M, y);
            ctx.fillStyle = '#7C6450';
            ctx.font = '500 23px ' + sans;
            noteLines.forEach((textLine, index) => ctx.fillText(textLine, M, y + 32 + index * 34));
            y += 32 + noteLines.length * 34;
        }

        const footerY = canvas.height - 42;
        ctx.strokeStyle = '#E0CDB6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(M, footerY - 22);
        ctx.lineTo(W - M, footerY - 22);
        ctx.stroke();
        ctx.fillStyle = '#A08A72';
        ctx.font = '500 19px ' + sans;
        ctx.textAlign = 'center';
        ctx.fillText('Computer-generated invoice  ·  Thank you!', W / 2, footerY + 4);
        return canvas;
    }

    async function invoiceShareImage(inv, totals) {
        if (!inv || !totals || totals.error) {
            showAppToast(L('Generate the bill first', 'पहले बिल बनाएं'));
            return;
        }
        try {
            const canvas = await invoiceCreateCanvas(inv, totals);
            const dataUrl = canvas.toDataURL('image/png');
            const base64 = dataUrl.slice(dataUrl.indexOf('base64,') + 7);
            await invoiceShareFile(
                invoiceFileName(inv.number, 'png'),
                base64,
                'image/png',
                'Bill ' + (inv.number || '')
            );
        } catch (e) {
            showAppToast(L('Could not create the image', 'इमेज नहीं बन सकी'));
        }
    }

    function openInvoiceFromSaved(item) {
        const core = invoiceCore();
        if (!core || !item || !item.invoice) {
            showAppToast(L('This saved item has no invoice data', 'इस सेव आइटम में बिल डेटा नहीं है'));
            return;
        }
        const inv = core.normalizeInvoice(item.invoice);
        const totals = core.calculateInvoice(inv);
        if (!inv || !totals || totals.error) {
            showAppToast(L('This bill has no items to edit', 'इस बिल में एडिट करने के लिए आइटम नहीं हैं'));
            return;
        }
        const set = (id, value) => {
            const el = invoiceEl(id);
            if (el) el.value = value == null ? '' : value;
        };
        const business = inv.business || {};
        set('inv-biz-name', business.name);
        set('inv-biz-phone', business.phone);
        set('inv-biz-address', business.address);
        set('inv-biz-gstin', business.gstin);
        set('inv-biz-upi', business.upi);
        invoiceApplyLogo(business.logo || '', true);
        set('inv-customer', inv.customer.name);
        set('inv-customer-phone', inv.customer.phone);
        set('inv-customer-address', inv.customer.address);
        set('inv-customer-gstin', inv.customer.gstin);
        set('inv-number', inv.number);
        set('inv-date', inv.date || core.todayIso());
        set('inv-gst-rate', String(inv.gstRate));
        set('inv-discount', inv.discount ? String(inv.discount) : '');
        set('inv-notes', inv.notes);
        invoiceApplyGstScope(inv.gstScope, true);
        invoiceRenderItems(inv.items);
        invoiceSyncRateChip();
        invoiceSetSegment('inv-gst-mode', 'mode', inv.gstMode);
        invoiceSetSegment('inv-gst-type', 'type', inv.gstType);
        const roundToggle = invoiceEl('inv-round-toggle');
        if (roundToggle) roundToggle.setAttribute('aria-checked', inv.roundOff ? 'true' : 'false');
        invoiceRoundButtonSync();

        invoiceCurrent = inv;
        invoiceTotals = totals;
        invoiceSavedId = item.id;
        invoicePaid = item.clearedAt != null;
        invoiceRenderPaper();
        invoiceUpdateLive();

        while (isSavedPageOpen()) closeSavedPage();
        activateTab('invoice');
        scrollToTop();
    }

    function shareInvoiceSavedItem(item) {
        const core = invoiceCore();
        const inv = core && item ? core.normalizeInvoice(item.invoice) : null;
        const totals = inv ? core.calculateInvoice(inv) : null;
        if (!inv || !totals || totals.error) {
            showAppToast(L('This bill cannot be shared', 'यह बिल शेयर नहीं हो सकता'));
            return;
        }
        invoiceShareText(inv, totals);
    }

    async function markInvoiceSavedItemPaid(item) {
        if (!item) return;
        if (item.clearedAt != null) {
            showAppToast(L('This bill is already marked paid', 'यह बिल पहले ही भुगतान हो चुका है'));
            return;
        }
        item.clearedAt = Date.now();
        item.updatedAt = item.clearedAt;
        const saved = await persistSavedNow();
        if (!saved) {
            item.clearedAt = null;
            showAppToast(L('Could not update the bill', 'बिल अपडेट नहीं हो सका'));
            return;
        }
        if (invoiceSavedId === item.id) {
            invoicePaid = true;
            if (invoiceCurrent) invoiceRenderPaper();
        }
        renderSavedLists();
        updateSavedCounts();
        showAppToast(
            L('Payment received — moved to Bill Clear', 'भुगतान मिला — बिल क्लियर में भेजा'),
            L('Undo', 'अनडू'),
            async () => {
                item.clearedAt = null;
                item.updatedAt = Date.now();
                if (invoiceSavedId === item.id && invoiceCurrent) {
                    invoicePaid = false;
                    invoiceRenderPaper();
                }
                await persistSavedNow();
                renderSavedLists();
                updateSavedCounts();
                showAppToast(L('Moved back to Saved', 'सेव में वापस'));
            }
        );
    }

    function invoiceReset() {
        const core = invoiceCore();
        invoiceCurrent = null;
        invoiceTotals = null;
        invoiceSavedId = null;
        invoicePaid = false;
        const result = invoiceEl('invoice-result');
        if (result) result.classList.add('hidden');
        ['inv-customer', 'inv-customer-phone', 'inv-customer-address', 'inv-customer-gstin',
            'inv-discount', 'inv-notes'].forEach((id) => {
            const el = invoiceEl(id);
            if (el) el.value = '';
        });
        const dateInput = invoiceEl('inv-date');
        if (dateInput) dateInput.value = core ? core.todayIso() : new Date().toISOString().slice(0, 10);
        invoiceAutoNumber = invoiceNumberForToday();
        const numberInput = invoiceEl('inv-number');
        if (numberInput) numberInput.value = invoiceAutoNumber;
        invoiceRenderItems([]);
        invoicePaidSync();
    }

    function initInvoiceFeature() {
        if (!invoiceEl('invoice-form')) return;
        const core = invoiceCore();
        const dateInput = invoiceEl('inv-date');
        if (dateInput && !dateInput.value) {
            dateInput.value = core ? core.todayIso() : new Date().toISOString().slice(0, 10);
        }
        invoiceAutoNumber = invoiceNumberForToday();
        const numberInput = invoiceEl('inv-number');
        if (numberInput && !numberInput.value) numberInput.value = invoiceAutoNumber;
        invoiceRenderItems([]);
        invoicePaidSync();

        const form = invoiceEl('invoice-form');
        form.addEventListener('input', (e) => {
            if (e.target && e.target.id === 'inv-gst-rate') invoiceSyncRateChip();
            if (e.target && e.target.closest && e.target.closest('#inv-items')) {
                invoiceRefreshItemAmounts();
            }
            invoiceUpdateLive();
        });
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            playClickSound();
            invoiceGenerate();
        });

        invoiceEl('inv-add-item')?.addEventListener('click', () => {
            const box = invoiceEl('inv-items');
            if (!box) return;
            playClickSound();
            invoiceAppendItem({ desc: '', qty: 1, rate: '' }, box);
            invoiceUpdateLive();
            const rows = box.querySelectorAll('.inv-item');
            const last = rows[rows.length - 1];
            const desc = last ? last.querySelector('[data-inv-desc]') : null;
            if (desc) desc.focus();
        });

        invoiceEl('inv-items')?.addEventListener('click', (e) => {
            const del = e.target.closest('[data-inv-del]');
            if (!del) return;
            const box = invoiceEl('inv-items');
            const rows = box.querySelectorAll('.inv-item');
            if (rows.length <= 1) {
                const desc = rows[0] && rows[0].querySelector('[data-inv-desc]');
                const qty = rows[0] && rows[0].querySelector('[data-inv-qty]');
                const rate = rows[0] && rows[0].querySelector('[data-inv-rate]');
                if (desc) desc.value = '';
                if (qty) qty.value = '1';
                if (rate) rate.value = '';
            } else {
                del.closest('.inv-item').remove();
            }
            invoiceRefreshItemAmounts();
            invoiceUpdateLive();
        });

        invoiceEl('inv-gst-rates')?.addEventListener('click', (e) => {
            const chip = e.target.closest('[data-rate]');
            if (!chip) return;
            const input = invoiceEl('inv-gst-rate');
            if (input) input.value = chip.dataset.rate;
            invoiceSyncRateChip();
            invoiceUpdateLive();
        });

        invoiceEl('inv-gst-scope')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-scope]');
            if (!btn) return;
            playClickSound();
            invoiceApplyGstScope(btn.dataset.scope);
        });

        invoiceEl('inv-items')?.addEventListener('change', (e) => {
            const select = e.target.closest('[data-inv-gst]');
            if (!select) return;
            select.dataset.custom = '1';
            invoiceUpdateLive();
        });

        invoiceEl('inv-gst-mode')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-mode]');
            if (!btn) return;
            invoiceSetSegment('inv-gst-mode', 'mode', btn.dataset.mode);
            invoiceUpdateLive();
        });

        invoiceEl('inv-gst-type')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-type]');
            if (!btn) return;
            invoiceSetSegment('inv-gst-type', 'type', btn.dataset.type);
            invoiceUpdateLive();
        });

        invoiceEl('inv-round-toggle')?.addEventListener('click', () => {
            const toggle = invoiceEl('inv-round-toggle');
            if (!toggle) return;
            toggle.setAttribute('aria-checked',
                toggle.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
            invoiceRoundButtonSync();
            invoiceUpdateLive();
        });

        invoiceEl('inv-logo-input')?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            if (!/^image\//.test(file.type)) {
                showAppToast(L('Choose an image file', 'इमेज फाइल चुनें'));
                return;
            }
            if (file.size > 6 * 1024 * 1024) {
                showAppToast(L('Logo is too large — use an image under 6 MB', 'लोगो बहुत बड़ा है — 6 MB से कम इमेज चुनें'));
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    let max = 320;
                    let quality = 0.85;
                    let dataUrl = '';
                    for (let attempt = 0; attempt < 3; attempt++) {
                        const scale = Math.min(1, max / Math.max(img.width, img.height));
                        const w = Math.max(1, Math.round(img.width * scale));
                        const h = Math.max(1, Math.round(img.height * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#FFFFFF';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        dataUrl = canvas.toDataURL('image/jpeg', quality);
                        if (dataUrl.length <= 150000) break;
                        max = Math.max(120, Math.round(max * 0.75));
                        quality = Math.max(0.6, quality - 0.1);
                    }
                    invoiceApplyLogo(dataUrl, false);
                    showAppToast(L('Logo added', 'लोगो जुड़ गया'));
                };
                img.onerror = () => showAppToast(L('Could not read the image', 'इमेज पढ़ी नहीं जा सकी'));
                img.src = reader.result;
            };
            reader.onerror = () => showAppToast(L('Could not read the image', 'इमेज पढ़ी नहीं जा सकी'));
            reader.readAsDataURL(file);
        });

        invoiceEl('inv-logo-remove')?.addEventListener('click', () => {
            invoiceApplyLogo('', false);
        });

        invoiceEl('inv-clear')?.addEventListener('click', () => {
            playClickSound();
            invoiceReset();
        });

        invoiceEl('inv-save')?.addEventListener('click', () => {
            playClickSound();
            invoiceSaveCurrent();
        });

        invoiceEl('inv-paid')?.addEventListener('click', () => {
            playClickSound();
            invoiceMarkPaid();
        });

        invoiceEl('inv-pdf')?.addEventListener('click', () => {
            playClickSound();
            if (!invoiceSyncFormDraft()) return;
            invoiceSharePdf(invoiceCurrent, invoiceTotals);
        });

        invoiceEl('inv-image')?.addEventListener('click', () => {
            playClickSound();
            if (!invoiceSyncFormDraft()) return;
            invoiceShareImage(invoiceCurrent, invoiceTotals);
        });

        invoiceEl('inv-share')?.addEventListener('click', () => {
            playClickSound();
            if (!invoiceSyncFormDraft()) return;
            invoiceShareText(invoiceCurrent, invoiceTotals);
        });

        invoiceEl('open-invoice-tab')?.addEventListener('click', () => {
            playClickSound();
            invoiceEl('settings-panel')?.classList.add('hidden');
            activateTab('invoice');
        });

        loadSavedItems().then(() => {
            invoicePrefillFromSaved();
        });
    }

    // ---------- save pill ----------

    function refreshSavePill(isFinal, value) {
        const pill = savedEl('save-calc-pill');
        if (!pill) return;
        const expr = (calcState.expression || '').trim();
        const valid = isFinal && !savedPillSuppressed && expr !== '' &&
            typeof value === 'number' && Number.isFinite(value);
        pill.classList.toggle('show', valid);
    }

    function hideSavePill() {
        savedEl('save-calc-pill')?.classList.remove('show');
    }

    // ---------- keyboard / native back ----------

    function handleSavedEscape() {
        const modal = savedEl('custom-modal-overlay');
        if (modal && !modal.classList.contains('hidden')) {
            savedEl('modal-cancel')?.click();
            return true;
        }
        const tour = savedEl('app-tour');
        if (tour && !tour.classList.contains('hidden')) {
            endTour();
            return true;
        }
        const navMenu = savedEl('nav-menu-overlay');
        if (navMenu && !navMenu.classList.contains('hidden')) {
            closeNavMenu();
            return true;
        }
        const help = savedEl('help-sheet-overlay');
        if (help && !help.classList.contains('hidden')) {
            closeHelpSheet();
            return true;
        }
        const ledgerSheet = savedEl('ledger-sheet-overlay');
        if (ledgerSheet && !ledgerSheet.classList.contains('hidden')) {
            closeLedgerSheet();
            return true;
        }
        const sheet = savedEl('saved-sheet-overlay');
        if (sheet && !sheet.classList.contains('hidden')) {
            closeSavedSheet();
            return true;
        }
        if (isSavedPageOpen()) {
            closeSavedPage();
            return true;
        }
        const panel = savedEl('settings-panel');
        if (panel && !panel.classList.contains('hidden')) {
            panel.classList.add('hidden');
            return true;
        }
        return false;
    }

    function isSavedUiBlocking() {
        const sheet = savedEl('saved-sheet-overlay');
        const ledgerSheet = savedEl('ledger-sheet-overlay');
        const helpSheet = savedEl('help-sheet-overlay');
        const navMenu = savedEl('nav-menu-overlay');
        const tour = savedEl('app-tour');
        const modal = savedEl('custom-modal-overlay');
        const panel = savedEl('settings-panel');
        return (sheet && !sheet.classList.contains('hidden')) ||
            (ledgerSheet && !ledgerSheet.classList.contains('hidden')) ||
            (helpSheet && !helpSheet.classList.contains('hidden')) ||
            (navMenu && !navMenu.classList.contains('hidden')) ||
            (tour && !tour.classList.contains('hidden')) ||
            isSavedPageOpen() ||
            (modal && !modal.classList.contains('hidden')) ||
            (panel && !panel.classList.contains('hidden'));
    }

    function initSavedBackButton() {
        const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
        if (!capApp || !capApp.addListener) return;
        capApp.addListener('backButton', (info) => {
            const modal = savedEl('custom-modal-overlay');
            if (modal && !modal.classList.contains('hidden')) {
                savedEl('modal-cancel')?.click();
                return;
            }
            const tour = savedEl('app-tour');
            if (tour && !tour.classList.contains('hidden')) {
                endTour();
                return;
            }
            const navMenu = savedEl('nav-menu-overlay');
            if (navMenu && !navMenu.classList.contains('hidden')) {
                closeNavMenu();
                return;
            }
            const help = savedEl('help-sheet-overlay');
            if (help && !help.classList.contains('hidden')) {
                closeHelpSheet();
                return;
            }
            const ledgerSheet = savedEl('ledger-sheet-overlay');
            if (ledgerSheet && !ledgerSheet.classList.contains('hidden')) {
                closeLedgerSheet();
                return;
            }
            const sheet = savedEl('saved-sheet-overlay');
            if (sheet && !sheet.classList.contains('hidden')) {
                closeSavedSheet();
                return;
            }
            if (isSavedPageOpen()) {
                closeSavedPage();
                return;
            }
            const panel = savedEl('settings-panel');
            if (panel && !panel.classList.contains('hidden')) {
                panel.classList.add('hidden');
                return;
            }
            if (info && info.canGoBack) window.history.back();
            else if (capApp.exitApp) capApp.exitApp();
        });
    }

    function initSavedNotifResync() {
        const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
        if (!capApp || !capApp.addListener) return;
        capApp.addListener('resume', () => {
            // Returning from Android settings (or a long background stay) is
            // the moment reminders are most likely to need re-arming.
            resyncSavedNotifications();
        });
    }

    // ---------- wiring ----------

    function initSavedFeature() {
        renderSavedTagPicker();
        renderSavedFilterPanels();
        renderSavedLists();

        // Settings rows
        savedEl('open-saved-page')?.addEventListener('click', () => {
            playClickSound();
            openSavedPage('saved-page');
        });
        savedEl('open-bill-page')?.addEventListener('click', () => {
            playClickSound();
            openSavedPage('bill-page');
        });

        // Page back buttons
        document.querySelectorAll('[data-saved-close]').forEach(btn => {
            btn.addEventListener('click', closeSavedPage);
        });

        // Search is shared by Saved and Bill Clear so the same query keeps
        // applying when the user switches between the two lists.
        savedSearchInputs().forEach(input => {
            input.addEventListener('input', () => {
                savedFilterQuery = input.value;
                syncSavedSearchInputs(input);
                clearTimeout(savedSearchTimer);
                savedSearchTimer = setTimeout(renderSavedLists, 150);
            });
            input.addEventListener('search', () => {
                savedFilterQuery = input.value;
                syncSavedSearchInputs(input);
                clearTimeout(savedSearchTimer);
                renderSavedLists();
            });
        });

        // Sort is shared too; the choice is remembered on this device.
        savedSortSelects().forEach(select => {
            select.addEventListener('change', () => {
                const value = select.value;
                if (SAVED_SORT_OPTIONS.indexOf(value) === -1) return;
                savedSortMode = value;
                try { localStorage.setItem('ic_saved_sort', value); } catch (e) {}
                renderSavedLists();
            });
        });

        // Bulk selection
        ['saved-select-toggle', 'bill-select-toggle'].forEach(id => {
            savedEl(id)?.addEventListener('click', () => {
                playClickSound();
                toggleSavedSelectMode();
            });
        });
        savedEl('saved-bulk-all')?.addEventListener('click', selectAllVisibleSaved);
        savedEl('saved-bulk-close')?.addEventListener('click', () => toggleSavedSelectMode(false));
        savedEl('saved-bulk-actions')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-bulk]');
            if (!btn || btn.disabled) return;
            runSavedBulkAction(btn.dataset.bulk);
        });

        // Tag / folder filter panels (Saved + Bill Clear)
        [['saved-filter-toggle', 'saved-filter-panel'],
         ['bill-filter-toggle', 'bill-filter-panel']].forEach(pair => {
            const toggle = savedEl(pair[0]);
            const panel = savedEl(pair[1]);
            if (toggle && panel) {
                toggle.addEventListener('click', () => {
                    const open = panel.classList.toggle('hidden') === false;
                    toggle.classList.toggle('active', open);
                    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                });
            }
            if (!panel) return;
            panel.addEventListener('click', (e) => {
                if (e.target.closest('[data-saved-filter-clear]')) {
                    clearSavedFilters();
                    return;
                }
                const chip = e.target.closest('[data-saved-filter]');
                if (chip) {
                    const tag = chip.dataset.savedFilter;
                    if (savedFilterTags.has(tag)) savedFilterTags.delete(tag);
                    else savedFilterTags.add(tag);
                    renderSavedFilterPanels();
                    renderSavedLists();
                    return;
                }
                const folderChip = e.target.closest('[data-saved-folder-filter]');
                if (folderChip) {
                    const folder = folderChip.dataset.savedFolderFilter;
                    if (savedFilterFolders.has(folder)) savedFilterFolders.delete(folder);
                    else savedFilterFolders.add(folder);
                    renderSavedFilterPanels();
                    renderSavedLists();
                }
            });
        });

        // Saved / bill list actions (event delegation)
        ['saved-list', 'bill-list'].forEach(listId => {
            savedEl(listId)?.addEventListener('click', (e) => {
                if (e.target.closest('[data-saved-filter-clear]')) {
                    clearSavedFilters();
                    return;
                }
                const card = e.target.closest('.saved-item');
                if (!card) return;
                if (savedSelectMode) {
                    toggleSavedSelection(card.dataset.id);
                    return;
                }
                const btn = e.target.closest('[data-sact]');
                if (!btn) return;
                const id = Number(card.dataset.id);
                const item = savedItems.find(entry => entry.id === id);
                if (item) onSavedAction(btn.dataset.sact, item);
            });
        });

        // Sheet close
        savedEl('saved-sheet-close')?.addEventListener('click', closeSavedSheet);
        savedEl('saved-sheet-overlay')?.addEventListener('click', (e) => {
            if (e.target === savedEl('saved-sheet-overlay')) closeSavedSheet();
        });

        // Title error clears as soon as the user types
        savedEl('saved-title-input')?.addEventListener('input', () => {
            savedEl('saved-title-field')?.classList.remove('bad');
        });

        // Expression: keep only the characters the evaluator understands
        savedEl('saved-expr-input')?.addEventListener('input', (e) => {
            const input = e.target;
            const clean = input.value.replace(/[^0-9+\-×÷*/().\s]/g, '');
            if (clean !== input.value) input.value = clean;
            updateSavedLiveResult();
        });

        // Quick-insert operator bar
        document.querySelectorAll('[data-saved-ins]').forEach(btn => {
            btn.addEventListener('click', () => {
                const input = savedEl('saved-expr-input');
                if (!input) return;
                const token = btn.dataset.savedIns;
                const pad = '+-×÷'.includes(token) ? ` ${token} ` : token;
                const start = input.selectionStart == null ? input.value.length : input.selectionStart;
                const end = input.selectionEnd == null ? start : input.selectionEnd;
                input.setRangeText(pad, start, end, 'end');
                input.focus();
                updateSavedLiveResult();
            });
        });

        // Tag chips in the sheet
        savedEl('saved-tag-picker')?.addEventListener('click', (e) => {
            const chip = e.target.closest('[data-saved-tag]');
            if (!chip) return;
            const tag = chip.dataset.savedTag;
            if (savedSelectedTags.has(tag)) {
                savedSelectedTags.delete(tag);
                chip.classList.remove('on');
            } else {
                savedSelectedTags.add(tag);
                chip.classList.add('on');
            }
        });

        // Save pill
        savedEl('save-calc-pill')?.addEventListener('click', () => {
            const expr = (calcState.expression || '').trim();
            if (!expr) return;
            let result;
            try {
                result = evaluateExpression(calcState.expression);
            } catch (e) {
                hideSavePill();
                return;
            }
            playClickSound();
            vibrate(10);
            openSavedSheet('save', { expr: calcState.expression, result });
        });

        // Escape (works on every tab, unlike the calculator hotkeys)
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (handleSavedEscape()) {
                e.preventDefault();
                e.stopPropagation();
            }
        });

        // Flush encrypted writes when the app is backgrounded
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) flushVault();
        });
        window.addEventListener('pagehide', flushVault);

        initSavedBackButton();
        initSavedNotifResync();
        loadSavedItems().then(() => {
            maybeShowBackupReminder();
        });
    }

    // ============================================================
    // Language, per-calculator help and first-run tour
    // ============================================================

    const UI_HI = {
        'Menu': 'मेन्यू',
        'Calculators': 'कैलकुलेटर',
        'All calculators': 'सभी कैलकुलेटर',
        'Your most used stay on the bar': 'सबसे ज़्यादा इस्तेमाल वाले बार पर रहते हैं',
        'Close menu': 'मेन्यू बंद करें',
        'The bar adapts to what you calculate most.': 'बार आपकी सबसे ज़्यादा इस्तेमाल होने वाली गणनाओं के हिसाब से बदलता है।',
        'Reset menu': 'मेन्यू रीसेट करें',
        'Calculator': 'कैलकुलेटर',
        'History': 'हिस्ट्री',
        'No calculations yet': 'अभी कोई गणना नहीं',
        'Search history': 'हिस्ट्री खोजें',
        'Tap an entry to reuse it': 'किसी एंट्री पर टैप करके दोबारा इस्तेमाल करें',
        'Clear all history': 'सारी हिस्ट्री हटाएं',
        'Nothing here yet': 'अभी कुछ नहीं',
        'Your calculations will appear here. Tap any entry to reuse it.': 'आपकी गणनाएं यहां दिखेंगी। किसी एंट्री पर टैप करके दोबारा इस्तेमाल करें।',
        'No matches': 'कोई मेल नहीं',
        'Try a different name, amount or date.': 'दूसरा नाम, रकम या तारीख आज़माएं।',
        'Clear search': 'खोज मिटाएं',
        'Saved Calculations': 'सेव कैलकुलेशन',
        'View, edit, share & delete': 'देखें, बदलें, शेयर करें और हटाएं',
        'Khata / Ledger': 'खाता / लेजर',
        'Udhaar, payments & reminders': 'उधार, भुगतान और रिमाइंडर',
        'Bill Clear': 'बिल क्लियर',
        'Paid & cleared bills': 'चुकता और क्लियर बिल',
        'Export Data': 'डेटा एक्सपोर्ट',
        'CSV for Excel & Sheets': 'Excel और Sheets के लिए CSV',
        'Backup & Restore': 'बैकअप और रिस्टोर',
        'Never backed up': 'अभी बैकअप नहीं',
        'Erase all saved data': 'सारा सेव डेटा मिटाएं',
        'Saved, bills, history & key': 'सेव, बिल, हिस्ट्री और चाबी',
        'Privacy': 'प्राइवेसी',
        'Privacy screen': 'प्राइवेसी स्क्रीन',
        'Block screenshots & Recents preview': 'स्क्रीनशॉट और Recents प्रीव्यू ब्लॉक करें',
        'App Lock': 'ऐप लॉक',
        'App Locked': 'ऐप लॉक है',
        'Unlock': 'अनलॉक करें',
        'Turn off App Lock': 'ऐप लॉक बंद करें',
        'Unlock to view your saved data.': 'सेव डेटा देखने के लिए अनलॉक करें।',
        'Biometric or device PIN on start': 'शुरू में बायोमेट्रिक या डिवाइस PIN',
        'Auto-lock after': 'ऑटो-लॉक समय',
        'Also locks when the screen turns off': 'स्क्रीन बंद होने पर भी लॉक होगा',
        'Turn on App Lock first': 'पहले ऐप लॉक चालू करें',
        'When App Lock is on': 'जब ऐप लॉक चालू हो',
        'Immediately': 'तुरंत',
        '30 seconds': '30 सेकंड',
        '1 minute': '1 मिनट',
        '5 minutes': '5 मिनट',
        'App tour': 'ऐप टूर',
        'See the 3 main things in 30 seconds': '30 सेकंड में 3 मुख्य चीज़ें देखें',
        'Text Size': 'टेक्स्ट साइज़',
        'Medium': 'मध्यम',
        'Small': 'छोटा',
        'Large': 'बड़ा',
        'Saved': 'सेव',
        'Search title, expression…': 'टाइटल, एक्सप्रेशन खोजें…',
        'Newest first': 'नए पहले',
        'Oldest first': 'पुराने पहले',
        'Title A–Z': 'टाइटल A–Z',
        'Amount high–low': 'राशि ज़्यादा–कम',
        'Select': 'चुनें',
        'Done': 'हो गया',
        'Clear': 'साफ करें',
        'Clear filters': 'फ़िल्टर हटाएं',
        'Nothing saved yet': 'अभी कुछ सेव नहीं',
        'No cleared bills': 'कोई क्लियर बिल नहीं',
        'No matches': 'कोई मैच नहीं',
        'Back up your data': 'अपना डेटा बैकअप करें',
        'Only on this phone. One encrypted file is enough.': 'सिर्फ इस फोन पर। एक एन्क्रिप्टेड फाइल काफी है।',
        'Back up': 'बैकअप',
        'Pinned': 'पिन किया',
        'Save Calculation': 'कैलकुलेशन सेव करें',
        'Title *': 'टाइटल *',
        'Expression': 'एक्सप्रेशन',
        'Description': 'विवरण',
        'Reminder': 'रिमाइंडर',
        'Folder': 'फोल्डर',
        'Party / Person': 'पार्टी / व्यक्ति',
        'Tags': 'टैग',
        '(optional)': '(वैकल्पिक)',
        'Saved privately on this device': 'इस डिवाइस पर निजी तौर पर सेव',
        'Save': 'सेव',
        'Cancel': 'रद्द',
        'Delete': 'हटाएं',
        'Edit': 'बदलें',
        'Share': 'शेयर',
        'Copy': 'कॉपी',
        'Duplicate': 'डुप्लिकेट',
        'Move to Bill Clear': 'बिल क्लियर में भेजें',
        'Move back to Saved': 'सेव में वापस',
        'Nothing to export': 'एक्सपोर्ट के लिए कुछ नहीं',
        'Data locked': 'डेटा लॉक है',
        'Create backup': 'बैकअप बनाएं',
        'Restore backup': 'बैकअप रिस्टोर करें',
        'Choose .icbackup file': '.icbackup फाइल चुनें',
        'From Files or Google Drive': 'Files या Google Drive से',
        'Backup file ready': 'बैकअप फाइल तैयार',
        'Password': 'पासवर्ड',
        'Confirm password': 'पासवर्ड दोबारा',
        'Backup password': 'बैकअप पासवर्ड',
        'Restore mode': 'रिस्टोर मोड',
        'Merge': 'मर्ज',
        'Replace': 'रीप्लेस',
        "Keep this phone's data and add missing items.": 'इस फोन का डेटा रखें और नई चीज़ें जोड़ें।',
        'Delete current data and use the backup.': 'मौजूदा डेटा हटाएं और बैकअप इस्तेमाल करें।',
        'Create encrypted backup': 'एन्क्रिप्टेड बैकअप बनाएं',
        'Password-protected backup': 'पासवर्ड से सुरक्षित बैकअप',
        'Khata': 'खाता',
        'Add bill': 'बिल जोड़ें',
        'Bills': 'बिल',
        'Interest': 'ब्याज',
        'Settle': 'सेटल',
        'Split': 'स्प्लिट',
        'Discount': 'छूट',
        'Compare': 'तुलना',
        'Calc': 'कैल्क',
        'Principal Amount': 'मूलधन',
        'Rate % per annum': 'ब्याज दर % प्रति वर्ष',
        'Use Date Range': 'तारीख रेंज इस्तेमाल करें',
        'Auto-calculate from dates': 'तारीखों से अपने आप गणना',
        'Time Period': 'समय अवधि',
        'Years': 'वर्ष',
        'Months': 'महीने',
        'Days': 'दिन',
        'Start Date': 'शुरू तारीख',
        'End Date': 'अंत तारीख',
        'Select date': 'तारीख चुनें',
        'Interest Type': 'ब्याज प्रकार',
        'Simple': 'साधारण',
        'Compound': 'चक्रवृद्धि',
        'Total:': 'कुल:',
        'Both earn the same': 'दोनों बराबर कमाते हैं',
        'CI earns more by': 'CI ज़्यादा देता है:',
        'SI earns more by': 'SI ज़्यादा देता है:',
        'Compounding Frequency': 'चक्रवृद्धि आवृत्ति',
        'Annually': 'सालाना',
        'Semi': 'अर्ध-वार्षिक',
        'Quarterly': 'त्रैमासिक',
        'Monthly': 'मासिक',
        'Calculate': 'गणना करें',
        'Year-wise Breakdown': 'साल-दर-साल ब्रेकडाउन',
        'Year': 'साल',
        'Opening': 'शुरुआती',
        'Closing': 'अंतिम',
        'Loan Amount': 'लोन राशि',
        'Annual Interest Rate': 'वार्षिक ब्याज दर',
        'Loan Tenure': 'लोन अवधि',
        'Calculate EMI': 'EMI गणना करें',
        'Total': 'कुल',
        'Calculator Mode': 'कैलकुलेटर मोड',
        'Forward': 'फॉरवर्ड',
        'Reverse': 'रिवर्स',
        "Today's Total Collection Amount": 'आज की कुल कलेक्शन राशि',
        'Total Charges': 'कुल चार्ज',
        'SettleNow Charges': 'SettleNow चार्ज',
        'Settlement Summary': 'सेटलमेंट सारांश',
        'Available for Settlement': 'सेटलमेंट के लिए उपलब्ध',
        'After all charges deducted': 'सभी चार्ज घटाने के बाद',
        'Total Charges Deducted': 'कुल कटे चार्ज',
        'Effective Charge Percentage': 'प्रभावी चार्ज प्रतिशत',
        'Share Settlement': 'सेटलमेंट शेयर करें',
        'Available for Settlement Amount': 'सेटलमेंट के लिए उपलब्ध राशि',
        'Reverse Settlement Summary': 'रिवर्स सेटलमेंट सारांश',
        'Collection minus available amount': 'कलेक्शन में से उपलब्ध राशि',
        'Principal (INR)': 'मूलधन (INR)',
        'Rate (% p.a.)': 'दर (% प्रति वर्ष)',
        'Time Period (Years)': 'समय अवधि (वर्ष)',
        'Compare Interest': 'ब्याज की तुलना करें',
        'Bill Total': 'बिल कुल',
        'Number of People': 'लोगों की संख्या',
        'Split Mode': 'स्प्लिट मोड',
        'Equal': 'बराबर',
        'Custom': 'कस्टम',
        '% Share': '% हिस्सा',
        'Ratio': 'अनुपात',
        'Items': 'आइटम',
        'Add Items': 'आइटम जोड़ें',
        'Add Item': 'आइटम जोड़ें',
        'Tax & Tip': 'टैक्स और टिप',
        'Tax': 'टैक्स',
        'Tip': 'टिप',
        'Round Off Shares': 'शेयर राउंड करें',
        'Round each share to nearest integer': 'हर शेयर को नज़दीकी पूर्णांक में राउंड करें',
        'Split Tax & Tip Proportionally': 'टैक्स और टिप अनुपात में बांटें',
        "Based on each person's subtotal": 'हर व्यक्ति के सबटोटल के अनुसार',
        'Split Bill': 'बिल बांटें',
        'Split Breakdown': 'स्प्लिट ब्रेकडाउन',
        'Subtotal': 'सबटोटल',
        'Grand Total': 'कुल योग',
        'Settlement Suggestions': 'सेटलमेंट सुझाव',
        'MRP / Original Price': 'MRP / मूल कीमत',
        'Discount %': 'छूट %',
        'Quick Presets': 'क्विक प्रीसेट',
        'Calculate Discount': 'छूट की गणना करें',
        'Discount Summary': 'छूट सारांश',
        'You save on this purchase': 'इस खरीद पर आपकी बचत',
        'Original Price (MRP)': 'मूल कीमत (MRP)',
        'Discount Amount': 'छूट राशि',
        'Final / Selling Price': 'अंतिम / बिक्री कीमत',
        'How it works & example': 'यह कैसे काम करता है और उदाहरण',
        'How it works': 'यह कैसे काम करता है',
        'Got it': 'समझ गया',
        'Example': 'उदाहरण',
        'Formula': 'फॉर्मूला',
        'Good to know': 'अच्छी बातें',
        'Paid Bills': 'चुकता बिल',
        'Paid': 'जमा',
        'Due': 'बाकी',
        'Status': 'स्थिति',
        'Unpaid': 'बाकी',
        'Partially paid': 'कुछ जमा',
        'Overdue': 'ओवरड्यू',
        'Party / Customer': 'पार्टी / ग्राहक',
        'Phone': 'फोन',
        'Bill no.': 'बिल नंबर',
        'Total amount': 'कुल राशि',
        'Due date': 'देय तिथि',
        'Payment mode': 'भुगतान मोड',
        'Notes': 'नोट्स',
        'Payments': 'भुगतान',
        'Payment amount': 'भुगतान राशि',
        'Mode': 'मोड',
        'Date': 'तारीख',
        'Note': 'नोट',
        'Add payment': 'भुगतान जोड़ें',
        'Remaining': 'बाकी',
        'Payments are saved together with the bill.': 'भुगतान बिल के साथ सेव होते हैं।',
        'New Bill': 'नया बिल',
        'Edit Bill': 'बिल बदलें',
        'Save bill': 'बिल सेव करें',
        'Save changes': 'बदलाव सेव करें',
        'Bill': 'बिल',
        'Party': 'पार्टी',
        'Parties': 'पार्टी',
        'Folders': 'फोल्डर',
        'Bill saved': 'बिल सेव हो गया',
        'Bill deleted': 'बिल हट गया',
        'Undo': 'अनडू',
        'Restored': 'वापस आ गया',
        'CSV shared': 'CSV शेयर हो गई',
        'CSV downloaded': 'CSV डाउनलोड हो गई',
        'Language updated': 'भाषा बदल गई',
        'You are ready': 'आप तैयार हैं',
        'Skip': 'छोड़ें',
        'Next': 'आगे',
        'Start using': 'इस्तेमाल शुरू करें',
        'Search paid bills…': 'चुकता बिल खोजें…',
        'Search party, phone, bill no…': 'पार्टी, फोन, बिल नंबर खोजें…',
        'Only on this phone. One encrypted file is enough.': 'सिर्फ इस फोन पर। एक एन्क्रिप्टेड फाइल काफी है।',
        'CSV files are not encrypted. Anyone who gets the file can read it.': 'CSV फाइलें एन्क्रिप्टेड नहीं हैं। जिसके पास फाइल होगी वह पढ़ सकता है।',
        'Saved data is locked. Use “Start fresh” on the Saved Calculations page first.': 'सेव डेटा लॉक है। पहले सेव कैलकुलेशन पेज पर “नई शुरुआत” दबाएं।',
        'Opens the Android share sheet — choose Files, Drive, WhatsApp or email. The temporary cache file is deleted right after sharing.': 'Android शेयर शीट खुलती है — Files, Drive, WhatsApp या ईमेल चुनें। शेयर के बाद अस्थायी कैश फाइल हट जाती है।',
        'Use a password you will remember. It cannot be reset.': 'ऐसा पासवर्ड रखें जो याद रहे। इसे रीसेट नहीं किया जा सकता।',
        'Saved calculations, khata bills, history and settings are encrypted on this phone before the file leaves. The password is the only key — nobody can recover it for you.': 'सेव कैलकुलेशन, खाता बिल, हिस्ट्री और सेटिंग्स फाइल बाहर जाने से पहले इस फोन पर एन्क्रिप्ट होते हैं। पासवर्ड ही एकमात्र चाबी है — इसे कोई वापस नहीं ला सकता।',
        'Opens the Android share sheet. Choose Files or Google Drive to save the .icbackup file. The temporary cache copy is deleted right after.': 'Android शेयर शीट खुलती है। .icbackup फाइल सेव करने के लिए Files या Google Drive चुनें। अस्थायी कैश कॉपी तुरंत बाद हट जाती है।',
        'Wrong password, a damaged file and a tampered file all fail safely. Nothing is changed until the backup decrypts successfully.': 'गलत पासवर्ड, खराब फाइल और छेड़छाड़ की गई फाइल सुरक्षित रूप से विफल होती हैं। बैकअप सफल होने तक कुछ नहीं बदलता।',
        'Open WhatsApp statement': 'WhatsApp स्टेटमेंट खोलें',
        'Add your first udhaar and track part payments.': 'पहला उधार जोड़ें और आंशिक भुगतान ट्रैक करें।',
        'Try another status or search word.': 'दूसरा स्टेटस या शब्द आज़माएं।',
        'Invoice / Bill': 'बिल / इनवॉइस',
        'GST bill, UPI QR & share': 'जीएसटी बिल, UPI QR और शेयर',
        'GST Invoice / Bill': 'जीएसटी बिल / इनवॉइस',
        'Customer bill, UPI QR, PDF & image — all offline': 'ग्राहक बिल, UPI QR, PDF और इमेज — सब ऑफलाइन',
        'OFFLINE': 'ऑफलाइन',
        'Business details': 'दुकान की जानकारी',
        'Business name': 'दुकान का नाम',
        'GSTIN': 'GSTIN',
        '(for QR)': '(QR के लिए)',
        'UPI ID': 'UPI ID',
        'Address': 'पता',
        'Add logo': 'लोगो जोड़ें',
        'Remove': 'हटाएं',
        'Bill details': 'बिल की जानकारी',
        'Bill to': 'ग्राहक',
        'Customer name': 'ग्राहक का नाम',
        'Customer GSTIN': 'ग्राहक GSTIN',
        'Customer address': 'ग्राहक का पता',
        'Add item': 'आइटम जोड़ें',
        'GST & charges': 'जीएसटी और चार्ज',
        'Whole bill': 'पूरा बिल',
        'Per item': 'हर आइटम',
        'GST rate %': 'जीएसटी दर %',
        'GST %': 'GST %',
        'Tax rate on this item': 'इस आइटम पर टैक्स दर',
        'Bill discount (₹)': 'बिल छूट (₹)',
        'GST extra': 'जीएसटी अलग',
        'GST included': 'जीएसटी शामिल',
        'CGST + SGST': 'CGST + SGST',
        'IGST': 'IGST',
        'Round off total': 'कुल राउंड ऑफ करें',
        'Nearest rupee for cash bills': 'नकद बिल के लिए नज़दीकी रुपया',
        'Terms / notes': 'नियम / नोट्स',
        'Generate Bill': 'बिल बनाएं',
        'PDF': 'PDF',
        'Image': 'इमेज',
        'Save Bill': 'बिल सेव करें',
        'Mark as Paid': 'भुगतान हुआ',
        'Bill details stay encrypted on this phone.': 'बिल की जानकारी इस फोन पर एन्क्रिप्टेड रहती है।',
        'No bill number': 'बिल नंबर नहीं'
    };

    const UI_HI_PLACEHOLDER = {
        'Search title, expression…': 'टाइटल, एक्सप्रेशन खोजें…',
        'Search history': 'हिस्ट्री खोजें',
        'Search paid bills…': 'चुकता बिल खोजें…',
        'Search party, phone, bill no…': 'पार्टी, फोन, बिल नंबर खोजें…',
        'Enter rate': 'दर डालें',
        'Duration': 'अवधि',
        'Enter amount': 'राशि डालें',
        'Enter years': 'साल डालें',
        'e.g. 10.5%': 'जैसे 10.5%',
        'e.g., Monthly Budget, Shopping Total': 'जैसे मासिक बजट, खरीदारी',
        'Why are you saving this calculation?': 'यह कैलकुलेशन क्यों सेव कर रहे हैं?',
        'e.g., Home, Office, Shop': 'जैसे घर, ऑफिस, दुकान',
        'e.g., Sharma ji, ABC Traders': 'जैसे शर्मा जी, ABC Traders',
        '98765 43210': '98765 43210',
        'e.g., 1024': 'जैसे 1024',
        'Item, month, or any detail': 'सामान, महीना या कोई विवरण',
        'Optional': 'वैकल्पिक',
        'At least 8 characters': 'कम से कम 8 अक्षर',
        'Type it again': 'दोबारा लिखें',
        'Password used when creating the backup': 'बैकअप बनाते समय इस्तेमाल किया पासवर्ड',
        'Tax %': 'टैक्स %',
        'Tip %': 'टिप %',
        'Discount': 'छूट',
        'e.g., Sharma Traders': 'जैसे शर्मा ट्रेडर्स',
        '22AAAAA0000A1Z5': '22AAAAA0000A1Z5',
        'shop@upi': 'shop@upi',
        'Shop address': 'दुकान का पता',
        'Walk-in customer': 'ग्राहक',
        'GSTIN': 'GSTIN',
        'Address': 'पता',
        'e.g., Goods once sold will not be taken back.': 'जैसे बिका हुआ माल वापस नहीं होगा।'
    };

    const UI_HI_ARIA = {
        'Calculators': 'कैलकुलेटर',
        'All calculators': 'सभी कैलकुलेटर',
        'Close menu': 'मेन्यू बंद करें',
        'Back to calculator': 'कैलकुलेटर पर वापस',
        'Calculation history': 'गणना हिस्ट्री',
        'Close history': 'हिस्ट्री बंद करें',
        'Search history': 'हिस्ट्री खोजें',
        'Clear history search': 'हिस्ट्री खोज मिटाएं',
        'Open history': 'हिस्ट्री खोलें',
        'Settings': 'सेटिंग्स',
        'Toggle sound': 'आवाज़ चालू या बंद करें',
        'Search saved calculations': 'सेव कैलकुलेशन खोजें',
        'Search cleared bills': 'चुकता बिल खोजें',
        'Search khata': 'खाता खोजें',
        'Filter by tag or folder': 'टैग या फोल्डर से फ़िल्टर करें',
        'Filter bills by tag or folder': 'बिल को टैग या फोल्डर से फ़िल्टर करें',
        'Sort saved calculations': 'सेव कैलकुलेशन क्रम में लगाएं',
        'Sort cleared bills': 'क्लियर बिल क्रम में लगाएं',
        'Add bill': 'बिल जोड़ें',
        'Close': 'बंद करें',
        'Dismiss': 'बंद करें',
        'Time Unit': 'समय इकाई',
        'Tenure Unit': 'अवधि इकाई',
        'Auto-lock timeout': 'ऑटो-लॉक समय',
        'App language': 'ऐप भाषा',
        'Show khata filters': 'खाता फ़िल्टर दिखाएं',
        'Remove payment': 'भुगतान हटाएं',
        'Save calculation': 'कैलकुलेशन सेव करें',
        'Clear all filters': 'सभी फ़िल्टर हटाएं',
        'Dismiss backup reminder': 'बैकअप रिमाइंडर बंद करें',
        'Edit bill': 'बिल बदलें',
        'Delete bill': 'बिल हटाएं',
        'GST invoice form': 'जीएसटी बिल फॉर्म',
        'GST applies to': 'जीएसटी किस पर लगे',
        'GST rate presets': 'जीएसटी दर प्रीसेट',
        'GST mode': 'जीएसटी मोड',
        'GST type': 'जीएसटी प्रकार',
        'Backspace': 'बैकस्पेस',
        'Remove item': 'आइटम हटाएं'
    };

    const uiTextOriginals = new WeakMap();
    const uiPlaceholderOriginals = new WeakMap();
    const uiAriaOriginals = new WeakMap();

    function uiTranslateText(root) {
        if (!root || !document.createTreeWalker) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent) return NodeFilter.FILTER_REJECT;
                if (parent.closest('script, style, noscript, textarea, .saved-item, .khata-bill, .ledger-pay-item, [data-no-i18n]')) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        let node = walker.nextNode();
        while (node) {
            const raw = node.nodeValue;
            if (uiLang === 'hi') {
                if (!uiTextOriginals.has(node)) uiTextOriginals.set(node, raw);
                const source = uiTextOriginals.get(node);
                const trimmed = source.trim().replace(/\s+/g, ' ');
                if (trimmed && UI_HI[trimmed]) {
                    const lead = (source.match(/^\s*/) || [''])[0];
                    const trail = (source.match(/\s*$/) || [''])[0];
                    node.nodeValue = lead + UI_HI[trimmed] + trail;
                }
            } else if (uiTextOriginals.has(node)) {
                node.nodeValue = uiTextOriginals.get(node);
            }
            node = walker.nextNode();
        }
    }

    function uiTranslateAttributes(root) {
        if (!root || !root.querySelectorAll) return;
        root.querySelectorAll('[placeholder]').forEach((el) => {
            if (!uiPlaceholderOriginals.has(el)) {
                uiPlaceholderOriginals.set(el, el.getAttribute('placeholder'));
            }
            const source = uiPlaceholderOriginals.get(el);
            el.setAttribute('placeholder', uiLang === 'hi' && UI_HI_PLACEHOLDER[source]
                ? UI_HI_PLACEHOLDER[source]
                : source);
        });
        root.querySelectorAll('[aria-label]').forEach((el) => {
            if (!uiAriaOriginals.has(el)) uiAriaOriginals.set(el, el.getAttribute('aria-label'));
            const source = uiAriaOriginals.get(el);
            el.setAttribute('aria-label', uiLang === 'hi' && UI_HI_ARIA[source]
                ? UI_HI_ARIA[source]
                : source);
        });
    }

    function applyUiLanguage() {
        document.documentElement.lang = uiLang === 'hi' ? 'hi' : 'en';
        document.title = L('Advanced Calculator', 'ब्याज कैलकुलेटर');
        document.querySelectorAll('.lang-opt').forEach((btn) => {
            const on = btn.dataset.lang === uiLang;
            btn.classList.toggle('on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        uiTranslateText(document.body);
        uiTranslateAttributes(document.body);
        document.querySelectorAll('.calc-help-btn span').forEach((span) => {
            span.textContent = L('How it works & example', 'यह कैसे काम करता है और उदाहरण');
        });
        // Dynamic dock/menu labels are created with L(), so rebuild them in
        // the new language instead of relying on cached text-node originals.
        renderBottomNav();
        updateAutoLockUi();
        if (invoiceEl('invoice-form')) {
            invoiceRenderItems(invoiceCollectItems());
            invoiceRoundButtonSync();
            if (invoiceCurrent) {
                invoiceRenderPaper();
                invoicePaidSync();
            }
        }
    }

    // ---------- per-calculator help ----------

    const HELP_CONTENT = {
        interest: {
            icon: 'bi-percent',
            title: 'Simple & Compound Interest',
            titleHi: 'साधारण और चक्रवृद्धि ब्याज',
            how: '<p><b>Simple interest</b> is charged only on the original principal. <b>Compound interest</b> is added back to the balance, so every period earns interest on the new amount.</p><p>Use the date range switch when you want exact days between two dates.</p>',
            howHi: '<p><b>साधारण ब्याज</b> सिर्फ मूलधन पर लगता है। <b>चक्रवृद्धि ब्याज</b> हर अवधि के बाद मूलधन में जुड़ जाता है, इसलिए अगली बार नई राशि पर ब्याज मिलता है।</p><p>दो तारीखों के बीच सही दिन चाहिए तो तारीख रेंज चालू करें।</p>',
            formula: 'SI = P × R × T / 100\nCI = P × (1 + R / (100 × n))^(n × T) − P',
            formulaHi: 'SI = P × R × T / 100\nCI = P × (1 + R / (100 × n))^(n × T) − P',
            example: '<b>₹50,000 at 10% for 2 years</b><br>Simple interest = ₹10,000 (total ₹60,000)<br>Compound interest, yearly = ₹10,500 (total ₹60,500)',
            exampleHi: '<b>₹50,000 पर 10% से 2 साल</b><br>साधारण ब्याज = ₹10,000 (कुल ₹60,000)<br>चक्रवृद्धि ब्याज, सालाना = ₹10,500 (कुल ₹60,500)',
            tip: 'Compounding more often (monthly vs yearly) gives a slightly higher total.',
            tipHi: 'ज़्यादा बार कंपाउंड होने पर (महीने में एक बार बनाम साल में एक बार) कुल राशि थोड़ी ज़्यादा बनती है।'
        },
        emi: {
            icon: 'bi-bank',
            title: 'EMI Calculator',
            titleHi: 'EMI कैलकुलेटर',
            how: '<p>EMI is the fixed monthly payment that repays a loan plus interest over the tenure. Early EMIs are mostly interest; later EMIs repay more principal.</p>',
            howHi: '<p>EMI वह तय मासिक किस्त है जो लोन और ब्याज को अवधि में चुका देती है। शुरुआती किस्तों में ब्याज ज़्यादा और बाद की किस्तों में मूलधन ज़्यादा होता है।</p>',
            formula: 'r = annual rate / 12 / 100\nEMI = P × r × (1 + r)^n / ((1 + r)^n − 1)',
            formulaHi: 'r = सालाना दर / 12 / 100\nEMI = P × r × (1 + r)^n / ((1 + r)^n − 1)',
            example: '<b>₹5,00,000 at 10% for 5 years</b><br>Monthly EMI ≈ ₹10,624<br>Total interest ≈ ₹1,37,440',
            exampleHi: '<b>₹5,00,000 पर 10% से 5 साल</b><br>मासिक EMI ≈ ₹10,624<br>कुल ब्याज ≈ ₹1,37,440',
            tip: 'A longer tenure lowers the EMI but increases total interest.',
            tipHi: 'लंबी अवधि EMI कम करती है, लेकिन कुल ब्याज बढ़ा देती है।'
        },
        settlement: {
            icon: 'bi-wallet2',
            title: 'Settlement Summary',
            titleHi: 'सेटलमेंट सारांश',
            how: '<p><b>Forward:</b> enter the collection, total charges and SettleNow charges. The calculator shows what is available for settlement and the effective charge percentage.</p><p><b>Reverse:</b> enter the collection and the amount available. It works out the total deduction and the effective percentage.</p>',
            howHi: '<p><b>फॉरवर्ड:</b> कलेक्शन, कुल चार्ज और SettleNow चार्ज डालें। कैलकुलेटर दिखाता है कि सेटलमेंट के लिए कितना उपलब्ध है और प्रभावी चार्ज प्रतिशत क्या है।</p><p><b>रिवर्स:</b> कलेक्शन और उपलब्ध राशि डालें। यह कुल कटौती और प्रभावी प्रतिशत निकालता है।</p>',
            formula: 'Available = Collection − Total charges − SettleNow charges\nEffective % = (Collection − Available) / Collection × 100',
            formulaHi: 'उपलब्ध = कलेक्शन − कुल चार्ज − SettleNow चार्ज\nप्रभावी % = (कलेक्शन − उपलब्ध) / कलेक्शन × 100',
            example: '<b>Forward example</b><br>Collection ₹1,00,000 − charges ₹3,000 − SettleNow ₹1,000<br>Available = ₹96,000',
            exampleHi: '<b>फॉरवर्ड उदाहरण</b><br>कलेक्शन ₹1,00,000 − चार्ज ₹3,000 − SettleNow ₹1,000<br>उपलब्ध = ₹96,000',
            extra: '<b>Reverse example</b><br>Collection ₹1,00,000 and available ₹96,000<br>Total deduction = ₹4,000 → effective charges = 4%',
            extraHi: '<b>रिवर्स उदाहरण</b><br>कलेक्शन ₹1,00,000 और उपलब्ध ₹96,000<br>कुल कटौती = ₹4,000 → प्रभावी चार्ज = 4%',
            tip: 'Use forward mode to quote a payout. Use reverse mode to verify a payout someone else quoted.',
            tipHi: 'किसी को राशि बताने के लिए फॉरवर्ड मोड इस्तेमाल करें। किसी और के बताए पेआउट को जांचने के लिए रिवर्स मोड।'
        },
        split: {
            icon: 'bi-people-fill',
            title: 'Bill Split',
            titleHi: 'बिल स्प्लिट',
            how: '<p>Enter the bill, number of people and choose how to divide it: equal, custom amounts, percentage share, ratio, or item-wise. Tax, tip and discount are applied before the final shares.</p>',
            howHi: '<p>बिल, लोगों की संख्या डालें और बांटने का तरीका चुनें: बराबर, कस्टम राशि, प्रतिशत हिस्सा, अनुपात या आइटम के हिसाब से। टैक्स, टिप और छूट के बाद अंतिम हिस्से बनते हैं।</p>',
            formula: 'Grand total = Bill + Tax% + Tip% − Discount\nShare = person subtotal + proportional tax/tip',
            formulaHi: 'कुल = बिल + टैक्स% + टिप% − छूट\nहिस्सा = व्यक्ति का सबटोटल + अनुपातिक टैक्स/टिप',
            example: '<b>₹1,200 bill, 4 people, 5% tax, 10% tip</b><br>Each subtotal ₹300; tax ₹60 and tip ₹120 overall<br>Grand total ₹1,380 → ₹345 per person',
            exampleHi: '<b>₹1,200 बिल, 4 लोग, 5% टैक्स, 10% टिप</b><br>हर व्यक्ति का सबटोटल ₹300; कुल टैक्स ₹60 और टिप ₹120<br>कुल ₹1,380 → हर व्यक्ति ₹345',
            extra: '<b>More modes</b><br>% Share: 50/30/20 on ₹1,000 → ₹500 / ₹300 / ₹200<br>Ratio 2:1:1 on ₹800 → ₹400 / ₹200 / ₹200<br>Items: each person pays for the items assigned to them.',
            extraHi: '<b>और मोड</b><br>% हिस्सा: ₹1,000 पर 50/30/20 → ₹500 / ₹300 / ₹200<br>अनुपात 2:1:1, ₹800 पर → ₹400 / ₹200 / ₹200<br>आइटम: हर व्यक्ति अपने चुने आइटम का भुगतान करता है।',
            tip: 'Turn on proportional tax/tip to make shares fair when people order different amounts.',
            tipHi: 'अलग-अलग ऑर्डर पर हिस्से सही रखने के लिए अनुपातिक टैक्स/टिप चालू करें।'
        },
        discount: {
            icon: 'bi-tags-fill',
            title: 'Discount Calculator',
            titleHi: 'छूट कैलकुलेटर',
            how: '<p>Enter the MRP and the discount percentage to see the saving and the final selling price. Preset chips fill common discounts instantly.</p>',
            howHi: '<p>MRP और छूट प्रतिशत डालें। बचत और अंतिम बिक्री कीमत दिखेगी। क्विक प्रीसेट से आम छूट तुरंत भर सकते हैं।</p>',
            formula: 'Discount amount = MRP × Discount% / 100\nFinal price = MRP − Discount amount',
            formulaHi: 'छूट राशि = MRP × छूट% / 100\nअंतिम कीमत = MRP − छूट राशि',
            example: '<b>₹1,000 at 20% off</b><br>You save ₹200 → final price ₹800',
            exampleHi: '<b>₹1,000 पर 20% छूट</b><br>बचत ₹200 → अंतिम कीमत ₹800',
            tip: 'Two 10% discounts are not 20% — they stack on the reduced price.',
            tipHi: 'दो बार 10% छूट, 20% नहीं होती — दूसरी छूट घटी हुई कीमत पर लगती है।'
        },
        invoice: {
            icon: 'bi-receipt-cutoff',
            title: 'GST Invoice / Bill',
            titleHi: 'जीएसटी बिल / इनवॉइस',
            how: '<p>Add your shop details once, then enter items for each sale. Choose whether GST is extra or already included, pick CGST + SGST (same state) or IGST (other state), and the bill is ready to share.</p><p>Add a UPI ID to print a payment QR on the bill. Save the bill, or mark it paid to move it straight into Bill Clear.</p>',
            howHi: '<p>अपनी दुकान की जानकारी एक बार भरें, फिर हर बिक्री के आइटम डालें। चुनें कि जीएसटी अलग है या कीमत में शामिल है, और CGST + SGST (उसी राज्य) या IGST (दूसरा राज्य) चुनें।</p><p>UPI ID जोड़ने पर बिल पर भुगतान QR बनता है। बिल सेव करें या भुगतान हुआ दबाकर सीधे बिल क्लियर में भेजें।</p>',
            formula: 'Taxable = Subtotal − Discount\nGST extra: Total = Taxable + GST\nGST included: Taxable = Total × 100 / (100 + GST%)\nCGST = SGST = GST / 2',
            formulaHi: 'कर योग्य = सबटोटल − छूट\nजीएसटी अलग: कुल = कर योग्य + जीएसटी\nजीएसटी शामिल: कर योग्य = कुल × 100 / (100 + जीएसटी%)\nCGST = SGST = जीएसटी / 2',
            example: '<b>2 kg rice at ₹100, GST 18% extra</b><br>Subtotal ₹200 → CGST ₹18 + SGST ₹18<br>Total ₹236<br>With round-off → ₹236',
            exampleHi: '<b>2 किलो चावल ₹100 प्रति किलो, जीएसटी 18% अलग</b><br>सबटोटल ₹200 → CGST ₹18 + SGST ₹18<br>कुल ₹236<br>राउंड ऑफ के साथ → ₹236',
            extra: '<b>GST included example</b><br>Customer pays ₹236 with 18% included → taxable ₹200, GST ₹36',
            extraHi: '<b>जीएसटी शामिल उदाहरण</b><br>ग्राहक ₹236 देता है जिसमें 18% शामिल है → कर योग्य ₹200, जीएसटी ₹36',
            tip: 'Use CGST + SGST for sales inside your state and IGST for inter-state sales. Check the GSTIN before sharing a tax invoice.',
            tipHi: 'अपने राज्य के अंदर बिक्री पर CGST + SGST और दूसरे राज्य की बिक्री पर IGST चुनें। टैक्स इनवॉइस शेयर करने से पहले GSTIN जांचें।'
        },
        compare: {
            icon: 'bi-bar-chart-line',
            title: 'Simple vs Compound',
            titleHi: 'साधारण बनाम चक्रवृद्धि',
            how: '<p>Compare both interest types side by side for the same principal, rate and time. The difference card shows how much more compound interest earns.</p>',
            howHi: '<p>एक ही मूलधन, दर और समय पर दोनों ब्याज प्रकार साथ देखें। अंतर कार्ड बताता है कि चक्रवृद्धि से कितना ज़्यादा मिलता है।</p>',
            formula: 'SI = P × R × T / 100\nCI = P × (1 + R/100)^T − P',
            formulaHi: 'SI = P × R × T / 100\nCI = P × (1 + R/100)^T − P',
            example: '<b>₹1,00,000 at 10% for 3 years</b><br>Simple interest ₹30,000 (total ₹1,30,000)<br>Compound interest ₹33,100 (total ₹1,33,100)<br>Compound earns ₹3,100 more',
            exampleHi: '<b>₹1,00,000 पर 10% से 3 साल</b><br>साधारण ब्याज ₹30,000 (कुल ₹1,30,000)<br>चक्रवृद्धि ब्याज ₹33,100 (कुल ₹1,33,100)<br>चक्रवृद्धि से ₹3,100 ज़्यादा',
            tip: 'The gap grows quickly as the time period increases.',
            tipHi: 'समय बढ़ने के साथ यह अंतर तेज़ी से बढ़ता है।'
        },
        normal: {
            icon: 'bi-grid-3x3-gap-fill',
            title: 'Normal Calculator',
            titleHi: 'सामान्य कैलकुलेटर',
            how: '<p>Use the keypad for everyday maths with + − × ÷ and %. The save pill appears after a result so you can keep the calculation in Saved.</p>',
            howHi: '<p>रोज़मर्रा के गणित के लिए + − × ÷ और % के साथ कीपैड इस्तेमाल करें। परिणाम आने के बाद सेव बटन दिखता है, जिससे गणना सेव हो जाती है।</p>',
            formula: '(2,500 + 750) × 3 = 9,750',
            formulaHi: '(2,500 + 750) × 3 = 9,750',
            example: '<b>Shop total:</b> (2,500 + 750) × 3 = ₹9,750<br>Then tap Save and add a party, folder or tag.',
            exampleHi: '<b>दुकान का कुल:</b> (2,500 + 750) × 3 = ₹9,750<br>फिर Save दबाएं और पार्टी, फोल्डर या टैग जोड़ें।',
            tip: 'Long press is not needed — one tap per key. Use Clear to start over.',
            tipHi: 'देर तक दबाने की ज़रूरत नहीं — हर बटन एक टैप। नई शुरुआत के लिए Clear दबाएं।'
        }
    };

    const CALC_HELP_IDS = ['interest', 'emi', 'settlement', 'compare', 'split', 'discount', 'invoice', 'normal'];

    function injectHelpButtons() {
        CALC_HELP_IDS.forEach((id) => {
            const section = savedEl(id);
            if (!section || section.querySelector('.calc-help-btn')) return;
            const row = document.createElement('div');
            row.className = 'calc-help-row';
            row.innerHTML = `<button type="button" class="calc-help-btn" data-help="${id}">
                <i class="bi bi-lightbulb-fill"></i>
                <span>${L('How it works & example', 'यह कैसे काम करता है और उदाहरण')}</span>
                <i class="bi bi-chevron-right"></i>
            </button>`;
            section.insertBefore(row, section.firstChild);
        });
    }

    function helpBlock(title, html) {
        return `<section class="help-block"><h3>${escapeHtml(title)}</h3><div>${html}</div></section>`;
    }

    function openHelpSheet(id) {
        const content = HELP_CONTENT[id] || HELP_CONTENT.interest;
        const title = savedEl('help-sheet-title');
        const body = savedEl('help-sheet-body');
        if (!title || !body) return;
        title.textContent = L(content.title, content.titleHi);
        body.innerHTML =
            `<div class="help-hero"><span><i class="bi ${content.icon}"></i></span><p>${L(content.how, content.howHi)}</p></div>` +
            helpBlock(L('Formula', 'फॉर्मूला'), `<pre class="help-formula">${escapeHtml(L(content.formula, content.formulaHi))}</pre>`) +
            helpBlock(L('Example', 'उदाहरण'), `<div class="help-example">${L(content.example, content.exampleHi)}</div>`) +
            (content.extra ? `<div class="help-extra">${L(content.extra, content.extraHi)}</div>` : '') +
            helpBlock(L('Good to know', 'अच्छी बातें'), `<p>${L(content.tip, content.tipHi)}</p>`);
        savedEl('help-sheet-overlay').classList.remove('hidden');
        syncSavedBodyLock();
    }

    function closeHelpSheet() {
        const overlay = savedEl('help-sheet-overlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        overlay.classList.add('hidden');
        syncSavedBodyLock();
    }

    // ---------- first-run tour ----------

    const TOUR_STEPS = [
        {
            icon: 'bi-calculator-fill',
            title: 'Calculate anything',
            titleHi: 'कुछ भी हिसाब करें',
            text: 'Interest, EMI, settlement, split, discount, compare and a normal calculator — all offline.',
            textHi: 'ब्याज, EMI, सेटलमेंट, स्प्लिट, छूट, तुलना और सामान्य कैलकुलेटर — सब ऑफलाइन।'
        },
        {
            icon: 'bi-journal-text',
            title: 'Save it or track udhaar',
            titleHi: 'सेव करें या उधार ट्रैक करें',
            text: 'The save pill keeps any calculation. Khata tracks party-wise bills, part payments and due dates.',
            textHi: 'सेव बटन किसी भी गणना को रखता है। खाता पार्टी-वार बिल, आंशिक भुगतान और देय तिथि ट्रैक करता है।'
        },
        {
            icon: 'bi-shield-lock-fill',
            title: 'Private and portable',
            titleHi: 'निजी और सुरक्षित',
            text: 'Your data stays encrypted on this phone. App Lock protects it, and one password backup moves it safely.',
            textHi: 'आपका डेटा इस फोन पर एन्क्रिप्टेड रहता है। ऐप लॉक सुरक्षा देता है और एक पासवर्ड वाला बैकअप इसे सुरक्षित ले जाता है।'
        }
    ];

    let tourIndex = 0;

    function renderTourStep() {
        const step = TOUR_STEPS[tourIndex] || TOUR_STEPS[0];
        const count = savedEl('tour-count');
        const icon = savedEl('tour-icon');
        const title = savedEl('tour-title');
        const text = savedEl('tour-text');
        const dots = savedEl('tour-dots');
        const next = savedEl('tour-next');
        if (count) count.textContent = L(`${tourIndex + 1} of ${TOUR_STEPS.length}`, `${TOUR_STEPS.length} में से ${tourIndex + 1}`);
        if (icon) icon.innerHTML = `<i class="bi ${step.icon}"></i>`;
        if (title) title.textContent = L(step.title, step.titleHi);
        if (text) text.textContent = L(step.text, step.textHi);
        if (dots) dots.innerHTML = TOUR_STEPS.map((entry, index) =>
            `<span class="${index === tourIndex ? 'on' : ''}"></span>`
        ).join('');
        if (next) next.textContent = tourIndex === TOUR_STEPS.length - 1
            ? L('Start using', 'इस्तेमाल शुरू करें')
            : L('Next', 'आगे');
    }

    function startTour(manual) {
        if (appLocked) return;
        if (manual) {
            try { localStorage.removeItem('ic_tour_done_v1'); } catch (e) {}
        }
        tourIndex = 0;
        renderTourStep();
        savedEl('app-tour')?.classList.remove('hidden');
        syncSavedBodyLock();
    }

    function endTour() {
        savedEl('app-tour')?.classList.add('hidden');
        try { localStorage.setItem('ic_tour_done_v1', '1'); } catch (e) {}
        syncSavedBodyLock();
    }

    function tourNext() {
        if (tourIndex >= TOUR_STEPS.length - 1) {
            endTour();
            showAppToast(L('You are ready', 'आप तैयार हैं'));
            return;
        }
        tourIndex += 1;
        renderTourStep();
    }

    function maybeStartTour() {
        if (appLocked) return;
        let done = false;
        try { done = localStorage.getItem('ic_tour_done_v1') === '1'; } catch (e) {}
        if (done) return;
        if (isSavedPageOpen()) return;
        startTour(false);
    }

    function initUiLanguageFeature() {
        savedEl('lang-row')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-lang]');
            if (!btn) return;
            const lang = btn.dataset.lang === 'hi' ? 'hi' : 'en';
            if (lang === uiLang) return;
            setUiLang(lang);
            applyUiLanguage();
            renderSavedLists();
            renderLedger();
            renderHistory();
            updateExportPage();
            updateBackupPage();
            applyUiLanguage();
            showAppToast(lang === 'hi' ? 'भाषा बदल गई' : 'Language updated');
        });
        savedEl('open-tour-row')?.addEventListener('click', () => {
            playClickSound();
            savedEl('settings-panel')?.classList.add('hidden');
            startTour(true);
        });
        document.addEventListener('click', (e) => {
            const helpBtn = e.target.closest('[data-help]');
            if (helpBtn) {
                playClickSound();
                openHelpSheet(helpBtn.dataset.help);
            }
        });
        savedEl('help-sheet-close')?.addEventListener('click', closeHelpSheet);
        savedEl('help-sheet-ok')?.addEventListener('click', closeHelpSheet);
        savedEl('help-sheet-overlay')?.addEventListener('click', (e) => {
            if (e.target === savedEl('help-sheet-overlay')) closeHelpSheet();
        });
        savedEl('tour-next')?.addEventListener('click', tourNext);
        savedEl('tour-skip')?.addEventListener('click', endTour);

        applyUiLanguage();
        injectHelpButtons();
        setTimeout(maybeStartTour, 1400);
    }



    const LEDGER_FILTERS = ['all', 'unpaid', 'partial', 'overdue', 'paid'];

    function ledgerLang() {
        return uiLang === 'hi' ? 'hi' : 'en';
    }

    function ledgerMoney(value) {
        const core = ledgerCore();
        return core ? core.formatMoney(value) : String(value);
    }

    function ledgerBillById(id) {
        id = Number(id);
        return ledgerBills.find(bill => Number(bill.id) === id) || null;
    }

    function ledgerRelatedBills(bill) {
        const core = ledgerCore();
        if (!core || !bill) return [];
        const key = core.partyKey(bill);
        return ledgerBills.filter(entry => core.partyKey(entry) === key);
    }

    function ledgerNextId(preferred) {
        const used = new Set(ledgerBills.map(bill => Number(bill.id)));
        let id = Number(preferred);
        if (!Number.isFinite(id) || id <= 0) id = Date.now();
        let bump = 0;
        while (used.has(id)) {
            bump += 1;
            id = Date.now() + bump;
        }
        return id;
    }

    function ledgerDueText(bill) {
        const core = ledgerCore();
        if (!core) return '';
        if (!bill.dueDate) return L('No due date', 'देय तिथि नहीं');
        const today = core.todayIso();
        if (bill.dueDate < today && core.statusKey(bill) !== 'paid') {
            const start = core.dateFromIso(bill.dueDate);
            const now = core.dateFromIso(today);
            const days = Math.max(1, Math.round((now - start) / 86400000));
            return L(
                `${days} day${days === 1 ? '' : 's'} overdue`,
                `${days} दिन ओवरड्यू`
            );
        }
        if (bill.dueDate === today) return L('Due today', 'आज देय');
        return L('Due ', 'देय ') + core.formatDate(bill.dueDate, ledgerLang());
    }

    function ledgerStatusClass(bill) {
        const core = ledgerCore();
        return core ? core.statusKey(bill) : 'unpaid';
    }

    function ledgerStatusText(bill) {
        const core = ledgerCore();
        return core ? core.statusLabel(bill, ledgerLang()) : '';
    }

    function ledgerInitial(name) {
        const text = String(name || '').trim();
        return text ? text.charAt(0).toUpperCase() : '#';
    }

    function updateLedgerBadge() {
        const badge = savedEl('khata-count-badge');
        if (!badge) return;
        const core = ledgerCore();
        const summary = core ? core.summary(ledgerBills) : { openBills: 0, pending: 0 };
        badge.textContent = String(summary.openBills);
        badge.title = summary.pending > 0
            ? L(`${ledgerMoney(summary.pending)} pending`, `${ledgerMoney(summary.pending)} बाकी`)
            : L('No pending dues', 'कोई बकाया नहीं');
        updateExportPage();
    }

    function ledgerFilterCounts() {
        const core = ledgerCore();
        const counts = { all: ledgerBills.length, unpaid: 0, partial: 0, paid: 0, overdue: 0 };
        if (!core) return counts;
        ledgerBills.forEach((bill) => {
            const status = core.statusKey(bill);
            counts[status] += 1;
            if (core.isOverdue(bill)) counts.overdue += 1;
        });
        return counts;
    }

    function renderLedgerDash() {
        const dash = savedEl('khata-dash');
        if (!dash) return;
        const core = ledgerCore();
        if (!core) {
            dash.innerHTML = '';
            return;
        }
        const s = core.summary(ledgerBills);
        const billed = s.totalBilled;
        const pct = billed > 0 ? Math.max(0, Math.min(100, Math.round((s.collected / billed) * 100))) : 0;
        dash.innerHTML = `
            <button type="button" class="khata-stat wide" data-kfilter="all">
                <span class="ks-top"><i class="bi bi-journal-text"></i><em>${L('Pending udhaar', 'बाकी उधार')}</em></span>
                <span class="ks-value">${escapeHtml(ledgerMoney(s.pending))}</span>
                <span class="ks-sub">${s.openBills} ${L(s.openBills === 1 ? 'open bill' : 'open bills', 'बाकी बिल')} · ${s.parties} ${L(s.parties === 1 ? 'party' : 'parties', 'पार्टी')}</span>
                <span class="khata-bar"><span style="width:${pct}%"></span></span>
                <span class="ks-legend"><span>${L('Collected', 'जमा')} ${escapeHtml(ledgerMoney(s.collected))}</span><span>${L('Billed', 'कुल बिल')} ${escapeHtml(ledgerMoney(billed))}</span></span>
            </button>
            <button type="button" class="khata-stat danger" data-kfilter="overdue">
                <span class="ks-top"><i class="bi bi-alarm-fill"></i><em>${L('Overdue', 'ओवरड्यू')}</em></span>
                <span class="ks-value${s.overdueAmount > 0 ? ' red' : ''}">${escapeHtml(ledgerMoney(s.overdueAmount))}</span>
                <span class="ks-sub">${s.overdueBills} ${L(s.overdueBills === 1 ? 'bill late' : 'bills late', 'बिल देर से')}</span>
            </button>
            <button type="button" class="khata-stat" data-kfilter="paid">
                <span class="ks-top"><i class="bi bi-cash-stack"></i><em>${L('Collected', 'जमा')}</em></span>
                <span class="ks-value green">${escapeHtml(ledgerMoney(s.collected))}</span>
                <span class="ks-sub">${s.paidCount} ${L(s.paidCount === 1 ? 'bill closed' : 'bills closed', 'बिल चुकता')}</span>
            </button>`;
    }

    function renderLedgerFilters() {
        const box = savedEl('khata-filters');
        if (!box) return;
        const counts = ledgerFilterCounts();
        const defs = [
            ['all', L('All', 'सभी'), 'bi-grid-3x3-gap-fill'],
            ['unpaid', L('Unpaid', 'बाकी'), 'bi-circle'],
            ['partial', L('Partial', 'कुछ जमा'), 'bi-circle-half'],
            ['overdue', L('Overdue', 'ओवरड्यू'), 'bi-alarm'],
            ['paid', L('Paid', 'चुकता'), 'bi-check2-circle']
        ];
        box.innerHTML = defs.map(([key, label, icon]) =>
            `<button type="button" class="khata-filter${ledgerFilter === key ? ' on' : ''}" data-kfilter="${key}" aria-pressed="${ledgerFilter === key ? 'true' : 'false'}">
                <i class="bi ${icon}"></i>${escapeHtml(label)}<span>${counts[key]}</span>
            </button>`
        ).join('');
    }

    function renderLedgerCard(bill) {
        const core = ledgerCore();
        if (!core) return '';
        const total = core.toAmount(bill.total);
        const paid = core.paidAmount(bill);
        const remaining = core.remainingAmount(bill);
        const status = core.statusKey(bill);
        const statusText = ledgerStatusText(bill);
        const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
        const dueClass = dueIsLate(bill) ? ' late' : '';
        const number = bill.number
            ? `<span class="khata-meta"><i class="bi bi-hash"></i>${escapeHtml(bill.number)}</span>`
            : '';
        const phone = bill.phone
            ? `<small>${escapeHtml(bill.phone)}</small>`
            : '';
        const payCount = bill.payments.length;
        const paySub = payCount
            ? L(`${payCount} payment${payCount === 1 ? '' : 's'} recorded`, `${payCount} भुगतान दर्ज`)
            : L('No payments yet', 'अभी कोई भुगतान नहीं');

        return `<article class="khata-bill ${status}" data-id="${Number(bill.id)}">
            <div class="khata-bill-head">
                <div class="khata-party">
                    <span class="khata-avatar" aria-hidden="true">${escapeHtml(ledgerInitial(bill.party || bill.phone))}</span>
                    <div class="khata-party-text">
                        <b>${escapeHtml(core.partyName(bill))}</b>
                        ${phone}
                    </div>
                </div>
                <span class="khata-status ${status}">${escapeHtml(statusText)}</span>
            </div>
            <div class="khata-meta-row">
                ${number}
                <span class="khata-meta${dueClass}"><i class="bi bi-calendar-event"></i>${escapeHtml(ledgerDueText(bill))}</span>
                ${bill.mode ? `<span class="khata-meta"><i class="bi bi-wallet2"></i>${escapeHtml(bill.mode)}</span>` : ''}
            </div>
            <div class="khata-amounts">
                <div><small>${L('Total', 'कुल')}</small><b>${escapeHtml(ledgerMoney(total))}</b></div>
                <div><small>${L('Paid', 'जमा')}</small><b class="green">${escapeHtml(ledgerMoney(paid))}</b></div>
                <div><small>${L('Due', 'बाकी')}</small><b class="${remaining > 0 ? 'red' : 'green'}">${escapeHtml(ledgerMoney(remaining))}</b></div>
            </div>
            <div class="khata-bar"><span style="width:${pct}%"></span></div>
            <div class="khata-pay-sub"><span>${escapeHtml(paySub)}</span><span>${pct}%</span></div>
            ${bill.notes ? `<p class="khata-notes">${escapeHtml(bill.notes)}</p>` : ''}
            <div class="khata-actions">
                <button type="button" data-lact="pay"${status === 'paid' ? ' disabled' : ''}><i class="bi bi-cash-coin"></i>${L('Payment', 'भुगतान')}</button>
                <button type="button" data-lact="share"><i class="bi bi-whatsapp"></i>${L('Statement', 'स्टेटमेंट')}</button>
                <button type="button" class="ka-icon" data-lact="edit" aria-label="${L('Edit bill', 'बिल बदलें')}"><i class="bi bi-pencil-fill"></i></button>
                <button type="button" class="ka-icon danger" data-lact="del" aria-label="${L('Delete bill', 'बिल हटाएं')}"><i class="bi bi-trash3-fill"></i></button>
            </div>
        </article>`;
    }

    function dueIsLate(bill) {
        const core = ledgerCore();
        return !!(core && core.isOverdue(bill));
    }

    function renderLedgerList() {
        const list = savedEl('khata-list');
        if (!list) return;
        const core = ledgerCore();
        if (!core) {
            list.innerHTML = '';
            return;
        }
        const filtered = core.sortBills(core.filterBills(ledgerBills, ledgerFilter, ledgerQuery));
        const status = savedEl('khata-filter-status');
        if (status) {
            const active = ledgerFilter !== 'all' || ledgerQuery.trim() !== '';
            status.hidden = !active || ledgerBills.length === 0;
            status.textContent = active
                ? L(`${filtered.length} of ${ledgerBills.length} bills`, `${ledgerBills.length} में से ${filtered.length} बिल`)
                : '';
        }

        if (!ledgerBills.length) {
            list.innerHTML = `<div class="khata-empty">
                <span class="khata-empty-ico"><i class="bi bi-journal-plus"></i></span>
                <b>${L('No bills yet', 'अभी कोई बिल नहीं')}</b>
                <small>${L('Add your first udhaar and track part payments.', 'पहला उधार जोड़ें और आंशिक भुगतान ट्रैक करें।')}</small>
                <button type="button" class="saved-btn primary" data-lact-add><i class="bi bi-plus-lg"></i> ${L('Add bill', 'बिल जोड़ें')}</button>
            </div>`;
            return;
        }
        if (!filtered.length) {
            list.innerHTML = `<div class="khata-empty small">
                <b>${L('No bills match', 'कोई बिल नहीं मिला')}</b>
                <small>${L('Try another status or search word.', 'दूसरा स्टेटस या शब्द आज़माएं।')}</small>
                <button type="button" class="saved-btn soft" data-kclear><i class="bi bi-x-circle"></i> ${L('Clear filters', 'फ़िल्टर हटाएं')}</button>
            </div>`;
            return;
        }
        list.innerHTML = `<div class="khata-list-head"><b>${L('Bills', 'बिल')}</b><span>${filtered.length}</span></div>` +
            filtered.map(renderLedgerCard).join('');
    }

    function renderLedger() {
        if (appLocked) return;
        updateLedgerBadge();
        if (!ledgerLoaded) return;
        renderLedgerDash();
        renderLedgerFilters();
        renderLedgerList();
    }

    function clearLedgerFilters() {
        ledgerFilter = 'all';
        ledgerQuery = '';
        const input = savedEl('khata-search-input');
        if (input) input.value = '';
        renderLedger();
    }

    // ---------- bill + payment sheet ----------

    function ledgerSheetError(message) {
        const box = savedEl('ledger-sheet-error');
        if (!box) return;
        box.hidden = !message;
        box.textContent = message || '';
    }

    function ledgerDraftTotal() {
        const core = ledgerCore();
        const input = savedEl('ledger-total');
        return core && input ? core.toAmount(input.value) : 0;
    }

    function ledgerDraftPaid() {
        if (!ledgerDraft) return 0;
        const core = ledgerCore();
        if (!core) return 0;
        let sum = 0;
        ledgerDraft.payments.forEach((payment) => { sum += core.toAmount(payment.amount); });
        return core.roundMoney(sum);
    }

    function updateLedgerSheetTotals() {
        const core = ledgerCore();
        if (!core || !ledgerDraft) return;
        const paid = ledgerDraftPaid();
        const total = ledgerDraftTotal();
        const remaining = core.roundMoney(Math.max(0, total - paid));
        const paidEl = savedEl('ledger-paid-total');
        const remainEl = savedEl('ledger-remaining');
        if (paidEl) paidEl.textContent = core.formatMoney(paid);
        if (remainEl) {
            remainEl.textContent = core.formatMoney(remaining);
            remainEl.classList.toggle('green', remaining === 0 && total > 0);
            remainEl.classList.toggle('red', remaining > 0);
        }
    }

    function renderLedgerSheetPayments() {
        const box = savedEl('ledger-pay-list');
        if (!box || !ledgerDraft) return;
        const core = ledgerCore();
        if (!core) return;
        if (!ledgerDraft.payments.length) {
            box.innerHTML = `<div class="ledger-pay-empty">${L('No payments yet — add the first one below.', 'अभी कोई भुगतान नहीं — नीचे पहला जोड़ें।')}</div>`;
        } else {
            const sorted = ledgerDraft.payments.slice().sort((a, b) => (a.at || 0) - (b.at || 0));
            box.innerHTML = sorted.map((payment) => `<div class="ledger-pay-item" data-payid="${Number(payment.id)}">
                <span class="lp-ico"><i class="bi ${payment.mode === 'UPI' ? 'bi-phone' : payment.mode === 'Card' ? 'bi-credit-card-2-front' : 'bi-cash'}"></i></span>
                <span class="lp-text">
                    <b>${escapeHtml(core.formatMoney(payment.amount))}</b>
                    <small>${escapeHtml(core.formatDate(new Date(payment.at), ledgerLang()))} · ${escapeHtml(payment.mode)}${payment.note ? ' · ' + escapeHtml(payment.note) : ''}</small>
                </span>
                <button type="button" class="lp-del" data-paydel="${Number(payment.id)}" aria-label="${L('Remove payment', 'भुगतान हटाएं')}"><i class="bi bi-x-lg"></i></button>
            </div>`).join('');
        }
        updateLedgerSheetTotals();
    }

    function setLedgerPayDateToday() {
        const input = savedEl('ledger-pay-date');
        const core = ledgerCore();
        if (input && core) input.value = core.todayIso();
    }

    function openLedgerSheet(mode, bill, options) {
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'डेटा लॉक है — पहले नई शुरुआत करें'));
            return;
        }
        if (!ledgerCore()) {
            showAppToast(L('Ledger is not available', 'खाता उपलब्ध नहीं है'));
            return;
        }
        const isEdit = mode === 'edit' && bill;
        ledgerDraft = {
            id: isEdit ? Number(bill.id) : null,
            party: isEdit ? bill.party : '',
            phone: isEdit ? bill.phone : '',
            number: isEdit ? bill.number : '',
            total: isEdit ? bill.total : '',
            dueDate: isEdit ? bill.dueDate : '',
            mode: isEdit ? bill.mode : 'Cash',
            notes: isEdit ? bill.notes : '',
            payments: isEdit ? bill.payments.map(payment => ({ ...payment })) : [],
            createdAt: isEdit ? bill.createdAt : Date.now(),
            updatedAt: Date.now()
        };

        savedEl('ledger-sheet-title').textContent = isEdit
            ? L('Edit Bill', 'बिल बदलें')
            : L('New Bill', 'नया बिल');
        savedEl('ledger-party').value = ledgerDraft.party;
        savedEl('ledger-phone').value = ledgerDraft.phone;
        savedEl('ledger-number').value = ledgerDraft.number;
        savedEl('ledger-total').value = ledgerDraft.total === '' ? '' : String(ledgerDraft.total);
        savedEl('ledger-due').value = ledgerDraft.dueDate || '';
        savedEl('ledger-mode').value = ledgerDraft.mode || 'Cash';
        savedEl('ledger-notes').value = ledgerDraft.notes;
        savedEl('ledger-pay-amount').value = '';
        savedEl('ledger-pay-mode').value = 'Cash';
        savedEl('ledger-pay-note').value = '';
        setLedgerPayDateToday();
        ledgerSheetError('');

        const foot = savedEl('ledger-sheet-foot');
        if (foot) {
            foot.innerHTML = (isEdit
                ? `<button type="button" class="saved-btn soft" id="ledger-delete"><i class="bi bi-trash3-fill"></i> ${L('Delete', 'हटाएं')}</button>`
                : `<button type="button" class="saved-btn soft" id="ledger-cancel">${L('Cancel', 'रद्द')}</button>`) +
                `<button type="button" class="saved-btn primary grow" id="ledger-save"><i class="bi bi-check-lg"></i> ${isEdit ? L('Save changes', 'बदलाव सेव करें') : L('Save bill', 'बिल सेव करें')}</button>`;
        }

        renderLedgerSheetPayments();
        const overlay = savedEl('ledger-sheet-overlay');
        overlay.classList.remove('hidden');
        syncSavedBodyLock();
        setTimeout(() => {
            if (options && options.focusPay) {
                const amount = savedEl('ledger-pay-amount');
                const form = document.querySelector('.ledger-pay-form');
                if (form && form.scrollIntoView) form.scrollIntoView({ block: 'center' });
                if (amount) amount.focus();
            } else {
                savedEl('ledger-party')?.focus();
            }
        }, 250);
    }

    function closeLedgerSheet() {
        const overlay = savedEl('ledger-sheet-overlay');
        if (!overlay || overlay.classList.contains('hidden')) return;
        const active = document.activeElement;
        if (active && active.closest && active.closest('#ledger-sheet-overlay')) active.blur();
        overlay.classList.add('hidden');
        ledgerDraft = null;
        ledgerSheetError('');
        syncSavedBodyLock();
    }

    function addLedgerPaymentFromForm() {
        const core = ledgerCore();
        if (!core || !ledgerDraft) return;
        const amountInput = savedEl('ledger-pay-amount');
        const amount = core.toAmount(amountInput ? amountInput.value : '');
        if (!(amount > 0)) {
            ledgerSheetError(L('Enter a payment amount', 'भुगतान राशि डालें'));
            amountInput?.focus();
            return;
        }
        const total = ledgerDraftTotal();
        const already = ledgerDraftPaid();
        if (total > 0 && core.roundMoney(already + amount) > core.roundMoney(total + 0.009)) {
            ledgerSheetError(L('Payment is more than the remaining due', 'भुगतान बाकी राशि से ज़्यादा है'));
            amountInput?.focus();
            return;
        }
        const dateValue = savedEl('ledger-pay-date')?.value || core.todayIso();
        const date = core.dateFromIso(dateValue);
        const note = (savedEl('ledger-pay-note')?.value || '').trim();
        ledgerDraft.payments.push({
            id: Date.now() + Math.floor(Math.random() * 1000),
            amount,
            at: date ? date.getTime() : Date.now(),
            mode: core.normalizeMode(savedEl('ledger-pay-mode')?.value),
            note: note.slice(0, 160)
        });
        if (amountInput) amountInput.value = '';
        const noteEl = savedEl('ledger-pay-note');
        if (noteEl) noteEl.value = '';
        ledgerSheetError('');
        renderLedgerSheetPayments();
        playClickSound();
        vibrate(8);
        amountInput?.focus();
    }

    function removeLedgerDraftPayment(id) {
        if (!ledgerDraft) return;
        id = Number(id);
        ledgerDraft.payments = ledgerDraft.payments.filter(payment => Number(payment.id) !== id);
        renderLedgerSheetPayments();
        showAppToast(L('Payment removed — save the bill', 'भुगतान हटाया — बिल सेव करें'));
    }

    async function saveLedgerBill() {
        const core = ledgerCore();
        if (!core || !ledgerDraft || ledgerSaving) return;
        const party = (savedEl('ledger-party')?.value || '').trim();
        const total = ledgerDraftTotal();
        if (!party) {
            ledgerSheetError(L('Party name is required', 'पार्टी का नाम ज़रूरी है'));
            savedEl('ledger-party')?.focus();
            return;
        }
        if (!(total > 0)) {
            ledgerSheetError(L('Enter a bill total greater than zero', 'शून्य से ज़्यादा बिल राशि डालें'));
            savedEl('ledger-total')?.focus();
            return;
        }
        const paid = ledgerDraftPaid();
        if (core.roundMoney(paid) > core.roundMoney(total + 0.009)) {
            ledgerSheetError(L('Payments are more than the bill total', 'भुगतान बिल की कुल राशि से ज़्यादा है'));
            return;
        }

        const normalized = core.normalizeBill({
            id: ledgerDraft.id || Date.now(),
            party,
            phone: savedEl('ledger-phone')?.value || '',
            number: savedEl('ledger-number')?.value || '',
            total,
            dueDate: savedEl('ledger-due')?.value || '',
            mode: savedEl('ledger-mode')?.value || 'Cash',
            notes: savedEl('ledger-notes')?.value || '',
            payments: ledgerDraft.payments,
            createdAt: ledgerDraft.createdAt,
            updatedAt: Date.now()
        });
        if (!normalized) {
            ledgerSheetError(L('Could not read this bill', 'यह बिल पढ़ा नहीं जा सका'));
            return;
        }

        ledgerSaving = true;
        const before = ledgerBills.slice();
        if (ledgerDraft.id) {
            const index = ledgerBills.findIndex(bill => Number(bill.id) === Number(ledgerDraft.id));
            if (index !== -1) ledgerBills[index] = normalized;
            else ledgerBills.push(normalized);
        } else {
            normalized.id = ledgerNextId(normalized.id);
            ledgerBills.push(normalized);
        }
        const saved = await persistLedgerNow();
        ledgerSaving = false;
        if (!saved) {
            ledgerBills = before;
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        closeLedgerSheet();
        renderLedger();
        showAppToast(L('Bill saved', 'बिल सेव हो गया'));
    }

    async function deleteLedgerBill(bill, fromSheet) {
        if (!bill) return;
        const core = ledgerCore();
        const ok = await showConfirmModal(
            L('Delete this bill and its payment history? You can undo right after.',
                'यह बिल और भुगतान इतिहास हटाएं? तुरंत बाद अनडू कर सकते हैं।'),
            L('Delete', 'हटाएं')
        );
        if (!ok) return;
        const before = ledgerBills.slice();
        ledgerBills = ledgerBills.filter(entry => Number(entry.id) !== Number(bill.id));
        const saved = await persistLedgerNow();
        if (!saved) {
            ledgerBills = before;
            showAppToast(L('Could not save securely', 'सुरक्षित सेव नहीं हो सका'));
            return;
        }
        if (fromSheet) closeLedgerSheet();
        renderLedger();
        showAppToast(L('Bill deleted', 'बिल हट गया'), L('Undo', 'अनडू'), async () => {
            ledgerBills = before;
            await persistLedgerNow();
            renderLedger();
            showAppToast(L('Restored', 'वापस आ गया'));
        });
    }

    async function shareLedgerStatement(bill) {
        const core = ledgerCore();
        if (!core || !bill) return;
        const related = ledgerRelatedBills(bill);
        const statement = core.statementText(related.length ? related : [bill], {
            lang: ledgerLang(),
            party: core.partyName(bill),
            phone: bill.phone,
            now: Date.now()
        });
        const url = core.whatsappUrl(bill.phone, statement);
        try {
            const opened = window.open(url, '_blank');
            if (!opened) throw new Error('blocked');
            showAppToast(L('Opening WhatsApp…', 'WhatsApp खुल रहा है…'));
        } catch (e) {
            await copyTextSecurely(statement, L('Statement copied', 'स्टेटमेंट कॉपी हो गया'));
        }
    }

    async function exportLedgerCsv() {
        if (!ledgerBills.length || !ledgerCore()) return;
        const core = ledgerCore();
        const confirmed = await showConfirmModal(
            L('CSV file is not encrypted. Anyone who gets this file can read it.',
                'CSV फाइल एन्क्रिप्ट नहीं है। जिसके पास होगी वह पढ़ सकता है।'),
            L('Export', 'एक्सपोर्ट')
        );
        if (!confirmed) return;

        const columns = [
            'bill_id', 'party', 'phone', 'bill_number', 'total', 'paid', 'remaining',
            'status', 'due_date', 'payment_mode', 'notes', 'payments', 'created_at'
        ];
        const rows = ledgerBills.slice().map((bill) => ({
            bill_id: bill.id,
            party: bill.party,
            phone: bill.phone,
            bill_number: bill.number,
            total: core.roundMoney(bill.total),
            paid: core.paidAmount(bill),
            remaining: core.remainingAmount(bill),
            status: core.statusKey(bill),
            due_date: bill.dueDate,
            payment_mode: bill.mode,
            notes: bill.notes,
            payments: (bill.payments || []).map(payment =>
                `${new Date(payment.at).toISOString().slice(0, 10)} ${payment.amount} ${payment.mode}` +
                (payment.note ? ` (${payment.note})` : '')
            ).join(' | '),
            created_at: csvIsoDate(bill.createdAt)
        }));
        const numeric = new Set(['bill_id', 'total', 'paid', 'remaining']);
        const csv = buildCsvWithColumns(rows, columns, numeric);
        const filename = csvFileName('khata-ledger');
        const cap = window.Capacitor;
        const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        const share = cap && cap.Plugins && cap.Plugins.Share;
        let written = false;
        try {
            if (fs && fs.writeFile && share && share.share) {
                const result = await fs.writeFile({
                    path: filename, data: csv, directory: 'CACHE', encoding: 'utf8'
                });
                written = true;
                await share.share({ title: 'Khata / Ledger', files: [result.uri] });
                showAppToast(L('CSV shared', 'CSV शेयर हो गई'));
                return;
            }
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            showAppToast(L('CSV downloaded', 'CSV डाउनलोड हो गई'));
        } catch (e) {
            const msg = String((e && e.message) || '');
            if (!/abort|cancel/i.test(msg)) showAppToast(L('Could not export CSV', 'CSV एक्सपोर्ट नहीं हो सकी'));
        } finally {
            if (written) {
                try { await fs.deleteFile({ path: filename, directory: 'CACHE' }); } catch (e) {}
            }
        }
    }

    function toggleLedgerFilters() {
        const box = savedEl('khata-filters');
        const btn = savedEl('khata-filters-toggle');
        if (!box) return;
        const show = box.classList.contains('hidden');
        box.classList.toggle('hidden', !show);
        btn?.classList.toggle('active', show);
        btn?.setAttribute('aria-expanded', show ? 'true' : 'false');
    }

    function initLedgerFeature() {
        savedEl('open-khata-page')?.addEventListener('click', () => {
            playClickSound();
            openSavedPage('khata-page');
            loadLedger().then(renderLedger);
        });
        savedEl('khata-add')?.addEventListener('click', () => {
            playClickSound();
            openLedgerSheet('new');
        });
        savedEl('khata-search-input')?.addEventListener('input', (e) => {
            ledgerQuery = e.target.value;
            clearTimeout(ledgerSearchTimer);
            ledgerSearchTimer = setTimeout(renderLedger, 140);
        });
        savedEl('khata-search-input')?.addEventListener('search', (e) => {
            ledgerQuery = e.target.value;
            renderLedger();
        });
        savedEl('khata-filters-toggle')?.addEventListener('click', () => {
            const box = savedEl('khata-filters');
            const btn = savedEl('khata-filters-toggle');
            if (!box) return;
            const show = box.classList.contains('hidden');
            box.classList.toggle('hidden', !show);
            btn?.classList.toggle('active', show);
            btn?.setAttribute('aria-expanded', show ? 'true' : 'false');
        });
        savedEl('khata-dash')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-kfilter]');
            if (!btn) return;
            ledgerFilter = btn.dataset.kfilter;
            if (LEDGER_FILTERS.indexOf(ledgerFilter) === -1) ledgerFilter = 'all';
            renderLedger();
        });
        savedEl('khata-filters')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-kfilter]');
            if (!btn) return;
            ledgerFilter = btn.dataset.kfilter;
            if (LEDGER_FILTERS.indexOf(ledgerFilter) === -1) ledgerFilter = 'all';
            renderLedger();
        });
        savedEl('khata-list')?.addEventListener('click', (e) => {
            if (e.target.closest('[data-kclear]')) {
                clearLedgerFilters();
                return;
            }
            if (e.target.closest('[data-lact-add]')) {
                openLedgerSheet('new');
                return;
            }
            const card = e.target.closest('.khata-bill');
            if (!card) return;
            const bill = ledgerBillById(card.dataset.id);
            if (!bill) return;
            const btn = e.target.closest('[data-lact]');
            if (!btn || btn.disabled) return;
            const action = btn.dataset.lact;
            if (action === 'pay') openLedgerSheet('edit', bill, { focusPay: true });
            else if (action === 'edit') openLedgerSheet('edit', bill);
            else if (action === 'share') shareLedgerStatement(bill);
            else if (action === 'del') deleteLedgerBill(bill, false);
        });

        // Sheet close
        savedEl('ledger-sheet-close')?.addEventListener('click', closeLedgerSheet);
        savedEl('ledger-sheet-overlay')?.addEventListener('click', (e) => {
            if (e.target === savedEl('ledger-sheet-overlay')) closeLedgerSheet();
        });
        savedEl('ledger-total')?.addEventListener('input', () => {
            ledgerSheetError('');
            updateLedgerSheetTotals();
        });
        savedEl('ledger-pay-add')?.addEventListener('click', addLedgerPaymentFromForm);
        savedEl('ledger-pay-list')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-paydel]');
            if (btn) removeLedgerDraftPayment(btn.dataset.paydel);
        });
        savedEl('ledger-pay-amount')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addLedgerPaymentFromForm();
            }
        });
        savedEl('ledger-sheet-foot')?.addEventListener('click', (e) => {
            if (e.target.closest('#ledger-save')) {
                saveLedgerBill();
                return;
            }
            if (e.target.closest('#ledger-cancel') || e.target.closest('#ledger-delete')) {
                const deleteBtn = e.target.closest('#ledger-delete');
                if (deleteBtn) {
                    const bill = ledgerDraft && ledgerDraft.id ? ledgerBillById(ledgerDraft.id) : null;
                    if (bill) deleteLedgerBill(bill, true);
                    return;
                }
                closeLedgerSheet();
            }
        });
        savedEl('export-khata-btn')?.addEventListener('click', () => {
            playClickSound();
            exportLedgerCsv();
        });
    }

    // ============================================================
    // Encrypted backup / restore (.icbackup)
    // The portable format lives in backup-crypto.js; this section only
    // builds the payload, validates it and swaps it into the vault.
    // ============================================================

    const BACKUP_LAST_KEY = 'ic_last_backup_at';
    const BACKUP_SNOOZE_KEY = 'ic_backup_snooze_until';
    const BACKUP_REMINDER_MS = 7 * 24 * 60 * 60 * 1000;
    const BACKUP_MAX_FILE_BYTES = 25 * 1024 * 1024;
    const BACKUP_MAX_SAVED = 20000;
    const BACKUP_MAX_LEDGER = 20000;
    const BACKUP_MAX_HISTORY = 500;
    const BACKUP_MAX_HISTORY_KEPT = 50;
    const BACKUP_RESULT_KEYS = [
        'currentResult',
        'currentEmiResult',
        'currentSettlementResult',
        'currentRevSettlementResult',
        'currentSplitResult',
        'currentDiscountResult'
    ];

    let backupRestoreText = '';
    let backupRestoreName = '';
    let backupBusy = false;
    let backupReminderShown = false;

    function backupCrypto() {
        return window.ICBackupCrypto || null;
    }

    function backupLastAt() {
        const value = Number(localStorage.getItem(BACKUP_LAST_KEY));
        return Number.isFinite(value) && value > 0 ? value : 0;
    }

    function backupSnoozed() {
        const value = Number(localStorage.getItem(BACKUP_SNOOZE_KEY));
        return Number.isFinite(value) && value > Date.now();
    }

    function backupHasData() {
        return savedItems.length > 0 || ledgerBills.length > 0 ||
            (appState.history && appState.history.length > 0);
    }

    function backupDue() {
        if (!backupHasData() || vaultReadOnly) return false;
        if (backupSnoozed()) return false;
        const last = backupLastAt();
        return !last || (Date.now() - last) >= BACKUP_REMINDER_MS;
    }

    function backupStatusLabel() {
        const last = backupLastAt();
        return last
            ? L(`Last backup: ${savedFormatDateTime(last)}`, `आखिरी बैकअप: ${savedFormatDateTime(last)}`)
            : L('Never backed up', 'अभी बैकअप नहीं');
    }

    function updateBackupReminder() {
        const due = backupDue();
        document.querySelectorAll('[data-backup-reminder]').forEach((el) => {
            el.classList.toggle('hidden', !due);
        });

        const settings = savedEl('backup-settings-status');
        if (settings) settings.textContent = backupStatusLabel();

        const status = savedEl('backup-status');
        if (status) {
            if (vaultReadOnly) {
                status.classList.add('warn');
                status.innerHTML = `<i class="bi bi-shield-exclamation"></i>` +
                    `<div><b>${L('Saved data is locked', 'सेव डेटा लॉक है')}</b>` +
                    `<small>${L('Start fresh, then restore your encrypted backup.', 'नई शुरुआत करें, फिर एन्क्रिप्टेड बैकअप रिस्टोर करें।')}</small></div>` +
                    `<button type="button" class="backup-status-reset" data-vault-reset>${L('Start fresh', 'नई शुरुआत')}</button>`;
            } else {
                const last = backupLastAt();
                const total = savedItems.length + ledgerBills.length;
                status.classList.toggle('warn', !last);
                status.innerHTML = `<i class="bi ${last ? 'bi-shield-check' : 'bi-shield-exclamation'}"></i>` +
                    `<div><b>${last ? escapeHtml(backupStatusLabel()) : L('No backup yet', 'अभी बैकअप नहीं')}</b>` +
                    `<small>${total
                        ? L(`${total} item${total === 1 ? '' : 's'} stored only on this phone`,
                            `${total} आइटम सिर्फ इस फोन पर सेव ${total === 1 ? 'है' : 'हैं'}`)
                        : L('Nothing saved yet', 'अभी कुछ सेव नहीं')}</small></div>`;
            }
        }
    }

    function updateBackupPage() {
        updateBackupReminder();
        const createBtn = savedEl('backup-create-btn');
        const restoreBtn = savedEl('backup-restore-btn');
        const label = savedEl('backup-file-label');
        const password = savedEl('restore-password');
        if (createBtn) createBtn.disabled = backupBusy || vaultReadOnly;
        if (restoreBtn) {
            restoreBtn.disabled = backupBusy || vaultReadOnly ||
                !backupRestoreText || !password || password.value.length === 0;
        }
        if (label) {
            label.textContent = backupRestoreName
                ? backupRestoreName
                : (backupRestoreText
                    ? L('Backup file ready', 'बैकअप फाइल तैयार')
                    : L('From Files or Google Drive', 'Files या Google Drive से'));
        }
    }

    function setBackupBusy(busy, action) {
        backupBusy = busy;
        const createBtn = savedEl('backup-create-btn');
        const restoreBtn = savedEl('backup-restore-btn');
        if (createBtn) {
            createBtn.innerHTML = busy && action === 'create'
                ? `<i class="bi bi-hourglass-split"></i> ${L('Encrypting…', 'एन्क्रिप्ट हो रहा है…')}`
                : `<i class="bi bi-shield-lock-fill"></i> ${L('Create encrypted backup', 'एन्क्रिप्टेड बैकअप बनाएं')}`;
        }
        if (restoreBtn) {
            restoreBtn.innerHTML = busy && action === 'restore'
                ? `<i class="bi bi-hourglass-split"></i> ${L('Decrypting…', 'डिक्रिप्ट हो रहा है…')}`
                : `<i class="bi bi-arrow-counterclockwise"></i> ${L('Restore backup', 'बैकअप रिस्टोर करें')}`;
        }
        updateBackupPage();
    }

    function buildBackupPayload() {
        return {
            app: 'interest-calculator',
            formatVersion: 1,
            exportedAt: new Date().toISOString(),
            data: {
                saved: savedItems.map(item => ({ ...item })),
                ledger: ledgerBills.map(bill => JSON.parse(JSON.stringify(bill))),
                history: (appState.history || []).map(entry => ({ ...entry })),
                results: vaultResults ? JSON.parse(JSON.stringify(vaultResults)) : null,
                settings: {
                    fontSize: localStorage.getItem('fontSize') || 'medium',
                    soundEnabled: appState.soundEnabled !== false,
                    autoLockMs: getAutoLockMs(),
                    savedSortMode
                }
            }
        };
    }

    function backupFileName() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `interest-calculator-backup_${d.getFullYear()}-${pad(d.getMonth() + 1)}-` +
            `${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.icbackup`;
    }

    function markBackupDone() {
        try {
            localStorage.setItem(BACKUP_LAST_KEY, String(Date.now()));
            localStorage.removeItem(BACKUP_SNOOZE_KEY);
        } catch (e) {}
        updateBackupReminder();
    }

    function showBackupError(error) {
        const code = error && error.code;
        if (code === 'UNSUPPORTED_VERSION') {
            showAppToast(L('This backup needs a newer app version', 'यह बैकअप नए ऐप वर्जन के लिए है'));
        } else if (code === 'INVALID_FORMAT' || code === 'INVALID_PAYLOAD') {
            showAppToast(L('Not a valid .icbackup file', 'यह सही .icbackup फाइल नहीं है'));
        } else if (code === 'WRONG_PASSWORD_OR_CORRUPT') {
            showAppToast(L('Wrong password or damaged backup', 'पासवर्ड गलत है या बैकअप खराब है'));
        } else {
            showAppToast((error && error.message) || L('Could not read backup', 'बैकअप पढ़ा नहीं जा सका'));
        }
    }

    async function createBackup() {
        if (backupBusy) return;
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'सेव डेटा लॉक है — पहले नई शुरुआत करें'));
            return;
        }
        const crypto = backupCrypto();
        if (!crypto) {
            showAppToast(L('Encryption is not available on this device', 'इस डिवाइस पर एन्क्रिप्शन उपलब्ध नहीं है'));
            return;
        }
        if (!backupHasData()) {
            showAppToast(L('Nothing to back up yet', 'अभी बैकअप के लिए कुछ नहीं'));
            return;
        }

        const passwordEl = savedEl('backup-password');
        const confirmEl = savedEl('backup-password-confirm');
        const password = passwordEl ? passwordEl.value : '';
        const confirm = confirmEl ? confirmEl.value : '';
        if (password.length < crypto.MIN_PASSWORD_LENGTH) {
            showAppToast(L(`Use at least ${crypto.MIN_PASSWORD_LENGTH} characters`,
                `कम से कम ${crypto.MIN_PASSWORD_LENGTH} अक्षर इस्तेमाल करें`));
            passwordEl?.focus();
            return;
        }
        if (password !== confirm) {
            showAppToast(L('Passwords do not match', 'पासवर्ड मेल नहीं खाते'));
            confirmEl?.focus();
            return;
        }

        setBackupBusy(true, 'create');
        let written = false;
        let filename = '';
        try {
            const fileText = await crypto.encryptBackup(buildBackupPayload(), password);
            if (fileText.length > BACKUP_MAX_FILE_BYTES) {
                throw Object.assign(new Error('Backup is too large to save'), {
                    code: 'BACKUP_TOO_LARGE'
                });
            }
            filename = backupFileName();
            const cap = window.Capacitor;
            const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
            const share = cap && cap.Plugins && cap.Plugins.Share;

            if (fs && fs.writeFile && share && share.share) {
                const result = await fs.writeFile({
                    path: filename,
                    data: fileText,
                    directory: 'CACHE',
                    encoding: 'utf8'
                });
                written = true;
                await share.share({ title: L('Interest Calculator backup', 'इंटरेस्ट कैलकुलेटर बैकअप'), files: [result.uri] });
            } else {
                const blob = new Blob([fileText], { type: 'application/octet-stream' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1500);
            }

            markBackupDone();
            if (passwordEl) passwordEl.value = '';
            if (confirmEl) confirmEl.value = '';
            updateBackupPage();
            showAppToast(L('Encrypted backup created', 'एन्क्रिप्टेड बैकअप बन गया'));
        } catch (e) {
            const msg = String((e && e.message) || '');
            if (!/abort|cancel/i.test(msg)) {
                showAppToast(e && e.code === 'NO_CRYPTO'
                    ? L('Encryption is not available on this device', 'इस डिवाइस पर एन्क्रिप्शन उपलब्ध नहीं है')
                    : e && e.code === 'BACKUP_TOO_LARGE'
                        ? L('Too much data for one backup file', 'एक बैकअप फाइल के लिए डेटा बहुत ज़्यादा है')
                        : L('Could not create backup', 'बैकअप नहीं बन सका'));
            }
        } finally {
            if (written && filename) {
                const cap = window.Capacitor;
                const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
                if (fs && fs.deleteFile) {
                    try { await fs.deleteFile({ path: filename, directory: 'CACHE' }); } catch (e) {}
                }
            }
            setBackupBusy(false);
        }
    }

    function readBackupFile(file) {
        if (!file) return;
        const crypto = backupCrypto();
        if (!crypto) {
            showAppToast(L('Encryption is not available on this device', 'इस डिवाइस पर एन्क्रिप्शन उपलब्ध नहीं है'));
            return;
        }
        if (file.size > BACKUP_MAX_FILE_BYTES) {
            showAppToast(L('Backup file is too large', 'बैकअप फाइल बहुत बड़ी है'));
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const text = String(reader.result || '');
            try {
                crypto.parseEnvelope(text);
            } catch (e) {
                backupRestoreText = '';
                backupRestoreName = '';
                updateBackupPage();
                showBackupError(e);
                return;
            }
            backupRestoreText = text;
            backupRestoreName = file.name || 'backup.icbackup';
            updateBackupPage();
            showAppToast(L('Backup file ready', 'बैकअप फाइल तैयार'));
            savedEl('restore-password')?.focus();
        };
        reader.onerror = () => showAppToast(L('Could not read backup file', 'बैकअप फाइल पढ़ी नहीं जा सकी'));
        reader.readAsText(file);
    }

    function backupFingerprint(item) {
        const invoicePart = item.kind === 'invoice' && item.invoice
            ? `|${item.invoice.number || ''}|${item.invoice.date || ''}|${item.invoice.total || ''}`
            : '';
        return [item.title, item.expr, item.result, item.savedAt,
            item.clearedAt].join('|') + invoicePart;
    }

    function backupUniqueSaved(list) {
        const used = new Set();
        const seen = new Set();
        const out = [];
        let bump = 0;
        for (const raw of list) {
            const item = normalizeSavedItem(raw);
            if (!item) continue;
            const fingerprint = backupFingerprint(item);
            if (seen.has(fingerprint)) continue;
            seen.add(fingerprint);
            let id = Number(item.id);
            while (used.has(id)) {
                bump += 1;
                id = Date.now() + bump;
            }
            used.add(id);
            item.id = id;
            out.push(item);
        }
        return out;
    }

    function backupMergeSaved(existing, imported) {
        const out = existing.slice();
        const used = new Set(out.map(item => Number(item.id)));
        const seen = new Set(out.map(backupFingerprint));
        let bump = 0;
        imported.forEach((raw) => {
            const item = normalizeSavedItem(raw);
            if (!item) return;
            const fingerprint = backupFingerprint(item);
            if (seen.has(fingerprint)) return;
            seen.add(fingerprint);
            let id = Number(item.id);
            while (used.has(id)) {
                bump += 1;
                id = Date.now() + bump;
            }
            used.add(id);
            item.id = id;
            out.push(item);
        });
        return out;
    }

    function ledgerFingerprint(bill) {
        return [
            bill.party, bill.phone, bill.number, bill.total, bill.dueDate, bill.createdAt,
            (bill.payments || []).map(payment =>
                [payment.amount, payment.at, payment.mode, payment.note].join('~')
            ).join(';')
        ].join('|');
    }

    function backupLedgerList(raw) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        const used = new Set();
        const seen = new Set();
        let bump = 0;
        raw.slice(0, BACKUP_MAX_LEDGER).forEach((entry) => {
            const bill = normalizeLedgerBill(entry);
            if (!bill) return;
            const fingerprint = ledgerFingerprint(bill);
            if (seen.has(fingerprint)) return;
            seen.add(fingerprint);
            let id = Number(bill.id);
            while (used.has(id)) {
                bump += 1;
                id = Date.now() + bump;
            }
            used.add(id);
            bill.id = id;
            out.push(bill);
        });
        return out;
    }

    function backupMergeLedger(existing, imported) {
        const out = existing.slice();
        const used = new Set(out.map(bill => Number(bill.id)));
        const seen = new Set(out.map(ledgerFingerprint));
        let bump = 0;
        imported.forEach((bill) => {
            const fingerprint = ledgerFingerprint(bill);
            if (seen.has(fingerprint)) return;
            seen.add(fingerprint);
            let id = Number(bill.id);
            while (used.has(id)) {
                bump += 1;
                id = Date.now() + bump;
            }
            used.add(id);
            bill.id = id;
            out.push(bill);
        });
        return out;
    }

    function backupHistory(raw) {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const entry of raw.slice(0, BACKUP_MAX_HISTORY)) {
            if (!entry || typeof entry !== 'object') continue;
            const t = Number(entry.t) || Number(entry.id) || 0;
            const id = Number(entry.id) || t || Date.now();
            const type = String(entry.type || 'Calculation').slice(0, 40);
            const key = `${id}|${type}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
                id,
                type,
                data: entry.data && typeof entry.data === 'object' ? entry.data : {},
                t: t || id,
                date: String(entry.date || '').slice(0, 40)
            });
        }
        return out.sort((a, b) => b.t - a.t).slice(0, BACKUP_MAX_HISTORY_KEPT);
    }

    function backupResults(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const out = {};
        BACKUP_RESULT_KEYS.forEach((key) => {
            if (raw[key] && typeof raw[key] === 'object') out[key] = raw[key];
        });
        return Object.keys(out).length ? out : null;
    }

    function backupMergeResults(existing, imported) {
        const base = existing && typeof existing === 'object' ? { ...existing } : {};
        const add = backupResults(imported);
        if (add) {
            Object.keys(add).forEach((key) => {
                if (!base[key]) base[key] = add[key];
            });
        }
        return Object.keys(base).length ? base : null;
    }

    function applyBackupSettings(raw) {
        if (!raw || typeof raw !== 'object') return;
        if (['small', 'medium', 'large'].indexOf(raw.fontSize) !== -1) {
            try { applyFontSize(raw.fontSize); } catch (e) {}
        }
        if (typeof raw.soundEnabled === 'boolean') {
            appState.soundEnabled = raw.soundEnabled;
            try { localStorage.setItem('soundEnabled', String(raw.soundEnabled)); } catch (e) {}
            try { fsMirror('soundEnabled'); } catch (e) {}
            updateSoundIcon();
        }
        if (typeof raw.autoLockMs === 'number' && AUTO_LOCK_VALUES.indexOf(raw.autoLockMs) !== -1) {
            try { localStorage.setItem(AUTO_LOCK_KEY, String(raw.autoLockMs)); } catch (e) {}
            updateAutoLockUi();
        }
        if (SAVED_SORT_OPTIONS.indexOf(raw.savedSortMode) !== -1) {
            savedSortMode = raw.savedSortMode;
            try { localStorage.setItem('ic_saved_sort', savedSortMode); } catch (e) {}
            syncSavedSortSelects();
        }
    }

    async function restoreBackup() {
        if (backupBusy) return;
        if (!backupRestoreText) {
            showAppToast(L('Choose a backup file first', 'पहले बैकअप फाइल चुनें'));
            return;
        }
        if (vaultReadOnly) {
            showAppToast(L('Saved data is locked — start fresh first', 'सेव डेटा लॉक है — पहले नई शुरुआत करें'));
            return;
        }
        const crypto = backupCrypto();
        if (!crypto) {
            showAppToast(L('Encryption is not available on this device', 'इस डिवाइस पर एन्क्रिप्शन उपलब्ध नहीं है'));
            return;
        }
        const passwordEl = savedEl('restore-password');
        const password = passwordEl ? passwordEl.value : '';
        if (!password) {
            showAppToast(L('Enter the backup password', 'बैकअप पासवर्ड डालें'));
            passwordEl?.focus();
            return;
        }
        const modeEl = document.querySelector('input[name="restore-mode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';

        setBackupBusy(true, 'restore');
        let payload;
        try {
            payload = await crypto.decryptBackup(backupRestoreText, password);
        } catch (e) {
            setBackupBusy(false);
            showBackupError(e);
            if (e && e.code === 'WRONG_PASSWORD_OR_CORRUPT' && passwordEl) {
                passwordEl.focus();
                passwordEl.select();
            }
            return;
        }

        let beforeSaved = null;
        let beforeHistory = null;
        let beforeResults = null;
        let beforeLedger = null;
        try {
            if (!payload || payload.app !== 'interest-calculator' ||
                !payload.data || typeof payload.data !== 'object') {
                throw Object.assign(new Error('Backup content is invalid'), { code: 'INVALID_PAYLOAD' });
            }

            const rawSaved = Array.isArray(payload.data.saved)
                ? payload.data.saved.slice(0, BACKUP_MAX_SAVED)
                : [];
            const imported = backupUniqueSaved(rawSaved);
            const importedLedger = backupLedgerList(payload.data.ledger);
            const importedHistory = backupHistory(payload.data.history);
            const importedResults = backupResults(payload.data.results);
            const savedCount = imported.filter(item => item.clearedAt == null).length;
            const billCount = imported.length - savedCount;
            const ledgerCount = importedLedger.length;
            const historyCount = importedHistory.length;

            if (!imported.length && !importedLedger.length && !importedHistory.length) {
                showAppToast(L('This backup has no saved calculations, bills or history',
                    'इस बैकअप में कोई सेव कैलकुलेशन, बिल या हिस्ट्री नहीं है'));
                setBackupBusy(false);
                return;
            }

            const parts = [];
            const partsHi = [];
            if (savedCount) {
                parts.push(`${savedCount} saved calculation${savedCount === 1 ? '' : 's'}`);
                partsHi.push(`${savedCount} सेव कैलकुलेशन`);
            }
            if (billCount) {
                parts.push(`${billCount} cleared bill${billCount === 1 ? '' : 's'}`);
                partsHi.push(`${billCount} क्लियर बिल`);
            }
            if (ledgerCount) {
                parts.push(`${ledgerCount} khata bill${ledgerCount === 1 ? '' : 's'}`);
                partsHi.push(`${ledgerCount} खाता बिल`);
            }
            if (historyCount) {
                parts.push(`${historyCount} history entr${historyCount === 1 ? 'y' : 'ies'}`);
                partsHi.push(`${historyCount} हिस्ट्री एंट्री`);
            }
            const message = mode === 'replace'
                ? L(`Replace all data on this phone with ${parts.join(', ')}? This cannot be undone.`,
                    `इस फोन का सारा डेटा ${partsHi.join(', ')} से बदलें? इसे वापस नहीं लाया जा सकता।`)
                : L(`Add ${parts.join(', ')} to this phone? Existing items are kept.`,
                    `इस फोन पर ${partsHi.join(', ')} जोड़ें? मौजूदा आइटम बने रहेंगे।`);
            const confirmed = await showConfirmModal(message, mode === 'replace'
                ? L('Replace', 'रीप्लेस करें')
                : L('Merge', 'जोड़ें'));
            if (!confirmed) {
                setBackupBusy(false);
                return;
            }

            beforeSaved = savedItems.slice();
            beforeHistory = appState.history.slice();
            beforeResults = vaultResults ? JSON.parse(JSON.stringify(vaultResults)) : null;
            beforeLedger = ledgerBills.slice();

            let nextSaved;
            let nextHistory;
            let nextResults;
            let nextLedger;
            if (mode === 'replace') {
                nextSaved = imported;
                nextHistory = importedHistory;
                nextResults = importedResults;
                nextLedger = importedLedger;
            } else {
                nextSaved = backupMergeSaved(beforeSaved, imported);
                nextHistory = backupHistory(beforeHistory.concat(importedHistory));
                nextResults = backupMergeResults(beforeResults, importedResults);
                nextLedger = backupMergeLedger(beforeLedger, importedLedger);
            }

            savedItems = nextSaved;
            appState.history = nextHistory;
            vaultResults = nextResults;
            ledgerBills = nextLedger;
            const writes = await Promise.all([
                vaultSetNow('saved', savedItems),
                vaultSetNow('history', appState.history),
                vaultSetNow('results', vaultResults || {}),
                vaultSetNow('ledger', ledgerBills)
            ]);
            if (writes.some(ok => !ok)) {
                throw new Error(L('Restored data could not be saved', 'रिस्टोर डेटा सेव नहीं हो सका'));
            }

            try { applyBackupSettings(payload.data.settings); } catch (e) {}

            savedSelectMode = false;
            savedSelection.clear();
            savedFilterTags.clear();
            savedFilterFolders.clear();
            savedFilterQuery = '';
            savedSearchInputs().forEach(input => { input.value = ''; });
            backupRestoreText = '';
            backupRestoreName = '';
            if (passwordEl) passwordEl.value = '';
            const fileInput = savedEl('backup-file-input');
            if (fileInput) fileInput.value = '';

            renderSavedLists();
            renderLedger();
            renderHistory();
            if (vaultResults) restoreResultsFromStorage(vaultResults);

            // Replace removes the old items, so cancel their pending alarms.
            // Merge keeps existing objects as-is; only newly added objects
            // need their reminder scheduled again.
            const existingBefore = new Set(beforeSaved || []);
            if (mode === 'replace') {
                (beforeSaved || []).forEach(item => {
                    if (item.reminder) cancelSavedNotification(item);
                });
            }
            nextSaved.forEach(item => {
                if (item.reminder && !existingBefore.has(item)) syncSavedNotification(item);
            });

            updateBackupPage();
            const restoredTotal = nextSaved.length + nextLedger.length;
            showAppToast(L(
                `Restored ${restoredTotal} item${restoredTotal === 1 ? '' : 's'}${nextLedger.length ? ` (${nextLedger.length} khata)` : ''}`,
                `${restoredTotal} आइटम रिस्टोर हुए${nextLedger.length ? ` (${nextLedger.length} खाता)` : ''}`));
        } catch (e) {
            if (beforeSaved) {
                savedItems = beforeSaved;
                appState.history = beforeHistory;
                vaultResults = beforeResults;
                if (beforeLedger) ledgerBills = beforeLedger;
                try {
                    await Promise.all([
                        vaultSetNow('saved', savedItems),
                        vaultSetNow('history', appState.history),
                        vaultSetNow('results', vaultResults || {}),
                        vaultSetNow('ledger', ledgerBills)
                    ]);
                } catch (ignored) {}
                renderSavedLists();
                renderLedger();
                renderHistory();
                if (vaultResults) restoreResultsFromStorage(vaultResults);
            }
            showAppToast((e && e.message) || L('Could not restore backup', 'बैकअप रिस्टोर नहीं हो सका'));
        } finally {
            setBackupBusy(false);
        }
    }

    function maybeShowBackupReminder() {
        if (backupReminderShown || appLocked || !backupDue()) return;
        backupReminderShown = true;
        showAppToast(
            L('Your data is only on this phone — back it up', 'आपका डेटा सिर्फ इस फोन पर है — बैकअप लें'),
            L('Back up', 'बैकअप'),
            () => { openSavedPage('backup-page'); }
        );
    }

    function initBackupFeature() {
        savedEl('open-backup-page')?.addEventListener('click', () => {
            playClickSound();
            updateBackupPage();
            openSavedPage('backup-page');
        });
        savedEl('backup-create-btn')?.addEventListener('click', createBackup);
        savedEl('backup-pick-btn')?.addEventListener('click', () => {
            savedEl('backup-file-input')?.click();
        });
        savedEl('backup-file-input')?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            readBackupFile(file);
        });
        savedEl('backup-password')?.addEventListener('input', updateBackupPage);
        savedEl('backup-password-confirm')?.addEventListener('input', updateBackupPage);
        savedEl('restore-password')?.addEventListener('input', updateBackupPage);
        savedEl('backup-restore-btn')?.addEventListener('click', restoreBackup);
        document.querySelectorAll('input[name="restore-mode"]').forEach((radio) => {
            radio.addEventListener('change', updateBackupPage);
        });

        document.addEventListener('click', (e) => {
            if (e.target.closest('[data-open-backup]')) {
                e.preventDefault();
                updateBackupPage();
                openSavedPage('backup-page');
                return;
            }
            if (e.target.closest('[data-backup-snooze]')) {
                e.preventDefault();
                try {
                    localStorage.setItem(BACKUP_SNOOZE_KEY, String(Date.now() + BACKUP_REMINDER_MS));
                } catch (err) {}
                updateBackupReminder();
                showAppToast(L('Backup reminder paused for 7 days', 'बैकअप रिमाइंडर 7 दिन के लिए रुका'));
            }
        });

        updateBackupPage();
    }

    initSecurityFeatures();
    initSavedFeature();
    initLedgerFeature();
    initInvoiceFeature();
    initUiLanguageFeature();
    initBackupFeature();
    applyUiLanguage();
    cleanupLegacyMirrors();
    sweepExportCache();

    // ============================================================
    // Guilloche Background, drawn on canvas (from premium UI)
    // ============================================================
    function drawBg() {
        const c = document.getElementById('bg');
        if (!c) return;
        const d = Math.min(window.devicePixelRatio || 1, 2);
        const W = window.innerWidth;
        const H = Math.max(window.innerHeight, (window.screen.height * 0.9) | 0);
        c.width = W * d;
        c.height = H * d;
        c.style.width = W + 'px';
        c.style.height = H + 'px';
        const x = c.getContext('2d');
        if (!x) return;
        x.scale(d, d);
        let g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#FDEBD3');
        g.addColorStop(0.5, '#FADFBC');
        g.addColorStop(1, '#FCE7CB');
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        g = x.createRadialGradient(W / 2, H * 0.48, 0, W / 2, H * 0.48, W * 0.8);
        g.addColorStop(0, 'rgba(255,246,228,.9)');
        g.addColorStop(1, 'rgba(255,246,228,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.48, U = W * 0.47, col = a => `rgba(200,120,45,${Math.min(1, a * 1.6)})`;
        const rose = (px, py, Rr, r, n, a, lw = 0.6) => {
            x.strokeStyle = col(a);
            x.lineWidth = lw;
            const k = Rr - r;
            for (let i = 0; i < n; i++) {
                const t = (i / n) * 6.2832;
                x.beginPath();
                x.arc(px + k * Math.cos(t), py + k * Math.sin(t), r, 0, 6.2832);
                x.stroke();
            }
        };
        const ring = (px, py, r, a, lw = 1) => {
            x.strokeStyle = col(a);
            x.lineWidth = lw;
            x.beginPath();
            x.arc(px, py, r, 0, 6.2832);
            x.stroke();
        };
        rose(cx, cy - H * 0.36, U * 1.05, U * 0.55, 56, 0.2);
        rose(cx, cy + H * 0.36, U * 1.05, U * 0.55, 56, 0.2);
        rose(cx, cy, U * 1.0, U * 0.5, 64, 0.22);
        rose(cx, cy, U * 0.82, U * 0.38, 52, 0.3);
        rose(cx, cy, U * 0.7, U * 0.3, 72, 0.34);
        rose(cx, cy, U * 0.52, U * 0.27, 28, 0.42, 0.7);
        rose(cx, cy, U * 0.3, U * 0.15, 18, 0.5, 0.8);
        ring(cx, cy, U * 0.95, 0.5, 1.2);
        ring(cx, cy, U * 0.91, 0.3, 0.8);
        ring(cx, cy, U * 0.75, 0.35, 0.8);
        const N = 48;
        for (let i = 0; i < N; i++) {
            const t = (i / N) * 6.2832, rr = U * 0.93;
            x.fillStyle = col(i % 2 ? 0.55 : 0.8);
            x.beginPath();
            x.arc(cx + rr * Math.cos(t), cy + rr * Math.sin(t), i % 2 ? 1.4 : 2.6, 0, 6.2832);
            x.fill();
        }
        const dia = (px, py, s) => {
            x.fillStyle = col(0.85);
            x.beginPath();
            x.moveTo(px, py - s);
            x.lineTo(px + s * 0.6, py);
            x.lineTo(px, py + s);
            x.lineTo(px - s * 0.6, py);
            x.fill();
        };
        [[cx, cy - U * 0.93], [cx, cy + U * 0.93], [cx - U * 0.93, cy], [cx + U * 0.93, cy]].forEach(p => dia(p[0], p[1], 7));
        const lotus = (n, len, w, a) => {
            for (let i = 0; i < n; i++) {
                x.save();
                x.translate(cx, cy);
                x.rotate((i / n) * 6.2832);
                x.beginPath();
                x.ellipse(0, -len * 0.55, w, len * 0.5, 0, 0, 6.2832);
                x.fillStyle = col(a * 0.25);
                x.fill();
                x.strokeStyle = col(a);
                x.lineWidth = 0.9;
                x.stroke();
                x.beginPath();
                x.moveTo(0, -len * 0.15);
                x.lineTo(0, -len * 0.95);
                x.stroke();
                x.restore();
            }
        };
        lotus(16, U * 0.2, U * 0.055, 0.8);
        lotus(12, U * 0.13, U * 0.04, 0.9);
        ring(cx, cy, U * 0.035, 0.9, 1.4);
        const m = 9, n = 26;
        x.strokeStyle = col(0.7);
        x.lineWidth = 1.4;
        x.beginPath();
        x.moveTo(m + n, m);
        x.lineTo(W / 2 - 22, m);
        x.lineTo(W / 2, m + 10);
        x.lineTo(W / 2 + 22, m);
        x.lineTo(W - m - n, m);
        x.lineTo(W - m, m + n);
        x.lineTo(W - m, H - m - n);
        x.lineTo(W - m - n, H - m);
        x.lineTo(W / 2 + 22, H - m);
        x.lineTo(W / 2, H - m - 10);
        x.lineTo(W / 2 - 22, H - m);
        x.lineTo(m + n, H - m);
        x.lineTo(m, H - m - n);
        x.lineTo(m, m + n);
        x.closePath();
        x.stroke();
        x.lineWidth = 0.6;
        x.strokeRect(m + 9, m + 9, W - 2 * m - 18, H - 2 * m - 18);
        dia(W / 2, m + 22, 6);
        dia(W / 2, H - m - 22, 6);
    }
    try { drawBg(); } catch (e) {}
    let _bgW = window.innerWidth;
    window.addEventListener('resize', () => {
        if (window.innerWidth !== _bgW) {
            _bgW = window.innerWidth;
            try { drawBg(); } catch (e) {}
        }
    });

});