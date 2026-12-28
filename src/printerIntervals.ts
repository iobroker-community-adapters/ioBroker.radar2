/** HP ink polling uses minutes. The maximum is the existing Node polling timer limit. */
export const MIN_INK_INTERVAL_MINUTES = 100;
export const MAX_INK_INTERVAL_MINUTES = Math.floor(2_147_483_647 / 60_000);

export function explicitInkInterval(raw: unknown): number | undefined {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))) {
        return undefined;
    }
    const n = Number(raw);
    return Number.isInteger(n) && n >= MIN_INK_INTERVAL_MINUTES && n <= MAX_INK_INTERVAL_MINUTES ? n : undefined;
}

/** Retain the adapter's former global normalization, including malformed legacy values. */
export function legacyInkInterval(raw: unknown): number {
    const n = parseInt(String(raw));
    return !raw || n < MIN_INK_INTERVAL_MINUTES ? MIN_INK_INTERVAL_MINUTES : n;
}

/** Group independent printers by interval; each group retains the existing serial poll. */
export function inkIntervalGroups<T extends { type: string; enabled: number; inkIntervalMinutes?: unknown }>(
    devices: readonly T[],
    globalMinutes: number,
): Map<number, T[]> {
    const groups = new Map<number, T[]>();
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
        } else {
            groups.set(interval, [device]);
        }
    }
    return groups;
}
