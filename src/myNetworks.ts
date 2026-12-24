'use strict';

// V 1.5 May 2020

import A = require('./fjadapter-core');
import assert = require('node:assert');
import dgram = require('node:dgram');
import dns = require('node:dns');
import os = require('node:os');
import net = require('node:net');
import cp = require('node:child_process');
import stream = require('node:stream');
import { EventEmitter } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { BleGatewayClient } from './lib/ble-gateway-client';

const ping = require('ping') as {
    promise: { probe(ip: string, options?: { timeout: number }): Promise<{ alive: boolean }> };
};
const macdb1 = require('../lib/vendors.json') as { oui: string; companyName: string }[];

type CommandRunner = (program: string, args: string[]) => Promise<string>;
const runCommand: CommandRunner = (program, args) =>
    new Promise((resolve, reject) => {
        cp.execFile(
            program,
            args,
            { encoding: 'utf8', timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true, signal: A.signal },
            (error, stdout) => {
                if (error) {
                    reject(new Error('Neighbor command failed', { cause: error }));
                } else {
                    resolve(stdout);
                }
            },
        );
    });

/**
 * Parse only the requested IPv4 neighbor entry; support Linux, Windows and macOS ARP formats.
 *
 * @param ip
 * @param output
 */
export function parseArpMac(ip: string, output: string): string | null {
    for (const line of output.split(/\r?\n/)) {
        const words = line.trim().split(/\s+/);
        if (!words.includes(ip) && !words.includes(`(${ip})`)) {
            continue;
        }
        const mac = line.match(/\b(?:[0-9a-f]{1,2}:){5}[0-9a-f]{1,2}\b|\b(?:[0-9a-f]{2}-){5}[0-9a-f]{2}\b/i)?.[0];
        if (mac) {
            return mac
                .replace(/-/g, ':')
                .split(':')
                .map((part) => part.toLowerCase().padStart(2, '0'))
                .join(':');
        }
    }
    return null;
}

/**
 * Warm and query the neighbor table. Unlike node-arp, individual missing executables cannot crash the adapter.
 *
 * @param ip
 * @param platform
 * @param run
 */
export async function lookupArpMac(ip: string, platform = process.platform, run = runCommand): Promise<string | null> {
    if (!net.isIPv4(ip) || !['win32', 'linux', 'darwin'].includes(platform)) {
        return null;
    }
    const windows = platform === 'win32';
    A.signal.throwIfAborted();
    await run('ping', [windows ? '-n' : '-c', '1', ip]).catch(() => '');
    A.signal.throwIfAborted();
    const output = await run('arp', [windows ? '-a' : '-n', ip]).catch(() => '');
    const mac = parseArpMac(ip, output);
    if (mac || platform !== 'linux') {
        return mac;
    }
    // On modern Linux installations without net-tools, iproute2 exposes the same neighbor table.
    A.signal.throwIfAborted();
    return parseArpMac(ip, await run('ip', ['neigh', 'show', ip]).catch(() => ''));
}

type ScanMatch = [RegExp, string, ...string[]];
interface ScanOptions {
    killSignal?: NodeJS.Signals | '^C';
    timeout?: number;
    spawnOptions?: cp.SpawnOptions;
    match?: ScanMatch;
}
type ScanRecord = Record<string, string | undefined>;
interface BluetoothOptions {
    btid: number | string;
    scanTime: number;
    doHci: boolean;
    doL2p: boolean;
    gateway: string;
}
interface NoblePeripheral {
    address: string;
    advertisement?: { localName?: string };
    rssi: number;
}
interface NobleScanner extends EventEmitter {
    state: string;
    startScanning(): void;
    stopScanning(): void;
}
interface LegacyBluetoothDevice {
    listPairedDevices(callback: (devices: unknown[]) => void): void;
}
interface HardwareAddress {
    type: string;
    address: string;
}
interface DhcpOptions {
    hostName?: string;
    requestedIpAddress?: string;
    dhcpMessageType?: string;
    renewalTimeValue?: number;
    rebindingTimeValue?: number;
    clientIdentifier?: HardwareAddress;
    fullyQualifiedDomainName?: { flags: number; name: string };
}
interface DhcpRequest {
    hostName?: string;
    type: string;
    macAddress: string;
    ipAddress?: string;
}
interface PingOptions {
    retries?: number;
    packetSize?: number;
    timeout?: number;
    ttl?: number;
    networkProtocol?: number;
}
interface PingSession {
    pingHost(ip: string, callback: (error: Error | null, target?: string) => void): void;
    close(): void;
    mping(ip: string, session: PingSession): Promise<string | null | undefined>;
}
interface NetPing {
    NetworkProtocol: { IPv4: number; IPv6: number };
    createSession(options: PingOptions): PingSession;
}
type InterfaceInfo = [string, string, string, string, number | undefined, string | null, string | null];
type IpEntry = { names: string[] } & Record<string, string | string[] | null>;
type MacEntry = Record<string, string[] | string | null>;

// With the ble-gateway, every device would be reported with each advertisement
// (several per second). Presence needs far less: one report per device and 5 s.
const GATEWAY_MIN_INTERVAL_MS = 5000;

class ReadLineStream extends stream.Transform {
    private lineBuffer = '';
    private encoding?: BufferEncoding;
    constructor(options?: stream.TransformOptions) {
        super({ ...options, readableObjectMode: true });
        // use objectMode to stop the output from being buffered
        // which re-concatanates the lines, just without newlines.

        // take the source's encoding if we don't have one
        this.on('pipe', function (this: ReadLineStream, src: stream.Readable) {
            if (!this.encoding) {
                this.encoding = src.readableEncoding ?? undefined;
            }
        });
    }

    _transform(chunk: Buffer | string, encoding: BufferEncoding | 'buffer', done: stream.TransformCallback) {
        // decode binary chunks as UTF-8
        if (Buffer.isBuffer(chunk)) {
            if (!encoding || encoding == 'buffer') {
                encoding = 'utf8';
            }

            chunk = chunk.toString(encoding);
        }

        this.lineBuffer += chunk;
        const lines = this.lineBuffer.match(/.*?(?:\r\n|\r|\n)|.*?$/g) || [];

        while (lines.length > 1) {
            this.push(lines.shift());
        }

        this.lineBuffer = lines[0] || '';

        done();
    }

    _flush(done: stream.TransformCallback) {
        if (this.lineBuffer) {
            this.push(this.lineBuffer);
            this.lineBuffer = '';
        }

        done();
    }
}

const checkPath = new A.CacheP(async (item) => await A.exec(`which ${item}`).catch(() => item));

