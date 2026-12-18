/*
 * E2EE backup receipt helpers. Receipt bytes are accepted only as encrypted
 * payload content; paths and file access stay behind the native plugin.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ICBackupSnapshot = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MAX_RECEIPT_BYTES = 25 * 1024 * 1024;
    var MAX_RECEIPTS_TOTAL_BYTES = 12 * 1024 * 1024;
    var SHA256_HEX = /^[0-9a-f]{64}$/;
    var BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

    function fail(code, message) {
        var error = new Error(message || code);
        error.code = code;
        return error;
    }

    function bytesFromBase64(value) {
        if (typeof value !== 'string' || !BASE64.test(value)) {
            throw fail('RECEIPT_INVALID', 'Receipt data is invalid');
        }
        if (typeof atob === 'function') {
            var binary = atob(value);
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            return bytes;
        }
        if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(value, 'base64'));
        throw fail('NO_BASE64', 'Base64 is unavailable');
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

    function referencedIds(expenses) {
        var months = expenses && expenses.months;
        if (!months || typeof months !== 'object' || Array.isArray(months)) {
            throw fail('RECEIPTS_INVALID', 'Expense backup is invalid');
        }
        var seen = Object.create(null);
        var ids = [];
        Object.keys(months).forEach(function (month) {
            var records = months[month];
            if (!Array.isArray(records)) throw fail('RECEIPTS_INVALID', 'Expense backup is invalid');
            records.forEach(function (record) {
                if (!record || typeof record !== 'object') return;
                var id = record.attachmentId;
                if (id == null || id === '') return;
                if (typeof id !== 'string' || id.length > 128) {
                    throw fail('RECEIPTS_INVALID', 'Receipt reference is invalid');
                }
                if (!seen[id]) {
                    seen[id] = true;
                    ids.push(id);
                }
            });
        });
        return ids;
    }

    function digest(bytes) {
        var api = typeof crypto !== 'undefined' ? crypto : null;
        if (!api || !api.subtle || typeof api.subtle.digest !== 'function') {
            return Promise.reject(fail('NO_CRYPTO', 'Receipt verification is unavailable'));
        }
        return api.subtle.digest('SHA-256', bytes).then(function (hash) {
            return Array.prototype.map.call(new Uint8Array(hash), function (byte) {
                return byte.toString(16).padStart(2, '0');
            }).join('');
        });
    }

    function verifyReceipt(receipt) {
        if (!receipt || typeof receipt !== 'object' ||
            typeof receipt.id !== 'string' ||
            receipt.mimeType !== 'image/jpeg' ||
            !Number.isInteger(receipt.sizeBytes) ||
            receipt.sizeBytes <= 0 ||
            receipt.sizeBytes > MAX_RECEIPT_BYTES ||
            typeof receipt.sha256 !== 'string' ||
            !SHA256_HEX.test(receipt.sha256)) {
            return Promise.reject(fail('RECEIPT_INVALID', 'Receipt metadata is invalid'));
        }
        var bytes;
        try {
            bytes = bytesFromBase64(receipt.bytes);
        } catch (error) {
            return Promise.reject(error);
        }
        if (bytes.length !== receipt.sizeBytes ||
            bytes.length < 4 ||
            bytes[0] !== 0xff ||
            bytes[1] !== 0xd8 ||
            bytes[bytes.length - 2] !== 0xff ||
            bytes[bytes.length - 1] !== 0xd9) {
            return Promise.reject(fail('RECEIPT_INVALID', 'Receipt size does not match'));
        }
        return digest(bytes).then(function (hash) {
            if (hash !== receipt.sha256) {
                throw fail('RECEIPT_INVALID', 'Receipt integrity check failed');
            }
            return receipt;
        });
    }

    function addReceipts(payload, readAttachment) {
        if (!payload || !payload.data || !payload.data.expenses ||
            typeof readAttachment !== 'function') {
            return Promise.reject(fail('RECEIPTS_INVALID', 'Backup content is invalid'));
        }
        var ids;
        try {
            ids = referencedIds(payload.data.expenses);
        } catch (error) {
            return Promise.reject(error);
        }
        var receipts = [];
        var totalBytes = 0;
        return ids.reduce(function (chain, id) {
            return chain.then(function () {
                return readAttachment(id);
            }).then(function (raw) {
                var receipt = {
                    id: id,
                    mimeType: raw && raw.mimeType,
                    sizeBytes: raw && raw.sizeBytes,
                    sha256: raw && raw.sha256,
                    bytes: raw && (raw.bytes || raw.bytesBase64)
                };
                totalBytes += Number(receipt.sizeBytes) || 0;
                if (totalBytes > MAX_RECEIPTS_TOTAL_BYTES) {
                    throw fail('BACKUP_TOO_LARGE', 'Receipt photos exceed the backup size limit');
                }
                return verifyReceipt(receipt).then(function () {
                    receipts.push(receipt);
                });
            });
        }, Promise.resolve()).then(function () {
            payload.data.receipts = receipts;
            return payload;
        });
    }

    function validateReceipts(payload) {
        if (!payload || !payload.data || !payload.data.expenses) {
            return Promise.reject(fail('RECEIPTS_INVALID', 'Backup content is invalid'));
        }
        var receipts = payload.data.receipts;
        if (!Array.isArray(receipts)) {
            return Promise.reject(fail('RECEIPTS_INVALID', 'Backup receipts are missing'));
        }
        var byId = Object.create(null);
        for (var i = 0; i < receipts.length; i++) {
            var receipt = receipts[i];
            if (!receipt || typeof receipt.id !== 'string' || byId[receipt.id]) {
                return Promise.reject(fail('RECEIPTS_INVALID', 'Receipt list is invalid'));
            }
            byId[receipt.id] = receipt;
        }
        var ids;
        try {
            ids = referencedIds(payload.data.expenses);
        } catch (error) {
            return Promise.reject(error);
        }
        if (ids.length !== receipts.length || ids.some(function (id) { return !byId[id]; })) {
            return Promise.reject(fail('RECEIPTS_INVALID', 'Receipt references do not match'));
        }
        var totalBytes = receipts.reduce(function (sum, item) {
            return sum + (Number(item && item.sizeBytes) || 0);
        }, 0);
        if (totalBytes > MAX_RECEIPTS_TOTAL_BYTES) {
            return Promise.reject(fail('BACKUP_TOO_LARGE', 'Receipt photos exceed the backup size limit'));
        }
        return receipts.reduce(function (chain, item) {
            return chain.then(function () { return verifyReceipt(item); });
        }, Promise.resolve()).then(function () {
            return receipts;
        });
    }

    function remapReceipts(expenses, receipts, importAttachment, deleteAttachment) {
        if (typeof importAttachment !== 'function') {
            return Promise.reject(fail('RECEIPTS_UNAVAILABLE', 'Receipt restore is unavailable'));
        }
        var ids;
        try {
            ids = referencedIds(expenses);
        } catch (error) {
            return Promise.reject(error);
        }
        var byId = Object.create(null);
        (receipts || []).forEach(function (receipt) { byId[receipt.id] = receipt; });
        if (ids.length !== Object.keys(byId).length ||
            ids.some(function (id) { return !byId[id]; })) {
            return Promise.reject(fail('RECEIPTS_INVALID', 'Receipt references do not match'));
        }
        var created = [];
        var mapping = Object.create(null);
        return ids.reduce(function (chain, id) {
            return chain.then(function () {
                return importAttachment(byId[id]);
            }).then(function (result) {
                if (!result || typeof result.attachmentId !== 'string') {
                    throw fail('RECEIPT_IMPORT_FAILED', 'Receipt could not be restored');
                }
                mapping[id] = result.attachmentId;
                created.push(result.attachmentId);
            });
        }, Promise.resolve()).then(function () {
            Object.keys(expenses.months).forEach(function (month) {
                expenses.months[month].forEach(function (record) {
                    if (record && record.attachmentId) {
                        record.attachmentId = mapping[record.attachmentId];
                    }
                });
            });
            return { expenses: expenses, attachmentIds: created };
        }).catch(function (error) {
            if (typeof deleteAttachment === 'function') {
                return created.reduce(function (chain, id) {
                    return chain.then(function () {
                        return Promise.resolve(deleteAttachment(id)).catch(function () {});
                    });
                }, Promise.resolve()).then(function () { throw error; });
            }
            throw error;
        });
    }

    return {
        MAX_RECEIPT_BYTES: MAX_RECEIPT_BYTES,
        MAX_RECEIPTS_TOTAL_BYTES: MAX_RECEIPTS_TOTAL_BYTES,
        bytesFromBase64: bytesFromBase64,
        bytesToBase64: bytesToBase64,
        referencedIds: referencedIds,
        addReceipts: addReceipts,
        validateReceipts: validateReceipts,
        remapReceipts: remapReceipts
    };
}));
