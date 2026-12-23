/*
 * Pure expense-tracker domain logic for the interest calculator.
 *
 * Kept as a small UMD module so the Android WebView (including Chrome 58 /
 * Android 8) and the Node test suite share the same money, date, validation,
 * summary, filter, CSV and backup rules.
 *
 * No DOM, IndexedDB, Capacitor or scripts.js privates here.
 * No optional chaining or nullish coalescing: this file is loaded without
 * Babel, so it stays ES5-safe.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICExpensesCore = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------

    var VERSION = 1;
    var STORE_GENERATION_MARKER = '__icExpenseStoreGeneration';

    var TYPES = ['expense', 'income', 'transfer', 'refund', 'reversal'];
    var STATUSES = [
        'completed', 'pending', 'failed', 'cancelled',
        'refunded', 'partially_refunded', 'needs_review'
    ];
    // An original expense keeps counting after a partial/full refund; the
    // linked refund record subtracts the returned amount. Cancelled/failed
    // records never count.
    var SPEND_STATUSES = ['completed', 'partially_refunded', 'refunded'];
    var REFUND_TYPES = ['refund', 'reversal'];
    var SOURCES = ['manual', 'ocr', 'import', 'recurring'];
    var PAYMENT_APPS = [
        'phonepe', 'gpay', 'paytm', 'bhim', 'amazonpay',
        'bankapp', 'cred', 'other', 'unknown'
    ];
    var PAYMENT_METHODS = [
        'upi', 'cash', 'card', 'bank_transfer', 'wallet', 'cheque', 'other', 'unknown'
    ];
    var ACCOUNT_TYPES = ['cash', 'bank', 'upi', 'wallet', 'credit_card', 'savings', 'other'];
    var TRANSFER_DIRECTIONS = ['out', 'in'];
    var DRAFT_STATUSES = ['review', 'failed', 'saved', 'discarded'];
    var CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'missing'];

    var MAX_AMOUNT_MINOR = 10000000000;      // Rs. 10 crore, in paise
    var LARGE_AMOUNT_MINOR = 100000000;      // Rs. 10,00,000 warning threshold
    var MAX_TRANSACTIONS = 50000;
    var BACKUP_SCHEMA_VERSION = 1;
    var BACKUP_MAX_EXPENSES = 20000;

    var BUDGET_PERIOD_TYPES = ['monthly', 'weekly', 'custom'];
    var BUDGET_THRESHOLDS = [50, 75, 90, 100];
    var BUDGET_NAME_LIMIT = 60;
    var BUDGET_MAX_DAYS = 366;
    var BUDGET_MAX_BUDGETS = 100;

    var RECURRING_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly', 'custom'];
    var RECURRING_TYPES = ['expense', 'income'];
    var RECURRING_NAME_LIMIT = 60;
    var RECURRING_MAX_RULES = 100;
    var RECURRING_MAX_INTERVAL = 365;
    var RECURRING_MAX_REMINDER_DAYS = 30;

    var PEOPLE_MAX_PEOPLE = 100;
    var PERSON_NAME_LIMIT = 80;
    var PERSON_PHONE_LIMIT = 24;
    var PERSON_NOTES_LIMIT = 300;
    var PERSON_PARTY_KEY_LIMIT = 120;

    var SPLIT_MODES = ['equal', 'custom', 'percentage'];
    var SPLIT_MAX_PARTICIPANTS = 20;
    var SPLIT_NAME_LIMIT = 40;

    var LIMITS = {
        notes: 500,
        merchant: 120,
        reference: 40,
        person: 80,
        tags: 10,
        tag: 24,
        categoryName: 60,
        accountName: 60,
        id: 80
    };

    var EXPENSE_CSV_COLUMNS = [
        'id', 'date', 'time', 'type', 'status',
        'amount', 'amount_minor', 'currency',
        'category', 'category_id', 'account', 'account_id', 'transfer_account',
        'merchant', 'person', 'payment_app', 'payment_method', 'reference',
        'notes', 'tags', 'source', 'is_verified',
        'created_at', 'updated_at', 'deleted_at', 'attachment'
    ];

    var EXPENSE_CSV_NUMERIC_COLUMNS = ['amount_minor'];

    // ---------------------------------------------------------------------
    // Generic helpers
    // ---------------------------------------------------------------------

    function isPlainObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function hasOwn(object, key) {
        return Object.prototype.hasOwnProperty.call(object, key);
    }

    function extend(target, source) {
        var out = target || {};
        if (!source) return out;
        for (var key in source) {
            if (hasOwn(source, key)) out[key] = source[key];
        }
        return out;
    }

    function plainClone(value) {
        if (value == null) return value;
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (e) {
            return null;
        }
    }

    function cleanText(value, max) {
        var text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
        if (max && text.length > max) text = text.slice(0, max);
        return text;
    }

    function isSafeInteger(value) {
        return typeof value === 'number' &&
            isFinite(value) &&
            Math.floor(value) === value &&
            Math.abs(value) <= 9007199254740991;
    }

    function toInteger(value) {
        if (value == null || value === '') return null;
        var n = typeof value === 'string'
            ? Number(value.replace(/,/g, '').trim())
            : Number(value);
        return isSafeInteger(n) ? n : null;
    }

    function pad2(value) {
        return value < 10 ? '0' + value : String(value);
    }

    function nowMs(now) {
        if (now instanceof Date) {
            var t = now.getTime();
            return isFinite(t) ? t : Date.now();
        }
        var n = Number(now);
        return isFinite(n) && n > 0 ? n : Date.now();
    }

    function nowIso(now) {
        return new Date(nowMs(now)).toISOString();
    }

    function isoOr(value, fallback) {
        if (value == null || value === '') return fallback;
        var d = value instanceof Date ? value : new Date(value);
        if (isNaN(d.getTime())) return fallback;
        return d.toISOString();
    }

    function randomSuffix() {
        var text = Math.random().toString(36).slice(2, 8);
        while (text.length < 6) text += '0';
        return text;
    }

    function newId(prefix, now) {
        return prefix + '_' + nowMs(now) + '_' + randomSuffix();
    }

    function normalizeDigits(value) {
        var map = {
            '\u0966': '0', '\u0967': '1', '\u0968': '2', '\u0969': '3', '\u096A': '4',
            '\u096B': '5', '\u096C': '6', '\u096D': '7', '\u096E': '8', '\u096F': '9'
        };
        return String(value == null ? '' : value).replace(/[\u0966-\u096F]/g, function (ch) {
            return map[ch] || ch;
        });
    }

    function normalizeEnum(value, list, fallback) {
        var text = String(value == null ? '' : value).trim().toLowerCase();
        if (!text) return fallback;
        for (var i = 0; i < list.length; i++) {
            if (list[i] === text) return text;
        }
        // Preserve an unknown non-empty value so validation can report it.
        return text;
    }

    function normalizeOptionalEnum(value, fallback) {
        var text = String(value == null ? '' : value).trim().toLowerCase();
        return text || fallback;
    }

    // ---------------------------------------------------------------------
    // Money (integer paise; never floats in storage)
    // ---------------------------------------------------------------------

    function parseAmountToMinor(input) {
        if (input == null) return null;
        if (typeof input === 'number') {
            if (!isFinite(input) || input < 0) return null;
            input = String(input);
        }
        var text = normalizeDigits(input).trim();
        if (!text) return null;

        text = text
            .replace(/(?:\u20B9|rs\.?|inr)/ig, '')
            .replace(/[\s,]/g, '');
        if (text.charAt(0) === '+') text = text.slice(1);
        if (!/^\d+(?:\.\d+)?$/.test(text)) return null;

        var dot = text.indexOf('.');
        var whole = dot === -1 ? text : text.slice(0, dot);
        var frac = dot === -1 ? '' : text.slice(dot + 1);
        if (!whole) whole = '0';
        if (whole.length > 10) return null;

        var rupees = Number(whole);
        if (!isFinite(rupees)) return null;

        var minor = rupees * 100;
        if (frac.length) {
            minor += Number((frac + '00').slice(0, 2));
            if (frac.length > 2 && Number(frac.charAt(2)) >= 5) minor += 1;
        }
        if (!isSafeInteger(minor) || minor <= 0 || minor > MAX_AMOUNT_MINOR) return null;
        return minor;
    }

    function groupIndian(digits) {
        if (digits.length <= 3) return digits;
        var last3 = digits.slice(-3);
        var rest = digits.slice(0, -3);
        var parts = [];
        while (rest.length > 2) {
            parts.unshift(rest.slice(-2));
            rest = rest.slice(0, -2);
        }
        if (rest) parts.unshift(rest);
        return parts.join(',') + ',' + last3;
    }

    function minorToDecimalString(minor) {
        var n = toInteger(minor);
        if (n == null) n = 0;
        var sign = n < 0 ? '-' : '';
        var abs = Math.abs(n);
        var rupees = Math.floor(abs / 100);
        var paise = abs % 100;
        return sign + String(rupees) + '.' + pad2(paise);
    }

    function formatAmountMinor(minor, options) {
        var n = toInteger(minor);
        if (n == null) n = 0;
        var opts = options || {};
        var plain = opts === true || opts.plain === true;
        var sign = n < 0 ? '-' : '';
        var abs = Math.abs(n);
        var rupees = Math.floor(abs / 100);
        var paise = abs % 100;
        var number = groupIndian(String(rupees)) + '.' + pad2(paise);
        return plain ? sign + number : sign + '\u20B9' + number;
    }

    function formatAmountPlain(minor) {
        return minorToDecimalString(minor);
    }

    // PDF-safe money: jsPDF's WinAnsi fonts cannot draw the rupee glyph, so
    // exported PDFs use "Rs. " while UI/canvas amounts keep formatAmountMinor.
    function formatAmountRs(minor, options) {
        var n = toInteger(minor);
        if (n == null) n = 0;
        var opts = options || {};
        var plain = opts === true || opts.plain === true;
        var sign = n < 0 ? '-' : '';
        var abs = Math.abs(n);
        var rupees = Math.floor(abs / 100);
        var paise = abs % 100;
        var number = groupIndian(String(rupees)) + '.' + pad2(paise);
        return plain ? sign + number : sign + 'Rs. ' + number;
    }

    // ---------------------------------------------------------------------
    // Dates and times (local calendar dates, YYYY-MM-DD)
    // ---------------------------------------------------------------------

    function dateParts(value) {
        if (value instanceof Date) {
            if (isNaN(value.getTime())) return null;
            var dy = value.getFullYear();
            var dm = value.getMonth() + 1;
            var dd = value.getDate();
            if (dy < 2000 || dy > 2100) return null;
            return { y: dy, m: dm, d: dd };
        }
        var text = String(value == null ? '' : value).trim();
        var match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(text);
        if (!match) return null;
        var y = Number(match[1]);
        var m = Number(match[2]);
        var d = Number(match[3]);
        if (y < 2000 || y > 2100) return null;
        var dt = new Date(y, m - 1, d, 12, 0, 0, 0);
        if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
            return null;
        }
        return { y: y, m: m, d: d };
    }

    function dateIso(parts) {
        return parts.y + '-' + pad2(parts.m) + '-' + pad2(parts.d);
    }

    function normalizeDate(value) {
        var parts = dateParts(value);
        return parts ? dateIso(parts) : '';
    }

    function isValidDate(value) {
        return !!normalizeDate(value);
    }

    function monthKey(value) {
        var iso = normalizeDate(value);
        return iso ? iso.slice(0, 7) : '';
    }

    function normalizeTime(value) {
        var text = String(value == null ? '' : value).trim();
        if (!text) return null;
        var match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
        if (!match) return null;
        var hour = Number(match[1]);
        var minute = Number(match[2]);
        if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
        return pad2(hour) + ':' + pad2(minute);
    }

    function todayIso(now) {
        var d = now instanceof Date ? now : new Date(nowMs(now));
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function addDaysIso(value, days) {
        var parts = dateParts(value);
        if (!parts) return '';
        var n = toInteger(days);
        if (n == null) n = 0;
        var dt = new Date(Date.UTC(parts.y, parts.m - 1, parts.d) + n * 86400000);
        return dt.getUTCFullYear() + '-' +
            pad2(dt.getUTCMonth() + 1) + '-' +
            pad2(dt.getUTCDate());
    }

    function dateDiffDays(a, b) {
        var pa = dateParts(a);
        var pb = dateParts(b);
        if (!pa || !pb) return null;
        var ta = Date.UTC(pa.y, pa.m - 1, pa.d);
        var tb = Date.UTC(pb.y, pb.m - 1, pb.d);
        return Math.round((tb - ta) / 86400000);
    }

    function monthBounds(month) {
        var key = String(month == null ? '' : month).trim();
        var match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
        if (!match) return null;
        var y = Number(match[1]);
        var m = Number(match[2]);
        if (y < 2000 || y > 2100) return null;
        var last = new Date(y, m, 0).getDate();
        return { from: key + '-01', to: key + '-' + pad2(last) };
    }

    function rangeForPreset(preset, now) {
        var today = todayIso(now);
        var parts = dateParts(today);
        if (!parts) return null;
        var key = today.slice(0, 7);
        if (preset === 'this_month' || !preset) {
            return monthBounds(key);
        }
        if (preset === 'last_month') {
            var ly = parts.y;
            var lm = parts.m - 1;
            if (lm === 0) { lm = 12; ly -= 1; }
            return monthBounds(ly + '-' + pad2(lm));
        }
        if (preset === 'last_3_months') {
            var startY = parts.y;
            var startM = parts.m - 2;
            while (startM <= 0) { startM += 12; startY -= 1; }
            return {
                from: startY + '-' + pad2(startM) + '-01',
                to: monthBounds(key).to
            };
        }
        if (preset === 'this_year') {
            return { from: parts.y + '-01-01', to: parts.y + '-12-31' };
        }
        return null;
    }

    // ---------------------------------------------------------------------
    // Default catalog
    // ---------------------------------------------------------------------

    function makeCategory(id, name, nameHi, type, parentId, iconKey, sortOrder) {
        return {
            id: id,
            name: name,
            nameHi: nameHi,
            type: type,
            parentId: parentId || null,
            iconKey: iconKey || 'bi-tag',
            colorKey: 'copper',
            isDefault: true,
            isArchived: false,
            sortOrder: sortOrder,
            createdAt: null,
            updatedAt: null
        };
    }

    function defaultCategories() {
        var list = [
            makeCategory('food_dining', 'Food & Dining', '\u0916\u093E\u0928\u093E \u0914\u0930 \u092D\u094B\u091C\u0928', 'expense', null, 'bi-egg-fried', 10),
            makeCategory('groceries', 'Groceries', '\u0915\u093F\u0930\u093E\u0928\u093E', 'expense', null, 'bi-basket', 20),
            makeCategory('shopping', 'Shopping', '\u0916\u0930\u0940\u0926\u093E\u0930\u0940', 'expense', null, 'bi-bag', 30),
            makeCategory('travel_transport', 'Travel & Transport', '\u092F\u093E\u0924\u094D\u0930\u093E \u0914\u0930 \u092A\u0930\u093F\u0935\u0939\u0928', 'expense', null, 'bi-car-front', 40),
            makeCategory('bills_utilities', 'Bills & Utilities', '\u092C\u093F\u0932 \u0914\u0930 \u0909\u092A\u092F\u094B\u0917\u093F\u0924\u093E\u090F\u0901', 'expense', null, 'bi-lightning-charge', 50),
            makeCategory('education', 'Education', '\u0936\u093F\u0915\u094D\u0937\u093E', 'expense', null, 'bi-book', 60),
            makeCategory('healthcare', 'Healthcare', '\u0938\u094D\u0935\u093E\u0938\u094D\u0925\u094D\u092F', 'expense', null, 'bi-heart-pulse', 70),
            makeCategory('entertainment', 'Entertainment', '\u092E\u0928\u094B\u0930\u0902\u091C\u0928', 'expense', null, 'bi-play-circle', 80),
            makeCategory('personal_care', 'Personal Care', '\u0935\u094D\u092F\u0915\u094D\u0924\u093F\u0917\u0924 \u0926\u0947\u0916\u092D\u093E\u0932', 'expense', null, 'bi-scissors', 90),
            makeCategory('rent', 'Rent', '\u0915\u093F\u0930\u093E\u092F\u093E', 'expense', null, 'bi-house', 100),
            makeCategory('family', 'Family', '\u092A\u0930\u093F\u0935\u093E\u0930', 'expense', null, 'bi-people', 110),
            makeCategory('gifts_donations', 'Gifts & Donations', '\u0909\u092A\u0939\u093E\u0930 \u0914\u0930 \u0926\u093E\u0928', 'expense', null, 'bi-gift', 120),
            makeCategory('fees_charges', 'Fees & Charges', '\u0936\u0941\u0932\u094D\u0915', 'expense', null, 'bi-receipt', 130),
            makeCategory('business_work', 'Business / Work', '\u0915\u093E\u092E-\u0927\u0902\u0927\u093E', 'expense', null, 'bi-briefcase', 140),
            makeCategory('other_expense', 'Other', '\u0905\u0928\u094D\u092F', 'expense', null, 'bi-three-dots', 150),

            makeCategory('restaurant', 'Restaurant', '\u0930\u0947\u0938\u094D\u091F\u094B\u0930\u0947\u0902\u091F', 'expense', 'food_dining', 'bi-cup-hot', 1010),
            makeCategory('cafe', 'Cafe', '\u0915\u0948\u092B\u093C\u0947', 'expense', 'food_dining', 'bi-cup-hot', 1020),
            makeCategory('snacks', 'Snacks', '\u0928\u093E\u0936\u094D\u0924\u093E', 'expense', 'food_dining', 'bi-cookie', 1030),
            makeCategory('food_delivery', 'Food delivery', '\u092B\u0942\u0921 \u0921\u093F\u0932\u0940\u0935\u0930\u0940', 'expense', 'food_dining', 'bi-bicycle', 1040),
            makeCategory('clothing', 'Clothing', '\u0915\u092A\u0921\u093C\u0947', 'expense', 'shopping', 'bi-bag', 1110),
            makeCategory('electronics', 'Electronics', '\u0907\u0932\u0947\u0915\u094D\u091F\u094D\u0930\u0949\u0928\u093F\u0915\u094D\u0938', 'expense', 'shopping', 'bi-phone', 1120),
            makeCategory('household', 'Household', '\u0918\u0930\u0947\u0932\u0942 \u0938\u093E\u092E\u093E\u0928', 'expense', 'shopping', 'bi-house-door', 1130),
            makeCategory('fuel', 'Fuel', '\u092A\u0947\u091F\u094D\u0930\u094B\u0932-\u0921\u0940\u091C\u093C\u0932', 'expense', 'travel_transport', 'bi-fuel-pump', 1210),
            makeCategory('public_transport', 'Public transport', '\u0938\u093E\u0930\u094D\u0935\u091C\u0928\u093F\u0915 \u092A\u0930\u093F\u0935\u0939\u0928', 'expense', 'travel_transport', 'bi-bus-front', 1220),
            makeCategory('taxi_auto', 'Taxi / Auto', '\u091F\u0948\u0915\u094D\u0938\u0940 / \u0911\u091F\u094B', 'expense', 'travel_transport', 'bi-taxi-front', 1230),
            makeCategory('parking', 'Parking', '\u092A\u093E\u0930\u094D\u0915\u093F\u0902\u0917', 'expense', 'travel_transport', 'bi-p-square', 1240),
            makeCategory('electricity', 'Electricity', '\u092C\u093F\u091C\u0932\u0940', 'expense', 'bills_utilities', 'bi-lightning-charge', 1310),
            makeCategory('internet', 'Internet', '\u0907\u0902\u091F\u0930\u0928\u0947\u091F', 'expense', 'bills_utilities', 'bi-wifi', 1320),
            makeCategory('mobile', 'Mobile', '\u092E\u094B\u092C\u093E\u0907\u0932', 'expense', 'bills_utilities', 'bi-phone', 1330),
            makeCategory('water', 'Water', '\u092A\u093E\u0928\u0940', 'expense', 'bills_utilities', 'bi-droplet', 1340),

            makeCategory('salary', 'Salary', '\u0935\u0947\u0924\u0928', 'income', null, 'bi-cash-stack', 210),
            makeCategory('freelance', 'Freelance', '\u092B\u094D\u0930\u0940\u0932\u093E\u0902\u0938', 'income', null, 'bi-laptop', 220),
            makeCategory('business_income', 'Business', '\u0935\u094D\u092F\u093E\u092A\u093E\u0930', 'income', null, 'bi-shop', 230),
            makeCategory('interest_income', 'Interest', '\u092C\u094D\u092F\u093E\u091C', 'income', null, 'bi-percent', 240),
            makeCategory('refund_income', 'Refund', '\u0930\u093F\u092B\u0902\u0921', 'income', null, 'bi-arrow-counterclockwise', 250),
            makeCategory('gift_income', 'Gift', '\u0909\u092A\u0939\u093E\u0930', 'income', null, 'bi-gift', 260),
            makeCategory('other_income', 'Other Income', '\u0905\u0928\u094D\u092F \u0906\u092F', 'income', null, 'bi-three-dots', 270)
        ];
        return list;
    }

    function defaultAccounts() {
        return [
            {
                id: 'acc_cash',
                name: 'Cash',
                nameHi: '\u0928\u0915\u0926',
                accountType: 'cash',
                institutionLabel: null,
                lastFour: null,
                currency: 'INR',
                openingBalanceMinor: null,
                isArchived: false,
                isDefault: true,
                createdAt: null,
                updatedAt: null
            },
            {
                id: 'acc_bank',
                name: 'Bank account',
                nameHi: '\u092C\u0948\u0902\u0915 \u0916\u093E\u0924\u093E',
                accountType: 'bank',
                institutionLabel: null,
                lastFour: null,
                currency: 'INR',
                openingBalanceMinor: null,
                isArchived: false,
                isDefault: true,
                createdAt: null,
                updatedAt: null
            }
        ];
    }

    function defaultCatalog() {
        return { categories: defaultCategories(), accounts: defaultAccounts() };
    }

    function normalizeCategory(raw, now) {
        if (!isPlainObject(raw)) return null;
        var name = cleanText(raw.name, LIMITS.categoryName);
        var id = cleanText(raw.id, LIMITS.id);
        if (!id) id = newId('cat', now);
        if (!name) name = id;
        return {
            id: id,
            name: name,
            nameHi: cleanText(raw.nameHi, LIMITS.categoryName),
            type: normalizeEnum(raw.type, TYPES, 'expense'),
            parentId: cleanText(raw.parentId, LIMITS.id) || null,
            iconKey: cleanText(raw.iconKey, 40) || 'bi-tag',
            colorKey: cleanText(raw.colorKey, 24) || 'copper',
            isDefault: raw.isDefault === true,
            isArchived: raw.isArchived === true,
            sortOrder: toInteger(raw.sortOrder) == null ? 999 : toInteger(raw.sortOrder),
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    function normalizeAccount(raw, now) {
        if (!isPlainObject(raw)) return null;
        var name = cleanText(raw.name, LIMITS.accountName);
        var id = cleanText(raw.id, LIMITS.id);
        if (!id) id = newId('acc', now);
        if (!name) name = id;
        return {
            id: id,
            name: name,
            nameHi: cleanText(raw.nameHi, LIMITS.accountName),
            accountType: normalizeEnum(raw.accountType, ACCOUNT_TYPES, 'other'),
            institutionLabel: cleanText(raw.institutionLabel, 80) || null,
            lastFour: cleanText(raw.lastFour, 4) || null,
            currency: 'INR',
            openingBalanceMinor: toInteger(raw.openingBalanceMinor),
            isArchived: raw.isArchived === true,
            isDefault: raw.isDefault === true,
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    function activeCategories(categories, type) {
        var list = Array.isArray(categories) ? categories : [];
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var cat = list[i];
            if (!cat || cat.isArchived) continue;
            if (type && type !== 'all' && cat.type !== type) continue;
            out.push(cat);
        }
        out.sort(function (a, b) {
            var sa = toInteger(a.sortOrder);
            var sb = toInteger(b.sortOrder);
            if (sa == null) sa = 999;
            if (sb == null) sb = 999;
            if (sa !== sb) return sa - sb;
            return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
        });
        return out;
    }

    function categoryById(categories, id) {
        var list = Array.isArray(categories) ? categories : [];
        var key = String(id == null ? '' : id);
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === key) return list[i];
        }
        return null;
    }

    function accountById(accounts, id) {
        var list = Array.isArray(accounts) ? accounts : [];
        var key = String(id == null ? '' : id);
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === key) return list[i];
        }
        return null;
    }

    function categoryLabel(category, lang) {
        if (!category) return '';
        if (lang === 'hi' && category.nameHi) return category.nameHi;
        return category.name || category.id || '';
    }

    function accountLabel(account, lang) {
        if (!account) return '';
        if (lang === 'hi' && account.nameHi) return account.nameHi;
        return account.name || account.id || '';
    }

    // ---------------------------------------------------------------------
    // Transaction normalization
    // ---------------------------------------------------------------------

    function normalizeTags(value) {
        if (!Array.isArray(value)) return [];
        var out = [];
        var seen = {};
        for (var i = 0; i < value.length; i++) {
            if (typeof value[i] !== 'string') continue;
            var tag = cleanText(value[i], LIMITS.tag);
            if (!tag) continue;
            var key = tag.toLowerCase();
            if (seen[key]) continue;
            seen[key] = true;
            out.push(tag);
            if (out.length >= LIMITS.tags) break;
        }
        return out;
    }

    function typePrefix(type) {
        if (type === 'income') return 'inc';
        if (type === 'transfer') return 'trf';
        if (type === 'refund') return 'rfd';
        if (type === 'reversal') return 'rvl';
        return 'exp';
    }

    function copyStoreGeneration(source, target) {
        if (!source || !target || !hasOwn(source, STORE_GENERATION_MARKER)) return target;
        var generation = Number(source[STORE_GENERATION_MARKER]);
        if (!isFinite(generation) || generation < 0 || Math.floor(generation) !== generation) {
            return target;
        }
        try {
            Object.defineProperty(target, STORE_GENERATION_MARKER, {
                value: generation,
                configurable: true,
                enumerable: false
            });
        } catch (e) {
            // The marker is only an optimistic concurrency hint.
        }
        return target;
    }

    function normalizeTransaction(raw, now) {
        if (!isPlainObject(raw)) return null;

        var ts = nowMs(now);
        var type = normalizeEnum(raw.type, TYPES, 'expense');
        var status = normalizeEnum(raw.status, STATUSES, 'completed');
        var source = normalizeEnum(raw.source, SOURCES, 'manual');

        var amountMinor = toInteger(raw.amountMinor);
        if (amountMinor == null && raw.amount != null) {
            amountMinor = parseAmountToMinor(raw.amount);
        }
        if (amountMinor == null) amountMinor = 0;

        var id = cleanText(raw.id, LIMITS.id);
        if (!id) id = newId(typePrefix(type), ts);

        var createdAt = isoOr(raw.createdAt, new Date(ts).toISOString());
        var updatedAt = isoOr(raw.updatedAt, createdAt);
        var deletedAt = isoOr(raw.deletedAt, null);

        var record = {
            id: id,
            type: type,
            status: status,
            amountMinor: amountMinor,
            currency: 'INR',
            date: normalizeDate(raw.date),
            time: normalizeTime(raw.time),
            tzOffsetMinutes: toInteger(raw.tzOffsetMinutes),
            occurredAtUtc: isoOr(raw.occurredAtUtc, null),
            merchant: cleanText(raw.merchant, LIMITS.merchant),
            counterpartyRaw: cleanText(raw.counterpartyRaw, LIMITS.merchant),
            personName: cleanText(raw.personName, LIMITS.person),
            personId: cleanText(raw.personId, LIMITS.id) || null,
            reference: cleanText(raw.reference, LIMITS.reference),
            paymentApp: normalizeOptionalEnum(raw.paymentApp, null),
            paymentMethod: normalizeOptionalEnum(raw.paymentMethod, null),
            accountId: cleanText(raw.accountId, LIMITS.id),
            categoryId: cleanText(raw.categoryId, LIMITS.id) || null,
            subcategoryId: cleanText(raw.subcategoryId, LIMITS.id) || null,
            notes: cleanText(raw.notes, LIMITS.notes),
            tags: normalizeTags(raw.tags),
            source: source,
            isVerified: typeof raw.isVerified === 'boolean' ? raw.isVerified : status === 'completed',
            originalTransactionId: cleanText(raw.originalTransactionId, LIMITS.id) || null,
            recurringRuleId: cleanText(raw.recurringRuleId, LIMITS.id) || null,
            attachmentId: cleanText(raw.attachmentId, LIMITS.id) || null,
            evidence: isPlainObject(raw.evidence) ? plainClone(raw.evidence) : null,
            confidence: isPlainObject(raw.confidence) ? plainClone(raw.confidence) : null,
            split: normalizeSplit(raw.split, amountMinor, type),
            createdAt: createdAt,
            updatedAt: updatedAt,
            deletedAt: deletedAt,
            revision: toInteger(raw.revision) == null ? 1 : Math.max(1, toInteger(raw.revision)),
            schemaVersion: toInteger(raw.schemaVersion) == null ? 1 : Math.max(1, toInteger(raw.schemaVersion))
        };

        if (type === 'transfer') {
            record.transferAccountId = cleanText(raw.transferAccountId, LIMITS.id) || null;
            record.transferGroupId = cleanText(raw.transferGroupId, LIMITS.id) || null;
            record.transferDirection = normalizeEnum(raw.transferDirection, TRANSFER_DIRECTIONS, null);
            record.categoryId = null;
            record.subcategoryId = null;
        } else {
            record.transferAccountId = null;
            record.transferGroupId = null;
            record.transferDirection = null;
        }

        copyStoreGeneration(raw, record);
        return record;
    }

    function createTransaction(raw, now) {
        var input = isPlainObject(raw) ? extend({}, raw) : {};
        var ts = nowMs(now);
        input.id = null;
        input.revision = 1;
        input.createdAt = new Date(ts).toISOString();
        input.updatedAt = input.createdAt;
        input.deletedAt = null;
        return normalizeTransaction(input, now);
    }

    function createTransferPair(input, now) {
        var raw = isPlainObject(input) ? input : {};
        var errors = [];
        var amount = toInteger(raw.amountMinor);
        if (amount == null && raw.amount != null) amount = parseAmountToMinor(raw.amount);
        if (amount == null || amount <= 0) {
            errors.push({ field: 'amountMinor', code: 'AMOUNT_REQUIRED', message: 'Amount is required' });
        } else if (amount > MAX_AMOUNT_MINOR) {
            errors.push({ field: 'amountMinor', code: 'AMOUNT_TOO_LARGE', message: 'Amount is too large' });
        }
        var date = normalizeDate(raw.date);
        if (!date) {
            errors.push({ field: 'date', code: 'DATE_INVALID', message: 'Date is invalid' });
        }
        var from = cleanText(raw.fromAccountId || raw.accountId, LIMITS.id);
        var to = cleanText(raw.toAccountId || raw.transferAccountId, LIMITS.id);
        if (!from) {
            errors.push({ field: 'accountId', code: 'ACCOUNT_REQUIRED', message: 'Source account is required' });
        }
        if (!to) {
            errors.push({ field: 'transferAccountId', code: 'TRANSFER_ACCOUNT_REQUIRED', message: 'Destination account is required' });
        }
        if (from && to && from === to) {
            errors.push({ field: 'transferAccountId', code: 'TRANSFER_SAME_ACCOUNT', message: 'Accounts must differ' });
        }
        if (errors.length) {
            return { ok: false, errors: errors, out: null, in: null };
        }

        var ts = nowMs(now);
        var groupId = newId('trfgrp', ts);
        var base = {
            type: 'transfer',
            status: 'completed',
            amountMinor: amount,
            date: date,
            time: normalizeTime(raw.time),
            notes: raw.notes,
            reference: raw.reference,
            paymentApp: raw.paymentApp,
            paymentMethod: raw.paymentMethod,
            source: raw.source || 'manual',
            isVerified: true,
            transferGroupId: groupId
        };
        var outLeg = createTransaction(extend(extend({}, base), {
            transferDirection: 'out',
            accountId: from,
            transferAccountId: to
        }), now);
        var inLeg = createTransaction(extend(extend({}, base), {
            transferDirection: 'in',
            accountId: to,
            transferAccountId: from
        }), now);

        return { ok: true, errors: [], out: outLeg, in: inLeg };
    }

    // ---------------------------------------------------------------------
    // Splits (Phase 2)
    //
    // Splits never change the transaction total. They only record who owes
    // which part, using deterministic paise rounding.
    // ---------------------------------------------------------------------

    function splitName(value, index) {
        var name = cleanText(value, SPLIT_NAME_LIMIT);
        return name || ('Person ' + (index + 1));
    }

    function splitPercentBasis(value) {
        var n = Number(value);
        if (!isFinite(n) || n < 0 || n > 100) return null;
        return Math.round(n * 100);
    }

    function splitEvenShares(totalMinor, count) {
        var total = toInteger(totalMinor);
        var n = toInteger(count);
        var errors = [];
        if (total == null || total < 0 || !isSafeInteger(total)) {
            errors.push({ field: 'split', code: 'SPLIT_TOTAL_INVALID', message: 'Split total is invalid' });
        }
        if (n == null || n < 2 || n > SPLIT_MAX_PARTICIPANTS) {
            errors.push({
                field: 'split',
                code: 'SPLIT_PARTICIPANTS_INVALID',
                message: 'A split needs 2 to ' + SPLIT_MAX_PARTICIPANTS + ' people'
            });
        }
        if (errors.length) {
            return { ok: false, errors: errors, shares: [], totalMinor: 0, baseMinor: 0, remainderMinor: 0 };
        }
        var base = Math.floor(total / n);
        var remainder = total - base * n;
        var shares = [];
        for (var i = 0; i < n; i++) {
            shares.push(base + (i < remainder ? 1 : 0));
        }
        return {
            ok: true,
            errors: [],
            shares: shares,
            totalMinor: total,
            baseMinor: base,
            remainderMinor: remainder
        };
    }

    function splitPercentageShares(totalMinor, percentages) {
        var total = toInteger(totalMinor);
        var list = Array.isArray(percentages) ? percentages : [];
        var errors = [];
        if (total == null || total < 0 || !isSafeInteger(total)) {
            errors.push({ field: 'split', code: 'SPLIT_TOTAL_INVALID', message: 'Split total is invalid' });
        }
        if (list.length < 2 || list.length > SPLIT_MAX_PARTICIPANTS) {
            errors.push({
                field: 'split',
                code: 'SPLIT_PARTICIPANTS_INVALID',
                message: 'A split needs 2 to ' + SPLIT_MAX_PARTICIPANTS + ' people'
            });
        }
        var basis = [];
        var basisTotal = 0;
        for (var i = 0; i < list.length; i++) {
            var bp = splitPercentBasis(list[i]);
            if (bp == null) {
                errors.push({ field: 'split', code: 'SPLIT_PERCENT_INVALID', message: 'Percent must be between 0 and 100' });
                break;
            }
            basis.push(bp);
            basisTotal += bp;
        }
        if (!errors.length && basisTotal !== 10000) {
            errors.push({
                field: 'split',
                code: 'SPLIT_PERCENT_SUM',
                message: 'Percent shares must add up to 100%'
            });
        }
        if (errors.length) {
            return {
                ok: false, errors: errors, shares: [], totalMinor: 0,
                basis: basis, percentRemainderBasis: basisTotal - 10000, remainderMinor: 0
            };
        }
        var shares = [];
        var fractions = [];
        var assigned = 0;
        for (var j = 0; j < basis.length; j++) {
            var product = total * basis[j];
            var share = Math.floor(product / 10000);
            shares.push(share);
            fractions.push({ index: j, remainder: product - share * 10000 });
            assigned += share;
        }
        var leftover = total - assigned;
        fractions.sort(function (a, b) {
            if (b.remainder !== a.remainder) return b.remainder - a.remainder;
            return a.index - b.index;
        });
        for (var k = 0; k < leftover && fractions.length; k++) {
            shares[fractions[k % fractions.length].index] += 1;
        }
        return {
            ok: true,
            errors: [],
            shares: shares,
            totalMinor: total,
            basis: basis,
            percentRemainderBasis: 0,
            remainderMinor: 0
        };
    }

    function splitCustomShares(totalMinor, amounts) {
        var total = toInteger(totalMinor);
        var list = Array.isArray(amounts) ? amounts : [];
        var errors = [];
        if (total == null || total < 0 || !isSafeInteger(total)) {
            errors.push({ field: 'split', code: 'SPLIT_TOTAL_INVALID', message: 'Split total is invalid' });
        }
        if (list.length < 2 || list.length > SPLIT_MAX_PARTICIPANTS) {
            errors.push({
                field: 'split',
                code: 'SPLIT_PARTICIPANTS_INVALID',
                message: 'A split needs 2 to ' + SPLIT_MAX_PARTICIPANTS + ' people'
            });
        }
        var shares = [];
        var sum = 0;
        for (var i = 0; i < list.length; i++) {
            var share = toInteger(list[i]);
            if (share == null || share < 0 || !isSafeInteger(share)) {
                errors.push({ field: 'split', code: 'SPLIT_SHARE_INVALID', message: 'Each share must be zero or more' });
                share = 0;
            }
            shares.push(share);
            sum += share;
        }
        if (!errors.length && sum !== total) {
            errors.push({
                field: 'split',
                code: 'SPLIT_SUM_MISMATCH',
                message: 'Share amounts must add up to the expense amount'
            });
        }
        return {
            ok: errors.length === 0,
            errors: errors,
            shares: shares,
            totalMinor: total == null ? 0 : total,
            remainderMinor: total == null ? 0 : total - sum
        };
    }

    function normalizeSplit(raw, amountMinor, type) {
        if (!isPlainObject(raw)) return null;
        if (type && type !== 'expense') return null;
        var total = toInteger(amountMinor);
        if (total == null || total <= 0) return null;

        var mode = normalizeEnum(raw.mode, SPLIT_MODES, 'equal');
        var source = Array.isArray(raw.participants) ? raw.participants : [];
        var participants = [];
        for (var i = 0; i < source.length && participants.length < SPLIT_MAX_PARTICIPANTS; i++) {
            var item = source[i];
            if (typeof item === 'string') item = { name: item };
            if (!isPlainObject(item)) continue;
            var share = toInteger(item.amountMinor);
            if (share == null && item.amount != null) share = parseAmountToMinor(item.amount);
            var bp = splitPercentBasis(item.percentBasis != null ? item.percentBasis / 100 : item.percent);
            participants.push({
                name: splitName(item.name, participants.length),
                amountMinor: share == null || share < 0 ? 0 : share,
                percentBasis: bp == null ? 0 : bp,
                percent: bp == null ? 0 : Math.round(bp) / 100
            });
        }

        var computed = null;
        if (mode === 'equal') {
            computed = splitEvenShares(total, participants.length);
        } else if (mode === 'percentage') {
            var percents = [];
            for (var p = 0; p < participants.length; p++) {
                percents.push(participants[p].percentBasis / 100);
            }
            computed = splitPercentageShares(total, percents);
        } else {
            var amounts = [];
            for (var c = 0; c < participants.length; c++) amounts.push(participants[c].amountMinor);
            computed = splitCustomShares(total, amounts);
        }
        if (computed && computed.ok && computed.shares.length === participants.length) {
            for (var s = 0; s < participants.length; s++) {
                participants[s].amountMinor = computed.shares[s];
            }
        }

        var sum = 0;
        for (var t = 0; t < participants.length; t++) sum += participants[t].amountMinor;
        var remainder = total - sum;
        return {
            version: 1,
            mode: mode,
            totalMinor: total,
            participants: participants,
            remainderMinor: remainder
        };
    }

    function validateSplit(split, amountMinor) {
        var errors = [];
        var total = toInteger(amountMinor);
        if (!isPlainObject(split)) {
            errors.push({ field: 'split', code: 'SPLIT_INVALID', message: 'Split details are invalid' });
            return { ok: false, errors: errors };
        }
        if (SPLIT_MODES.indexOf(String(split.mode)) === -1) {
            errors.push({ field: 'split', code: 'SPLIT_MODE_INVALID', message: 'Unknown split mode' });
        }
        var list = Array.isArray(split.participants) ? split.participants : [];
        if (list.length < 2) {
            errors.push({ field: 'split', code: 'SPLIT_PARTICIPANTS_INVALID', message: 'Add at least two people to split' });
        } else if (list.length > SPLIT_MAX_PARTICIPANTS) {
            errors.push({ field: 'split', code: 'SPLIT_TOO_MANY', message: 'Too many people in the split' });
        }
        if (total == null || total <= 0 || !isSafeInteger(total)) {
            errors.push({ field: 'split', code: 'SPLIT_TOTAL_INVALID', message: 'Split total is invalid' });
        }
        var splitTotal = toInteger(split.totalMinor);
        if (total != null && splitTotal != null && splitTotal !== total) {
            errors.push({ field: 'split', code: 'SPLIT_TOTAL_MISMATCH', message: 'Split total does not match the amount' });
        }
        var sum = 0;
        var percentBasisTotal = 0;
        for (var i = 0; i < list.length; i++) {
            var participant = list[i];
            if (!isPlainObject(participant)) {
                errors.push({ field: 'split', code: 'SPLIT_PARTICIPANT_INVALID', message: 'Each split person must be valid' });
                continue;
            }
            var name = String(participant.name == null ? '' : participant.name).trim();
            if (!name) {
                errors.push({ field: 'split', code: 'SPLIT_NAME_REQUIRED', message: 'Each split person needs a name' });
            } else if (name.length > SPLIT_NAME_LIMIT) {
                errors.push({ field: 'split', code: 'SPLIT_NAME_TOO_LONG', message: 'Split name is too long' });
            }
            var share = toInteger(participant.amountMinor);
            if (share == null || share < 0 || !isSafeInteger(share)) {
                errors.push({ field: 'split', code: 'SPLIT_SHARE_INVALID', message: 'Each share must be zero or more' });
                share = 0;
            }
            sum += share;
            var bp = toInteger(participant.percentBasis);
            if (bp != null) percentBasisTotal += bp;
        }
        if (String(split.mode) === 'percentage' && percentBasisTotal !== 10000) {
            errors.push({ field: 'split', code: 'SPLIT_PERCENT_SUM', message: 'Percent shares must add up to 100%' });
        }
        if (total != null && sum !== total) {
            errors.push({ field: 'split', code: 'SPLIT_SUM_MISMATCH', message: 'Share amounts must add up to the expense amount' });
        }
        return { ok: errors.length === 0, errors: errors };
    }

    // ---------------------------------------------------------------------
    // Refunds and reversals (Phase 2)
    //
    // A refund/reversal is linked by originalTransactionId. It is not income.
    // Reports subtract it from the original category in the refund period.
    // ---------------------------------------------------------------------

    function linkedRefundRecords(originalId, records, options) {
        var id = cleanText(originalId, LIMITS.id);
        if (!id) return [];
        var opts = options || {};
        var list = Array.isArray(records) ? records : [];
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record || typeof record !== 'object') continue;
            if (record.deletedAt) continue;
            if (REFUND_TYPES.indexOf(record.type) === -1) continue;
            if (record.status !== 'completed') continue;
            if (record.originalTransactionId !== id) continue;
            if (opts.excludeId && record.id === opts.excludeId) continue;
            out.push(record);
        }
        return out;
    }

    function refundedMinorFor(originalId, records, options) {
        var list = linkedRefundRecords(originalId, records, options);
        var total = 0;
        for (var i = 0; i < list.length; i++) {
            var amount = toInteger(list[i].amountMinor);
            if (amount != null && amount > 0) total += amount;
        }
        return total;
    }

    function refundRemainingMinor(original, records, options) {
        if (!original) return 0;
        var amount = toInteger(original.amountMinor);
        if (amount == null || amount <= 0) return 0;
        var refunded = refundedMinorFor(original.id, records, options);
        return Math.max(0, amount - refunded);
    }

    function refundStatusFor(original, records, options) {
        if (!original) return 'completed';
        var amount = toInteger(original.amountMinor);
        if (amount == null || amount <= 0) return 'completed';
        var refunded = refundedMinorFor(original.id, records, options);
        if (refunded <= 0) return 'completed';
        if (refunded >= amount) return 'refunded';
        return 'partially_refunded';
    }

    function validateRefundLink(original, amountMinor, records, options) {
        var errors = [];
        var opts = options || {};
        if (!original || !original.id) {
            errors.push({
                field: 'originalTransactionId',
                code: 'REFUND_ORIGINAL_REQUIRED',
                message: 'Choose the original transaction'
            });
            return { ok: false, errors: errors, refundedMinor: 0, remainingMinor: 0, status: 'completed' };
        }
        if (original.type !== 'expense') {
            errors.push({
                field: 'originalTransactionId',
                code: 'REFUND_ORIGINAL_TYPE',
                message: 'Only expenses can be refunded'
            });
        }
        if (original.deletedAt) {
            errors.push({
                field: 'originalTransactionId',
                code: 'REFUND_ORIGINAL_DELETED',
                message: 'The original transaction was deleted'
            });
        }
        if (SPEND_STATUSES.indexOf(String(original.status)) === -1) {
            errors.push({
                field: 'originalTransactionId',
                code: 'REFUND_ORIGINAL_STATUS',
                message: 'The original transaction is not completed'
            });
        }

        var originalAmount = toInteger(original.amountMinor);
        var amount = toInteger(amountMinor);
        if (amount == null || amount <= 0) {
            errors.push({ field: 'amountMinor', code: 'REFUND_AMOUNT_REQUIRED', message: 'Refund amount is required' });
        } else if (amount > MAX_AMOUNT_MINOR) {
            errors.push({ field: 'amountMinor', code: 'AMOUNT_TOO_LARGE', message: 'Amount is too large' });
        }

        var refunded = refundedMinorFor(original.id, records, opts);
        var remaining = originalAmount == null ? 0 : Math.max(0, originalAmount - refunded);
        if (remaining <= 0) {
            errors.push({
                field: 'amountMinor',
                code: 'REFUND_ALREADY_FULL',
                message: 'This transaction is already fully refunded'
            });
        } else if (amount != null && amount > remaining) {
            errors.push({
                field: 'amountMinor',
                code: 'REFUND_TOO_LARGE',
                message: 'Refund is more than the remaining amount'
            });
        }

        return {
            ok: errors.length === 0,
            errors: errors,
            refundedMinor: refunded,
            remainingMinor: remaining,
            status: refundStatusFor(original, records, opts)
        };
    }

    function createRefundTransaction(original, raw, now) {
        if (!isPlainObject(original) || !original.id) return null;
        var input = isPlainObject(raw) ? raw : {};
        var kind = input.kind === 'reversal' ? 'reversal' : 'refund';
        var amount = toInteger(input.amountMinor);
        if (amount == null && input.amount != null) amount = parseAmountToMinor(input.amount);
        if (amount == null) amount = toInteger(original.amountMinor);
        var status = STATUSES.indexOf(String(input.status)) === -1 || input.status === 'needs_review'
            ? 'completed'
            : input.status;
        return createTransaction({
            type: kind,
            status: status,
            amountMinor: amount,
            date: input.date || todayIso(now),
            time: input.time != null ? input.time : null,
            merchant: input.merchant != null ? input.merchant : original.merchant,
            categoryId: original.categoryId,
            subcategoryId: original.subcategoryId,
            accountId: input.accountId != null ? input.accountId : original.accountId,
            paymentApp: input.paymentApp != null ? input.paymentApp : original.paymentApp,
            paymentMethod: input.paymentMethod != null ? input.paymentMethod : original.paymentMethod,
            personName: input.personName != null ? input.personName : original.personName,
            personId: input.personId != null ? input.personId : original.personId,
            reference: input.reference,
            notes: input.notes,
            tags: input.tags,
            source: input.source || 'manual',
            originalTransactionId: original.id,
            split: null,
            isVerified: status === 'completed'
        }, now);
    }

    function refundOriginalPatch(original, records, now, options) {
        if (!isPlainObject(original)) return null;
        var status = refundStatusFor(original, records, options);
        if (status === original.status) return original;
        return updateTransaction(original, { status: status }, now);
    }

    function updateTransaction(existing, patch, now) {
        if (!isPlainObject(existing)) return null;
        var merged = extend({}, existing);
        copyStoreGeneration(existing, merged);
        if (isPlainObject(patch)) {
            for (var key in patch) {
                if (hasOwn(patch, key)) merged[key] = patch[key];
            }
        }
        var ts = nowMs(now);
        merged.updatedAt = new Date(ts).toISOString();
        merged.revision = (toInteger(existing.revision) == null ? 1 : toInteger(existing.revision)) + 1;
        return normalizeTransaction(merged, now);
    }

    function softDeleteTransaction(record, now) {
        if (!isPlainObject(record)) return null;
        var copy = extend({}, record);
        copyStoreGeneration(record, copy);
        var ts = nowMs(now);
        copy.deletedAt = new Date(ts).toISOString();
        copy.updatedAt = copy.deletedAt;
        copy.revision = (toInteger(record.revision) == null ? 1 : toInteger(record.revision)) + 1;
        return normalizeTransaction(copy, now);
    }

    function restoreTransaction(record, now) {
        if (!isPlainObject(record)) return null;
        var copy = extend({}, record);
        copyStoreGeneration(record, copy);
        var ts = nowMs(now);
        copy.deletedAt = null;
        copy.updatedAt = new Date(ts).toISOString();
        copy.revision = (toInteger(record.revision) == null ? 1 : toInteger(record.revision)) + 1;
        return normalizeTransaction(copy, now);
    }

    function isDeleted(record) {
        return !!(record && record.deletedAt);
    }

    function isLive(record) {
        return !!record && !isDeleted(record);
    }

    function isCompleted(record) {
        return !!record && record.status === 'completed';
    }

    function isTransferIn(record) {
        return !!record && record.type === 'transfer' && record.transferDirection === 'in';
    }

    function visibleTransactions(records, options) {
        var list = Array.isArray(records) ? records : [];
        var opts = options || {};
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record || typeof record !== 'object') continue;
            if (!opts.includeDeleted && isDeleted(record)) continue;
            if (!opts.includeTransferIn && isTransferIn(record)) continue;
            out.push(record);
        }
        return out;
    }

    // ---------------------------------------------------------------------
    // Validation
    // ---------------------------------------------------------------------

    function validateTransaction(record, options) {
        var errors = [];
        var warnings = [];
        var opts = options || {};

        function error(field, code, message) {
            errors.push({ field: field, code: code, message: message });
        }

        function warning(field, code, message) {
            warnings.push({ field: field, code: code, message: message });
        }

        if (!isPlainObject(record)) {
            error('', 'RECORD_INVALID', 'Transaction must be an object');
            return { ok: false, errors: errors, warnings: warnings };
        }

        var amount = record.amountMinor;
        if (typeof amount === 'string') amount = toInteger(amount);
        if (amount == null && record.amount != null) amount = parseAmountToMinor(record.amount);
        if (amount == null) {
            if (record.amountMinor == null && record.amount == null) {
                error('amountMinor', 'AMOUNT_REQUIRED', 'Amount is required');
            } else {
                error('amountMinor', 'AMOUNT_INVALID', 'Amount is invalid');
            }
        } else if (!isSafeInteger(amount) || amount < 0) {
            error('amountMinor', 'AMOUNT_INVALID', 'Amount must be a whole number of paise');
        } else if (amount === 0) {
            error('amountMinor', 'AMOUNT_REQUIRED', 'Amount must be greater than zero');
        } else if (amount > MAX_AMOUNT_MINOR) {
            error('amountMinor', 'AMOUNT_TOO_LARGE', 'Amount is above the Rs. 10 crore limit');
        }

        var type = String(record.type == null ? '' : record.type);
        if (TYPES.indexOf(type) === -1) {
            error('type', 'TYPE_INVALID', 'Unknown transaction type');
        }
        if (STATUSES.indexOf(String(record.status)) === -1) {
            error('status', 'STATUS_INVALID', 'Unknown status');
        }
        if (SOURCES.indexOf(String(record.source)) === -1) {
            error('source', 'SOURCE_INVALID', 'Unknown source');
        }

        var app = String(record.paymentApp == null ? '' : record.paymentApp);
        if (app && PAYMENT_APPS.indexOf(app) === -1) {
            error('paymentApp', 'PAYMENT_APP_INVALID', 'Unknown payment app');
        }
        var method = String(record.paymentMethod == null ? '' : record.paymentMethod);
        if (method && PAYMENT_METHODS.indexOf(method) === -1) {
            error('paymentMethod', 'PAYMENT_METHOD_INVALID', 'Unknown payment method');
        }

        var date = normalizeDate(record.date);
        if (!date) {
            var dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(record.date == null ? '' : record.date));
            if (dateMatch && (Number(dateMatch[1]) < 2000 || Number(dateMatch[1]) > 2100)) {
                error('date', 'DATE_OUT_OF_RANGE', 'Date must be between 2000 and 2100');
            } else {
                error('date', 'DATE_INVALID', 'Date is invalid');
            }
        }
        if (record.time != null && String(record.time).trim() !== '' && !normalizeTime(record.time)) {
            error('time', 'TIME_INVALID', 'Time must be HH:mm');
        }

        if (type === 'expense' || type === 'income' || type === 'refund' || type === 'reversal') {
            if (!record.categoryId) {
                error('categoryId', 'CATEGORY_REQUIRED', 'Category is required');
            } else if (Array.isArray(opts.categories)) {
                var category = categoryById(opts.categories, record.categoryId);
                if (!category) {
                    error('categoryId', 'CATEGORY_UNKNOWN', 'Category does not exist');
                } else if (category.isArchived && !opts.allowArchived) {
                    error('categoryId', 'CATEGORY_ARCHIVED', 'Category is archived');
                }
            }
        }

        if (!record.accountId) {
            error('accountId', 'ACCOUNT_REQUIRED', 'Account is required');
        } else if (Array.isArray(opts.accounts)) {
            var account = accountById(opts.accounts, record.accountId);
            if (!account) {
                error('accountId', 'ACCOUNT_UNKNOWN', 'Account does not exist');
            } else if (account.isArchived && !opts.allowArchived) {
                error('accountId', 'ACCOUNT_ARCHIVED', 'Account is archived');
            }
        }

        if (type === 'transfer') {
            if (!record.transferAccountId) {
                error('transferAccountId', 'TRANSFER_ACCOUNT_REQUIRED', 'Destination account is required');
            } else if (record.transferAccountId === record.accountId) {
                error('transferAccountId', 'TRANSFER_SAME_ACCOUNT', 'Transfer accounts must differ');
            }
            if (opts.requireTransferDirection &&
                TRANSFER_DIRECTIONS.indexOf(String(record.transferDirection)) === -1) {
                error('transferDirection', 'TRANSFER_DIRECTION_INVALID', 'Transfer direction must be out or in');
            }
        }

        if (REFUND_TYPES.indexOf(type) !== -1) {
            if (!record.originalTransactionId) {
                error('originalTransactionId', 'REFUND_ORIGINAL_REQUIRED',
                    'Choose the original transaction');
            }
        }

        if (record.split != null) {
            if (type !== 'expense') {
                error('split', 'SPLIT_NOT_ALLOWED', 'Only expenses can be split');
            } else {
                var splitCheck = validateSplit(record.split, amount);
                for (var se = 0; se < splitCheck.errors.length; se++) {
                    error(
                        splitCheck.errors[se].field || 'split',
                        splitCheck.errors[se].code,
                        splitCheck.errors[se].message
                    );
                }
            }
        }

        if (String(record.notes == null ? '' : record.notes).length > LIMITS.notes) {
            error('notes', 'NOTES_TOO_LONG', 'Notes are too long');
        }
        if (String(record.merchant == null ? '' : record.merchant).length > LIMITS.merchant) {
            error('merchant', 'MERCHANT_TOO_LONG', 'Merchant name is too long');
        }
        if (String(record.reference == null ? '' : record.reference).length > LIMITS.reference) {
            error('reference', 'REFERENCE_TOO_LONG', 'Reference is too long');
        }
        if (String(record.personName == null ? '' : record.personName).length > LIMITS.person) {
            error('personName', 'PERSON_TOO_LONG', 'Person name is too long');
        }

        if (record.tags != null && !Array.isArray(record.tags)) {
            error('tags', 'TAGS_INVALID', 'Tags must be a list');
        } else if (Array.isArray(record.tags)) {
            if (record.tags.length > LIMITS.tags) {
                error('tags', 'TAGS_TOO_MANY', 'At most 10 tags are allowed');
            }
            for (var t = 0; t < record.tags.length; t++) {
                if (typeof record.tags[t] !== 'string') {
                    error('tags', 'TAG_INVALID', 'Each tag must be text');
                    break;
                }
                if (record.tags[t].length > LIMITS.tag) {
                    error('tags', 'TAG_TOO_LONG', 'Each tag must be 24 characters or fewer');
                    break;
                }
            }
        }

        if (date) {
            var tomorrow = addDaysIso(todayIso(nowMs(opts.now)), 1);
            if (date > tomorrow) {
                warning('date', 'FUTURE_DATE', 'Date is more than one day in the future');
            }
        }
        if (amount != null && amount > LARGE_AMOUNT_MINOR) {
            warning('amountMinor', 'LARGE_AMOUNT', 'Amount is unusually large');
        }
        if (record.status === 'needs_review') {
            warning('status', 'NEEDS_REVIEW', 'Transaction needs review');
        }
        if (record.isVerified === false && record.status === 'completed') {
            warning('isVerified', 'UNVERIFIED', 'Completed transaction is not verified');
        }
        if (isPlainObject(record.confidence)) {
            var fields = ['amount', 'date', 'time', 'merchant', 'reference', 'status'];
            for (var f = 0; f < fields.length; f++) {
                if (record.confidence[fields[f]] === 'low') {
                    warning('confidence', 'LOW_CONFIDENCE', 'Some parsed fields have low confidence');
                    break;
                }
            }
        }
        if (Array.isArray(opts.duplicates) && opts.duplicates.length) {
            var first = opts.duplicates[0];
            warning('', 'DUPLICATE', 'Possible duplicate (' + (first && first.strength ? first.strength : 'unknown') + ')');
        }

        return { ok: errors.length === 0, errors: errors, warnings: warnings };
    }

    // ---------------------------------------------------------------------
    // Summaries and reports
    // ---------------------------------------------------------------------

    function summarize(records, options) {
        var opts = options || {};
        var list = visibleTransactions(records, { includeDeleted: opts.includeDeleted });
        var out = {
            count: 0,
            expenseCount: 0,
            incomeCount: 0,
            transferCount: 0,
            refundCount: 0,
            reversalCount: 0,
            spentMinor: 0,
            grossSpentMinor: 0,
            refundedMinor: 0,
            receivedMinor: 0,
            netMinor: 0,
            toReviewCount: 0,
            pendingCount: 0,
            failedCount: 0,
            largestExpenseMinor: 0
        };
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            out.count += 1;
            if (record.status === 'needs_review') {
                out.toReviewCount += 1;
                continue;
            }
            if (record.status === 'pending') {
                out.pendingCount += 1;
                continue;
            }
            if (record.status === 'failed' || record.status === 'cancelled') {
                out.failedCount += 1;
                continue;
            }
            if (record.type === 'transfer') {
                out.transferCount += 1;
                continue;
            }
            var amount = toInteger(record.amountMinor);
            if (record.type === 'refund' || record.type === 'reversal') {
                if (record.status !== 'completed') continue;
                if (amount == null || amount <= 0) continue;
                out.refundedMinor += amount;
                if (record.type === 'reversal') out.reversalCount += 1;
                else out.refundCount += 1;
                continue;
            }
            if (record.type === 'expense') {
                if (SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
                if (amount == null || amount <= 0) continue;
                out.grossSpentMinor += amount;
                out.expenseCount += 1;
                if (amount > out.largestExpenseMinor) out.largestExpenseMinor = amount;
            } else if (record.type === 'income') {
                if (record.status !== 'completed') continue;
                if (amount == null || amount <= 0) continue;
                out.receivedMinor += amount;
                out.incomeCount += 1;
            }
        }
        out.spentMinor = Math.max(0, out.grossSpentMinor - out.refundedMinor);
        out.netMinor = out.receivedMinor - out.spentMinor;
        return out;
    }

    function monthlyTotals(records, months) {
        var list = Array.isArray(records) ? records : [];
        var wanted = [];
        var seen = {};
        var source = Array.isArray(months) ? months : [];
        for (var i = 0; i < source.length; i++) {
            var key = String(source[i] == null ? '' : source[i]);
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || seen[key]) continue;
            seen[key] = true;
            wanted.push(key);
        }
        wanted.sort();
        var groups = {};
        for (var r = 0; r < list.length; r++) {
            var record = list[r];
            var month = monthKey(record && record.date);
            if (!month || !seen[month]) continue;
            if (!groups[month]) groups[month] = [];
            groups[month].push(record);
        }
        var out = [];
        for (var w = 0; w < wanted.length; w++) {
            var current = wanted[w];
            var summary = summarize(groups[current] || []);
            out.push({
                month: current,
                spentMinor: summary.spentMinor,
                grossSpentMinor: summary.grossSpentMinor,
                refundedMinor: summary.refundedMinor,
                receivedMinor: summary.receivedMinor,
                netMinor: summary.netMinor,
                expenseCount: summary.expenseCount,
                incomeCount: summary.incomeCount,
                refundCount: summary.refundCount + summary.reversalCount
            });
        }
        return out;
    }

    function monthDelta(currentMinor, previousMinor) {
        var current = toInteger(currentMinor);
        var previous = toInteger(previousMinor);
        if (current == null) current = 0;
        if (previous == null) previous = 0;
        var delta = current - previous;
        return {
            currentMinor: current,
            previousMinor: previous,
            deltaMinor: delta,
            percent: previous > 0 ? Math.round((delta * 1000) / previous) / 10 : null
        };
    }

    function monthOverMonth(current, previous) {
        var now = current || {};
        var before = previous || {};
        return {
            spent: monthDelta(now.spentMinor, before.spentMinor),
            received: monthDelta(now.receivedMinor, before.receivedMinor),
            net: monthDelta(now.netMinor, before.netMinor)
        };
    }

    function categoryBreakdown(records, categories, options) {
        var list = visibleTransactions(records, { includeDeleted: options && options.includeDeleted });
        var map = {};
        var order = [];
        function ensure(key) {
            if (!map[key]) {
                map[key] = { categoryId: key, amountMinor: 0, refundedMinor: 0, count: 0 };
                order.push(key);
            }
            return map[key];
        }
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (record.type !== 'expense' || SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            var key = record.categoryId || 'other_expense';
            var entry = ensure(key);
            entry.amountMinor += amount;
            entry.count += 1;
        }
        for (var r = 0; r < list.length; r++) {
            var refund = list[r];
            if (REFUND_TYPES.indexOf(refund.type) === -1 || refund.status !== 'completed') continue;
            var refundAmount = toInteger(refund.amountMinor);
            if (refundAmount == null || refundAmount <= 0) continue;
            ensure(refund.categoryId || 'other_expense').refundedMinor += refundAmount;
        }
        var total = 0;
        var out = [];
        for (var j = 0; j < order.length; j++) {
            var item = map[order[j]];
            item.amountMinor = Math.max(0, item.amountMinor - item.refundedMinor);
            if (item.amountMinor <= 0) continue;
            total += item.amountMinor;
            out.push(item);
        }
        for (var k = 0; k < out.length; k++) {
            var row = out[k];
            var category = categoryById(categories, row.categoryId);
            row.name = category ? category.name : row.categoryId;
            row.nameHi = category ? category.nameHi : '';
            row.iconKey = category ? category.iconKey : 'bi-tag';
            row.share = total ? row.amountMinor / total : 0;
        }
        out.sort(function (a, b) {
            if (b.amountMinor !== a.amountMinor) return b.amountMinor - a.amountMinor;
            return String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' });
        });
        return out;
    }

    function dailyTotals(records, from, to) {
        var fromIso = normalizeDate(from);
        var toIso = normalizeDate(to);
        if (!fromIso || !toIso || fromIso > toIso) return [];
        var span = dateDiffDays(fromIso, toIso);
        if (span == null) return [];
        if (span > 3660) {
            toIso = addDaysIso(fromIso, 3660);
            span = 3660;
        }
        var map = {};
        var list = visibleTransactions(records);
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record) continue;
            var date = normalizeDate(record.date);
            if (!date || date < fromIso || date > toIso) continue;
            var isRefund = REFUND_TYPES.indexOf(record.type) !== -1;
            if (isRefund) {
                if (record.status !== 'completed') continue;
            } else if (record.type === 'expense') {
                if (SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
            } else if (record.type === 'income') {
                if (record.status !== 'completed') continue;
            } else {
                continue;
            }
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            if (!map[date]) map[date] = { spentMinor: 0, receivedMinor: 0, refundedMinor: 0, count: 0 };
            if (isRefund) {
                map[date].refundedMinor += amount;
            } else if (record.type === 'expense') {
                map[date].spentMinor += amount;
                map[date].count += 1;
            } else if (record.type === 'income') {
                map[date].receivedMinor += amount;
                map[date].count += 1;
            }
        }
        var out = [];
        for (var d = 0; d <= span; d++) {
            var key = addDaysIso(fromIso, d);
            var entry = map[key] || { spentMinor: 0, receivedMinor: 0, refundedMinor: 0, count: 0 };
            out.push({
                date: key,
                spentMinor: Math.max(0, entry.spentMinor - entry.refundedMinor),
                receivedMinor: entry.receivedMinor,
                count: entry.count
            });
        }
        return out;
    }

    // ---------------------------------------------------------------------
    // Budgets (Phase 2)
    // ---------------------------------------------------------------------

    function budgetWeekBounds(today) {
        var date = normalizeDate(today);
        if (!date) return null;
        var parts = dateParts(date);
        var weekday = new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
        var offset = (weekday + 6) % 7; // Monday is day 0.
        var from = addDaysIso(date, -offset);
        return { from: from, to: addDaysIso(from, 6) };
    }

    function budgetThresholdSet(raw) {
        var source = Array.isArray(raw) ? raw : BUDGET_THRESHOLDS;
        var allowed = {};
        var out = [];
        var i;
        for (i = 0; i < BUDGET_THRESHOLDS.length; i++) allowed[BUDGET_THRESHOLDS[i]] = true;
        for (i = 0; i < source.length; i++) {
            var value = toInteger(source[i]);
            if (value != null && allowed[value]) allowed[value] = false;
        }
        for (i = 0; i < BUDGET_THRESHOLDS.length; i++) {
            if (allowed[BUDGET_THRESHOLDS[i]] === false) out.push(BUDGET_THRESHOLDS[i]);
        }
        return out.length ? out : BUDGET_THRESHOLDS.slice();
    }

    function normalizeBudget(raw, now) {
        if (!isPlainObject(raw)) return null;
        var periodType = normalizeEnum(raw.periodType, BUDGET_PERIOD_TYPES, 'monthly');
        if (BUDGET_PERIOD_TYPES.indexOf(periodType) === -1) periodType = 'monthly';

        var limitMinor = toInteger(raw.limitMinor);
        if (limitMinor == null) limitMinor = toInteger(raw.amountMinor);
        if (limitMinor == null || limitMinor <= 0 || limitMinor > MAX_AMOUNT_MINOR) return null;

        var today = todayIso(now);
        var startDate = normalizeDate(raw.startDate);
        var endDate = normalizeDate(raw.endDate);
        if (!startDate) {
            if (periodType === 'monthly') {
                startDate = monthBounds(today.slice(0, 7)).from;
            } else if (periodType === 'weekly') {
                startDate = budgetWeekBounds(today).from;
            }
        }
        if (!startDate) return null;
        if (periodType === 'custom') {
            if (!endDate || endDate < startDate) return null;
            var span = dateDiffDays(startDate, endDate);
            if (span == null || span < 0 || span > BUDGET_MAX_DAYS) return null;
        } else if (endDate && endDate < startDate) {
            endDate = null;
        }

        var thresholds = budgetThresholdSet(raw.alertThresholds);
        var lastAlertedThreshold = toInteger(raw.lastAlertedThreshold);
        if (lastAlertedThreshold == null || lastAlertedThreshold < 0 ||
            lastAlertedThreshold > 100 || thresholds.indexOf(lastAlertedThreshold) === -1) {
            lastAlertedThreshold = 0;
        }
        var name = cleanText(raw.name, BUDGET_NAME_LIMIT) || 'Budget';
        var id = cleanText(raw.id, LIMITS.id) || newId('budget', now);

        return {
            id: id,
            name: name,
            categoryId: cleanText(raw.categoryId, LIMITS.id) || null,
            limitMinor: limitMinor,
            currency: 'INR',
            periodType: periodType,
            startDate: startDate,
            endDate: endDate || null,
            alertThresholds: thresholds,
            lastAlertedThreshold: lastAlertedThreshold,
            lastAlertedPeriod: cleanText(raw.lastAlertedPeriod, 40) || null,
            isActive: raw.isActive !== false,
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    function normalizeBudgets(list) {
        var source = Array.isArray(list) ? list : [];
        var out = [];
        var seen = {};
        for (var i = 0; i < source.length && out.length < BUDGET_MAX_BUDGETS; i++) {
            var budget = normalizeBudget(source[i]);
            if (!budget || seen[budget.id]) continue;
            seen[budget.id] = true;
            out.push(budget);
        }
        return out;
    }

    function validateBudget(raw, now) {
        var errors = [];
        if (!isPlainObject(raw)) {
            errors.push({ field: 'budget', code: 'BUDGET_INVALID', message: 'Budget must be an object' });
            return { ok: false, errors: errors, out: null };
        }
        var name = cleanText(raw.name, BUDGET_NAME_LIMIT);
        if (!name) {
            errors.push({ field: 'name', code: 'NAME_REQUIRED', message: 'Budget name is required' });
        }
        var limitMinor = toInteger(raw.limitMinor);
        if (limitMinor == null || limitMinor <= 0) {
            errors.push({ field: 'limitMinor', code: 'LIMIT_REQUIRED', message: 'Budget amount is required' });
        } else if (limitMinor > MAX_AMOUNT_MINOR) {
            errors.push({
                field: 'limitMinor',
                code: 'LIMIT_TOO_LARGE',
                message: 'Budget amount is above the Rs. 10 crore limit'
            });
        }
        var periodType = String(raw.periodType == null ? '' : raw.periodType).trim().toLowerCase();
        if (BUDGET_PERIOD_TYPES.indexOf(periodType) === -1) {
            errors.push({ field: 'periodType', code: 'PERIOD_INVALID', message: 'Budget period is invalid' });
        }
        if (periodType === 'custom') {
            var startDate = normalizeDate(raw.startDate);
            var endDate = normalizeDate(raw.endDate);
            if (!startDate) {
                errors.push({ field: 'startDate', code: 'DATE_REQUIRED', message: 'Start date is required' });
            }
            if (!endDate) {
                errors.push({ field: 'endDate', code: 'DATE_REQUIRED', message: 'End date is required' });
            }
            if (startDate && endDate) {
                if (endDate < startDate) {
                    errors.push({
                        field: 'endDate',
                        code: 'DATE_ORDER',
                        message: 'End date must be on or after the start date'
                    });
                } else {
                    var span = dateDiffDays(startDate, endDate);
                    if (span != null && span > BUDGET_MAX_DAYS) {
                        errors.push({
                            field: 'endDate',
                            code: 'DATE_RANGE',
                            message: 'Custom budgets can span up to one year'
                        });
                    }
                }
            }
        }
        var out = normalizeBudget(raw, now);
        if (!out && errors.length === 0) {
            errors.push({ field: 'budget', code: 'BUDGET_INVALID', message: 'Budget details are invalid' });
        }
        return { ok: errors.length === 0 && !!out, errors: errors, out: out };
    }

    function budgetPeriodBounds(budget, now) {
        if (!budget) return null;
        var periodType = BUDGET_PERIOD_TYPES.indexOf(budget.periodType) === -1
            ? 'monthly' : budget.periodType;
        var today = todayIso(now);
        var start = normalizeDate(budget.startDate);
        var end = normalizeDate(budget.endDate);
        if (end && start && end < start) end = null;

        // Anchor recurring periods to the first/last active date when the
        // budget has not started yet or has already ended. Otherwise the
        // current month/week is used.
        var anchor = today;
        if (start && today < start) anchor = start;
        else if (end && today > end) anchor = end;

        var base;
        if (periodType === 'monthly') {
            base = monthBounds(anchor.slice(0, 7));
        } else if (periodType === 'weekly') {
            base = budgetWeekBounds(anchor);
        } else {
            if (!start || !end || end < start) return null;
            base = { from: start, to: end };
        }
        if (!base) return null;

        var from = start && start > base.from ? start : base.from;
        var to = end && end < base.to ? end : base.to;
        if (from > to) return null;

        var status = 'active';
        if (budget.isActive === false) status = 'paused';
        else if (today < start) status = 'upcoming';
        else if (end && today > end) status = 'ended';
        else if (today < from) status = 'upcoming';
        else if (today > to) status = 'ended';

        var periodKey;
        if (periodType === 'monthly') periodKey = base.from.slice(0, 7);
        else if (periodType === 'weekly') periodKey = 'w_' + base.from;
        else periodKey = 'c_' + base.from + '_' + base.to;

        return {
            periodType: periodType,
            from: from,
            to: to,
            periodFrom: base.from,
            periodTo: base.to,
            periodKey: periodKey,
            status: status,
            today: today
        };
    }

    function budgetCategoryFilter(categories, categoryId) {
        if (!categoryId) return null;
        var allowed = {};
        allowed[categoryId] = true;
        var list = Array.isArray(categories) ? categories : [];
        for (var pass = 0; pass < list.length; pass++) {
            var changed = false;
            for (var i = 0; i < list.length; i++) {
                var category = list[i];
                if (!category || !category.id || allowed[category.id]) continue;
                if (category.parentId && allowed[category.parentId]) {
                    allowed[category.id] = true;
                    changed = true;
                }
            }
            if (!changed) break;
        }
        return allowed;
    }

    function budgetSpentMinor(records, budget, categories, bounds) {
        if (!budget || !bounds) return 0;
        var allowed = budgetCategoryFilter(categories, budget.categoryId);
        var list = visibleTransactions(records);
        var spent = 0;
        var refunded = 0;
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record) continue;
            var isRefund = REFUND_TYPES.indexOf(record.type) !== -1;
            if (!isRefund && record.type !== 'expense') continue;
            if (isRefund) {
                if (record.status !== 'completed') continue;
            } else if (SPEND_STATUSES.indexOf(String(record.status)) === -1) {
                continue;
            }
            var date = normalizeDate(record.date);
            if (!date || date < bounds.from || date > bounds.to) continue;
            if (allowed && !allowed[record.categoryId || 'other_expense']) continue;
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            if (isRefund) refunded += amount;
            else spent += amount;
        }
        return Math.max(0, spent - refunded);
    }

    function budgetProgress(records, budget, categories, now) {
        if (!budget) return null;
        var bounds = budgetPeriodBounds(budget, now);
        if (!bounds) return null;
        var spent = budgetSpentMinor(records, budget, categories, bounds);
        var limit = toInteger(budget.limitMinor) || 0;
        var percent = limit > 0 ? (spent / limit) * 100 : 0;
        var remaining = limit - spent;
        var crossed = 0;
        var thresholds = Array.isArray(budget.alertThresholds)
            ? budget.alertThresholds : BUDGET_THRESHOLDS;
        for (var i = 0; i < thresholds.length; i++) {
            var threshold = toInteger(thresholds[i]);
            if (threshold != null && percent >= threshold && threshold > crossed) {
                crossed = threshold;
            }
        }
        var level = 'ok';
        if (bounds.status !== 'active') level = bounds.status;
        else if (limit > 0 && spent >= limit) level = 'over';
        else if (percent >= 90) level = 'critical';
        else if (percent >= 75) level = 'warning';
        else if (percent >= 50) level = 'watch';

        return {
            budget: budget,
            bounds: bounds,
            spentMinor: spent,
            limitMinor: limit,
            remainingMinor: remaining,
            percent: percent,
            percentRounded: Math.round(percent),
            ratio: limit > 0 ? spent / limit : 0,
            threshold: crossed,
            level: level,
            isOver: limit > 0 && spent >= limit
        };
    }

    function budgetProgressList(records, budgets, categories, now) {
        var list = Array.isArray(budgets) ? budgets : [];
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var progress = budgetProgress(records, list[i], categories, now);
            if (progress) out.push(progress);
        }
        return out;
    }

    function budgetNextAlert(progress, lastThreshold) {
        if (!progress || !progress.budget) return null;
        if (progress.bounds && progress.bounds.status !== 'active') return null;
        var last = toInteger(lastThreshold);
        if (last == null || last < 0) last = 0;
        if (progress.threshold > last) return progress.threshold;
        return null;
    }

    function budgetUpdatedMs(budget) {
        var parsed = Date.parse(budget && budget.updatedAt ? budget.updatedAt : '');
        return isFinite(parsed) ? parsed : 0;
    }

    function mergeBudgets(current, incoming) {
        var result = { budgets: [], added: 0, updated: 0, kept: 0 };
        var currentList = normalizeBudgets(current);
        var incomingList = normalizeBudgets(incoming);
        var index = {};
        var i;
        for (i = 0; i < currentList.length; i++) {
            result.budgets.push(currentList[i]);
            index[currentList[i].id] = currentList[i];
        }
        for (i = 0; i < incomingList.length; i++) {
            var budget = incomingList[i];
            var existing = index[budget.id];
            if (!existing) {
                result.budgets.push(budget);
                index[budget.id] = budget;
                result.added += 1;
            } else if (budgetUpdatedMs(budget) > budgetUpdatedMs(existing)) {
                for (var j = 0; j < result.budgets.length; j++) {
                    if (result.budgets[j].id === budget.id) {
                        result.budgets[j] = budget;
                        break;
                    }
                }
                index[budget.id] = budget;
                result.updated += 1;
            } else {
                result.kept += 1;
            }
        }
        return result;
    }

    // ---------------------------------------------------------------------
    // Recurring rules (Phase 2)
    //
    // A rule is a template for a planned payment. It never writes a completed
    // transaction on its own: the UI shows the due plan and the user records
    // or skips it. nextDueDate is the current occurrence; dayOfMonth keeps the
    // original day so month-end rules recover after a short February.
    // ---------------------------------------------------------------------

    function recurringDaysInMonth(year, month) {
        return new Date(Date.UTC(year, month, 0)).getUTCDate();
    }

    function recurringDayOfMonth(value, fallbackDate) {
        var day = toInteger(value);
        if (day != null && day >= 1 && day <= 31) return day;
        var parts = dateParts(fallbackDate);
        return parts ? parts.d : 1;
    }

    function normalizeRecurringRule(raw, now) {
        if (!isPlainObject(raw)) return null;

        var type = normalizeEnum(raw.type, RECURRING_TYPES, 'expense');
        if (RECURRING_TYPES.indexOf(type) === -1) return null;

        var amountMinor = toInteger(raw.amountMinor);
        if (amountMinor == null && raw.amount != null) {
            amountMinor = parseAmountToMinor(raw.amount);
        }
        if (amountMinor == null || amountMinor <= 0 || amountMinor > MAX_AMOUNT_MINOR) {
            return null;
        }

        var frequency = normalizeEnum(raw.frequency, RECURRING_FREQUENCIES, 'monthly');
        if (RECURRING_FREQUENCIES.indexOf(frequency) === -1) return null;

        var intervalValue = toInteger(raw.intervalValue);
        if (intervalValue == null || intervalValue < 1) intervalValue = 1;
        if (intervalValue > RECURRING_MAX_INTERVAL) return null;

        var nextDueDate = normalizeDate(raw.nextDueDate);
        if (!nextDueDate) return null;

        // Keep an end date even when the next due date has already passed it;
        // the rule then reads as ended instead of silently losing its stop date.
        var endDate = normalizeDate(raw.endDate);

        var reminderRaw = isPlainObject(raw.reminder) ? raw.reminder : {};
        var daysBefore = toInteger(reminderRaw.daysBefore);
        if (daysBefore == null || daysBefore < 0) daysBefore = 0;
        if (daysBefore > RECURRING_MAX_REMINDER_DAYS) {
            daysBefore = RECURRING_MAX_REMINDER_DAYS;
        }
        var reminderTime = normalizeTime(reminderRaw.time) || '09:00';

        var id = cleanText(raw.id, LIMITS.id) || newId('rule', now);
        var name = cleanText(raw.name, RECURRING_NAME_LIMIT) || 'Recurring payment';
        var categoryId = cleanText(raw.categoryId, LIMITS.id) ||
            (type === 'income' ? 'other_income' : 'other_expense');
        var accountId = cleanText(raw.accountId, LIMITS.id) || 'acc_cash';

        return {
            id: id,
            name: name,
            type: type,
            amountMinor: amountMinor,
            currency: 'INR',
            categoryId: categoryId,
            accountId: accountId,
            merchant: cleanText(raw.merchant, LIMITS.merchant),
            frequency: frequency,
            intervalValue: intervalValue,
            dayOfMonth: recurringDayOfMonth(raw.dayOfMonth, nextDueDate),
            nextDueDate: nextDueDate,
            endDate: endDate || null,
            reminder: {
                enabled: reminderRaw.enabled === true,
                daysBefore: daysBefore,
                time: reminderTime
            },
            isActive: raw.isActive !== false,
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    function normalizeRecurringRules(list) {
        var source = Array.isArray(list) ? list : [];
        var out = [];
        var seen = {};
        for (var i = 0; i < source.length && out.length < RECURRING_MAX_RULES; i++) {
            var rule = normalizeRecurringRule(source[i]);
            if (!rule || seen[rule.id]) continue;
            seen[rule.id] = true;
            out.push(rule);
        }
        return out;
    }

    function validateRecurringRule(raw, now) {
        var errors = [];
        if (!isPlainObject(raw)) {
            errors.push({
                field: 'rule',
                code: 'RULE_INVALID',
                message: 'Recurring rule must be an object'
            });
            return { ok: false, errors: errors, out: null };
        }

        var name = cleanText(raw.name, RECURRING_NAME_LIMIT);
        if (!name) {
            errors.push({ field: 'name', code: 'NAME_REQUIRED', message: 'Rule name is required' });
        }

        var type = String(raw.type == null ? '' : raw.type).trim().toLowerCase();
        if (RECURRING_TYPES.indexOf(type) === -1) {
            errors.push({ field: 'type', code: 'TYPE_INVALID', message: 'Rule type is invalid' });
        }

        var amountMinor = toInteger(raw.amountMinor);
        if (amountMinor == null && raw.amount != null) {
            amountMinor = parseAmountToMinor(raw.amount);
        }
        if (amountMinor == null || amountMinor <= 0) {
            errors.push({
                field: 'amountMinor',
                code: 'AMOUNT_REQUIRED',
                message: 'Amount is required'
            });
        } else if (amountMinor > MAX_AMOUNT_MINOR) {
            errors.push({
                field: 'amountMinor',
                code: 'AMOUNT_TOO_LARGE',
                message: 'Amount is above the Rs. 10 crore limit'
            });
        }

        var frequency = String(raw.frequency == null ? '' : raw.frequency).trim().toLowerCase();
        if (RECURRING_FREQUENCIES.indexOf(frequency) === -1) {
            errors.push({
                field: 'frequency',
                code: 'FREQUENCY_INVALID',
                message: 'Frequency is invalid'
            });
        }

        var intervalValue = toInteger(raw.intervalValue);
        if (intervalValue == null || intervalValue < 1 ||
            intervalValue > RECURRING_MAX_INTERVAL) {
            errors.push({
                field: 'intervalValue',
                code: 'INTERVAL_INVALID',
                message: 'Repeat interval must be between 1 and 365'
            });
        }

        var nextDueDate = normalizeDate(raw.nextDueDate);
        if (!nextDueDate) {
            errors.push({
                field: 'nextDueDate',
                code: 'DATE_REQUIRED',
                message: 'Next due date is required'
            });
        }

        var endDate = normalizeDate(raw.endDate);
        if (raw.endDate != null && String(raw.endDate).trim() && !endDate) {
            errors.push({
                field: 'endDate',
                code: 'DATE_INVALID',
                message: 'End date is invalid'
            });
        } else if (nextDueDate && endDate && endDate < nextDueDate &&
            raw.isActive !== false) {
            errors.push({
                field: 'endDate',
                code: 'DATE_ORDER',
                message: 'End date must be on or after the next due date'
            });
        }

        var reminder = isPlainObject(raw.reminder) ? raw.reminder : {};
        if (reminder.enabled === true) {
            var daysBefore = toInteger(reminder.daysBefore);
            if (daysBefore == null || daysBefore < 0 ||
                daysBefore > RECURRING_MAX_REMINDER_DAYS) {
                errors.push({
                    field: 'reminderDays',
                    code: 'REMINDER_DAYS_INVALID',
                    message: 'Reminder days must be between 0 and 30'
                });
            }
            if (reminder.time != null && String(reminder.time).trim() &&
                !normalizeTime(reminder.time)) {
                errors.push({
                    field: 'reminderTime',
                    code: 'REMINDER_TIME_INVALID',
                    message: 'Reminder time is invalid'
                });
            }
        }

        var out = normalizeRecurringRule(raw, now);
        if (!out && errors.length === 0) {
            errors.push({
                field: 'rule',
                code: 'RULE_INVALID',
                message: 'Recurring rule details are invalid'
            });
        }
        return { ok: errors.length === 0 && !!out, errors: errors, out: out };
    }

    function recurringAdvanceDate(rule, fromDate) {
        if (!rule) return '';
        var from = normalizeDate(fromDate);
        if (!from) return '';
        var parts = dateParts(from);
        if (!parts) return '';

        var frequency = RECURRING_FREQUENCIES.indexOf(rule.frequency) === -1
            ? 'monthly' : rule.frequency;
        var interval = toInteger(rule.intervalValue);
        if (interval == null || interval < 1) interval = 1;
        if (interval > RECURRING_MAX_INTERVAL) interval = RECURRING_MAX_INTERVAL;

        if (frequency === 'daily' || frequency === 'custom') {
            return addDaysIso(from, interval);
        }
        if (frequency === 'weekly') {
            return addDaysIso(from, interval * 7);
        }
        if (frequency === 'monthly') {
            var index = (parts.y * 12) + (parts.m - 1) + interval;
            var year = Math.floor(index / 12);
            var month = (index % 12) + 1;
            if (year < 2000 || year > 2100) return '';
            var day = recurringDayOfMonth(rule.dayOfMonth, from);
            var last = recurringDaysInMonth(year, month);
            if (day > last) day = last;
            return year + '-' + pad2(month) + '-' + pad2(day);
        }

        var nextYear = parts.y + interval;
        if (nextYear < 2000 || nextYear > 2100) return '';
        var nextDay = recurringDayOfMonth(rule.dayOfMonth, from);
        var nextLast = recurringDaysInMonth(nextYear, parts.m);
        if (nextDay > nextLast) nextDay = nextLast;
        return nextYear + '-' + pad2(parts.m) + '-' + pad2(nextDay);
    }

    // Advance past the occurrence and, optionally, past today so recording or
    // skipping an overdue rule does not create a pile of missed cycles.
    function recurringNextDueAfter(rule, fromDate, now) {
        if (!rule) return '';
        var next = recurringAdvanceDate(rule, fromDate);
        if (!next) return '';
        var today = todayIso(now);
        var frequency = rule.frequency;
        var interval = toInteger(rule.intervalValue);
        if (interval == null || interval < 1) interval = 1;

        if (frequency === 'daily' || frequency === 'custom' || frequency === 'weekly') {
            var step = frequency === 'weekly' ? interval * 7 : interval;
            if (next <= today) {
                var diff = dateDiffDays(next, today);
                if (diff != null && diff >= 0) {
                    var jumps = Math.floor(diff / step) + 1;
                    next = addDaysIso(next, jumps * step);
                }
            }
        } else {
            var guard = 0;
            while (next && next <= today && guard < 2400) {
                var candidate = recurringAdvanceDate(rule, next);
                if (!candidate) break;
                next = candidate;
                guard += 1;
            }
        }

        // An end date in the past leaves the rule ended; keep the calculated
        // date so the UI can show why it stopped.
        return next;
    }

    function recurringRuleStatus(rule, now) {
        if (!rule) return 'paused';
        var due = normalizeDate(rule.nextDueDate);
        if (!due) return 'ended';
        var endDate = normalizeDate(rule.endDate);
        if (endDate && due > endDate) return 'ended';
        if (rule.isActive === false) return 'paused';
        if (due <= todayIso(now)) return 'due';
        return 'upcoming';
    }

    function recurringDaysUntilDue(rule, now) {
        var due = normalizeDate(rule && rule.nextDueDate);
        if (!due) return null;
        return dateDiffDays(todayIso(now), due);
    }

    function recurringReminderDate(rule) {
        if (!rule || !rule.reminder || rule.reminder.enabled !== true) return '';
        var due = normalizeDate(rule.nextDueDate);
        if (!due) return '';
        var days = toInteger(rule.reminder.daysBefore);
        if (days == null || days < 0) days = 0;
        if (days > RECURRING_MAX_REMINDER_DAYS) days = RECURRING_MAX_REMINDER_DAYS;
        return addDaysIso(due, -days);
    }

    function recurringReminderAt(rule) {
        var date = recurringReminderDate(rule);
        if (!date) return null;
        var parts = dateParts(date);
        if (!parts) return null;
        var time = normalizeTime(rule.reminder && rule.reminder.time) || '09:00';
        var segments = time.split(':');
        var at = new Date(
            parts.y, parts.m - 1, parts.d,
            Number(segments[0]), Number(segments[1]), 0, 0
        );
        if (isNaN(at.getTime())) return null;
        return {
            date: date,
            time: time,
            at: at.getTime(),
            dueDate: normalizeDate(rule.nextDueDate)
        };
    }

    function recurringPlan(rule, now) {
        var normalized = normalizeRecurringRule(rule, now);
        if (!normalized) return null;
        var status = recurringRuleStatus(normalized, now);
        var today = todayIso(now);
        var dueDate = normalizeDate(normalized.nextDueDate);
        return {
            ruleId: normalized.id,
            rule: normalized,
            dueDate: dueDate,
            status: status,
            isDue: status === 'due',
            isOverdue: status === 'due' && !!dueDate && dueDate < today,
            daysUntilDue: recurringDaysUntilDue(normalized, now),
            reminderDate: recurringReminderDate(normalized),
            reminderAt: recurringReminderAt(normalized)
        };
    }

    function recurringRecordedTransaction(rule, now) {
        var source = normalizeRecurringRule(rule, now);
        if (!source) return null;
        var dueDate = normalizeDate(source.nextDueDate);
        if (!dueDate) return null;
        return createTransaction({
            type: source.type,
            status: 'completed',
            amountMinor: source.amountMinor,
            date: dueDate,
            merchant: source.merchant || source.name,
            categoryId: source.categoryId,
            accountId: source.accountId,
            notes: source.name,
            source: 'recurring',
            isVerified: true,
            recurringRuleId: source.id
        }, now);
    }

    function recurringAdvanceRule(rule, now) {
        var source = normalizeRecurringRule(rule, now);
        if (!source) return null;
        var dueDate = normalizeDate(source.nextDueDate);
        if (!dueDate) return null;
        var next = recurringAdvanceDate(source, dueDate);
        return recurringRuleWithNext(source, next, now);
    }

    // Skip is stronger than record: it jumps past today so a rule that was
    // ignored for several cycles does not demand one tap per missed cycle.
    function recurringSkipRule(rule, now) {
        var source = normalizeRecurringRule(rule, now);
        if (!source) return null;
        var dueDate = normalizeDate(source.nextDueDate);
        if (!dueDate) return null;
        var next = recurringNextDueAfter(source, dueDate, now);
        return recurringRuleWithNext(source, next, now);
    }

    function recurringRuleWithNext(source, next, now) {
        if (!source || !next) return null;
        var copy = extend({}, source);
        copy.nextDueDate = next;
        if (normalizeDate(source.endDate) && next > normalizeDate(source.endDate)) {
            copy.isActive = false;
        }
        copy.updatedAt = nowIso(now);
        return normalizeRecurringRule(copy, now);
    }

    function recurringUpdatedMs(rule) {
        var parsed = Date.parse(rule && rule.updatedAt ? rule.updatedAt : '');
        return isFinite(parsed) ? parsed : 0;
    }

    function mergeRecurringRules(current, incoming) {
        var result = { rules: [], added: 0, updated: 0, kept: 0 };
        var currentList = normalizeRecurringRules(current);
        var incomingList = normalizeRecurringRules(incoming);
        var index = {};
        var i;
        for (i = 0; i < currentList.length; i++) {
            result.rules.push(currentList[i]);
            index[currentList[i].id] = currentList[i];
        }
        for (i = 0; i < incomingList.length; i++) {
            var rule = incomingList[i];
            var existing = index[rule.id];
            if (!existing) {
                result.rules.push(rule);
                index[rule.id] = rule;
                result.added += 1;
            } else if (recurringUpdatedMs(rule) > recurringUpdatedMs(existing)) {
                for (var j = 0; j < result.rules.length; j++) {
                    if (result.rules[j].id === rule.id) {
                        result.rules[j] = rule;
                        break;
                    }
                }
                index[rule.id] = rule;
                result.updated += 1;
            } else {
                result.kept += 1;
            }
        }
        return result;
    }

    function groupByDate(records) {
        var list = visibleTransactions(records);
        var map = {};
        var order = [];
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            var date = normalizeDate(record.date) || '0000-00-00';
            if (!map[date]) {
                map[date] = { date: date, records: [], spentMinor: 0, receivedMinor: 0, refundedMinor: 0 };
                order.push(date);
            }
            map[date].records.push(record);
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            if (REFUND_TYPES.indexOf(record.type) !== -1) {
                if (record.status !== 'completed') continue;
                map[date].refundedMinor += amount;
            } else if (record.type === 'expense' &&
                SPEND_STATUSES.indexOf(String(record.status)) !== -1) {
                map[date].spentMinor += amount;
            } else if (record.type === 'income' && record.status === 'completed') {
                map[date].receivedMinor += amount;
            }
        }
        var out = [];
        for (var j = 0; j < order.length; j++) {
            var group = map[order[j]];
            group.spentMinor = Math.max(0, group.spentMinor - group.refundedMinor);
            delete group.refundedMinor;
            group.records.sort(function (a, b) {
                var at = a.time || '';
                var bt = b.time || '';
                if (at !== bt) return at < bt ? 1 : -1;
                var ac = a.createdAt || '';
                var bc = b.createdAt || '';
                if (ac !== bc) return ac < bc ? 1 : -1;
                return String(a.id).localeCompare(String(b.id));
            });
            out.push(group);
        }
        out.sort(function (a, b) {
            if (a.date === b.date) return 0;
            return a.date < b.date ? 1 : -1;
        });
        return out;
    }

    function accountFlows(records, accounts) {
        var list = visibleTransactions(records, { includeTransferIn: true });
        var map = {};
        var order = [];
        var source = Array.isArray(accounts) ? accounts : [];
        for (var i = 0; i < source.length; i++) {
            var account = source[i];
            if (!account || !account.id) continue;
            map[account.id] = {
                accountId: account.id,
                name: account.name || account.id,
                nameHi: account.nameHi || '',
                inflowMinor: 0,
                outflowMinor: 0,
                netMinor: 0,
                count: 0
            };
            order.push(account.id);
        }
        function ensure(id) {
            if (!id) return null;
            if (!map[id]) {
                map[id] = {
                    accountId: id,
                    name: id,
                    nameHi: '',
                    inflowMinor: 0,
                    outflowMinor: 0,
                    netMinor: 0,
                    count: 0
                };
                order.push(id);
            }
            return map[id];
        }
        function add(entry, inflow, outflow, amount) {
            if (!entry) return;
            if (inflow) entry.inflowMinor += amount;
            if (outflow) entry.outflowMinor += amount;
            entry.count += 1;
        }
        for (var j = 0; j < list.length; j++) {
            var record = list[j];
            if (record.type === 'expense') {
                if (SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
            } else if (record.status !== 'completed') {
                continue;
            }
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            if (record.type === 'expense') {
                add(ensure(record.accountId), false, true, amount);
            } else if (record.type === 'income') {
                add(ensure(record.accountId), true, false, amount);
            } else if (record.type === 'refund' || record.type === 'reversal') {
                add(ensure(record.accountId), true, false, amount);
            } else if (record.type === 'transfer') {
                if (record.transferDirection === 'in') continue;
                add(ensure(record.accountId), false, true, amount);
                add(ensure(record.transferAccountId), true, false, amount);
            }
        }
        var out = [];
        for (var k = 0; k < order.length; k++) {
            var entry = map[order[k]];
            entry.netMinor = entry.inflowMinor - entry.outflowMinor;
            out.push(entry);
        }
        return out;
    }

    function merchantBreakdown(records) {
        var list = visibleTransactions(records);
        var map = {};
        var order = [];
        function ensure(key, label) {
            if (!map[key]) {
                map[key] = {
                    key: key,
                    label: label,
                    amountMinor: 0,
                    refundedMinor: 0,
                    count: 0
                };
                order.push(key);
            }
            return map[key];
        }
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (record.type !== 'expense' || SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            var key = merchantKey(record.merchant);
            if (!key) continue;
            var entry = ensure(key, cleanText(record.merchant, LIMITS.merchant));
            entry.amountMinor += amount;
            entry.count += 1;
        }
        for (var r = 0; r < list.length; r++) {
            var refund = list[r];
            if (REFUND_TYPES.indexOf(refund.type) === -1 || refund.status !== 'completed') continue;
            var refundAmount = toInteger(refund.amountMinor);
            if (refundAmount == null || refundAmount <= 0) continue;
            var refundKey = merchantKey(refund.merchant);
            if (!refundKey) continue;
            ensure(refundKey, cleanText(refund.merchant, LIMITS.merchant)).refundedMinor += refundAmount;
        }
        var total = 0;
        var out = [];
        for (var j = 0; j < order.length; j++) {
            var item = map[order[j]];
            item.amountMinor = Math.max(0, item.amountMinor - item.refundedMinor);
            if (item.amountMinor <= 0) continue;
            total += item.amountMinor;
            out.push(item);
        }
        for (var k = 0; k < out.length; k++) {
            out[k].share = total ? out[k].amountMinor / total : 0;
        }
        out.sort(function (a, b) {
            if (b.amountMinor !== a.amountMinor) return b.amountMinor - a.amountMinor;
            return String(a.label).localeCompare(String(b.label), 'en', { sensitivity: 'base' });
        });
        return out;
    }

    function paymentAppBreakdown(records) {
        return paymentFieldBreakdown(records, 'paymentApp');
    }

    function paymentMethodBreakdown(records) {
        return paymentFieldBreakdown(records, 'paymentMethod');
    }

    function paymentFieldBreakdown(records, field) {
        var list = visibleTransactions(records);
        var map = {};
        var order = [];
        function ensure(key) {
            if (!map[key]) {
                map[key] = { key: key, label: key, amountMinor: 0, refundedMinor: 0, count: 0 };
                order.push(key);
            }
            return map[key];
        }
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (record.type !== 'expense' || SPEND_STATUSES.indexOf(String(record.status)) === -1) continue;
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            var key = String(record[field] || 'unknown');
            var entry = ensure(key);
            entry.amountMinor += amount;
            entry.count += 1;
        }
        for (var r = 0; r < list.length; r++) {
            var refund = list[r];
            if (REFUND_TYPES.indexOf(refund.type) === -1 || refund.status !== 'completed') continue;
            var refundAmount = toInteger(refund.amountMinor);
            if (refundAmount == null || refundAmount <= 0) continue;
            ensure(String(refund[field] || 'unknown')).refundedMinor += refundAmount;
        }
        var total = 0;
        var out = [];
        for (var j = 0; j < order.length; j++) {
            var item = map[order[j]];
            item.amountMinor = Math.max(0, item.amountMinor - item.refundedMinor);
            if (item.amountMinor <= 0) continue;
            total += item.amountMinor;
            out.push(item);
        }
        for (var k = 0; k < out.length; k++) {
            out[k].share = total ? out[k].amountMinor / total : 0;
        }
        out.sort(function (a, b) {
            if (b.amountMinor !== a.amountMinor) return b.amountMinor - a.amountMinor;
            return String(a.key).localeCompare(String(b.key));
        });
        return out;
    }

    // Person-wise spending summary for reports. Only explicit person tags
    // (personId/personName) count; split participants are bill-split notes,
    // not person tags, so they never create or duplicate a person row.
    // Completed refunds/reversals net against the tagged person (inheriting
    // the original's tag when the refund itself is untagged), matching the
    // category/merchant/payment netting policy.
    function personTagOf(record, peopleById) {
        if (!record) return null;
        var pid = record.personId ? String(record.personId) : '';
        var directory = pid && peopleById[pid] ? peopleById[pid] : null;
        var pname = cleanText(record.personName, LIMITS.person);
        if (pid) {
            return {
                key: 'id:' + pid,
                personId: pid,
                name: directory ? directory.displayName : (pname || pid)
            };
        }
        if (pname) {
            return {
                key: 'name:' + pname.toLowerCase(),
                personId: '',
                name: pname
            };
        }
        return null;
    }

    function personBreakdown(records, people) {
        var list = visibleTransactions(records);
        var peopleById = {};
        var sourcePeople = Array.isArray(people) ? people : [];
        for (var p = 0; p < sourcePeople.length; p++) {
            var rawPerson = sourcePeople[p];
            if (!rawPerson || !rawPerson.id) continue;
            var personId = String(rawPerson.id);
            if (peopleById[personId]) continue;
            var displayName = cleanText(
                rawPerson.displayName != null ? rawPerson.displayName : rawPerson.name,
                PERSON_NAME_LIMIT
            );
            peopleById[personId] = {
                displayName: displayName || personId
            };
        }

        var byId = {};
        for (var b = 0; b < list.length; b++) {
            if (list[b] && list[b].id && !byId[String(list[b].id)]) {
                byId[String(list[b].id)] = list[b];
            }
        }

        var map = {};
        var order = [];
        function ensure(tag) {
            if (!map[tag.key]) {
                map[tag.key] = {
                    key: tag.key,
                    personId: tag.personId,
                    name: tag.name,
                    amountMinor: 0,
                    refundedMinor: 0,
                    count: 0
                };
                order.push(tag.key);
            }
            return map[tag.key];
        }

        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record) continue;
            if (record.type === 'expense' &&
                SPEND_STATUSES.indexOf(String(record.status)) !== -1) {
                var amount = toInteger(record.amountMinor);
                if (amount == null || amount <= 0) continue;
                var expenseTag = personTagOf(record, peopleById);
                if (!expenseTag) continue;
                var expenseEntry = ensure(expenseTag);
                expenseEntry.amountMinor += amount;
                expenseEntry.count += 1;
                continue;
            }
            if (REFUND_TYPES.indexOf(record.type) === -1 || record.status !== 'completed') {
                continue;
            }
            var refundAmount = toInteger(record.amountMinor);
            if (refundAmount == null || refundAmount <= 0) continue;
            var refundTag = personTagOf(record, peopleById);
            if (!refundTag && record.originalTransactionId) {
                var original = byId[String(record.originalTransactionId)];
                if (original) refundTag = personTagOf(original, peopleById);
            }
            if (!refundTag) continue;
            ensure(refundTag).refundedMinor += refundAmount;
        }

        var total = 0;
        var out = [];
        for (var j = 0; j < order.length; j++) {
            var item = map[order[j]];
            item.amountMinor = Math.max(0, item.amountMinor - item.refundedMinor);
            if (item.amountMinor <= 0) continue;
            total += item.amountMinor;
            out.push(item);
        }
        for (var k = 0; k < out.length; k++) {
            out[k].share = total ? out[k].amountMinor / total : 0;
        }
        out.sort(function (a, b) {
            if (b.amountMinor !== a.amountMinor) return b.amountMinor - a.amountMinor;
            var an = String(a.name).toLowerCase();
            var bn = String(b.name).toLowerCase();
            if (an < bn) return -1;
            if (an > bn) return 1;
            return 0;
        });
        return out;
    }

    // ---------------------------------------------------------------------
    // People and Khata links (Phase 2)
    //
    // A person is only a directory entry. Udhaar balances are derived from
    // the existing Khata bills through one ledger party key, never from a
    // second copy of the amount. Tagged expenses are informational and are
    // never added to the Khata balance.
    // ---------------------------------------------------------------------

    function rupeesToMinor(value) {
        var n = Number(value);
        if (!isFinite(n) || n < 0) return 0;
        var scaled = n * 100;
        if (!isFinite(scaled) || scaled > Number.MAX_SAFE_INTEGER) return 0;
        return Math.floor(scaled + 0.5 + Number.EPSILON * Math.max(1, scaled));
    }

    function personPartyKeyFromName(displayName, phoneLabel) {
        var digits = String(phoneLabel == null ? '' : phoneLabel).replace(/\D/g, '');
        while (digits.charAt(0) === '0') digits = digits.slice(1);
        if (digits.length >= 10) return 'p:' + digits.slice(-10);
        var name = String(displayName == null ? '' : displayName)
            .trim().toLowerCase().replace(/\s+/g, ' ');
        return name ? 'n:' + name : '';
    }

    function ledgerBillPartyKey(bill) {
        if (!bill) return 'n:unknown';
        var key = personPartyKeyFromName(bill.party, bill.phone);
        return key || 'n:unknown';
    }

    function normalizePerson(raw, now) {
        if (!isPlainObject(raw)) return null;
        var displayName = cleanText(
            raw.displayName != null ? raw.displayName : raw.name,
            PERSON_NAME_LIMIT
        );
        if (!displayName) return null;
        var id = cleanText(raw.id, LIMITS.id) || newId('person', now);
        var partyKey = cleanText(raw.ledgerPartyKey, PERSON_PARTY_KEY_LIMIT);
        if (partyKey && !/^(p:\d{10}|n:.+)$/.test(partyKey)) partyKey = '';
        return {
            id: id,
            displayName: displayName,
            phoneLabel: cleanText(raw.phoneLabel != null ? raw.phoneLabel : raw.phone,
                PERSON_PHONE_LIMIT),
            notes: cleanText(raw.notes, PERSON_NOTES_LIMIT),
            ledgerPartyKey: partyKey || null,
            isArchived: raw.isArchived === true,
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    function normalizePeople(list) {
        var source = Array.isArray(list) ? list : [];
        var out = [];
        var seenIds = {};
        var seenLinks = {};
        for (var i = 0; i < source.length && out.length < PEOPLE_MAX_PEOPLE; i++) {
            var person = normalizePerson(source[i]);
            if (!person || seenIds[person.id]) continue;
            seenIds[person.id] = true;
            if (person.ledgerPartyKey) {
                if (seenLinks[person.ledgerPartyKey]) {
                    // One Khata party can only back one person, otherwise the
                    // same udhaar would appear on two cards.
                    person.ledgerPartyKey = null;
                } else {
                    seenLinks[person.ledgerPartyKey] = true;
                }
            }
            out.push(person);
        }
        return out;
    }

    function validatePerson(raw, now, options) {
        var errors = [];
        var opts = options || {};
        var source = isPlainObject(raw) ? raw : {};
        var displayName = cleanText(
            source.displayName != null ? source.displayName : source.name,
            PERSON_NAME_LIMIT + 1
        );
        if (!displayName) {
            errors.push({ field: 'displayName', code: 'NAME_REQUIRED', message: 'Name is required' });
        } else if (displayName.length > PERSON_NAME_LIMIT) {
            errors.push({ field: 'displayName', code: 'NAME_TOO_LONG', message: 'Name is too long' });
        }
        var phone = cleanText(source.phoneLabel != null ? source.phoneLabel : source.phone,
            PERSON_PHONE_LIMIT + 1);
        if (phone.length > PERSON_PHONE_LIMIT) {
            errors.push({ field: 'phoneLabel', code: 'PHONE_TOO_LONG', message: 'Phone is too long' });
        }
        var notes = cleanText(source.notes, PERSON_NOTES_LIMIT + 1);
        if (notes.length > PERSON_NOTES_LIMIT) {
            errors.push({ field: 'notes', code: 'NOTES_TOO_LONG', message: 'Notes are too long' });
        }
        var partyKey = cleanText(source.ledgerPartyKey, PERSON_PARTY_KEY_LIMIT + 1);
        if (partyKey && !/^(p:\d{10}|n:.+)$/.test(partyKey)) {
            errors.push({
                field: 'ledgerPartyKey',
                code: 'LEDGER_LINK_INVALID',
                message: 'Khata link is invalid'
            });
        }
        if (partyKey && Array.isArray(opts.people)) {
            var peers = normalizePeople(opts.people);
            var selfId = cleanText(source.id, LIMITS.id);
            for (var i = 0; i < peers.length; i++) {
                if (peers[i].id !== selfId && peers[i].ledgerPartyKey === partyKey) {
                    errors.push({
                        field: 'ledgerPartyKey',
                        code: 'LEDGER_ALREADY_LINKED',
                        message: 'This Khata party is already linked to another person'
                    });
                    break;
                }
            }
        }
        var out = normalizePerson(source, now);
        return { ok: errors.length === 0 && !!out, errors: errors, out: out };
    }

    function mergePeople(current, incoming) {
        var result = { people: [], added: 0, updated: 0, kept: 0, unlinked: 0 };
        var currentList = normalizePeople(current);
        var incomingList = normalizePeople(incoming);
        var index = {};
        var i;
        for (i = 0; i < currentList.length; i++) {
            result.people.push(currentList[i]);
            index[currentList[i].id] = currentList[i];
        }
        for (i = 0; i < incomingList.length; i++) {
            var person = incomingList[i];
            var existing = index[person.id];
            if (!existing) {
                result.people.push(person);
                index[person.id] = person;
                result.added += 1;
            } else if (recordUpdatedMs(person) > recordUpdatedMs(existing)) {
                for (var j = 0; j < result.people.length; j++) {
                    if (result.people[j].id === person.id) {
                        result.people[j] = person;
                        break;
                    }
                }
                index[person.id] = person;
                result.updated += 1;
            } else {
                result.kept += 1;
            }
        }
        var before = 0;
        for (i = 0; i < result.people.length; i++) {
            if (result.people[i].ledgerPartyKey) before += 1;
        }
        result.people = normalizePeople(result.people);
        var after = 0;
        for (i = 0; i < result.people.length; i++) {
            if (result.people[i].ledgerPartyKey) after += 1;
        }
        result.unlinked = Math.max(0, before - after);
        return result;
    }

    function khataBillStats(bill) {
        var totalMinor = rupeesToMinor(bill && bill.total);
        var paidMinor = 0;
        var payments = bill && Array.isArray(bill.payments) ? bill.payments : [];
        for (var i = 0; i < payments.length; i++) {
            paidMinor += rupeesToMinor(payments[i] && payments[i].amount);
        }
        var pendingMinor = Math.max(0, totalMinor - paidMinor);
        var status = 'unpaid';
        if (paidMinor > 0) status = paidMinor >= totalMinor ? 'paid' : 'partial';
        return {
            totalMinor: totalMinor,
            paidMinor: paidMinor,
            pendingMinor: pendingMinor,
            status: status,
            isOpen: status !== 'paid',
            dueDate: normalizeDate(bill && bill.dueDate)
        };
    }

    function personKhataStats(person, bills, now) {
        var stats = {
            linked: false,
            partyKey: '',
            billCount: 0,
            openBills: 0,
            paidBills: 0,
            totalMinor: 0,
            paidMinor: 0,
            pendingMinor: 0,
            overdueMinor: 0,
            overdueBills: 0,
            nextDueDate: ''
        };
        if (!person || !person.ledgerPartyKey) return stats;
        stats.linked = true;
        stats.partyKey = person.ledgerPartyKey;
        var today = todayIso(now);
        var list = Array.isArray(bills) ? bills : [];
        var seen = {};
        for (var i = 0; i < list.length; i++) {
            var bill = list[i];
            if (!isPlainObject(bill) || seen[bill.id]) continue;
            if (ledgerBillPartyKey(bill) !== person.ledgerPartyKey) continue;
            seen[bill.id] = true;
            var one = khataBillStats(bill);
            stats.billCount += 1;
            stats.totalMinor += one.totalMinor;
            stats.paidMinor += one.paidMinor;
            if (one.isOpen) {
                stats.openBills += 1;
                stats.pendingMinor += one.pendingMinor;
                if (one.dueDate) {
                    if (!stats.nextDueDate || one.dueDate < stats.nextDueDate) {
                        stats.nextDueDate = one.dueDate;
                    }
                    if (one.pendingMinor > 0 && one.dueDate < today) {
                        stats.overdueBills += 1;
                        stats.overdueMinor += one.pendingMinor;
                    }
                }
            } else {
                stats.paidBills += 1;
            }
        }
        return stats;
    }

    function peopleWithBalances(people, bills, now) {
        var list = normalizePeople(people);
        var out = [];
        for (var i = 0; i < list.length; i++) {
            out.push({
                person: list[i],
                stats: personKhataStats(list[i], bills, now)
            });
        }
        out.sort(function (a, b) {
            if (a.person.isArchived !== b.person.isArchived) {
                return a.person.isArchived ? 1 : -1;
            }
            if (b.stats.pendingMinor !== a.stats.pendingMinor) {
                return b.stats.pendingMinor - a.stats.pendingMinor;
            }
            return String(a.person.displayName).localeCompare(
                String(b.person.displayName), 'en', { sensitivity: 'base' });
        });
        return out;
    }

    function peopleSummary(people, bills, now) {
        var list = peopleWithBalances(people, bills, now);
        var result = {
            people: 0,
            active: 0,
            archived: 0,
            linked: 0,
            unlinked: 0,
            pendingMinor: 0,
            overdueMinor: 0,
            openBills: 0,
            overdueBills: 0
        };
        for (var i = 0; i < list.length; i++) {
            var person = list[i].person;
            var stats = list[i].stats;
            result.people += 1;
            if (person.isArchived) result.archived += 1;
            else result.active += 1;
            if (stats.linked) {
                result.linked += 1;
                result.pendingMinor += stats.pendingMinor;
                result.overdueMinor += stats.overdueMinor;
                result.openBills += stats.openBills;
                result.overdueBills += stats.overdueBills;
            } else {
                result.unlinked += 1;
            }
        }
        return result;
    }

    function khataPartySummaries(bills, people, now) {
        var list = Array.isArray(bills) ? bills : [];
        var linked = {};
        var normalized = normalizePeople(people);
        var i;
        for (i = 0; i < normalized.length; i++) {
            if (normalized[i].ledgerPartyKey) linked[normalized[i].ledgerPartyKey] = true;
        }
        var groups = {};
        var order = [];
        var today = todayIso(now);
        var seen = {};
        for (i = 0; i < list.length; i++) {
            var bill = list[i];
            if (!isPlainObject(bill) || seen[bill.id]) continue;
            seen[bill.id] = true;
            var key = ledgerBillPartyKey(bill);
            if (!groups[key]) {
                groups[key] = {
                    key: key,
                    name: cleanText(bill.party, 80) || cleanText(bill.phone, 24) || 'Party',
                    phone: cleanText(bill.phone, 24),
                    billCount: 0,
                    openBills: 0,
                    pendingMinor: 0,
                    overdueMinor: 0,
                    nextDueDate: '',
                    linked: !!linked[key]
                };
                order.push(key);
            }
            var group = groups[key];
            var one = khataBillStats(bill);
            group.billCount += 1;
            if (one.isOpen) {
                group.openBills += 1;
                group.pendingMinor += one.pendingMinor;
                if (one.dueDate) {
                    if (!group.nextDueDate || one.dueDate < group.nextDueDate) {
                        group.nextDueDate = one.dueDate;
                    }
                    if (one.pendingMinor > 0 && one.dueDate < today) {
                        group.overdueMinor += one.pendingMinor;
                    }
                }
            }
        }
        var out = [];
        for (i = 0; i < order.length; i++) out.push(groups[order[i]]);
        out.sort(function (a, b) {
            if (b.pendingMinor !== a.pendingMinor) return b.pendingMinor - a.pendingMinor;
            return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
        });
        return out;
    }

    function personTaggedStats(records, personId) {
        var result = {
            count: 0,
            expenseMinor: 0,
            incomeMinor: 0,
            latestDate: ''
        };
        var id = String(personId == null ? '' : personId);
        if (!id) return result;
        var list = Array.isArray(records) ? records : [];
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record || record.deletedAt || record.personId !== id) continue;
            if (record.type !== 'expense' && record.type !== 'income') continue;
            if (record.status !== 'completed') continue;
            var amount = toInteger(record.amountMinor);
            if (amount == null || amount <= 0) continue;
            result.count += 1;
            if (record.type === 'income') result.incomeMinor += amount;
            else result.expenseMinor += amount;
            if (record.date && (!result.latestDate || record.date > result.latestDate)) {
                result.latestDate = record.date;
            }
        }
        return result;
    }

    // ---------------------------------------------------------------------
    // Search, filters, sorting and pagination
    // ---------------------------------------------------------------------

    function queryTokens(query) {
        if (Array.isArray(query)) return query;
        return String(query == null ? '' : query)
            .trim()
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);
    }

    function recordSearchText(record, context) {
        var parts = [
            record.merchant, record.counterpartyRaw, record.notes, record.reference,
            record.personName, record.categoryId, record.subcategoryId,
            record.accountId, record.transferAccountId,
            record.paymentApp, record.paymentMethod, record.source,
            record.type, record.status, record.date, record.time,
            record.amountMinor, formatAmountPlain(record.amountMinor),
            formatAmountMinor(record.amountMinor)
        ];
        if (Array.isArray(record.tags)) {
            for (var i = 0; i < record.tags.length; i++) parts.push(record.tags[i]);
        }
        if (context && Array.isArray(context.categories)) {
            var category = categoryById(context.categories, record.categoryId);
            if (category) parts.push(category.name, category.nameHi, category.id);
        }
        if (context && Array.isArray(context.accounts)) {
            var account = accountById(context.accounts, record.accountId);
            if (account) parts.push(account.name, account.nameHi, account.id);
            var target = accountById(context.accounts, record.transferAccountId);
            if (target) parts.push(target.name, target.nameHi, target.id);
        }
        return parts.join(' ').toLowerCase();
    }

    function matchesQuery(record, tokens, context) {
        if (!record) return false;
        var list = Array.isArray(tokens) ? tokens : queryTokens(tokens);
        if (!list.length) return true;
        var text = recordSearchText(record, context);
        for (var i = 0; i < list.length; i++) {
            if (text.indexOf(list[i]) === -1) return false;
        }
        return true;
    }

    function matchesFilterValue(value, filter) {
        if (filter == null || filter === '' || filter === 'all') return true;
        if (Array.isArray(filter)) return filter.indexOf(value) !== -1;
        return value === filter;
    }

    function filterTransactions(records, filters) {
        var list = Array.isArray(records) ? records : [];
        var opts = filters || {};
        var tokens = queryTokens(opts.query);
        var context = { categories: opts.categories, accounts: opts.accounts };
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var record = list[i];
            if (!record || typeof record !== 'object') continue;
            if (!opts.includeDeleted && isDeleted(record)) continue;
            if (!opts.includeTransferIn && isTransferIn(record)) continue;
            if (!matchesFilterValue(record.type, opts.type)) continue;
            if (!matchesFilterValue(record.status, opts.status)) continue;
            if (!matchesFilterValue(record.categoryId, opts.categoryId)) continue;
            if (!matchesFilterValue(record.paymentApp, opts.paymentApp)) continue;
            if (!matchesFilterValue(record.paymentMethod, opts.paymentMethod)) continue;
            if (opts.accountId && opts.accountId !== 'all') {
                if (record.accountId !== opts.accountId &&
                    record.transferAccountId !== opts.accountId) continue;
            }
            var date = normalizeDate(record.date);
            if (opts.from && date && date < normalizeDate(opts.from)) continue;
            if (opts.to && date && date > normalizeDate(opts.to)) continue;
            if (!matchesQuery(record, tokens, context)) continue;
            out.push(record);
        }
        if (opts.sort) out = sortTransactions(out, opts.sort);
        return out;
    }

    function compareText(a, b) {
        var left = String(a == null ? '' : a);
        var right = String(b == null ? '' : b);
        if (left === right) return 0;
        return left < right ? -1 : 1;
    }

    function sortTransactions(records, sortKey) {
        var list = Array.isArray(records) ? records.slice() : [];
        var sort = sortKey || 'date_desc';
        list.sort(function (a, b) {
            var cmp = 0;
            var dateA = a.date || '';
            var dateB = b.date || '';
            var amountA = toInteger(a.amountMinor) || 0;
            var amountB = toInteger(b.amountMinor) || 0;
            var createdA = a.createdAt || '';
            var createdB = b.createdAt || '';

            if (sort === 'date_asc' || sort === 'date_desc') {
                cmp = compareText(dateA, dateB);
                if (cmp) return sort === 'date_asc' ? cmp : -cmp;
                cmp = compareText(a.time || '', b.time || '');
                if (cmp) return sort === 'date_asc' ? cmp : -cmp;
                cmp = compareText(createdA, createdB);
                if (cmp) return sort === 'date_asc' ? cmp : -cmp;
            } else if (sort === 'amount_asc' || sort === 'amount_desc') {
                if (amountA !== amountB) {
                    return sort === 'amount_asc' ? amountA - amountB : amountB - amountA;
                }
                cmp = compareText(dateA, dateB);
                if (cmp) return -cmp;
            } else if (sort === 'created_asc' || sort === 'created_desc') {
                cmp = compareText(createdA, createdB);
                if (cmp) return sort === 'created_asc' ? cmp : -cmp;
                cmp = compareText(dateA, dateB);
                if (cmp) return -cmp;
            } else if (sort === 'merchant_asc') {
                cmp = compareText(String(a.merchant || '').toLowerCase(), String(b.merchant || '').toLowerCase());
                if (cmp) return cmp;
                cmp = compareText(dateA, dateB);
                if (cmp) return -cmp;
            } else {
                cmp = compareText(dateA, dateB);
                if (cmp) return -cmp;
            }
            return compareText(a.id, b.id);
        });
        return list;
    }

    function paginate(records, offset, limit) {
        var list = Array.isArray(records) ? records : [];
        var start = toInteger(offset);
        if (start == null || start < 0) start = 0;
        var size = toInteger(limit);
        if (size == null || size <= 0) size = 50;
        if (size > 500) size = 500;
        return {
            items: list.slice(start, start + size),
            total: list.length,
            offset: start,
            limit: size,
            hasMore: start + size < list.length
        };
    }

    // ---------------------------------------------------------------------
    // Duplicate detection
    // ---------------------------------------------------------------------

    function normalizeReference(value) {
        return String(value == null ? '' : value)
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, LIMITS.reference);
    }

    function merchantKey(value) {
        var text = String(value == null ? '' : value)
            .toLowerCase()
            .replace(/[^a-z0-9\u0900-\u097F ]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        text = text
            .replace(/\b(pvt|private|limited|ltd|llp|inc|corp|corporation|co)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return text;
    }

    function duplicateMatch(candidate, other) {
        if (!candidate || !other) return null;
        if (candidate.id && other.id && candidate.id === other.id) return null;
        if (isDeleted(candidate) || isDeleted(other)) return null;
        if (candidate.type === 'transfer' || other.type === 'transfer') return null;
        if (other.status === 'failed' || other.status === 'cancelled') return null;

        var amountA = toInteger(candidate.amountMinor);
        var amountB = toInteger(other.amountMinor);
        if (amountA == null || amountB == null || amountA <= 0 || amountA !== amountB) return null;

        var refA = normalizeReference(candidate.reference);
        var refB = normalizeReference(other.reference);
        if (refA && refB && refA === refB) {
            return { strength: 'high', reason: 'reference' };
        }
        if (candidate.type !== other.type) return null;

        var diff = null;
        if (candidate.date && other.date) diff = dateDiffDays(candidate.date, other.date);
        if (diff == null) return null;

        var keyA = merchantKey(candidate.merchant);
        var keyB = merchantKey(other.merchant);
        var sameMerchant = !!(keyA && keyB && keyA === keyB);

        if (Math.abs(diff) <= 1) {
            if (sameMerchant) {
                return { strength: 'medium', reason: 'merchant_date' };
            }
            if (refA.length >= 4 && refB.length >= 4 && refA.slice(-4) === refB.slice(-4)) {
                return { strength: 'medium', reason: 'reference_suffix' };
            }
        }
        if (Math.abs(diff) <= 3 && sameMerchant) {
            return { strength: 'low', reason: 'merchant_window' };
        }
        return null;
    }

    function findDuplicates(candidate, records, options) {
        var list = Array.isArray(records) ? records : [];
        var opts = options || {};
        var limit = toInteger(opts.limit);
        if (limit == null || limit <= 0) limit = 5;
        var rank = { high: 0, medium: 1, low: 2 };
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var match = duplicateMatch(candidate, list[i]);
            if (!match) continue;
            out.push({
                record: list[i],
                strength: match.strength,
                reason: match.reason
            });
        }
        out.sort(function (a, b) {
            var ra = rank[a.strength] == null ? 9 : rank[a.strength];
            var rb = rank[b.strength] == null ? 9 : rank[b.strength];
            if (ra !== rb) return ra - rb;
            var da = Math.abs(dateDiffDays(candidate.date, a.record.date) || 0);
            var db = Math.abs(dateDiffDays(candidate.date, b.record.date) || 0);
            return da - db;
        });
        return out.slice(0, limit);
    }

    // ---------------------------------------------------------------------
    // Category suggestion (deterministic keyword rules)
    // ---------------------------------------------------------------------

    var CATEGORY_KEYWORDS = {
        expense: [
            ['food_dining', ['restaurant', 'cafe', 'coffee', 'pizza', 'burger', 'swiggy',
                'zomato', 'food', 'dining', 'bakery', 'sweets', 'canteen', 'eat']],
            ['groceries', ['grocery', 'groceries', 'supermarket', 'mart', 'bigbasket',
                'blinkit', 'zepto', 'dmart', 'kirana', 'provision', 'vegetables', 'milk',
                'dairy', 'egg']],
            ['shopping', ['amazon', 'flipkart', 'myntra', 'meesho', 'shopping', 'mall',
                'clothing', 'fashion', 'electronics', 'croma', 'ajio', 'nykaa', 'store']],
            ['travel_transport', ['uber', 'ola', 'rapido', 'taxi', 'auto', 'metro', 'bus',
                'train', 'railway', 'irctc', 'fuel', 'petrol', 'diesel', 'parking', 'toll',
                'flight', 'airlines', 'indigo', 'makemytrip']],
            ['bills_utilities', ['electricity', 'water', 'gas', 'broadband', 'internet',
                'airtel', 'jio', 'vodafone', 'bsnl', 'recharge', 'bill', 'utility', 'dth']],
            ['education', ['school', 'college', 'university', 'tuition', 'course', 'udemy',
                'coursera', 'byju', 'book', 'exam']],
            ['healthcare', ['hospital', 'clinic', 'pharmacy', 'medical', 'apollo', 'practo',
                'doctor', 'lab', 'diagnostic', 'medicine', 'health']],
            ['entertainment', ['netflix', 'prime video', 'hotstar', 'spotify', 'bookmyshow',
                'cinema', 'movie', 'gaming', 'youtube', 'game']],
            ['personal_care', ['salon', 'barber', 'spa', 'gym', 'fitness', 'beauty',
                'cosmetic']],
            ['rent', ['rent', 'landlord', 'housing']],
            ['family', ['family', 'mother', 'father', 'wife', 'husband', 'son', 'daughter',
                'brother', 'sister']],
            ['gifts_donations', ['gift', 'donation', 'donate', 'temple', 'charity', 'ngo']],
            ['fees_charges', ['charge', 'fee', 'penalty', 'gst', 'tax', 'commission',
                'convenience']],
            ['business_work', ['office', 'business', 'supplier', 'vendor', 'client', 'work']],
            ['other_expense', ['other']]
        ],
        income: [
            ['salary', ['salary', 'payroll', 'wages', 'stipend']],
            ['freelance', ['freelance', 'client', 'consulting', 'consultant', 'upwork']],
            ['business_income', ['business', 'sale', 'invoice', 'settlement']],
            ['interest_income', ['interest', 'fd', 'rd', 'dividend']],
            ['refund_income', ['refund', 'reversal', 'returned', 'cashback']],
            ['gift_income', ['gift', 'bonus', 'reward']],
            ['other_income', ['other']]
        ]
    };

    function suggestCategory(merchant, categories, type) {
        var expected = type === 'income' ? 'income' : 'expense';
        var text = merchantKey(merchant);
        if (!text) return null;
        var haystack = ' ' + text + ' ';
        var rules = CATEGORY_KEYWORDS[expected] || [];

        for (var i = 0; i < rules.length; i++) {
            var categoryId = rules[i][0];
            var category = categoryById(categories, categoryId);
            if (!category || category.isArchived || category.type !== expected) continue;
            var words = rules[i][1];
            for (var j = 0; j < words.length; j++) {
                var word = words[j];
                if (haystack.indexOf(' ' + word + ' ') !== -1) {
                    return {
                        categoryId: categoryId,
                        confidence: word.length >= 5 ? 'high' : 'medium',
                        matched: word
                    };
                }
            }
        }
        return null;
    }

    // ---------------------------------------------------------------------
    // Scan drafts and OCR review fields
    // ---------------------------------------------------------------------

    function sanitizeImageToken(value) {
        var token = String(value == null ? '' : value).trim();
        if (!token || token.length > 120) return '';
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(token)) return '';
        if (token.indexOf('..') !== -1) return '';
        return token;
    }

    function sanitizePreview(value) {
        var text = String(value == null ? '' : value).trim();
        if (!text || text.length > 600000) return '';
        if (!/^data:image\/(?:jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(text)) return '';
        return text;
    }

    function sanitizeConfidence(value) {
        var out = {};
        if (!isPlainObject(value)) return out;
        var fields = ['amount', 'date', 'time', 'merchant', 'reference', 'status'];
        for (var i = 0; i < fields.length; i++) {
            var key = fields[i];
            var level = String(value[key] == null ? '' : value[key]).toLowerCase();
            if (CONFIDENCE_LEVELS.indexOf(level) !== -1) out[key] = level;
        }
        return out;
    }

    function sanitizeEvidence(value) {
        var out = {};
        if (!isPlainObject(value)) return out;
        var fields = ['amount', 'date', 'time', 'merchant', 'reference', 'status'];
        for (var i = 0; i < fields.length; i++) {
            var key = fields[i];
            var item = value[key];
            if (!isPlainObject(item)) continue;
            out[key] = {
                line: toInteger(item.line),
                text: cleanText(item.text, 160),
                score: toInteger(item.score)
            };
        }
        return out;
    }

    function normalizeReviewFields(raw, now) {
        var input = isPlainObject(raw) ? raw : {};
        var type = input.type === 'income' ? 'income' : 'expense';
        var amount = toInteger(input.amountMinor);
        if (amount != null && (amount <= 0 || amount > MAX_AMOUNT_MINOR)) amount = null;
        var status = normalizeEnum(input.status, STATUSES, 'needs_review');
        if (STATUSES.indexOf(status) === -1) status = 'needs_review';
        return {
            type: type,
            amountMinor: amount,
            amountText: cleanText(input.amountText, 40),
            date: normalizeDate(input.date) || '',
            time: normalizeTime(input.time),
            merchant: cleanText(input.merchant, LIMITS.merchant),
            reference: cleanText(input.reference, LIMITS.reference),
            status: status,
            paymentApp: normalizeOptionalEnum(input.paymentApp, ''),
            paymentMethod: normalizeOptionalEnum(input.paymentMethod, ''),
            categoryId: cleanText(input.categoryId, LIMITS.id) || null,
            accountId: cleanText(input.accountId, LIMITS.id) || null,
            notes: cleanText(input.notes, LIMITS.notes)
        };
    }

    function fieldsFromParser(parsed, options) {
        var raw = isPlainObject(parsed) ? parsed : {};
        var opts = options || {};
        var amount = toInteger(raw.amountMinor);
        if (amount != null && (amount <= 0 || amount > MAX_AMOUNT_MINOR)) amount = null;
        var status = normalizeEnum(raw.status, STATUSES, 'needs_review');
        if (STATUSES.indexOf(status) === -1) status = 'needs_review';
        return {
            type: raw.incomeHint === true ? 'income' : 'expense',
            amountMinor: amount,
            amountText: cleanText(raw.amountText, 40),
            date: normalizeDate(raw.date) || '',
            time: normalizeTime(raw.time),
            merchant: cleanText(raw.merchant, LIMITS.merchant),
            reference: cleanText(raw.reference, LIMITS.reference),
            status: status,
            paymentApp: normalizeOptionalEnum(raw.paymentApp, 'unknown'),
            paymentMethod: normalizeOptionalEnum(raw.paymentMethod, 'unknown'),
            categoryId: cleanText(opts.categoryId, LIMITS.id) || null,
            accountId: cleanText(opts.accountId, LIMITS.id) || null,
            notes: cleanText(opts.notes, LIMITS.notes)
        };
    }

    function normalizeScanDraft(raw, now) {
        if (!isPlainObject(raw)) return null;
        var status = normalizeEnum(raw.status, DRAFT_STATUSES, 'review');
        if (DRAFT_STATUSES.indexOf(status) === -1) status = 'review';

        var warnings = [];
        if (Array.isArray(raw.warnings)) {
            for (var i = 0; i < raw.warnings.length && warnings.length < 20; i++) {
                var code = cleanText(raw.warnings[i], 40);
                if (code && warnings.indexOf(code) === -1) warnings.push(code);
            }
        }

        var sha = String(raw.imageSha256 == null ? '' : raw.imageSha256).toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(sha)) sha = '';

        return {
            id: cleanText(raw.id, LIMITS.id) || '',
            schemaVersion: 1,
            status: status,
            imageToken: sanitizeImageToken(raw.imageToken || raw.imagePath),
            imageSha256: sha,
            previewDataUrl: sanitizePreview(raw.previewDataUrl),
            mime: cleanText(raw.mime, 40) || 'image/jpeg',
            sizeBytes: toInteger(raw.sizeBytes),
            width: toInteger(raw.width),
            height: toInteger(raw.height),
            shareId: cleanText(raw.shareId, 80) || null,
            parserVersion: toInteger(raw.parserVersion),
            ocrEngine: cleanText(raw.ocrEngine, 40) || 'mlkit-latin',
            app: cleanText(raw.app, 40),
            incomeHint: raw.incomeHint === true,
            amountAmbiguous: raw.amountAmbiguous === true,
            dateAmbiguous: raw.dateAmbiguous === true,
            merchantAmbiguous: raw.merchantAmbiguous === true,
            ocrText: String(raw.ocrText == null ? '' : raw.ocrText).slice(0, 50000),
            rawText: String(raw.rawText == null ? '' : raw.rawText).slice(0, 50000),
            fields: normalizeReviewFields(raw.fields, now),
            confidence: sanitizeConfidence(raw.confidence),
            evidence: sanitizeEvidence(raw.evidence),
            warnings: warnings,
            errorCode: cleanText(raw.errorCode, 40) || null,
            createdAt: isoOr(raw.createdAt, null),
            updatedAt: isoOr(raw.updatedAt, null)
        };
    }

    // ---------------------------------------------------------------------
    // CSV rows
    // ---------------------------------------------------------------------

    // Formula-injection guard, quoting and CRLF normalisation. Numeric
    // columns stay unquoted so Excel/Sheets read them as numbers.
    function expenseCsvCell(value, numeric) {
        if (numeric) {
            var n = Number(value);
            return isFinite(n) ? String(n) : '';
        }
        var text = String(value == null ? '' : value);
        if (/^[=+\-@\t\r\n]/.test(text)) text = "'" + text;
        text = text.replace(/\r\n|\r|\n/g, '\r\n');
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }

    function buildExpenseCsv(rows, columns, numericColumns) {
        var list = Array.isArray(rows) ? rows : [];
        var cols = Array.isArray(columns) && columns.length ? columns : EXPENSE_CSV_COLUMNS;
        var numeric = {};
        var source = Array.isArray(numericColumns) ? numericColumns : EXPENSE_CSV_NUMERIC_COLUMNS;
        for (var n = 0; n < source.length; n++) numeric[source[n]] = true;

        var lines = [cols.join(',')];
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            var cells = [];
            for (var j = 0; j < cols.length; j++) {
                var key = cols[j];
                cells.push(expenseCsvCell(row ? row[key] : '', !!numeric[key]));
            }
            lines.push(cells.join(','));
        }
        return '\uFEFF' + lines.join('\r\n') + '\r\n';
    }

    function toCsvRow(record, context) {
        if (!record) return null;
        var ctx = context || {};
        var lang = ctx.lang === 'hi' ? 'hi' : 'en';
        var category = categoryById(ctx.categories, record.categoryId);
        var account = accountById(ctx.accounts, record.accountId);
        var transferAccount = accountById(ctx.accounts, record.transferAccountId);
        return {
            id: record.id || '',
            date: record.date || '',
            time: record.time || '',
            type: record.type || '',
            status: record.status || '',
            amount: minorToDecimalString(record.amountMinor),
            amount_minor: toInteger(record.amountMinor) == null ? 0 : toInteger(record.amountMinor),
            currency: record.currency || 'INR',
            category: category ? categoryLabel(category, lang) : (record.categoryId || ''),
            category_id: record.categoryId || '',
            account: account ? accountLabel(account, lang) : (record.accountId || ''),
            account_id: record.accountId || '',
            transfer_account: transferAccount ? accountLabel(transferAccount, lang) : '',
            merchant: record.merchant || '',
            person: record.personName || '',
            payment_app: record.paymentApp || '',
            payment_method: record.paymentMethod || '',
            reference: record.reference || '',
            notes: record.notes || '',
            tags: Array.isArray(record.tags) ? record.tags.join('; ') : '',
            source: record.source || '',
            is_verified: record.isVerified ? 'yes' : 'no',
            created_at: record.createdAt || '',
            updated_at: record.updatedAt || '',
            deleted_at: record.deletedAt || '',
            attachment: record.attachmentId ? 'yes' : 'no'
        };
    }

    // ---------------------------------------------------------------------
    // Backup validation and merge
    // ---------------------------------------------------------------------

    function recordUpdatedMs(record) {
        var parsed = Date.parse(record && record.updatedAt ? record.updatedAt : '');
        return isFinite(parsed) ? parsed : 0;
    }

    function validateExpenseBackup(expenses, options) {
        options = options || {};
        var errors = [];
        var warnings = [];
        var result = {
            ok: false,
            empty: false,
            errors: errors,
            warnings: warnings,
            months: {},
            count: 0,
            skipped: 0,
            truncated: false,
            attachmentsStripped: 0,
            catalog: null,
            settings: null,
            budgets: null,
            recurring: null,
            people: null
        };

        if (expenses == null) {
            result.ok = true;
            result.empty = true;
            return result;
        }
        if (!isPlainObject(expenses)) {
            errors.push({ code: 'BACKUP_INVALID', message: 'Expense backup must be an object' });
            return result;
        }

        var version = expenses.schemaVersion == null ? 1 : Number(expenses.schemaVersion);
        if (!isFinite(version) || version < 1 || version > BACKUP_SCHEMA_VERSION) {
            errors.push({ code: 'BACKUP_VERSION', message: 'Expense backup version is not supported' });
            return result;
        }
        if (!isPlainObject(expenses.months)) {
            errors.push({ code: 'BACKUP_MONTHS', message: 'Expense months are missing' });
            return result;
        }

        var byId = {};
        var ordered = [];
        var keys = Object.keys(expenses.months);
        for (var i = 0; i < keys.length; i++) {
            var key = keys[i];
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) {
                warnings.push({ code: 'MONTH_KEY_INVALID', message: 'Skipped invalid month key ' + key });
                continue;
            }
            var records = expenses.months[key];
            if (!Array.isArray(records)) {
                errors.push({ code: 'MONTH_RECORDS_INVALID', message: 'Month ' + key + ' must contain a list' });
                continue;
            }
            for (var j = 0; j < records.length; j++) {
                var raw = records[j];
                if (!isPlainObject(raw) || !raw.id) {
                    result.skipped += 1;
                    warnings.push({ code: 'SKIPPED_RECORD', message: 'Skipped a record without an id' });
                    continue;
                }
                var record = normalizeTransaction(raw);
                if (!record || record.amountMinor <= 0 ||
                    record.amountMinor > MAX_AMOUNT_MINOR ||
                    !normalizeDate(record.date) ||
                    TYPES.indexOf(record.type) === -1) {
                    result.skipped += 1;
                    warnings.push({ code: 'SKIPPED_RECORD', message: 'Skipped invalid record ' + raw.id });
                    continue;
                }
                if (record.type === 'transfer') {
                    if (!record.transferAccountId || record.transferAccountId === record.accountId) {
                        result.skipped += 1;
                        warnings.push({ code: 'SKIPPED_TRANSFER', message: 'Skipped invalid transfer ' + raw.id });
                        continue;
                    }
                } else if (!record.categoryId) {
                    record.categoryId = record.type === 'income' ? 'other_income' : 'other_expense';
                    warnings.push({ code: 'MISSING_CATEGORY', message: 'Mapped record ' + raw.id + ' to Other' });
                }
                if (REFUND_TYPES.indexOf(record.type) !== -1 && !record.originalTransactionId) {
                    result.skipped += 1;
                    warnings.push({ code: 'SKIPPED_REFUND', message: 'Skipped unlinked refund ' + raw.id });
                    continue;
                }
                if (!record.accountId) {
                    warnings.push({ code: 'MISSING_ACCOUNT', message: 'Record ' + raw.id + ' has no account' });
                }

                // Portable v1 exports omit media; the E2EE cloud format can
                // opt in after validating and remapping its receipt bytes.
                if (!options.preserveAttachments) {
                    if (record.attachmentId) result.attachmentsStripped += 1;
                    record.attachmentId = null;
                }
                record.evidence = null;
                record.confidence = null;

                var month = monthKey(record.date);
                if (month !== key) {
                    warnings.push({ code: 'MONTH_MISMATCH', message: 'Record ' + raw.id + ' belongs to ' + month });
                }

                var previous = byId[record.id];
                if (!previous) {
                    byId[record.id] = record;
                    ordered.push(record);
                } else {
                    warnings.push({ code: 'DUPLICATE_ID', message: 'Duplicate record id ' + record.id });
                    if (recordUpdatedMs(record) > recordUpdatedMs(previous)) {
                        for (var k = 0; k < ordered.length; k++) {
                            if (ordered[k].id === record.id) {
                                ordered[k] = record;
                                break;
                            }
                        }
                        byId[record.id] = record;
                    }
                }
            }
        }

        if (ordered.length > BACKUP_MAX_EXPENSES) {
            ordered = ordered.slice(0, BACKUP_MAX_EXPENSES);
            result.truncated = true;
            warnings.push({
                code: 'TRUNCATED',
                message: 'Backup contains more than ' + BACKUP_MAX_EXPENSES + ' expenses; extras were skipped'
            });
        }

        var backupRecordsById = Object.create(null);
        var acceptedRefundRecords = [];
        var refundCandidates = [];
        for (var bi = 0; bi < ordered.length; bi++) {
            var backupRecord = ordered[bi];
            backupRecordsById[backupRecord.id] = backupRecord;
            if (REFUND_TYPES.indexOf(backupRecord.type) !== -1) {
                refundCandidates.push(backupRecord);
            } else {
                acceptedRefundRecords.push(backupRecord);
            }
        }
        // Check refunds cumulatively in a deterministic order so one invalid,
        // oversized refund does not cause every linked refund to be discarded.
        refundCandidates.sort(function (a, b) {
            var dateOrder = compareText(a.date, b.date);
            if (dateOrder) return dateOrder;
            return compareText(a.id, b.id);
        });
        var acceptedRefundIds = Object.create(null);
        for (var ri = 0; ri < refundCandidates.length; ri++) {
            var candidate = refundCandidates[ri];
            var original = backupRecordsById[candidate.originalTransactionId];
            var refundCheck = validateRefundLink(
                original,
                candidate.amountMinor,
                acceptedRefundRecords
            );
            if (!refundCheck.ok) {
                result.skipped += 1;
                warnings.push({
                    code: 'SKIPPED_REFUND',
                    message: 'Skipped refund with an invalid original or amount ' + candidate.id
                });
                continue;
            }
            acceptedRefundRecords.push(candidate);
            acceptedRefundIds[candidate.id] = true;
        }
        ordered = ordered.filter(function (record) {
            return REFUND_TYPES.indexOf(record.type) === -1 ||
                acceptedRefundIds[record.id] === true;
        });

        for (var m = 0; m < ordered.length; m++) {
            var item = ordered[m];
            var itemMonth = monthKey(item.date);
            if (!itemMonth) continue;
            if (!result.months[itemMonth]) result.months[itemMonth] = [];
            result.months[itemMonth].push(item);
        }
        result.count = ordered.length;

        if (expenses.catalog != null) {
            if (isPlainObject(expenses.catalog)) {
                var categories = Array.isArray(expenses.catalog.categories) ? expenses.catalog.categories : [];
                var accounts = Array.isArray(expenses.catalog.accounts) ? expenses.catalog.accounts : [];
                var normalizedCategories = [];
                var normalizedAccounts = [];
                for (var c = 0; c < categories.length; c++) {
                    var category = normalizeCategory(categories[c]);
                    if (category) normalizedCategories.push(category);
                }
                for (var a = 0; a < accounts.length; a++) {
                    var account = normalizeAccount(accounts[a]);
                    if (account) normalizedAccounts.push(account);
                }
                result.catalog = {
                    version: expenses.catalog.version == null ? 1 : Number(expenses.catalog.version),
                    categories: normalizedCategories,
                    accounts: normalizedAccounts
                };
            } else {
                warnings.push({ code: 'CATALOG_INVALID', message: 'Expense catalog was ignored' });
            }
        }
        if (expenses.settings != null) {
            if (isPlainObject(expenses.settings)) {
                result.settings = plainClone(expenses.settings);
            } else {
                warnings.push({ code: 'SETTINGS_INVALID', message: 'Expense settings were ignored' });
            }
        }
        if (expenses.budgets != null) {
            var rawBudgets = Array.isArray(expenses.budgets)
                ? expenses.budgets
                : (isPlainObject(expenses.budgets) && Array.isArray(expenses.budgets.budgets)
                    ? expenses.budgets.budgets : null);
            if (rawBudgets) {
                var normalizedBudgets = [];
                var seenBudgets = {};
                for (var b = 0; b < rawBudgets.length && normalizedBudgets.length < BUDGET_MAX_BUDGETS; b++) {
                    var budget = normalizeBudget(rawBudgets[b]);
                    if (!budget || seenBudgets[budget.id]) {
                        warnings.push({
                            code: 'SKIPPED_BUDGET',
                            message: 'Skipped an invalid budget'
                        });
                        continue;
                    }
                    seenBudgets[budget.id] = true;
                    normalizedBudgets.push(budget);
                }
                result.budgets = normalizedBudgets;
            } else {
                warnings.push({ code: 'BUDGETS_INVALID', message: 'Expense budgets were ignored' });
            }
        }
        if (expenses.recurring != null) {
            var rawRules = Array.isArray(expenses.recurring)
                ? expenses.recurring
                : (isPlainObject(expenses.recurring) && Array.isArray(expenses.recurring.rules)
                    ? expenses.recurring.rules : null);
            if (rawRules) {
                var normalizedRules = [];
                var seenRules = {};
                for (var r = 0; r < rawRules.length && normalizedRules.length < RECURRING_MAX_RULES; r++) {
                    var rule = normalizeRecurringRule(rawRules[r]);
                    if (!rule || seenRules[rule.id]) {
                        warnings.push({
                            code: 'SKIPPED_RECURRING',
                            message: 'Skipped an invalid recurring rule'
                        });
                        continue;
                    }
                    seenRules[rule.id] = true;
                    normalizedRules.push(rule);
                }
                result.recurring = normalizedRules;
            } else {
                warnings.push({ code: 'RECURRING_INVALID', message: 'Recurring rules were ignored' });
            }
        }
        if (expenses.people != null) {
            var rawPeople = Array.isArray(expenses.people)
                ? expenses.people
                : (isPlainObject(expenses.people) && Array.isArray(expenses.people.people)
                    ? expenses.people.people : null);
            if (rawPeople) {
                var normalizedPeopleList = [];
                var seenPeople = {};
                var seenPeopleLinks = {};
                for (var p = 0; p < rawPeople.length && normalizedPeopleList.length < PEOPLE_MAX_PEOPLE; p++) {
                    var person = normalizePerson(rawPeople[p]);
                    if (!person || seenPeople[person.id]) {
                        warnings.push({
                            code: 'SKIPPED_PERSON',
                            message: 'Skipped an invalid person'
                        });
                        continue;
                    }
                    seenPeople[person.id] = true;
                    if (person.ledgerPartyKey) {
                        if (seenPeopleLinks[person.ledgerPartyKey]) {
                            person.ledgerPartyKey = null;
                            warnings.push({
                                code: 'DUPLICATE_KHATA_LINK',
                                message: 'Unlinked a duplicate Khata party'
                            });
                        } else {
                            seenPeopleLinks[person.ledgerPartyKey] = true;
                        }
                    }
                    normalizedPeopleList.push(person);
                }
                result.people = normalizedPeopleList;
            } else {
                warnings.push({ code: 'PEOPLE_INVALID', message: 'People were ignored' });
            }
        }

        result.ok = errors.length === 0;
        return result;
    }

    function removeRecordById(list, id) {
        for (var i = list.length - 1; i >= 0; i--) {
            if (list[i] && list[i].id === id) list.splice(i, 1);
        }
    }

    function mergeExpenseMonths(currentMonths, incomingMonths) {
        var result = { months: {}, added: 0, updated: 0, kept: 0 };
        var index = {};
        var current = isPlainObject(currentMonths) ? currentMonths : {};
        var incoming = isPlainObject(incomingMonths) ? incomingMonths : {};

        var currentKeys = Object.keys(current);
        for (var i = 0; i < currentKeys.length; i++) {
            var currentKey = currentKeys[i];
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(currentKey)) continue;
            var currentList = Array.isArray(current[currentKey]) ? current[currentKey] : [];
            result.months[currentKey] = [];
            for (var j = 0; j < currentList.length; j++) {
                var currentRecord = currentList[j];
                if (!currentRecord || !currentRecord.id) continue;
                result.months[currentKey].push(currentRecord);
                index[currentRecord.id] = { month: currentKey, record: currentRecord };
            }
        }

        var incomingKeys = Object.keys(incoming);
        for (var k = 0; k < incomingKeys.length; k++) {
            var incomingKey = incomingKeys[k];
            var incomingList = Array.isArray(incoming[incomingKey]) ? incoming[incomingKey] : [];
            for (var m = 0; m < incomingList.length; m++) {
                var record = incomingList[m];
                if (!record || !record.id) continue;
                var month = monthKey(record.date) || incomingKey;
                if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;

                var existing = index[record.id];
                if (!existing) {
                    if (!result.months[month]) result.months[month] = [];
                    result.months[month].push(record);
                    index[record.id] = { month: month, record: record };
                    result.added += 1;
                } else if (recordUpdatedMs(record) > recordUpdatedMs(existing.record)) {
                    var oldList = result.months[existing.month];
                    if (oldList) removeRecordById(oldList, record.id);
                    if (!result.months[month]) result.months[month] = [];
                    result.months[month].push(record);
                    index[record.id] = { month: month, record: record };
                    result.updated += 1;
                } else {
                    result.kept += 1;
                }
            }
        }

        var resultKeys = Object.keys(result.months);
        for (var n = 0; n < resultKeys.length; n++) {
            if (!result.months[resultKeys[n]].length) delete result.months[resultKeys[n]];
        }
        return result;
    }

    function flattenExpenseMonths(months) {
        var source = isPlainObject(months) ? months : {};
        var keys = Object.keys(source);
        var out = [];
        for (var i = 0; i < keys.length; i++) {
            var list = source[keys[i]];
            if (!Array.isArray(list)) continue;
            for (var j = 0; j < list.length; j++) {
                if (list[j]) out.push(list[j]);
            }
        }
        return out;
    }

    function countExpenseRecords(months) {
        var source = isPlainObject(months) ? months : {};
        var keys = Object.keys(source);
        var count = 0;
        for (var i = 0; i < keys.length; i++) {
            if (Array.isArray(source[keys[i]])) count += source[keys[i]].length;
        }
        return count;
    }

    function expenseBackupSummary(expenses) {
        var summary = {
            count: 0, months: 0, transactions: 0,
            categories: 0, accounts: 0, budgets: 0, recurring: 0, people: 0
        };
        if (!isPlainObject(expenses) || !isPlainObject(expenses.months)) return summary;
        var keys = Object.keys(expenses.months);
        for (var i = 0; i < keys.length; i++) {
            var list = expenses.months[keys[i]];
            if (!Array.isArray(list)) continue;
            if (list.length) summary.months += 1;
            summary.transactions += list.length;
        }
        summary.count = summary.transactions;
        if (isPlainObject(expenses.catalog)) {
            if (Array.isArray(expenses.catalog.categories)) summary.categories = expenses.catalog.categories.length;
            if (Array.isArray(expenses.catalog.accounts)) summary.accounts = expenses.catalog.accounts.length;
        }
        if (Array.isArray(expenses.budgets)) summary.budgets = expenses.budgets.length;
        else if (isPlainObject(expenses.budgets) && Array.isArray(expenses.budgets.budgets)) {
            summary.budgets = expenses.budgets.budgets.length;
        }
        if (Array.isArray(expenses.recurring)) summary.recurring = expenses.recurring.length;
        else if (isPlainObject(expenses.recurring) && Array.isArray(expenses.recurring.rules)) {
            summary.recurring = expenses.recurring.rules.length;
        }
        if (Array.isArray(expenses.people)) summary.people = expenses.people.length;
        else if (isPlainObject(expenses.people) && Array.isArray(expenses.people.people)) {
            summary.people = expenses.people.people.length;
        }
        return summary;
    }

    // ---------------------------------------------------------------------
    // Public API
    // ---------------------------------------------------------------------

    return {
        VERSION: VERSION,
        STORE_GENERATION_MARKER: STORE_GENERATION_MARKER,
        TYPES: TYPES,
        STATUSES: STATUSES,
        SPEND_STATUSES: SPEND_STATUSES,
        REFUND_TYPES: REFUND_TYPES,
        SOURCES: SOURCES,
        PAYMENT_APPS: PAYMENT_APPS,
        PAYMENT_METHODS: PAYMENT_METHODS,
        ACCOUNT_TYPES: ACCOUNT_TYPES,
        TRANSFER_DIRECTIONS: TRANSFER_DIRECTIONS,
        MAX_AMOUNT_MINOR: MAX_AMOUNT_MINOR,
        LARGE_AMOUNT_MINOR: LARGE_AMOUNT_MINOR,
        MAX_TRANSACTIONS: MAX_TRANSACTIONS,
        BACKUP_SCHEMA_VERSION: BACKUP_SCHEMA_VERSION,
        BACKUP_MAX_EXPENSES: BACKUP_MAX_EXPENSES,
        BUDGET_PERIOD_TYPES: BUDGET_PERIOD_TYPES,
        BUDGET_THRESHOLDS: BUDGET_THRESHOLDS,
        BUDGET_MAX_DAYS: BUDGET_MAX_DAYS,
        BUDGET_MAX_BUDGETS: BUDGET_MAX_BUDGETS,
        RECURRING_FREQUENCIES: RECURRING_FREQUENCIES,
        RECURRING_TYPES: RECURRING_TYPES,
        RECURRING_MAX_RULES: RECURRING_MAX_RULES,
        RECURRING_MAX_INTERVAL: RECURRING_MAX_INTERVAL,
        RECURRING_MAX_REMINDER_DAYS: RECURRING_MAX_REMINDER_DAYS,
        PEOPLE_MAX_PEOPLE: PEOPLE_MAX_PEOPLE,
        PERSON_NAME_LIMIT: PERSON_NAME_LIMIT,
        PERSON_PHONE_LIMIT: PERSON_PHONE_LIMIT,
        PERSON_NOTES_LIMIT: PERSON_NOTES_LIMIT,
        PERSON_PARTY_KEY_LIMIT: PERSON_PARTY_KEY_LIMIT,
        SPLIT_MODES: SPLIT_MODES,
        SPLIT_MAX_PARTICIPANTS: SPLIT_MAX_PARTICIPANTS,
        SPLIT_NAME_LIMIT: SPLIT_NAME_LIMIT,
        LIMITS: LIMITS,
        EXPENSE_CSV_COLUMNS: EXPENSE_CSV_COLUMNS,
        EXPENSE_CSV_NUMERIC_COLUMNS: EXPENSE_CSV_NUMERIC_COLUMNS,

        normalizeDigits: normalizeDigits,
        parseAmountToMinor: parseAmountToMinor,
        formatAmountMinor: formatAmountMinor,
        formatAmountPlain: formatAmountPlain,
        formatAmountRs: formatAmountRs,
        minorToDecimalString: minorToDecimalString,

        pad2: pad2,
        normalizeDate: normalizeDate,
        isValidDate: isValidDate,
        monthKey: monthKey,
        normalizeTime: normalizeTime,
        todayIso: todayIso,
        addDaysIso: addDaysIso,
        dateDiffDays: dateDiffDays,
        monthBounds: monthBounds,
        rangeForPreset: rangeForPreset,

        defaultCategories: defaultCategories,
        defaultAccounts: defaultAccounts,
        defaultCatalog: defaultCatalog,
        normalizeCategory: normalizeCategory,
        normalizeAccount: normalizeAccount,
        activeCategories: activeCategories,
        categoryById: categoryById,
        accountById: accountById,
        categoryLabel: categoryLabel,
        accountLabel: accountLabel,

        newId: newId,
        normalizeTags: normalizeTags,
        normalizeTransaction: normalizeTransaction,
        createTransaction: createTransaction,
        createTransferPair: createTransferPair,
        updateTransaction: updateTransaction,
        softDeleteTransaction: softDeleteTransaction,
        restoreTransaction: restoreTransaction,
        isDeleted: isDeleted,
        isLive: isLive,
        isCompleted: isCompleted,
        isTransferIn: isTransferIn,
        visibleTransactions: visibleTransactions,
        validateTransaction: validateTransaction,

        normalizeSplit: normalizeSplit,
        validateSplit: validateSplit,
        splitEvenShares: splitEvenShares,
        splitPercentageShares: splitPercentageShares,
        splitCustomShares: splitCustomShares,

        createRefundTransaction: createRefundTransaction,
        validateRefundLink: validateRefundLink,
        linkedRefundRecords: linkedRefundRecords,
        refundedMinorFor: refundedMinorFor,
        refundRemainingMinor: refundRemainingMinor,
        refundStatusFor: refundStatusFor,
        refundOriginalPatch: refundOriginalPatch,

        summarize: summarize,
        monthlyTotals: monthlyTotals,
        monthOverMonth: monthOverMonth,
        categoryBreakdown: categoryBreakdown,
        dailyTotals: dailyTotals,
        groupByDate: groupByDate,
        accountFlows: accountFlows,
        merchantBreakdown: merchantBreakdown,
        personBreakdown: personBreakdown,
        paymentAppBreakdown: paymentAppBreakdown,
        paymentMethodBreakdown: paymentMethodBreakdown,

        matchesQuery: matchesQuery,
        filterTransactions: filterTransactions,
        sortTransactions: sortTransactions,
        paginate: paginate,

        normalizeReference: normalizeReference,
        merchantKey: merchantKey,
        duplicateMatch: duplicateMatch,
        findDuplicates: findDuplicates,
        suggestCategory: suggestCategory,
        fieldsFromParser: fieldsFromParser,
        normalizeReviewFields: normalizeReviewFields,
        normalizeScanDraft: normalizeScanDraft,

        expenseCsvCell: expenseCsvCell,
        buildExpenseCsv: buildExpenseCsv,
        toCsvRow: toCsvRow,

        normalizeBudget: normalizeBudget,
        normalizeBudgets: normalizeBudgets,
        validateBudget: validateBudget,
        budgetWeekBounds: budgetWeekBounds,
        budgetPeriodBounds: budgetPeriodBounds,
        budgetSpentMinor: budgetSpentMinor,
        budgetProgress: budgetProgress,
        budgetProgressList: budgetProgressList,
        budgetNextAlert: budgetNextAlert,
        mergeBudgets: mergeBudgets,

        normalizeRecurringRule: normalizeRecurringRule,
        normalizeRecurringRules: normalizeRecurringRules,
        validateRecurringRule: validateRecurringRule,
        recurringAdvanceDate: recurringAdvanceDate,
        recurringNextDueAfter: recurringNextDueAfter,
        recurringRuleStatus: recurringRuleStatus,
        recurringDaysUntilDue: recurringDaysUntilDue,
        recurringReminderDate: recurringReminderDate,
        recurringReminderAt: recurringReminderAt,
        recurringPlan: recurringPlan,
        recurringRecordedTransaction: recurringRecordedTransaction,
        recurringAdvanceRule: recurringAdvanceRule,
        recurringSkipRule: recurringSkipRule,
        mergeRecurringRules: mergeRecurringRules,

        normalizePerson: normalizePerson,
        normalizePeople: normalizePeople,
        validatePerson: validatePerson,
        mergePeople: mergePeople,
        personPartyKeyFromName: personPartyKeyFromName,
        ledgerBillPartyKey: ledgerBillPartyKey,
        personKhataStats: personKhataStats,
        peopleWithBalances: peopleWithBalances,
        peopleSummary: peopleSummary,
        khataPartySummaries: khataPartySummaries,
        personTaggedStats: personTaggedStats,

        validateExpenseBackup: validateExpenseBackup,
        mergeExpenseMonths: mergeExpenseMonths,
        flattenExpenseMonths: flattenExpenseMonths,
        countExpenseRecords: countExpenseRecords,
        expenseBackupSummary: expenseBackupSummary
    };
}));
