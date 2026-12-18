'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const backup = require('../web/static/js/backup-crypto.js');

const FAST = { iterations: 10000 };
const PASSWORD = 'correct horse battery staple';
const PAYLOAD = {
    app: 'interest-calculator',
    formatVersion: 1,
    exportedAt: '2026-12-02T10:00:00.000Z',
    data: {
        saved: [{ id: 1, title: 'Rent', expr: '12000+500', result: 12500, tags: ['Bills'] }],
        history: [],
        results: {},
        settings: { fontSize: 'medium', soundEnabled: true, autoLockMs: 30000 }
    }
};

async function makeBackup(payload = PAYLOAD, password = PASSWORD) {
    return backup.encryptBackup(payload, password, FAST);
}

test('backup: encrypts and decrypts the same payload', async () => {
    const file = await makeBackup();
    const parsed = JSON.parse(file);
    assert.equal(parsed.format, 'icbackup');
    assert.equal(parsed.version, 1);
    assert.equal(parsed.kdf, 'PBKDF2-SHA256');
    assert.equal(parsed.cipher, 'AES-256-GCM');
    assert.equal(parsed.iterations, 10000);
    assert.ok(parsed.salt && parsed.iv && parsed.payload);
    assert.ok(!file.includes('Rent'), 'plaintext title must not appear in the file');

    const out = await backup.decryptBackup(file, PASSWORD);
    assert.deepEqual(out, PAYLOAD);
});

test('backup: wrong password is rejected', async () => {
    const file = await makeBackup();
    await assert.rejects(
        () => backup.decryptBackup(file, 'wrong password'),
        (error) => error.code === 'WRONG_PASSWORD_OR_CORRUPT'
    );
});

test('backup: tampered payload is rejected', async () => {
    const file = await makeBackup();
    const envelope = JSON.parse(file);
    envelope.payload = (envelope.payload[0] === 'A' ? 'B' : 'A') + envelope.payload.slice(1);
    await assert.rejects(
        () => backup.decryptBackup(JSON.stringify(envelope), PASSWORD),
        (error) => error.code === 'WRONG_PASSWORD_OR_CORRUPT'
    );
});

test('backup: tampered header is rejected by authenticated data', async () => {
    const file = await makeBackup();
    const envelope = JSON.parse(file);
    envelope.createdAt = '2020-01-01T00:00:00.000Z';
    await assert.rejects(
        () => backup.decryptBackup(JSON.stringify(envelope), PASSWORD),
        (error) => error.code === 'WRONG_PASSWORD_OR_CORRUPT'
    );
});

test('backup: unicode password round-trips', async () => {
    const password = 'सुरक्षित पासवर्ड 123';
    const file = await makeBackup(PAYLOAD, password);
    const out = await backup.decryptBackup(file, password);
    assert.deepEqual(out, PAYLOAD);
});

test('backup: empty and large payloads round-trip', async () => {
    const empty = { app: 'interest-calculator', data: { saved: [], history: [], results: {} } };
    const emptyFile = await makeBackup(empty);
    assert.deepEqual(await backup.decryptBackup(emptyFile, PASSWORD), empty);

    const large = {
        app: 'interest-calculator',
        data: {
            saved: Array.from({ length: 5000 }, (_, index) => ({
                id: index + 1,
                title: `Item ${index}`,
                expr: `${index}+1`,
                result: index + 1,
                desc: 'x'.repeat(100)
            }))
        }
    };
    const largeFile = await makeBackup(large);
    assert.ok(largeFile.length > 500000);
    const out = await backup.decryptBackup(largeFile, PASSWORD);
    assert.equal(out.data.saved.length, 5000);
});

test('backup: weak password is rejected', async () => {
    await assert.rejects(
        () => backup.encryptBackup(PAYLOAD, 'short'),
        (error) => error.code === 'WEAK_PASSWORD'
    );
});

test('backup: invalid format is rejected', async () => {
    await assert.rejects(
        () => backup.decryptBackup('not json', PASSWORD),
        (error) => error.code === 'INVALID_FORMAT'
    );
    await assert.rejects(
        () => backup.decryptBackup(JSON.stringify({ format: 'other' }), PASSWORD),
        (error) => error.code === 'INVALID_FORMAT'
    );
});

