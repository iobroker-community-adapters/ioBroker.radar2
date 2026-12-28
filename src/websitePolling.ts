/** Evidence of completed explicit website checks, not the global scan's transient flags. */
export interface WebsitePollingEvidence {
    /** Timestamp of the latest successful completed check. */
    readonly lastSuccessMs?: number;
    /** Timestamp of the first consecutive failed check after the most recent success. */
    readonly failureSinceMs?: number;
}

/**
 * Record a completed check. Do not call for aborted or otherwise incomplete checks.
 * The first failure after a confirmed success starts the away grace; further failures cannot renew it.
 *
 * @param previous - Evidence of earlier completed checks
 * @param success - At least one configured URL responded successfully
 * @param nowMs - Actual observation timestamp in milliseconds
 */
export function recordWebsiteCheck(
    previous: WebsitePollingEvidence | undefined,
    success: boolean,
    nowMs: number,
): WebsitePollingEvidence {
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
export function websitePresence(
    evidence: WebsitePollingEvidence | undefined,
    nowMs: number,
    awayMinutes: number,
): boolean {
    if (evidence?.lastSuccessMs === undefined) {
        return false;
    }
    if (evidence.failureSinceMs === undefined) {
        return true;
    }
    return nowMs - evidence.failureSinceMs <= awayMinutes * 60_000;
}
