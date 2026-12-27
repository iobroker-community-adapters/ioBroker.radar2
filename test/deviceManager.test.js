const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { RadarDeviceManagement, detectionMethods } = require('../build/deviceManager');

class FakeAdapter extends EventEmitter {
    namespace = 'radar2.7';
    log = {
        debug() {},
        error(error) {
            throw error;
        },
    };
    sendTo(from, command, result, callback) {
        callback(result);
    }
    request(command, message) {
        return new Promise((resolve) =>
            this.emit('message', {
                command: `dm:${command}`,
                from: 'system.adapter.admin.0',
                message,
                callback: resolve,
                _id: 42,
            }),
        );
    }
}

describe('Radar2 Device Manager', () => {
    const fixture = [
        { id: 'Home_phone', enabled: -1, type: 'BT', methods: ['IP / DNS', 'Bluetooth / BLE'] },
        { id: 'OFF', enabled: 0, type: 'IP', methods: ['MAC / ARP'] },
        { id: 'Web', enabled: 1, type: 'URL', methods: ['HTTP(S)'] },
    ];
    const make = () => {
        let devices = fixture;
        const adapter = new FakeAdapter();
        new RadarDeviceManagement(adapter, () => devices);
        return {
            adapter,
            clear: () => {
                devices = [];
            },
        };
    };
    it('supports persisted multi-value arrays and legacy strings, but not invalid MACs', () => {
        assert.deepEqual(
            detectionMethods(
                { ip: ['example.test'], macs: '00:01:02:03:04:05, invalid', bluetooth: ' !02:01:02:03:04:05 ' },
                'BT',
            ),
            ['IP / DNS', 'MAC / ARP', 'BLE'],
        );
        assert.deepEqual(detectionMethods({ bluetooth: ['02:01:02:03:04:05', '!02:01:02:03:04:06'] }, 'BT'), [
            'Bluetooth / BLE',
        ]);
        assert.deepEqual(detectionMethods({ macs: ['x'], bluetooth: ['bad'] }, 'IP'), []);
        assert.deepEqual(detectionMethods({ ip: 'https://example.test' }, 'URL'), ['HTTP(S)']);
    });
    it('registers SDK v3, exposes stable IDs, object name and live state references without new writable controls', async () => {
        const { adapter } = make();
        const instance = await adapter.request('instanceInfo');
        assert.equal(instance.apiVersion, 'v3');
        assert.equal(instance.communicationStateId, undefined);
        assert.equal(instance.smallCards, true);
        const result = await adapter.request('loadDevices');
        assert.equal(result.total, 3);
        const [phone, off, web] = result.add;
        assert.deepEqual(phone.name, { objectId: 'radar2.7.Home_phone', property: 'common.name' });
        assert.deepEqual(phone.indicators[0].value, { stateId: 'radar2.7.Home_phone._here' });
        assert.equal(phone.indicators[0].hideIfEmpty, false);
        assert.equal(phone.indicators[0].levels[0].value, true);
        assert.equal(phone.indicators[0].levels[0].text.de, 'Anwesend');
        assert.equal(phone.indicators[0].levels[0].color, 'ok');
        assert.equal(phone.indicators[0].levels[1].value, false);
        assert.equal(phone.indicators[0].levels[1].text.de, 'Abwesend');
        assert.equal(phone.indicators[0].levels[1].color, 'error');
        assert.equal(phone.indicators[0].levels[2].value, undefined);
        assert.equal(phone.indicators[0].levels[2].text.de, 'Unbekannt');
        assert.equal(phone.indicators[0].levels[2].color, 'inactive');
        assert.deepEqual(phone.indicators[1].value, { stateId: 'radar2.7.Home_phone._lastHere' });
        assert.equal(phone.indicators[1].showValue, true);
        assert.equal(phone.indicators[1].tooltip.de, 'Zuletzt erkannt');
        assert.equal(off.indicators.length, 1);
        assert.equal(off.indicators[0].text.de, 'Deaktiviert');
        assert.equal(off.indicators[0].color, 'inactive');
        assert.equal(off.indicators[0].icon, 'pause');
        assert.equal(off.indicators[0].value, undefined);
        assert.equal(web.indicators[0].value.stateId, 'radar2.7.Web._here');
        assert.equal(web.indicators[0].levels[0].text.de, 'Erreichbar');
        assert.equal(web.indicators[0].levels[1].text.de, 'Nicht erreichbar');
        assert.equal(new Set(result.add.map((card) => card.icon)).size, 3);
        // Static data SVGs from the category; no caller URL, script, name or address.
        for (const icon of [
            ...result.add.map((card) => card.icon),
            phone.indicators[1].icon,
            ...phone.indicators[0].levels.map((level) => level.icon),
        ]) {
            assert.ok(icon.startsWith('data:image/svg+xml;base64,'));
            const svg = Buffer.from(icon.split(',')[1], 'base64').toString('utf8');
            assert.match(svg, /<svg.*stroke="currentColor"/s);
            assert.doesNotMatch(svg, /<script|href=|Home_phone|javascript:|onload=/i);
        }
        assert.deepEqual(await adapter.request('deviceStatus', 'Home_phone'), {
            connection: { stateId: 'radar2.7.Home_phone._here', mapping: { true: 'connected', false: 'disconnected' } },
        });
        for (const card of result.add) {
            assert.equal(card.identifier, undefined);
            assert.equal(card.enabled, undefined);
            assert.equal(card.status, undefined);
            assert.equal(card.customInfo, undefined);
            assert.equal(card.actions, undefined);
            assert.equal(card.controls, undefined);
            assert.equal(card.hasDetails, true);
        }
    });
    it('provides read-only details and links to the original instance settings', async () => {
        const { adapter } = make();
        const result = await adapter.request('deviceDetails', 'Home_phone');
        assert.equal(result.data.methods, 'IP / DNS, Bluetooth / BLE');
        const items = result.schema.items;
        assert.equal(items.methods.readOnly, true);
        for (const [field, suffix] of Object.entries({
            presence: '_here',
            lastSeen: '_lastHere',
            lastMethod: '_whatHere',
        })) {
            assert.equal(items[field].oid, `radar2.7.Home_phone.${suffix}`);
            assert.equal(items[field].foreign, true);
            assert.equal(items[field].control, 'text');
        }
        assert.equal(items.settings.href, '#tab-instances/config/system.adapter.radar2.7');
        assert.equal((await adapter.request('deviceDetails', 'OFF')).schema.items.presence, undefined);
        assert.deepEqual(await adapter.request('deviceDetails', 'unknown'), { error: 'Device unavailable' });
        assert.deepEqual(await adapter.request('deviceStatus', 'foreign.0.state'), {});
    });
    it('does not display persisted presence during startup or after shutdown', async () => {
        const adapter = new FakeAdapter();
        let firstScanComplete = false;
        let stopped = false;
        new RadarDeviceManagement(adapter, () => (firstScanComplete && !stopped ? fixture : []));
        assert.equal((await adapter.request('loadDevices')).total, 0);
        assert.deepEqual(await adapter.request('deviceStatus', 'Home_phone'), {});
        firstScanComplete = true;
        assert.equal((await adapter.request('loadDevices')).total, fixture.length);
        assert.equal(
            (await adapter.request('deviceStatus', 'Home_phone')).connection.stateId,
            'radar2.7.Home_phone._here',
        );
        stopped = true;
        assert.equal((await adapter.request('loadDevices')).total, 0);
        assert.deepEqual(await adapter.request('deviceDetails', 'Home_phone'), { error: 'Device unavailable' });
    });
    it('does not expose obsolete, arbitrary or not-yet-initialized devices', async () => {
        const { adapter, clear } = make();
        assert.equal((await adapter.request('deviceInfo', 'Home_phone')).id, 'Home_phone');
        clear();
        assert.deepEqual((await adapter.request('loadDevices')).add, []);
        const missing = await adapter.request('deviceInfo', 'Home_phone');
        assert.equal(missing.status, undefined);
        assert.equal(missing.customInfo, undefined);
        assert.equal(missing.hasDetails, undefined);
        assert.deepEqual(await adapter.request('deviceStatus', 'Home_phone'), {});
    });
});
