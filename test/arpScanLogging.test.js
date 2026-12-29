'use strict';
const assert = require('node:assert/strict');
const { arpScanFailureReason } = require('../build/localNetworkDiscovery');

describe('ARP scan warning', () => {
    it('prefers the native error without the command, stack or newlines', () => {
        const error = Object.assign(new Error('Command failed: arp-scan'), {
            stderr: 'ERROR: failed to send packet: Resource temporarily unavailable\nmore details',
        });
        assert.equal(arpScanFailureReason(error), 'ERROR: failed to send packet: Resource temporarily unavailable');
    });
    it('uses the first line of the message when stderr is unavailable', () => {
        assert.equal(arpScanFailureReason(new Error('timeout\nmore')), 'timeout');
        assert.equal(arpScanFailureReason('not available'), 'not available');
        assert.equal(arpScanFailureReason(undefined), 'Unknown error');
        assert.equal(arpScanFailureReason('x'.repeat(300)).length, 200);
    });
});