/** Run and parse native scan commands. */
class ScanCmd extends EventEmitter {
    private static _cnt = 0;
    private static _all: Record<number, ScanCmd> = {};
    private _stdout: NodeJS.ReadableStream | null;
    private _stderr: NodeJS.ReadableStream | null = null;
    private _stop: boolean;
    private _args: string[];
    private _pid: number;
    private _options: Required<Omit<ScanOptions, 'match'>> & { match?: ScanMatch };
    private _cmd: cp.ChildProcess | null;
    private _linepart: string;
    private _timeout: NodeJS.Timeout | null;
    private _matches: Record<string, string[]>;

    constructor(args: string | string[], options: ScanOptions | undefined, pid: number) {
        super();
        this._stdout = null;
        this._stop = false;
        this._args = typeof args === 'string' ? args.split(/[\s\n]+/) : args;
        this._pid = pid;

        options = options || {};
        this._options = Object.assign(
            {
                killSignal: 'SIGINT',
                timeout: 15_000,
                spawnOptions: {
                    // detachment and ignored stdin are the key here:
                    detached: true,
                    stdio: ['ignore', 'pipe', 'pipe'],
                },
            },
            options,
        );
        this._cmd = null;
        this._linepart = '';
        this._timeout = null;
        this._matches = {};
        return this;
    }

    static runCmd(
        cmd: string | string[],
        match: ScanMatch | (ScanOptions & { match: ScanMatch }),
        options?: ScanOptions,
    ): Promise<ScanRecord[]>;

    static runCmd(cmd: string | string[], match?: ScanOptions, options?: ScanOptions): Promise<string[]>;

    static runCmd(
        cmd: string | string[],
        match?: ScanMatch | ScanOptions,
        opt?: ScanOptions,
    ): Promise<Array<string | ScanRecord>> {
        if (match && !Array.isArray(match)) {
            opt = match;
        }
        opt = opt || {};
        if (Array.isArray(match)) {
            opt.match = match;
        }

        async function checkInit(that: ScanCmd) {
            const x = await checkPath.cacheItem(that._args[0]);
            that._args[0] = x.trim() || that._args[0];
            if (that._stop) {
                throw new Error('Scan command cancelled before startup');
            }
            that.init();
            return null;
        }

        return new Promise((res, rej) => {
            const ret: Array<string | ScanRecord> = [];
            const pid = ++ScanCmd._cnt & 0xfffffff;
            let resolved = false;
            const proc = new ScanCmd(cmd, opt, pid);

            async function finish<T>(how: (value: T) => void, arg: T) {
                if (resolved) {
                    return;
                }
                delete ScanCmd._all[pid];
                resolved = true;
                //                proc.removeAllListeners();
                await A.wait(1);
                return how(arg);
                //                proc.removeAllListeners();
            }
            void checkInit(proc).catch((error) => finish(rej, error));
            ScanCmd._all[pid] = proc;
            A.Df('started #%s %s', pid, cmd);
            proc.on('line', (line) => {
                // A.Df("proc raised new Line in %s", cmd);
                return ret && ret.push(line);
            });
            proc.on('error', (err) => {
                // A.Df('proc raised error %j', err);
                void finish(rej, err);
            });
            proc.on('exit', (_code) => {
                // A.Df("proc raised exit: %j", code);
                // code ? finish(rej, code) :
                void finish(res, ret);
            });
        });
    }

    static stopAll() {
        for (const x of Object.keys(ScanCmd._all)) {
            ScanCmd._all[Number(x)].stop();
            delete ScanCmd._all[Number(x)];
        }
    }

    init() {
        const self = this;
        this._cmd = null;
        this._matches = {};

        function match(data: string) {
            //            A.Df('Data found for #%d was %s', self._pid, data);
            if (self._options.match) {
                const regexResult = data.match(self._options.match[0]);
                if (regexResult) {
                    const r: ScanRecord = {
                        by: self._options.match[1],
                    };
                    const m = regexResult.slice(1);
                    const ma = m[0];
                    if (!self._matches[ma]) {
                        for (let x = 0; x < m.length; x++) {
                            r[String(self._options.match[x + 2])] = m[x];
                        }
                        if (r.address) {
                            r.vendor = Network.getMacV(r.address) ?? undefined;
                        }
                        self.emit('line', r);
                        //                        A.N(() => self.emit('line', r));
                        self._matches[ma] = m;
                    }
                }
            } else {
                self.emit('line', data.trim());
            }
            //                          A.N(() => self.emit('line', data.trim()));
        }

        function error(data: unknown) {
            setImmediate(() => {
                self.emit('error', data);
                A.Df('ScanCmd err: %s %O', self._args.join(', '), data);
                if (self._cmd && !self._stop) {
                    self.stop();
                }
            });
        }

        //        try {
        this._cmd = cp.spawn(this._args[0], this._args.slice(1), this._options.spawnOptions);
        //            A.I(`started ${this._args[0]} with ${this._args.slice(1)}`);
        //        } catch (e) {
        //            A.E(`spawn arror ${e}`);
        //            this._cmd = null;
        //        }
        if (this._cmd) {
            if (this._options.timeout > 0) {
                this._timeout = setTimeout(() => {
                    this.kill();
                    // A scan process that ignores SIGINT must not keep the poll open indefinitely.
                    this._timeout = setTimeout(() => this._cmd?.kill('SIGKILL'), 1000);
                }, this._options.timeout);
            } else {
                this._timeout = null;
            }
            this._cmd.unref();
            //            this._cmd.kill('SIGTTIN');
            self._stdout = this._cmd.stdout?.pipe(new ReadLineStream()) ?? null;
            //            self._stderr = self._cmd.stderr.pipe(new ReadLineStream());
            //            self._cmd.stdout._readableState.highWaterMark = self._cmd.stderr._readableState.highWaterMark = 16;
            //            self._cmd.stdout._readableState.objectMode = self._cmd.stderr._readableState.objectMode = true;
            //            self._cmd.stdout._linepart = self._cmd.stderr._linepart = '';
            //            A.If('stdout: %O', self._stdout);
            self._stdout
                //                .on('close', () => A.I('stdout_close'))
                //            self._cmd.stdout.on('close', () => A.I('stdout_close'))
                //                .on('end', () => A.I('stdout_end'))
                // .on('error', err => error(err))
                //                .on('readable', () => readlines(self._cmd.stdout))
                //                .on('data', data => readlines(self._cmd.stdout, data));
                //                .on('data', data => A.If('stdout_data_line: %s', data.trim()));
                ?.on('data', (data) => setImmediate(() => match(data)));
            //                self._cmd.stdout.on('data', data => A.If('stdout data: %s',data));
            //            self._cmd.stderr.on('readable', () => readlines(self._cmd.stderr));
            //            self._stderr.on('data', data => readlines(self._cmd.stderr, data));
            //            self._cmd.stderr.on('data', data => error(data.toString().trim()));
            this._cmd
                // .on('close', () => self.cleanUp())
                .on('disconnect', () => A.If('cmd_disconnect %O', self._args))
                .on('error', (err) => error(err))
                .on('close', (code) => {
                    // A.D(`${self._args} exit code: ${code}`);
                    self.cleanUp();
                    self.emit('exit', code);
                    //                if (!self._stop && !self._single)
                    //                    self.init();
                });
            //            self._cmd.stdout.resume();
            //            self._cmd.stderr.resume();
            //            A.I(`started ${this._args} resulting in ${this._cmd}`);
        } else {
            A.W(`Could not start ${this._args.join(' ')}`);
        }
        return this._cmd;
    }

