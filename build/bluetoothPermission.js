"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isL2pingPermissionError = isL2pingPermissionError;
exports.isHcitoolPermissionError = isHcitoolPermissionError;
exports.isArpScanPermissionError = isArpScanPermissionError;
exports.mayRepairBluetooth = mayRepairBluetooth;
exports.repairL2pingPermission = repairL2pingPermission;
exports.repairArpScanPermission = repairArpScanPermission;
exports.repairHcitoolPermission = repairHcitoolPermission;
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const node_util_1 = require("node:util");
const deviceDiscovery_1 = require("./deviceDiscovery");
const exec = (0, node_util_1.promisify)(node_child_process_1.execFile);
const PATHS = ['/usr/bin', '/usr/sbin', '/bin', '/sbin'];
/**
 * Use only root-owned, non-writable system executables and directories. Never trust PATH or a request parameter.
 *
 * @param name
 */
async function trustedBinary(name) {
    for (const dir of PATHS) {
        try {
            const path = await (0, promises_1.realpath)(`${dir}/${name}`);
            if (!PATHS.includes((0, node_path_1.dirname)(path)) || path.split('/').pop() !== name) {
                continue;
            }
            const file = await (0, promises_1.stat)(path);
            if (!file.isFile() || file.uid !== 0 || file.mode & 0o022 || !(file.mode & 0o111)) {
                continue;
            }
            let parent = (0, node_path_1.dirname)(path);
            while (true) {
                const info = await (0, promises_1.stat)(parent);
                if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) {
                    throw new Error('Untrusted system directory');
                }
                if (parent === '/') {
                    break;
                }
                parent = (0, node_path_1.dirname)(parent);
            }
            return path;
        }
        catch {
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
function isL2pingPermissionError(message) {
    return /(?:can't create socket|cannot create socket|socket)[^\n]*(?:operation not permitted|permission denied)/i.test(message);
}
/**
 * Only local hcitool privilege errors warrant a capability repair. Busy controllers and radio errors do not.
 *
 * @param message stderr from hcitool
 */
function isHcitoolPermissionError(message) {
    return /(?:set scan (?:parameters|enable) failed|enable scan failed|could not open (?:device|hci socket)|can't open (?:device|hci socket)|cannot open (?:device|hci socket)|(?:create|open) socket)[^\r\n]*(?:operation not permitted|permission denied)/i.test(message);
}
/**
 * Detect missing privileges of arp-scan, not remote device errors.
 *
 * @param message stderr from arp-scan
 */
function isArpScanPermissionError(message) {
    return /pcap_activate:[^\n]*(?:permission|not permitted)|socket[^\n]*(?:operation not permitted|permission denied)/i.test(message);
}
/**
 * Controller >=7.2.5 forwards Admin's authenticated user. Older controllers fail closed.
 *
 * @param message
 * @param message.from
 * @param message.user
 * @param message.message
 */
function mayRepairBluetooth(message, instance, user, group) {
    return (message.user !== undefined &&
        message.message === 'confirm' &&
        (0, deviceDiscovery_1.hasAuthenticatedAdminInstance)(message.from, instance) &&
        (0, deviceDiscovery_1.mayReadDiscovery)(message, instance, user, group));
}
/**
 * Only after an explicit authenticated request and an observed classic BT permission error.
 *
 * @param signal
 */
function repairL2pingPermission(signal) {
    return repairSystemPermission('l2ping', signal);
}
/**
 * Repair only arp-scan when the system binary supports fine-grained capabilities.
 *
 * @param signal adapter shutdown signal
 */
function repairArpScanPermission(signal) {
    return repairSystemPermission('arp-scan', signal);
}
/**
 * Repair the privileges of the legacy BLE scanner only after explicit authorization.
 *
 * @param signal adapter shutdown signal
 */
function repairHcitoolPermission(signal) {
    return repairSystemPermission('hcitool', signal);
}
async function repairSystemPermission(program, signal) {
    if (process.platform !== 'linux') {
        throw new Error('Only supported on Linux');
    }
    const [binary, getcap, setcap, sudo] = await Promise.all([program, 'getcap', 'setcap', 'sudo'].map(trustedBinary));
    const capability = program === 'arp-scan'
        ? 'cap_net_raw=p'
        : program === 'hcitool'
            ? 'cap_net_admin,cap_net_raw=ep'
            : 'cap_net_raw=ep';
    let actualPath;
    for (const dir of (process.env.PATH || '').split(node_path_1.delimiter)) {
        const candidate = (0, node_path_1.resolve)(dir, program);
        try {
            await (0, promises_1.access)(candidate, node_fs_1.constants.X_OK);
            if (!(await (0, promises_1.stat)(candidate)).isFile()) {
                continue;
            }
            actualPath = await (0, promises_1.realpath)(candidate);
            break;
        }
        catch {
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
//# sourceMappingURL=bluetoothPermission.js.map