export type DiscoveryKind = 'network' | 'bluetooth';
/** One fresh observation returned to the local Admin discovery dialog. */
export interface DiscoveryResult {
    /** Observed host or Bluetooth name. */
    name: string;
    /** Observed network address(es). */
    ip: string;
    /** Observed network MAC address. */
    macs: string;
    /** Observed Bluetooth address. */
    bluetooth: string;
    /** Scanner or observation source. */
    source: string;
    /** Fresh immutable selection payload. */
    token: string;
}

type DeviceRow = Record<string, unknown>;
const fields = ['ip', 'macs', 'bluetooth'] as const;
const values = (value: unknown): string[] =>
    (Array.isArray(value) ? value : (typeof value === 'string' ? value : '').split(','))
        .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))
        .filter(Boolean);
const clean = (value: unknown): string =>
    (typeof value === 'string' ? value : '')
        .trim()
        .replace(/[\s.]/g, '_')
        .replace(/[\][*,;'"`<>\\?]/g, '_')
        .slice(0, 100);

const runtimeName = (value: unknown): string => (typeof value === 'string' ? value.trim().replace(/[\s.]/g, '_') : '');
const normalizedId = (value: unknown): string => runtimeName(value).replace(/-$/, '').toLowerCase();
const prototypeNames = new Set(Object.getOwnPropertyNames(Object.prototype).map((name) => name.toLowerCase()));
const reserved = (name: string): boolean =>
    ['info', '_externalnetwork', '_uips', '_ubts', '_allhere', '_ishere', '_nothere', '_nhere'].includes(
        normalizedId(name),
    ) ||
    /^_uwz\d*$/.test(normalizedId(name)) ||
    prototypeNames.has(normalizedId(name));
const serviceNames = (settings: Record<string, unknown>): string[] => {
    const names: string[] = [];
    for (const [key, prefix] of [
        ['websites', ''],
        ['currencies', 'ECB'],
        ['printers', 'HP'],
    ]) {
        const list = settings[key];
        if (!Array.isArray(list)) {
            continue;
        }
        for (const record of list) {
            if (!record || typeof record.name !== 'string') {
                continue;
            }
            const name = runtimeName(record.name);
            names.push(
                prefix && name && name !== prefix && !name.startsWith(`${prefix}-`) ? `${prefix}-${name}` : name,
            );
        }
    }
    return names;
};

/**
 * Validate draft structure before permitting a modal write.
 *
 * @param value
 */
export function validDiscoveryDraft(value: unknown): value is DeviceRow[] {
    return (
        Array.isArray(value) &&
        value.every((row) => !!row && typeof row === 'object' && !Array.isArray(row) && typeof row.name === 'string')
    );
}

/**
 * Compare address fields of the current draft; never merge Bluetooth and network identities automatically.
 *
 * @param row
 * @param existing
 */
export function isAlreadyConfigured(row: DiscoveryResult, existing: DeviceRow[]): boolean {
    return existing.some(
        (device) =>
            !!device &&
            typeof device === 'object' &&
            fields.some((key) => {
                // The runtime treats a leading ! as BLE-only, not as part of the address.
                const comparable = (value: unknown) =>
                    values(value).map((v) => (key === 'bluetooth' && v.startsWith('!') ? v.slice(1).trim() : v));
                const discovered = comparable(row[key]);
                return comparable(device[key]).some((v) => v && discovered.includes(v));
            }),
    );
}

/**
 * Merge only explicit, unexpired choices into the current Admin draft, preserving all existing rows and fields.
 *
 * @param existing
 * @param selected
 * @param kind
 * @param now
 * @param settings
 */
export function appendDiscoverySelection(
    existing: DeviceRow[],
    selected: DiscoveryResult[],
    kind: DiscoveryKind,
    now = Date.now(),
    settings: Record<string, unknown> = {},
): DeviceRow[] {
    if (!validDiscoveryDraft(existing)) {
        return existing;
    }
    let rows = existing;
    const otherNames = serviceNames(settings);
    for (const candidate of selected) {
        let row: { name: string; ip: string; macs: string; bluetooth: string; expires: number; kind: DiscoveryKind };
        try {
            row = JSON.parse(
                new TextDecoder().decode(
                    Uint8Array.from(atob(candidate.token.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
                        c.charCodeAt(0),
                    ),
                ),
            );
        } catch {
            continue;
        }
        if (
            !row ||
            row.kind !== kind ||
            typeof row.expires !== 'number' ||
            row.expires < now ||
            typeof row.name !== 'string' ||
            fields.some((key) => typeof row[key] !== 'string') ||
            (!row.ip && !row.macs && !row.bluetooth) ||
            fields.some((key) => row[key] !== candidate[key]) ||
            isAlreadyConfigured(candidate, rows)
        ) {
            continue;
        }
        let base = clean(row.name).replace(/-+$/, '') || 'Device';
        // A trailing '-' changes presence semantics; HP-/ECB- prefixes select special services.
        if (base.length < 2 || reserved(base) || /^(HP|ECB)-/.test(base)) {
            base = `Device_${base}`;
        }
        let name = base;
        let suffix = 2;
        while (
            [...rows.map((device) => device.name), ...otherNames].some(
                (value) => normalizedId(value) === normalizedId(name),
            )
        ) {
            const tail = `_${suffix++}`;
            name = `${base.slice(0, 100 - tail.length)}${tail}`;
        }
        rows = [...rows, { name, ip: row.ip, macs: row.macs, bluetooth: row.bluetooth, enabled: -1 }];
    }
    return rows;
}