    stop() {
        this._cmd?.kill('SIGKILL');
        this._stop = true;
        if (this._timeout) {
            clearTimeout(this._timeout);
            this._timeout = null;
        }
    }

    cleanUp() {
        this._stop = true;
        if (this._timeout) {
            clearTimeout(this._timeout);
            this._timeout = null;
        }
        //        setImmediate(() => {
        if (this._cmd) {
            /*
                            this._cmd.removeAllListeners();
                            if (this._cmd.stdout)
                                this._cmd.stdout.removeAllListeners();
                            if (this._cmd.stderr)
                                this._cmd.stderr.removeAllListeners();
            */
            this._cmd = null;
            this._stdout = this._stderr = null;
        }
        // this.emit('exit', 0);
        //        }, 100);
    }

    kill() {
        if (this._cmd && !this._cmd.killed && !this._stop) {
            // A.Df('Kill with %s #%d:%s', this._options.killSignal, this._pid, this._args.join(","));

            if (this._options.killSignal === '^C') {
                this._cmd.stdin?.write('\0x03');
            } else {
                this._cmd.kill(this._options.killSignal);
            }
            //            A.wait(1).then(() => this.cleanUp());
        }
    }
}

/** Manage local Bluetooth scans or BLE gateway subscriptions. */
class Bluetooth extends EventEmitter {
    private _nobleRunning: boolean | null;
    private _noble: NobleScanner | null;
    private _btid: number;
    private _len: number;
    private _nbt: unknown;
    private _device: LegacyBluetoothDevice | null;
    private _scan: boolean | null;
    private _doHci: boolean | string | null;
    private _doL2p: boolean | null;
    private _gateway: string;
    private _client: BleGatewayClient | null;
    private _dol2ping?: string;
    private _resetting?: Promise<void>;

    constructor() {
        super();
        this._nobleRunning = false;
        this._noble = null;
        this._btid = -1;
        this._len = 25000;
        this._nbt = null;
        this._device = null;
        this._scan = null;
        this._doHci = null;
        this._doL2p = null;
        this._gateway = '';
        this._client = null;
    }

    get hasNoble() {
        return this._noble;
    }

    /** Instance of the ble-gateway the BLE advertisements come from, or '' */
    get gateway() {
        return this._client ? this._gateway : '';
    }

    get device() {
        return this._device;
    }

    get nbt() {
        return this._nbt;
    }

    listPairedDevices() {
        if (!this._device) {
            return Promise.resolve([]);
        }
        const device = this._device;
        return new Promise<unknown[]>((res) => device.listPairedDevices((ret) => res(ret)));
    }

    async startScan(macs: string[]) {
        async function scanmacs(that: Bluetooth) {
            for (const mac of macs) {
                if (A.signal.aborted) {
                    return;
                }
                await A.wait(1);
                if (A.signal.aborted) {
                    return;
                }
                try {
                    const res = await ScanCmd.runCmd(that._dol2ping + mac, {
                        match: [/^.*\s+((?:[\dA-F]{2}:){5}[\dA-F]{2})\s+from\s+.*$/im, 'l2ping', 'address'],
                        timeout: 4000,
                    }).catch(() => null);
                    if (res && res.length) {
                        const ret = res[0];
                        if (!ret.address) {
                            continue;
                        }
                        ret.address = ret.address.toLowerCase();
                        ret.btVendor = ret.vendor;
                        delete ret.vendor;
                        that.emit('found', ret);
                    }
                } catch {
                    // emptyfind ouit if connection refused can be used!
                }
                //                    A.Df('L2Ping returned for mac%s = %O', mac, res);
            }
        }

        async function scanhci(that: Bluetooth) {
            if (A.signal.aborted) {
                return;
            }
            const res = await ScanCmd.runCmd(`hcitool -i ${that._doHci} lescan --duplicates`, {
                match: [/^\s*((?:[\dA-F]{2}:){5}[\dA-F]{2})\s+(.*?)\s*$/im, 'lescan', 'address', 'btName'],
                timeout: that._len,
            }).catch(() => null);
            //                    A.Df("lescan returned: %O", res);
            if (res) {
                for (const item of res) {
                    if (A.signal.aborted) {
                        return;
                    }
                    await A.wait(0);
                    item.btVendor = item.vendor;
                    if (!item.address) {
                        continue;
                    }
                    item.address = item.address.toLowerCase();
                    delete item.vendor;
                    that.emit('found', item);
                }
            }
        }
        /*
        async function scanoldhci(that) {
            const res = await ScanCmd.runCmd(`hcitool -i ${that._doHci} scan`, {
                match: [/^\s*((?:[\dA-F]{2}:){5}[\dA-F]{2})\s+(.*?)\s*$/im, 'scan', 'address', 'btName'],
                timeout: Math.floor(that._len / 2),
            }).catch(() => null);
            //                    A.Df("lescan returned: %O", res);
            if (res)
                for (const item of res) {
                    if (A.signal.aborted) {
                        return;
                    }
                    await A.wait(0);
                    item.btVendor = item.vendor;
                    if (!item.address) continue;
                    item.address = item.address.toLowerCase();
                    delete item.vendor;
                    that.emit('found', item);
                }
        }
*/
        // async function scannodebt(that) {
        //     try {
        //         const x = A.Ptime(that._device.scan());
        //         if (x < 1000) await that._device.scan();
        //     } catch (e) {
        //         //empty
        //     }
        // }

        if (A.signal.aborted || this._scan) {
            return;
        }
        const scans = [];
        this._scan = true;

        try {
            //        A.I(`start scanning BT!`); // REM
            if (this._noble) {
                // A.D("startScan prepare noble");
                scans.push(Promise.resolve(this.startNoble()));
            }
            if (this._doHci) {
                // A.D("startScan prepare doHci");
                await this.resetHci();
                if (!A.signal.aborted) {
                    scans.push(scanhci(this));
                }
            } else if (!this._noble && !this._client) {
                A.D('Neither noble nor hcitool for BLE available!');
            }
            // With the ble-gateway, BLE devices are reported continuously; nothing to start here.

            if (!A.signal.aborted && this._dol2ping && macs && macs.length) {
                // A.D("startScan prepare noble");
                scans.push(scanmacs(this));
            }
            // if (this._device && !this._dol2ping)
            //     scans.push(scannodebt(this));
            if (!scans.length) {
                return A.Df('No BT scan because no entry available!');
            }
            // A.Df("startScan before Promise.all with %s", A.O(scans));
            const res = await Promise.allSettled(scans);
            for (const result of res) {
                if (result.status === 'rejected' && !A.signal.aborted) {
                    A.Wf('Scan Error: %O', result.reason);
                }
            }
            return res;
        } finally {
            this._scan = false;
        }
    }

