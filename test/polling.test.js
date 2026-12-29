'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const A = require('../build/fjadapter-core');
const { Network } = require('../build/myNetworks');

function gate() {
    let open;
    const promise = new Promise((resolve) => (open = resolve));
    return { promise, open };
}

describe('Radar2 polling safety', () => {
    it('never overlaps work and stops scheduling after an abort', async () => {
        const cancellation = new AbortController();
        const started = gate();
        const release = gate();
        let calls = 0;
        const running = A.poll(
            async () => {
                calls++;
                started.open();
                await release.promise;
            },
            10,
            cancellation.signal,
        );
        try {
            await started.promise;
            await delay(50);
            assert.equal(calls, 1);
            cancellation.abort();
            release.open();
            await running;
            await delay(30);
            assert.equal(calls, 1);
        } finally {
            cancellation.abort();
            release.open();
            await running;
        }
    });

    it('recovers after a failed poll and aborts a pending timer promptly', async () => {
        const cancellation = new AbortController();
        let calls = 0;
        await A.poll(
            () => {
                if (++calls === 1) {
                    throw new Error('test failure');
                }
                cancellation.abort();
            },
            10,
            cancellation.signal,
        );
        assert.equal(calls, 2);
        const waiting = new AbortController();
        const pending = A.poll(() => assert.fail('poll started after abort'), 10_000, waiting.signal);
        waiting.abort();
        await pending;
    });

    it('waits for all ping results, including resolved hostnames', async () => {
        const network = new Network();
        const release = gate();
        const systemPing = require('../build/systemPing');
        const original = systemPing.runSystemPing;
        systemPing.runSystemPing = async (ip) => {
            if (ip === '192.0.2.1') {
                return false;
            }
            await release.promise;
            return true;
        };
        network.dnsResolve = async () => ['192.0.2.3'];
        let finished = false;
        const pending = network.ping(['192.0.2.1', '192.0.2.2', 'test.invalid']).then((result) => {
            finished = true;
            return result;
        });
        try {
            await delay(20);
            assert.equal(finished, false);
            release.open();
            assert.deepEqual((await pending).sort(), ['192.0.2.2', '192.0.2.3']);
        } finally {
            release.open();
            systemPing.runSystemPing = original;
            await network.stop();
        }
    });

    it('does not finish an ARP scan while another interface is still running', async () => {
        const network = new Network();
        network.arpInterfaces = () => ['bad', 'slow'];
        network.combine = () => {};
        const release = gate();
        const original = A.exec;
        let finished = false;
        A.exec = async (command) => {
            if (command.includes('bad')) {
                throw new Error('test interface error');
            }
            await release.promise;
            return '192.0.2.1\t02:00:00:00:00:01';
        };
        try {
            const pending = network.arpScan('-lgq').catch((error) => {
                finished = true;
                return error;
            });
            await delay(20);
            assert.equal(finished, false);
            release.open();
            assert.match((await pending).message, /test interface error/);
            assert.equal(finished, true);
        } finally {
            release.open();
            A.exec = original;
            await network.stop();
        }
    });

    it('bounds HTTP requests even when a server keeps streaming and cancels without retries', async function () {
        this.timeout(5000);
        let calls = 0;
        const server = http.createServer((_request, response) => {
            calls++;
            response.writeHead(200);
            response.write('partial');
            const ticker = setInterval(() => response.write('more'), 5);
            response.on('close', () => clearInterval(ticker));
        });
        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '127.0.0.1', resolve);
        });
        const url = 'http://127.0.0.1:' + server.address().port;
        try {
            await assert.rejects(A.get(url, { timeout: 500, retry: 1 }));
            assert.equal(calls, 2);
            const cancellation = new AbortController();
            const requested = gate();
            server.once('request', requested.open);
            const request = A.get(url, { timeout: 2000, retry: 2, signal: cancellation.signal });
            await Promise.race([requested.promise, request]);
            cancellation.abort();
            await assert.rejects(request);
            assert.equal(calls, 3);
        } finally {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
