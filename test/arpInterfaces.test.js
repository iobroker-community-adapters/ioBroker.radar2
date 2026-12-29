'use strict';

const assert = require('node:assert/strict');
const A = require('../build/fjadapter-core');
const { Network } = require('../build/myNetworks');

const nic = (name, mac, family = 'IPv4') => [name, family, mac, '192.0.2.1', undefined, null, null];

describe('Automatic ARP interface selection', () => {
    let network, originalExec, commands;

    beforeEach(() => {
        network = new Network();
        originalExec = A.exec;
        commands = [];
        A.exec = async command => {
            commands.push(command);
            return 'scan completed';
        };
    });

    afterEach(async () => {
        A.exec = originalExec;
        await network.stop();
    });

    it('scans each eligible LAN interface once without scanning MAC-less VPNs', async () => {
        network._iflist = [
            nic('eth0', '02:00:00:00:00:01'),
            nic('eth0', '02:00:00:00:00:01'),
            nic('wlan0', 'A0:12:34:56:78:90'),
            nic('tailscale0', '00:00:00:00:00:00'),
            nic('tun0', ''),
            nic('bad', 'not-a-mac'),
            nic('multicast', '01:00:5e:00:00:01'),
            nic('broadcast', 'ff:ff:ff:ff:ff:ff'),
            nic('ipv6Only', '02:00:00:00:00:02', 'IPv6'),
        ];
        assert.deepEqual(network.arpInterfaces(), ['eth0', 'wlan0']);
        await network.arpScan('-lgq --retry=5 --timeout=400');
        assert.deepEqual(commands, [
            '!arp-scan -lgq --retry=5 --timeout=400 --interface=eth0',
            '!arp-scan -lgq --retry=5 --timeout=400 --interface=wlan0',
        ]);
    });

    it('does not execute arp-scan when only MAC-less interfaces are present', async () => {
        network._iflist = [nic('tailscale0', '00:00:00:00:00:00')];
        assert.deepEqual(await network.arpScan('-lgq'), []);
        assert.deepEqual(commands, []);
        assert.equal(network.arpScanPermissionMissing, false);
    });

    it('forwards explicit interface arguments exactly, even if not selected automatically', async () => {
        network._iflist = [nic('eth0', '02:00:00:00:00:01')];
        for (const arg of ['--interface=br0', '--interface br0', '-I br0', '-Ibr0']) {
            assert.equal(Network.hasExplicitArpInterface(arg), true);
            await network.arpScan(`-lgq ${arg}`);
        }
        assert.deepEqual(commands, [
            '!arp-scan -lgq --interface=br0',
            '!arp-scan -lgq --interface br0',
            '!arp-scan -lgq -I br0',
            '!arp-scan -lgq -Ibr0',
        ]);
        assert.equal(Network.hasExplicitArpInterface('-lgq --retry=5'), false);
    });
});
