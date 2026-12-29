'use strict';

const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const { EventEmitter } = require('node:events');
const A = require('../build/fjadapter-core');
const { Network } = require('../build/myNetworks');
const { installAdapterTimers } = require('./fixtures/adapterTimers.cjs');

describe('Optional passive DHCP discovery', () => {
    let originalCreateSocket, originalExec, network, sockets, timerFixture;
    beforeEach(() => {
        timerFixture = installAdapterTimers(A);
        originalCreateSocket = dgram.createSocket;
        originalExec = A.exec;
        sockets = [];
        dgram.createSocket = () => {
            const socket = new EventEmitter();
            socket.bind = (options, callback) => {
                socket.binding = options;
                if (callback) callback();
            };
            socket.close = () => { socket.closed = true; };
            sockets.push(socket);
            return socket;
        };
        network = new Network();
        network.combine = () => {};
    });
    afterEach(async () => {
        try {
            await network.stop();
        } finally {
            dgram.createSocket = originalCreateSocket;
            A.exec = originalExec;
            timerFixture.restore();
        }
    });
    it('binds port 67 by default for existing instances without the new setting', async () => {
        await network.init(true);
        assert.equal(sockets.length, 1);
        assert.deepEqual(sockets[0].binding, {address:'0.0.0.0',port:67,exclusive:false});
        await network.stop();
        assert.equal(sockets[0].closed, true);
    });
    it('publishes the DHCP status through the managed timer and cancels it on close', async () => {
        const statuses = [];
        network.on('listenState', status => statuses.push(status));
        await network.init(true);
        assert.equal(timerFixture.timers.scheduled, 1);
        assert.equal(timerFixture.timers.size, 1);
        timerFixture.timers.fireAll();
        assert.deepEqual(statuses, [true]);
        await network.stop();
        assert.deepEqual(statuses, [true, false]);
        assert.equal(timerFixture.timers.size, 0);
    });
    it('cancels the pending DHCP status when the instance stops before its callback', async () => {
        const statuses = [];
        network.on('listenState', status => statuses.push(status));
        await network.init(true);
        assert.equal(timerFixture.timers.size, 1);
        await network.stop();
        assert.equal(timerFixture.timers.size, 0);
        timerFixture.timers.fireAll();
        assert.deepEqual(statuses, [false]);
    });
    it('still binds port 67 when explicitly enabled', async () => {
        await network.init(true, true);
        assert.equal(sockets.length, 1);
        assert.equal(sockets[0].binding.port, 67);
    });
    it('does not open a socket when disabled, and ARP discovery remains functional', async () => {
        await network.init(true, false);
        assert.equal(sockets.length, 0);
        network.arpInterfaces = () => ['fixture0'];
        const found = [];
        network.on('arp-scan', row => found.push(row));
        A.exec = async () => '192.0.2.1\t02:00:00:00:00:01';
        await network.arpScan('-lgq');
        assert.deepEqual(found, [['192.0.2.1','02:00:00:00:00:01']]);
        assert.equal(sockets.length, 0);
    });
    it('does not open a socket when periodic scans are disabled (discovery-only/testing)', async () => {
        await network.init(false, true);
        await network.init(false);
        assert.equal(sockets.length, 0);
    });
    it('retains the graceful listener error path when port 67 is occupied', async () => {
        const errors = [], statuses = [];
        network.on('error', error => errors.push(error));
        network.on('listenState', status => statuses.push(status));
        await network.init(true, true);
        const error = Object.assign(new Error('bind EADDRINUSE'), {code:'EADDRINUSE'});
        sockets[0].emit('error', error);
        assert.deepEqual(errors, [error]);
        assert.deepEqual(statuses, [false]);
        assert.equal(sockets[0].closed, true);
        const found = [];
        network.on('arp-scan', row => found.push(row));
        network.arpInterfaces = () => ['fixture0'];
        A.exec = async () => '192.0.2.1\t02:00:00:00:00:01';
        await network.arpScan('-lgq');
        assert.equal(found.length, 1);
    });
});
