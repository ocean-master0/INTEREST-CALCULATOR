'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const EXPECTED_PACKAGE_NAME = 'com.oceanmaster0.interestcalculator';
const APK_ASSET_PREFIX = 'interest-calculator-';

function createUpdateManifest(metadata, apkBytes) {
    if (!metadata || typeof metadata !== 'object' ||
        metadata.applicationId !== EXPECTED_PACKAGE_NAME ||
        !Array.isArray(metadata.elements)) {
        throw new Error('Android release metadata is invalid');
    }

    const apkElement = metadata.elements.find((element) =>
        element && element.outputFile === 'app-release.apk'
    );
    if (!apkElement ||
        !Number.isSafeInteger(Number(apkElement.versionCode)) ||
        Number(apkElement.versionCode) < 1 ||
        typeof apkElement.versionName !== 'string' ||
        !apkElement.versionName.trim() ||
        !Buffer.isBuffer(apkBytes) ||
        apkBytes.length < 1) {
        throw new Error('Release APK version metadata is missing or invalid');
    }

    const sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');
    return {
        schemaVersion: 1,
        packageName: EXPECTED_PACKAGE_NAME,
        versionCode: Number(apkElement.versionCode),
        versionName: apkElement.versionName,
        apkAsset: `${APK_ASSET_PREFIX}${Number(apkElement.versionCode)}-${sha256}.apk`,
        sizeBytes: apkBytes.length,
        sha256
    };
}

function verifyUpdateApkAsset(manifest, apkBytes) {
    if (!manifest || typeof manifest !== 'object' ||
        !Buffer.isBuffer(apkBytes) ||
        !Number.isSafeInteger(Number(manifest.sizeBytes)) ||
        !/^[a-f0-9]{64}$/.test(String(manifest.sha256 || '')) ||
        apkBytes.length !== Number(manifest.sizeBytes) ||
        crypto.createHash('sha256').update(apkBytes).digest('hex') !== manifest.sha256) {
        throw new Error('Existing APK asset does not match the update manifest');
    }
    return true;
}

function createUpdateManifestFromFiles(metadataPath, apkPath, outputPath) {
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    const apkBytes = fs.readFileSync(apkPath);
    const manifest = createUpdateManifest(metadata, apkBytes);
    const versionedApkPath = path.join(path.dirname(outputPath), manifest.apkAsset);
    fs.copyFileSync(apkPath, versionedApkPath);
    fs.writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return manifest;
}

if (require.main === module) {
    const [, , metadataPath, apkPath, outputPath] = process.argv;
    if (!metadataPath || !apkPath || !outputPath) {
        console.error('Usage: node scripts/create-update-manifest.js <output-metadata.json> <apk> <manifest.json>');
        process.exitCode = 2;
    } else {
        try {
            const manifest = createUpdateManifestFromFiles(metadataPath, apkPath, outputPath);
            console.log(`Created update manifest for version ${manifest.versionName} (${manifest.versionCode}).`);
        } catch (error) {
            console.error(error.message || 'Could not create update manifest');
            process.exitCode = 1;
        }
    }
}

module.exports = {
    createUpdateManifest,
    createUpdateManifestFromFiles,
    verifyUpdateApkAsset
};
