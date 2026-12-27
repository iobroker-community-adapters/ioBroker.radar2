'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

describe('System permissions settings', () => {
    it('sends independent repair commands only after confirmation', () => {
        const elements = new Map();
        const calls = [];
        let confirmed = false;
        function $(id) {
            if (!elements.has(id)) {
                elements.set(id, {
                    disabled: false,
                    textValue: '',
                    handler: undefined,
                    prop(key, value) {
                        this[key] = value;
                        return this;
                    },
                    text(value) {
                        this.textValue = value;
                        return this;
                    },
                    off() {
                        return this;
                    },
                    on(_, callback) {
                        this.handler = callback;
                        return this;
                    },
                });
            }
            return elements.get(id);
        }
        const context = {
            $,
            _: (s) => s,
            setTimeout,
            clearTimeout,
            window: { confirm: () => confirmed },
            sendTo(_, command, message, done) {
                calls.push({ command, message });
                done(
                    command.startsWith('get')
                        ? { missing: ['getArpScanPermissionStatus', 'getHcitoolPermissionStatus'].includes(command) }
                        : { status: 'ok' },
                );
            },
        };
        vm.runInNewContext(
            fs.readFileSync(path.join(__dirname, '../admin/bluetoothPermission.js'), 'utf8') +
                '\ninitBluetoothPermission();',
            context,
        );
        const arp = $('#repair-arp-permission');
        const bluetooth = $('#repair-bluetooth-permission');
        assert.equal(arp.disabled, false);
        assert.equal(bluetooth.disabled, true);
        assert.equal($('#arp-permission-status').textValue, 'ARP scan permission missing');
        arp.handler();
        assert.equal(calls.length, 3);
        confirmed = true;
        arp.handler();
        assert.deepEqual(calls.at(-1), { command: 'repairArpScanPermission', message: 'confirm' });
        assert.equal(arp.disabled, true);
        assert.equal($('#arp-permission-status').textValue, 'Bluetooth permission repaired');
        const hcitool = $('#repair-hcitool-permission');
        assert.equal(hcitool.disabled, false);
        assert.equal($('#hcitool-permission-status').textValue, 'hcitool permission missing');
        confirmed = false;
        hcitool.handler();
        assert.equal(calls.length, 4);
        confirmed = true;
        hcitool.handler();
        assert.deepEqual(calls.at(-1), { command: 'repairHcitoolPermission', message: 'confirm' });
        assert.equal(hcitool.disabled, true);
        assert.equal($('#hcitool-permission-status').textValue, 'Bluetooth permission repaired');
    });
});