    async resetHci() {
        if (A.signal.aborted || typeof this._doHci !== 'string') {
            return;
        }
        const iface = this._doHci;
        this._resetting = (async () => {
            await ScanCmd.runCmd(A.f('hciconfig %s down', iface), { timeout: 1000 }).catch(A.pE);
            // Restoring the interface is cleanup, not new scanning work, even if unload started.
            await A.wait(100);
            await ScanCmd.runCmd(A.f('hciconfig %s up', iface), { timeout: 1000 }).catch(A.pE);
            await A.wait(100);
        })();
        try {
            await this._resetting;
        } finally {
            this._resetting = undefined;
        }
    }

    get scanTime() {
        return this._len;
    }

    set scanTime(len: number) {
        this._len = isNaN(parseInt(String(len))) || !len || len < 0 ? 10000 : parseInt(String(len));
    }

    async init(options: Partial<BluetoothOptions>) {
        const self = this;
        const nid = 'NOBLE_HCI_DEVICE_ID';
        const settings: BluetoothOptions = Object.assign(
            {
                btid: -1,
                scanTime: 25000,
                doHci: false,
                doL2p: false,
                gateway: '',
            },
            options || {},
        );
        this._doL2p = settings.doL2p;
        this._doHci = settings.gateway ? false : settings.doHci;
        this._btid = isNaN(parseInt(String(settings.btid))) ? -1 : parseInt(String(settings.btid));
        this.scanTime = settings.scanTime;
        try {
            const res = await A.isLinuxApp('l2ping');
            if (res) {
                this._dol2ping = `l2ping ${this._btid < 0 ? '' : `-i hci${this._btid}`} -c 1 `;
            }
        } catch {
            // empty
        }
        A.signal.throwIfAborted();
        if (this._dol2ping) {
            A.I('Will use l2Ping for BT scans.');
        } else {
            A.I('cannot search for bluetooth (non-BLE) devices!');
        }
        // else try {
        //     this._nbt = require('@frankjoke/node-bluetooth');
        //     this._device = new this._nbt.DeviceINQ();
        //     this._device.on('found', (address, name) => self.emit('found', {
        //         address: address,
        //         btName: name,
        //         btVendor: Network.getMacV(address),
        //         by: 'scan'
        //     }));
        //     A.I("found and will use 'node-bluetooth scan'");
        // } catch (e) {
        this._device = null;
        // A.I('node-bluetooth not found!');
        // }
        if (settings.gateway) {
            // BLE comes from the ble-gateway adapter, which owns the Bluetooth
            // controller and shares it with other adapters: no noble, no hcitool.
            this.initGateway(settings.gateway);
        } else if (this._doHci && (await A.isLinuxApp('hcitool'))) {
            A.signal.throwIfAborted();
            const res = await ScanCmd.runCmd('hcitool dev', [
                /^\s*(\S+)\s+((?:[\dA-F]{2}:){5}[\dA-F]{2})\s*$/im,
                'dev',
                'name',
                'address',
            ]);
            A.signal.throwIfAborted();
            this._doHci =
                this._btid < 0 && res.length
                    ? res[0].name || 'hci0'
                    : res.length && res.map((x) => x.name == `hci${this._btid}`).length == 1
                      ? `hci${this._btid}`
                      : 'hci0';
            if (this._doHci) {
                A.If('Will run hcitool-mode and not noble on device %s!', res);
                await this.resetHci();
            }
        } else {
            A.signal.throwIfAborted();
            if (this._btid >= 0) {
                process.env[nid] = String(this._btid);
            }

            if (!this._doHci) {
                try {
                    type NobleModule = NobleScanner | ((options: { extended: boolean }) => NobleScanner);
                    let noble: NobleModule;
                    try {
                        noble = require('@stoprocent/noble') as NobleModule;
                    } catch {
                        // Retain compatibility with installations that still use the previous noble package.
                        noble = require('@abandonware/noble') as NobleModule;
                    }
                    if (typeof noble === 'function') {
                        // The following commit broke the default exported instance of noble:
                        // https://github.com/abandonware/noble/commit/b67eea246f719947fc45b1b52b856e61637a8a8e
                        this._noble = noble({ extended: false });
                    } else {
                        this._noble = noble;
                    }
                    this._noble.on('stateChange', (state) =>
                        self.emit('stateChange', A.D(A.F('Noble State Change:', state), state)),
                    );
                    //        this._noble.on('scanStart', () => A.D('Noble scan started'));
                    //        this._noble.on('scanStop', () => A.D('Noble scan stopped'));
                    this._noble.on('discover', function (per: NoblePeripheral) {
                        //                if (isStopping)
                        //                    return res(stopNoble(idf));
                        const { address, advertisement, rssi } = per;
                        const btVendor = Network.getMacV(address);
                        //                A.Df("-myNoble discovers %s, %j %s", address, advertisement, rssi, btVendor); // REM
                        if (per && address) {
                            self.emit('found', {
                                address: address.toLowerCase(),
                                btName: advertisement && advertisement.localName ? advertisement.localName : 'N/A',
                                rssi,
                                btVendor,
                                by: 'noble',
                            });
                        }
                    });
                    //            this._noble.stopScanning();
                    A.I('Found a noble Bluetooth implementation');
                } catch (e) {
                    A.W(`Noble not available, Error: ${A.O(e)}`);
                    this._noble = null;
                }
            }
            //        this._l2cmd = `!sudo l2ping -i hci${btid} -c1 `;
            if (!this._noble) {
                A.W('Neither hcitool nor noble available to scan Bluetooth!');
            }
        }
    }

    /**
     * Receive BLE devices from a ble-gateway instance instead of scanning with noble or hcitool.
     *
     * @param gateway instance of the ble-gateway adapter, e.g. 'ble-gateway.0'
     */
    initGateway(gateway: string) {
        const adapter = A.adapter;
        this._gateway = gateway;
        this._client = new BleGatewayClient(adapter, gateway, (connected) =>
            A.I(connected ? `Receiving BLE devices through ${gateway}` : `${gateway} is not delivering BLE devices`),
        );
        // The client needs every message (packets arrive as 'blePacket') and the gateway's alive state.
        adapter.on('message', (obj) => {
            this._client?.handleMessage(obj);
        });
        adapter.on('stateChange', (id, state) => {
            this._client?.handleStateChange(id, state);
        });
        this._client
            .subscribe(
                'radar2',
                {},
                (packet) =>
                    this.emit('found', {
                        address: packet.address,
                        btName: packet.localName || 'N/A',
                        rssi: packet.rssi,
                        btVendor: Network.getMacV(packet.address),
                        by: 'gateway',
                    }),
                GATEWAY_MIN_INTERVAL_MS,
            )
            .catch((e) => A.W(`Subscribing at ${gateway} failed: ${A.O(e)}`));
        A.I(`Will use ${gateway} for BLE scans.`);
    }

