/*
 * Portable encrypted backup formats (.icbackup).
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
 * Version 2 wraps a random data-encryption key with the user's password.
 * A device-protected copy of that key can create scheduled backups without
 * persisting the password.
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
    var VERSION = 2;
    var LEGACY_VERSION = 1;
    var KDF = 'PBKDF2-SHA256';
    var CIPHER = 'AES-256-GCM';
    var DEFAULT_ITERATIONS = 210000;
    var MIN_ITERATIONS = 10000;
    var MAX_ITERATIONS = 2000000;
    var MIN_PASSWORD_LENGTH = 8;
    var SALT_BYTES = 16;
    var IV_BYTES = 12;
    var DEK_BYTES = 32;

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
        if (typeof value !== 'string' ||
            !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
            throw fail('INVALID_FORMAT', 'Backup file is damaged');
        }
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

    function canonicalV2Header(header) {
        return JSON.stringify({
            format: header.format,
            version: header.version,
            kdf: header.kdf,
            iterations: header.iterations,
            wrapSalt: header.wrapSalt,
            wrapIv: header.wrapIv,
            wrappedDek: header.wrappedDek,
            cipher: header.cipher,
            iv: header.iv,
            createdAt: header.createdAt
        });
    }

    function canonicalV2WrapHeader(header) {
        return JSON.stringify({
            format: FORMAT,
            version: 2,
            kdf: KDF,
            iterations: header.iterations,
            wrapSalt: header.wrapSalt,
            wrapIv: header.wrapIv,
            cipher: CIPHER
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
        if (typeof envelope.iv !== 'string' || typeof envelope.payload !== 'string' ||
            typeof envelope.createdAt !== 'string') {
            throw fail('INVALID_FORMAT', 'Backup file is incomplete');
        }
        if (envelope.version === LEGACY_VERSION && typeof envelope.salt !== 'string') {
            throw fail('INVALID_FORMAT', 'Backup file is incomplete');
        }
        if (envelope.version === 2 &&
            (typeof envelope.wrapSalt !== 'string' ||
             typeof envelope.wrapIv !== 'string' ||
             typeof envelope.wrappedDek !== 'string')) {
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
            version: LEGACY_VERSION,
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

    async function createBackupKey(password, options) {
        options = options || {};
        if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
            throw fail('WEAK_PASSWORD', 'Use a password with at least ' + MIN_PASSWORD_LENGTH + ' characters');
        }
        var iterations = options.iterations == null ? DEFAULT_ITERATIONS : options.iterations;
        if (!isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
            throw fail('INVALID_ITERATIONS', 'Invalid backup key settings');
        }
        var api = webcrypto();
        if (!api) throw fail('NO_CRYPTO', 'Encryption is not available on this device');

        var dek = api.getRandomValues(new Uint8Array(DEK_BYTES));
        var material = {
            version: 2,
            iterations: iterations,
            wrapSalt: bytesToBase64(api.getRandomValues(new Uint8Array(SALT_BYTES))),
            wrapIv: bytesToBase64(api.getRandomValues(new Uint8Array(IV_BYTES)))
        };
        var wrappingKey = await deriveKey(
            password,
            base64ToBytes(material.wrapSalt),
            iterations
        );
        var wrapped = await api.subtle.encrypt({
            name: 'AES-GCM',
            iv: base64ToBytes(material.wrapIv),
            additionalData: new TextEncoder().encode(canonicalV2WrapHeader(material))
        }, wrappingKey, dek);
        material.wrappedDek = bytesToBase64(new Uint8Array(wrapped));
        material.dek = bytesToBase64(dek);
        return material;
    }

    function parseV2KeyMaterial(material) {
        if (!material || material.version !== 2 ||
            !isInteger(material.iterations) ||
            material.iterations < MIN_ITERATIONS ||
            material.iterations > MAX_ITERATIONS) {
            throw fail('INVALID_KEY', 'Backup key is invalid');
        }
        try {
            var wrapSalt = base64ToBytes(material.wrapSalt);
            var wrapIv = base64ToBytes(material.wrapIv);
            var wrappedDek = base64ToBytes(material.wrappedDek);
            var dek = base64ToBytes(material.dek);
            if (wrapSalt.length !== SALT_BYTES || wrapIv.length !== IV_BYTES ||
                wrappedDek.length !== DEK_BYTES + 16 || dek.length !== DEK_BYTES) {
                throw fail('INVALID_KEY', 'Backup key is invalid');
            }
            return {
                iterations: material.iterations,
                wrapSalt: wrapSalt,
                wrapIv: wrapIv,
                wrappedDek: material.wrappedDek,
                dek: dek
            };
        } catch (e) {
            if (e && e.code === 'INVALID_KEY') throw e;
            throw fail('INVALID_KEY', 'Backup key is invalid');
        }
    }

    async function encryptBackupWithKey(payload, keyMaterial, options) {
        options = options || {};
        if (!payload || typeof payload !== 'object') {
            throw fail('INVALID_PAYLOAD', 'Nothing to back up');
        }
        var material = parseV2KeyMaterial(keyMaterial);
        var api = webcrypto();
        if (!api) throw fail('NO_CRYPTO', 'Encryption is not available on this device');
        var iv = api.getRandomValues(new Uint8Array(IV_BYTES));
        var header = {
            format: FORMAT,
            version: 2,
            kdf: KDF,
            iterations: material.iterations,
            wrapSalt: bytesToBase64(material.wrapSalt),
            wrapIv: bytesToBase64(material.wrapIv),
            wrappedDek: material.wrappedDek,
            cipher: CIPHER,
            iv: bytesToBase64(iv),
            createdAt: options.createdAt || new Date().toISOString()
        };
        var key = await api.subtle.importKey(
            'raw',
            material.dek,
            { name: 'AES-GCM' },
            false,
            ['encrypt']
        );
        var plain = new TextEncoder().encode(JSON.stringify(payload));
        var ciphertext = await api.subtle.encrypt({
            name: 'AES-GCM',
            iv: iv,
            additionalData: new TextEncoder().encode(canonicalV2Header(header))
        }, key, plain);
        header.payload = bytesToBase64(new Uint8Array(ciphertext));
        return JSON.stringify(header);
    }

    async function decryptBackup(text, password) {
        var envelope = parseEnvelope(text);
        if (typeof password !== 'string' || password.length === 0) {
            throw fail('WRONG_PASSWORD_OR_CORRUPT', 'Wrong password or damaged backup file');
        }
        var iv;
        var ciphertext;
        try {
            iv = base64ToBytes(envelope.iv);
            ciphertext = base64ToBytes(envelope.payload);
        } catch (e) {
            throw fail('INVALID_FORMAT', 'Backup file is damaged');
        }
        if (iv.length !== IV_BYTES || ciphertext.length === 0) {
            throw fail('INVALID_FORMAT', 'Backup file is damaged');
        }
        var api = webcrypto();
        try {
            var key;
            var aad;
            if (envelope.version === LEGACY_VERSION) {
                var salt = base64ToBytes(envelope.salt);
                if (salt.length !== SALT_BYTES) throw fail('INVALID_FORMAT', 'Backup file is damaged');
                key = await deriveKey(password, salt, envelope.iterations);
                aad = new TextEncoder().encode(canonicalHeader(envelope));
            } else {
                var wrapSalt = base64ToBytes(envelope.wrapSalt);
                var wrapIv = base64ToBytes(envelope.wrapIv);
                var wrappedDek = base64ToBytes(envelope.wrappedDek);
                if (wrapSalt.length !== SALT_BYTES || wrapIv.length !== IV_BYTES ||
                    wrappedDek.length !== DEK_BYTES + 16) {
                    throw fail('INVALID_FORMAT', 'Backup file is damaged');
                }
                var wrappingKey = await deriveKey(password, wrapSalt, envelope.iterations);
                var dek = await api.subtle.decrypt({
                    name: 'AES-GCM',
                    iv: wrapIv,
                    additionalData: new TextEncoder().encode(canonicalV2WrapHeader(envelope))
                }, wrappingKey, wrappedDek);
                key = await api.subtle.importKey(
                    'raw',
                    dek,
                    { name: 'AES-GCM' },
                    false,
                    ['decrypt']
                );
                aad = new TextEncoder().encode(canonicalV2Header(envelope));
            }
            var plain = await api.subtle.decrypt(
                {
                    name: 'AES-GCM',
                    iv: iv,
                    additionalData: aad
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
        createBackupKey: createBackupKey,
        encryptBackupWithKey: encryptBackupWithKey,
        decryptBackup: decryptBackup,
        parseEnvelope: parseEnvelope
    };
}));
