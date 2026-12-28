"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SERVICE_INTERVAL_MINUTES = exports.MIN_CURRENCY_INTERVAL_MINUTES = exports.MIN_WEBSITE_INTERVAL_MINUTES = void 0;
exports.explicitServiceInterval = explicitServiceInterval;
exports.effectiveServiceIntervalMs = effectiveServiceIntervalMs;
exports.serviceIntervalGroups = serviceIntervalGroups;
// Overrides are minutes. The largest whole-minute interval must fit the
// existing adapter poll timer's signed 32-bit millisecond range.
exports.MIN_WEBSITE_INTERVAL_MINUTES = 1;
exports.MIN_CURRENCY_INTERVAL_MINUTES = 60;
const MAX_POLL_INTERVAL_MS = 2_147_483_647;
const MINUTE_MS = 60_000;
exports.MAX_SERVICE_INTERVAL_MINUTES = Math.floor(MAX_POLL_INTERVAL_MS / MINUTE_MS);
/** Parse an explicit override; absent, malformed or out-of-range values inherit the global default.
 *
 * @param kind - URL or ECB service type
 * @param raw - persisted override in minutes (number or decimal integer string)
 */
function explicitServiceInterval(kind, raw) {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))) {
        return undefined;
    }
    const n = Number(raw);
    const min = kind === 'ECB' ? exports.MIN_CURRENCY_INTERVAL_MINUTES : exports.MIN_WEBSITE_INTERVAL_MINUTES;
    return Number.isInteger(n) && n >= min && n <= exports.MAX_SERVICE_INTERVAL_MINUTES ? n : undefined;
}
/** Resolve a service delay in milliseconds; zero means no recurring poll.
 *
 * @param kind - URL or ECB service type
 * @param raw - explicit override in minutes, independent of the legacy presence/enable setting
 * @param websiteMs - current global presence scan interval as milliseconds
 * @param currencyMinutes - legacy global external IP/ECB interval in minutes (zero disables inherited ECB polling)
 */
function effectiveServiceIntervalMs(kind, raw, websiteMs, currencyMinutes) {
    const override = explicitServiceInterval(kind, raw);
    if (override !== undefined) {
        return override * MINUTE_MS;
    }
    // Existing installations used the scan delay verbatim for websites and
    // parseInt(external) minutes for ECB. The stricter minimum applies only to
    // newly configured per-service overrides, not inherited legacy defaults.
    const fallbackMs = kind === 'URL' ? websiteMs : parseInt(String(currencyMinutes)) * MINUTE_MS;
    return Number.isInteger(fallbackMs) && fallbackMs > 0 && fallbackMs <= MAX_POLL_INTERVAL_MS ? fallbackMs : 0;
}
/** Group enabled services sharing a delay while preserving their runtime row order and values.
 *
 * @param devices - normalized runtime devices (enabled is the existing numeric status/delay flag)
 * @param kind - which service type to schedule
 * @param websiteMs - original global scan interval in milliseconds
 * @param currencyMinutes - original global ECB/external IP interval in minutes
 */
function serviceIntervalGroups(devices, kind, websiteMs, currencyMinutes) {
    const groups = new Map();
    for (const device of devices) {
        if (device.type !== kind || !device.enabled) {
            continue;
        }
        const interval = effectiveServiceIntervalMs(kind, device.pollIntervalMinutes, websiteMs, currencyMinutes);
        if (!interval) {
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
//# sourceMappingURL=servicePollIntervals.js.map