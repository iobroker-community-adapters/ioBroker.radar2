/** The typed settings are translated in memory; no instance configuration is written at startup. */
export type ServiceKind = 'URL' | 'ECB' | 'printer';
export type ConfiguredDevice = {
    /** User-configured name; existing object IDs are derived from this value. */
    name: string;
    /** Legacy enable flag or individual presence delay. */
    enabled?: string | number;
    /** Optional interval for separated HP ink-monitoring entries. */
    inkIntervalMinutes?: string | number;
    /** Optional interval for separated website and ECB entries. */
    pollIntervalMinutes?: string | number;
    /** Legacy IP, URL or currency values. */
    ip?: string | string[];
    /** Configured network MAC addresses. */
    macs?: string | string[];
    /** Configured Bluetooth addresses. */
    bluetooth?: string | string[];
    /** Existing resolved IP metadata. */
    rip?: string | string[];
};
type TypedService = ConfiguredDevice & Record<string, unknown>;
export type ServiceRuntimeRow = ConfiguredDevice & {
    /** Explicit runtime service kind, never persisted by the adapter. */
    serviceKind?: ServiceKind;
    /** Original user-chosen service name, independent of the generated ID prefix. */
    serviceDisplayName?: string;
};
const groups = [
    { key: 'websites', field: 'url', kind: 'URL' },
    { key: 'currencies', field: 'codes', kind: 'ECB' },
    { key: 'printers', field: 'address', kind: 'printer' },
] as const;
const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);
const addresses = (value: unknown): value is string | string[] =>
    typeof value === 'string' || (Array.isArray(value) && value.every((part) => typeof part === 'string'));
const validRow = (value: unknown): value is TypedService => record(value) && typeof value.name === 'string';
const values = (value: unknown): string[] =>
    addresses(value) ? (Array.isArray(value) ? value : value.split(',')).map((part) => part.trim()) : [];

/** Convert a typed currency value to individual codes without filtering historical codes.
 *
 * @param input - legacy comma-separated string or array
 */
export function currencyCodes(input: string | string[]): string[] {
    return (Array.isArray(input) ? input : [input])
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean);
}

/**
 * Classify exactly as the old runtime, including case-sensitive service names.
 *
 * @param row - existing configured row
 */
export function legacyServiceKind(row: ConfiguredDevice): ServiceKind | undefined {
    const ip = values(row.ip);
    if (!ip.length || (ip.length === 1 && !ip[0])) {
        return undefined;
    }
    const name = row.name.trim().replace(/[\s.]/g, '_');
    if (name.startsWith('HP-')) {
        return 'printer';
    }
    if (name.startsWith('ECB-')) {
        return 'ECB';
    }
    if (ip[0].startsWith('http')) {
        return 'URL';
    }
    return undefined;
}

/**
 * Preserve ordering of all legacy rows. Reject malformed lists for safe cleanup.
 *
 * @param config - instance settings or the current unsaved dialog data
 */
export function configuredServiceRows(config: unknown): ServiceRuntimeRow[] | null {
    if (!record(config) || !Array.isArray(config.devices) || !config.devices.every(validRow)) {
        return null;
    }
    const rows: ServiceRuntimeRow[] = config.devices.map((row) => ({
        ...row,
        serviceKind: undefined,
        serviceDisplayName: undefined,
    }));
    for (const group of groups) {
        const list = config[group.key] ?? [];
        if (!Array.isArray(list) || !list.every((row) => validRow(row) && addresses(row[group.field]))) {
            return null;
        }
        for (const entry of list) {
            const row = { ...entry };
            const originalInput = row[group.field] as string | string[];
            const input = group.kind === 'ECB' ? currencyCodes(originalInput) : originalInput;
            delete row[group.field];
            const originalName = row.name;
            // Keep the historical ID families used by hierarchy protection, cleanup and leaf metadata.
            const normalizedName = originalName.trim().replace(/[\s.]/g, '_');
            const prefix = group.kind === 'ECB' ? 'ECB' : group.kind === 'printer' ? 'HP' : '';
            const name =
                prefix && normalizedName && normalizedName !== prefix && !normalizedName.startsWith(`${prefix}-`)
                    ? `${prefix}-${normalizedName}`
                    : originalName;
            rows.push({ ...row, name, ip: input, serviceKind: group.kind, serviceDisplayName: originalName });
        }
    }
    return rows;
}

/**
 * Return a complete proposed dialog configuration, never persist or partially convert it.
 *
 * @param config - instance settings or the current unsaved dialog data
 */
export function migrateLegacyServices(config: unknown): Record<string, unknown> | null {
    if (!record(config)) {
        return null;
    }
    const merged = configuredServiceRows(config);
    if (!merged) {
        return null;
    }
    const ids = new Set<string>();
    for (const row of merged) {
        const name = row.name.trim().replace(/[\s.]/g, '_');
        const id = name.replace(/-$/, '');
        // Splitting the original list would change the first-wins ordering of duplicate IDs.
        if (name.length < 2 || !id || ids.has(id)) {
            return null;
        }
        ids.add(id);
    }
    const result: Record<string, unknown> = {};
    for (const group of groups) {
        result[group.key] = [];
    }
    const devices: TypedService[] = [];
    for (const row of config.devices as TypedService[]) {
        const group = groups.find((candidate) => candidate.kind === legacyServiceKind(row));
        if (!group) {
            devices.push({ ...row });
            continue;
        }
        // Old mixed-service rows participate in MAC/Bluetooth ownership before their type is
        // assigned. Reordering those entries could change which physical device is detected.
        // Leave the entire dialog intact if preserving those semantics is not possible.
        if (!values(row.ip).some(Boolean) || values(row.macs).some(Boolean) || values(row.bluetooth).some(Boolean)) {
            return null;
        }
        // A legacy URL row may contain malformed URLs. Conversion must not disable its
        // otherwise valid monitoring by enforcing the explicit HTTP(S) format afterwards.
        if (group.kind === 'URL' && values(row.ip).some((url) => !/^https?:\/\//i.test(url))) {
            return null;
        }
        // Never overwrite an existing metadata field just because its name matches the new input.
        if (
            Object.hasOwn(row, group.field) ||
            (group.kind === 'printer' && Object.hasOwn(row, 'inkIntervalMinutes')) ||
            (group.kind !== 'printer' && Object.hasOwn(row, 'pollIntervalMinutes'))
        ) {
            return null;
        }
        const serviceValue = group.kind === 'ECB' ? currencyCodes(row.ip as string | string[]) : row.ip;
        if (group.kind === 'ECB' && Array.isArray(serviceValue) && !serviceValue.length) {
            return null;
        }
        const service = { ...row, [group.field]: serviceValue };
        delete service.ip;
        (result[group.key] as TypedService[]).push(service);
    }
    // The legacy rows were evaluated before already-separated rows. Preserve
    // this order within each service group, even when a service fails early.
    for (const group of groups) {
        (result[group.key] as TypedService[]).push(...((config[group.key] ?? []) as TypedService[]));
    }
    return { ...result, devices };
}
