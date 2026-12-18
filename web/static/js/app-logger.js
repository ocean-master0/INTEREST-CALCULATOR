/* ============================================================
   App Logger — captures errors, warnings, and info for debugging
   Stores up to 500 entries in localStorage. Exportable as TXT.
   ============================================================ */
(function () {
    'use strict';

    var STORAGE_KEY = 'ic_app_logs';
    var MAX_ENTRIES = 500;
    var logs = [];

    function now() {
        var d = new Date();
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
            ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
            '.' + ('00' + d.getMilliseconds()).slice(-3);
    }

    function load() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (raw) logs = JSON.parse(raw);
            if (!Array.isArray(logs)) logs = [];
        } catch (e) {
            logs = [];
        }
    }

    function save() {
        try {
            if (logs.length > MAX_ENTRIES) {
                logs = logs.slice(logs.length - MAX_ENTRIES);
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
        } catch (e) { /* storage full, silently drop */ }
    }

    function add(level, message, detail) {
        var entry = {
            time: now(),
            level: level,
            message: String(message || ''),
            detail: detail ? String(detail) : ''
        };
        logs.push(entry);
        save();
        // Also log to console in dev
        if (level === 'error') console.error('[APP]', message, detail || '');
        else if (level === 'warn') console.warn('[APP]', message, detail || '');
        else console.log('[APP]', message, detail || '');
        return entry;
    }

    function info(message, detail) { return add('info', message, detail); }
    function warn(message, detail) { return add('warn', message, detail); }
    function error(message, detail) { return add('error', message, detail); }
    function success(message, detail) { return add('success', message, detail); }

    function getAll() { return logs.slice(); }
    function clear() { logs = []; save(); }
    function count() { return logs.length; }

    function toText() {
        var lines = [];
        lines.push('App Debug Log — ' + new Date().toISOString());
        lines.push('Total entries: ' + logs.length);
        lines.push('User agent: ' + (navigator.userAgent || 'unknown'));
        lines.push('========================================');
        for (var i = 0; i < logs.length; i++) {
            var e = logs[i];
            lines.push('[' + e.time + '] [' + e.level.toUpperCase() + '] ' + e.message);
            if (e.detail) lines.push('  Detail: ' + e.detail);
        }
        return lines.join('\n');
    }

    function exportTxt() {
        var text = toText();
        var filename = 'app_debug_log_' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt';
        var cap = window.Capacitor;
        var fs = cap && cap.Plugins && cap.Plugins.Filesystem;
        var share = cap && cap.Plugins && cap.Plugins.Share;

        if (fs && fs.writeFile && share && share.share) {
            fs.writeFile({
                path: filename,
                data: text,
                directory: 'CACHE',
                encoding: 'utf8'
            }).then(function (result) {
                return share.share({ title: 'Debug Log', files: [result.uri] });
            }).then(function () {
                info('Debug log exported', logs.length + ' entries');
            }).catch(function (e) {
                var msg = String((e && e.message) || '');
                if (!/abort|cancel/i.test(msg)) {
                    warn('Export failed', msg);
                }
            });
            return;
        }

        // Web fallback
        var blob = new Blob([text], { type: 'text/plain' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        info('Debug log exported', logs.length + ' entries');
    }

    // Capture global errors
    window.addEventListener('error', function (e) {
        error('Uncaught error', (e.message || '') + ' at ' + (e.filename || '') + ':' + (e.lineno || ''));
    });
    window.addEventListener('unhandledrejection', function (e) {
        var reason = e.reason ? (e.reason.message || e.reason) : 'unknown';
        error('Unhandled promise rejection', reason);
    });

    // Capture console.error
    var origConsoleError = console.error;
    console.error = function () {
        var args = Array.prototype.slice.call(arguments);
        var msg = args.map(function (a) {
            if (a instanceof Error) return a.message + '\n' + (a.stack || '');
            return String(a);
        }).join(' ');
        if (msg.indexOf('[APP]') === -1) {
            add('error', 'console.error', msg);
        }
        origConsoleError.apply(console, args);
    };

    load();
    info('Logger initialized', 'Entries: ' + logs.length);

    window.AppLogger = {
        info: info,
        warn: warn,
        error: error,
        success: success,
        getAll: getAll,
        clear: clear,
        count: count,
        toText: toText,
        exportTxt: exportTxt
    };
})();