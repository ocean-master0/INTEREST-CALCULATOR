/*
 * Portable encrypted backup format (.icbackup).
 *
 * Format (UTF-8 JSON):
 *   {
 *     "format": "icbackup",
 *     "version": 1,
 *     "kdf": "PBKDF2-SHA256",
 *     "iterations": 210000,
 *     "salt": "<base64, 16 bytes>",
 *     "cipher": "AES-256-GCM",
 *     "iv": "<base64, 12 bytes>",
 *     "createdAt": "<ISO date>",
 *     "payload": "<base64 ciphertext>"
 *   }
 *
 * The header fields (everything except payload) are passed as AES-GCM
 * additional authenticated data, so changing the version, salt, IV or
 * iteration count makes decryption fail instead of silently weakening
 * the file. The password is never stored. The same password is enough
 * to restore on a new phone.
 *
 * UMD + ES2017 so the file works in the Android WebView (Chrome 58)
 * and can be tested directly in Node without a DOM.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICBackupCrypto = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var FORMAT = 'icbackup';
    var VERSION = 1;
    var KDF = 'PBKDF2-SHA256';
    var CIPHER = 'AES-256-GCM';
    var DEFAULT_ITERATIONS = 210000;
    var MIN_ITERATIONS = 10000;
    var MAX_ITERATIONS = 2000000;
    var MIN_PASSWORD_LENGTH = 8;
    var SALT_BYTES = 16;
    var IV_BYTES = 12;

    function fail(code, message) {
        var error = new Error(message || code);
        error.code = code;
        return error;
    }

    function webcrypto() {
        if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto;
        if (typeof self !== 'undefined' && self.crypto && self.crypto.subtle) return self.crypto;
        return null;
    }

    function bytesToBase64(bytes) {
        var binary = '';
        for (var i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        if (typeof btoa === 'function') return btoa(binary);
        if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
        throw fail('NO_BASE64', 'Base64 is unavailable');
    }

    function base64ToBytes(value) {
        if (typeof atob === 'function') {
            var binary = atob(value);
            var out = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
            return out;
        }
        if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(value, 'base64'));
        throw fail('NO_BASE64', 'Base64 is unavailable');
    }

    function canonicalHeader(header) {
        return JSON.stringify({
            format: header.format,
            version: header.version,
            kdf: header.kdf,
            iterations: header.iterations,
            salt: header.salt,
            cipher: header.cipher,
            iv: header.iv,
            createdAt: header.createdAt
        });
    }

    function isInteger(value) {
        return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value;
    }

    function parseEnvelope(text) {
        var envelope;
        try {
            if (typeof text === 'string') text = text.replace(/^\uFEFF/, '');
            envelope = typeof text === 'string' ? JSON.parse(text) : text;
        } catch (e) {
            throw fail('INVALID_FORMAT', 'Not a valid backup file');
        }
        if (!envelope || typeof envelope !== 'object') {
            throw fail('INVALID_FORMAT', 'Not a valid backup file');
        }
        if (envelope.format !== FORMAT) {
            throw fail('INVALID_FORMAT', 'Not an Interest Calculator backup');
        }
        if (!isInteger(envelope.version) || envelope.version < 1) {
            throw fail('INVALID_FORMAT', 'Backup version is missing');
        }
        if (envelope.version > VERSION) {
            throw fail('UNSUPPORTED_VERSION', 'This backup needs a newer app version');
        }
        if (envelope.kdf !== KDF || envelope.cipher !== CIPHER) {
            throw fail('INVALID_FORMAT', 'Unsupported backup encryption');
        }
        if (!isInteger(envelope.iterations) ||
            envelope.iterations < MIN_ITERATIONS ||
            envelope.iterations > MAX_ITERATIONS) {
            throw fail('INVALID_FORMAT', 'Backup key settings are invalid');
        }
        if (typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string' ||
            typeof envelope.payload !== 'string' || typeof envelope.createdAt !== 'string') {
            throw fail('INVALID_FORMAT', 'Backup file is incomplete');
        }
        return envelope;
    }

    async function deriveKey(password, salt, iterations) {
        var api = webcrypto();
        if (!api) throw fail('NO_CRYPTO', 'Encryption is not available on this device');
        var material = await api.subtle.importKey(
            'raw',
            new TextEncoder().encode(password),
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );
        return api.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: salt,
                iterations: iterations,
                hash: 'SHA-256'
            },
            material,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }

    async function encryptBackup(payload, password, options) {
        options = options || {};
        if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
            throw fail('WEAK_PASSWORD', 'Use a password with at least ' + MIN_PASSWORD_LENGTH + ' characters');
        }
        if (!payload || typeof payload !== 'object') {
            throw fail('INVALID_PAYLOAD', 'Nothing to back up');
        }
        var iterations = options.iterations == null ? DEFAULT_ITERATIONS : options.iterations;
        if (!isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
            throw fail('INVALID_ITERATIONS', 'Invalid backup key settings');
        }
        var api = webcrypto();
        if (!api) throw fail('NO_CRYPTO', 'Encryption is not available on this device');

        var salt = api.getRandomValues(new Uint8Array(SALT_BYTES));
        var iv = api.getRandomValues(new Uint8Array(IV_BYTES));
        var header = {
            format: FORMAT,
            version: VERSION,
            kdf: KDF,
            iterations: iterations,
            salt: bytesToBase64(salt),
            cipher: CIPHER,
            iv: bytesToBase64(iv),
            createdAt: new Date().toISOString()
        };
        var key = await deriveKey(password, salt, iterations);
        var plain = new TextEncoder().encode(JSON.stringify(payload));
        var aad = new TextEncoder().encode(canonicalHeader(header));
        var ciphertext = await api.subtle.encrypt(
            { name: 'AES-GCM', iv: iv, additionalData: aad },
            key,
            plain
        );
        header.payload = bytesToBase64(new Uint8Array(ciphertext));
        return JSON.stringify(header);
    }

    async function decryptBackup(text, password) {
        var envelope = parseEnvelope(text);
        if (typeof password !== 'string' || password.length === 0) {
            throw fail('WRONG_PASSWORD_OR_CORRUPT', 'Wrong password or damaged backup file');
        }
        var salt;
        var iv;
        var ciphertext;
        try {
            salt = base64ToBytes(envelope.salt);
            iv = base64ToBytes(envelope.iv);
            ciphertext = base64ToBytes(envelope.payload);
        } catch (e) {
            throw fail('INVALID_FORMAT', 'Backup file is damaged');
        }
        if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length === 0) {
            throw fail('INVALID_FORMAT', 'Backup file is damaged');
        }

        var key = await deriveKey(password, salt, envelope.iterations);
        var api = webcrypto();
        try {
            var plain = await api.subtle.decrypt(
                {
                    name: 'AES-GCM',
                    iv: iv,
                    additionalData: new TextEncoder().encode(canonicalHeader(envelope))
                },
                key,
                ciphertext
            );
            var payload = JSON.parse(new TextDecoder().decode(plain));
            if (!payload || typeof payload !== 'object') {
                throw fail('INVALID_PAYLOAD', 'Backup content is invalid');
            }
            return payload;
        } catch (e) {
            if (e && e.code === 'INVALID_PAYLOAD') throw e;
            throw fail('WRONG_PASSWORD_OR_CORRUPT', 'Wrong password or damaged backup file');
        }
    }

    return {
        FORMAT: FORMAT,
        VERSION: VERSION,
        KDF: KDF,
        CIPHER: CIPHER,
        DEFAULT_ITERATIONS: DEFAULT_ITERATIONS,
        MIN_ITERATIONS: MIN_ITERATIONS,
        MAX_ITERATIONS: MAX_ITERATIONS,
        MIN_PASSWORD_LENGTH: MIN_PASSWORD_LENGTH,
        encryptBackup: encryptBackup,
        decryptBackup: decryptBackup,
        parseEnvelope: parseEnvelope
    };
}));
