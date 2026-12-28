"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DiscoveryScanLock = exports.DeviceDiscovery = void 0;
exports.isAdminMessageSender = isAdminMessageSender;
exports.discoveryPrincipal = discoveryPrincipal;
exports.mayReadDiscovery = mayReadDiscovery;
exports.hasAuthenticatedAdminInstance = hasAuthenticatedAdminInstance;
exports.explicitArpArguments = explicitArpArguments;
exports.inventoryOnlyObservation = inventoryOnlyObservation;
exports.isDiscoveryKind = isDiscoveryKind;
exports.discoveryStatusText = discoveryStatusText;
const node_net_1 = require("node:net");
const promises_1 = require("node:dns/promises");
const TTL_MS = 5 * 60_000;
const MAX_OBSERVATIONS = 1000;
const DNS_CACHE_MS = 60_000;
const DNS_CONCURRENCY = 8;
const DNS_BATCH = 128;
const DNS_BUDGET_MS = 4_000;
// Only reverse-resolve observed private/link-local addresses, never arbitrary/public addresses.
const localAddress = (ip) => {
    const family = (0, node_net_1.isIP)(ip);
    if (family === 4) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    return family === 6 && !ip.includes('%') && /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/i.test(ip);
};
// Router-generated labels and DHCP client IDs are inferior to real human-readable hostnames.
const opaqueName = (name) => !name ||
    !!(0, node_net_1.isIP)(name) ||
    /^(?:(?:pc|device|unknown)[-_: ]*)?(?:[a-f0-9][:-]?){8,}$/i.test(name) ||
    /^(?:pc|device)[-_: ]+\d+(?:[-_: .]\d+){2,}$/i.test(name);
