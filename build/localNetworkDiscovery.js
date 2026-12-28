"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.arpScanFailureReason = arpScanFailureReason;
exports.localDiscoveryTargets = localDiscoveryTargets;
exports.parseLocalNeighbors = parseLocalNeighbors;
exports.localPingArguments = localPingArguments;
exports.localPingReply = localPingReply;
exports.scanLocalNetwork = scanLocalNetwork;
const node_child_process_1 = require("node:child_process");
const node_net_1 = require("node:net");
const node_os_1 = require("node:os");
/**
 * Keep native command failures readable without dumping the process error or stack at warning level.
 *
 * @param error Native command failure.
 */
function arpScanFailureReason(error) {
    const stderr = error instanceof Error ? error.stderr : undefined;
    const detail = typeof stderr === 'string' ? stderr.trim() : '';
    const message = detail || (error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error');
    return message.trim().split(/\r?\n/, 1)[0].slice(0, 200) || 'Unknown error';
}
const MAX_TARGETS = 512;
const CONCURRENCY = 32;
const MAX_SWEEP_MS = 20_000;
function ipNumber(ip) {
    return ip.split('.').reduce((value, octet) => value * 256 + Number(octet), 0);
}
function ipString(value) {
    return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}
function privateIp(ip) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}
function validMac(value) {
    const mac = value
        .replace(/-/g, ':')
        .split(':')
        .map((part) => part.toLowerCase().padStart(2, '0'))
        .join(':');
    if (!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac) || mac === '00:00:00:00:00:00') {
        return undefined;
    }
    return Number.parseInt(mac.slice(0, 2), 16) & 1 ? undefined : mac;
}
/** Only sweep directly attached, private IPv4 networks, never a public or arbitrary configured address. */
function localDiscoveryTargets(interfaces) {
    const addresses = new Set();
    const ourAddresses = new Set(Object.values(interfaces)
        .flatMap((entries) => entries ?? [])
        .map((entry) => entry.address));
    let limited = false;
    for (const entries of Object.values(interfaces)) {
        for (const entry of entries ?? []) {
            if (entry.internal || !(0, node_net_1.isIPv4)(entry.address) || !privateIp(entry.address) || !validMac(entry.mac)) {
                continue;
            }
            if (!entry.cidr || !(0, node_net_1.isIPv4)(entry.netmask)) {
                continue;
            }
            const prefix = Number(entry.cidr.split('/')[1]);
            if (!Number.isInteger(prefix) || prefix < 1 || prefix > 30) {
                continue;
            }
            const size = 2 ** (32 - prefix);
            const own = ipNumber(entry.address);
            const start = Math.floor(own / size) * size;
            if (ipNumber(entry.netmask) !== (0xffffffff - size + 1) >>> 0) {
                continue;
            }
            // Avoid sweeping large enterprise/VPN networks. On networks larger than /23
            // examine only the directly attached address's /24 portion.
            const sliceSize = prefix < 23 ? 256 : size;
            const sliceStart = Math.floor(own / sliceSize) * sliceSize;
            limited ||= prefix < 23;
            for (let value = Math.max(start + 1, sliceStart); value <= Math.min(start + size - 2, sliceStart + sliceSize - 1); value++) {
                const ip = ipString(value);
                if (!privateIp(ip) || ourAddresses.has(ip) || addresses.has(ip)) {
                    continue;
                }
                if (addresses.size === MAX_TARGETS) {
                    return { addresses: [...addresses], limited: true };
                }
                addresses.add(ip);
            }
        }
    }
    return { addresses: [...addresses], limited };
}
/** Parse Linux ip-neigh, Linux/macOS arp and Windows arp output. Ignore incomplete and ambiguous mappings. */
function parseLocalNeighbors(output) {
    const mappings = new Map();
    const conflicts = new Set();
    for (const line of output.split(/\r?\n/)) {
        if (/\b(?:FAILED|INCOMPLETE)\b/i.test(line)) {
            continue;
        }
        const ip = line.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/)?.[0];
        const raw = line.match(/\b(?:[0-9a-f]{1,2}:){5}[0-9a-f]{1,2}\b|\b(?:[0-9a-f]{2}-){5}[0-9a-f]{2}\b/i)?.[0];
        const mac = raw && validMac(raw);
        if (!ip || !(0, node_net_1.isIPv4)(ip) || !mac || conflicts.has(ip)) {
            continue;
        }
        if (mappings.has(ip) && mappings.get(ip) !== mac) {
            mappings.delete(ip);
            conflicts.add(ip);
        }
        else {
            mappings.set(ip, mac);
        }
    }
    return mappings;
}
function run(program, args, signal, timeout) {
    return new Promise((resolve) => {
        if (signal.aborted) {
            resolve(undefined);
            return;
        }
        (0, node_child_process_1.execFile)(program, args, { encoding: 'utf8', windowsHide: true, signal, timeout, killSignal: 'SIGKILL', maxBuffer: 512 * 1024 }, (error, stdout) => resolve(error ? undefined : stdout));
    });
}
/** Platform-specific single IPv4 echo request. */
function localPingArguments(ip, platform) {
    return platform === 'win32'
        ? ['-n', '1', '-w', '1000', ip]
        : ['-n', '-c', '1', '-W', platform === 'darwin' ? '1000' : '1', ip];
}
/** Windows can return success for ICMP "destination unreachable" from another host. */
function localPingReply(output, platform) {
    return output !== undefined && (platform !== 'win32' || /\bTTL\s*=/i.test(output));
}
async function probe(ip, signal) {
    return localPingReply(await run('ping', localPingArguments(ip, process.platform), signal, 1500), process.platform);
}
async function neighbors(signal) {
    const output = process.platform === 'linux'
        ? ((await run('ip', ['-4', 'neigh', 'show'], signal, 2000)) ?? (await run('arp', ['-an'], signal, 2000)))
        : await run('arp', process.platform === 'win32' ? ['-a'] : ['-an'], signal, 2000);
    return output === undefined ? undefined : parseLocalNeighbors(output);
}
/**
 * Run a bounded, user-triggered fallback only. Never renew presence or create unknown-device states.
 * A new neighbor mapping can reveal an ARP-responsive host even if ICMP is blocked.
 */
