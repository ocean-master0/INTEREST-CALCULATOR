'use strict';

const fs = require('node:fs');
const {
    verifyUpdateApkAsset
} = require('./create-update-manifest');

const [, , manifestPath, apkPath] = process.argv;
if (!manifestPath || !apkPath) {
    console.error('Usage: node scripts/verify-update-apk.js <manifest.json> <apk>');
    process.exitCode = 2;
} else {
    try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const apkBytes = fs.readFileSync(apkPath);
        verifyUpdateApkAsset(manifest, apkBytes);
        console.log('Existing APK asset matches the update manifest.');
    } catch (error) {
        console.error(error.message || 'Existing APK asset verification failed');
        process.exitCode = 1;
    }
}
