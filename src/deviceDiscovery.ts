import { isIP } from 'node:net';
import { Resolver } from 'node:dns/promises';

const TTL_MS = 5 * 60_000;
const MAX_OBSERVATIONS = 1000;
const DNS_CACHE_MS = 60_000;
const DNS_CONCURRENCY = 8;
const DNS_BATCH = 128;
const DNS_BUDGET_MS = 4_000;

interface DiscoveryResolver {
    reverse(ip: string): Promise<string[]>;
    cancel(): void;
}

// Only reverse-resolve observed private/link-local addresses, never arbitrary/public addresses.
const localAddress = (ip: string): boolean => {
    const family = isIP(ip);
    if (family === 4) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    return family === 6 && !ip.includes('%') && /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/i.test(ip);
};

// Router-generated labels and DHCP client IDs are inferior to real human-readable hostnames.
const opaqueName = (name: string): boolean =>
    !name ||
    !!isIP(name) ||
    /^(?:(?:pc|device|unknown)[-_: ]*)?(?:[a-f0-9][:-]?){8,}$/i.test(name) ||
    /^(?:pc|device)[-_: ]+\d+(?:[-_: .]\d+){2,}$/i.test(name);

const MAC = /^(?:[\da-f]{2}:){5}[\da-f]{2}$/i;
const normalizeMac = (value?: string): string => (value && MAC.test(value.trim()) ? value.trim().toLowerCase() : '');
const cleanName = (value?: string): string => {
    const name =
        value
            ?.split('')
            .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
            .join('')
            .trim()
            .slice(0, 120) || '';
    return /^(unknown|\(unknown\)|n\/a)$/i.test(name) ? '' : name;
};

const ptrName = (names: string[]): string => {
    for (const raw of names) {
        // Use the host label (not its local DNS suffix) just as configured device names do.
        const value = cleanName(raw.replace(/\.$/, ''));
        if (!value || opaqueName(value)) {
            continue;
        }
        const host = value.split('.')[0];
        if (host && !opaqueName(host) && /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(host)) {
            return host;
        }
    }
    return '';
};

interface Observation {
    kind: 'network' | 'bluetooth';
    ip?: string;
    mac?: string;
    name?: string;
    source: string;
    at: number;
}

/** A bounded, process-local inventory of fresh observations only. Never persisted or sent to states. */
export class DeviceDiscovery {
    private readonly observations = new Map<string, Observation>();
    private readonly dnsNames = new Map<string, { identity: string; name: string; until: number }>();
    private dnsTask?: Promise<void>;

    /**
     * @param createResolver Dedicated DNS resolver; defaults to system configuration without any server override.
     * @param dnsBudgetMs Overall bounded enrichment window.
     */
    constructor(
        private readonly createResolver: () => DiscoveryResolver = () => new Resolver({ timeout: 1000, tries: 1 }),
        private readonly dnsBudgetMs = DNS_BUDGET_MS,
    ) {}

    private networkIdentities(now: number): Map<string, string> {
        this.prune(now);
        const ips = new Map<string, Set<string>>();
        for (const entry of this.observations.values()) {
            if (entry.kind !== 'network' || !entry.ip || !localAddress(entry.ip)) {
                continue;
            }
            const macs = ips.get(entry.ip) ?? new Set<string>();
            if (entry.mac) {
                macs.add(entry.mac);
            }
            ips.set(entry.ip, macs);
        }
        // No PTR attribution to ambiguous IPs or to an old owner's cached MAC.
        return new Map([...ips].filter(([, macs]) => macs.size <= 1).map(([ip, macs]) => [ip, [...macs][0] ?? '']));
    }

