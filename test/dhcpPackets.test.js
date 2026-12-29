'use strict';

const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const { EventEmitter } = require('node:events');
const A = require('../build/fjadapter-core');
const { Network } = require('../build/myNetworks');
const { installAdapterTimers } = require('./fixtures/adapterTimers.cjs');

const mac = [2, 0, 0, 0, 0, 1];
const ip = [192, 0, 2, 20];
const options = [53, 1, 3, 61, 7, 1, ...mac, 50, 4, ...ip, 12, 4, ...Buffer.from('test')];
function packet(extra = [255]) {
    const header = Buffer.alloc(240);
    header.set([1, 1, 6], 0);
    header.set(mac, 28);
    header.writeUInt32BE(0x63825363, 236);
    return Buffer.concat([header, Buffer.from([...options, ...extra])]);
}

describe('DHCP discovery packet validation', () => {
    let socket, network, requests, warnings, createSocket, warn, timerFixture;
    beforeEach(async () => {
        timerFixture = installAdapterTimers(A);
        createSocket = dgram.createSocket;
        warn = A.W;
        socket = new EventEmitter();
        socket.bind = (_, callback) => callback();
        socket.close = () => {};
        dgram.createSocket = () => socket;
        A.W = message => warnings.push(message);
        requests = [];
        warnings = [];
        network = new Network();
        network.combine = () => {};
        network.on('request', request => requests.push(request));
        await network.init(true);
    });
    afterEach(async () => {
        try {
            await network.stop();
        } finally {
            dgram.createSocket = createSocket;
            A.W = warn;
            timerFixture.restore();
        }
    });
    function receive(message) {
        socket.emit('message', message);
    }
    it('accepts a complete DHCPREQUEST with pad and unknown options', () => {
        receive(packet([0, 200, 2, 11, 22, 255, 0, 0]));
        assert.deepEqual(requests, [{hostName:'test', type:'HW_ETHERNET', macAddress:'02:00:00:00:00:01', ipAddress:'192.0.2.20'}]);
        assert.deepEqual(warnings, []);
    });
    it('continues to accept renewal, rebinding and FQDN options on a valid request', () => {
        receive(packet([58, 4, 0, 0, 0, 60, 59, 4, 0, 0, 0, 90, 81, 7, 0, 0, 0, ...Buffer.from('test'), 255]));
        assert.equal(requests.length, 1);
        assert.equal(requests[0].hostName, 'test');
        assert.deepEqual(warnings, []);
    });
    it('still filters DHCPDISCOVER packets and requests with an existing client address', () => {
        const discover = packet(); discover[242] = 1;
        const renew = packet(); renew.set(ip, 12);
        receive(discover); receive(renew);
        assert.deepEqual(requests, []);
        assert.deepEqual(warnings, []);
    });
    it('ignores all truncated fixed headers without warning or emitting a request', () => {
        const valid = packet();
        for (let length = 0; length < 240; length++) receive(valid.subarray(0, length));
        assert.deepEqual(requests, []);
        assert.deepEqual(warnings, []);
    });
    it('rejects invalid cookies and hardware addresses beyond the fixed field', () => {
        const wrongCookie = packet(); wrongCookie.writeUInt32BE(0, 236);
        const wrongHlen = packet(); wrongHlen[2] = 17;
        receive(wrongCookie); receive(wrongHlen);
        assert.deepEqual(requests, []);
        assert.deepEqual(warnings, []);
    });
    it('ignores truncated option headers and payloads, including unknown options', () => {
        for (const code of [12, 50, 53, 58, 59, 61, 81, 200]) {
            receive(packet([code]));
            receive(packet([code, 10, 1, 2]));
        }
        assert.deepEqual(requests, []);
        assert.deepEqual(warnings, []);
    });
    it('rejects invalid option lengths and invalid DHCP message types', () => {
        for (const invalid of [[50,3,1,2,3], [53,2,3,4], [53,1,0], [53,1,9], [58,3,1,2,3], [59,5,1,2,3,4,5], [61,0], [61,1,1], [81,2,1,2], [12,0]]) {
            receive(packet([...invalid, 255]));
        }
        assert.deepEqual(requests, []);
        assert.deepEqual(warnings, []);
    });
    it('requires the end marker and continues accepting valid packets after malformed ones', () => {
        receive(packet([]));
        receive(packet([200, 10, 1]));
        assert.deepEqual(requests, []);
        receive(packet());
        assert.equal(requests.length, 1);
        assert.deepEqual(warnings, []);
    });
});