    stopNoble() {
        this._nobleRunning = null;
        //        A.I('Stop Noble'); // REM
        if (this._noble) {
            this._noble.stopScanning();
        }
        //        A.D('Noble stopped scanning now.');
    }

    async startNoble(len?: number) {
        const noble = this._noble;
        const signal = A.signal;
        if (!noble || signal.aborted) {
            return;
        }
        if (this._nobleRunning) {
            this.stopNoble();
        }
        len = len || this._len;
        try {
            for (let count = 20; count >= 0 && noble.state !== 'poweredOn'; count--) {
                await delay(100, undefined, { signal });
            }
            if (!signal.aborted && noble.state === 'poweredOn') {
                this._nobleRunning = true;
                noble.startScanning();
                await delay(len, undefined, { signal });
            }
        } catch (error) {
            if (!signal.aborted) {
                A.Wf('Noble scan failed: %O', error);
            }
        } finally {
            if (this._nobleRunning) {
                this.stopNoble();
            }
        }
    }

    async stop() {
        // Do not kill the matching HCI 'up' operation halfway through a reset.
        await this._resetting?.catch(A.pE);
        ScanCmd.stopAll();
        try {
            this.stopNoble();
        } catch (error) {
            A.Wf('Could not stop noble: %O', error);
        }
        this._noble = null;
        if (this._client) {
            const client = this._client;
            this._client = null;
            // Unsubscribe; the gateway also drops us by itself once our alive state is false.
            await Promise.race([client.destroy().catch(() => undefined), A.wait(1000)]);
        }
    }
}

/** Parse DHCP broadcasts for network device discovery. */
class Dhcp extends EventEmitter {
    private _addr: string;
    private _listener: dgram.Socket | null | false;
    private _statusTimer: NodeJS.Timeout | null = null;
    constructor(addr?: string) {
        super();
        this._addr = addr || '0.0.0.0';
        this._listener = null;
        this.init();
    }

    init(addr?: string) {
        if (A.signal.aborted) {
            return;
        }
        addr = addr || this._addr;
        try {
            this._trybind('0.0.0.0');
        } catch (e) {
            A.Wf('could not bind to address %s dhcp port 67 because of %O!', e);
        }
        this._statusTimer = setTimeout(
            (self) => {
                self._statusTimer = null;
                if (A.signal.aborted) {
                    return;
                }
                self.emit('listenState', !!self._listener);
                if (!self._listener) {
                    A.Wf(`Could not bind to any dhcp listener address %s:67!`, addr);
                }
            },
            1000,
            this,
        );
    }

    close() {
        if (this._statusTimer) {
            clearTimeout(this._statusTimer);
            this._statusTimer = null;
        }
        if (this._listener) {
            this.emit('listenState', false);
            this.emit('close', true);
            this._listener.removeAllListeners();
            try {
                this._listener.close();
            } catch (error) {
                A.Df('DHCP socket already closed: %O', error);
            }
        }
        this._listener = null;
    }

