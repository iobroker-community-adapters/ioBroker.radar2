'use strict';

const assert = require('node:assert/strict');
const { isEmptyDeviceRow } = require('../build/deviceRowValidation');

describe('Device row validation', () => {
    it('rejects wholly empty or whitespace-only rows without removing metadata', () => {
        for (const row of [{}, { name: '', ip: null, macs: [], bluetooth: undefined, enabled: -1 },
            { name: '  ', ip: ['\t', ' '], macs: [], bluetooth: '', enabled: 0, customMeta: 'keep' }]) {
            assert.equal(isEmptyDeviceRow(row), true);
        }
    });
    it('allows partially filled and legacy service rows without normalizing values', () => {
        for (const row of [{ name: 'name' }, { ip: [' ', 'localhost'] }, { macs: '00:11:22:33:44:55' },
            { bluetooth: '00:11:22:33:44:55' }, { name: 'ECB-', ip: 'USD,CHF', enabled: 0 },
            { name: 'HP-Desk-', ip: ['printer.local'], enabled: -1 }]) {
            const original = JSON.stringify(row);
            assert.equal(isEmptyDeviceRow(row), false);
            assert.equal(JSON.stringify(row), original);
        }
    });
});
