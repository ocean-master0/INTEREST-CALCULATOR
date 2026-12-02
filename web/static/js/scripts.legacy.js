"use strict";

function ownKeys(e, r) { var t = Object.keys(e); if (Object.getOwnPropertySymbols) { var o = Object.getOwnPropertySymbols(e); r && (o = o.filter(function (r) { return Object.getOwnPropertyDescriptor(e, r).enumerable; })), t.push.apply(t, o); } return t; }
function _objectSpread(e) { for (var r = 1; r < arguments.length; r++) { var t = null != arguments[r] ? arguments[r] : {}; r % 2 ? ownKeys(Object(t), !0).forEach(function (r) { _defineProperty(e, r, t[r]); }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function (r) { Object.defineProperty(e, r, Object.getOwnPropertyDescriptor(t, r)); }); } return e; }
function _defineProperty(e, r, t) { return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: !0, configurable: !0, writable: !0 }) : e[r] = t, e; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == typeof i ? i : i + ""; }
function _toPrimitive(t, e) { if ("object" != typeof t || !t) return t; var r; if ("undefined" != typeof Symbol && void 0 !== (r = t[Symbol.toPrimitive])) { var i = r.call(t, e || "default"); if ("object" != typeof i) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === e ? String : Number)(t); }
/**
 * Advanced Calculator Application
 * Features: Interest Calculator, EMI Calculator, Comparison Mode, Normal Calculator
 * With History, Charts, PDF Export, WhatsApp Share, Sound Effects
 */