const MAC = /^(?:[\da-f]{2}:){5}[\da-f]{2}$/i;
const normalizeMac = (value) => (value && MAC.test(value.trim()) ? value.trim().toLowerCase() : '');
const cleanName = (value) => {
    const name = value
        ?.split('')
        .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
        .join('')
        .trim()
        .slice(0, 120) || '';
    return /^(unknown|\(unknown\)|n\/a)$/i.test(name) ? '' : name;
};
const ptrName = (names) => {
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
/** A bounded, process-local inventory of fresh observations only. Never persisted or sent to states. */
class DeviceDiscovery {
    createResolver;
    dnsBudgetMs;
    observations = new Map();
    dnsNames = new Map();
    dnsTask;
    /**
     * @param createResolver Dedicated DNS resolver; defaults to system configuration without any server override.
     * @param dnsBudgetMs Overall bounded enrichment window.
     */
    constructor(createResolver = () => new promises_1.Resolver({ timeout: 1000, tries: 1 }), dnsBudgetMs = DNS_BUDGET_MS) {
        this.createResolver = createResolver;
        this.dnsBudgetMs = dnsBudgetMs;
    }
    networkIdentities(now) {
        this.prune(now);
        const ips = new Map();
        for (const entry of this.observations.values()) {
            if (entry.kind !== 'network' || !entry.ip || !localAddress(entry.ip)) {
                continue;
            }
            const macs = ips.get(entry.ip) ?? new Set();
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
    async enrichNetworkNames(signal) {
        if (signal.aborted) {
            return;
        }
        if (this.dnsTask) {
            return this.dnsTask;
        }
        const now = Date.now();
        const identities = this.networkIdentities(now);
        const queue = [];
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
        const work = async () => {
            const resolver = this.createResolver();
            const deadline = AbortSignal.any([signal, AbortSignal.timeout(this.dnsBudgetMs)]);
            const pending = queue.slice(0, DNS_BATCH);
            // Mark attempts before issuing queries, including hung requests. Repeated busy/cached
            // responses may not hammer the DNS server when PTR records are absent.
            let stop;
            const stopped = new Promise((resolve) => {
                stop = resolve;
            });
            const cancel = () => {
                try {
                    resolver.cancel();
                }
                catch {
                    /* No pending queries. */
                }
                stop();
            };
            deadline.addEventListener('abort', cancel, { once: true });
            const worker = async () => {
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
                        if (!deadline.aborted &&
                            this.networkIdentities(Date.now()).get(ip) === identity &&
                            this.dnsNames.get(ip) === attempted) {
                            attempted.name = name;
                        }
                    }
                    catch {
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
            }
            finally {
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
    record(entry) {
        const key = `${entry.kind}:${entry.mac || ''}:${entry.ip || ''}:${entry.source}`;
        const old = this.observations.get(key);
        this.observations.delete(key);
        const previous = old && entry.at - old.at <= TTL_MS ? old.name : undefined;
        this.observations.set(key, { ...entry, name: entry.name || previous });
        this.prune(entry.at);
    }
    prune(now) {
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
    network(observation, now = Date.now()) {
        const ip = observation.ipAddress?.trim().toLowerCase() || '';
        const mac = normalizeMac(observation.macAddress);
        const validIp = (0, node_net_1.isIP)(ip) ? ip : '';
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
    bluetooth(observation, now = Date.now()) {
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
    results(kind, now = Date.now()) {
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
    options(now = Date.now()) {
        this.prune(now);
        const entries = [...this.observations.values()];
        const localIdentities = this.networkIdentities(now);
        // If a fresh IP has more than one MAC, do not claim that it belongs to either device.
        const identities = new Map();
        for (const entry of entries) {
            if (entry.kind === 'network' && entry.ip && entry.mac) {
                const macs = identities.get(entry.ip) || new Set();
                macs.add(entry.mac);
                identities.set(entry.ip, macs);
            }
        }
        const groups = new Map();
        for (const entry of entries) {
            const macs = identities.get(entry.ip || '');
            // Never merge Bluetooth and network identities merely because the MAC matches.
            const mac = entry.mac || (entry.kind === 'network' && macs?.size === 1 ? [...macs][0] : '');
            const key = `${entry.kind}:${mac || entry.ip}`;
            const group = groups.get(key) || {
                kind: entry.kind,
                name: '',
                nameRank: 0,
                ips: new Set(),
                mac,
                sources: new Set(),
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
                noTranslation: true,
            };
        })
            .sort((a, b) => a.label.localeCompare(b.label));
    }
}
exports.DeviceDiscovery = DeviceDiscovery;
/**
 * Discovery addresses are private; only the administrator's settings UI may request them.
 *
 * @param message
 * @param message.from
 * @param message.user
 */
function isAdminMessageSender(from) {
    return /^system\.adapter\.admin\.\d+$/.test(from);
}
function isMatchingAdminInstance(from, instance) {
    return (isAdminMessageSender(from) &&
        instance?._id === from &&
        instance.type === 'instance' &&
        instance.common?.name === 'admin' &&
        instance.common.enabled === true);
}
function userId(value) {
    return typeof value === 'string' &&
        value.startsWith('system.user.') &&
        value.length > 'system.user.'.length &&
        !/[\s*]/.test(value)
        ? value
        : undefined;
}
// Older Admin/controller combinations can omit message.user when authentication
// is disabled. Read the actual settings instead of trusting an identity in the request.
function discoveryPrincipal(message, instance) {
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
    if (native?.auth !== false ||
        native.accessLimit !== false ||
        native.accessApplyRights === true ||
        native.whiteListEnabled === true ||
        (native.whiteListSettings !== undefined &&
            (native.whiteListSettings === null ||
                typeof native.whiteListSettings !== 'object' ||
                Array.isArray(native.whiteListSettings) ||
                Object.keys(native.whiteListSettings).length !== 0))) {
        return undefined;
    }
    const configured = native.defaultUser;
    return typeof configured === 'string' && configured
        ? userId(configured.startsWith('system.user.') ? configured : `system.user.${configured}`)
        : undefined;
}
// Admin's own authorization model recognizes enabled members of the
// administrators group. An explicitly identified non-admin never gets a fallback.
function mayReadDiscovery(message, instance, user, group) {
    const principal = discoveryPrincipal(message, instance);
    if (!principal) {
        return false;
    }
    if (principal === 'system.user.admin') {
        return true;
    }
    return (user?._id === principal &&
        user.type === 'user' &&
        user.common?.enabled === true &&
        group?._id === 'system.group.administrator' &&
        group.type === 'group' &&
        group.common?.enabled !== false &&
        Array.isArray(group.common?.members) &&
        group.common.members.includes(principal));
}
/** A default admin ACL without login is not enough for privileged system repair. */
function hasAuthenticatedAdminInstance(from, instance) {
    return isMatchingAdminInstance(from, instance) && instance?.native?.auth === true;
}
/**
 * Restrict one-shot ARP discovery to already configured, shell-safe arguments.
 *
 * @param value
 */
function explicitArpArguments(value) {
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
function inventoryOnlyObservation(kind, source, idle, explicit) {
    return idle || (explicit && (kind === 'network' ? source === 'arp' : source !== 'gateway'));
}
/** Coordinate periodic and explicitly requested scans without overlapping scanner ownership. */
class DiscoveryScanLock {
    running;
    /** Is there a scan holding the controller? */
    get active() {
        return !!this.running;
    }
    /**
     * Wait for existing discovery, then perform a regular scan.
     *
     * @param run Scanner callback.
     */
    async periodic(run) {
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
    start(run) {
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
exports.DiscoveryScanLock = DiscoveryScanLock;
/**
 * Validate requests from the two distinct discovery controls.
 *
 * @param value
 */
function isDiscoveryKind(value) {
    return value === 'network' || value === 'bluetooth';
}
/**
 * Search status text for the configured ioBroker system language, English fallback.
 *
 * @param status
 * @param language
 */
function discoveryStatusText(status, language) {
    const translations = {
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
//# sourceMappingURL=deviceDiscovery.js.map