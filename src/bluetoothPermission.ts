import { execFile } from 'node:child_process';
import { access, realpath, stat } from 'node:fs/promises';
import { dirname, resolve, delimiter } from 'node:path';
import { constants } from 'node:fs';
import { promisify } from 'node:util';
import { hasAuthenticatedAdminInstance, mayReadDiscovery } from './deviceDiscovery';

const exec = promisify(execFile);
const PATHS = ['/usr/bin', '/usr/sbin', '/bin', '/sbin'];

/**
 * Use only root-owned, non-writable system executables and directories. Never trust PATH or a request parameter.
 *
 * @param name
 */
async function trustedBinary(name: string): Promise<string> {
    for (const dir of PATHS) {
        try {
            const path = await realpath(`${dir}/${name}`);
            if (!PATHS.includes(dirname(path)) || path.split('/').pop() !== name) {
                continue;
            }
            const file = await stat(path);
            if (!file.isFile() || file.uid !== 0 || file.mode & 0o022 || !(file.mode & 0o111)) {
                continue;
            }
            let parent = dirname(path);
            while (true) {
                const info = await stat(parent);
                if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) {
                    throw new Error('Untrusted system directory');
                }
                if (parent === '/') {
                    break;
                }
                parent = dirname(parent);
            }
            return path;
        } catch {
            // Try another conventional installation location.
        }
    }
    throw new Error(`Trusted system executable ${name} not found`);
}

/**
 * Distinguish a local socket permission error from a remote device being unavailable.
 *
 * @param message stderr from l2ping
 */
export function isL2pingPermissionError(message: string): boolean {
    return /(?:can't create socket|cannot create socket|socket)[^\n]*(?:operation not permitted|permission denied)/i.test(
        message,
    );
}

/**
 * Only local hcitool privilege errors warrant a capability repair. Busy controllers and radio errors do not.
 *
 * @param message stderr from hcitool
 */
export function isHcitoolPermissionError(message: string): boolean {
    return /(?:set scan (?:parameters|enable) failed|enable scan failed|could not open (?:device|hci socket)|can't open (?:device|hci socket)|cannot open (?:device|hci socket)|(?:create|open) socket)[^\r\n]*(?:operation not permitted|permission denied)/i.test(
        message,
    );
}

/**
 * Detect missing privileges of arp-scan, not remote device errors.
 *
 * @param message stderr from arp-scan
 */
export function isArpScanPermissionError(message: string): boolean {
    return /pcap_activate:[^\n]*(?:permission|not permitted)|socket[^\n]*(?:operation not permitted|permission denied)/i.test(
        message,
    );
}

/**
 * Controller >=7.2.5 forwards Admin's authenticated user. Older controllers fail closed.
 *
 * @param message
 * @param message.from
 * @param message.user
 * @param message.message
 */
export function mayRepairBluetooth(
    message: { from: string; user?: string; message: unknown },
    instance?: Parameters<typeof mayReadDiscovery>[1],
    user?: Parameters<typeof mayReadDiscovery>[2],
    group?: Parameters<typeof mayReadDiscovery>[3],
): boolean {
    return (
        message.user !== undefined &&
        message.message === 'confirm' &&
        hasAuthenticatedAdminInstance(message.from, instance) &&
        mayReadDiscovery(message, instance, user, group)
    );
}

/**
 * Only after an explicit authenticated request and an observed classic BT permission error.
 *
 * @param signal
 */
export function repairL2pingPermission(signal: AbortSignal): Promise<void> {
    return repairSystemPermission('l2ping', signal);
}

/**
 * Repair only arp-scan when the system binary supports fine-grained capabilities.
 *
 * @param signal adapter shutdown signal
 */
export function repairArpScanPermission(signal: AbortSignal): Promise<void> {
    return repairSystemPermission('arp-scan', signal);
}

/**
 * Repair the privileges of the legacy BLE scanner only after explicit authorization.
 *
 * @param signal adapter shutdown signal
 */
export function repairHcitoolPermission(signal: AbortSignal): Promise<void> {
    return repairSystemPermission('hcitool', signal);
}

async function repairSystemPermission(program: 'l2ping' | 'arp-scan' | 'hcitool', signal: AbortSignal): Promise<void> {
    if (process.platform !== 'linux') {
        throw new Error('Only supported on Linux');
    }
    const [binary, getcap, setcap, sudo] = await Promise.all([program, 'getcap', 'setcap', 'sudo'].map(trustedBinary));
    const capability =
        program === 'arp-scan'
            ? 'cap_net_raw=p'
            : program === 'hcitool'
              ? 'cap_net_admin,cap_net_raw=ep'
              : 'cap_net_raw=ep';
    let actualPath: string | undefined;
    for (const dir of (process.env.PATH || '').split(delimiter)) {
        const candidate = resolve(dir, program);
        try {
            await access(candidate, constants.X_OK);
            if (!(await stat(candidate)).isFile()) {
                continue;
            }
            actualPath = await realpath(candidate);
            break;
        } catch {
            // Search the next PATH entry.
        }
    }
    if (actualPath !== binary) {
        throw new Error(`Configured ${program} is not the trusted system executable`);
    }
    const options = {
        timeout: 5000,
        signal,
        maxBuffer: 8192,
        cwd: '/',
        env: { PATH: '/usr/bin:/usr/sbin:/bin:/sbin', LC_ALL: 'C' },
    };
    if (program === 'arp-scan') {
        const version = (await exec(binary, ['--version'], options)).stdout;
        if (!/Built with libcap POSIX\.1e capability support/i.test(version)) {
            throw new Error('arp-scan was not built with libcap support');
        }
    }
    const existing = (await exec(getcap, [binary], options)).stdout.trim();
    if (existing) {
        throw new Error(`${program} already has file capabilities; check the host security policy instead`);
    }
    signal.throwIfAborted();
    // Do not change sudoers, prompt for a password, or broaden any existing capabilities.
    await exec(sudo, ['-n', '--', setcap, capability, binary], options);
    const result = (await exec(getcap, [binary], options)).stdout.trim();
    if (result !== `${binary} ${capability}`) {
        throw new Error('Could not verify the new capability');
    }
}
