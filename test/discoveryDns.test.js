'use strict';
const assert = require('node:assert/strict');
const { DeviceDiscovery } = require('../build/deviceDiscovery');

const one = '02:00:00:00:00:01';
const two = '02:00:00:00:00:02';
const rows = (d) => d.results('network');
const add = (d, ip, mac, name, by = 'arp', now = Date.now()) =>
    d.network({ ipAddress: ip, macAddress: mac, hostName: name, by }, now);
function resolverFixture(fn, budget) {
    const calls = [];
    let cancelled = 0;
    let created = 0;
    const d = new DeviceDiscovery(() => {
        created++;
        return {
            reverse: async (ip) => {
                calls.push(ip);
                return fn(ip);
            },
            cancel: () => {
                cancelled++;
            },
        };
    }, budget);
    return { d, calls, cancelled: () => cancelled, created: () => created };
}

describe('device discovery reverse DNS enrichment (synthetic only)', () => {
    it('uses PTR hostnames for ARP-only rows, opaque DHCP IDs, IPv4/IPv6; preserves meaningful DHCP names', async () => {
        const { d, calls } = resolverFixture((ip) => [`host-${ip.at(-1)}.fritz.box.`]);
        add(d, '192.168.10.1', one);
        add(d, '172.31.10.2', two, 'PC-02-00-00-00-00-02', 'dhcp');
        add(d, 'fd12::3', undefined, 'Living room', 'dhcp');
        add(d, '192.168.10.4', undefined, 'Laptop', 'dhcp');
        add(d, '192.168.10.4', undefined, 'Later reported', 'arp');
        await d.enrichNetworkNames(new AbortController().signal);
        const result = rows(d);
        assert.equal(result.find((row) => row.macs === one).name, 'host-1');
        assert.equal(result.find((row) => row.macs === two).name, 'host-2');
        assert.equal(result.find((row) => row.ip === 'fd12::3').name, 'Living room');
        assert.equal(result.find((row) => row.ip === '192.168.10.4').name, 'Laptop');
        assert.deepEqual(calls.sort(), ['172.31.10.2', '192.168.10.1', '192.168.10.4', 'fd12::3']);
        await d.enrichNetworkNames(new AbortController().signal);
        assert.equal(calls.length, 4);
        assert.deepEqual(rows(d), result);
    });
    it('only looks up observed local non-conflicting addresses, never extends freshness', async () => {
        const { d, calls } = resolverFixture(() => ['local.test.']);
        const at = Date.now() - 1500;
        add(d, '192.168.10.5', one, undefined, 'arp', at);
        add(d, '203.0.113.1', undefined);
        add(d, '2001:db8::1', undefined);
        add(d, '127.0.0.1', undefined);
        add(d, '192.168.10.6', one);
        add(d, '192.168.10.6', two);
        add(d, '10.77.0.1', undefined, undefined, 'arp', Date.now() - 300001);
        d.bluetooth({ address: '02:00:00:00:00:03', btName: 'beacon', by: 'gateway' });
        await d.enrichNetworkNames(new AbortController().signal);
        assert.deepEqual(calls, ['192.168.10.5']);
        const first = rows(d).find((row) => row.macs === one);
        assert.equal(first.name, 'local');
        const token = JSON.parse(Buffer.from(first.token, 'base64url').toString('utf8'));
        assert.equal(token.expires, at + 300000);
        assert.ok(!d.results('network', at + 300001).some((row) => row.ip.includes('192.168.10.5')));
        assert.equal(d.results('bluetooth')[0].name, 'beacon');
    });
    it('deduplicates concurrent and repeated lookups, caches negative results and validates PTR names', async () => {
        const { d, calls, created } = resolverFixture((ip) =>
            ip.endsWith('.2')
                ? []
                : ip.endsWith('.3')
                  ? Promise.reject(new Error('timeout'))
                  : ['192.168.11.4', 'PC-02-00-00-00-00-04.test', 'valid-name.test'],
        );
        for (const n of [2, 3, 4]) add(d, `192.168.11.${n}`, undefined);
        const signal = new AbortController().signal;
        await Promise.all([d.enrichNetworkNames(signal), d.enrichNetworkNames(signal), d.enrichNetworkNames(signal)]);
        assert.equal(created(), 1);
        assert.equal(calls.length, 3);
        assert.equal(rows(d).find((row) => row.ip.endsWith('.4')).name, 'valid-name');
        assert.match(rows(d).find((row) => row.ip.endsWith('.2')).name, /^network_/);
        assert.match(rows(d).find((row) => row.ip.endsWith('.3')).name, /^network_/);
        await d.enrichNetworkNames(signal);
        assert.equal(calls.length, 3);
    });
    it('limits concurrency and batch size without requiring new observations', async () => {
        let active = 0,
            peak = 0;
        const { d, calls } = resolverFixture(async () => {
            active++;
            peak = Math.max(peak, active);
            await new Promise((resolve) => setImmediate(resolve));
            active--;
            return ['host.test'];
        });
        for (let i = 1; i <= 140; i++) add(d, `10.77.1.${i}`, undefined);
        const signal = new AbortController().signal;
        await d.enrichNetworkNames(signal);
        assert.ok(peak <= 8 && peak > 1);
        assert.equal(calls.length, 128);
        await d.enrichNetworkNames(signal);
        assert.equal(calls.length, 140);
    });
    it('bounds unresponsive DNS, cancels and negatively caches attempted requests', async () => {
        const { d, calls, cancelled } = resolverFixture(() => new Promise(() => {}), 30);
        add(d, '10.77.2.1', one);
        const start = Date.now();
        const signal = new AbortController().signal;
        await d.enrichNetworkNames(signal);
        assert.ok(Date.now() - start < 500);
        assert.equal(cancelled(), 1);
        await d.enrichNetworkNames(signal);
        assert.deepEqual(calls, ['10.77.2.1']);
        assert.match(rows(d)[0].name, /^network_/);
    });
    it('aborts immediately on shutdown and rejects late PTR responses and conflicted identity changes', async () => {
        let finish;
        const { d, calls, cancelled } = resolverFixture(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        add(d, '10.77.3.1', one);
        const controller = new AbortController();
        const pending = d.enrichNetworkNames(controller.signal);
        controller.abort();
        await pending;
        finish(['late.test']);
        await Promise.resolve();
        assert.equal(cancelled(), 1);
        assert.match(rows(d)[0].name, /^network_/);
        await d.enrichNetworkNames(controller.signal);
        assert.equal(calls.length, 1);
        let complete;
        const f = resolverFixture(
            () =>
                new Promise((resolve) => {
                    complete = resolve;
                }),
        );
        add(f.d, '10.77.3.2', one);
        const lookup = f.d.enrichNetworkNames(new AbortController().signal);
        add(f.d, '10.77.3.2', two);
        complete(['wrong-owner.test']);
        await lookup;
        assert.ok(rows(f.d).every((row) => row.ip === '' && row.name.startsWith('network_')));
    });
});
