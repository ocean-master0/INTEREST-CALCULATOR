'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const snapshot = require('../web/static/js/backup-snapshot.js');
const backupCrypto = require('../web/static/js/backup-crypto.js');

async function receipt(id, value) {
    const text = new TextEncoder().encode(value);
    const bytes = new Uint8Array(text.length + 4);
    bytes.set([0xff, 0xd8], 0);
    bytes.set(text, 2);
    bytes.set([0xff, 0xd9], bytes.length - 2);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return {
        id,
        mimeType: 'image/jpeg',
        sizeBytes: bytes.length,
        sha256,
        bytes: snapshot.bytesToBase64(bytes)
    };
}

function payload() {
    return {
        app: 'interest-calculator',
        formatVersion: 3,
        data: {
            expenses: {
                schemaVersion: 1,
                months: {
                    '2026-12': [
                        { id: 'txn_1', attachmentId: 'att_1' },
                        { id: 'txn_2', attachmentId: 'att_1' },
                        { id: 'txn_3', attachmentId: 'att_2' }
                    ]
                }
            }
        }
    };
}

test('backup snapshot: exports each referenced receipt once and verifies bytes', async () => {
    const data = payload();
    const values = {
        att_1: await receipt('att_1', 'receipt-one'),
        att_2: await receipt('att_2', 'receipt-two')
    };
    let reads = 0;
    await snapshot.addReceipts(data, async (id) => {
        reads += 1;
        return values[id];
    });

    assert.equal(reads, 2);
    assert.deepEqual(data.data.receipts.map((item) => item.id), ['att_1', 'att_2']);
    assert.equal((await snapshot.validateReceipts(data)).length, 2);
});

test('backup snapshot: does not request attachment access when no images are referenced', async () => {
    const data = {
        app: 'interest-calculator',
        formatVersion: 3,
        data: {
            expenses: { schemaVersion: 1, months: {} }
        }
    };
    let reads = 0;
    await snapshot.addReceipts(data, async () => {
        reads += 1;
        throw new Error('there should be no attachment to read');
    });

    assert.equal(reads, 0);
    assert.deepEqual(data.data.receipts, []);
});

test('manual backup keeps receipt bytes encrypted and validates them after decrypt', async () => {
    const data = payload();
    const photos = {
        att_1: await receipt('att_1', 'private-payment-screenshot-one'),
        att_2: await receipt('att_2', 'private-payment-screenshot-two')
    };
    await snapshot.addReceipts(data, async (id) => photos[id]);

    const file = await backupCrypto.encryptBackup(
        data,
        'correct horse battery staple',
        { iterations: 10000 }
    );
    assert.ok(!file.includes('private-payment-screenshot-one'));
    assert.ok(!file.includes('private-payment-screenshot-two'));

    const restored = await backupCrypto.decryptBackup(file, 'correct horse battery staple');
    assert.deepEqual(restored.data.receipts, data.data.receipts);
    assert.equal((await snapshot.validateReceipts(restored)).length, 2);
});

test('backup snapshot: refuses receipt bytes over the aggregate size limit', async () => {
    const data = payload();
    data.data.expenses.months['2026-12'] = [{ id: 'txn_1', attachmentId: 'att_large' }];

    await assert.rejects(snapshot.addReceipts(data, async () => ({
        mimeType: 'image/jpeg',
        sizeBytes: snapshot.MAX_RECEIPTS_TOTAL_BYTES + 1,
        sha256: '0'.repeat(64),
        bytes: ''
    })), { code: 'BACKUP_TOO_LARGE' });
});

test('backup snapshot: rejects missing, mismatched, duplicate, or tampered receipts', async () => {
    const data = payload();
    data.data.receipts = [await receipt('att_1', 'receipt-one')];
    await assert.rejects(snapshot.validateReceipts(data), { code: 'RECEIPTS_INVALID' });

    const complete = payload();
    complete.data.receipts = [
        await receipt('att_1', 'receipt-one'),
        await receipt('att_2', 'receipt-two')
    ];
    complete.data.receipts[0].bytes = snapshot.bytesToBase64(new TextEncoder().encode('changed'));
    await assert.rejects(snapshot.validateReceipts(complete), { code: 'RECEIPT_INVALID' });

    const duplicate = payload();
    duplicate.data.receipts = [
        await receipt('att_1', 'receipt-one'),
        await receipt('att_1', 'receipt-one')
    ];
    await assert.rejects(snapshot.validateReceipts(duplicate), { code: 'RECEIPTS_INVALID' });
});

test('backup snapshot: remaps restored receipt IDs and rolls back partial imports', async () => {
    const data = payload();
    const receipts = [
        await receipt('att_1', 'receipt-one'),
        await receipt('att_2', 'receipt-two')
    ];
    let counter = 0;
    const result = await snapshot.remapReceipts(
        data.data.expenses,
        receipts,
        async () => ({ attachmentId: `att_new_${++counter}` })
    );
    assert.deepEqual(result.attachmentIds, ['att_new_1', 'att_new_2']);
    assert.equal(result.expenses.months['2026-12'][0].attachmentId, 'att_new_1');
    assert.equal(result.expenses.months['2026-12'][1].attachmentId, 'att_new_1');
    assert.equal(result.expenses.months['2026-12'][2].attachmentId, 'att_new_2');

    const failed = payload();
    const removed = [];
    await assert.rejects(snapshot.remapReceipts(
        failed.data.expenses,
        receipts,
        async (item) => {
            if (item.id === 'att_2') throw new Error('injected import failure');
            return { attachmentId: 'att_created' };
        },
        async (id) => removed.push(id)
    ), /injected import failure/);
    assert.deepEqual(removed, ['att_created']);
});

test('backup snapshot: rejects receipt references without an export bridge', async () => {
    await assert.rejects(
        snapshot.addReceipts(payload(), null),
        { code: 'RECEIPTS_INVALID' }
    );
});

test('manual .icbackup creation includes saved receipt images before encryption', () => {
    const source = fs.readFileSync(
        path.join(__dirname, '..', 'web', 'static', 'js', 'scripts.js'),
        'utf8'
    );
    const start = source.indexOf('async function createBackup() {');
    const end = source.indexOf('\n    function readBackupFile', start);
    assert.ok(start >= 0 && end > start, 'manual backup function should be present');

    const manualBackup = source.slice(start, end);
    assert.match(
        manualBackup,
        /crypto\.encryptBackup\([\s\S]*?buildBackupPayload\(\{\s*includeReceipts:\s*true\s*\}\)/
    );
});

test('receipt-free v3 restore does not require the native attachment plugin', () => {
    const source = fs.readFileSync(
        path.join(__dirname, '..', 'web', 'static', 'js', 'scripts.js'),
        'utf8'
    );
    assert.match(
        source,
        /if \(preserveReceiptAttachments && expensePayload && receiptCount > 0\)/
    );
});