    _trybind(addr: string) {
        const self = this;

        function parseUdp(msg: Buffer) {
            function trimNulls(str: string) {
                const idx = str.indexOf('\u0000');
                return idx === -1 ? str : str.substr(0, idx);
            }

            function readIpRaw(msg: Buffer, offset: number) {
                //            console.log(`Read IpRaw bl = ${msg.length} offset = ${offset}`)
                if (msg.readUInt8(offset) === 0) {
                    return undefined;
                }
                return [
                    msg.readUInt8(offset),
                    msg.readUInt8(offset + 1),
                    msg.readUInt8(offset + 2),
                    msg.readUInt8(offset + 3),
                ].join('.');
            }

            function readIp(msg: Buffer, offset: number, obj: DhcpOptions, name: 'requestedIpAddress') {
                //            console.log(`Read IP = ${msg.length} offset = ${offset}, name = ${name} `)
                const len = msg.readUInt8(offset++);
                assert.strictEqual(len, 4);
                obj[name] = readIpRaw(msg, offset);
                return offset + len;
            }

            function readString(msg: Buffer, offset: number, obj: DhcpOptions, name: 'hostName') {
                //            console.log(`Read String bl = ${msg.length} offset = ${offset}, name = ${name} `)
                const len = msg.readUInt8(offset++);
                obj[name] = msg.toString('ascii', offset, offset + len);
                offset += len;
                return offset;
            }

            function readAddressRaw(msg: Buffer, offset: number, len: number) {
                let addr = '';
                //            console.log(`Address Raw bl = ${msg.length} offset = ${offset}, len = ${len} `)
                while (len-- > 0) {
                    let b = 0;
                    try {
                        b = msg.readUInt8(offset++);
                    } catch (e) {
                        A.Df('buffer length = %s offset = %s, len = %s, err = %O', msg.length, offset, len, e);
                    }
                    addr += (b + 0x100).toString(16).substr(-2);
                    if (len > 0) {
                        addr += ':';
                    }
                }
                return addr;
            }

            function createHardwareAddress(t: string, a: string) {
                return Object.freeze({
                    type: t,
                    address: a,
                });
            }

            const BOOTPMessageType = ['NA', 'BOOTPREQUEST', 'BOOTPREPLY'];
            const ARPHardwareType = [
                'NA',
                'HW_ETHERNET',
                'HW_EXPERIMENTAL_ETHERNET',
                'HW_AMATEUR_RADIO_AX_25',
                'HW_PROTEON_TOKEN_RING',
                'HW_CHAOS',
                'HW_IEEE_802_NETWORKS',
                'HW_ARCNET',
                'HW_HYPERCHANNEL',
                'HW_LANSTAR',
            ];
            const DHCPMessageType = [
                'NA',
                'DHCPDISCOVER',
                'DHCPOFFER',
                'DHCPREQUEST',
                'DHCPDECLINE',
                'DHCPACK',
                'DHCPNAK',
                'DHCPRELEASE',
                'DHCPINFORM',
            ];
            const p = {
                op: BOOTPMessageType[msg.readUInt8(0)],
                // htype is combined into chaddr field object
                hlen: msg.readUInt8(2),
                hops: msg.readUInt8(3),
                xid: msg.readUInt32BE(4),
                secs: msg.readUInt16BE(8),
                flags: msg.readUInt16BE(10),
                ciaddr: readIpRaw(msg, 12),
                yiaddr: readIpRaw(msg, 16),
                siaddr: readIpRaw(msg, 20),
                giaddr: readIpRaw(msg, 24),
                chaddr: createHardwareAddress(
                    ARPHardwareType[msg.readUInt8(1)],
                    readAddressRaw(msg, 28, msg.readUInt8(2)),
                ),
                sname: trimNulls(msg.toString('ascii', 44, 108)),
                file: trimNulls(msg.toString('ascii', 108, 236)),
                magic: msg.readUInt32BE(236),
                options: {} as DhcpOptions,
            };

            let offset = 240;
            let code = 0;
            while (code !== 255 && offset < msg.length) {
                code = msg.readUInt8(offset++);
                let len;
                switch (code) {
                    case 0:
                        continue;
                    case 255:
                        break; // end
                    case 12: {
                        // hostName
                        offset = readString(msg, offset, p.options, 'hostName');
                        break;
                    }
                    case 50: {
                        // requestedIpAddress
                        offset = readIp(msg, offset, p.options, 'requestedIpAddress');
                        break;
                    }
                    case 53: {
                        // dhcpMessageType
                        len = msg.readUInt8(offset++);
                        assert.strictEqual(len, 1);
                        const mtype = msg.readUInt8(offset++);
                        assert.ok(mtype >= 1);
                        assert.ok(mtype <= 8);
                        p.options.dhcpMessageType = DHCPMessageType[mtype];
                        break;
                    }
                    case 58: {
                        // renewalTimeValue
                        len = msg.readUInt8(offset++);
                        assert.strictEqual(len, 4);
                        p.options.renewalTimeValue = msg.readUInt32BE(offset);
                        offset += len;
                        break;
                    }
                    case 59: {
                        // rebindingTimeValue
                        len = msg.readUInt8(offset++);
                        assert.strictEqual(len, 4);
                        p.options.rebindingTimeValue = msg.readUInt32BE(offset);
                        offset += len;
                        break;
                    }
                    case 61: {
                        // clientIdentifier
                        len = msg.readUInt8(offset++);
                        p.options.clientIdentifier = createHardwareAddress(
                            ARPHardwareType[msg.readUInt8(offset)],
                            readAddressRaw(msg, offset + 1, len - 1),
                        );
                        offset += len;
                        break;
                    }
                    case 81: {
                        // fullyQualifiedDomainName
                        len = msg.readUInt8(offset++);
                        p.options.fullyQualifiedDomainName = {
                            flags: msg.readUInt8(offset),
                            name: msg.toString('ascii', offset + 3, offset + len),
                        };
                        offset += len;
                        break;
                    }
                    default: {
                        len = msg.readUInt8(offset++);
                        //console.log('Unhandled DHCP option ' + code + '/' + len + 'b');
                        offset += len;
                        break;
                    }
                }
            }
            return p;
        }
        try {
            this._listener = dgram.createSocket({
                type: 'udp4',
                reuseAddr: true,
            });
            this._listener.on('close', () => {
                //                A.Wf('Dhcp Error %O',err);
                self.emit('close');
                self.emit('listenState', false);
                self._listener = false;
            });
            this._listener.on('error', (err) => {
                //                A.Wf('Dhcp Error %O',err);
                self.emit('error', err);
                self.close();
            });
            //            this._listener.on('error', e => A.W(`dhcp error on address ` + A.F(addr, e)));
            this._listener.on('message', (msg) => {
                let data;
                try {
                    data = parseUdp(msg);
                    //                    A.I(A.F('data udp: ', data));
                } catch (e) {
                    return A.W(A.F('error in dhcp message %O', e));
                }
                //                A.D('dhcp triggered: ' + A.O(data.options));
                if (
                    data &&
                    data.op === 'BOOTPREQUEST' &&
                    data.options.dhcpMessageType === 'DHCPREQUEST' &&
                    !data.ciaddr &&
                    data.options.clientIdentifier
                ) {
                    const req = {
                        hostName: data.options.hostName,
                        type: data.options.clientIdentifier.type,
                        macAddress: data.options.clientIdentifier.address,
                        ipAddress: data.options.requestedIpAddress,
                    };
                    self.emit('request', req);
                }
            });
            if (this._listener) {
                //                try {
                this._listener.bind(
                    {
                        address: addr,
                        port: 67,
                        exclusive: false,
                    },
                    () => A.If('Connected with %O for DHCP Scan', addr),
                );
                /*
                                } catch (e) {
                                    this._listener.removeAllListeners();
                                    this._listener = null;
                                    A.W('could not bind to address: ' + addr + ', had error: ' + A.O(e));
                                }
                */
            }
        } catch (e) {
            A.Wf(`could not start dhcp listener! Adapter will not be informed on new arrivals on network! %O`, e);
            try {
                if (this._listener) {
                    this._listener.removeAllListeners();
                    this._listener.close();
                    this._listener = null;
                }
            } catch {
                this._listener = null;
            }
            this._listener = null;
        }
    }
}

/** Network discovery, ping, ARP, DNS and vendor resolution. */
class Network extends EventEmitter {
    private static readonly mvcache = new A.CacheP(Network.getMacVendor);
    private _dodhcp?: boolean;
    private _init: boolean;
    private _listener: Dhcp | null;
    private _ping4session: PingSession | null;
    private _ping6session: PingSession | null;
    private _iflist: InterfaceInfo[];
    private _macs: Map<string, MacEntry>;
    private _ips: Map<string, IpEntry>;
    private _nif: NodeJS.Dict<os.NetworkInterfaceInfo[]>;
    private _iprCache?: InstanceType<typeof A.CacheP<string[]>>;
    private _dnsCache?: InstanceType<typeof A.CacheP<string[] | null>>;
    private _netping: NetPing | null;
    private _resolver = new dns.Resolver({ timeout: 5000, tries: 2 });

    constructor(dodhcp?: boolean) {
        super();
        this._dodhcp = dodhcp;
        this._init = false;
        this._listener = null;
        this._ping4session = null;
        this._ping6session = null;
        this._iflist = [];
        this._macs = new Map();
        this._ips = new Map();
        try {
            this._nif = os.networkInterfaces();
        } catch (error) {
            // Some restricted container runtimes cannot enumerate network interfaces.
            // Keep explicit host/IP probes working; ARP scanning will have no interfaces.
            A.Wf('Cannot enumerate network interfaces: %O', error);
            this._nif = {};
        }

        this._netping = null;
    }

    get iflist() {
        return this._iflist;
    }

    get nif() {
        return this._nif;
    }

    static isIP(str?: string) {
        if (!str) {
            return 0;
        }
        str = str.trim().toLowerCase();
        return net.isIP(str);
    }

    static isMac(str?: string) {
        if (!str || typeof str != 'string') {
            return null;
        }
        str = str.trim().toLowerCase();
        return Network.matchMac.test(str) ? str : null;
    }

    static isIP4(str?: string) {
        if (!str) {
            return null;
        }
        str = str.trim().toLowerCase();
        return net.isIPv4(str) ? str : null;
    }

    static isIP6(str?: string) {
        if (!str) {
            return null;
        }
        str = str.trim().toLowerCase();
        return net.isIPv6(str) ? str : null;
    }