    /**
     * Enrich already-observed network rows on UI demand, not during monitoring. No scans or writes.
     *
     * @param signal Adapter shutdown signal.
     */
    async enrichNetworkNames(signal: AbortSignal): Promise<void> {
        if (signal.aborted) {
            return;
        }
        if (this.dnsTask) {
            return this.dnsTask;
        }
        const now = Date.now();
        const identities = this.networkIdentities(now);
        const queue: [string, string][] = [];
        for (const [ip, identity] of identities) {
            const cached = this.dnsNames.get(ip);
            if (!cached || cached.identity !== identity || cached.until <= now) {
                queue.push([ip, identity]);
            }
        }
        for (const [ip, cached] of this.dnsNames) {
            if (identities.get(ip) !== cached.identity || cached.until <= now) {
                this.dnsNames.delete(ip);
            }
        }
        if (!queue.length) {
            return;
        }
        const work = async (): Promise<void> => {
            const resolver = this.createResolver();
            const deadline = AbortSignal.any([signal, AbortSignal.timeout(this.dnsBudgetMs)]);
            const pending = queue.slice(0, DNS_BATCH);
            // Mark attempts before issuing queries, including hung requests. Repeated busy/cached
            // responses may not hammer the DNS server when PTR records are absent.
            let stop!: () => void;
            const stopped = new Promise<void>((resolve) => {
                stop = resolve;
            });
            const cancel = (): void => {
                try {
                    resolver.cancel();
                } catch {
                    /* No pending queries. */
                }
                stop();
            };
            deadline.addEventListener('abort', cancel, { once: true });
            const worker = async (): Promise<void> => {
                while (!deadline.aborted) {
                    const entry = pending.shift();
                    if (!entry) {
                        return;
                    }
                    const [ip, identity] = entry;
                    // State may have changed after the initial snapshot.
                    if (this.networkIdentities(Date.now()).get(ip) !== identity) {
                        continue;
                    }
                    const attempted = { identity, name: '', until: Date.now() + DNS_CACHE_MS };
                    this.dnsNames.set(ip, attempted);
                    try {
                        const name = ptrName(await resolver.reverse(ip));
                        if (
                            !deadline.aborted &&
                            this.networkIdentities(Date.now()).get(ip) === identity &&
                            this.dnsNames.get(ip) === attempted
                        ) {
                            attempted.name = name;
                        }
                    } catch {
                        /* Missing PTR or resolver timeout: leave the negative cache. */
                    }
                }
            };
            try {
                if (deadline.aborted) {
                    cancel();
                    return;
                }
                await Promise.race([
                    Promise.allSettled(Array.from({ length: Math.min(DNS_CONCURRENCY, pending.length) }, worker)),
                    stopped,
                ]);
            } finally {
                deadline.removeEventListener('abort', cancel);
            }
        };
        this.dnsTask = work()
            .catch(() => undefined)
            .finally(() => {
                this.dnsTask = undefined;
            });
        return this.dnsTask;
    }

    private record(entry: Observation): void {
        const key = `${entry.kind}:${entry.mac || ''}:${entry.ip || ''}:${entry.source}`;
        const old = this.observations.get(key);
        this.observations.delete(key);
        const previous = old && entry.at - old.at <= TTL_MS ? old.name : undefined;
        this.observations.set(key, { ...entry, name: entry.name || previous });
        this.prune(entry.at);
    }

    private prune(now: number): void {
        for (const [key, entry] of this.observations) {
            if (now - entry.at > TTL_MS || this.observations.size > MAX_OBSERVATIONS) {
                this.observations.delete(key);
            }
        }
    }

    /**
     * Record one network observation.
     *
     * @param observation A scanner observation.
     * @param observation.ipAddress
     * @param observation.macAddress
     * @param observation.hostName
     * @param observation.hosts
     * @param observation.by
     * @param now Current timestamp for expiration.
     */
    network(
        observation: { ipAddress?: string; macAddress?: string; hostName?: string; hosts?: string[]; by: string },
        now = Date.now(),
    ): void {
        const ip = observation.ipAddress?.trim().toLowerCase() || '';
        const mac = normalizeMac(observation.macAddress);
        const validIp = isIP(ip) ? ip : '';
        if (validIp || mac) {
            this.record({
                kind: 'network',
                ip: validIp,
                mac,
                name: cleanName(observation.hostName || observation.hosts?.[0]),
                source: observation.by,
                at: now,
            });
        }
    }