test('backup: newer format version is rejected clearly', async () => {
    const file = await makeBackup();
    const envelope = JSON.parse(file);
    envelope.version = 3;
    await assert.rejects(
        () => backup.decryptBackup(JSON.stringify(envelope), PASSWORD),
        (error) => error.code === 'UNSUPPORTED_VERSION'
    );
});

test('backup v2: password-wrapped key encrypts and restores payload', async () => {
    const keyMaterial = await backup.createBackupKey(PASSWORD, FAST);
    const file = await backup.encryptBackupWithKey(PAYLOAD, keyMaterial);
    const envelope = JSON.parse(file);

    assert.equal(envelope.version, 2);
    assert.equal(envelope.kdf, 'PBKDF2-SHA256');
    assert.equal(envelope.cipher, 'AES-256-GCM');
    assert.ok(envelope.wrapSalt);
    assert.ok(envelope.wrapIv);
    assert.ok(envelope.wrappedDek);
    assert.ok(!file.includes('Rent'));
    assert.deepEqual(await backup.decryptBackup(file, PASSWORD), PAYLOAD);
});

test('backup v2: wrong password is rejected before payload is returned', async () => {
    const keyMaterial = await backup.createBackupKey(PASSWORD, FAST);
    const file = await backup.encryptBackupWithKey(PAYLOAD, keyMaterial);
    await assert.rejects(
        () => backup.decryptBackup(file, 'a different password'),
        (error) => error.code === 'WRONG_PASSWORD_OR_CORRUPT'
    );
});

test('backup v2: wrapped key and authenticated header tampering are rejected', async () => {
    const keyMaterial = await backup.createBackupKey(PASSWORD, FAST);
    const file = await backup.encryptBackupWithKey(PAYLOAD, keyMaterial);

    for (const field of ['wrapSalt', 'wrapIv', 'wrappedDek', 'iterations', 'createdAt', 'payload']) {
        const envelope = JSON.parse(file);
        if (field === 'iterations') envelope[field] += 1;
        else if (field === 'createdAt') envelope[field] = '2020-01-01T00:00:00.000Z';
        else envelope[field] = (envelope[field][0] === 'A' ? 'B' : 'A') + envelope[field].slice(1);
        await assert.rejects(
            () => backup.decryptBackup(JSON.stringify(envelope), PASSWORD),
            (error) => error.code === 'WRONG_PASSWORD_OR_CORRUPT'
        );
    }
});

test('backup v2: scheduled encryption uses fresh payload IVs and same recovery password', async () => {
    const keyMaterial = await backup.createBackupKey(PASSWORD, FAST);
    const first = JSON.parse(await backup.encryptBackupWithKey(PAYLOAD, keyMaterial));
    const second = JSON.parse(await backup.encryptBackupWithKey(PAYLOAD, keyMaterial));

    assert.notEqual(first.iv, second.iv);
    assert.notEqual(first.payload, second.payload);
    assert.equal(first.wrappedDek, second.wrappedDek);
    assert.deepEqual(await backup.decryptBackup(JSON.stringify(second), PASSWORD), PAYLOAD);
});

test('backup v2: invalid local key material fails closed', async () => {
    await assert.rejects(
        () => backup.encryptBackupWithKey(PAYLOAD, { version: 2 }),
        (error) => error.code === 'INVALID_KEY'
    );
});

test('backup: corrupted base64 is rejected', async () => {
    const file = await makeBackup();
    const envelope = JSON.parse(file);
    envelope.iv = 'not-base64!!!';
    await assert.rejects(
        () => backup.decryptBackup(JSON.stringify(envelope), PASSWORD),
        (error) => error.code === 'INVALID_FORMAT'
    );
});

test('backup: a UTF-8 BOM is tolerated', async () => {
    const file = await makeBackup();
    const out = await backup.decryptBackup('\uFEFF' + file, PASSWORD);
    assert.deepEqual(out, PAYLOAD);
});

test('backup: a fresh salt and IV are used for every file', async () => {
    const first = JSON.parse(await makeBackup());
    const second = JSON.parse(await makeBackup());
    assert.notEqual(first.salt, second.salt);
    assert.notEqual(first.iv, second.iv);
    assert.notEqual(first.payload, second.payload);
});