async function scanLocalNetwork(signal, interfaces = (0, node_os_1.networkInterfaces)(), ping = probe, readNeighbors = neighbors) {
    const { addresses, limited } = localDiscoveryTargets(interfaces);
    if (!addresses.length) {
        return { observations: [], status: 'No eligible local IPv4 network' };
    }
    signal.throwIfAborted();
    if (!(await ping('127.0.0.1', signal))) {
        return { observations: [], status: 'Local network search: ping unavailable' };
    }
    signal.throwIfAborted();
    const before = await readNeighbors(signal);
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(MAX_SWEEP_MS)]);
    const alive = new Set();
    const attempted = new Set();
    let cursor = 0;
    async function worker() {
        while (!deadline.aborted && cursor < addresses.length) {
            const ip = addresses[cursor++];
            attempted.add(ip);
            if (await ping(ip, deadline)) {
                alive.add(ip);
            }
        }
    }
    await Promise.allSettled(Array.from({ length: Math.min(CONCURRENCY, addresses.length) }, worker));
    signal.throwIfAborted();
    const after = await readNeighbors(signal);
    signal.throwIfAborted();
    const observations = [];
    for (const ip of attempted) {
        const mac = after?.get(ip);
        if (alive.has(ip)) {
            observations.push({ ipAddress: ip, macAddress: mac, by: 'ping' });
        }
        else if (mac && before && before.get(ip) !== mac) {
            observations.push({ ipAddress: ip, macAddress: mac, by: 'neighbor' });
        }
    }
    return {
        observations,
        status: limited || deadline.aborted || attempted.size !== addresses.length
            ? 'Local network search completed (limited range)'
            : 'Local network search completed',
    };
}
//# sourceMappingURL=localNetworkDiscovery.js.map