    /**
     * Record one Bluetooth observation.
     *
     * @param observation A scanner observation.
     * @param observation.address
     * @param observation.btName
     * @param observation.by
     * @param now Current timestamp for expiration.
     */
    bluetooth(observation: { address: string; btName?: string; by: string }, now = Date.now()): void {
        const mac = normalizeMac(observation.address);
        if (mac) {
            this.record({
                kind: 'bluetooth',
                mac,
                name: cleanName(observation.btName),
                source: observation.by,
                at: now,
            });
        }
    }

    /**
     * Return fresh, grouped selection options.
     *
     * @param kind
     * @param now Current timestamp for expiration.
     */
    results(
        kind: 'network' | 'bluetooth',
        now = Date.now(),
    ): {
        name: string;
        ip: string;
        macs: string;
        bluetooth: string;
        source: string;
        token: string;
        selected: boolean;
    }[] {
        return this.options(now).flatMap((option) => {
            const row = JSON.parse(Buffer.from(option.value, 'base64url').toString('utf8'));
            return row.kind === kind
                ? [
                      {
                          name: row.name,
                          ip: row.ip,
                          macs: row.macs,
                          bluetooth: row.bluetooth,
                          source: row.source,
                          token: option.value,
                          selected: false,
                      },
                  ]
                : [];
        });
    }

    options(now = Date.now()): { label: string; value: string; noTranslation: true }[] {
        this.prune(now);
        const entries = [...this.observations.values()];
        const localIdentities = this.networkIdentities(now);
        // If a fresh IP has more than one MAC, do not claim that it belongs to either device.
        const identities = new Map<string, Set<string>>();
        for (const entry of entries) {
            if (entry.kind === 'network' && entry.ip && entry.mac) {
                const macs = identities.get(entry.ip) || new Set<string>();
                macs.add(entry.mac);
                identities.set(entry.ip, macs);
            }
        }
        const groups = new Map<
            string,
            {
                kind: Observation['kind'];
                name: string;
                nameRank: number;
                ips: Set<string>;
                mac: string;
                sources: Set<string>;
                oldest: number;
            }
        >();
        for (const entry of entries) {
            const macs = identities.get(entry.ip || '');
            // Never merge Bluetooth and network identities merely because the MAC matches.
            const mac = entry.mac || (entry.kind === 'network' && macs?.size === 1 ? [...macs][0] : '');
            const key = `${entry.kind}:${mac || entry.ip}`;
            const group = groups.get(key) || {
                kind: entry.kind,
                name: '',
                nameRank: 0,
                ips: new Set<string>(),
                mac,
                sources: new Set<string>(),
                oldest: entry.at,
            };
            if (entry.ip && (!mac || !macs || macs.size <= 1)) {
                group.ips.add(entry.ip);
            }
            const candidate = entry.name || '';
            // Preserve a meaningful reported hostname; prefer DNS over opaque client identifiers.
            const rank = candidate
                ? entry.kind === 'network'
                    ? opaqueName(candidate)
                        ? 1
                        : entry.source === 'dhcp'
                          ? 4
                          : 3
                    : 3
                : 0;
            if (rank >= group.nameRank && candidate) {
                group.name = candidate;
                group.nameRank = rank;
            }
            if (entry.kind === 'network' && entry.ip && group.nameRank < 2) {
                const cached = this.dnsNames.get(entry.ip);
                if (cached?.name && cached.until > now && localIdentities.get(entry.ip) === cached.identity) {
                    group.name = cached.name;
                    group.nameRank = 2;
                }
            }
            group.sources.add(entry.source);
            group.oldest = Math.min(group.oldest, entry.at);
            groups.set(key, group);
        }
        return [...groups.values()]
            .map((group) => {
                const ip = [...group.ips].sort().join(',');
                const address = group.mac || ip;
                const name = group.name || `${group.kind}_${address.replace(/[^\da-z]/gi, '_')}`;
                const row = {
                    name,
                    ip,
                    macs: group.kind === 'network' ? group.mac : '',
                    bluetooth: group.kind === 'bluetooth' ? group.mac : '',
                    enabled: -1,
                    kind: group.kind,
                    source: [...group.sources].sort().join(', '),
                    expires: group.oldest + TTL_MS,
                };
                return {
                    label: `${group.kind === 'network' ? 'Network' : 'Bluetooth'} · ${name} · ${[ip, group.mac].filter(Boolean).join(' · ')} (${[...group.sources].sort().join(', ')})`,
                    value: Buffer.from(JSON.stringify(row), 'utf8').toString('base64url'),
                    noTranslation: true as const,
                };
            })
            .sort((a, b) => a.label.localeCompare(b.label));
    }
}

