/** Whole-second explicit standard away delay; legacy minute values are retained separately. */
export const MAX_STANDARD_AWAY_SECONDS = Math.floor(8.64e15 / 1001) - 1;

export function explicitStandardAwaySeconds(raw: unknown): number | undefined {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))) {
        return undefined;
    }
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= 1 && n <= MAX_STANDARD_AWAY_SECONDS ? n : undefined;
}

/** Configured legacy delay in seconds; runtime still applies its previous legacy scan-dependent adjustment. */
export function configuredStandardAwaySeconds(legacyMinutes: unknown, explicitSeconds: unknown): number {
    const explicit = explicitStandardAwaySeconds(explicitSeconds);
    if (explicit !== undefined) {
        return explicit;
    }
    const minutes = Number(legacyMinutes);
    return (Number.isFinite(minutes) ? Math.max(1, Math.trunc(minutes)) : 1) * 60;
}
