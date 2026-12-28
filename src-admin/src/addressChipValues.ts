export type AddressKind = 'network' | 'bluetooth';

/** Keep each old list entry, including duplicates, blank legacy tokens and spelling. */
export function addressEntries(value: unknown): unknown[] {
    if (Array.isArray(value)) {
        return value;
    }
    return typeof value === 'string' && value.length ? value.split(',') : [];
}

/** Only string-style lists are parsed this way by Radar2's existing runtime. */
export function displayAddress(entry: unknown, original: unknown): string {
    if (typeof entry !== 'string') {
        // oxlint-disable-next-line typescript/no-base-to-string -- Keep existing conversion of legacy or external configuration values.
        return String(entry ?? '');
    }
    return typeof original === 'string' ? entry.replace(/['[\]\s]/g, '') : entry;
}

function normalizedMac(value: string): string | undefined {
    if (/^(?:[\da-f]{2}:){5}[\da-f]{2}$/i.test(value) || /^(?:[\da-f]{2}-){5}[\da-f]{2}$/i.test(value)) {
        return value.replace(/-/g, ':').toLowerCase();
    }
    if (/^[\da-f]{12}$/i.test(value) || /^(?:[\da-f]{4}\.){2}[\da-f]{4}$/i.test(value)) {
        return value.replace(/\./g, '').toLowerCase().match(/.{2}/g)?.join(':');
    }
    return undefined;
}

function isIpv4(value: string): boolean {
    const parts = value.split('.');
    return parts.length === 4 && parts.every(part => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

function normalizedIpv6(value: string): string | undefined {
    // The browser's URL parser validates compressed and IPv4-mapped IPv6.
    // Validate the literal and optional zone first to prevent URL syntax from
    // being accepted as an address (brackets, ports, credentials, paths etc.).
    const match = /^([\da-f:.]+)(?:%([\da-z.:-]+))?$/i.exec(value);
    if (!match || !match[1].includes(':')) {
        return undefined;
    }
    try {
        const hostname = new URL(`http://[${match[1]}]/`).hostname;
        if (!hostname.startsWith('[') || !hostname.endsWith(']')) {
            return undefined;
        }
        // Radar2 lowercases observed IP addresses (including any scope ID).
        return hostname.slice(1, -1) + (match[2] ? `%${match[2].toLowerCase()}` : '');
    } catch {
        return undefined;
    }
}

/** New entries must be useful to the existing address-based detection. */
export function normalizeAddress(value: string, kind: AddressKind): string | undefined {
    const mac = normalizedMac(value);
    if (mac) {
        return mac;
    }
    if (kind === 'network') {
        return isIpv4(value) ? value : normalizedIpv6(value);
    }
    return undefined;
}

// The runtime compares exact strings. Arrays are used as supplied; the old
// comma-separated strings are stripped, with Bluetooth strings also lowercased.
// A normalized new entry must remain addable when differently spelled legacy
// data would not actually suppress that address. Never rewrite the old data.
function runtimeKey(entry: unknown, original: unknown, kind: AddressKind): string | undefined {
    if (typeof entry !== 'string') {
        return undefined;
    }
    if (typeof original !== 'string') {
        return entry;
    }
    const stripped = displayAddress(entry, original);
    return kind === 'bluetooth' ? stripped.toLowerCase() : stripped;
}

function packEntries(original: unknown, entries: unknown[]): unknown {
    // The original native storage type is retained even after deleting the last
    // item; an empty knownIPs string/array must still disable periodic ARP.
    if (typeof original !== 'string') {
        return entries;
    }
    // A single retained blank legacy token must not become an empty list.
    // Radar2 already accepts bracketed lists and strips the brackets at runtime.
    return entries.length === 1 && entries[0] === '' ? '[]' : entries.join(',');
}

/** Explicit add/paste: all tokens must be valid; duplicates are skipped. No changes on invalid input. */
export function addAddresses(
    original: unknown,
    input: string,
    kind: AddressKind,
): { value: unknown; invalid: string[] } {
    const tokens = input.split(/[\s,]+/).filter(Boolean);
    const invalid: string[] = [];
    const existing = addressEntries(original);
    const seen = new Set(existing.map(entry => runtimeKey(entry, original, kind)));
    const added: string[] = [];
    for (const token of tokens) {
        const normalized = normalizeAddress(token, kind);
        if (!normalized) {
            invalid.push(token);
            continue;
        }
        if (!seen.has(normalized)) {
            seen.add(normalized);
            added.push(normalized);
        }
    }
    return {
        value: invalid.length || !added.length ? original : packEntries(original, [...existing, ...added]),
        invalid,
    };
}

/** Remove one occurrence by index, never all copies of a duplicate legacy token. */
export function removeAddress(original: unknown, index: number): unknown {
    const entries = addressEntries(original);
    if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
        return original;
    }
    return packEntries(
        original,
        entries.filter((_, position) => position !== index),
    );
}