    static getMac(ip: string) {
        const valid = this.isIP4(ip);
        return valid ? lookupArpMac(valid) : Promise.resolve(null);
    }

    static get Ping() {
        return ping;
    }

    static get matchMac() {
        return /^(([\dA-F]{2}:){5}[\dA-F]{2})$/i;
    }

    static isLocal(address: string) {
        if (!Network.isIP4(address)) {
            return false;
        }
        return (
            /10\.\d+\.\d+\.\d+/.test(address) || /192\.168\.\d+\.\d+/.test(address) || /172\.16\.\d+\.\d+/.test(address)
        );
    }

    /**
     * Initialize network listeners while retaining the historical asynchronous API.
     *
     * @param dhcp
     * @param pingopt
     */
    // eslint-disable-next-line @typescript-eslint/require-await -- callers expect rejected initialization errors as promises
    async init(dhcp: boolean, pingopt?: PingOptions): Promise<void> {
        A.signal.throwIfAborted();
        const self = this;
        pingopt = pingopt || {
            retries: 4,
            //    sessionId: (process.pid % 65535),
            packetSize: 56,
            timeout: 700,
            ttl: 64,
        };

        try {
            this._netping = require('net-ping') as NetPing;
            this._ping4session = this._netping.createSession(
                Object.assign(pingopt, {
                    networkProtocol: this._netping.NetworkProtocol.IPv4,
                }),
            );
            this._ping6session = this._netping.createSession(
                Object.assign(pingopt, {
                    networkProtocol: this._netping.NetworkProtocol.IPv6,
                }),
            );
            this._ping6session.mping = this._ping4session.mping = (ip, session) => {
                return new Promise<string | undefined>((res) => {
                    // A.I(`try to ping on ${ip}:`);
                    session.pingHost(ip, function (error, target) {
                        if (error) {
                            //                        if (!(error instanceof net_ping.RequestTimedOutError))
                            //                            A.W(target + ": " + error.toString());
                            //                        A.I(`ping negative result on ${ip} was ${error}`);
                            return res(undefined);
                        }
                        //                        A.I(`ping positive result on ${ip} was ${target}`);
                        return res(target);
                    });
                }).then((x) =>
                    x
                        ? x
                        : !A.signal.aborted
                          ? ping.promise.probe(ip, { timeout: 5 }).then(
                                (x) => (x && x.alive ? ip : null),
                                () => null,
                            )
                          : null,
                );
            };
        } catch {
            A.I('net-ping not available! Will try to use normal ping!');
            const my: PingSession = {
                mping(ip: string) {
                    return ping.promise.probe(ip, { timeout: 5 }).then(
                        (x) => (x && x.alive ? ip : null),
                        () => null,
                    );
                },
                close() {},
                pingHost(ip, callback) {
                    void ping.promise
                        .probe(ip, { timeout: 5 })
                        .then((x) => callback(x.alive ? null : new Error('Unreachable'), ip), callback);
                },
            };
            this._ping6session = this._ping4session = my;
        }

        this._dnsCache = new A.CacheP<string[] | null>((name) => {
            let arr: string[] = [];
            return Promise.all([
                new Promise<string[]>((res, rej) =>
                    this._resolver.resolve4(name, (err, hosts) => (err ? rej(err) : res(hosts))),
                ).then(
                    (x) => (arr = arr.concat(x)),
                    () => null,
                ),
                new Promise<string[]>((res, rej) =>
                    this._resolver.resolve6(name, (err, hosts) => (err ? rej(err) : res(hosts))),
                ).then(
                    (x) => (arr = arr.concat(x)),
                    () => null,
                ),
            ]).then(() => (arr.length > 0 ? arr : null));
        });

        this._iprCache = new A.CacheP<string[]>((ip) =>
            A.c2p(this._resolver.reverse.bind(this._resolver))(ip).then(
                (arr) =>
                    arr.length > 0
                        ? arr.map((x) =>
                              x.split('.')[0] !== 'fritz' && Network.isLocal(ip) && ip.split('.')[3] !== '1'
                                  ? x.split('.')[0]
                                  : x,
                          )
                        : [],
                () => [],
            ),
        );

        this.clearCache();

        for (const nif in this._nif) {
            for (const addr of this._nif[nif] ?? []) {
                if (addr.internal !== undefined && !addr.internal) {
                    this._iflist.push([
                        nif,
                        addr.family,
                        addr.mac,
                        addr.address,
                        'scopeid' in addr ? addr.scopeid : undefined,
                        addr.cidr,
                        Network.getMacV(addr.mac),
                    ]);
                    this.combine(addr.mac, addr.address);
                }
            }
        }

        if (!dhcp || self._listener) {
            return;
        }
        self._listener = new Dhcp();
        self._listener
            .on('error', (e) => self.emit('error', e))
            .on('listenState', (s) => self.emit('listenState', s))
            .on('request', (req: DhcpRequest) => {
                // A.Df("Dhcp got request: %j", req); // REM
                if (req.ipAddress) {
                    self.combine(req.macAddress, req.ipAddress, req.hostName);
                }
                self.emit('request', req);
            });
    }

    async ping(ips: string | string[]): Promise<string[]> {
        const probes = (Array.isArray(ips) ? ips : [ips]).map(async (address): Promise<string[]> => {
            if (A.signal.aborted) {
                return [];
            }
            const ip = address.trim();
            const family = Network.isIP(ip);
            if (!family) {
                const list = await this.dnsResolve(ip);
                return list ? this.ping(list) : [];
            }
            const session = family === 4 ? this._ping4session : this._ping6session;
            if (!session) {
                return [];
            }
            return (await session.mping(ip, session)) ? [ip] : [];
        });
        // An early negative ping must not hide a later successful probe from the same cycle.
        const results = await Promise.allSettled(probes);
        const ret: string[] = [];
        for (const result of results) {
            if (result.status === 'fulfilled') {
                ret.push(...result.value);
            } else if (!A.signal.aborted) {
                A.Wf('Ping failed: %O', result.reason);
            }
        }
        return ret;
    }

    clearCache() {
        this._macs = new Map();
        this._ips = new Map();
        this._iprCache?.clearCache();
        this._dnsCache?.clearCache();
    }

    get macs() {
        return this._macs;
    }

    get ips() {
        return this._ips;
    }

    macorip(what: string) {
        what = what.trim().toLowerCase();
        if (Network.matchMac.test(what)) {
            return this._macs.get(what);
        }
        return this._ips.get(what);
    }

