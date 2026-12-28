"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_INK_INTERVAL_MINUTES = exports.MIN_INK_INTERVAL_MINUTES = void 0;
exports.explicitInkInterval = explicitInkInterval;
exports.legacyInkInterval = legacyInkInterval;
exports.inkIntervalGroups = inkIntervalGroups;
/** HP ink polling uses minutes. The maximum is the existing Node polling timer limit. */
exports.MIN_INK_INTERVAL_MINUTES = 100;
exports.MAX_INK_INTERVAL_MINUTES = Math.floor(2_147_483_647 / 60_000);
function explicitInkInterval(raw) {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))) {
        return undefined;
    }
    const n = Number(raw);
    return Number.isInteger(n) && n >= exports.MIN_INK_INTERVAL_MINUTES && n <= exports.MAX_INK_INTERVAL_MINUTES ? n : undefined;
}
/** Retain the adapter's former global normalization, including malformed legacy values. */
function legacyInkInterval(raw) {
    const n = parseInt(String(raw));
    return !raw || n < exports.MIN_INK_INTERVAL_MINUTES ? exports.MIN_INK_INTERVAL_MINUTES : n;
}
/** Group independent printers by interval; each group retains the existing serial poll. */
function inkIntervalGroups(devices, globalMinutes) {
    const groups = new Map();
    for (const device of devices) {
        if (device.type !== 'printer' || !device.enabled) {
            continue;
        }
        const interval = explicitInkInterval(device.inkIntervalMinutes) ?? globalMinutes;
        if (!(interval > 0)) {
            continue;
        }
        const group = groups.get(interval);
        if (group) {
            group.push(device);
        }
        else {
            groups.set(interval, [device]);
        }
    }
    return groups;
}
//# sourceMappingURL=printerIntervals.js.map