document.addEventListener('DOMContentLoaded', () => {
  var _document$getElementB, _elements$soundToggle, _elements$dateModeTog2, _elements$startDateIn2, _elements$endDateInpu2, _document$getElementB7, _document$getElementB8, _elements$historySear2, _elements$historySear3, _elements$openHistory, _elements$closeHistor, _elements$historyOver3, _elements$clearHistor, _elements$sliderTrack, _elements$interestFor, _elements$emiForm, _elements$clearEmi, _elements$peopleMinus, _elements$peoplePlus, _elements$splitPeople, _elements$splitPeople2, _elements$splitModeCh, _elements$addItemBtn, _elements$roundToggle3, _elements$splitTaxTog3, _elements$splitTotal0, _elements$splitTax2, _elements$splitTip2, _elements$splitDiscou2, _elements$splitForm, _elements$clearSplit, _elements$splitShare, _elements$splitWhatsa, _elements$discountPri2, _elements$discountPct2, _elements$discountPre, _elements$discountFor, _elements$clearDiscou, _elements$discountSha, _elements$discountWha, _elements$settlementM, _elements$collectionA3, _elements$totalCharge3, _elements$settlenowCh3, _elements$revCollecti3, _elements$revAvailabl3, _elements$settlementP, _elements$settlementS4, _elements$revSettleme4, _elements$revSettleme5, _elements$compareForm, _elements$clearCompar, _elements$shareButton, _elements$whatsappBut, _elements$emiWhatsapp, _elements$pdfButton, _elements$emiPdf, _elements$clearButton;
  // ============================================================
  // HTML-escaping helper — always use this when interpolating
  // user-supplied text (e.g. bill-split person/item names) into
  // innerHTML. Without it, a name like "><img src=x onerror=...>"
  // typed into a text field would execute as script (self-XSS).
  // ============================================================

  function escapeHtml(str) {
    return String(str !== null && str !== void 0 ? str : '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ============================================================
  // Performance helpers (lazy vendor loading, tab-visibility handling)
  // ============================================================
  const VENDOR = {
    chart: 'static/vendor/chart.umd.min.js',
    jspdf: 'static/vendor/jspdf.umd.min.js'
  };
  const _vendorP = {};
  function loadVendor(name) {
    if (!_vendorP[name]) {
      _vendorP[name] = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = VENDOR[name];
        s.async = true;
        s.onload = res;
        s.onerror = () => {
          delete _vendorP[name];
          rej(new Error('Could not load ' + name));
        };
        document.head.appendChild(s);
      });
    }
    return _vendorP[name];
  }

  // Pause CSS animations + flush pending writes when the app is backgrounded
  function onAppHidden() {
    flushHistory();
    flushResults();
    fsFlush();
    flushVault();
  }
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
    navigator.serviceWorker.register('/sw.js').then(registration => {
      // Auto-refresh when a new service worker takes control
      // (ensures users get updated assets like new manifest/icons)
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            newWorker.postMessage({
              type: 'SKIP_WAITING'
            });
          }
        });
      });
    }).catch(() => {});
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
  let forwardState = {
    collectionAmount: '',
    totalCharges: '',
    settlenowCharges: ''
  };
  let reverseState = {
    collectionAmount: '',
    available: ''
  };

  // ============================================================
  // External File Mirror — non-sensitive settings only
  // History, last results and saved items live in the encrypted
  // vault now; nothing sensitive is written to external storage.
  // ============================================================

  const fsPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem || null;
  const FS_MIRRORED_KEYS = ['fontSize', 'soundEnabled'];
  const _fsPending = new Set();
  let _fsTimer = null;
  function fsMirror(key) {
    if (!fsPlugin || FS_MIRRORED_KEYS.indexOf(key) === -1) return;
    _fsPending.add(key);
    clearTimeout(_fsTimer);
    _fsTimer = setTimeout(fsFlush, 1500); // batch disk writes
  }
  function fsFlush() {
    if (!fsPlugin) return;
    clearTimeout(_fsTimer);
    _fsPending.forEach(key => {
      const value = localStorage.getItem(key);
      if (value === null) return;
      fsPlugin.writeFile({
        path: `${key}.json`,
        directory: 'EXTERNAL',
        data: value,
        encoding: 'utf8',
        recursive: true
      }).catch(() => {/* best-effort mirror */});
    });
    _fsPending.clear();
  }

  // Remove plaintext history/results mirrors left by older builds.
  async function cleanupLegacyMirrors(force) {
    if (!fsPlugin) return;
    if (!force && localStorage.getItem('ic_mirror_cleanup_v1') === '1') return;
    for (const name of ['calcHistory.json', 'calcResults.json']) {
      try {
        await fsPlugin.deleteFile({
          path: name,
          directory: 'EXTERNAL'
        });
      } catch (e) {/* already gone */}
    }
    try {
      localStorage.setItem('ic_mirror_cleanup_v1', '1');
    } catch (e) {}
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
    results: 'ic_results_v1'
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
  const vaultChains = {
    saved: Promise.resolve(),
    history: Promise.resolve(),
    results: Promise.resolve()
  };
  const vaultTimers = {
    saved: null,
    history: null,
    results: null
  };
  const vaultPending = {
    saved: null,
    history: null,
    results: null
  };
  function vaultNativePlugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.Plugins) return null;
    const native = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : cap.platform && cap.platform !== 'web';
    return native ? cap.Plugins.SecureStorage || null : null;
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
    const key = await crypto.subtle.generateKey({
      name: 'AES-GCM',
      length: 256
    }, false, ['encrypt', 'decrypt']);
    await new Promise(resolve => {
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
        if (!dbs.some(db => db.name === VAULT_DB_NAME)) return;
      }
      const db = vaultDb || (await vaultIdbOpen());
      await new Promise(resolve => {
        const tx = db.transaction(VAULT_DB_STORE, 'readwrite');
        tx.objectStore(VAULT_DB_STORE).delete(VAULT_DB_KEY);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      });
    } catch (e) {/* best effort */}
  }
  async function vaultNativeRawKey(create) {
    const plugin = vaultNativePlugin();
    if (!plugin) return null;
    const prefixedKey = VAULT_SECURE_PREFIX + VAULT_SECURE_KEY;
    try {
      const res = await plugin.internalGetItem({
        prefixedKey,
        sync: false
      });
      const data = res && res.data;
      if (typeof data === 'string' && data) return b64ToBytes(data);
      if (!create) return null;
      const raw = crypto.getRandomValues(new Uint8Array(32));
      await plugin.internalSetItem({
        prefixedKey,
        data: bufToB64(raw.buffer),
        sync: false
      });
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
          return crypto.subtle.importKey('raw', raw, {
            name: 'AES-GCM'
          }, false, ['encrypt', 'decrypt']);
        }
        return vaultIdbGet(true);
      })().then(key => {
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
    const ct = await crypto.subtle.encrypt({
      name: 'AES-GCM',
      iv
    }, key, plain);
    return VAULT_PREFIX + bufToB64(iv) + '.' + bufToB64(ct);
  }
  async function vaultDecryptRaw(raw, keyOverride) {
    const key = keyOverride || (await vaultEnsureKey());
    if (!key) throw new Error('No vault key');
    let body = String(raw || '');
    if (body.indexOf(VAULT_PREFIX) === 0) body = body.slice(VAULT_PREFIX.length);else if (body.indexOf(VAULT_LEGACY_PREFIX) === 0) body = body.slice(VAULT_LEGACY_PREFIX.length);else throw new Error('Not encrypted');
    const parts = body.split('.');
    if (parts.length !== 2) throw new Error('Bad vault format');
    const plain = await crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: b64ToBytes(parts[0])
    }, key, b64ToBytes(parts[1]));
    const parsed = JSON.parse(new TextDecoder().decode(plain));
    if (parsed && typeof parsed === 'object' && parsed.v === 1 && Object.prototype.hasOwnProperty.call(parsed, 'd')) {
      return parsed.d;
    }
    return parsed;
  }

  // Decrypt with the current key, falling back to the old IDB-only
  // key so an interrupted native-key migration never loses data.
  async function vaultDecryptStored(raw) {
    try {
      return {
        value: await vaultDecryptRaw(raw),
        legacy: false
      };
    } catch (e) {
      const legacyKey = await vaultIdbGet(false);
      if (!legacyKey) throw e;
      return {
        value: await vaultDecryptRaw(raw, legacyKey),
        legacy: true
      };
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
          showAppToast('Could not save securely — will retry');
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
    try {
      json = JSON.stringify(value);
    } catch (e) {
      return Promise.resolve(false);
    }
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
    try {
      json = JSON.stringify(value);
    } catch (e) {
      return;
    }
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
    kinds.forEach(name => {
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
    } catch (e) {/* backup is best effort */}
    showAppToast('Saved data could not be decrypted');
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
          if (savedRaw.indexOf(VAULT_PREFIX) === 0 || savedRaw.indexOf(VAULT_LEGACY_PREFIX) === 0) {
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
              try {
                await vaultWriteImmediate('saved', JSON.stringify(parsed));
              } catch (e) {}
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
            try {
              await vaultWriteImmediate('history', JSON.stringify(historyData));
            } catch (e) {}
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
          } catch (e) {/* keep plaintext for next run */}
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
          if ((decoded.legacy || resRaw.indexOf(VAULT_PREFIX) !== 0) && resultsData && typeof resultsData === 'object') {
            try {
              await vaultWriteImmediate('results', JSON.stringify(resultsData));
            } catch (e) {}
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
          } catch (e) {/* keep plaintext for next run */}
        }
      }
      if (resultsData && typeof resultsData === 'object') vaultResults = resultsData;

      // The native key replaced the old IDB-only key; remove it.
      if (vaultUsingNativeKey) await vaultDropIdbKey();
      savedLoaded = true;
      if (!appLocked) {
        renderSavedLists();
        renderHistory();
        if (vaultResults) restoreResultsFromStorage(vaultResults);
      }
    })();
    return vaultLoadPromise;
  }
  async function vaultStartFresh() {
    await Promise.all(Object.values(vaultChains));
    vaultReadOnly = false;
    VAULT_KEY_NAMES.forEach(kind => {
      clearTimeout(vaultTimers[kind]);
      vaultTimers[kind] = null;
      vaultPending[kind] = null;
      try {
        localStorage.removeItem(VAULT_KEYS[kind]);
        localStorage.removeItem(VAULT_KEYS[kind] + VAULT_BAK);
      } catch (e) {}
    });
    ['calcHistory', 'calcResults'].forEach(key => {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
    });
    savedItems = [];
    appState.history = [];
    vaultResults = null;
    vaultCryptoKey = null;
    vaultKeyPromise = null;
    await cleanupLegacyMirrors(true);
    await sweepExportCache();
    location.reload();
  }
  async function vaultWipe() {
    await Promise.all(Object.values(vaultChains));
    VAULT_KEY_NAMES.forEach(kind => {
      clearTimeout(vaultTimers[kind]);
      vaultTimers[kind] = null;
      vaultPending[kind] = null;
      try {
        localStorage.removeItem(VAULT_KEYS[kind]);
        localStorage.removeItem(VAULT_KEYS[kind] + VAULT_BAK);
      } catch (e) {}
    });
    ['calcHistory', 'calcResults', 'ic_mirror_cleanup_v1'].forEach(key => {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
    });
    try {
      if (vaultDb) {
        vaultDb.close();
        vaultDb = null;
      }
      await new Promise(resolve => {
        const req = indexedDB.deleteDatabase(VAULT_DB_NAME);
        req.onsuccess = resolve;
        req.onerror = resolve;
        req.onblocked = resolve;
      });
    } catch (e) {/* best effort */}
    const plugin = vaultNativePlugin();
    if (plugin) {
      try {
        await plugin.internalRemoveItem({
          prefixedKey: VAULT_SECURE_PREFIX + VAULT_SECURE_KEY,
          sync: false
        });
      } catch (e) {/* best effort */}
    }
    await cleanupLegacyMirrors(true);
    await sweepExportCache();
    savedItems = [];
    appState.history = [];
    vaultResults = null;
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
  function saveResultsToStorage() {
    clearTimeout(_resT);
    _resT = setTimeout(() => {
      _resT = null;
      saveResultsNow();
    }, 500);
  }
  function flushResults() {
    if (_resT) {
      clearTimeout(_resT);
      _resT = null;
      saveResultsNow();
    }
  }
  function saveResultsNow() {
    try {
      const data = {
        currentResult: appState.currentResult ? _objectSpread(_objectSpread({}, appState.currentResult), {}, {
          text: undefined
        }) : null,
        currentEmiResult: appState.currentEmiResult ? _objectSpread(_objectSpread({}, appState.currentEmiResult), {}, {
          text: undefined
        }) : null,
        currentSettlementResult: appState.currentSettlementResult ? _objectSpread({}, appState.currentSettlementResult) : null,
        currentRevSettlementResult: appState.currentRevSettlementResult ? _objectSpread({}, appState.currentRevSettlementResult) : null,
        currentSplitResult: appState.currentSplitResult ? _objectSpread(_objectSpread({}, appState.currentSplitResult), {}, {
          text: undefined
        }) : null,
        currentDiscountResult: appState.currentDiscountResult ? _objectSpread(_objectSpread({}, appState.currentDiscountResult), {}, {
          text: undefined
        }) : null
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
          var _elements$resultActio;
          const r0 = data.currentResult;
          let it = r0.interest,
            tt = r0.total;
          if (typeof it !== 'number' || typeof tt !== 'number') {
            // older saved data: recompute with time + frequency
            const U = {
              Years: 1,
              Months: 1 / 12,
              Days: 1 / 365,
              Minutes: 1 / 525600,
              Seconds: 1 / 31536000
            };
            const y = (r0.time || 0) * (U[r0.timeUnit] || 1);
            const n = {
              Annually: 1,
              'Semi-Annually': 2,
              Quarterly: 4,
              Monthly: 12
            }[r0.frequency] || 1;
            tt = r0.type === 'compound' ? r0.principal * Math.pow(1 + r0.rate / (100 * n), n * y) : r0.principal * (1 + r0.rate * y / 100);
            it = tt - r0.principal;
          }
          const f = v => Number(v).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          });
          const typeLabel = r0.type === 'compound' ? 'Compound' : 'Simple';
          elements.interestResult.innerHTML = `${typeLabel} Interest: ₹${f(it)}<br>Total Amount: ₹${f(tt)}`;
          (_elements$resultActio = elements.resultActions) === null || _elements$resultActio === void 0 || _elements$resultActio.classList.remove('hidden');
          // The saved copy strips share text; rebuild it so Share/WhatsApp
          // still work after the app is reopened.
          appState.currentResult.text = `${typeLabel} Interest: ₹${f(it)}\nTotal Amount: ₹${f(tt)}`;
        }
      }
      if (data.currentSplitResult) {
        appState.currentSplitResult = data.currentSplitResult;
        const r0 = data.currentSplitResult;
        if (Array.isArray(r0.shares)) {
          appState.currentSplitResult.text = generateSplitText(r0.shares, Number(r0.subtotal) || 0, Number(r0.taxAmt) || 0, Number(r0.tipAmt) || 0, Number(r0.discount) || 0, Number(r0.grandTotal) || 0, Array.isArray(r0.names) ? r0.names : splitState.personNames, r0.mode || splitState.mode);
        } else {
          appState.currentSplitResult.text = '';
        }
      }
      if (data.currentEmiResult) {
        appState.currentEmiResult = data.currentEmiResult;
        const r0 = data.currentEmiResult;
        r0.text = '';
        if (elements.emiMonthly && isFinite(Number(r0.emi))) {
          var _elements$emiBreakdow, _elements$emiActions;
          elements.emiMonthly.textContent = `₹${Number(r0.emi).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}`;
          elements.emiTotalInterest.textContent = `₹${Number(r0.totalInterest).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}`;
          elements.emiTotalPayment.textContent = `₹${Number(r0.totalPayment).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}`;
          (_elements$emiBreakdow = elements.emiBreakdown) === null || _elements$emiBreakdow === void 0 || _elements$emiBreakdow.classList.remove('hidden');
          (_elements$emiActions = elements.emiActions) === null || _elements$emiActions === void 0 || _elements$emiActions.classList.remove('hidden');
          r0.text = `EMI Calculator Result\nLoan: ₹${Number(r0.principal).toLocaleString('en-IN')}\nRate: ${r0.rate}% p.a.\nTenure: ${r0.tenure} months\n\nMonthly EMI: ₹${Number(r0.emi).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}\nTotal Interest: ₹${Number(r0.totalInterest).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}\nTotal Payment: ₹${Number(r0.totalPayment).toLocaleString('en-IN', {
            maximumFractionDigits: 0
          })}`;
        }
      }
    } catch (e) {}
  }

  // ============================================================
  // Haptic Feedback (Issue 5)
  // ============================================================

  function vibrate(pattern = 10) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch (e) {}
    }
  }

  // Wrap playClickSound to include haptics
  const _origPlayClick = playClickSound;
  playClickSound = function () {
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
    const isFloat = end % 1 !== 0;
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
    if (isNaN(oldValue)) {
      element.textContent = '₹' + Number(newValue).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      return;
    }
    animateValue(element, oldValue, newValue, '₹', '', duration);
  }
  function animatePercent(element, newValue, duration = 400) {
    if (!element) return;
    const oldText = element.textContent.replace(/[%,\s]/g, '') || '0';
    const oldValue = parseFloat(oldText);
    if (isNaN(oldValue)) {
      element.textContent = newValue.toFixed(2) + '%';
      return;
    }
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
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        input.value = '';
        wrapper.classList.remove('filled');
        input.dispatchEvent(new Event('input', {
          bubbles: true
        }));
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
    const tabs = ['interest', 'emi', 'settlement', 'split', 'discount', 'compare', 'normal']; // 'discount' was missing
    let startX = 0;
    let startY = 0;
    let isSwiping = false;
    wrapper.addEventListener('touchstart', e => {
      if (e.target.closest('input, select, textarea, table, canvas, .dp-modal')) {
        startX = 0;
        return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      isSwiping = false;
    }, {
      passive: true
    });
    wrapper.addEventListener('touchmove', e => {
      if (!startX) return;
      const diffX = Math.abs(e.touches[0].clientX - startX);
      const diffY = Math.abs(e.touches[0].clientY - startY);
      if (diffX > diffY && diffX > 30) {
        isSwiping = true;
      }
    }, {
      passive: true
    });
    wrapper.addEventListener('touchend', e => {
      var _document$querySelect;
      if (!isSwiping || !startX) return;
      const diffX = e.changedTouches[0].clientX - startX;
      const currentTab = (_document$querySelect = document.querySelector('.tab-content.active')) === null || _document$querySelect === void 0 ? void 0 : _document$querySelect.id;
      const idx = tabs.indexOf(currentTab);
      if (diffX < -50 && idx < tabs.length - 1) {
        switchToTab(tabs[idx + 1]);
      } else if (diffX > 50 && idx > 0) {
        switchToTab(tabs[idx - 1]);
      }
      startX = 0;
      startY = 0;
      isSwiping = false;
    }, {
      passive: true
    });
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
  (_document$getElementB = document.getElementById('settings-toggle')) === null || _document$getElementB === void 0 || _document$getElementB.addEventListener('click', e => {
    e.stopPropagation();
    const panel = document.getElementById('settings-panel');
    panel === null || panel === void 0 || panel.classList.toggle('hidden');
    vibrate(5);
  });
  document.addEventListener('click', e => {
    const panel = document.getElementById('settings-panel');
    const toggle = document.getElementById('settings-toggle');
    if (panel && !panel.classList.contains('hidden') && !panel.contains(e.target) && !(toggle !== null && toggle !== void 0 && toggle.contains(e.target))) {
      panel.classList.add('hidden');
    }
  });

  // ============================================================
  // Scroll to Top on Tab Change (Issue 4)
  // ============================================================

  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  }
  function switchToTab(tabId) {
    const btn = document.querySelector(`.tab-item[data-tab="${tabId}"]`);
    if (btn) btn.click();
    scrollToTop();
  }

  // ============================================================
  // History Restore (Issue 6)
  // ============================================================

  function restoreHistoryItem(item) {
    const data = item.data;
    if (!data) return;
    switch (item.type) {
      case 'Interest':
        {
          var _elements$dateModeTog;
          switchToTab('interest');
          if (appState.isDateMode) (_elements$dateModeTog = elements.dateModeToggle) === null || _elements$dateModeTog === void 0 || _elements$dateModeTog.click();
          if (data.principal) {
            var _document$querySelect2, _document$getElementB2;
            document.getElementById('principal').value = Number(data.principal).toLocaleString('en-IN');
            if (data.rate != null) document.getElementById('rate').value = data.rate;
            if (data.time != null) document.getElementById('time').value = data.time;
            if (data.timeUnit) document.getElementById('time_unit').value = data.timeUnit;
            const isCompound = data.type === 'compound';
            document.getElementById('interest_type').value = isCompound ? 'compound' : 'simple';
            (_document$querySelect2 = document.querySelector('.slider-track')) === null || _document$querySelect2 === void 0 || _document$querySelect2.classList.toggle('active-compound', isCompound);
            document.getElementById('frequency-group').style.display = isCompound ? 'block' : 'none';
            if (isCompound && data.frequency) {
              document.getElementById('frequency').value = data.frequency;
              document.querySelectorAll('.freq-chip').forEach(c => {
                c.classList.toggle('active', c.dataset.value === data.frequency);
              });
            }
            // Re-submit to recalculate
            (_document$getElementB2 = document.getElementById('interest-form')) === null || _document$getElementB2 === void 0 || _document$getElementB2.dispatchEvent(new Event('submit'));
          }
          break;
        }
      case 'EMI':
        {
          switchToTab('emi');
          if (data.principal) {
            var _document$getElementB3;
            document.getElementById('emi-principal').value = Number(data.principal).toLocaleString('en-IN');
            if (data.rate != null) document.getElementById('emi-rate').value = data.rate;
            if (data.tenure) {
              document.getElementById('emi-tenure').value = data.tenure;
              document.getElementById('emi-tenure-unit').value = 'Months';
            }
            (_document$getElementB3 = document.getElementById('emi-form')) === null || _document$getElementB3 === void 0 || _document$getElementB3.dispatchEvent(new Event('submit'));
          }
          break;
        }
      case 'Comparison':
        {
          switchToTab('compare');
          if (data.principal) {
            document.getElementById('compare-principal').value = Number(data.principal).toLocaleString('en-IN');
            if (data.rate) document.getElementById('compare-rate').value = data.rate;
            if (data.time) document.getElementById('compare-time').value = data.time;
            // Trigger auto-calc
            ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
              var _document$getElementB4;
              (_document$getElementB4 = document.getElementById(id)) === null || _document$getElementB4 === void 0 || _document$getElementB4.dispatchEvent(new Event('input', {
                bubbles: true
              }));
            });
          }
          break;
        }
      case 'Bill Split':
        {
          switchToTab('split');
          if (Array.isArray(data.shares) && data.shares.length) {
            var _elements$itemsSectio, _elements$roundToggle, _elements$roundToggle2, _elements$splitTaxTog, _elements$splitTaxTog2;
            const shares = data.shares;
            const names = Array.isArray(data.names) && data.names.length ? data.names.slice() : shares.map((_, i) => `Person ${i + 1}`);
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
            const baseTotal = Number.isFinite(storedInputTotal) ? storedInputTotal : (Number(data.subtotal) || 0) + discountAmt;
            const storedSubtotal = Number(data.subtotal) || 0;
            let taxPct = Number(data.taxPct);
            if (!Number.isFinite(taxPct)) taxPct = storedSubtotal > 0 ? (Number(data.taxAmt) || 0) / storedSubtotal * 100 : 0;
            let tipPct = Number(data.tipPct);
            if (!Number.isFinite(tipPct)) tipPct = storedSubtotal > 0 ? (Number(data.tipAmt) || 0) / storedSubtotal * 100 : 0;
            elements.splitTotal.value = baseTotal > 0 ? baseTotal.toLocaleString('en-IN', {
              maximumFractionDigits: 2
            }) : '';
            elements.splitTax.value = taxPct > 0 ? trimNum(taxPct) : '';
            elements.splitTip.value = tipPct > 0 ? trimNum(tipPct) : '';
            elements.splitDiscount.value = discountAmt > 0 ? trimNum(discountAmt) : '';

            // Mode chips and panels
            document.querySelectorAll('.split-chip').forEach(c => {
              c.classList.toggle('active', c.dataset.mode === splitState.mode);
            });
            elements.splitModeInput.value = splitState.mode;
            (_elements$itemsSectio = elements.itemsSection) === null || _elements$itemsSectio === void 0 || _elements$itemsSectio.classList.toggle('hidden', splitState.mode !== 'items');

            // Toggles
            elements.roundToggle.setAttribute('aria-checked', String(splitState.roundOff));
            elements.roundToggle.classList.toggle('on', splitState.roundOff);
            (_elements$roundToggle = elements.roundToggle.querySelector('.toggle-pill')) === null || _elements$roundToggle === void 0 || _elements$roundToggle.classList.toggle('on', splitState.roundOff);
            (_elements$roundToggle2 = elements.roundToggle.querySelector('.toggle-knob')) === null || _elements$roundToggle2 === void 0 || _elements$roundToggle2.classList.toggle('on', splitState.roundOff);
            elements.splitTaxToggle.setAttribute('aria-checked', String(splitState.proportionalTax));
            elements.splitTaxToggle.classList.toggle('on', splitState.proportionalTax);
            (_elements$splitTaxTog = elements.splitTaxToggle.querySelector('.toggle-pill')) === null || _elements$splitTaxTog === void 0 || _elements$splitTaxTog.classList.toggle('on', splitState.proportionalTax);
            (_elements$splitTaxTog2 = elements.splitTaxToggle.querySelector('.toggle-knob')) === null || _elements$splitTaxTog2 === void 0 || _elements$splitTaxTog2.classList.toggle('on', splitState.proportionalTax);
            elements.splitTaxMode.value = splitState.proportionalTax ? 'proportional' : 'equal';

            // Items (old entries may store the assignee name instead of index)
            elements.itemsList.innerHTML = '';
            if (splitState.mode === 'items' && Array.isArray(data.items) && data.items.length) {
              data.items.forEach(item => {
                var _item$assignee;
                return addItemRow(item.name || '', item.amount || '', (_item$assignee = item.assignee) !== null && _item$assignee !== void 0 ? _item$assignee : 0);
              });
            } else {
              addItemRow('Item 1', '', 0);
            }
            elements.splitPeople.value = String(count);
            initSplitPeople();
            if (Array.isArray(data.personValues) && (splitState.mode === 'custom' || splitState.mode === 'percent' || splitState.mode === 'ratio')) {
              document.querySelectorAll('.person-value-input').forEach((input, i) => {
                const v = Number(data.personValues[i]);
                input.value = Number.isFinite(v) ? String(v) : '';
              });
            }
            calculateSplit();
          }
          break;
        }
      case 'Discount':
        {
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
      case 'Settlement':
        {
          switchToTab('settlement');
          if (data.mode === 'forward') {
            // Switch to forward mode
            const forwardOpt = document.querySelector('#settlement-mode-slider .slider-option[data-mode="forward"]');
            if (forwardOpt) forwardOpt.click();
            if (data.collection != null) document.getElementById('collection-amount').value = Number(data.collection).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            });
            if (data.charges != null) document.getElementById('total-charges').value = Number(data.charges).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            });
            if (data.settlenow != null) document.getElementById('settlenow-charges').value = Number(data.settlenow).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            });
            ['collection-amount', 'total-charges', 'settlenow-charges'].forEach(id => {
              var _document$getElementB5;
              (_document$getElementB5 = document.getElementById(id)) === null || _document$getElementB5 === void 0 || _document$getElementB5.dispatchEvent(new Event('input', {
                bubbles: true
              }));
            });
          } else {
            const reverseOpt = document.querySelector('#settlement-mode-slider .slider-option[data-mode="reverse"]');
            if (reverseOpt) reverseOpt.click();
            if (data.collection != null) document.getElementById('rev-collection-amount').value = Number(data.collection).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            });
            if (data.available != null) document.getElementById('rev-available').value = Number(data.available).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            });
            ['rev-collection-amount', 'rev-available'].forEach(id => {
              var _document$getElementB6;
              (_document$getElementB6 = document.getElementById(id)) === null || _document$getElementB6 === void 0 || _document$getElementB6.dispatchEvent(new Event('input', {
                bubbles: true
              }));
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
    if (value === null || value === undefined) {
      throw new Error(`Please enter a valid ${fieldName}`);
    }
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`Please enter a valid ${fieldName}`);
    }
    const parsed = parseFloat(value.replace(/,/g, ''));
    if (Number.isNaN(parsed)) {
      throw new Error(`Please enter a valid ${fieldName}`);
    }
    return parsed;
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
      if (calc.error) return {
        error: calc.error
      };
      const label = interestType === "simple" ? "Simple Interest" : "Compound Interest";
      return {
        result: `${label}: ₹${formatPlain(calc.interest)}<br>Total Amount: ₹${formatPlain(calc.total)}`,
        interest: calc.interest,
        total: calc.total,
        frequency
      };
    } catch (e) {
      return {
        error: e.message
      };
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
      var _elements$soundOnIcon, _elements$soundOffIco;
      (_elements$soundOnIcon = elements.soundOnIcon) === null || _elements$soundOnIcon === void 0 || _elements$soundOnIcon.classList.remove('hidden');
      (_elements$soundOffIco = elements.soundOffIcon) === null || _elements$soundOffIco === void 0 || _elements$soundOffIco.classList.add('hidden');
    } else {
      var _elements$soundOnIcon2, _elements$soundOffIco2;
      (_elements$soundOnIcon2 = elements.soundOnIcon) === null || _elements$soundOnIcon2 === void 0 || _elements$soundOnIcon2.classList.add('hidden');
      (_elements$soundOffIco2 = elements.soundOffIcon) === null || _elements$soundOffIco2 === void 0 || _elements$soundOffIco2.classList.remove('hidden');
    }
  }
  (_elements$soundToggle = elements.soundToggle) === null || _elements$soundToggle === void 0 || _elements$soundToggle.addEventListener('click', () => {
    appState.soundEnabled = !appState.soundEnabled;
    localStorage.setItem('soundEnabled', appState.soundEnabled);
    fsMirror('soundEnabled');
    updateSoundIcon();
    playClickSound();
  });

  // ============================================================
  // Date Mode Toggle
  // ============================================================

  (_elements$dateModeTog2 = elements.dateModeToggle) === null || _elements$dateModeTog2 === void 0 || _elements$dateModeTog2.addEventListener('click', () => {
    var _elements$togglePill, _elements$dateModeTog3, _elements$dtIcon;
    playClickSound();
    appState.isDateMode = !appState.isDateMode;
    elements.dateModeToggle.setAttribute('aria-checked', appState.isDateMode);
    (_elements$togglePill = elements.togglePill) === null || _elements$togglePill === void 0 || _elements$togglePill.classList.toggle('on', appState.isDateMode);
    (_elements$dateModeTog3 = elements.dateModeToggle) === null || _elements$dateModeTog3 === void 0 || _elements$dateModeTog3.classList.toggle('on', appState.isDateMode);
    (_elements$dtIcon = elements.dtIcon) === null || _elements$dtIcon === void 0 || _elements$dtIcon.classList.toggle('on', appState.isDateMode);
    if (appState.isDateMode) {
      var _elements$manualTimeG, _elements$dateRangeGr;
      (_elements$manualTimeG = elements.manualTimeGroup) === null || _elements$manualTimeG === void 0 || _elements$manualTimeG.classList.add('hidden');
      (_elements$dateRangeGr = elements.dateRangeGroup) === null || _elements$dateRangeGr === void 0 || _elements$dateRangeGr.classList.add('visible');
      // Set default dates
      const today = new Date();
      if (elements.startDateInput && !elements.startDateInput.value) {
        elements.startDateInput.value = toISO(today);
        const disp = document.getElementById('start-date-display');
        if (disp) {
          disp.textContent = formatDisplay(today);
          disp.parentElement.classList.add('filled');
        }
      }
      if (elements.endDateInput && !elements.endDateInput.value) {
        const nextYear = new Date(today);
        nextYear.setFullYear(nextYear.getFullYear() + 1);
        elements.endDateInput.value = toISO(nextYear);
        const disp = document.getElementById('end-date-display');
        if (disp) {
          disp.textContent = formatDisplay(nextYear);
          disp.parentElement.classList.add('filled');
        }
      }
      calculateDateDiff();
    } else {
      var _elements$manualTimeG2, _elements$dateRangeGr2, _elements$calculatedP;
      (_elements$manualTimeG2 = elements.manualTimeGroup) === null || _elements$manualTimeG2 === void 0 || _elements$manualTimeG2.classList.remove('hidden');
      (_elements$dateRangeGr2 = elements.dateRangeGroup) === null || _elements$dateRangeGr2 === void 0 || _elements$dateRangeGr2.classList.remove('visible');
      (_elements$calculatedP = elements.calculatedPeriod) === null || _elements$calculatedP === void 0 || _elements$calculatedP.classList.add('hidden');
    }
  });
  function calculateDateDiff() {
    var _elements$startDateIn, _elements$endDateInpu, _elements$calculatedP3;
    if (!((_elements$startDateIn = elements.startDateInput) !== null && _elements$startDateIn !== void 0 && _elements$startDateIn.value) || !((_elements$endDateInpu = elements.endDateInput) !== null && _elements$endDateInpu !== void 0 && _elements$endDateInpu.value)) return null;
    const start = new Date(elements.startDateInput.value);
    const end = new Date(elements.endDateInput.value);
    if (end <= start) {
      var _elements$calculatedP2;
      (_elements$calculatedP2 = elements.calculatedPeriod) === null || _elements$calculatedP2 === void 0 || _elements$calculatedP2.classList.add('hidden');
      return null;
    }
    const diffMs = end - start;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffYears = diffDays / 365;
    (_elements$calculatedP3 = elements.calculatedPeriod) === null || _elements$calculatedP3 === void 0 || _elements$calculatedP3.classList.remove('hidden');
    if (diffDays < 30) {
      elements.periodText.textContent = `${diffDays} days`;
    } else if (diffDays < 365) {
      const months = Math.round(diffDays / 30 * 10) / 10;
      elements.periodText.textContent = `${months} months  ·  ${diffDays} days`;
    } else {
      const yrs = Math.floor(diffYears);
      const remDays = diffDays - yrs * 365;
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
  (_elements$startDateIn2 = elements.startDateInput) === null || _elements$startDateIn2 === void 0 || _elements$startDateIn2.addEventListener('change', calculateDateDiff);
  (_elements$endDateInpu2 = elements.endDateInput) === null || _elements$endDateInpu2 === void 0 || _elements$endDateInpu2.addEventListener('change', calculateDateDiff);

  // ============================================================
  // Premium Date Picker — Year → Month → Day drill-down
  // ============================================================

  const dp = {
    target: null,
    // 'start' | 'end'
    view: 'day',
    // 'day' | 'month' | 'year'
    cursorYear: 2026,
    cursorMonth: 0,
    // 0-11
    cursorDay: 1,
    tempDate: null,
    // Date while picking (applied on Done)
    startDate: null,
    // Date | null
    endDate: null // Date | null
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
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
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
    dpLabel.textContent = dp.view === 'day' ? `${MONTHS_FULL[dp.cursorMonth]} ${dp.cursorYear}` : dp.view === 'month' ? `${dp.cursorYear}` : `${dp.cursorYear - 6} – ${dp.cursorYear + 6}`;
    dpPrev.style.visibility = 'visible';
    dpNext.style.visibility = 'visible';
    if (dp.view === 'day') renderDays();else if (dp.view === 'month') renderMonths();else renderYears();
  }
  function renderDays() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const first = new Date(dp.cursorYear, dp.cursorMonth, 1);
    const daysInMonth = new Date(dp.cursorYear, dp.cursorMonth + 1, 0).getDate();
    const startWeekday = first.getDay();
    const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(w => `<span>${w}</span>`).join('');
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
  dpLabel === null || dpLabel === void 0 || dpLabel.addEventListener('click', () => {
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
  dpPrev === null || dpPrev === void 0 || dpPrev.addEventListener('click', () => {
    playClickSound();
    if (dp.view === 'day') {
      dp.cursorMonth--;
      if (dp.cursorMonth < 0) {
        dp.cursorMonth = 11;
        dp.cursorYear--;
      }
    } else if (dp.view === 'month') {
      dp.cursorYear--;
    } else {
      dp.cursorYear -= 15;
    }
    renderDatePicker();
  });
  dpNext === null || dpNext === void 0 || dpNext.addEventListener('click', () => {
    playClickSound();
    if (dp.view === 'day') {
      dp.cursorMonth++;
      if (dp.cursorMonth > 11) {
        dp.cursorMonth = 0;
        dp.cursorYear++;
      }
    } else if (dp.view === 'month') {
      dp.cursorYear++;
    } else {
      dp.cursorYear += 15;
    }
    renderDatePicker();
  });
  dpToday === null || dpToday === void 0 || dpToday.addEventListener('click', () => {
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
  dpCancel === null || dpCancel === void 0 || dpCancel.addEventListener('click', () => {
    playClickSound();
    closeDatePicker();
  });
  dpClose === null || dpClose === void 0 || dpClose.addEventListener('click', () => {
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
  dpDone === null || dpDone === void 0 || dpDone.addEventListener('click', () => {
    playClickSound();
    applyTempDate();
    closeDatePicker();
  });
  dpOverlay === null || dpOverlay === void 0 || dpOverlay.addEventListener('click', e => {
    if (e.target === dpOverlay) closeDatePicker();
  });
  (_document$getElementB7 = document.getElementById('start-date-btn')) === null || _document$getElementB7 === void 0 || _document$getElementB7.addEventListener('click', () => {
    playClickSound();
    vibrate(8);
    openDatePicker('start');
  });
  (_document$getElementB8 = document.getElementById('end-date-btn')) === null || _document$getElementB8 === void 0 || _document$getElementB8.addEventListener('click', () => {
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
  // Bottom Tab Bar Navigation
  // ============================================================

  document.querySelectorAll('.tab-item').forEach(btn => {
    btn.addEventListener('click', () => {
      var _document$querySelect3, _document$getElementB9;
      playClickSound();
      const currentTab = (_document$querySelect3 = document.querySelector('.tab-content.active')) === null || _document$querySelect3 === void 0 ? void 0 : _document$querySelect3.id;
      if (currentTab === 'interest' && appState.interestChart) {
        appState.interestChart.destroy();
        appState.interestChart = null;
      } else if (currentTab === 'emi' && appState.emiChart) {
        appState.emiChart.destroy();
        appState.emiChart = null;
      } else if (currentTab === 'compare' && appState.compareChart) {
        appState.compareChart.destroy();
        appState.compareChart = null;
      }
      document.querySelectorAll('.tab-item').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const tabId = btn.dataset.tab;
      (_document$getElementB9 = document.getElementById(tabId)) === null || _document$getElementB9 === void 0 || _document$getElementB9.classList.add('active');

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
    });
  });

  // ============================================================
  // History Management
  // ============================================================

  const COALESCE_TYPES = new Set(['Settlement', 'Bill Split']); // live auto-calc tabs
  let _histTimer = null;
  function persistHistory() {
    clearTimeout(_histTimer);
    _histTimer = setTimeout(() => {
      _histTimer = null;
      writeHistory();
    }, 600);
  }
  function writeHistory() {
    try {
      vaultSet('history', appState.history);
    } catch (e) {}
  }
  function flushHistory() {
    if (_histTimer) {
      clearTimeout(_histTimer);
      _histTimer = null;
      writeHistory();
    }
  }
  function saveToHistory(type, data) {
    var _elements$historySide;
    if (vaultReadOnly) return;
    const now = Date.now();
    const last = appState.history[0];
    const entry = {
      id: now,
      type: type,
      data: data,
      t: now,
      date: new Date().toLocaleString('en-IN')
    };
    if (last && COALESCE_TYPES.has(type) && last.type === type && now - (last.t || last.id) < 4000) {
      entry.id = last.id; // same typing session: update, don't add one entry per keystroke
      appState.history[0] = entry;
    } else {
      appState.history.unshift(entry);
      if (appState.history.length > 50) appState.history.length = 50;
    }
    persistHistory();
    if ((_elements$historySide = elements.historySidebar) !== null && _elements$historySide !== void 0 && _elements$historySide.classList.contains('open')) renderHistory();
  }
  let historyQuery = '';
  function renderHistory() {
    var _elements$historySear;
    if (appLocked) return;
    if (!elements.historyList) return;
    const total = appState.history.length;
    const query = historyQuery.trim().toLowerCase();
    const rows = [];
    appState.history.forEach(item => {
      const display = historyDisplay(item);
      const haystack = [item.type, item.date, display.value, display.detail, item.data && item.data.summary].join(' ').toLowerCase();
      if (query && haystack.indexOf(query) === -1) return;
      rows.push({
        item,
        display,
        ts: historyTimestamp(item)
      });
    });
    rows.sort((a, b) => b.ts - a.ts);
    if (elements.historyCount) {
      if (!total) elements.historyCount.textContent = 'No calculations yet';else if (query) elements.historyCount.textContent = `${rows.length} of ${total} shown`;else elements.historyCount.textContent = `${total} calculation${total === 1 ? '' : 's'}`;
    }
    if (elements.clearHistory) elements.clearHistory.disabled = total === 0;
    (_elements$historySear = elements.historySearchClear) === null || _elements$historySear === void 0 || _elements$historySear.classList.toggle('hidden', !query);
    if (!total) {
      elements.historyList.innerHTML = historyEmptyMarkup(false);
      return;
    }
    if (!rows.length) {
      var _elements$historyList;
      elements.historyList.innerHTML = historyEmptyMarkup(true);
      (_elements$historyList = elements.historyList.querySelector('[data-hist-clear]')) === null || _elements$historyList === void 0 || _elements$historyList.addEventListener('click', clearHistorySearch);
      return;
    }
    const groups = [];
    const groupIndex = {};
    rows.forEach(row => {
      const key = row.ts ? historyDayStart(row.ts) : 0;
      if (groupIndex[key] == null) {
        groupIndex[key] = groups.length;
        groups.push({
          key,
          ts: row.ts,
          items: []
        });
      }
      groups[groupIndex[key]].items.push(row);
    });
    elements.historyList.innerHTML = groups.map(group => `
            <div class="history-day">
                <span>${escapeHtml(historyDayLabel(group.ts))}</span>
                <span class="history-day-count">${group.items.length}</span>
            </div>
            ${group.items.map(({
      item,
      display,
      ts
    }) => {
      const meta = historyTypeMeta(item.type);
      return `
                    <div class="history-item" data-id="${escapeHtml(String(item.id))}"
                         data-type="${historyTypeKey(item.type)}" role="button" tabindex="0"
                         aria-label="Reuse ${escapeHtml(meta.label)} calculation">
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
                                aria-label="Delete ${escapeHtml(meta.label)} calculation">
                            <i class="bi bi-trash3"></i>
                        </button>
                    </div>
                `;
    }).join('')}
        `).join('');
    elements.historyList.querySelectorAll('.history-item-delete').forEach(btn => {
      btn.addEventListener('click', e => {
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
      itemEl.addEventListener('click', e => {
        if (e.target.closest('.history-item-delete')) return;
        activate();
      });
      itemEl.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('.history-item-delete')) return;
        e.preventDefault();
        activate();
      });
    });
  }
  const HISTORY_TYPE_META = {
    Interest: {
      icon: 'bi-percent',
      label: 'Interest'
    },
    EMI: {
      icon: 'bi-bank',
      label: 'EMI'
    },
    Settlement: {
      icon: 'bi-wallet2',
      label: 'Settlement'
    },
    'Bill Split': {
      icon: 'bi-people-fill',
      label: 'Bill Split'
    },
    Discount: {
      icon: 'bi-tags-fill',
      label: 'Discount'
    },
    Comparison: {
      icon: 'bi-bar-chart-line',
      label: 'Comparison'
    },
    Calculator: {
      icon: 'bi-grid-3x3-gap-fill',
      label: 'Calculator'
    }
  };
  function historyTypeMeta(type) {
    return HISTORY_TYPE_META[type] || {
      icon: 'bi-clock-history',
      label: type || 'Calculation'
    };
  }
  function historyTypeKey(type) {
    return String(type || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  function historyInr(value) {
    const n = Number(value);
    return Number.isFinite(n) ? '₹' + n.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    }) : '';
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
    let value = String(d.summary || type);
    let detail = '';
    if (type === 'Interest') {
      if (d.total != null) value = historyInr(d.total);
      const bits = [];
      if (d.principal != null) bits.push(historyInr(d.principal));
      if (d.rate != null) bits.push(`${d.rate}% p.a.`);
      if (d.time != null) bits.push(`${d.time} ${d.timeUnit || ''}`.trim());
      detail = bits.join(' · ');
    } else if (type === 'EMI') {
      const bits = [];
      if (d.principal != null) bits.push(historyInr(d.principal));
      if (d.rate != null) bits.push(`${d.rate}% p.a.`);
      if (d.tenure != null) bits.push(`${d.tenure} ${d.tenureUnit === 'Years' ? 'years' : 'months'}`);
      detail = bits.join(' · ');
    } else if (type === 'Comparison') {
      const bits = [];
      if (d.principal != null) bits.push(historyInr(d.principal));
      if (d.rate != null) bits.push(`${d.rate}% p.a.`);
      if (d.time != null) bits.push(`${d.time} years`);
      detail = bits.join(' · ');
    } else if (type === 'Settlement') {
      detail = `${d.mode === 'reverse' ? 'Reverse' : 'Forward'} · Collection ${historyInr(d.collection)}`;
    } else if (type === 'Bill Split') {
      if (Array.isArray(d.names) && d.names.length) {
        detail = d.names.slice(0, 3).join(', ') + (d.names.length > 3 ? '…' : '');
      }
    } else if (type === 'Discount') {
      if (d.discountAmt != null) detail = `You save ${historyInr(d.discountAmt)}`;
    } else if (type === 'Calculator') {
      const summary = String(d.summary || '');
      const eq = summary.lastIndexOf(' = ');
      if (eq > 0) {
        detail = summary.slice(0, eq);
        value = summary.slice(eq + 3);
      }
    }
    return {
      value: value || type,
      detail: detail || ''
    };
  }
  function historyDayStart(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function historyDayLabel(ts) {
    if (!ts) return 'Earlier';
    const day = historyDayStart(ts);
    const today = historyDayStart(Date.now());
    const diff = Math.round((today - day) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    const d = new Date(day);
    const options = {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    };
    if (d.getFullYear() !== new Date(today).getFullYear()) options.year = 'numeric';
    return d.toLocaleDateString('en-IN', options);
  }
  function historyTimeLabel(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit'
      });
    } catch (e) {
      return '';
    }
  }
  function historyEmptyMarkup(isSearch) {
    if (isSearch) {
      return `
                <div class="history-empty">
                    <span class="history-empty-icon"><i class="bi bi-search"></i></span>
                    <strong>No matches</strong>
                    <p>Try a different name, amount or date.</p>
                    <button type="button" class="history-empty-btn" data-hist-clear>Clear search</button>
                </div>`;
    }
    return `
            <div class="history-empty">
                <span class="history-empty-icon"><i class="bi bi-clock-history"></i></span>
                <strong>Nothing here yet</strong>
                <p>Your calculations will appear here. Tap any entry to reuse it.</p>
            </div>`;
  }
  function clearHistorySearch() {
    historyQuery = '';
    if (elements.historySearchInput) elements.historySearchInput.value = '';
    renderHistory();
  }
  function closeHistory() {
    var _elements$historySide2, _elements$historyOver;
    (_elements$historySide2 = elements.historySidebar) === null || _elements$historySide2 === void 0 || _elements$historySide2.classList.remove('open');
    (_elements$historyOver = elements.historyOverlay) === null || _elements$historyOver === void 0 || _elements$historyOver.classList.remove('open');
  }
  (_elements$historySear2 = elements.historySearchInput) === null || _elements$historySear2 === void 0 || _elements$historySear2.addEventListener('input', e => {
    historyQuery = e.target.value || '';
    renderHistory();
  });
  (_elements$historySear3 = elements.historySearchClear) === null || _elements$historySear3 === void 0 || _elements$historySear3.addEventListener('click', clearHistorySearch);
  (_elements$openHistory = elements.openHistory) === null || _elements$openHistory === void 0 || _elements$openHistory.addEventListener('click', () => {
    var _elements$historySide3, _elements$historyOver2;
    historyQuery = '';
    if (elements.historySearchInput) elements.historySearchInput.value = '';
    renderHistory();
    (_elements$historySide3 = elements.historySidebar) === null || _elements$historySide3 === void 0 || _elements$historySide3.classList.add('open');
    (_elements$historyOver2 = elements.historyOverlay) === null || _elements$historyOver2 === void 0 || _elements$historyOver2.classList.add('open');
    playClickSound();
  });
  (_elements$closeHistor = elements.closeHistory) === null || _elements$closeHistor === void 0 || _elements$closeHistor.addEventListener('click', closeHistory);
  (_elements$historyOver3 = elements.historyOverlay) === null || _elements$historyOver3 === void 0 || _elements$historyOver3.addEventListener('click', closeHistory);
  function showConfirmModal(message, confirmLabel) {
    return new Promise(resolve => {
      const overlay = document.getElementById('custom-modal-overlay');
      const msg = document.getElementById('modal-message');
      const confirmBtn = document.getElementById('modal-confirm');
      const cancelBtn = document.getElementById('modal-cancel');
      if (!overlay || !msg || !confirmBtn || !cancelBtn) {
        resolve(true);
        return;
      }
      msg.textContent = message;
      confirmBtn.textContent = confirmLabel || 'Confirm';
      overlay.classList.remove('hidden');
      const cleanup = () => {
        overlay.classList.add('hidden');
      };
      confirmBtn.onclick = () => {
        cleanup();
        resolve(true);
      };
      cancelBtn.onclick = () => {
        cleanup();
        resolve(false);
      };
      overlay.onclick = e => {
        if (e.target === overlay) {
          cleanup();
          resolve(false);
        }
      };
    });
  }
  (_elements$clearHistor = elements.clearHistory) === null || _elements$clearHistor === void 0 || _elements$clearHistor.addEventListener('click', async () => {
    const confirmed = await showConfirmModal('Clear all history?');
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
      wrapper === null || wrapper === void 0 || wrapper.classList.remove('valid');
      wrapper === null || wrapper === void 0 || wrapper.classList.add('invalid');
      return false;
    } else {
      wrapper === null || wrapper === void 0 || wrapper.classList.remove('invalid');
      wrapper === null || wrapper === void 0 || wrapper.classList.add('valid');
      return true;
    }
  }
  function groupIN(intStr) {
    // Indian grouping without parseInt (no precision loss on long numbers)
    intStr = intStr.replace(/^0+(?=\d)/, '');
    if (intStr.length <= 3) return intStr;
    return intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + intStr.slice(-3);
  }
  function formatInputValue(input) {
    var _input$selectionStart;
    const raw = input.value;
    const caret = (_input$selectionStart = input.selectionStart) !== null && _input$selectionStart !== void 0 ? _input$selectionStart : raw.length;
    const keep = raw.slice(0, caret).replace(/[^\d.]/g, '').length; // digits/dots left of caret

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
    if (document.activeElement === input) {
      // keep the caret where the user is typing
      let seen = 0,
        pos = 0;
      const v = input.value;
      while (pos < v.length && seen < keep) {
        if (/[\d.]/.test(v[pos])) seen++;
        pos++;
      }
      try {
        input.setSelectionRange(pos, pos);
      } catch (e) {}
    }
    const errorSpan = document.getElementById(`${input.id}-error`);
    if (errorSpan) errorSpan.textContent = '';
    validateInput(input, 0);
  }

  // Attach validation to all number inputs
  ['principal', 'rate', 'time', 'emi-principal', 'emi-rate', 'emi-tenure', 'compare-principal', 'compare-rate', 'compare-time', 'collection-amount', 'total-charges', 'settlenow-charges', 'rev-collection-amount', 'rev-available', 'split-total', 'split-tax', 'split-tip', 'split-discount'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', e => formatInputValue(e.target));
      el.addEventListener('blur', e => validateInput(e.target, 0));
    }
  });

  // ============================================================
  // Interest Type Toggle (Simple/Compound)
  // ============================================================

  (_elements$sliderTrack = elements.sliderTrack) === null || _elements$sliderTrack === void 0 || _elements$sliderTrack.addEventListener('click', e => {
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

  (_elements$interestFor = elements.interestForm) === null || _elements$interestFor === void 0 || _elements$interestFor.addEventListener('submit', async e => {
    var _elements$interestSke, _elements$resultActio2, _elements$breakdownCo, _elements$chartContai;
    e.preventDefault();
    playClickSound();
    vibrate(15);

    // Date mode validation
    if (appState.isDateMode) {
      const diff = calculateDateDiff();
      if (!diff || diff <= 0) {
        elements.interestResult.innerHTML = '<p class="error">Please select a valid date range</p>';
        return;
      }
    }

    // Show skeleton
    (_elements$interestSke = elements.interestSkeleton) === null || _elements$interestSke === void 0 || _elements$interestSke.classList.remove('hidden');
    elements.interestResult.innerHTML = '';
    (_elements$resultActio2 = elements.resultActions) === null || _elements$resultActio2 === void 0 || _elements$resultActio2.classList.add('hidden');
    (_elements$breakdownCo = elements.breakdownContainer) === null || _elements$breakdownCo === void 0 || _elements$breakdownCo.classList.add('hidden');
    (_elements$chartContai = elements.chartContainer) === null || _elements$chartContai === void 0 || _elements$chartContai.classList.add('hidden');
    try {
      const formData = new FormData(elements.interestForm);
      // Fully offline: compute locally instead of POSTing to the server
      const data = calculateInterestLocal(formData);
      (_elements$interestSke2 => {
        elements.interestProgress.style.display = 'none';
        (_elements$interestSke2 = elements.interestSkeleton) === null || _elements$interestSke2 === void 0 || _elements$interestSke2.classList.add('hidden');
        if (data.error) {
          var _elements$resultActio3;
          elements.interestResult.innerHTML = `<p class="error">${data.error}</p>`;
          (_elements$resultActio3 = elements.resultActions) === null || _elements$resultActio3 === void 0 || _elements$resultActio3.classList.add('hidden');
        } else {
          var _elements$resultActio4;
          elements.interestResult.innerHTML = data.result;
          (_elements$resultActio4 = elements.resultActions) === null || _elements$resultActio4 === void 0 || _elements$resultActio4.classList.remove('hidden');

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
            appState.interestChartData = {
              result: appState.currentResult
            };
            generateBreakdownTable(appState.currentResult);
            generateInterestChart(appState.currentResult);
          } else {
            appState.interestChartData = null;
          }

          // Save to history
          saveToHistory('Interest', _objectSpread({
            summary: `₹${appState.currentResult.principal.toLocaleString('en-IN')} @ ${appState.currentResult.rate}%`
          }, appState.currentResult));
          saveResultsToStorage();
        }
      })();
    } catch (error) {
      var _elements$interestSke3;
      elements.interestProgress.style.display = 'none';
      (_elements$interestSke3 = elements.interestSkeleton) === null || _elements$interestSke3 === void 0 || _elements$interestSke3.classList.add('hidden');
      elements.interestResult.innerHTML = '<p class="error">An error occurred. Please try again.</p>';
    }
  });

  // ============================================================
  // Breakdown Table Generation (with Frequency Support)
  // ============================================================

  const _TU = {
    Years: 1,
    Months: 1 / 12,
    Days: 1 / 365,
    Minutes: 1 / 525600,
    Seconds: 1 / 31536000
  };
  function interestSchedule(result, maxYears) {
    var _document$getElementB0;
    const years = (result.time || 0) * (_TU[result.timeUnit] || 1);
    const freq = result.frequency || ((_document$getElementB0 = document.getElementById('frequency')) === null || _document$getElementB0 === void 0 ? void 0 : _document$getElementB0.value);
    const n = {
      'Annually': 1,
      'Semi-Annually': 2,
      'Quarterly': 4,
      'Monthly': 12
    }[freq] || 1;
    const rows = [];
    let bal = result.principal;
    const steps = Math.min(Math.ceil(years), maxYears);
    for (let i = 1; i <= steps; i++) {
      const span = Math.min(1, years - (i - 1)); // last year may be partial
      const open = bal;
      bal = open * Math.pow(1 + result.rate / (100 * n), n * span);
      rows.push({
        year: i,
        open,
        interest: bal - open,
        close: bal
      });
    }
    return rows;
  }
  function generateBreakdownTable(result) {
    var _elements$breakdownCo2;
    if (!elements.breakdownTable) return;
    const tbody = elements.breakdownTable.querySelector('tbody');
    const f = v => '₹' + v.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    });
    tbody.innerHTML = interestSchedule(result, 30).map(r => `<tr><td>${r.year}</td><td>${f(r.open)}</td><td>${f(r.interest)}</td><td>${f(r.close)}</td></tr>`).join('');
    (_elements$breakdownCo2 = elements.breakdownContainer) === null || _elements$breakdownCo2 === void 0 || _elements$breakdownCo2.classList.remove('hidden');
  }

  // ============================================================
  // Chart Generation
  // ============================================================

  function generateInterestChart(result) {
    var _document$getElementB1, _elements$chartContai2;
    if (!elements.chartContainer) return;
    if (typeof Chart === 'undefined') {
      loadVendor('chart').then(() => generateInterestChart(result)).catch(() => {});
      return;
    }
    const ctx = (_document$getElementB1 = document.getElementById('interest-chart')) === null || _document$getElementB1 === void 0 ? void 0 : _document$getElementB1.getContext('2d');
    if (!ctx) return;

    // Destroy previous chart
    if (appState.interestChart) appState.interestChart.destroy();
    let years = result.time;
    if (result.timeUnit === 'Months') years = result.time / 12;
    if (result.timeUnit === 'Days') years = result.time / 365;
    const sched = interestSchedule(result, 20);
    const yearsInt = sched.length;
    const labels = Array.from({
      length: yearsInt + 1
    }, (_, i) => `Year ${i}`);
    const principalData = Array(yearsInt + 1).fill(result.principal);
    const totalData = [result.principal, ...sched.map(r => r.close)];
    appState.interestChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Principal',
          data: principalData,
          borderColor: '#68BA7F',
          borderWidth: 2.5,
          backgroundColor: context => {
            const chart = context.chart;
            const {
              ctx: c,
              chartArea
            } = chart;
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
        }, {
          label: 'Total Amount',
          data: totalData,
          borderColor: '#CFFFDC',
          borderWidth: 3,
          backgroundColor: context => {
            const chart = context.chart;
            const {
              ctx: c,
              chartArea
            } = chart;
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
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          legend: {
            labels: {
              color: '#CFFFDC',
              font: {
                size: 11,
                weight: '600',
                family: 'DM Sans'
              },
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
            titleFont: {
              size: 12,
              weight: '700',
              family: 'DM Sans'
            },
            bodyFont: {
              size: 11,
              family: 'DM Mono'
            },
            displayColors: true,
            boxPadding: 4,
            callbacks: {
              label: item => `${item.dataset.label}: ₹ ${item.raw.toLocaleString('en-IN', {
                maximumFractionDigits: 0
              })}`
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: '#68BA7F',
              font: {
                size: 10,
                family: 'DM Sans'
              }
            },
            grid: {
              color: 'rgba(104,186,127,0.08)',
              drawBorder: false
            }
          },
          y: {
            ticks: {
              color: '#68BA7F',
              font: {
                size: 10,
                family: 'DM Mono'
              },
              callback: v => v >= 100000 ? (v / 100000).toFixed(1) + 'L' : v >= 1000 ? (v / 1000).toFixed(0) + 'K' : v
            },
            grid: {
              color: 'rgba(104,186,127,0.08)',
              drawBorder: false
            }
          }
        }
      }
    });
    (_elements$chartContai2 = elements.chartContainer) === null || _elements$chartContai2 === void 0 || _elements$chartContai2.classList.remove('hidden');
  }

  // ============================================================
  // EMI Calculator
  // ============================================================

  let emiCalcSeq = 0;
  (_elements$emiForm = elements.emiForm) === null || _elements$emiForm === void 0 || _elements$emiForm.addEventListener('submit', e => {
    var _elements$emiSkeleton, _elements$emiBreakdow2, _elements$emiChartCon, _elements$emiActions2;
    e.preventDefault();
    playClickSound();
    const seq = ++emiCalcSeq;
    (_elements$emiSkeleton = elements.emiSkeleton) === null || _elements$emiSkeleton === void 0 || _elements$emiSkeleton.classList.remove('hidden');
    elements.emiResult.innerHTML = '';
    (_elements$emiBreakdow2 = elements.emiBreakdown) === null || _elements$emiBreakdow2 === void 0 || _elements$emiBreakdow2.classList.add('hidden');
    (_elements$emiChartCon = elements.emiChartContainer) === null || _elements$emiChartCon === void 0 || _elements$emiChartCon.classList.add('hidden');
    (_elements$emiActions2 = elements.emiActions) === null || _elements$emiActions2 === void 0 || _elements$emiActions2.classList.add('hidden');
    const principal = parseFloat(document.getElementById('emi-principal').value.replace(/,/g, ''));
    const rate = parseFloat(document.getElementById('emi-rate').value.replace(/,/g, ''));
    let tenure = parseFloat(document.getElementById('emi-tenure').value.replace(/,/g, ''));
    const tenureUnit = document.getElementById('emi-tenure-unit').value;

    // Convert to months
    if (tenureUnit === 'Years') tenure *= 12;
    setTimeout(() => {
      var _elements$emiSkeleton2, _elements$emiBreakdow3, _elements$emiActions4, _document$getElementB10;
      if (seq !== emiCalcSeq) return;
      (_elements$emiSkeleton2 = elements.emiSkeleton) === null || _elements$emiSkeleton2 === void 0 || _elements$emiSkeleton2.classList.add('hidden');
      if (isNaN(principal) || isNaN(rate) || isNaN(tenure) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(tenure) || principal <= 0 || rate < 0 || tenure <= 0) {
        elements.emiResult.innerHTML = '<p class="error">Please enter valid values</p>';
        return;
      }
      const calc = IC_CALC.emi(principal, rate, tenure);
      if (calc.error) {
        var _elements$emiActions3;
        elements.emiResult.innerHTML = `<p class="error">${escapeHtml(calc.error)}</p>`;
        (_elements$emiActions3 = elements.emiActions) === null || _elements$emiActions3 === void 0 || _elements$emiActions3.classList.add('hidden');
        return;
      }
      const emi = calc.emi;
      const totalPayment = calc.totalPayment;
      const totalInterest = calc.totalInterest;
      elements.emiResult.innerHTML = `<p>Monthly EMI: <strong>₹${emi.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}</strong></p>`;
      elements.emiMonthly.textContent = `₹${emi.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      elements.emiTotalInterest.textContent = `₹${totalInterest.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      elements.emiTotalPayment.textContent = `₹${totalPayment.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      (_elements$emiBreakdow3 = elements.emiBreakdown) === null || _elements$emiBreakdow3 === void 0 || _elements$emiBreakdow3.classList.remove('hidden');
      (_elements$emiActions4 = elements.emiActions) === null || _elements$emiActions4 === void 0 || _elements$emiActions4.classList.remove('hidden');

      // Store for sharing
      appState.currentEmiResult = {
        principal,
        rate,
        tenure,
        emi,
        totalInterest,
        totalPayment,
        tenureUnit: ((_document$getElementB10 = document.getElementById('emi-tenure-unit')) === null || _document$getElementB10 === void 0 ? void 0 : _document$getElementB10.value) || 'Months',
        text: `EMI Calculator Result\nLoan: ₹${principal.toLocaleString('en-IN')}\nRate: ${rate}% p.a.\nTenure: ${tenure} months\n\nMonthly EMI: ₹${emi.toLocaleString('en-IN', {
          maximumFractionDigits: 0
        })}\nTotal Interest: ₹${totalInterest.toLocaleString('en-IN', {
          maximumFractionDigits: 0
        })}\nTotal Payment: ₹${totalPayment.toLocaleString('en-IN', {
          maximumFractionDigits: 0
        })}`
      };

      // Cache chart data and generate EMI Chart
      appState.emiChartData = {
        principal,
        interest: totalInterest
      };
      generateEmiChart(principal, totalInterest);

      // Save to history
      saveToHistory('EMI', _objectSpread({
        summary: `₹${emi.toLocaleString('en-IN', {
          maximumFractionDigits: 0
        })}/month`
      }, appState.currentEmiResult));
      saveResultsToStorage();
    }, 500);
  });
  function generateEmiChart(principal, interest) {
    var _document$getElementB11, _elements$emiChartCon2;
    if (!elements.emiChartContainer) return;
    if (typeof Chart === 'undefined') {
      loadVendor('chart').then(() => generateEmiChart(principal, interest)).catch(() => {});
      return;
    }
    const ctx = (_document$getElementB11 = document.getElementById('emi-chart')) === null || _document$getElementB11 === void 0 ? void 0 : _document$getElementB11.getContext('2d');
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
              font: {
                size: 11,
                weight: '600',
                family: 'DM Sans'
              },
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
            titleFont: {
              size: 12,
              weight: '700',
              family: 'DM Sans'
            },
            bodyFont: {
              size: 11,
              family: 'DM Mono'
            },
            callbacks: {
              label: item => ` ₹ ${item.raw.toLocaleString('en-IN', {
                maximumFractionDigits: 0
              })} (${(item.raw / (principal + interest) * 100).toFixed(1)}%)`
            }
          }
        }
      }
    });
    (_elements$emiChartCon2 = elements.emiChartContainer) === null || _elements$emiChartCon2 === void 0 || _elements$emiChartCon2.classList.remove('hidden');
  }
  (_elements$clearEmi = elements.clearEmi) === null || _elements$clearEmi === void 0 || _elements$clearEmi.addEventListener('click', () => {
    var _elements$emiForm2, _elements$emiBreakdow4, _elements$emiChartCon3, _elements$emiActions5;
    playClickSound();
    emiCalcSeq++;
    (_elements$emiForm2 = elements.emiForm) === null || _elements$emiForm2 === void 0 || _elements$emiForm2.reset();
    elements.emiResult.innerHTML = '';
    (_elements$emiBreakdow4 = elements.emiBreakdown) === null || _elements$emiBreakdow4 === void 0 || _elements$emiBreakdow4.classList.add('hidden');
    (_elements$emiChartCon3 = elements.emiChartContainer) === null || _elements$emiChartCon3 === void 0 || _elements$emiChartCon3.classList.add('hidden');
    (_elements$emiActions5 = elements.emiActions) === null || _elements$emiActions5 === void 0 || _elements$emiActions5.classList.add('hidden');
    if (appState.emiChart) appState.emiChart.destroy();
    appState.emiChart = null;
    appState.emiChartData = null;
    appState.currentEmiResult = null;
    saveResultsToStorage();
    ['emi-principal', 'emi-rate', 'emi-tenure'].forEach(id => {
      var _el$closest;
      const el = document.getElementById(id);
      el === null || el === void 0 || (_el$closest = el.closest('.input-wrapper')) === null || _el$closest === void 0 || _el$closest.classList.remove('valid', 'invalid');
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
        var _elements$splitTotal;
        splitState.personNames[i] = nameInput.value || `Person ${i + 1}`;
        refreshItemAssignees();
        // Update the result cards and share text with the new name.
        if ((_elements$splitTotal = elements.splitTotal) !== null && _elements$splitTotal !== void 0 && _elements$splitTotal.value) autoCalculateSplit();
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
  function autoCalculateSplit() {
    clearTimeout(_t_autoCalculateSplit);
    _t_autoCalculateSplit = setTimeout(autoCalculateSplitNow, 220);
  }
  function autoCalculateSplitNow() {
    var _elements$splitTotal2;
    const totalRaw = ((_elements$splitTotal2 = elements.splitTotal) === null || _elements$splitTotal2 === void 0 ? void 0 : _elements$splitTotal2.value.replace(/,/g, '')) || '';
    const total = parseFloat(totalRaw);
    if (!totalRaw || isNaN(total) || !Number.isFinite(total) || total <= 0) {
      hideSplitResults();
      return;
    }
    calculateSplit();
  }
  function calculateSplit() {
    var _elements$splitTotal3, _elements$splitTax, _elements$splitTip, _elements$splitDiscou;
    const totalRaw = ((_elements$splitTotal3 = elements.splitTotal) === null || _elements$splitTotal3 === void 0 ? void 0 : _elements$splitTotal3.value.replace(/,/g, '')) || '';
    const total = parseFloat(totalRaw);
    if (!totalRaw || isNaN(total) || !Number.isFinite(total) || total <= 0) {
      hideSplitResults();
      return;
    }
    const taxRaw = ((_elements$splitTax = elements.splitTax) === null || _elements$splitTax === void 0 ? void 0 : _elements$splitTax.value.replace(/,/g, '')) || '';
    const tipRaw = ((_elements$splitTip = elements.splitTip) === null || _elements$splitTip === void 0 ? void 0 : _elements$splitTip.value.replace(/,/g, '')) || '';
    const discRaw = ((_elements$splitDiscou = elements.splitDiscount) === null || _elements$splitDiscou === void 0 ? void 0 : _elements$splitDiscou.value.replace(/,/g, '')) || '';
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
        values.push(Math.max(0, parseFloat((input === null || input === void 0 ? void 0 : input.value.replace(/,/g, '')) || '0') || 0));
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
    if (calc.error) {
      hideSplitResults();
      return;
    }
    displaySplitResults(calc.shares, calc.subtotal, calc.taxAmount, calc.tipAmount, calc.discount, calc.grandTotal, calc.personValues);
  }
  function displaySplitResults(shares, subtotal, taxAmt, tipAmt, discount, grandTotal, personValues) {
    var _elements$splitSkelet, _elements$splitBreakd, _elements$splitAction;
    const count = splitState.peopleCount;
    const fmt = v => '₹' + Number(v).toLocaleString('en-IN', {
      maximumFractionDigits: 0
    });
    const personName = i => splitState.personNames[i] || `Person ${i + 1}`;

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
    (_elements$splitSkelet = elements.splitSkeleton) === null || _elements$splitSkelet === void 0 || _elements$splitSkelet.classList.add('hidden');

    // Breakdown cards
    let breakdownHTML = '';
    for (let i = 0; i < count; i++) {
      const name = escapeHtml(personName(i));
      const color = PERSON_COLORS[i % PERSON_COLORS.length];
      let detail = '';
      if (splitState.mode === 'equal') detail = 'Equal share';else if (splitState.mode === 'custom') detail = 'Custom amount (adjusted)';else if (splitState.mode === 'percent') detail = 'Percentage based';else if (splitState.mode === 'ratio') detail = 'Ratio based';else if (splitState.mode === 'items') detail = 'Items + shared extras';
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
    (_elements$splitBreakd = elements.splitBreakdown) === null || _elements$splitBreakd === void 0 || _elements$splitBreakd.classList.remove('hidden');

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
      payments.push({
        name: personName(i),
        diff
      });
    }
    const debtors = payments.filter(p => p.diff < 0).sort((a, b) => a.diff - b.diff);
    const creditors = payments.filter(p => p.diff > 0).sort((a, b) => b.diff - a.diff);
    let di = 0,
      ci = 0;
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
      var _elements$splitSettle;
      elements.splitSettlementBody.innerHTML = settleHTML;
      (_elements$splitSettle = elements.splitSettlement) === null || _elements$splitSettle === void 0 || _elements$splitSettle.classList.remove('hidden');
    } else {
      var _elements$splitSettle2;
      (_elements$splitSettle2 = elements.splitSettlement) === null || _elements$splitSettle2 === void 0 || _elements$splitSettle2.classList.add('hidden');
    }
    (_elements$splitAction = elements.splitActions) === null || _elements$splitAction === void 0 || _elements$splitAction.classList.remove('hidden');

    // Store result
    const taxPct = subtotal > 0 ? taxAmt / subtotal * 100 : 0;
    const tipPct = subtotal > 0 ? tipAmt / subtotal * 100 : 0;
    appState.currentSplitResult = {
      shares,
      subtotal,
      taxAmt,
      tipAmt,
      discount,
      grandTotal,
      taxPct,
      tipPct,
      inputTotal: subtotal + discount,
      names: [...splitState.personNames],
      mode: splitState.mode,
      roundOff: splitState.roundOff,
      proportionalTax: splitState.proportionalTax,
      peopleCount: count,
      personValues: personValues ? personValues.slice() : null,
      items: splitState.mode === 'items' ? splitState.items.map(item => _objectSpread({}, item)) : null,
      text: generateSplitText(shares, subtotal, taxAmt, tipAmt, discount, grandTotal)
    };
    saveToHistory('Bill Split', _objectSpread({
      summary: `${count} people · ${fmt(grandTotal)}`
    }, appState.currentSplitResult));
    saveResultsToStorage();
  }
  function generateSplitText(shares, subtotal, taxAmt, tipAmt, discount, grandTotal, names = splitState.personNames, mode = splitState.mode) {
    const fmt = v => '₹' + Number(v).toLocaleString('en-IN', {
      maximumFractionDigits: 0
    });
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
    var _elements$splitBreakd2, _elements$splitSettle3, _elements$splitAction2;
    elements.splitResult.innerHTML = '';
    (_elements$splitBreakd2 = elements.splitBreakdown) === null || _elements$splitBreakd2 === void 0 || _elements$splitBreakd2.classList.add('hidden');
    (_elements$splitSettle3 = elements.splitSettlement) === null || _elements$splitSettle3 === void 0 || _elements$splitSettle3.classList.add('hidden');
    (_elements$splitAction2 = elements.splitActions) === null || _elements$splitAction2 === void 0 || _elements$splitAction2.classList.add('hidden');
    appState.currentSplitResult = null;
    for (let i = 0; i < splitState.peopleCount; i++) {
      const display = document.querySelector(`.person-share-display[data-index="${i}"]`);
      if (display) display.textContent = '';
    }
  }

  // --- People Count Buttons ---
  (_elements$peopleMinus = elements.peopleMinus) === null || _elements$peopleMinus === void 0 || _elements$peopleMinus.addEventListener('click', () => {
    playClickSound();
    if (splitState.peopleCount > 2) {
      var _elements$splitTotal4;
      splitState.peopleCount--;
      splitState.personNames = splitState.personNames.slice(0, splitState.peopleCount);
      elements.splitPeople.value = splitState.peopleCount;
      initSplitPeople();
      if ((_elements$splitTotal4 = elements.splitTotal) !== null && _elements$splitTotal4 !== void 0 && _elements$splitTotal4.value) autoCalculateSplit();
    } else {
      vibrate(20);
    }
  });
  (_elements$peoplePlus = elements.peoplePlus) === null || _elements$peoplePlus === void 0 || _elements$peoplePlus.addEventListener('click', () => {
    playClickSound();
    if (splitState.peopleCount < 10) {
      var _elements$splitTotal5;
      splitState.peopleCount++;
      splitState.personNames.push(`Person ${splitState.peopleCount}`);
      elements.splitPeople.value = splitState.peopleCount;
      initSplitPeople();
      if ((_elements$splitTotal5 = elements.splitTotal) !== null && _elements$splitTotal5 !== void 0 && _elements$splitTotal5.value) autoCalculateSplit();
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
      var _elements$splitTotal6;
      splitState.peopleCount = count;
      splitState.personNames = splitState.personNames.slice(0, count);
      while (splitState.personNames.length < count) {
        splitState.personNames.push(`Person ${splitState.personNames.length + 1}`);
      }
      elements.splitPeople.value = String(count);
      initSplitPeople();
      if ((_elements$splitTotal6 = elements.splitTotal) !== null && _elements$splitTotal6 !== void 0 && _elements$splitTotal6.value) autoCalculateSplit();
    } else {
      elements.splitPeople.value = String(count);
    }
  }
  (_elements$splitPeople = elements.splitPeople) === null || _elements$splitPeople === void 0 || _elements$splitPeople.addEventListener('change', () => applySplitPeopleCount(elements.splitPeople.value));
  (_elements$splitPeople2 = elements.splitPeople) === null || _elements$splitPeople2 === void 0 || _elements$splitPeople2.addEventListener('blur', () => applySplitPeopleCount(elements.splitPeople.value));

  // --- Split Mode Chips ---
  (_elements$splitModeCh = elements.splitModeChips) === null || _elements$splitModeCh === void 0 || _elements$splitModeCh.addEventListener('click', e => {
    var _elements$itemsSectio2, _elements$splitTotal7;
    const chip = e.target.closest('.split-chip');
    if (!chip) return;
    playClickSound();
    document.querySelectorAll('.split-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    const mode = chip.dataset.mode;
    splitState.mode = mode;
    elements.splitModeInput.value = mode;
    (_elements$itemsSectio2 = elements.itemsSection) === null || _elements$itemsSectio2 === void 0 || _elements$itemsSectio2.classList.toggle('hidden', mode !== 'items');

    // Reload person inputs for new mode
    initSplitPeople();
    if ((_elements$splitTotal7 = elements.splitTotal) !== null && _elements$splitTotal7 !== void 0 && _elements$splitTotal7.value) autoCalculateSplit();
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
    const personOpts = splitState.personNames.slice(0, splitState.peopleCount).map((n, i) => `<option value="${i}" ${selectedIndex === i ? 'selected' : ''}>${escapeHtml(n || `Person ${i + 1}`)}</option>`).join('');
    row.innerHTML = `
            <input type="text" class="item-name" placeholder="Item name" value="${escapeHtml(name)}">
            <div class="item-amount-wrap">
                <span class="item-currency">₹</span>
                <input type="text" inputmode="decimal" class="item-amount" placeholder="0.00" value="${escapeHtml(amount)}">
            </div>
            <select class="item-assignee">${personOpts}</select>
            <button type="button" class="item-remove-btn"><i class="bi bi-dash-circle"></i></button>
        `;
    elements.itemsList.appendChild(row);
    const nameInput = row.querySelector('.item-name');
    const amtInput = row.querySelector('.item-amount');
    const assignSelect = row.querySelector('.item-assignee');
    const removeBtn = row.querySelector('.item-remove-btn');
    nameInput.addEventListener('input', syncItems);
    amtInput.addEventListener('input', () => {
      formatInputValue(amtInput);
      syncItems();
      autoCalculateSplit();
    });
    assignSelect.addEventListener('change', () => {
      syncItems();
      autoCalculateSplit();
    });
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
      select.innerHTML = splitState.personNames.slice(0, splitState.peopleCount).map((n, i) => `<option value="${i}">${escapeHtml(n || `Person ${i + 1}`)}</option>`).join('');
      select.value = String(Number.isInteger(current) && current >= 0 && current < splitState.peopleCount ? current : 0);
    });
    // Keep the in-memory items in step with the corrected dropdown values.
    syncItems();
  }
  function syncItems() {
    splitState.items = [];
    document.querySelectorAll('.item-row').forEach(row => {
      var _row$querySelector, _row$querySelector2, _row$querySelector3;
      const name = ((_row$querySelector = row.querySelector('.item-name')) === null || _row$querySelector === void 0 ? void 0 : _row$querySelector.value) || '';
      const amount = ((_row$querySelector2 = row.querySelector('.item-amount')) === null || _row$querySelector2 === void 0 ? void 0 : _row$querySelector2.value.replace(/,/g, '')) || '';
      const assignee = ((_row$querySelector3 = row.querySelector('.item-assignee')) === null || _row$querySelector3 === void 0 ? void 0 : _row$querySelector3.value) || '0';
      splitState.items.push({
        name,
        amount,
        assignee
      });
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
  (_elements$addItemBtn = elements.addItemBtn) === null || _elements$addItemBtn === void 0 || _elements$addItemBtn.addEventListener('click', () => {
    playClickSound();
    addItemRow();
  });

  // Init with one item row
  addItemRow('Item 1', '', 0);

  // --- Toggles ---
  (_elements$roundToggle3 = elements.roundToggle) === null || _elements$roundToggle3 === void 0 || _elements$roundToggle3.addEventListener('click', () => {
    var _elements$splitTotal8;
    playClickSound();
    splitState.roundOff = !splitState.roundOff;
    elements.roundToggle.setAttribute('aria-checked', splitState.roundOff);
    elements.roundToggle.classList.toggle('on', splitState.roundOff);
    const pill = elements.roundToggle.querySelector('.toggle-pill');
    if (pill) pill.classList.toggle('on', splitState.roundOff);
    const knob = elements.roundToggle.querySelector('.toggle-knob');
    if (knob) knob.classList.toggle('on', splitState.roundOff);
    if ((_elements$splitTotal8 = elements.splitTotal) !== null && _elements$splitTotal8 !== void 0 && _elements$splitTotal8.value) autoCalculateSplit();
  });
  (_elements$splitTaxTog3 = elements.splitTaxToggle) === null || _elements$splitTaxTog3 === void 0 || _elements$splitTaxTog3.addEventListener('click', () => {
    var _elements$splitTotal9;
    playClickSound();
    splitState.proportionalTax = !splitState.proportionalTax;
    elements.splitTaxToggle.setAttribute('aria-checked', splitState.proportionalTax);
    elements.splitTaxToggle.classList.toggle('on', splitState.proportionalTax);
    const pill = elements.splitTaxToggle.querySelector('.toggle-pill');
    if (pill) pill.classList.toggle('on', splitState.proportionalTax);
    const knob = elements.splitTaxToggle.querySelector('.toggle-knob');
    if (knob) knob.classList.toggle('on', splitState.proportionalTax);
    elements.splitTaxMode.value = splitState.proportionalTax ? 'proportional' : 'equal';
    if ((_elements$splitTotal9 = elements.splitTotal) !== null && _elements$splitTotal9 !== void 0 && _elements$splitTotal9.value) autoCalculateSplit();
  });

  // --- Auto-calculate on input ---
  (_elements$splitTotal0 = elements.splitTotal) === null || _elements$splitTotal0 === void 0 || _elements$splitTotal0.addEventListener('input', () => {
    autoCalculateSplit();
  });
  (_elements$splitTax2 = elements.splitTax) === null || _elements$splitTax2 === void 0 || _elements$splitTax2.addEventListener('input', () => {
    var _elements$splitTotal1;
    if ((_elements$splitTotal1 = elements.splitTotal) !== null && _elements$splitTotal1 !== void 0 && _elements$splitTotal1.value) autoCalculateSplit();
  });
  (_elements$splitTip2 = elements.splitTip) === null || _elements$splitTip2 === void 0 || _elements$splitTip2.addEventListener('input', () => {
    var _elements$splitTotal10;
    if ((_elements$splitTotal10 = elements.splitTotal) !== null && _elements$splitTotal10 !== void 0 && _elements$splitTotal10.value) autoCalculateSplit();
  });
  (_elements$splitDiscou2 = elements.splitDiscount) === null || _elements$splitDiscou2 === void 0 || _elements$splitDiscou2.addEventListener('input', () => {
    var _elements$splitTotal11;
    if ((_elements$splitTotal11 = elements.splitTotal) !== null && _elements$splitTotal11 !== void 0 && _elements$splitTotal11.value) autoCalculateSplit();
  });

  // --- Form Submit ---
  (_elements$splitForm = elements.splitForm) === null || _elements$splitForm === void 0 || _elements$splitForm.addEventListener('submit', e => {
    var _elements$splitSkelet2, _elements$splitBreakd3, _elements$splitSettle4, _elements$splitAction3;
    e.preventDefault();
    playClickSound();
    vibrate(15);
    (_elements$splitSkelet2 = elements.splitSkeleton) === null || _elements$splitSkelet2 === void 0 || _elements$splitSkelet2.classList.remove('hidden');
    elements.splitResult.innerHTML = '';
    (_elements$splitBreakd3 = elements.splitBreakdown) === null || _elements$splitBreakd3 === void 0 || _elements$splitBreakd3.classList.add('hidden');
    (_elements$splitSettle4 = elements.splitSettlement) === null || _elements$splitSettle4 === void 0 || _elements$splitSettle4.classList.add('hidden');
    (_elements$splitAction3 = elements.splitActions) === null || _elements$splitAction3 === void 0 || _elements$splitAction3.classList.add('hidden');
    setTimeout(() => {
      calculateSplit();
    }, 300);
  });

  // --- Clear ---
  (_elements$clearSplit = elements.clearSplit) === null || _elements$clearSplit === void 0 || _elements$clearSplit.addEventListener('click', () => {
    var _elements$splitForm2, _elements$splitBreakd4, _elements$splitSettle5, _elements$splitAction4, _elements$splitSkelet3, _document$querySelect4, _elements$itemsSectio3;
    playClickSound();
    (_elements$splitForm2 = elements.splitForm) === null || _elements$splitForm2 === void 0 || _elements$splitForm2.reset();
    elements.splitTotal.value = '';
    elements.splitTax.value = '';
    elements.splitTip.value = '';
    elements.splitDiscount.value = '';
    elements.splitResult.innerHTML = '';
    (_elements$splitBreakd4 = elements.splitBreakdown) === null || _elements$splitBreakd4 === void 0 || _elements$splitBreakd4.classList.add('hidden');
    (_elements$splitSettle5 = elements.splitSettlement) === null || _elements$splitSettle5 === void 0 || _elements$splitSettle5.classList.add('hidden');
    (_elements$splitAction4 = elements.splitActions) === null || _elements$splitAction4 === void 0 || _elements$splitAction4.classList.add('hidden');
    (_elements$splitSkelet3 = elements.splitSkeleton) === null || _elements$splitSkelet3 === void 0 || _elements$splitSkelet3.classList.add('hidden');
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
    (_document$querySelect4 = document.querySelector('.split-chip[data-mode="equal"]')) === null || _document$querySelect4 === void 0 || _document$querySelect4.classList.add('active');
    elements.splitModeInput.value = 'equal';
    (_elements$itemsSectio3 = elements.itemsSection) === null || _elements$itemsSectio3 === void 0 || _elements$itemsSectio3.classList.add('hidden');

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
      var _el$closest2, _el$closest3;
      const el = document.getElementById(id);
      el === null || el === void 0 || (_el$closest2 = el.closest('.input-wrapper')) === null || _el$closest2 === void 0 || _el$closest2.classList.remove('valid', 'invalid');
      el === null || el === void 0 || (_el$closest3 = el.closest('.input-with-prefix')) === null || _el$closest3 === void 0 || _el$closest3.classList.remove('filled');
      const errorEl = document.getElementById(`${id}-error`);
      if (errorEl) errorEl.textContent = '';
    });
  });

  // --- Share & WhatsApp ---
  (_elements$splitShare = elements.splitShare) === null || _elements$splitShare === void 0 || _elements$splitShare.addEventListener('click', async () => {
    var _appState$currentSpli;
    playClickSound();
    const text = ((_appState$currentSpli = appState.currentSplitResult) === null || _appState$currentSpli === void 0 ? void 0 : _appState$currentSpli.text) || '';
    await shareContent('Bill Split', text);
  });
  (_elements$splitWhatsa = elements.splitWhatsapp) === null || _elements$splitWhatsa === void 0 || _elements$splitWhatsa.addEventListener('click', () => {
    var _appState$currentSpli2;
    playClickSound();
    const text = ((_appState$currentSpli2 = appState.currentSplitResult) === null || _appState$currentSpli2 === void 0 ? void 0 : _appState$currentSpli2.text) || '';
    shareToWhatsApp(text);
  });

  // Init people on load
  initSplitPeople();

  // ============================================================
  // Discount Calculator
  // ============================================================

  function calculateDiscount() {
    var _elements$discountPri, _elements$discountPct, _elements$discountRes2, _elements$discountAct2;
    const priceRaw = ((_elements$discountPri = elements.discountPrice) === null || _elements$discountPri === void 0 ? void 0 : _elements$discountPri.value.replace(/,/g, '')) || '';
    const pctRaw = ((_elements$discountPct = elements.discountPct) === null || _elements$discountPct === void 0 ? void 0 : _elements$discountPct.value.replace(/,/g, '')) || '';
    const price = parseFloat(priceRaw);
    const pct = parseFloat(pctRaw);
    if (!priceRaw || isNaN(price) || !Number.isFinite(price) || price < 0) {
      var _elements$discountRes, _elements$discountAct;
      (_elements$discountRes = elements.discountResult) === null || _elements$discountRes === void 0 || _elements$discountRes.classList.add('hidden');
      (_elements$discountAct = elements.discountActions) === null || _elements$discountAct === void 0 || _elements$discountAct.classList.add('hidden');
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
    const fmtINR = v => '₹' + Number(v).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    if (elements.dSavePct) elements.dSavePct.textContent = `${p.toLocaleString('en-IN')}% OFF`;
    if (elements.dSaveAmount) elements.dSaveAmount.textContent = fmtINR(discountAmt);
    if (elements.dOriginal) elements.dOriginal.textContent = fmtINR(price);
    if (elements.dDiscountAmt) elements.dDiscountAmt.textContent = '− ' + fmtINR(discountAmt);
    if (elements.dFinal) elements.dFinal.textContent = fmtINR(finalPrice);
    (_elements$discountRes2 = elements.discountResult) === null || _elements$discountRes2 === void 0 || _elements$discountRes2.classList.remove('hidden');
    (_elements$discountAct2 = elements.discountActions) === null || _elements$discountAct2 === void 0 || _elements$discountAct2.classList.remove('hidden');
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
  (_elements$discountPri2 = elements.discountPrice) === null || _elements$discountPri2 === void 0 || _elements$discountPri2.addEventListener('input', () => {
    playClickSound();
    vibrate(5);
    calculateDiscount();
  });
  (_elements$discountPct2 = elements.discountPct) === null || _elements$discountPct2 === void 0 || _elements$discountPct2.addEventListener('input', () => {
    playClickSound();
    vibrate(5);
    // Sync active preset chip
    document.querySelectorAll('.discount-chip').forEach(c => {
      c.classList.toggle('active', c.dataset.pct === elements.discountPct.value);
    });
    calculateDiscount();
  });

  // Preset chips
  (_elements$discountPre = elements.discountPresets) === null || _elements$discountPre === void 0 || _elements$discountPre.addEventListener('click', e => {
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
  (_elements$discountFor = elements.discountForm) === null || _elements$discountFor === void 0 || _elements$discountFor.addEventListener('submit', e => {
    e.preventDefault();
    playClickSound();
    vibrate(15);
    calculateDiscount();
    if (appState.currentDiscountResult) {
      const r = appState.currentDiscountResult;
      saveToHistory('Discount', {
        summary: `${r.price.toLocaleString('en-IN')} · ${r.pct}% off → ${'₹' + r.finalPrice.toLocaleString('en-IN', {
          maximumFractionDigits: 2
        })}`,
        price: r.price,
        pct: r.pct,
        discountAmt: r.discountAmt,
        finalPrice: r.finalPrice
      });
      saveResultsToStorage();
    }
  });

  // Clear
  (_elements$clearDiscou = elements.clearDiscount) === null || _elements$clearDiscou === void 0 || _elements$clearDiscou.addEventListener('click', () => {
    var _elements$discountFor2, _elements$discountRes3, _elements$discountAct3;
    playClickSound();
    (_elements$discountFor2 = elements.discountForm) === null || _elements$discountFor2 === void 0 || _elements$discountFor2.reset();
    document.querySelectorAll('.discount-chip').forEach(c => c.classList.remove('active'));
    (_elements$discountRes3 = elements.discountResult) === null || _elements$discountRes3 === void 0 || _elements$discountRes3.classList.add('hidden');
    (_elements$discountAct3 = elements.discountActions) === null || _elements$discountAct3 === void 0 || _elements$discountAct3.classList.add('hidden');
    appState.currentDiscountResult = null;
    saveResultsToStorage();
    ['discount-price', 'discount-pct'].forEach(id => {
      var _el$closest4;
      const el = document.getElementById(id);
      el === null || el === void 0 || (_el$closest4 = el.closest('.input-with-prefix')) === null || _el$closest4 === void 0 || _el$closest4.classList.remove('filled');
    });
    ['discount-price-error', 'discount-pct-error'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  });

  // Share & WhatsApp
  (_elements$discountSha = elements.discountShare) === null || _elements$discountSha === void 0 || _elements$discountSha.addEventListener('click', async () => {
    var _appState$currentDisc;
    playClickSound();
    const text = ((_appState$currentDisc = appState.currentDiscountResult) === null || _appState$currentDisc === void 0 ? void 0 : _appState$currentDisc.text) || '';
    await shareContent('Discount Calculator', text);
  });
  (_elements$discountWha = elements.discountWhatsapp) === null || _elements$discountWha === void 0 || _elements$discountWha.addEventListener('click', () => {
    var _appState$currentDisc2;
    playClickSound();
    const text = ((_appState$currentDisc2 = appState.currentDiscountResult) === null || _appState$currentDisc2 === void 0 ? void 0 : _appState$currentDisc2.text) || '';
    shareToWhatsApp(text);
  });

  // ============================================================
  // Settlement Auto-Calculation (Forward & Reverse)
  // ============================================================

  function formatINR(val) {
    return '₹' + Number(val).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  // --- Mode Toggle with State Preservation & Smooth Transition ---
  (_elements$settlementM = elements.settlementModeSlider) === null || _elements$settlementM === void 0 || _elements$settlementM.addEventListener('click', e => {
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
      var _elements$settlementR;
      (_elements$settlementR = elements.settlementReverse) === null || _elements$settlementR === void 0 || _elements$settlementR.classList.add('reverse-exit');
      setTimeout(() => {
        var _elements$settlementR2, _elements$settlementR3, _elements$settlementF, _elements$settlementF2;
        (_elements$settlementR2 = elements.settlementReverse) === null || _elements$settlementR2 === void 0 || _elements$settlementR2.classList.add('hidden');
        (_elements$settlementR3 = elements.settlementReverse) === null || _elements$settlementR3 === void 0 || _elements$settlementR3.classList.remove('reverse-exit');
        (_elements$settlementF = elements.settlementForward) === null || _elements$settlementF === void 0 || _elements$settlementF.classList.remove('hidden', 'forward-exit');
        (_elements$settlementF2 = elements.settlementForward) === null || _elements$settlementF2 === void 0 || _elements$settlementF2.classList.add('forward-enter');
        setTimeout(() => {
          var _elements$settlementF3;
          (_elements$settlementF3 = elements.settlementForward) === null || _elements$settlementF3 === void 0 || _elements$settlementF3.classList.remove('forward-enter');
          if (forwardState.collectionAmount || forwardState.totalCharges || forwardState.settlenowCharges) {
            calculateSettlement();
          }
        }, 10);
      }, 150);
    } else {
      var _elements$settlementF4;
      (_elements$settlementF4 = elements.settlementForward) === null || _elements$settlementF4 === void 0 || _elements$settlementF4.classList.add('forward-exit');
      setTimeout(() => {
        var _elements$settlementF5, _elements$settlementF6, _elements$settlementR4, _elements$settlementR5;
        (_elements$settlementF5 = elements.settlementForward) === null || _elements$settlementF5 === void 0 || _elements$settlementF5.classList.add('hidden');
        (_elements$settlementF6 = elements.settlementForward) === null || _elements$settlementF6 === void 0 || _elements$settlementF6.classList.remove('forward-exit');
        (_elements$settlementR4 = elements.settlementReverse) === null || _elements$settlementR4 === void 0 || _elements$settlementR4.classList.remove('hidden', 'reverse-exit');
        (_elements$settlementR5 = elements.settlementReverse) === null || _elements$settlementR5 === void 0 || _elements$settlementR5.classList.add('reverse-enter');
        setTimeout(() => {
          var _elements$settlementR6;
          (_elements$settlementR6 = elements.settlementReverse) === null || _elements$settlementR6 === void 0 || _elements$settlementR6.classList.remove('reverse-enter');
          if (reverseState.collectionAmount || reverseState.available) {
            calculateReverseSettlement();
          }
        }, 10);
      }, 150);
    }
  });

  // --- State Save Functions ---
  function saveForwardState() {
    var _elements$collectionA, _elements$totalCharge, _elements$settlenowCh;
    forwardState.collectionAmount = ((_elements$collectionA = elements.collectionAmount) === null || _elements$collectionA === void 0 ? void 0 : _elements$collectionA.value) || '';
    forwardState.totalCharges = ((_elements$totalCharge = elements.totalCharges) === null || _elements$totalCharge === void 0 ? void 0 : _elements$totalCharge.value) || '';
    forwardState.settlenowCharges = ((_elements$settlenowCh = elements.settlenowCharges) === null || _elements$settlenowCh === void 0 ? void 0 : _elements$settlenowCh.value) || '';
  }
  function saveReverseState() {
    var _elements$revCollecti, _elements$revAvailabl;
    reverseState.collectionAmount = ((_elements$revCollecti = elements.revCollectionAmount) === null || _elements$revCollecti === void 0 ? void 0 : _elements$revCollecti.value) || '';
    reverseState.available = ((_elements$revAvailabl = elements.revAvailable) === null || _elements$revAvailabl === void 0 ? void 0 : _elements$revAvailabl.value) || '';
  }

  // --- Forward Mode ---
  var _t_calculateSettlement;
  function calculateSettlement() {
    clearTimeout(_t_calculateSettlement);
    _t_calculateSettlement = setTimeout(calculateSettlementNow, 220);
  }
  function calculateSettlementNow() {
    var _elements$collectionA2, _elements$totalCharge2, _elements$settlenowCh2, _elements$settlementS3, _elements$settlementA3;
    const collectRaw = ((_elements$collectionA2 = elements.collectionAmount) === null || _elements$collectionA2 === void 0 ? void 0 : _elements$collectionA2.value.replace(/,/g, '')) || '';
    const chargesRaw = ((_elements$totalCharge2 = elements.totalCharges) === null || _elements$totalCharge2 === void 0 ? void 0 : _elements$totalCharge2.value.replace(/,/g, '')) || '';
    const settleRaw = ((_elements$settlenowCh2 = elements.settlenowCharges) === null || _elements$settlenowCh2 === void 0 ? void 0 : _elements$settlenowCh2.value.replace(/,/g, '')) || '';
    const collect = parseFloat(collectRaw);
    const charges = parseFloat(chargesRaw);
    const settle = parseFloat(settleRaw);
    if (!collectRaw || !chargesRaw || !settleRaw || isNaN(collect) || isNaN(charges) || isNaN(settle) || !Number.isFinite(collect) || !Number.isFinite(charges) || !Number.isFinite(settle) || collect < 0 || charges < 0 || settle < 0) {
      var _elements$settlementS, _elements$settlementA;
      (_elements$settlementS = elements.settlementSummary) === null || _elements$settlementS === void 0 || _elements$settlementS.classList.add('hidden');
      (_elements$settlementA = elements.settlementActions) === null || _elements$settlementA === void 0 || _elements$settlementA.classList.add('hidden');
      appState.currentSettlementResult = null;
      return;
    }
    const calc = IC_CALC.settlementForward(collect, charges, settle);
    if (calc.error) {
      var _elements$settlementS2, _elements$settlementA2;
      (_elements$settlementS2 = elements.settlementSummary) === null || _elements$settlementS2 === void 0 || _elements$settlementS2.classList.add('hidden');
      (_elements$settlementA2 = elements.settlementActions) === null || _elements$settlementA2 === void 0 || _elements$settlementA2.classList.add('hidden');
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
    (_elements$settlementS3 = elements.settlementSummary) === null || _elements$settlementS3 === void 0 || _elements$settlementS3.classList.remove('hidden');
    (_elements$settlementA3 = elements.settlementActions) === null || _elements$settlementA3 === void 0 || _elements$settlementA3.classList.remove('hidden');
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
  (_elements$collectionA3 = elements.collectionAmount) === null || _elements$collectionA3 === void 0 || _elements$collectionA3.addEventListener('input', () => {
    saveForwardState();
    calculateSettlement();
  });
  (_elements$totalCharge3 = elements.totalCharges) === null || _elements$totalCharge3 === void 0 || _elements$totalCharge3.addEventListener('input', () => {
    saveForwardState();
    calculateSettlement();
  });
  (_elements$settlenowCh3 = elements.settlenowCharges) === null || _elements$settlenowCh3 === void 0 || _elements$settlenowCh3.addEventListener('input', () => {
    saveForwardState();
    calculateSettlement();
  });

  // --- Reverse Mode ---
  var _t_calculateReverseSettlement;
  function calculateReverseSettlement() {
    clearTimeout(_t_calculateReverseSettlement);
    _t_calculateReverseSettlement = setTimeout(calculateReverseSettlementNow, 220);
  }
  function calculateReverseSettlementNow() {
    var _elements$revCollecti2, _elements$revAvailabl2, _elements$reverseSumm3, _elements$revSettleme3;
    const collectRaw = ((_elements$revCollecti2 = elements.revCollectionAmount) === null || _elements$revCollecti2 === void 0 ? void 0 : _elements$revCollecti2.value.replace(/,/g, '')) || '';
    const availableRaw = ((_elements$revAvailabl2 = elements.revAvailable) === null || _elements$revAvailabl2 === void 0 ? void 0 : _elements$revAvailabl2.value.replace(/,/g, '')) || '';
    const collect = parseFloat(collectRaw);
    const available = parseFloat(availableRaw);
    if (!collectRaw || !availableRaw || isNaN(collect) || isNaN(available) || !Number.isFinite(collect) || !Number.isFinite(available) || collect < 0 || available < 0 || available > collect) {
      var _elements$reverseSumm, _elements$revSettleme;
      (_elements$reverseSumm = elements.reverseSummary) === null || _elements$reverseSumm === void 0 || _elements$reverseSumm.classList.add('hidden');
      (_elements$revSettleme = elements.revSettlementActions) === null || _elements$revSettleme === void 0 || _elements$revSettleme.classList.add('hidden');
      appState.currentRevSettlementResult = null;
      return;
    }
    const calc = IC_CALC.settlementReverse(collect, available);
    if (calc.error) {
      var _elements$reverseSumm2, _elements$revSettleme2;
      (_elements$reverseSumm2 = elements.reverseSummary) === null || _elements$reverseSumm2 === void 0 || _elements$reverseSumm2.classList.add('hidden');
      (_elements$revSettleme2 = elements.revSettlementActions) === null || _elements$revSettleme2 === void 0 || _elements$revSettleme2.classList.add('hidden');
      appState.currentRevSettlementResult = null;
      return;
    }
    const deducted = calc.deducted;
    const percent = calc.percent;
    if (elements.rDisplayCollection) animateINR(elements.rDisplayCollection, collect);
    if (elements.rDisplayAvailable) animateINR(elements.rDisplayAvailable, available);
    if (elements.rDisplayDeducted) animateINR(elements.rDisplayDeducted, deducted);
    if (elements.rDisplayPercent) animatePercent(elements.rDisplayPercent, percent);
    (_elements$reverseSumm3 = elements.reverseSummary) === null || _elements$reverseSumm3 === void 0 || _elements$reverseSumm3.classList.remove('hidden');
    (_elements$revSettleme3 = elements.revSettlementActions) === null || _elements$revSettleme3 === void 0 || _elements$revSettleme3.classList.remove('hidden');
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
  (_elements$revCollecti3 = elements.revCollectionAmount) === null || _elements$revCollecti3 === void 0 || _elements$revCollecti3.addEventListener('input', () => {
    saveReverseState();
    calculateReverseSettlement();
  });
  (_elements$revAvailabl3 = elements.revAvailable) === null || _elements$revAvailabl3 === void 0 || _elements$revAvailabl3.addEventListener('input', () => {
    saveReverseState();
    calculateReverseSettlement();
  });

  // ============================================================
  // Settlement PDF & Share
  // ============================================================

  function getSettlementData(mode) {
    return mode === 'forward' ? appState.currentSettlementResult : appState.currentRevSettlementResult;
  }
  function generateSettlementPDF(mode) {
    if (typeof window.jspdf === 'undefined' && typeof jspdf === 'undefined') {
      loadVendor('jspdf').then(() => generateSettlementPDF(mode)).catch(() => alert('PDF library could not be loaded.'));
      return;
    }
    const data = getSettlementData(mode);
    if (!data) {
      alert('No settlement result to export. Please enter values first.');
      return;
    }
    const jspdfLib = window.jspdf || jspdf;
    const {
      jsPDF
    } = jspdfLib;
    const doc = new jsPDF();
    const pw = 210;
    const sid = 'STL-' + Date.now().toString(36).toUpperCase();
    const c = {
      deep: [37, 61, 44],
      forest: [46, 111, 64],
      sage: [104, 186, 127],
      mint: [207, 255, 220],
      white: [255, 255, 255],
      offWhite: [248, 253, 249],
      light: [235, 248, 238],
      divider: [210, 235, 216],
      text: [37, 61, 44],
      muted: [110, 140, 118],
      red: [255, 90, 90],
      gold: [218, 175, 70]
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
    const dateStr = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    // Settlement ID pill
    doc.setFillColor(...c.forest);
    doc.roundedRect(128, 12, 64, 10, 3, 3, 'F');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...c.sage);
    doc.text('ID: ' + sid, 160, 18.5, {
      align: 'center'
    });

    // Date pill
    doc.setFillColor(...c.forest);
    doc.roundedRect(128, 26, 64, 10, 3, 3, 'F');
    doc.setFontSize(7);
    doc.setTextColor(...c.mint);
    doc.text(dateStr, 160, 32.5, {
      align: 'center'
    });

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
      if (alt) {
        doc.setFillColor(...c.light);
        doc.rect(18, y - 4.5, 174, 10, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...c.muted);
      doc.text(label, 24, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...c.text);
      doc.text(value, 188, y, {
        align: 'right'
      });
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
      doc.text('Generated by Advanced Settlement Calculator  |  ' + sid, 105, ph - 11, {
        align: 'center'
      });
      doc.text('(c) ' + new Date().getFullYear() + '  |  This is a computer-generated receipt.', 105, ph - 6.5, {
        align: 'center'
      });
    };
    const fmt = v => Number(v).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

    // Content
    let y = 58;

    // Header label
    doc.setFillColor(...c.deep);
    doc.roundedRect(18, y, 100, 7, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...c.sage);
    doc.text(data.type === 'forward' ? 'FORWARD SETTLEMENT' : 'REVERSE SETTLEMENT', 68, y + 5, {
      align: 'center'
    });
    y += 16;

    // Details
    y = sectionHead(y, 'SETTLEMENT DETAILS');
    if (data.type === 'forward') {
      y = dataRow(y, 'Collection Amount', '₹ ' + fmt(data.collection), false);
      y = dataRow(y, 'Total Charges', '₹ ' + fmt(data.charges), true);
      y = dataRow(y, 'SettleNow Charges', '₹ ' + fmt(data.settlenow), false);
      y = dataRow(y, 'Total Charges Deducted', '₹ ' + fmt(data.deducted), true);
    } else {
      y = dataRow(y, 'Collection Amount', '₹ ' + fmt(data.collection), false);
      y = dataRow(y, 'Available for Settlement', '₹ ' + fmt(data.available), true);
      y = dataRow(y, 'Total Charges Deducted', '₹ ' + fmt(data.deducted), false);
    }
    y += 6;

    // Results
    y = sectionHead(y, 'SUMMARY');
    y += 4;
    y = resultCard(y, 'Available for Settlement', '₹ ' + fmt(Math.max(0, data.available)), true);
    y = resultCard(y, 'Total Charges Deducted', '₹ ' + fmt(data.deducted), false, c.red);
    y = resultCard(y, 'Effective Charge %', data.percent.toFixed(2) + '%', false, c.gold);
    drawFooter();
    doc.save('settlement-' + sid.toLowerCase() + '.pdf');
  }
  function shareSettlement(mode) {
    const data = getSettlementData(mode);
    if (!data) {
      alert('No settlement result to share. Please enter values first.');
      return;
    }
    const shareText = data.text || '';
    const shareData = {
      title: 'Settlement Summary',
      text: shareText,
      url: window.location.href
    };
    if (navigator.share) {
      navigator.share(shareData).catch(() => {});
    } else {
      copyTextSecurely(shareText, 'Settlement summary copied');
    }
  }
  (_elements$settlementP = elements.settlementPdf) === null || _elements$settlementP === void 0 || _elements$settlementP.addEventListener('click', () => {
    playClickSound();
    generateSettlementPDF('forward');
  });
  (_elements$settlementS4 = elements.settlementShare) === null || _elements$settlementS4 === void 0 || _elements$settlementS4.addEventListener('click', () => {
    playClickSound();
    shareSettlement('forward');
  });
  (_elements$revSettleme4 = elements.revSettlementPdf) === null || _elements$revSettleme4 === void 0 || _elements$revSettleme4.addEventListener('click', () => {
    playClickSound();
    generateSettlementPDF('reverse');
  });
  (_elements$revSettleme5 = elements.revSettlementShare) === null || _elements$revSettleme5 === void 0 || _elements$revSettleme5.addEventListener('click', () => {
    playClickSound();
    shareSettlement('reverse');
  });

  // ============================================================
  // Comparison Mode
  // ============================================================

  function showCompareDifference(difference) {
    if (!elements.compareDifference) return;
    const absDiff = Math.abs(difference);
    elements.compareDifference.textContent = `₹${absDiff.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    })}`;
    if (!elements.compareDifferenceLabel) return;
    if (absDiff < 0.5) {
      elements.compareDifferenceLabel.innerHTML = '<i class="bi bi-dash-circle-fill"></i> Both earn the same';
    } else if (difference > 0) {
      elements.compareDifferenceLabel.innerHTML = '<i class="bi bi-arrow-up-circle-fill"></i> CI earns more by';
    } else {
      elements.compareDifferenceLabel.innerHTML = '<i class="bi bi-arrow-down-circle-fill"></i> SI earns more by';
    }
  }
  (_elements$compareForm = elements.compareForm) === null || _elements$compareForm === void 0 || _elements$compareForm.addEventListener('submit', e => {
    var _document$getElementB12, _elements$compareResu, _elements$compareChar;
    e.preventDefault();
    playClickSound();
    (_document$getElementB12 = document.getElementById('compare-skeleton')) === null || _document$getElementB12 === void 0 || _document$getElementB12.classList.remove('hidden');
    (_elements$compareResu = elements.compareResults) === null || _elements$compareResu === void 0 || _elements$compareResu.classList.add('hidden');
    (_elements$compareChar = elements.compareChartContainer) === null || _elements$compareChar === void 0 || _elements$compareChar.classList.add('hidden');
    setTimeout(() => {
      var _document$getElementB13, _elements$compareResu3;
      (_document$getElementB13 = document.getElementById('compare-skeleton')) === null || _document$getElementB13 === void 0 || _document$getElementB13.classList.add('hidden');
      const principal = parseFloat(document.getElementById('compare-principal').value.replace(/,/g, ''));
      const rate = parseFloat(document.getElementById('compare-rate').value.replace(/,/g, ''));
      const time = parseFloat(document.getElementById('compare-time').value.replace(/,/g, ''));
      if (isNaN(principal) || isNaN(rate) || isNaN(time) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(time) || principal <= 0 || rate <= 0 || time <= 0) {
        return;
      }
      const simpleInterest = principal * rate * time / 100;
      const simpleTotal = principal + simpleInterest;
      const compoundTotal = principal * Math.pow(1 + rate / 100, time);
      const compoundInterest = compoundTotal - principal;
      const difference = compoundInterest - simpleInterest;
      if (!Number.isFinite(compoundTotal) || !Number.isFinite(difference)) {
        var _elements$compareResu2, _elements$compareChar2;
        (_elements$compareResu2 = elements.compareResults) === null || _elements$compareResu2 === void 0 || _elements$compareResu2.classList.add('hidden');
        (_elements$compareChar2 = elements.compareChartContainer) === null || _elements$compareChar2 === void 0 || _elements$compareChar2.classList.add('hidden');
        return;
      }
      elements.compareSimpleInterest.textContent = `₹${simpleInterest.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      elements.compareSimpleTotal.textContent = `₹${simpleTotal.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      elements.compareCompoundInterest.textContent = `₹${compoundInterest.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      elements.compareCompoundTotal.textContent = `₹${compoundTotal.toLocaleString('en-IN', {
        maximumFractionDigits: 0
      })}`;
      showCompareDifference(difference);
      (_elements$compareResu3 = elements.compareResults) === null || _elements$compareResu3 === void 0 || _elements$compareResu3.classList.remove('hidden');
      appState.compareChartData = {
        principal,
        time,
        rate
      };
      generateCompareChart(principal, time, rate);
      saveToHistory('Comparison', {
        summary: `Difference: ₹${difference.toLocaleString('en-IN', {
          maximumFractionDigits: 0
        })}`,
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
    var _document$getElementB14, _elements$compareChar3;
    if (!elements.compareChartContainer) return;
    if (typeof Chart === 'undefined') {
      loadVendor('chart').then(() => generateCompareChart(principal, years, rate)).catch(() => {});
      return;
    }
    const ctx = (_document$getElementB14 = document.getElementById('compare-chart')) === null || _document$getElementB14 === void 0 ? void 0 : _document$getElementB14.getContext('2d');
    if (!ctx) return;
    if (appState.compareChart) appState.compareChart.destroy();
    const steps = Math.max(1, Math.min(Math.ceil(years), 20));
    const stepYears = years / steps;
    const labels = Array.from({
      length: steps + 1
    }, (_, i) => {
      const t = Math.round(stepYears * i * 100) / 100;
      return `Year ${t}`;
    });
    const simpleData = [principal];
    const compoundData = [principal];
    for (let i = 1; i <= steps; i++) {
      const t = stepYears * i;
      simpleData.push(principal + principal * rate * t / 100);
      compoundData.push(principal * Math.pow(1 + rate / 100, t));
    }
    appState.compareChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Simple Interest',
          data: simpleData,
          borderColor: '#68BA7F',
          borderWidth: 2.5,
          backgroundColor: context => {
            const chart = context.chart;
            const {
              ctx: c,
              chartArea
            } = chart;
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
        }, {
          label: 'Compound Interest',
          data: compoundData,
          borderColor: '#CFFFDC',
          borderWidth: 3,
          backgroundColor: context => {
            const chart = context.chart;
            const {
              ctx: c,
              chartArea
            } = chart;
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
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          legend: {
            labels: {
              color: '#CFFFDC',
              font: {
                size: 11,
                weight: '600',
                family: 'DM Sans'
              },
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
            titleFont: {
              size: 12,
              weight: '700',
              family: 'DM Sans'
            },
            bodyFont: {
              size: 11,
              family: 'DM Mono'
            },
            displayColors: true,
            boxPadding: 4,
            callbacks: {
              label: item => `${item.dataset.label}: ₹ ${item.raw.toLocaleString('en-IN', {
                maximumFractionDigits: 0
              })}`
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: '#68BA7F',
              font: {
                size: 10,
                family: 'DM Sans'
              }
            },
            grid: {
              color: 'rgba(104,186,127,0.08)',
              drawBorder: false
            }
          },
          y: {
            ticks: {
              color: '#68BA7F',
              font: {
                size: 10,
                family: 'DM Mono'
              },
              callback: v => v >= 100000 ? (v / 100000).toFixed(1) + 'L' : v >= 1000 ? (v / 1000).toFixed(0) + 'K' : v
            },
            grid: {
              color: 'rgba(104,186,127,0.08)',
              drawBorder: false
            }
          }
        }
      }
    });
    (_elements$compareChar3 = elements.compareChartContainer) === null || _elements$compareChar3 === void 0 || _elements$compareChar3.classList.remove('hidden');
  }

  // Auto-calculate comparison on input change (Issue 9)
  var _t_autoCalculateCompare;
  function autoCalculateCompare() {
    clearTimeout(_t_autoCalculateCompare);
    _t_autoCalculateCompare = setTimeout(autoCalculateCompareNow, 220);
  }
  function autoCalculateCompareNow() {
    var _document$getElementB15, _document$getElementB16, _document$getElementB17, _elements$compareResu6;
    const principal = parseFloat(((_document$getElementB15 = document.getElementById('compare-principal')) === null || _document$getElementB15 === void 0 ? void 0 : _document$getElementB15.value.replace(/,/g, '')) || '');
    const rate = parseFloat(((_document$getElementB16 = document.getElementById('compare-rate')) === null || _document$getElementB16 === void 0 ? void 0 : _document$getElementB16.value.replace(/,/g, '')) || '');
    const time = parseFloat(((_document$getElementB17 = document.getElementById('compare-time')) === null || _document$getElementB17 === void 0 ? void 0 : _document$getElementB17.value.replace(/,/g, '')) || '');
    if (isNaN(principal) || isNaN(rate) || isNaN(time) || !Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(time) || principal <= 0 || rate <= 0 || time <= 0) {
      var _elements$compareResu4, _elements$compareChar4;
      (_elements$compareResu4 = elements.compareResults) === null || _elements$compareResu4 === void 0 || _elements$compareResu4.classList.add('hidden');
      (_elements$compareChar4 = elements.compareChartContainer) === null || _elements$compareChar4 === void 0 || _elements$compareChar4.classList.add('hidden');
      return;
    }
    const simpleInterest = principal * rate * time / 100;
    const simpleTotal = principal + simpleInterest;
    const compoundTotal = principal * Math.pow(1 + rate / 100, time);
    const compoundInterest = compoundTotal - principal;
    const difference = compoundInterest - simpleInterest;
    if (!Number.isFinite(compoundTotal) || !Number.isFinite(difference)) {
      var _elements$compareResu5, _elements$compareChar5;
      (_elements$compareResu5 = elements.compareResults) === null || _elements$compareResu5 === void 0 || _elements$compareResu5.classList.add('hidden');
      (_elements$compareChar5 = elements.compareChartContainer) === null || _elements$compareChar5 === void 0 || _elements$compareChar5.classList.add('hidden');
      return;
    }
    elements.compareSimpleInterest.textContent = `₹${simpleInterest.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    })}`;
    elements.compareSimpleTotal.textContent = `₹${simpleTotal.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    })}`;
    elements.compareCompoundInterest.textContent = `₹${compoundInterest.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    })}`;
    elements.compareCompoundTotal.textContent = `₹${compoundTotal.toLocaleString('en-IN', {
      maximumFractionDigits: 0
    })}`;
    showCompareDifference(difference);
    (_elements$compareResu6 = elements.compareResults) === null || _elements$compareResu6 === void 0 || _elements$compareResu6.classList.remove('hidden');
    appState.compareChartData = {
      principal,
      time,
      rate
    };
    generateCompareChart(principal, time, rate);
  }
  ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        var _document$getElementB18, _document$getElementB19, _document$getElementB20;
        const p = ((_document$getElementB18 = document.getElementById('compare-principal')) === null || _document$getElementB18 === void 0 ? void 0 : _document$getElementB18.value.replace(/,/g, '')) || '';
        const r = ((_document$getElementB19 = document.getElementById('compare-rate')) === null || _document$getElementB19 === void 0 ? void 0 : _document$getElementB19.value.replace(/,/g, '')) || '';
        const t = ((_document$getElementB20 = document.getElementById('compare-time')) === null || _document$getElementB20 === void 0 ? void 0 : _document$getElementB20.value.replace(/,/g, '')) || '';
        if (p && r && t) {
          autoCalculateCompare();
        } else {
          var _elements$compareResu7, _elements$compareChar6;
          clearTimeout(_t_autoCalculateCompare);
          (_elements$compareResu7 = elements.compareResults) === null || _elements$compareResu7 === void 0 || _elements$compareResu7.classList.add('hidden');
          (_elements$compareChar6 = elements.compareChartContainer) === null || _elements$compareChar6 === void 0 || _elements$compareChar6.classList.add('hidden');
        }
      });
    }
  });

  // Clear Compare Form
  (_elements$clearCompar = elements.clearCompare) === null || _elements$clearCompar === void 0 || _elements$clearCompar.addEventListener('click', () => {
    var _elements$compareForm2, _elements$compareResu8, _elements$compareChar7;
    playClickSound();
    (_elements$compareForm2 = elements.compareForm) === null || _elements$compareForm2 === void 0 || _elements$compareForm2.reset();
    (_elements$compareResu8 = elements.compareResults) === null || _elements$compareResu8 === void 0 || _elements$compareResu8.classList.add('hidden');
    (_elements$compareChar7 = elements.compareChartContainer) === null || _elements$compareChar7 === void 0 || _elements$compareChar7.classList.add('hidden');
    if (appState.compareChart) {
      appState.compareChart.destroy();
      appState.compareChart = null;
    }
    appState.compareChartData = null;
    ['compare-principal', 'compare-rate', 'compare-time'].forEach(id => {
      var _el$closest5;
      const el = document.getElementById(id);
      el === null || el === void 0 || (_el$closest5 = el.closest('.input-wrapper')) === null || _el$closest5 === void 0 || _el$closest5.classList.remove('valid', 'invalid');
    });
  });

  // ============================================================
  // Share & Export Functions
  // ============================================================

  (_elements$shareButton = elements.shareButton) === null || _elements$shareButton === void 0 || _elements$shareButton.addEventListener('click', async () => {
    var _appState$currentResu;
    playClickSound();
    const text = ((_appState$currentResu = appState.currentResult) === null || _appState$currentResu === void 0 ? void 0 : _appState$currentResu.text) || '';
    await shareContent('Interest Calculation', text);
  });
  (_elements$whatsappBut = elements.whatsappButton) === null || _elements$whatsappBut === void 0 || _elements$whatsappBut.addEventListener('click', () => {
    var _appState$currentResu2;
    playClickSound();
    const text = ((_appState$currentResu2 = appState.currentResult) === null || _appState$currentResu2 === void 0 ? void 0 : _appState$currentResu2.text) || '';
    shareToWhatsApp(text);
  });
  (_elements$emiWhatsapp = elements.emiWhatsapp) === null || _elements$emiWhatsapp === void 0 || _elements$emiWhatsapp.addEventListener('click', () => {
    var _appState$currentEmiR;
    playClickSound();
    const text = ((_appState$currentEmiR = appState.currentEmiResult) === null || _appState$currentEmiR === void 0 ? void 0 : _appState$currentEmiR.text) || '';
    shareToWhatsApp(text);
  });
  function shareToWhatsApp(text) {
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  }
  async function shareContent(title, text) {
    const shareData = {
      title,
      text,
      url: window.location.href
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        // User dismissed the share sheet — nothing to do.
      }
    } else {
      await copyTextSecurely(text, 'Copied to clipboard');
    }
  }

  // ============================================================
  // PDF Generation
  // ============================================================

  (_elements$pdfButton = elements.pdfButton) === null || _elements$pdfButton === void 0 || _elements$pdfButton.addEventListener('click', () => {
    playClickSound();
    generatePDF('interest');
  });
  (_elements$emiPdf = elements.emiPdf) === null || _elements$emiPdf === void 0 || _elements$emiPdf.addEventListener('click', () => {
    playClickSound();
    generatePDF('emi');
  });
  function generatePDF(type) {
    if (typeof window.jspdf === 'undefined' && typeof jspdf === 'undefined') {
      loadVendor('jspdf').then(() => generatePDF(type)).catch(() => alert('PDF library could not be loaded.'));
      return;
    }
    const jspdfLib = window.jspdf || jspdf;
    const {
      jsPDF
    } = jspdfLib;
    const doc = new jsPDF();
    const pw = 210; // page width

    // Lush Forest Palette for PDF
    const c = {
      deep: [37, 61, 44],
      // #253D2C
      forest: [46, 111, 64],
      // #2E6F40
      sage: [104, 186, 127],
      // #68BA7F
      mint: [207, 255, 220],
      // #CFFFDC
      white: [255, 255, 255],
      offWhite: [248, 253, 249],
      light: [235, 248, 238],
      divider: [210, 235, 216],
      text: [37, 61, 44],
      muted: [110, 140, 118],
      gold: [218, 175, 70]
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
    for (let r = 0; r < 2; r++) for (let cl = 0; cl < 3; cl++) doc.roundedRect(23 + cl * 6.5, 26 + r * 5.5, 4.5, 3.5, 1, 1, 'F');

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
    const dateStr = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    doc.setFillColor(...c.forest);
    doc.roundedRect(140, 14, 52, 10, 3, 3, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...c.mint);
    doc.text(dateStr, 166, 20.5, {
      align: 'center'
    });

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
      if (alt) {
        doc.setFillColor(...c.light);
        doc.rect(18, y - 4.5, 174, 10, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...c.muted);
      doc.text(label, 24, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...c.text);
      doc.text(value, 188, y, {
        align: 'right'
      });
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
      doc.text('Generated by Advanced Financial Calculator  |  Lush Forest', 105, ph - 11, {
        align: 'center'
      });
      doc.text(`(c) ${new Date().getFullYear()}  |  This is an auto-generated report for reference only.`, 105, ph - 6.5, {
        align: 'center'
      });
    };

    // ── Content ────────────────────────────────
    let y = 58;
    if (type === 'interest' && appState.currentResult) {
      const r = appState.currentResult;
      if (!r.principal || !r.rate || !r.time) {
        alert('No calculation result. Please calculate first.');
        return;
      }
      const timeConv = {
        'Years': 1,
        'Months': 1 / 12,
        'Weeks': 1 / 52,
        'Days': 1 / 365,
        'Quarters': 0.25
      };
      const tY = r.time * (timeConv[r.timeUnit] || 1);
      const freqSelect = document.getElementById('frequency');
      const freq = freqSelect ? freqSelect.value : 'Annually';
      const freqMap = {
        'Annually': 1,
        'Semi-Annually': 2,
        'Quarterly': 4,
        'Monthly': 12
      };
      const n = freqMap[freq] || 1;
      let interest, total;
      if (r.type === 'compound') {
        total = r.principal * Math.pow(1 + r.rate / 100 / n, n * tY);
        interest = total - r.principal;
      } else {
        interest = r.principal * r.rate * tY / 100;
        total = r.principal + interest;
      }
      const fmt = v => (v || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
      });

      // Info cards
      infoCard(18, y, 56, 'PRINCIPAL', `₹ ${fmt(r.principal)}`, c.sage);
      infoCard(77, y, 56, 'RATE (P.A.)', `${r.rate}%`, c.gold);
      infoCard(136, y, 56, 'DURATION', `${r.time} ${r.timeUnit}`, c.forest);
      y += 38;

      // Type badge
      doc.setFillColor(...(r.type === 'compound' ? c.forest : c.sage));
      doc.roundedRect(18, y, 52, 7, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...c.white);
      doc.text(r.type === 'compound' ? 'COMPOUND INTEREST' : 'SIMPLE INTEREST', 44, y + 5, {
        align: 'center'
      });
      if (r.type === 'compound') {
        doc.setFillColor(...c.gold);
        doc.roundedRect(74, y, 38, 7, 2, 2, 'F');
        doc.setTextColor(...c.deep);
        doc.text(freq.toUpperCase(), 93, y + 5, {
          align: 'center'
        });
      }
      y += 16;

      // Details
      y = sectionHead(y, 'CALCULATION DETAILS');
      y = dataRow(y, 'Principal Amount', `₹ ${fmt(r.principal)}`, false);
      y = dataRow(y, 'Annual Interest Rate', `${r.rate}%`, true);
      y = dataRow(y, 'Time Period', `${r.time} ${r.timeUnit}`, false);
      y = dataRow(y, 'Type', r.type === 'compound' ? 'Compound Interest' : 'Simple Interest', true);
      if (r.type === 'compound') y = dataRow(y, 'Compounding', freq, false);
      y += 6;

      // Results
      y = sectionHead(y, 'RESULTS');
      y += 4;
      y = resultCard(y, 'Interest Earned', `₹ ${fmt(interest)}`, false);
      y = resultCard(y, 'Total Amount (Principal + Interest)', `₹ ${fmt(total)}`, true);
    } else if (type === 'emi' && appState.currentEmiResult) {
      const r = appState.currentEmiResult;
      const fmt = v => (v || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 0
      });

      // Info cards
      infoCard(18, y, 56, 'LOAN', `₹ ${fmt(r.principal)}`, c.sage);
      infoCard(77, y, 56, 'RATE (P.A.)', `${r.rate}%`, c.gold);
      infoCard(136, y, 56, 'TENURE', `${r.tenure} mo`, c.forest);
      y += 38;

      // Badge
      doc.setFillColor(...c.deep);
      doc.roundedRect(18, y, 52, 7, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...c.sage);
      doc.text('EMI CALCULATION', 44, y + 5, {
        align: 'center'
      });
      y += 16;

      // Details
      y = sectionHead(y, 'LOAN DETAILS');
      y = dataRow(y, 'Loan Principal', `₹ ${fmt(r.principal)}`, false);
      y = dataRow(y, 'Annual Interest Rate', `${r.rate}%`, true);
      y = dataRow(y, 'Monthly Rate', `${(r.rate / 12).toFixed(3)}%`, false);
      y = dataRow(y, 'Tenure', `${r.tenure} months (${(r.tenure / 12).toFixed(1)} yrs)`, true);
      y += 6;

      // Payment Summary
      y = sectionHead(y, 'PAYMENT SUMMARY');
      y += 4;
      y = resultCard(y, 'Monthly EMI', `₹ ${fmt(r.emi)}`, true);
      y = resultCard(y, 'Total Interest Payable', `₹ ${fmt(r.totalInterest)}`, false);
      y = resultCard(y, 'Total Amount Payable', `₹ ${fmt(r.totalPayment)}`, false);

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
      doc.text(`Principal: ${(r.principal / r.totalPayment * 100).toFixed(1)}%`, 24, y + 7);
      doc.text(`Interest: ${(r.totalInterest / r.totalPayment * 100).toFixed(1)}%`, 188, y + 7, {
        align: 'right'
      });
    } else {
      alert('No calculation result available. Please calculate first.');
      return;
    }
    drawFooter();
    doc.save(`financial-report-${Date.now()}.pdf`);
  }

  // ============================================================
  // Clear Interest Form
  // ============================================================

  (_elements$clearButton = elements.clearButton) === null || _elements$clearButton === void 0 || _elements$clearButton.addEventListener('click', () => {
    var _elements$interestFor2, _elements$resultActio5, _elements$breakdownCo3, _elements$chartContai3, _elements$sliderTrack2, _elements$togglePill2, _elements$dateModeTog4, _elements$dateModeTog5, _elements$dtIcon2, _elements$manualTimeG3, _elements$dateRangeGr3, _elements$calculatedP4, _document$querySelect5;
    playClickSound();
    (_elements$interestFor2 = elements.interestForm) === null || _elements$interestFor2 === void 0 || _elements$interestFor2.reset();
    elements.interestResult.innerHTML = '';
    elements.interestProgress.style.display = 'none';
    (_elements$resultActio5 = elements.resultActions) === null || _elements$resultActio5 === void 0 || _elements$resultActio5.classList.add('hidden');
    (_elements$breakdownCo3 = elements.breakdownContainer) === null || _elements$breakdownCo3 === void 0 || _elements$breakdownCo3.classList.add('hidden');
    (_elements$chartContai3 = elements.chartContainer) === null || _elements$chartContai3 === void 0 || _elements$chartContai3.classList.add('hidden');
    elements.frequencyGroup.style.display = 'none';
    elements.interestTypeInput.value = 'simple';
    (_elements$sliderTrack2 = elements.sliderTrack) === null || _elements$sliderTrack2 === void 0 || _elements$sliderTrack2.classList.remove('active-compound');

    // Reset date mode
    appState.isDateMode = false;
    (_elements$togglePill2 = elements.togglePill) === null || _elements$togglePill2 === void 0 || _elements$togglePill2.classList.remove('on');
    (_elements$dateModeTog4 = elements.dateModeToggle) === null || _elements$dateModeTog4 === void 0 || _elements$dateModeTog4.classList.remove('on');
    (_elements$dateModeTog5 = elements.dateModeToggle) === null || _elements$dateModeTog5 === void 0 || _elements$dateModeTog5.setAttribute('aria-checked', 'false');
    (_elements$dtIcon2 = elements.dtIcon) === null || _elements$dtIcon2 === void 0 || _elements$dtIcon2.classList.remove('on');
    (_elements$manualTimeG3 = elements.manualTimeGroup) === null || _elements$manualTimeG3 === void 0 || _elements$manualTimeG3.classList.remove('hidden');
    (_elements$dateRangeGr3 = elements.dateRangeGroup) === null || _elements$dateRangeGr3 === void 0 || _elements$dateRangeGr3.classList.remove('visible');
    (_elements$calculatedP4 = elements.calculatedPeriod) === null || _elements$calculatedP4 === void 0 || _elements$calculatedP4.classList.add('hidden');
    elements.startDateInput.value = '';
    elements.endDateInput.value = '';
    const sdDisp = document.getElementById('start-date-display');
    if (sdDisp) {
      sdDisp.textContent = 'Select date';
      sdDisp.parentElement.classList.remove('filled');
    }
    const edDisp = document.getElementById('end-date-display');
    if (edDisp) {
      edDisp.textContent = 'Select date';
      edDisp.parentElement.classList.remove('filled');
    }

    // Reset freq chips
    document.querySelectorAll('.freq-chip').forEach(c => c.classList.remove('active'));
    (_document$querySelect5 = document.querySelector('.freq-chip[data-value="Annually"]')) === null || _document$querySelect5 === void 0 || _document$querySelect5.classList.add('active');
    const freqInput = document.getElementById('frequency');
    if (freqInput) freqInput.value = 'Annually';
    ['principal', 'rate', 'time'].forEach(id => {
      var _el$closest6;
      const el = document.getElementById(id);
      el === null || el === void 0 || (_el$closest6 = el.closest('.input-wrapper')) === null || _el$closest6 === void 0 || _el$closest6.classList.remove('valid', 'invalid');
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
    if (value !== '=') savedPillSuppressed = false; // user changed the calculation again
    const wasFinal = calcState.isResultState; // pressing = again must not duplicate history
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
              summary: `${formatExpression(calcState.expression)} = ${formatNumber(result)}`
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
  function trimNum(v) {
    return v.toFixed(10).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }
  function handlePercentage() {
    // A + B% -> A + (A x B/100) using the value of EVERYTHING left of the operator
    // (old code only used the nearest number: 5 x 3 + 10% gave 5 x 3 + 0.3, now 15 + 1.5)
    const expr = calcState.expression;
    const m = expr.match(/^(.*\S)\s+([+\-×÷])\s+(-?\d*\.?\d+)$/);
    if (m) {
      const left = m[1],
        op = m[2],
        pct = parseFloat(m[3]);
      let val;
      if (op === '+' || op === '-') {
        let base;
        try {
          base = evaluateExpression(left);
        } catch (_unused) {
          base = parseFloat(left);
        }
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
        } catch (_unused2) {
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
    var _elements$expressionS;
    const exprText = formatExpression(calcState.expression);
    elements.expressionSpan.textContent = exprText;

    // Auto-scroll expression to end
    if (elements.expressionSpan) {
      elements.expressionSpan.scrollLeft = elements.expressionSpan.scrollWidth;
    }

    // Toggle left-fade on expression when overflowed
    const exprWrap = (_elements$expressionS = elements.expressionSpan) === null || _elements$expressionS === void 0 ? void 0 : _elements$expressionS.closest('.calc-expression-wrap');
    if (exprWrap) {
      const hasOverflow = elements.expressionSpan.scrollWidth > elements.expressionSpan.clientWidth;
      exprWrap.classList.toggle('is-scrolled', hasOverflow);
    }
    let value = '';
    try {
      if (calcState.expression) {
        value = evaluateExpression(calcState.expression);
      }
    } catch (_unused3) {
      value = '';
    }
    if (isFinal) {
      var _elements$calcDisplay;
      (_elements$calcDisplay = elements.calcDisplay) === null || _elements$calcDisplay === void 0 || _elements$calcDisplay.classList.remove('typing-mode');
      const displayValue = value === '' ? 'Error' : formatNumber(value);
      elements.resultSpan.textContent = displayValue;
      applyResultFontSize(displayValue);
    } else {
      var _elements$calcDisplay2;
      (_elements$calcDisplay2 = elements.calcDisplay) === null || _elements$calcDisplay2 === void 0 || _elements$calcDisplay2.classList.add('typing-mode');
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
    var _el$parentElement;
    if (!elements.resultSpan) return;
    const el = elements.resultSpan;
    if (!text || text === 'Error') {
      el.style.fontSize = '';
      return;
    }

    // Match the CSS breakpoint size first, then shrink only if this
    // particular number is still wider than the display.
    const base = window.innerWidth <= 350 ? 30 : window.innerWidth <= 400 ? 34 : window.innerWidth <= 540 ? 38 : 48;
    const maxWidth = ((_el$parentElement = el.parentElement) === null || _el$parentElement === void 0 ? void 0 : _el$parentElement.clientWidth) || 300;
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
    if (num === 'Error' || !num && num !== 0) return num || '';
    const parsed = parseFloat(num);
    if (isNaN(parsed)) return num;
    if (Number.isInteger(parsed)) {
      return parsed.toLocaleString('en-IN');
    }
    return parsed.toLocaleString('en-IN', {
      maximumFractionDigits: 10
    });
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
    } catch (_unused4) {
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
      tokens.push(v);
      num = '';
    };
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === ' ') continue;
      if (/[0-9.]/.test(ch)) {
        num += ch;
        continue;
      }
      if (!/[+\-*/()]/.test(ch)) continue;
      flush();
      const last = tokens[tokens.length - 1];
      const unary = (ch === '-' || ch === '+') && (last === undefined || typeof last === 'string' && last !== ')');
      if (unary) {
        if (ch === '+') continue;
        let j = i + 1;
        while (expr[j] === ' ') j++;
        if (expr[j] === '(') {
          tokens.push(-1, '*');
        } // -(3+2)  ->  -1 * (3+2)
        else num = '-'; // 5 x -3  ->  5 x (-3)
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
    const precedence = {
      '+': 1,
      '-': 1,
      '*': 2,
      '/': 2
    };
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
        if (operators.length) {
          operators.pop();
          found = true;
        }
        if (!found) throw new Error('Mismatched parentheses');
      } else if ('+-*/'.includes(token)) {
        while (operators.length && operators[operators.length - 1] !== '(' && precedence[operators[operators.length - 1]] >= precedence[token]) {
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
          case '+':
            stack.push(a + b);
            break;
          case '-':
            stack.push(a - b);
            break;
          case '*':
            stack.push(a * b);
            break;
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

  document.addEventListener('keydown', e => {
    const activeTab = document.querySelector('.tab-content.active');
    if ((activeTab === null || activeTab === void 0 ? void 0 : activeTab.id) !== 'normal') return;
    // Never let calculator hotkeys fire while the Save sheet, a saved
    // page, the settings popover or a confirm dialog is open.
    if (isSavedUiBlocking()) return;
    const keyMap = {
      '0': '0',
      '1': '1',
      '2': '2',
      '3': '3',
      '4': '4',
      '5': '5',
      '6': '6',
      '7': '7',
      '8': '8',
      '9': '9',
      '.': '.',
      '+': '+',
      '-': '-',
      '*': '×',
      '/': '÷',
      'Enter': '=',
      '=': '=',
      'Backspace': 'backspace',
      'Escape': 'C',
      'Delete': 'C',
      '%': '%'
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

  const SAVED_TAGS = [['Shopping', 'bi-cart3'], ['Bills', 'bi-credit-card-2-front'], ['Travel', 'bi-airplane'], ['Food', 'bi-egg-fried'], ['Work', 'bi-briefcase'], ['Home', 'bi-house-door'], ['Education', 'bi-mortarboard'], ['Entertainment', 'bi-tv']];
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
  let savedLastFiltered = {
    saved: [],
    bill: []
  };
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
  function normalizeSavedItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = Math.floor(Number(raw.id));
    if (!Number.isFinite(id)) return null;
    const result = Number(raw.result);
    const savedAt = Number(raw.savedAt) || Date.now();
    return {
      id,
      title: String(raw.title || '').slice(0, 80),
      expr: String(raw.expr || '').slice(0, 500),
      result: Number.isFinite(result) ? result : 0,
      desc: String(raw.desc || '').slice(0, 300),
      reminder: String(raw.reminder || '').slice(0, 40),
      tags: Array.isArray(raw.tags) ? raw.tags.filter(t => typeof t === 'string').slice(0, 20).map(t => t.slice(0, 24)) : [],
      folder: String(raw.folder || '').trim().slice(0, 40),
      party: String(raw.party || '').trim().slice(0, 80),
      pinned: raw.pinned === true,
      savedAt,
      updatedAt: Number(raw.updatedAt) || savedAt,
      clearedAt: raw.clearedAt == null ? null : Number(raw.clearedAt) || Date.now()
    };
  }
  async function loadSavedItems() {
    await vaultLoad();
  }

  // ---------- toast ----------

  function showAppToast(message, actionLabel, action) {
    const toast = savedEl('app-toast');
    if (!toast) return;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>` + (actionLabel ? `<button type="button">${escapeHtml(actionLabel)}</button>` : '');
    toast.classList.add('on');
    if (actionLabel && action) {
      const btn = toast.querySelector('button');
      if (btn) {
        btn.onclick = () => {
          toast.classList.remove('on');
          action();
        };
      }
    }
    clearTimeout(savedToastTimer);
    savedToastTimer = setTimeout(() => toast.classList.remove('on'), actionLabel ? 5000 : 2400);
  }

  // ---------- reminders (native local notifications) ----------

  function savedNotifPlugin() {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications || null;
  }
  function savedNotificationId(itemId) {
    return Math.abs(Math.floor(Number(itemId))) % 2147483646 + 1;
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
      await ln.cancel({
        notifications: [{
          id: savedNotificationId(item.id)
        }]
      });
    } catch (e) {/* nothing scheduled */}
  }
  async function syncSavedNotification(item) {
    const ln = savedNotifPlugin();
    if (!ln || !item) return;
    await cancelSavedNotification(item);

    // Cleared bills and empty reminders must never notify
    if (item.clearedAt != null || !item.reminder) return;
    const when = new Date(item.reminder);
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return;
    const granted = await ensureSavedNotifPermission();
    if (!granted) {
      if (!savedNotifWarned) {
        savedNotifWarned = true;
        showAppToast('Notifications are off — reminder saved, but no alert will show');
      }
      return;
    }
    try {
      await ln.schedule({
        notifications: [{
          id: savedNotificationId(item.id),
          title: item.title || 'Saved calculation',
          body: `${formatExpression(item.expr)} = ${formatNumber(item.result)}`,
          schedule: {
            at: when,
            allowWhileIdle: true
          }
        }]
      });
    } catch (e) {
      showAppToast('Could not schedule reminder');
    }
  }

  // ---------- share ----------

  async function shareSavedItem(item) {
    const text = `${item.title}\n${formatExpression(item.expr)} = ${formatNumber(item.result)}` + (item.desc ? `\n${item.desc}` : '');
    const capShare = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share;
    try {
      if (capShare && capShare.share) {
        await capShare.share({
          title: item.title,
          text
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: item.title,
          text
        });
        return;
      }
      if (await copyTextSecurely(text, 'Copied to clipboard')) return;
      throw new Error('share unavailable');
    } catch (e) {
      const msg = String(e && e.message || '');
      if (/abort|cancel/i.test(msg)) return; // user closed the share sheet
      showAppToast('Sharing not available');
    }
  }

  // ---------- formatting helpers ----------

  function savedFormatDateTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value || '');
    return d.toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }
  function savedFormatDate(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value || '');
    return d.toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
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
            <div><b>Saved data is locked</b><small>We could not decrypt it. A backup copy is kept.</small></div>
            <button type="button" data-vault-reset>Start fresh</button>
        </div>`;
  }
  function savedActionButton(act, label, icon) {
    return `<button type="button" data-sact="${act}" aria-label="${label}" title="${label}"><i class="bi ${icon}"></i></button>`;
  }
  function savedCardHtml(item, isBill) {
    const reminderTime = item.reminder ? new Date(item.reminder).getTime() : NaN;
    const hasReminder = Number.isFinite(reminderTime);
    const late = hasReminder && !isBill && reminderTime < Date.now();
    const pinned = !isBill && item.pinned === true;
    const selected = savedSelectMode && savedSelection.has(Number(item.id));
    const reminderChip = hasReminder ? `<span class="saved-chip${late ? ' late' : ''}"><i class="bi bi-bell-fill"></i>${escapeHtml(savedFormatDateTime(item.reminder))}</span>` : '';
    const folderChip = item.folder ? `<span class="saved-chip folder"><i class="bi bi-folder-fill"></i>${escapeHtml(item.folder)}</span>` : '';
    const partyChip = item.party ? `<span class="saved-chip party"><i class="bi bi-person-fill"></i>${escapeHtml(item.party)}</span>` : '';
    const pinChip = pinned ? `<span class="saved-chip pin"><i class="bi bi-pin-angle-fill"></i>Pinned</span>` : '';
    const tagChips = (item.tags || []).map(t => `<span class="saved-chip"><i class="bi ${savedTagIcon(t)}"></i>${escapeHtml(t)}</span>`).join('');
    const actions = isBill ? savedActionButton('edit', 'Edit', 'bi-pencil-fill') + savedActionButton('back', 'Move back to Saved', 'bi-arrow-counterclockwise') + savedActionButton('del', 'Delete', 'bi-trash3-fill') : savedActionButton('pin', pinned ? 'Unpin' : 'Pin', pinned ? 'bi-pin-angle-fill' : 'bi-pin-angle') + savedActionButton('share', 'Share', 'bi-share-fill') + savedActionButton('edit', 'Edit', 'bi-pencil-fill') + savedActionButton('del', 'Delete', 'bi-trash3-fill');
    const check = savedSelectMode ? `<span class="saved-check${selected ? ' on' : ''}" aria-hidden="true"><i class="bi bi-check-lg"></i></span>` : '';
    return `<article class="saved-item${isBill ? ' bill' : ''}${pinned ? ' pinned' : ''}${selected ? ' selected' : ''}${savedSelectMode ? ' selectable' : ''}" data-id="${Number(item.id)}">
            <div class="saved-acts">${actions}</div>
            ${check}
            ${isBill ? `<span class="saved-chip ok"><i class="bi bi-check2-circle"></i>Cleared · ${escapeHtml(savedFormatDate(item.clearedAt))}</span>` : ''}
            <h3>${escapeHtml(item.title)}</h3>
            <p class="saved-expr">${escapeHtml(formatExpression(item.expr))}</p>
            <div class="saved-result">= ${escapeHtml(formatNumber(item.result))}</div>
            ${item.desc ? `<p class="saved-desc">${escapeHtml(item.desc)}</p>` : ''}
            <div>${pinChip}${folderChip}${partyChip}${tagChips}${reminderChip}</div>
            <small>Saved: ${escapeHtml(savedFormatDateTime(item.savedAt))}</small>
        </article>`;
  }

  // ---------- search / filter ----------

  function savedSearchInputs() {
    return ['saved-search-input', 'bill-search-input'].map(id => savedEl(id)).filter(Boolean);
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
  function savedFiltersActive() {
    return savedFilterTags.size > 0 || savedFilterFolders.size > 0 || savedFilterQuery.trim() !== '';
  }
  function savedItemHaystack(item) {
    const parts = [item.title, item.expr, formatExpression(item.expr), item.desc, item.folder, item.party, (item.tags || []).join(' '), String(item.result), formatNumber(item.result)];
    if (item.pinned) parts.push('pinned');
    if (item.reminder) parts.push(savedFormatDateTime(item.reminder));
    if (item.clearedAt != null) parts.push(savedFormatDate(item.clearedAt));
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
    savedItems.forEach(item => {
      const folder = String(item.folder || '').trim();
      if (folder) seen.add(folder);
    });
    return [...seen].sort((a, b) => a.localeCompare(b, 'en', {
      sensitivity: 'base'
    }));
  }
  function savedSortSelects() {
    return ['saved-sort', 'bill-sort'].map(savedEl).filter(Boolean);
  }
  function syncSavedSortSelects() {
    savedSortSelects().forEach(select => {
      if (select.value !== savedSortMode) select.value = savedSortMode;
    });
  }
  function savedSortTime(item, isBill) {
    return isBill ? item.clearedAt || 0 : item.savedAt || 0;
  }
  function sortSavedList(list, isBill) {
    return list.slice().sort((a, b) => {
      if (!isBill && a.pinned === true !== (b.pinned === true)) {
        return a.pinned === true ? -1 : 1;
      }
      if (savedSortMode === 'oldest') {
        return savedSortTime(a, isBill) - savedSortTime(b, isBill);
      }
      if (savedSortMode === 'title') {
        const byTitle = String(a.title || '').localeCompare(String(b.title || ''), 'en', {
          sensitivity: 'base'
        });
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
    return (isBill ? savedBillItems() : savedSavedItems()).filter(item => savedMatchesFilters(item, tokens));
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
      return `<div class="saved-empty">${isBill ? 'No cleared bills' : 'Nothing saved yet'}</div>`;
    }
    if (savedFiltersActive()) {
      return `<div class="saved-empty">No matches<button type="button" class="saved-clear-filters" data-saved-filter-clear>Clear filters</button></div>`;
    }
    return '<div class="saved-empty">No matches</div>';
  }
  function clearSavedFilters() {
    clearTimeout(savedSearchTimer);
    savedFilterQuery = '';
    savedFilterTags.clear();
    savedFilterFolders.clear();
    savedSelection.clear();
    savedSearchInputs().forEach(input => {
      input.value = '';
    });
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
    savedLastFiltered = {
      saved: filteredSaved,
      bill: filteredBill
    };

    // Drop selections for items that no longer exist.
    const existingIds = new Set(savedItems.map(item => Number(item.id)));
    savedSelection.forEach(id => {
      if (!existingIds.has(Number(id))) savedSelection.delete(id);
    });
    const recovery = savedRecoveryHtml();
    const savedList = savedEl('saved-list');
    if (savedList) {
      savedList.innerHTML = recovery + (filteredSaved.length ? filteredSaved.map(item => savedCardHtml(item, false)).join('') : savedEmptyHtml(false, saved.length));
    }
    const billList = savedEl('bill-list');
    if (billList) {
      billList.innerHTML = recovery + (filteredBill.length ? filteredBill.map(item => savedCardHtml(item, true)).join('') : savedEmptyHtml(true, bill.length));
    }
    const savedStatus = savedEl('saved-filter-status');
    if (savedStatus) {
      savedStatus.hidden = !active || saved.length === 0;
      savedStatus.textContent = active ? `${filteredSaved.length} of ${saved.length} saved calculation${saved.length === 1 ? '' : 's'}` : '';
    }
    const billStatus = savedEl('bill-filter-status');
    if (billStatus) {
      billStatus.hidden = !active || bill.length === 0;
      billStatus.textContent = active ? `${filteredBill.length} of ${bill.length} paid bill${bill.length === 1 ? '' : 's'}` : '';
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
    ['saved-select-toggle', 'bill-select-toggle'].forEach(id => {
      const btn = savedEl(id);
      if (!btn) return;
      btn.textContent = savedSelectMode ? 'Done' : 'Select';
      btn.setAttribute('aria-pressed', savedSelectMode ? 'true' : 'false');
    });
    if (!bar) return;
    bar.classList.toggle('hidden', !active);
    if (!active) return;
    const isBill = page === 'bill-page';
    const count = savedSelection.size;
    const countEl = savedEl('saved-bulk-count');
    if (countEl) countEl.textContent = `${count} selected`;
    const allPinned = count > 0 && savedSelectedItems().every(item => item.pinned === true);
    const actions = isBill ? [['restore', 'Move to Saved', 'bi-arrow-counterclockwise'], ['delete', 'Delete', 'bi-trash3-fill']] : [['clear', 'Bill Clear', 'bi-check2-circle'], ['pin', allPinned ? 'Unpin' : 'Pin', allPinned ? 'bi-pin-angle' : 'bi-pin-angle-fill'], ['delete', 'Delete', 'bi-trash3-fill']];
    const actionsEl = savedEl('saved-bulk-actions');
    if (actionsEl) {
      actionsEl.innerHTML = actions.map(([act, label, icon]) => `<button type="button" data-bulk="${act}"${count ? '' : ' disabled'}><i class="bi ${icon}"></i>${label}</button>`).join('');
    }
    const allBtn = savedEl('saved-bulk-all');
    const visible = isBill ? savedLastFiltered.bill : savedLastFiltered.saved;
    const allSelected = visible.length > 0 && visible.every(item => savedSelection.has(Number(item.id)));
    if (allBtn) {
      allBtn.textContent = allSelected ? 'Clear all' : 'Select all';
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
    if (savedSelection.has(id)) savedSelection.delete(id);else savedSelection.add(id);
    renderSavedLists();
  }
  function selectAllVisibleSaved() {
    const page = activeSavedPageId();
    if (!page) return;
    const visible = page === 'bill-page' ? savedLastFiltered.bill : savedLastFiltered.saved;
    if (!visible.length) return;
    const allSelected = visible.every(item => savedSelection.has(Number(item.id)));
    visible.forEach(item => {
      if (allSelected) savedSelection.delete(Number(item.id));else savedSelection.add(Number(item.id));
    });
    renderSavedLists();
  }
  async function runSavedBulkAction(action) {
    const selected = savedSelectedItems();
    if (!selected.length) return;
    if (action === 'delete') {
      const ok = await showConfirmModal(`Delete ${selected.length} selected calculation${selected.length === 1 ? '' : 's'}? You can undo right after deleting.`, 'Delete');
      if (!ok) return;
      const before = savedItems.slice();
      const removed = new Set(selected.map(item => item));
      savedItems = savedItems.filter(item => !removed.has(item));
      if (savedForm && removed.has(savedForm.item)) closeSavedSheet();
      selected.forEach(cancelSavedNotification);
      const saved = await persistSavedNow();
      if (!saved) {
        savedItems = before;
        showAppToast('Could not save securely');
        return;
      }
      savedSelection.clear();
      savedSelectMode = false;
      renderSavedLists();
      showAppToast(`Deleted ${selected.length}`, 'Undo', async () => {
        savedItems = before;
        await persistSavedNow();
        renderSavedLists();
        showAppToast('Restored');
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
      selected.forEach(item => {
        item.clearedAt = now;
        cancelSavedNotification(item);
      });
    } else if (action === 'restore') {
      selected.forEach(item => {
        item.clearedAt = null;
        syncSavedNotification(item);
      });
    } else if (action === 'pin') {
      const pin = selected.some(item => item.pinned !== true);
      selected.forEach(item => {
        item.pinned = pin;
      });
    }
    const saved = await persistSavedNow();
    if (!saved) {
      snapshot.forEach(({
        item,
        clearedAt,
        pinned
      }) => {
        item.clearedAt = clearedAt;
        item.pinned = pinned;
      });
      showAppToast('Could not save securely');
      return;
    }
    savedSelection.clear();
    savedSelectMode = false;
    renderSavedLists();
    const label = action === 'clear' ? 'Moved to Bill Clear' : action === 'restore' ? 'Moved back to Saved' : 'Pin updated';
    showAppToast(label, 'Undo', async () => {
      snapshot.forEach(({
        item,
        clearedAt,
        pinned
      }) => {
        item.clearedAt = clearedAt;
        item.pinned = pinned;
        if (clearedAt == null) syncSavedNotification(item);else cancelSavedNotification(item);
      });
      await persistSavedNow();
      renderSavedLists();
      showAppToast('Undone');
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
    const pad = n => String(n).padStart(2, '0');
    const offset = -d.getTimezoneOffset();
    const sign = offset >= 0 ? '+' : '-';
    const abs = Math.abs(offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` + `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` + `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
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
  function buildCsv(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const hasBill = list.some(row => row && Object.prototype.hasOwnProperty.call(row, 'cleared_at'));
    const columns = hasBill ? CSV_BILL_COLUMNS : CSV_SAVED_COLUMNS;
    const lines = [columns.join(',')];
    list.forEach(row => {
      lines.push(columns.map(column => csvCell(row ? row[column] : '', CSV_NUMERIC_COLUMNS.has(column))).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  // Test seam: the pure formatter is intentionally reachable from
  // automated tests without exporting the whole app closure.
  try {
    window.__icBuildCsv = buildCsv;
  } catch (e) {}
  function csvFileName(prefix) {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${prefix}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` + `_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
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
    const savedBtn = savedEl('export-saved-btn');
    const billBtn = savedEl('export-bill-btn');
    const savedText = savedEl('export-saved-count');
    const billText = savedEl('export-bill-count');
    const lockNote = savedEl('export-lock-note');
    const fmt = n => n ? `${n} item${n === 1 ? '' : 's'}` : 'Nothing to export';
    if (savedBtn) savedBtn.disabled = vaultReadOnly || savedCount === 0;
    if (billBtn) billBtn.disabled = vaultReadOnly || billCount === 0;
    if (savedText) savedText.textContent = vaultReadOnly ? 'Data locked' : fmt(savedCount);
    if (billText) billText.textContent = vaultReadOnly ? 'Data locked' : fmt(billCount);
    if (lockNote) lockNote.classList.toggle('hidden', !vaultReadOnly);
  }

  // Only remove export/backup files this app created; never touch
  // unrelated cache files.
  const EXPORT_CACHE_RE = /^(?:(?:saved-calculations|bill-clear)_.*\.csv|interest-calculator-backup_.*\.icbackup)$/i;
  async function sweepExportCache() {
    const cap = window.Capacitor;
    const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
    if (!fs || !fs.readdir) return;
    try {
      const listing = await fs.readdir({
        path: '',
        directory: 'CACHE'
      });
      const files = listing && listing.files || [];
      for (const file of files) {
        const name = typeof file === 'string' ? file : file.name;
        if (name && EXPORT_CACHE_RE.test(name)) {
          try {
            await fs.deleteFile({
              path: name,
              directory: 'CACHE'
            });
          } catch (e) {}
        }
      }
    } catch (e) {/* cache may not exist yet */}
  }
  async function exportSavedCsv(kind) {
    const isBill = kind === 'bill';
    const list = (isBill ? savedBillItems() : savedSavedItems()).slice().sort(isBill ? (a, b) => (b.clearedAt || 0) - (a.clearedAt || 0) : (a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    if (!list.length) return;
    const confirmed = await showConfirmModal('CSV file is not encrypted. Anyone who gets this file can read it.', 'Export');
    if (!confirmed) return;
    const csv = buildCsv(list.map(item => savedCsvRow(item, isBill)));
    const filename = csvFileName(isBill ? 'bill-clear' : 'saved-calculations');
    const title = isBill ? 'Bill Clear' : 'Saved Calculations';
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
        await share.share({
          title,
          files: [result.uri]
        });
        showAppToast('CSV shared');
        return;
      }
      const blob = new Blob([csv], {
        type: 'text/csv;charset=utf-8'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showAppToast('CSV downloaded');
    } catch (e) {
      const msg = String(e && e.message || '');
      if (!/abort|cancel/i.test(msg)) showAppToast('Could not export CSV');
    } finally {
      if (written) {
        try {
          await fs.deleteFile({
            path: filename,
            directory: 'CACHE'
          });
        } catch (e) {}
      }
    }
  }
  async function confirmVaultReset() {
    const ok = await showConfirmModal('Saved data could not be decrypted. Start fresh and delete the unreadable data? This cannot be undone.', 'Start fresh');
    if (ok) await vaultStartFresh();
  }
  async function confirmEraseAll() {
    const first = await showConfirmModal('Erase all saved calculations, bills, history, results and the encryption key? This cannot be undone.', 'Continue');
    if (!first) return;
    const second = await showConfirmModal('Last chance — every saved item and the key will be permanently deleted.', 'Erase everything');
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
      hint.textContent = appLockEnabled ? 'Also locks when the screen turns off' : 'Turn on App Lock first';
    }
  }
  function clipboardPlugin() {
    const cap = window.Capacitor;
    if (!cap || !cap.Plugins) return null;
    const native = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : cap.platform && cap.platform !== 'web';
    return native ? cap.Plugins.Clipboard || null : null;
  }
  async function copyTextSecurely(text, successMessage) {
    if (!text) return false;
    copiedClipboardText = text;
    clearTimeout(copiedClipboardTimer);
    copiedClipboardTimer = setTimeout(() => {
      clearCopiedClipboard();
    }, CLIPBOARD_CLEAR_MS);
    const plugin = clipboardPlugin();
    try {
      if (plugin && plugin.write) {
        await plugin.write({
          text
        });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard unavailable');
      }
      showAppToast(successMessage || 'Copied to clipboard');
      return true;
    } catch (e) {
      copiedClipboardText = '';
      clearTimeout(copiedClipboardTimer);
      copiedClipboardTimer = null;
      showAppToast('Could not copy to clipboard');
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
        await plugin.clearIfMatches({
          text
        });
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
    const native = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : cap.platform && cap.platform !== 'web';
    return native ? cap.Plugins.BiometricAuthNative || null : null;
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
      if (on && plugin.enable) await plugin.enable();else if (!on && plugin.disable) await plugin.disable();
      return true;
    } catch (e) {
      return false;
    }
  }
  async function togglePrivacyScreen() {
    const row = savedEl('privacy-screen-row');
    if (!row) return;
    const on = row.getAttribute('aria-checked') !== 'true';
    try {
      localStorage.setItem(PRIVACY_KEY, on ? '1' : '0');
    } catch (e) {}
    setToggleRow('privacy-screen-row', on);
    const applied = await applyPrivacyScreen(on);
    if (!applied) {
      showAppToast('Privacy screen needs the Android app');
    } else {
      showAppToast(on ? 'Privacy screen on' : 'Privacy screen off');
    }
  }
  function lockApp() {
    var _savedEl, _savedEl2;
    if (!appLockEnabled) return;
    appLocked = true;
    document.body.classList.add('app-locked');
    (_savedEl = savedEl('app-lock')) === null || _savedEl === void 0 || _savedEl.classList.remove('hidden');
    (_savedEl2 = savedEl('app-lock-disable')) === null || _savedEl2 === void 0 || _savedEl2.classList.add('hidden');
    const savedList = savedEl('saved-list');
    const billList = savedEl('bill-list');
    if (savedList) savedList.innerHTML = '';
    if (billList) billList.innerHTML = '';
    if (elements.historyList) elements.historyList.innerHTML = '';
    clearCopiedClipboard();
    requestAppUnlock();
  }
  function unlockApp() {
    var _savedEl3;
    appLocked = false;
    document.body.classList.remove('app-locked');
    (_savedEl3 = savedEl('app-lock')) === null || _savedEl3 === void 0 || _savedEl3.classList.add('hidden');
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
    try {
      info = await plugin.checkBiometry();
    } catch (e) {
      info = null;
    }
    if (!info || !info.deviceIsSecure) {
      var _savedEl4;
      if (msg) msg.textContent = 'No screen lock is set. Add a PIN, pattern or fingerprint in Android settings, then try again.';
      (_savedEl4 = savedEl('app-lock-disable')) === null || _savedEl4 === void 0 || _savedEl4.classList.remove('hidden');
      return;
    }
    if (msg) msg.textContent = 'Unlock to view your saved data.';
    try {
      await plugin.internalAuthenticate({
        reason: 'Unlock Interest Calculator',
        androidTitle: 'Unlock Interest Calculator',
        androidSubtitle: 'Use your fingerprint, face or screen lock',
        cancelTitle: 'Cancel',
        allowDeviceCredential: true,
        androidBiometryStrength: 1,
        androidConfirmationRequired: false
      });
      unlockApp();
    } catch (e) {
      if (msg) msg.textContent = 'Authentication failed. Tap Unlock to try again.';
    }
  }
  async function toggleAppLock() {
    if (appLockEnabled) {
      const ok = await showConfirmModal('Turn off App Lock? The app will open without fingerprint or PIN.', 'Turn off');
      if (!ok) return;
      appLockEnabled = false;
      try {
        localStorage.setItem(APP_LOCK_KEY, '0');
      } catch (e) {}
      setToggleRow('app-lock-row', false);
      updateAutoLockUi();
      showAppToast('App Lock off');
      return;
    }
    const plugin = appLockPlugin();
    let info = null;
    if (plugin) {
      try {
        info = await plugin.checkBiometry();
      } catch (e) {
        info = null;
      }
    }
    if (!plugin || !info || !info.deviceIsSecure) {
      showAppToast('Set a PIN, pattern or fingerprint first');
      return;
    }
    appLockEnabled = true;
    try {
      localStorage.setItem(APP_LOCK_KEY, '1');
    } catch (e) {}
    setToggleRow('app-lock-row', true);
    updateAutoLockUi();
    showAppToast('App Lock on');
  }
  function initSecurityFeatures() {
    var _savedEl5, _savedEl6, _savedEl7, _savedEl8, _savedEl9, _savedEl0, _savedEl1, _savedEl10, _savedEl11;
    const privacyOn = localStorage.getItem(PRIVACY_KEY) !== '0';
    setToggleRow('privacy-screen-row', privacyOn);
    applyPrivacyScreen(privacyOn);
    (_savedEl5 = savedEl('privacy-screen-row')) === null || _savedEl5 === void 0 || _savedEl5.addEventListener('click', () => {
      playClickSound();
      togglePrivacyScreen();
    });
    appLockEnabled = localStorage.getItem(APP_LOCK_KEY) === '1';
    setToggleRow('app-lock-row', appLockEnabled);
    (_savedEl6 = savedEl('app-lock-row')) === null || _savedEl6 === void 0 || _savedEl6.addEventListener('click', () => {
      playClickSound();
      toggleAppLock();
    });
    (_savedEl7 = savedEl('app-lock-unlock')) === null || _savedEl7 === void 0 || _savedEl7.addEventListener('click', requestAppUnlock);
    (_savedEl8 = savedEl('app-lock-disable')) === null || _savedEl8 === void 0 || _savedEl8.addEventListener('click', () => {
      appLockEnabled = false;
      try {
        localStorage.setItem(APP_LOCK_KEY, '0');
      } catch (e) {}
      setToggleRow('app-lock-row', false);
      updateAutoLockUi();
      unlockApp();
      showAppToast('App Lock off');
    });
    updateAutoLockUi();
    (_savedEl9 = savedEl('auto-lock-select')) === null || _savedEl9 === void 0 || _savedEl9.addEventListener('change', e => {
      const value = Number(e.target.value);
      if (AUTO_LOCK_VALUES.indexOf(value) === -1) return;
      try {
        localStorage.setItem(AUTO_LOCK_KEY, String(value));
      } catch (err) {}
      showAppToast(value === 0 ? 'App will lock immediately when hidden' : `Auto-lock after ${value === 30000 ? '30 seconds' : value === 60000 ? '1 minute' : '5 minutes'}`);
    });
    (_savedEl0 = savedEl('open-export-page')) === null || _savedEl0 === void 0 || _savedEl0.addEventListener('click', () => {
      playClickSound();
      updateExportPage();
      openSavedPage('export-page');
    });
    (_savedEl1 = savedEl('export-saved-btn')) === null || _savedEl1 === void 0 || _savedEl1.addEventListener('click', () => exportSavedCsv('saved'));
    (_savedEl10 = savedEl('export-bill-btn')) === null || _savedEl10 === void 0 || _savedEl10.addEventListener('click', () => exportSavedCsv('bill'));
    (_savedEl11 = savedEl('open-erase-data')) === null || _savedEl11 === void 0 || _savedEl11.addEventListener('click', confirmEraseAll);
    document.querySelectorAll('.saved-page').forEach(page => {
      page.addEventListener('click', e => {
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
      if (appLockEnabled && !appLocked && Date.now() >= appLockGraceUntil && (appScreenOff || appHiddenAt && elapsed >= timeout)) {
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
    picker.innerHTML = SAVED_TAGS.map(([name, icon]) => `<button type="button" class="saved-tag${savedSelectedTags.has(name) ? ' on' : ''}" data-saved-tag="${escapeHtml(name)}"><i class="bi ${icon}"></i>${escapeHtml(name)}</button>`).join('');
  }
  function renderSavedFolderOptions() {
    const list = savedEl('saved-folder-list');
    if (!list) return;
    list.innerHTML = savedKnownFolders().map(folder => `<option value="${escapeHtml(folder)}"></option>`).join('');
  }
  function renderSavedFilterPanels() {
    const activeCount = savedFilterTags.size + savedFilterFolders.size;
    const clearChip = activeCount ? '<button type="button" class="saved-tag saved-tag-clear" data-saved-filter-clear aria-label="Clear all filters"><i class="bi bi-x-circle"></i>Clear</button>' : '';
    const tagHtml = SAVED_TAGS.map(([name, icon]) => {
      const on = savedFilterTags.has(name);
      return `<button type="button" class="saved-tag${on ? ' on' : ''}" data-saved-filter="${escapeHtml(name)}" aria-pressed="${on ? 'true' : 'false'}"><i class="bi ${icon}"></i>${escapeHtml(name)}</button>`;
    }).join('');
    const folders = savedKnownFolders();
    const folderHtml = folders.length ? '<span class="saved-fpanel-label">Folders</span>' + folders.map(folder => {
      const on = savedFilterFolders.has(folder);
      return `<button type="button" class="saved-tag${on ? ' on' : ''}" data-saved-folder-filter="${escapeHtml(folder)}" aria-pressed="${on ? 'true' : 'false'}"><i class="bi bi-folder-fill"></i>${escapeHtml(folder)}</button>`;
    }).join('') : '';
    const html = clearChip + '<span class="saved-fpanel-label">Tags</span>' + tagHtml + folderHtml;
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
      const baseLabel = id === 'bill-filter-toggle' ? 'Filter bills by tag or folder' : 'Filter by tag or folder';
      btn.setAttribute('aria-label', activeCount ? `${baseLabel} (${activeCount} selected)` : baseLabel);
    });
  }

  // ---------- pages ----------

  function isSavedPageOpen() {
    return Array.prototype.some.call(document.querySelectorAll('.saved-page'), p => !p.classList.contains('hidden'));
  }
  function syncSavedBodyLock() {
    const sheetOpen = !!(savedEl('saved-sheet-overlay') && !savedEl('saved-sheet-overlay').classList.contains('hidden'));
    document.body.classList.toggle('saved-locked', isSavedPageOpen() || sheetOpen);
  }
  function openSavedPage(pageId) {
    var _savedEl12;
    const previous = activeSavedPageId();
    if (previous && previous !== pageId && savedSelectMode) {
      savedSelectMode = false;
      savedSelection.clear();
    }
    if (savedPageStack[savedPageStack.length - 1] !== pageId) savedPageStack.push(pageId);
    document.querySelectorAll('.saved-page').forEach(p => p.classList.add('hidden'));
    const page = savedEl(pageId);
    if (page) page.classList.remove('hidden');
    (_savedEl12 = savedEl('settings-panel')) === null || _savedEl12 === void 0 || _savedEl12.classList.add('hidden');
    renderSavedLists();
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
      ['backup-password', 'backup-password-confirm', 'restore-password'].forEach(id => {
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
    var _savedEl13;
    const isEdit = mode === 'edit';
    savedForm = {
      mode,
      item: isEdit ? item : null,
      snapshot: isEdit ? null : {
        expr: item.expr,
        result: item.result
      }
    };
    savedSelectedTags = new Set(isEdit ? item.tags || [] : []);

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
    if (titleEl) titleEl.textContent = isEdit ? 'Edit Calculation' : 'Save Calculation';
    if (preview) preview.classList.toggle('hidden', isEdit);
    if (exprField) exprField.classList.toggle('hidden', !isEdit);
    if (note) note.classList.toggle('hidden', isEdit);
    if (titleField) titleField.classList.remove('bad');
    if (titleInput) titleInput.value = isEdit ? item.title || '' : '';
    if (exprInput) exprInput.value = isEdit ? item.expr || '' : savedForm.snapshot.expr || '';
    if (descInput) descInput.value = isEdit ? item.desc || '' : '';
    if (reminderInput) reminderInput.value = isEdit ? item.reminder || '' : '';
    if (folderInput) {
      folderInput.value = isEdit ? item.folder || '' : savedFilterFolders.size === 1 ? [...savedFilterFolders][0] : '';
    }
    if (partyInput) partyInput.value = isEdit ? item.party || '' : '';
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
        foot.innerHTML = `<button type="button" class="saved-btn danger" id="saved-delete-btn">Delete</button>` + `<button type="button" class="saved-btn soft saved-icon-btn" id="saved-dup-btn" aria-label="Duplicate" title="Duplicate"><i class="bi bi-files"></i></button>` + `<button type="button" class="saved-btn green" id="saved-toggle-btn">${isBill ? 'Move to Saved' : 'Bill Clear'}</button>` + `<button type="button" class="saved-btn primary" id="saved-update-btn">Update</button>`;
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
        foot.innerHTML = `<button type="button" class="saved-btn soft" id="saved-cancel-btn">Cancel</button>` + `<button type="button" class="saved-btn primary grow" id="saved-save-btn"><i class="bi bi-shield-lock-fill"></i>Save Securely</button>`;
        const cancelBtn = savedEl('saved-cancel-btn');
        const saveBtn = savedEl('saved-save-btn');
        if (cancelBtn) cancelBtn.onclick = closeSavedSheet;
        if (saveBtn) saveBtn.onclick = () => commitSavedSheet(false);
      }
    }
    (_savedEl13 = savedEl('saved-sheet-overlay')) === null || _savedEl13 === void 0 || _savedEl13.classList.remove('hidden');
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
    var _savedEl14;
    const active = document.activeElement;
    if (active && active.closest && active.closest('#saved-sheet-overlay')) active.blur();
    (_savedEl14 = savedEl('saved-sheet-overlay')) === null || _savedEl14 === void 0 || _savedEl14.classList.add('hidden');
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
      live.textContent = 'Enter an expression';
    } else {
      try {
        const value = evaluateExpression(raw);
        live.classList.remove('bad');
        live.textContent = '= ' + formatNumber(value);
        ok = true;
      } catch (err) {
        live.classList.add('bad');
        live.textContent = /divide by zero/i.test(err.message) ? 'Cannot divide by zero' : 'Invalid expression';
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
      void field.offsetWidth; // restart the shake animation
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
    var _savedEl15, _savedEl16;
    if (!savedForm) return;
    if (vaultReadOnly) {
      showAppToast('Saved data is locked — start fresh first');
      return;
    }
    if (!validateSavedTitle()) return;
    const title = savedEl('saved-title-input').value.trim();
    const desc = savedEl('saved-desc-input').value.trim();
    const reminder = savedEl('saved-reminder-input').value || '';
    const tags = [...savedSelectedTags];
    const folder = (((_savedEl15 = savedEl('saved-folder-input')) === null || _savedEl15 === void 0 ? void 0 : _savedEl15.value) || '').trim();
    const party = (((_savedEl16 = savedEl('saved-party-input')) === null || _savedEl16 === void 0 ? void 0 : _savedEl16.value) || '').trim();
    if (savedForm.mode === 'save') {
      const snapshot = savedForm.snapshot || {};
      let result = Number(snapshot.result);
      if (!Number.isFinite(result)) {
        try {
          result = evaluateExpression(snapshot.expr);
        } catch (e) {
          return;
        }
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
        showAppToast('Could not save securely');
        return;
      }
      closeSavedSheet();
      renderSavedLists();
      savedPillSuppressed = true;
      hideSavePill();
      showAppToast('Saved securely');
      syncSavedNotification(item);
      return;
    }
    const item = savedForm.item;
    if (!item) {
      closeSavedSheet();
      return;
    }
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
      title,
      expr,
      result,
      desc,
      reminder,
      tags,
      folder,
      party,
      updatedAt: Date.now()
    });
    if (toggleBill) {
      item.clearedAt = item.clearedAt == null ? Date.now() : null;
    }
    const saved = await persistSavedNow();
    if (!saved) {
      Object.assign(item, before);
      showAppToast('Could not save securely');
      return;
    }
    closeSavedSheet();
    renderSavedLists();
    if (toggleBill) {
      showAppToast(item.clearedAt != null ? 'Moved to Bill Clear' : 'Moved to Saved Calculations');
    } else {
      showAppToast('Updated');
    }
    syncSavedNotification(item);
  }
  function confirmDeleteSaved(item) {
    showConfirmModal('Delete this calculation? You can undo right after deleting.').then(confirmed => {
      if (!confirmed) return;
      const index = savedItems.indexOf(item);
      if (index === -1) return;
      savedItems.splice(index, 1);
      if (savedForm && savedForm.item === item) closeSavedSheet();
      cancelSavedNotification(item);
      scheduleSavedPersist();
      renderSavedLists();
      showAppToast('Deleted', 'Undo', () => {
        if (savedItems.indexOf(item) !== -1) return;
        const restoreAt = Math.min(index, savedItems.length);
        savedItems.splice(restoreAt, 0, item);
        scheduleSavedPersist();
        renderSavedLists();
        showAppToast('Restored');
        syncSavedNotification(item);
      });
    });
  }
  function moveSavedBackToSaved(item) {
    item.clearedAt = null;
    item.updatedAt = Date.now();
    scheduleSavedPersist();
    renderSavedLists();
    showAppToast('Moved back to Saved Calculations');
    syncSavedNotification(item);
  }
  async function toggleSavedPin(item) {
    const next = item.pinned !== true;
    item.pinned = next;
    item.updatedAt = Date.now();
    const saved = await persistSavedNow();
    if (!saved) {
      item.pinned = !next;
      showAppToast('Could not save securely');
      return;
    }
    renderSavedLists();
    showAppToast(next ? 'Pinned to top' : 'Unpinned');
  }
  async function duplicateSavedItem(item) {
    if (vaultReadOnly) {
      showAppToast('Saved data is locked — start fresh first');
      return;
    }
    const copy = normalizeSavedItem({
      id: nextSavedId(),
      title: `${item.title || 'Calculation'} (copy)`.slice(0, 80),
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
      showAppToast('Could not save securely');
      return;
    }
    closeSavedSheet();
    renderSavedLists();
    showAppToast('Duplicated', 'Undo', async () => {
      const index = savedItems.indexOf(copy);
      if (index === -1) return;
      savedItems.splice(index, 1);
      await persistSavedNow();
      renderSavedLists();
      showAppToast('Undone');
    });
  }
  function onSavedAction(action, item) {
    if (action === 'edit') openSavedSheet('edit', item);else if (action === 'del') confirmDeleteSaved(item);else if (action === 'back') moveSavedBackToSaved(item);else if (action === 'share') shareSavedItem(item);else if (action === 'pin') toggleSavedPin(item);else if (action === 'dup') duplicateSavedItem(item);
  }

  // ---------- save pill ----------

  function refreshSavePill(isFinal, value) {
    const pill = savedEl('save-calc-pill');
    if (!pill) return;
    const expr = (calcState.expression || '').trim();
    const valid = isFinal && !savedPillSuppressed && expr !== '' && typeof value === 'number' && Number.isFinite(value);
    pill.classList.toggle('show', valid);
  }
  function hideSavePill() {
    var _savedEl17;
    (_savedEl17 = savedEl('save-calc-pill')) === null || _savedEl17 === void 0 || _savedEl17.classList.remove('show');
  }

  // ---------- keyboard / native back ----------

  function handleSavedEscape() {
    const modal = savedEl('custom-modal-overlay');
    if (modal && !modal.classList.contains('hidden')) {
      var _savedEl18;
      (_savedEl18 = savedEl('modal-cancel')) === null || _savedEl18 === void 0 || _savedEl18.click();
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
    const modal = savedEl('custom-modal-overlay');
    const panel = savedEl('settings-panel');
    return sheet && !sheet.classList.contains('hidden') || isSavedPageOpen() || modal && !modal.classList.contains('hidden') || panel && !panel.classList.contains('hidden');
  }
  function initSavedBackButton() {
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!capApp || !capApp.addListener) return;
    capApp.addListener('backButton', info => {
      const modal = savedEl('custom-modal-overlay');
      if (modal && !modal.classList.contains('hidden')) {
        var _savedEl19;
        (_savedEl19 = savedEl('modal-cancel')) === null || _savedEl19 === void 0 || _savedEl19.click();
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
      if (info && info.canGoBack) window.history.back();else if (capApp.exitApp) capApp.exitApp();
    });
  }

  // ---------- wiring ----------

  function initSavedFeature() {
    var _savedEl20, _savedEl21, _savedEl23, _savedEl24, _savedEl25, _savedEl27, _savedEl28, _savedEl29, _savedEl31, _savedEl32, _savedEl33;
    renderSavedTagPicker();
    renderSavedFilterPanels();
    renderSavedLists();

    // Settings rows
    (_savedEl20 = savedEl('open-saved-page')) === null || _savedEl20 === void 0 || _savedEl20.addEventListener('click', () => {
      playClickSound();
      openSavedPage('saved-page');
    });
    (_savedEl21 = savedEl('open-bill-page')) === null || _savedEl21 === void 0 || _savedEl21.addEventListener('click', () => {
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
        try {
          localStorage.setItem('ic_saved_sort', value);
        } catch (e) {}
        renderSavedLists();
      });
    });

    // Bulk selection
    ['saved-select-toggle', 'bill-select-toggle'].forEach(id => {
      var _savedEl22;
      (_savedEl22 = savedEl(id)) === null || _savedEl22 === void 0 || _savedEl22.addEventListener('click', () => {
        playClickSound();
        toggleSavedSelectMode();
      });
    });
    (_savedEl23 = savedEl('saved-bulk-all')) === null || _savedEl23 === void 0 || _savedEl23.addEventListener('click', selectAllVisibleSaved);
    (_savedEl24 = savedEl('saved-bulk-close')) === null || _savedEl24 === void 0 || _savedEl24.addEventListener('click', () => toggleSavedSelectMode(false));
    (_savedEl25 = savedEl('saved-bulk-actions')) === null || _savedEl25 === void 0 || _savedEl25.addEventListener('click', e => {
      const btn = e.target.closest('[data-bulk]');
      if (!btn || btn.disabled) return;
      runSavedBulkAction(btn.dataset.bulk);
    });

    // Tag / folder filter panels (Saved + Bill Clear)
    [['saved-filter-toggle', 'saved-filter-panel'], ['bill-filter-toggle', 'bill-filter-panel']].forEach(pair => {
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
      panel.addEventListener('click', e => {
        if (e.target.closest('[data-saved-filter-clear]')) {
          clearSavedFilters();
          return;
        }
        const chip = e.target.closest('[data-saved-filter]');
        if (chip) {
          const tag = chip.dataset.savedFilter;
          if (savedFilterTags.has(tag)) savedFilterTags.delete(tag);else savedFilterTags.add(tag);
          renderSavedFilterPanels();
          renderSavedLists();
          return;
        }
        const folderChip = e.target.closest('[data-saved-folder-filter]');
        if (folderChip) {
          const folder = folderChip.dataset.savedFolderFilter;
          if (savedFilterFolders.has(folder)) savedFilterFolders.delete(folder);else savedFilterFolders.add(folder);
          renderSavedFilterPanels();
          renderSavedLists();
        }
      });
    });

    // Saved / bill list actions (event delegation)
    ['saved-list', 'bill-list'].forEach(listId => {
      var _savedEl26;
      (_savedEl26 = savedEl(listId)) === null || _savedEl26 === void 0 || _savedEl26.addEventListener('click', e => {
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
    (_savedEl27 = savedEl('saved-sheet-close')) === null || _savedEl27 === void 0 || _savedEl27.addEventListener('click', closeSavedSheet);
    (_savedEl28 = savedEl('saved-sheet-overlay')) === null || _savedEl28 === void 0 || _savedEl28.addEventListener('click', e => {
      if (e.target === savedEl('saved-sheet-overlay')) closeSavedSheet();
    });

    // Title error clears as soon as the user types
    (_savedEl29 = savedEl('saved-title-input')) === null || _savedEl29 === void 0 || _savedEl29.addEventListener('input', () => {
      var _savedEl30;
      (_savedEl30 = savedEl('saved-title-field')) === null || _savedEl30 === void 0 || _savedEl30.classList.remove('bad');
    });

    // Expression: keep only the characters the evaluator understands
    (_savedEl31 = savedEl('saved-expr-input')) === null || _savedEl31 === void 0 || _savedEl31.addEventListener('input', e => {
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
    (_savedEl32 = savedEl('saved-tag-picker')) === null || _savedEl32 === void 0 || _savedEl32.addEventListener('click', e => {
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
    (_savedEl33 = savedEl('save-calc-pill')) === null || _savedEl33 === void 0 || _savedEl33.addEventListener('click', () => {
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
      openSavedSheet('save', {
        expr: calcState.expression,
        result
      });
    });

    // Escape (works on every tab, unlike the calculator hotkeys)
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (handleSavedEscape()) {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    // Flush encrypted writes when the app is backgrounded
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushSavedPersist();
    });
    window.addEventListener('pagehide', flushSavedPersist);
    initSavedBackButton();
    loadSavedItems().then(() => {
      maybeShowBackupReminder();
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
  const BACKUP_MAX_HISTORY = 500;
  const BACKUP_MAX_HISTORY_KEPT = 50;
  const BACKUP_RESULT_KEYS = ['currentResult', 'currentEmiResult', 'currentSettlementResult', 'currentRevSettlementResult', 'currentSplitResult', 'currentDiscountResult'];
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
    return savedItems.length > 0 || appState.history && appState.history.length > 0;
  }
  function backupDue() {
    if (!backupHasData() || vaultReadOnly) return false;
    if (backupSnoozed()) return false;
    const last = backupLastAt();
    return !last || Date.now() - last >= BACKUP_REMINDER_MS;
  }
  function backupStatusLabel() {
    const last = backupLastAt();
    return last ? `Last backup: ${savedFormatDateTime(last)}` : 'Never backed up';
  }
  function updateBackupReminder() {
    const due = backupDue();
    document.querySelectorAll('[data-backup-reminder]').forEach(el => {
      el.classList.toggle('hidden', !due);
    });
    const settings = savedEl('backup-settings-status');
    if (settings) settings.textContent = backupStatusLabel();
    const status = savedEl('backup-status');
    if (status) {
      if (vaultReadOnly) {
        status.classList.add('warn');
        status.innerHTML = `<i class="bi bi-shield-exclamation"></i>` + `<div><b>Saved data is locked</b>` + `<small>Start fresh, then restore your encrypted backup.</small></div>` + `<button type="button" class="backup-status-reset" data-vault-reset>Start fresh</button>`;
      } else {
        const last = backupLastAt();
        const total = savedItems.length;
        status.classList.toggle('warn', !last);
        status.innerHTML = `<i class="bi ${last ? 'bi-shield-check' : 'bi-shield-exclamation'}"></i>` + `<div><b>${last ? escapeHtml(backupStatusLabel()) : 'No backup yet'}</b>` + `<small>${total ? `${total} item${total === 1 ? '' : 's'} stored only on this phone` : 'Nothing saved yet'}</small></div>`;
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
      restoreBtn.disabled = backupBusy || vaultReadOnly || !backupRestoreText || !password || password.value.length === 0;
    }
    if (label) {
      label.textContent = backupRestoreName ? backupRestoreName : backupRestoreText ? 'Backup file ready' : 'From Files or Google Drive';
    }
  }
  function setBackupBusy(busy, action) {
    backupBusy = busy;
    const createBtn = savedEl('backup-create-btn');
    const restoreBtn = savedEl('backup-restore-btn');
    if (createBtn) {
      createBtn.innerHTML = busy && action === 'create' ? '<i class="bi bi-hourglass-split"></i> Encrypting…' : '<i class="bi bi-shield-lock-fill"></i> Create encrypted backup';
    }
    if (restoreBtn) {
      restoreBtn.innerHTML = busy && action === 'restore' ? '<i class="bi bi-hourglass-split"></i> Decrypting…' : '<i class="bi bi-arrow-counterclockwise"></i> Restore backup';
    }
    updateBackupPage();
  }
  function buildBackupPayload() {
    return {
      app: 'interest-calculator',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        saved: savedItems.map(item => _objectSpread({}, item)),
        history: (appState.history || []).map(entry => _objectSpread({}, entry)),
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
    const pad = n => String(n).padStart(2, '0');
    return `interest-calculator-backup_${d.getFullYear()}-${pad(d.getMonth() + 1)}-` + `${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.icbackup`;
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
      showAppToast('This backup needs a newer app version');
    } else if (code === 'INVALID_FORMAT' || code === 'INVALID_PAYLOAD') {
      showAppToast('Not a valid .icbackup file');
    } else if (code === 'WRONG_PASSWORD_OR_CORRUPT') {
      showAppToast('Wrong password or damaged backup');
    } else {
      showAppToast(error && error.message || 'Could not read backup');
    }
  }
  async function createBackup() {
    if (backupBusy) return;
    if (vaultReadOnly) {
      showAppToast('Saved data is locked — start fresh first');
      return;
    }
    const crypto = backupCrypto();
    if (!crypto) {
      showAppToast('Encryption is not available on this device');
      return;
    }
    if (!backupHasData()) {
      showAppToast('Nothing to back up yet');
      return;
    }
    const passwordEl = savedEl('backup-password');
    const confirmEl = savedEl('backup-password-confirm');
    const password = passwordEl ? passwordEl.value : '';
    const confirm = confirmEl ? confirmEl.value : '';
    if (password.length < crypto.MIN_PASSWORD_LENGTH) {
      showAppToast(`Use at least ${crypto.MIN_PASSWORD_LENGTH} characters`);
      passwordEl === null || passwordEl === void 0 || passwordEl.focus();
      return;
    }
    if (password !== confirm) {
      showAppToast('Passwords do not match');
      confirmEl === null || confirmEl === void 0 || confirmEl.focus();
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
        await share.share({
          title: 'Interest Calculator backup',
          files: [result.uri]
        });
      } else {
        const blob = new Blob([fileText], {
          type: 'application/octet-stream'
        });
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
      showAppToast('Encrypted backup created');
    } catch (e) {
      const msg = String(e && e.message || '');
      if (!/abort|cancel/i.test(msg)) {
        showAppToast(e && e.code === 'NO_CRYPTO' ? 'Encryption is not available on this device' : e && e.code === 'BACKUP_TOO_LARGE' ? 'Too much data for one backup file' : 'Could not create backup');
      }
    } finally {
      if (written && filename) {
        const cap = window.Capacitor;
        const fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        if (fs && fs.deleteFile) {
          try {
            await fs.deleteFile({
              path: filename,
              directory: 'CACHE'
            });
          } catch (e) {}
        }
      }
      setBackupBusy(false);
    }
  }
  function readBackupFile(file) {
    if (!file) return;
    const crypto = backupCrypto();
    if (!crypto) {
      showAppToast('Encryption is not available on this device');
      return;
    }
    if (file.size > BACKUP_MAX_FILE_BYTES) {
      showAppToast('Backup file is too large');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      var _savedEl34;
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
      showAppToast('Backup file ready');
      (_savedEl34 = savedEl('restore-password')) === null || _savedEl34 === void 0 || _savedEl34.focus();
    };
    reader.onerror = () => showAppToast('Could not read backup file');
    reader.readAsText(file);
  }
  function backupFingerprint(item) {
    return [item.title, item.expr, item.result, item.savedAt, item.clearedAt].join('|');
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
    imported.forEach(raw => {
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
    BACKUP_RESULT_KEYS.forEach(key => {
      if (raw[key] && typeof raw[key] === 'object') out[key] = raw[key];
    });
    return Object.keys(out).length ? out : null;
  }
  function backupMergeResults(existing, imported) {
    const base = existing && typeof existing === 'object' ? _objectSpread({}, existing) : {};
    const add = backupResults(imported);
    if (add) {
      Object.keys(add).forEach(key => {
        if (!base[key]) base[key] = add[key];
      });
    }
    return Object.keys(base).length ? base : null;
  }
  function applyBackupSettings(raw) {
    if (!raw || typeof raw !== 'object') return;
    if (['small', 'medium', 'large'].indexOf(raw.fontSize) !== -1) {
      try {
        applyFontSize(raw.fontSize);
      } catch (e) {}
    }
    if (typeof raw.soundEnabled === 'boolean') {
      appState.soundEnabled = raw.soundEnabled;
      try {
        localStorage.setItem('soundEnabled', String(raw.soundEnabled));
      } catch (e) {}
      try {
        fsMirror('soundEnabled');
      } catch (e) {}
      updateSoundIcon();
    }
    if (typeof raw.autoLockMs === 'number' && AUTO_LOCK_VALUES.indexOf(raw.autoLockMs) !== -1) {
      try {
        localStorage.setItem(AUTO_LOCK_KEY, String(raw.autoLockMs));
      } catch (e) {}
      updateAutoLockUi();
    }
    if (SAVED_SORT_OPTIONS.indexOf(raw.savedSortMode) !== -1) {
      savedSortMode = raw.savedSortMode;
      try {
        localStorage.setItem('ic_saved_sort', savedSortMode);
      } catch (e) {}
      syncSavedSortSelects();
    }
  }
  async function restoreBackup() {
    if (backupBusy) return;
    if (!backupRestoreText) {
      showAppToast('Choose a backup file first');
      return;
    }
    if (vaultReadOnly) {
      showAppToast('Saved data is locked — start fresh first');
      return;
    }
    const crypto = backupCrypto();
    if (!crypto) {
      showAppToast('Encryption is not available on this device');
      return;
    }
    const passwordEl = savedEl('restore-password');
    const password = passwordEl ? passwordEl.value : '';
    if (!password) {
      showAppToast('Enter the backup password');
      passwordEl === null || passwordEl === void 0 || passwordEl.focus();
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
    try {
      if (!payload || payload.app !== 'interest-calculator' || !payload.data || typeof payload.data !== 'object') {
        throw Object.assign(new Error('Backup content is invalid'), {
          code: 'INVALID_PAYLOAD'
        });
      }
      const rawSaved = Array.isArray(payload.data.saved) ? payload.data.saved.slice(0, BACKUP_MAX_SAVED) : [];
      const imported = backupUniqueSaved(rawSaved);
      const importedHistory = backupHistory(payload.data.history);
      const importedResults = backupResults(payload.data.results);
      const savedCount = imported.filter(item => item.clearedAt == null).length;
      const billCount = imported.length - savedCount;
      const historyCount = importedHistory.length;
      if (!imported.length && !importedHistory.length) {
        showAppToast('This backup has no saved calculations or history');
        setBackupBusy(false);
        return;
      }
      const parts = [];
      if (savedCount) parts.push(`${savedCount} saved calculation${savedCount === 1 ? '' : 's'}`);
      if (billCount) parts.push(`${billCount} cleared bill${billCount === 1 ? '' : 's'}`);
      if (historyCount) parts.push(`${historyCount} history entr${historyCount === 1 ? 'y' : 'ies'}`);
      const message = mode === 'replace' ? `Replace all data on this phone with ${parts.join(', ')}? This cannot be undone.` : `Add ${parts.join(', ')} to this phone? Existing items are kept.`;
      const confirmed = await showConfirmModal(message, mode === 'replace' ? 'Replace' : 'Merge');
      if (!confirmed) {
        setBackupBusy(false);
        return;
      }
      beforeSaved = savedItems.slice();
      beforeHistory = appState.history.slice();
      beforeResults = vaultResults ? JSON.parse(JSON.stringify(vaultResults)) : null;
      let nextSaved;
      let nextHistory;
      let nextResults;
      if (mode === 'replace') {
        nextSaved = imported;
        nextHistory = importedHistory;
        nextResults = importedResults;
      } else {
        nextSaved = backupMergeSaved(beforeSaved, imported);
        nextHistory = backupHistory(beforeHistory.concat(importedHistory));
        nextResults = backupMergeResults(beforeResults, importedResults);
      }
      savedItems = nextSaved;
      appState.history = nextHistory;
      vaultResults = nextResults;
      const writes = await Promise.all([vaultSetNow('saved', savedItems), vaultSetNow('history', appState.history), vaultSetNow('results', vaultResults || {})]);
      if (writes.some(ok => !ok)) throw new Error('Could not write restored data');
      try {
        applyBackupSettings(payload.data.settings);
      } catch (e) {}
      savedSelectMode = false;
      savedSelection.clear();
      savedFilterTags.clear();
      savedFilterFolders.clear();
      savedFilterQuery = '';
      savedSearchInputs().forEach(input => {
        input.value = '';
      });
      backupRestoreText = '';
      backupRestoreName = '';
      if (passwordEl) passwordEl.value = '';
      const fileInput = savedEl('backup-file-input');
      if (fileInput) fileInput.value = '';
      renderSavedLists();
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
      showAppToast(`Restored ${nextSaved.length} item${nextSaved.length === 1 ? '' : 's'}`);
    } catch (e) {
      if (beforeSaved) {
        savedItems = beforeSaved;
        appState.history = beforeHistory;
        vaultResults = beforeResults;
        try {
          await Promise.all([vaultSetNow('saved', savedItems), vaultSetNow('history', appState.history), vaultSetNow('results', vaultResults || {})]);
        } catch (ignored) {}
        renderSavedLists();
        renderHistory();
        if (vaultResults) restoreResultsFromStorage(vaultResults);
      }
      showAppToast(e && e.message || 'Could not restore backup');
    } finally {
      setBackupBusy(false);
    }
  }
  function maybeShowBackupReminder() {
    if (backupReminderShown || appLocked || !backupDue()) return;
    backupReminderShown = true;
    showAppToast('Your data is only on this phone — back it up', 'Back up', () => {
      openSavedPage('backup-page');
    });
  }
  function initBackupFeature() {
    var _savedEl35, _savedEl36, _savedEl37, _savedEl39, _savedEl40, _savedEl41, _savedEl42, _savedEl43;
    (_savedEl35 = savedEl('open-backup-page')) === null || _savedEl35 === void 0 || _savedEl35.addEventListener('click', () => {
      playClickSound();
      updateBackupPage();
      openSavedPage('backup-page');
    });
    (_savedEl36 = savedEl('backup-create-btn')) === null || _savedEl36 === void 0 || _savedEl36.addEventListener('click', createBackup);
    (_savedEl37 = savedEl('backup-pick-btn')) === null || _savedEl37 === void 0 || _savedEl37.addEventListener('click', () => {
      var _savedEl38;
      (_savedEl38 = savedEl('backup-file-input')) === null || _savedEl38 === void 0 || _savedEl38.click();
    });
    (_savedEl39 = savedEl('backup-file-input')) === null || _savedEl39 === void 0 || _savedEl39.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      readBackupFile(file);
    });
    (_savedEl40 = savedEl('backup-password')) === null || _savedEl40 === void 0 || _savedEl40.addEventListener('input', updateBackupPage);
    (_savedEl41 = savedEl('backup-password-confirm')) === null || _savedEl41 === void 0 || _savedEl41.addEventListener('input', updateBackupPage);
    (_savedEl42 = savedEl('restore-password')) === null || _savedEl42 === void 0 || _savedEl42.addEventListener('input', updateBackupPage);
    (_savedEl43 = savedEl('backup-restore-btn')) === null || _savedEl43 === void 0 || _savedEl43.addEventListener('click', restoreBackup);
    document.querySelectorAll('input[name="restore-mode"]').forEach(radio => {
      radio.addEventListener('change', updateBackupPage);
    });
    document.addEventListener('click', e => {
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
        showAppToast('Backup reminder paused for 7 days');
      }
    });
    updateBackupPage();
  }
  initSecurityFeatures();
  initSavedFeature();
  initBackupFeature();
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
    const H = Math.max(window.innerHeight, window.screen.height * 0.9 | 0);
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
    const cx = W / 2,
      cy = H * 0.48,
      U = W * 0.47,
      col = a => `rgba(200,120,45,${Math.min(1, a * 1.6)})`;
    const rose = (px, py, Rr, r, n, a, lw = 0.6) => {
      x.strokeStyle = col(a);
      x.lineWidth = lw;
      const k = Rr - r;
      for (let i = 0; i < n; i++) {
        const t = i / n * 6.2832;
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
      const t = i / N * 6.2832,
        rr = U * 0.93;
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
        x.rotate(i / n * 6.2832);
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
    const m = 9,
      n = 26;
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
  try {
    drawBg();
  } catch (e) {}
  let _bgW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== _bgW) {
      _bgW = window.innerWidth;
      try {
        drawBg();
      } catch (e) {}
    }
  });
});
