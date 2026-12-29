"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.systemPingCommand = systemPingCommand;
exports.systemPingReply = systemPingReply;
exports.runSystemPing = runSystemPing;
const node_child_process_1 = require("node:child_process");
const node_net_1 = require("node:net");
const node_path_1 = require("node:path");
/** A single echo request to a literal address, with platform-specific timeout units.
 *
 * @param ip literal IP address
 * @param timeoutMs request timeout in milliseconds
 * @param platform operating system
 */
function systemPingCommand(ip, timeoutMs, platform) {
    const family = (0, node_net_1.isIP)(ip);
    if (!family || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_147) {
        return undefined;
    }
    const v6 = family === 6;
    const ms = String(timeoutMs);
    if (platform === 'win32') {
        const program = process.env.SystemRoot
            ? node_path_1.win32.join(process.env.SystemRoot, 'System32', 'ping.exe')
            : 'ping.exe';
        return { program, args: [...(v6 ? ['-6'] : []), '-n', '1', '-w', ms, ip] };
    }
    if (platform === 'darwin' || platform === 'freebsd') {
        return { program: v6 ? '/sbin/ping6' : '/sbin/ping', args: ['-n', '-c', '1', ...(v6 ? [] : ['-W', ms]), ip] };
    }
    if (platform === 'linux' || platform === 'android' || platform === 'aix') {
        return {
            program: platform === 'aix' ? '/usr/sbin/ping' : 'ping',
            args: [...(v6 ? ['-6'] : []), '-n', '-c', '1', '-W', String(Math.ceil(timeoutMs / 1000)), ip],
        };
    }
    return undefined;
}
function canonicalV6(ip) {
    const address = ip.split('%')[0];
    if ((0, node_net_1.isIP)(address) !== 6) {
        return undefined;
    }
    return new URL(`http://[${address}]`).hostname;
}
/** Windows ping may exit successfully for a destination-unreachable ICMP response.
 *
 * @param output standard output, or undefined when execution failed
 * @param platform operating system
 * @param ip probed literal IP address
 */
function systemPingReply(output, platform, ip) {
    if (output === undefined) {
        return false;
    }
    if (platform !== 'win32') {
        return true;
    }
    if ((0, node_net_1.isIP)(ip) === 4) {
        return /\bTTL\s*=\s*\d+/i.test(output);
    }
    const expected = canonicalV6(ip);
    if (!expected) {
        return false;
    }
    // IPv6 replies have no TTL field on Windows. Require a reply line containing
    // the target's address and a measured round-trip time, irrespective of locale.
    return output.split(/\r?\n/).some(line => {
        return (/[=<]\s*\d+\s*ms\b/i.test(line) &&
            line.split(/\s+/).some(word => {
                return [word, word.replace(/:$/, '')].some(candidate => canonicalV6(candidate) === expected);
            }));
    });
}
const runPing = (program, args, signal, timeoutMs) => new Promise(resolve => {
    if (signal.aborted) {
        resolve(undefined);
        return;
    }
    (0, node_child_process_1.execFile)(program, args, {
        encoding: 'utf8',
        windowsHide: true,
        signal,
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: 64 * 1024,
    }, (error, stdout) => resolve(error ? undefined : stdout));
});
/** Probe without a shell or additional npm dependency; errors, expiry and cancellation are absence.
 *
 * @param ip literal IP address
 * @param signal cancellation signal
 * @param timeoutMs request timeout in milliseconds
 * @param platform operating system
 * @param execute injectable bounded command runner
 */
async function runSystemPing(ip, signal, timeoutMs = 5000, platform = process.platform, execute = runPing) {
    if (signal.aborted) {
        return false;
    }
    const command = systemPingCommand(ip, timeoutMs, platform);
    if (!command) {
        return false;
    }
    try {
        // Bound the child even on platforms whose ping6 does not accept a reply timeout.
        const output = await execute(command.program, command.args, signal, timeoutMs + 500);
        return !signal.aborted && systemPingReply(output, platform, ip);
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=systemPing.js.map