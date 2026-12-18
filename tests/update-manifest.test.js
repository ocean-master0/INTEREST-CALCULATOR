'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createUpdateManifest } = require('../scripts/create-update-manifest');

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
    const manifest = createUpdateManifest(metadata(), apk);

    assert.deepEqual(manifest, {
        schemaVersion: 1,
        packageName: 'com.oceanmaster0.interestcalculator',
        versionCode: 23,
        versionName: '1.0.23',
        apkAsset: 'interest-calculator.apk',
        sizeBytes: apk.length,
        sha256: crypto.createHash('sha256').update(apk).digest('hex')
    });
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
