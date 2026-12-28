"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordWebsiteCheck = recordWebsiteCheck;
exports.websitePresence = websitePresence;
/**
 * Record a completed check. Do not call for aborted or otherwise incomplete checks.
 * The first failure after a confirmed success starts the away grace; further failures cannot renew it.
 *
 * @param previous - Evidence of earlier completed checks
 * @param success - At least one configured URL responded successfully
 * @param nowMs - Actual observation timestamp in milliseconds
 */
function recordWebsiteCheck(previous, success, nowMs) {
    if (!Number.isFinite(nowMs)) {
        return previous ?? {};
    }
    if (success) {
        return { lastSuccessMs: nowMs };
    }
    return {
        lastSuccessMs: previous?.lastSuccessMs,
        failureSinceMs: previous?.failureSinceMs ?? nowMs,
    };
}
/**
 * Evaluate explicit website presence; healthy evidence never times out merely because the next check is not due.
 * An actual failed check starts the configured away grace. A site with no confirmed success this run is absent.
 *
 * @param evidence - Latest completed check evidence; undefined means no check completed yet
 * @param nowMs - Evaluation time in milliseconds
 * @param awayMinutes - Effective legacy away-delay setting in minutes
 */
function websitePresence(evidence, nowMs, awayMinutes) {
    if (evidence?.lastSuccessMs === undefined) {
        return false;
    }
    if (evidence.failureSinceMs === undefined) {
        return true;
    }
    return nowMs - evidence.failureSinceMs <= awayMinutes * 60_000;
}
//# sourceMappingURL=websitePolling.js.map