"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_STANDARD_AWAY_SECONDS = void 0;
exports.explicitStandardAwaySeconds = explicitStandardAwaySeconds;
exports.configuredStandardAwaySeconds = configuredStandardAwaySeconds;
/** Whole-second explicit standard away delay; legacy minute values are retained separately. */
exports.MAX_STANDARD_AWAY_SECONDS = Math.floor(8.64e15 / 1001) - 1;
function explicitStandardAwaySeconds(raw) {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))) {
        return undefined;
    }
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= 1 && n <= exports.MAX_STANDARD_AWAY_SECONDS ? n : undefined;
}
/** Configured legacy delay in seconds; runtime still applies its previous legacy scan-dependent adjustment. */
function configuredStandardAwaySeconds(legacyMinutes, explicitSeconds) {
    const explicit = explicitStandardAwaySeconds(explicitSeconds);
    if (explicit !== undefined) {
        return explicit;
    }
    const minutes = Number(legacyMinutes);
    return (Number.isFinite(minutes) ? Math.max(1, Math.trunc(minutes)) : 1) * 60;
}
//# sourceMappingURL=standardAwayDelay.js.map