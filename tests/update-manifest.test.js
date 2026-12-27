'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
    createUpdateManifest,
    createUpdateManifestFromFiles,
    verifyUpdateApkAsset
} = require('../scripts/create-update-manifest');

function metadata(overrides = {}) {
    return {
        applicationId: 'com.oceanmaster0.interestcalculator',
        elements: [{
            outputFile: 'app-release.apk',
            versionCode: 23,
            versionName: '1.0.23'
        }],
        ...overrides
    };
}

test('update manifest contains package version, APK size, and SHA-256', () => {
    const apk = Buffer.from('release apk fixture');
    const sha256 = crypto.createHash('sha256').update(apk).digest('hex');
    const manifest = createUpdateManifest(metadata(), apk);

    assert.deepEqual(manifest, {
        schemaVersion: 1,
        packageName: 'com.oceanmaster0.interestcalculator',
        versionCode: 23,
        versionName: '1.0.23',
        apkAsset: `interest-calculator-23-${sha256}.apk`,
        sizeBytes: apk.length,
        sha256
    });
});

test('update manifest uses immutable APK asset names tied to version and digest', () => {
    const first = createUpdateManifest(metadata(), Buffer.from('first release'));
    const second = createUpdateManifest(metadata(), Buffer.from('second release'));

    assert.notEqual(first.apkAsset, second.apkAsset);
    assert.ok(first.apkAsset.endsWith(`-${first.sha256}.apk`));
    assert.ok(second.apkAsset.endsWith(`-${second.sha256}.apk`));
});

test('update manifest verifies an existing content-addressed APK before reuse', () => {
    const apk = Buffer.from('same immutable release');
    const manifest = createUpdateManifest(metadata(), apk);

    assert.equal(verifyUpdateApkAsset(manifest, apk), true);
    assert.throws(
        () => verifyUpdateApkAsset(manifest, Buffer.from('different APK')),
        /does not match/
    );
});

test('release workflow verifies existing immutable APK assets and does not clobber them', () => {
    const workflow = fs.readFileSync(
        path.join(__dirname, '..', '.github', 'workflows', 'android-build.yml'),
        'utf8'
    );

    assert.match(workflow, /gh release download apk-latest --pattern "\$apk_asset"/);
    assert.match(workflow, /node scripts\/verify-update-apk\.js/);
    assert.match(workflow, /gh release upload apk-latest "\$apk_asset"\s*\n/);
    assert.doesNotMatch(
        workflow,
        /gh release upload apk-latest "\$apk_asset" --clobber/
    );
    assert.match(
        workflow,
        /Add an optional authorised-signatory signature to invoice PDFs; previews and image exports stay unchanged/
    );
    assert.match(
        workflow,
        /Improve payment receipt parsing so inline grand totals are preferred over tax amounts/
    );
    assert.match(
        workflow,
        /Update Capacitor Android dependencies to patched 7\.6\.11 releases/
    );
});

test('update manifest file generation stages the APK under its immutable asset name', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-update-manifest-'));
    try {
        const metadataPath = path.join(directory, 'metadata.json');
        const apkPath = path.join(directory, 'interest-calculator.apk');
        const manifestPath = path.join(directory, 'update-manifest.json');
        const apk = Buffer.from('release apk fixture');
        fs.writeFileSync(metadataPath, JSON.stringify(metadata()));
        fs.writeFileSync(apkPath, apk);

        const manifest = createUpdateManifestFromFiles(metadataPath, apkPath, manifestPath);
        const versionedApkPath = path.join(directory, manifest.apkAsset);

        assert.deepEqual(fs.readFileSync(versionedApkPath), apk);
        assert.equal(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).apkAsset, manifest.apkAsset);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('update manifest rejects a different application ID', () => {
    assert.throws(
        () => createUpdateManifest(metadata({ applicationId: 'com.example.other' }), Buffer.from('apk')),
        /metadata is invalid/
    );
});

test('update manifest rejects missing version or empty APK', () => {
    assert.throws(
        () => createUpdateManifest(metadata({ elements: [] }), Buffer.from('apk')),
        /version metadata is missing/
    );
    assert.throws(
        () => createUpdateManifest(metadata(), Buffer.alloc(0)),
        /version metadata is missing/
    );
});