/**
 * Discovery addresses are private; only the administrator's settings UI may request them.
 *
 * @param message
 * @param message.from
 * @param message.user
 */
export function isAdminMessageSender(from: string): boolean {
    return /^system\.adapter\.admin\.\d+$/.test(from);
}

type AdminInstance = {
    _id?: string;
    type?: string;
    common?: { enabled?: boolean; name?: string };
    native?: Record<string, unknown>;
};

function isMatchingAdminInstance(from: string, instance?: AdminInstance | null): boolean {
    return (
        isAdminMessageSender(from) &&
        instance?._id === from &&
        instance.type === 'instance' &&
        instance.common?.name === 'admin' &&
        instance.common.enabled === true
    );
}

type AdministratorUser = { _id?: string; type?: string; common?: { enabled?: boolean } };
type AdministratorGroup = { _id?: string; type?: string; common?: { enabled?: boolean; members?: unknown[] } };

function userId(value: unknown): string | undefined {
    return typeof value === 'string' &&
        value.startsWith('system.user.') &&
        value.length > 'system.user.'.length &&
        !/[\s*]/.test(value)
        ? value
        : undefined;
}

// Older Admin/controller combinations can omit message.user when authentication
// is disabled. Read the actual settings instead of trusting an identity in the request.
export function discoveryPrincipal(
    message: { from: string; user?: string },
    instance?: AdminInstance | null,
): string | undefined {
    if (!isAdminMessageSender(message.from)) {
        return undefined;
    }
    if (message.user !== undefined) {
        return userId(message.user);
    }
    if (!isMatchingAdminInstance(message.from, instance)) {
        return undefined;
    }
    const native = instance?.native;
    if (
        native?.auth !== false ||
        native.accessLimit !== false ||
        native.accessApplyRights === true ||
        native.whiteListEnabled === true ||
        (native.whiteListSettings !== undefined &&
            (native.whiteListSettings === null ||
                typeof native.whiteListSettings !== 'object' ||
                Array.isArray(native.whiteListSettings) ||
                Object.keys(native.whiteListSettings).length !== 0))
    ) {
        return undefined;
    }
    const configured = native.defaultUser;
    return typeof configured === 'string' && configured
        ? userId(configured.startsWith('system.user.') ? configured : `system.user.${configured}`)
        : undefined;
}

// Admin's own authorization model recognizes enabled members of the
// administrators group. An explicitly identified non-admin never gets a fallback.
export function mayReadDiscovery(
    message: { from: string; user?: string },
    instance?: AdminInstance | null,
    user?: AdministratorUser | null,
    group?: AdministratorGroup | null,
): boolean {
    const principal = discoveryPrincipal(message, instance);
    if (!principal) {
        return false;
    }
    if (principal === 'system.user.admin') {
        return true;
    }
    return (
        user?._id === principal &&
        user.type === 'user' &&
        user.common?.enabled === true &&
        group?._id === 'system.group.administrator' &&
        group.type === 'group' &&
        group.common?.enabled !== false &&
        Array.isArray(group.common?.members) &&
        group.common.members.includes(principal)
    );
}

/** A default admin ACL without login is not enough for privileged system repair. */
export function hasAuthenticatedAdminInstance(from: string, instance?: AdminInstance | null): boolean {
    return isMatchingAdminInstance(from, instance) && instance?.native?.auth === true;
}

