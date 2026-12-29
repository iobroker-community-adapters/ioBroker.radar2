'use strict';

const assert = require('node:assert/strict');
const { listBluetoothControllers } = require('../build/bluetoothControllers');

describe('Read-only Linux Bluetooth controller inventory', () => {
    it('returns only real controller names in numeric order without duplicates', async () => {
        const data = await listBluetoothControllers('linux', async path => {
            assert.equal(path, '/sys/class/bluetooth');
            return ['hci10', 'hci2', 'hci0', 'hci2', 'hci02', 'hci0:1', 'other', 'hci-1'];
        });
        assert.deepEqual(data, { status: 'ok', ids: ['0', '2', '10'] });
    });
    it('distinguishes no controllers from unavailable inventory', async () => {
        assert.deepEqual(await listBluetoothControllers('linux', async () => []), { status: 'ok', ids: [] });
        assert.deepEqual(await listBluetoothControllers('linux', async () => { throw Error('EACCES'); }), { status: 'unavailable', ids: [] });
        assert.deepEqual(await listBluetoothControllers('win32', async () => { assert.fail(); }), { status: 'unavailable', ids: [] });
    });
    it('returns unavailable within the independent deadline if the inventory read never resolves', async function () {
        this.timeout(4000);
        assert.deepEqual(await listBluetoothControllers('linux', () => new Promise(() => {})), { status: 'unavailable', ids: [] });
    });
    it('reads current inventory after hotplug', async () => {
        let entries = ['hci0'];
        const read = async () => entries;
        assert.deepEqual((await listBluetoothControllers('linux', read)).ids, ['0']);
        entries = ['hci1'];
        assert.deepEqual((await listBluetoothControllers('linux', read)).ids, ['1']);
    });
});