    combine(mac: string, ip: string, name?: string | string[]) {
        if (A.signal.aborted) {
            return;
        }
        mac = mac.toLowerCase().trim();
        ip = ip.toLowerCase().trim();

        let names: string[] = [];
        if (!this._ips.has(ip)) {
            this._ips.set(ip, { names });
        } else {
            names = this._ips.get(ip)!.names;
        }
        name = name || [];
        if (typeof name === 'string') {
            name = [name];
        }
        for (const n of name) {
            if (!names.includes(n)) {
                names.push(n);
            }
        }
        const im = this._ips.get(ip)!;
        if (!im[mac]) {
            im[mac] = Network.getMacV(mac);
            im.names = names;
        }
        if (names.length === (name ? 1 : 0)) {
            void this.dnsReverse(ip).then((list) => {
                //            if (list)
                for (const l of list) {
                    if (!names.includes(l)) {
                        names.push(l);
                    }
                }
            });
        }
        if (!this._macs.has(mac)) {
            this._macs.set(mac, {});
        }
        const wm = this._macs.get(mac)!;
        if (!wm[ip]) {
            wm[ip] = names;
            wm.vendor = Network.getMacV(mac);
        }
    }

    dnsReverse(ip: string): Promise<string[]> {
        const self = this;
        return (this._iprCache?.cacheItem(ip) ?? Promise.resolve([]))
            .then((names) => (names && !names.length && self._ips.has(ip) ? self._ips.get(ip)!.names : names))
            .then(
                (names) => (!names ? [] : names),
                () => [],
            );
    }

    dnsResolve(name: string): Promise<string[] | null> {
        return this._dnsCache?.cacheItem(name) ?? Promise.resolve(null);
    }
    /*
        static async updateMacdb() {
            const filename = __dirname + '/../lib/vendors.json';

            let j;
            try {
                // eslint-disable-next-line no-sync
                j = fs.statSync(filename);
            } catch (e) {
                A.Wf('no %s, reading file from web because of error %O', filename, e);
            }
            if (j && j.size > 1000) {
                let td = Date.now() - new Date(j.mtime).getTime();
                td = td / 1000 / 60 / 60 / 24 / 30;
                A.Df('mtime of %s is %s stats are %d', filename, new Date(j.mtime), td);
                if (td >= 1) {
                    try {
                        let res = await A.get('https://linuxnet.ca/ieee/oui.txt');
                        if (!res) res = await A.get('http://standards-oui.ieee.org/oui/oui.txt');
                        res = res || "";
                        if (res) {
                            let n = 0;
                            const arr = res.match(/^([\da-f]{6})\s+\(base 16\)\s+(.*)$/gim);
                            if (arr && arr.length > 0)
                                for (const l of arr) {
                                    const lm = l.match(/^([\da-f]{6})\s+\(base 16\)\s+(.*)$/i);
                                    if (lm && lm.length >= 3)
                                        macdb[lm[1].toLowerCase(++n)] = lm[2];
                                }
                            A.I('macdb created entries: ' + n);
                            const db = JSON.stringify(macdb);
                            try {
                                await A.c2p(fs.writeFile)(filename, db, 'utf8');
                            } catch (e) {
                                A.Wf('could not write vendor file %s because of %O:', filename, e);

                            }
                        }
                    } catch (e) {
                        A.Wf('Could not init MacDb! %O', e);
                    }
                }

            }
            //        return readmacs();
            return true;

        }
    */

    static getMacVendor(mac: string) {
        mac = mac.trim().toLowerCase();
        // const smac = mac.split(':').slice(0, 3).join('');
        // const r = Network.isMac(mac) && macdb[smac];
        // if (r)
        //     return macdb[smac];
        mac = mac.toUpperCase();
        for (const i of macdb1) {
            if (mac.startsWith(i.oui)) {
                return i.companyName;
            }
        }
        return 'N/A';
    }

    static getMacV(mac: string) {
        return Network.mvcache.cacheSync(mac.trim().toLowerCase());
    }

    ip4addrs(what?: number) {
        // 0 = interface, 1 = type:IPv4/IPv6, 2=mac-address, 3= address,
        return this._iflist.filter((addr) => addr[1] === 'IPv4').map((i) => i[what ? what : 0]);
    }

    static async getExtIP() {
        let oldip = '';
        let sameip = 0;

        async function getIP(site: string) {
            A.signal.throwIfAborted();
            try {
                const chunk = await A.get<string>(site);
                if (chunk) {
                    const ip = chunk.trim();
                    if (ip === oldip) {
                        ++sameip;
                    } else {
                        oldip = ip;
                    }
                    return sameip;
                }
            } catch (err) {
                A.Df('MyIP Error on site %s: %j', site, err);
                return sameip;
            }
            //            err => A.I(`MyIP Error ${A.O(err)}`, Promise.resolve(sameip)));
        }
        await getIP('http://icanhazip.com/?x=2');
        await getIP('http://wtfismyip.com/text');
        if (sameip < 1) {
            await getIP('http://nst.sourceforge.net/nst/tools/ip.php');
        }
        return oldip;
    }

    async arpScan(args: string) {
        const self = this;

        async function scan(cmd: string) {
            A.signal.throwIfAborted();
            //            A.D(`arp-scan with ${cmd}`);
            //            var st = Date.now();
            const res = await A.exec(`arp-scan ${cmd}`);
            let r = null;
            if (res) {
                r = res.match(/([0-9.]+)\s+seconds\s+.+\s+(\d+)\s+responded/im);
            } else {
                A.W('arp-scan maybe without rights because no data returned!');
            }
            if (r) {
                A.D(`arp-scan ${cmd} executed for ${r[1]} seconds and returned ${r[2]} hosts.`);
            }
            const x = res && res.match(/(\d+\.){3}\d+\s+([\dA-F]{2}:){5}[\dA-F]{2}/gi);
            if (x) {
                for (const y of x) {
                    if (A.signal.aborted) {
                        break;
                    }
                    const found = y.split('\t');
                    self.combine(found[1], found[0]);
                    await A.wait(0);
                    self.emit('arp-scan', found);
                }
            }
            //             A.I(`arp-scan took ${(Date.now()-st)/1000.0}`);
            return x;
        }

        //        A.Df("Arp-scan with %j", args);
        if (args.indexOf('--interface=') !== -1 || args.indexOf('-I') !== -1) {
            return scan(args);
        }
        const ifl = this.ip4addrs();
        // A.D(`arp-scan Interfaces: ${A.F(ifl)}`);
        const results = await Promise.allSettled(ifl.map((i) => scan(`${args} --interface=${i}`)));
        const failure = results.find((result) => result.status === 'rejected');
        if (failure?.status === 'rejected') {
            throw failure.reason;
        }
        return results.map((result) => (result.status === 'fulfilled' ? result.value : null));
    }

    stop() {
        this._init = false;
        this._resolver.cancel();
        for (const resource of new Set([this._listener, this._ping4session, this._ping6session])) {
            try {
                resource?.close();
            } catch (error) {
                A.Wf('Network resource cleanup failed: %O', error);
            }
        }
        this._ping4session = this._ping6session = null;
        this._listener = null;
        return Promise.resolve(true);
    }
}

export { Network, Bluetooth, ScanCmd };
