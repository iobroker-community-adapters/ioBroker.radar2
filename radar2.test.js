'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const A = require('./build/fjadapter-core');
const {
    Network,
    Bluetooth,
    parseArpMac,
    lookupArpMac,
    probeSystemPing,
    checkSystemPing,
} = require('./build/myNetworks');
const { BleGatewayClient, BleGattConnection } = require('./build/lib/ble-gateway-client');

describe('TypeScript runtime', () => {
    it('loads the compiled adapter as the controller factory', () => {
        const main = path.join(__dirname, require('./package.json').main);
        const output = execFileSync(
            process.execPath,
            ['-e', `process.stdout.write(typeof require(${JSON.stringify(main)}))`],
            { encoding: 'utf8' },
        );
        assert.ok(output.endsWith('function'), output);
    });

    it('uses the system ping fallback without requiring net-ping or raw-socket', async () => {
        const packageJson = require('./package.json');
        assert.equal(packageJson.optionalDependencies['net-ping'], undefined);
        assert.equal(packageJson.dependencies['raw-socket'], undefined);
        assert.equal(packageJson.dependencies.ping, undefined);
        const requests = [];
        const probe = async (ip, options) => {
            requests.push([ip, options.timeout]);
            return { alive: true };
        };
        assert.equal(await checkSystemPing(4, probe), true);
        assert.equal(await checkSystemPing(6, probe), true);
        assert.deepEqual(requests, [
            ['127.0.0.1', 2],
            ['::1', 2],
        ]);
        assert.equal(
            await checkSystemPing(4, async () => {
                throw new Error('missing executable');
            }),
            false,
        );
        assert.equal(await checkSystemPing(6, async () => ({ alive: false })), false);
        assert.equal(await probeSystemPing('invalid-host', 5, probe), false);
        assert.equal(requests.length, 2);
    });

    it('retains the BLE gateway client exports', () => {
        assert.equal(typeof BleGatewayClient, 'function');
        assert.equal(typeof BleGattConnection, 'function');
        assert.equal(new Bluetooth().gateway, '');
    });

    it('waits for ARP discovery on every configured interface before returning', async () => {
        const network = new Network();
        network.arpInterfaces = () => ['fixture0', 'fixture1'];
        network.combine = () => {};
        const found = [];
        network.on('arp-scan', (item) => found.push(item));
        const original = A.exec;
        A.exec = async (command) => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            return command.includes('fixture0') ? '192.0.2.1\t02:00:00:00:00:01' : '192.0.2.2\t02:00:00:00:00:02';
        };
        try {
            await network.arpScan('-lgq');
            assert.deepEqual(found.map(([ip]) => ip).sort(), ['192.0.2.1', '192.0.2.2']);
        } finally {
            A.exec = original;
        }
    });

    it('reports ARP permission failures without aborting ping fallback and clears after a successful scan', async () => {
        const network = new Network();
        network.arpInterfaces = () => ['fixture0', 'fixture1'];
        const original = A.exec;
        try {
            A.exec = async (command) => {
                assert.ok(command.startsWith('!arp-scan '));
                if (command.includes('fixture0'))
                    throw Object.assign(new Error('arp-scan failed'), {
                        stderr: "pcap_activate: fixture0: You don't have permission to perform this capture on that device\n(socket: Operation not permitted)",
                    });
                return '0 responded';
            };
            await network.arpScan('-lgq');
            assert.equal(network.arpScanPermissionMissing, true);
            A.exec = async () => '0 responded';
            await network.arpScan('-lgq');
            assert.equal(network.arpScanPermissionMissing, false);
            A.exec = async () => {
                throw new Error('interface unavailable');
            };
            await assert.rejects(network.arpScan('--interface=fixture0'), /interface unavailable/);
            assert.equal(network.arpScanPermissionMissing, false);
        } finally {
            A.exec = original;
        }
    });

    it('parses the exact neighbor on Linux, Windows and macOS and tolerates missing commands', async () => {
        const ip = '192.0.2.1';
        assert.equal(
            parseArpMac(ip, '192.0.2.10 ether 00:11:22:33:44:55\n192.0.2.1 ether 02:00:00:00:00:01 C eth0'),
            '02:00:00:00:00:01',
        );
        assert.equal(parseArpMac(ip, '  192.0.2.1  02-00-00-00-00-01  dynamic'), '02:00:00:00:00:01');
        assert.equal(parseArpMac(ip, '? (192.0.2.1) at 2:0:0:0:0:1 on en0 ifscope [ethernet]'), '02:00:00:00:00:01');
        assert.equal(parseArpMac(ip, '192.0.2.10 ether 00:11:22:33:44:55'), null);
        const commands = [];
        const runner = async (program, args) => {
            commands.push([program, args]);
            if (program !== 'ip') throw Object.assign(new Error('missing'), { code: 'ENOENT' });
            return `${ip} dev eth0 lladdr 02:00:00:00:00:01 REACHABLE`;
        };
        assert.equal(await lookupArpMac(ip, 'linux', runner), '02:00:00:00:00:01');
        assert.deepEqual(
            commands.map(([program]) => program),
            ['ping', 'arp', 'ip'],
        );
        assert.equal(await lookupArpMac(ip, 'darwin', runner), null);
        assert.equal(
            await lookupArpMac(ip, 'linux', async () => {
                throw new Error('missing');
            }),
            null,
        );
    });

    it('normalizes and validates MAC addresses and IPv4/IPv6 addresses', () => {
        assert.equal(Network.isMac('  DC:53:60:E6:E8:94  '), 'dc:53:60:e6:e8:94');
        assert.equal(Network.isMac('not-a-mac'), null);
        assert.equal(Network.isIP(' 127.0.0.1 '), 4);
        assert.equal(Network.isIP(' ::1 '), 6);
        assert.equal(Network.isIP('not-an-address'), 0);
        assert.equal(Network.isIP4('::1'), null);
        assert.equal(Network.isIP6('127.0.0.1'), null);
        assert.equal(Network.isLocal('192.168.10.1'), true);
        assert.equal(typeof Network.getMacV('dc:53:60:e6:e8:94'), 'string');
    });

    it('caches asynchronous and synchronous lookups independently of a controller', async () => {
        let calls = 0;
        const asynchronous = new A.CacheP(async (value) => {
            ++calls;
            return value.toUpperCase();
        });
        assert.equal(await asynchronous.cacheItem('device'), 'DEVICE');
        assert.equal(await asynchronous.cacheItem('device'), 'DEVICE');
        assert.equal(calls, 1);
        asynchronous.clearCache();
        assert.equal(await asynchronous.cacheItem('device'), 'DEVICE');
        assert.equal(calls, 2);
        const synchronous = new A.CacheP((value) => value.toUpperCase());
        assert.equal(synchronous.cacheSync('mac'), 'MAC');
        assert.equal(synchronous.cacheSync('mac'), 'MAC');
    });

    it('retains formatted date-time and value comparison behaviour', () => {
        assert.equal(A.dateTime(new Date(2026, 0, 2, 3, 4, 5)), '2026-01-02@03:04:05');
        assert.equal(A.equal('1', 1), true);
        assert.equal(A.equal([1, 2], [1, 2]), true);
        assert.equal(A.equal([1, 2], [2, 1]), false);
    });
});