/**
 * Restrict one-shot ARP discovery to already configured, shell-safe arguments.
 *
 * @param value
 */
export function explicitArpArguments(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }
    const args = value.trim();
    return args && /^[a-z0-9 _.,:=/+%-]+$/i.test(args) ? args : '';
}

/**
 * Explicit ARP/local BLE observations must never write the presence/unknown-device state path.
 *
 * @param kind
 * @param source
 * @param idle
 * @param explicit
 */
export function inventoryOnlyObservation(
    kind: 'network' | 'bluetooth',
    source: string,
    idle: boolean,
    explicit: boolean,
): boolean {
    return idle || (explicit && (kind === 'network' ? source === 'arp' : source !== 'gateway'));
}

/** Coordinate periodic and explicitly requested scans without overlapping scanner ownership. */
export class DiscoveryScanLock {
    private running?: Promise<void>;

    /** Is there a scan holding the controller? */
    get active(): boolean {
        return !!this.running;
    }

    /**
     * Wait for existing discovery, then perform a regular scan.
     *
     * @param run Scanner callback.
     */
    async periodic(run: () => Promise<void>): Promise<void> {
        while (this.running) {
            await this.running.catch(() => undefined);
        }
        await this.start(run);
    }

    /**
     * Start a scan only if the lock is free.
     *
     * @param run Scanner callback.
     */
    start(run: () => Promise<void>): Promise<void> | undefined {
        if (this.running) {
            return;
        }
        const task = Promise.resolve()
            .then(run)
            .finally(() => {
                if (this.running === task) {
                    this.running = undefined;
                }
            });
        this.running = task;
        return task;
    }
}

/**
 * Validate requests from the two distinct discovery controls.
 *
 * @param value
 */
export function isDiscoveryKind(value: unknown): value is 'network' | 'bluetooth' {
    return value === 'network' || value === 'bluetooth';
}

/**
 * Search status text for the configured ioBroker system language, English fallback.
 *
 * @param status
 * @param language
 */
export function discoveryStatusText(status: string, language: string): string {
    const translations: Record<string, Record<string, string>> = {
        de: {
            'busy (refresh after scan)': 'Scan läuft (danach aktualisieren)',
            'cached (30-second cooldown)': 'Zwischenergebnis (30 s Wartezeit)',
            'ARP permission missing': 'ARP-Berechtigung fehlt',
            'ARP scan completed': 'ARP-Suche abgeschlossen',
            'ARP failed': 'ARP-Suche fehlgeschlagen',
            'ARP unavailable/disabled': 'ARP nicht verfügbar/deaktiviert',
            'ARP package missing': 'arp-scan nicht installiert',
            'No eligible local IPv4 network': 'Kein geeignetes lokales IPv4-Netz',
            'Local network search: ping unavailable': 'Lokale Netzwerksuche: Ping nicht verfügbar',
            'Local network search completed': 'Lokale Netzwerksuche beendet',
            'Local network search completed (limited range)': 'Lokale Netzwerksuche beendet (begrenzter Adressbereich)',
            'Local network search failed': 'Lokale Netzwerksuche fehlgeschlagen',
            'BLE Gateway unavailable': 'BLE Gateway nicht verfügbar',
            'BLE Gateway scan requested': 'BLE-Gateway-Suche beendet',
            'BLE Gateway failed': 'BLE-Gateway-Suche fehlgeschlagen',
            'BLE Gateway (cached observations)': 'BLE Gateway (aktuelle Beobachtungen)',
            'BLE permission missing': 'BLE-Berechtigung fehlt',
            'BLE scan requested': 'BLE-Suche beendet',
            'BLE failed': 'BLE-Suche fehlgeschlagen',
            'BLE unavailable': 'BLE nicht verfügbar',
        },
    };
    return status
        .split(' · ')
        .map((part) => translations[language]?.[part] || part)
        .join(' · ');
}
