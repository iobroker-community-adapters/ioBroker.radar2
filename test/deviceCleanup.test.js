'use strict';

const assert = require('node:assert/strict');
const { configuredDeviceIds, cleanupRemovedDevices } = require('../build/deviceCleanup');
const {
    isL2pingPermissionError,
    isArpScanPermissionError,
    isHcitoolPermissionError,
    mayRepairBluetooth,
    repairL2pingPermission,
    repairArpScanPermission,
    repairHcitoolPermission,
} = require('../build/bluetoothPermission');

const namespace = 'radar2.0';
const from = `system.adapter.${namespace}`;
function fixture(config) {
    const objects = new Map();
    const deleted = [];
    let live = config;
    function put(id, type, native = {}, origin = from, common = {}) {
        objects.set(id, { _id: `${namespace}.${id}`, from: origin, type, native, common: { name: id, ...common } });
    }
    function device(id, kind = 'BT') {
        put(id, 'channel', { radar2: { id, type: kind } });
        put(id + '._here', 'state');
        put(id + '._lastHere', 'state');
    }
    const adapter = {
        namespace,
        log: { info: () => {}, warn: () => {} },
        getAdapterObjectsAsync: async () =>
            Object.fromEntries([...objects].map(([id, object]) => [`${namespace}.${id}`, structuredClone(object)])),
        getForeignObjectAsync: async () => ({ type: 'instance', native: Array.isArray(live) ? { devices: live } : live }),
        getObjectAsync: async (id) => structuredClone(objects.get(id)),
        getObjectListAsync: async ({ startkey, endkey }) => ({
            rows: [...objects.keys()]
                .map((id) => `${namespace}.${id}`)
                .filter((id) => id >= startkey && id <= endkey)
                .map((id) => ({ id })),
        }),
        delObjectAsync: async (id, opts) => {
            assert.equal(opts.recursive, false);
            assert.ok(![...objects.keys()].some((key) => key.startsWith(id + '.')));
            deleted.push(id);
            objects.delete(id);
        },
    };
    return {
        put,
        device,
        deleted,
        objects,
        adapter,
        live: (value) => {
            live = value;
        },
        run: () => cleanupRemovedDevices(adapter, config, new AbortController().signal),
    };
}

describe('removed configured device cleanup', () => {
    it('deletes only obsolete owned device objects, bottom-up, including the last configured device', async () => {
        const f = fixture([]);
        f.device('Removed');
        await f.run();
        assert.deepEqual(f.deleted, ['Removed._lastHere', 'Removed._here', 'Removed']);
    });
    it('keeps disabled and still configured devices even if offline or renamed by normalization', async () => {
        const f = fixture([
            { name: 'My Phone-', enabled: 0 },
            { name: 'Offline', enabled: -1 },
        ]);
        f.device('My_Phone');
        f.device('Offline');
        f.device('Removed');
        await f.run();
        assert.deepEqual(f.deleted, ['Removed._lastHere', 'Removed._here', 'Removed']);
    });
    it('keeps user-created, protected, foreign and unproven objects instead of recursively removing a subtree', async () => {
        const f = fixture([]);
        f.device('Removed');
        f.put('Removed.custom', 'state', {}, 'system.adapter.javascript.0');
        f.put('Removed._nHere', 'state', {}, from, { dontDelete: true });
        f.put('Legacy', 'channel', { radar2: { type: 'BT' } });
        f.put('_uBTs', 'channel', { radar2: { id: '_uBTs', type: 'BT' } });
        f.device('Other');
        f.objects.get('Other').native.radar2HierarchyMigration = { complete: false };
        await f.run();
        assert.deepEqual(f.deleted, ['Removed._lastHere', 'Removed._here']);
        for (const id of ['Removed', 'Removed.custom', 'Removed._nHere', 'Legacy', '_uBTs', 'Other'])
            assert.ok(f.objects.has(id));
    });
    it('retains all devices when configuration is malformed, ambiguous or changes during startup', async () => {
        for (const config of [null, [{}], [{ name: 'Phone' }, { name: 'Phone-' }]]) {
            const f = fixture(config);
            f.device('Removed');
            await f.run();
            assert.equal(f.deleted.length, 0);
        }
        const f = fixture([]);
        f.device('Removed');
        f.live([{ name: 'Removed' }]);
        await f.run();
        assert.equal(f.deleted.length, 0);
        assert.equal(configuredDeviceIds([{ name: 'Phone-' }, { name: 'Phone' }]), null);
    });
    it('does not delete a state when the device is restored during the final object read', async () => {
        const f = fixture([]);
        f.device('Removed');
        const getObject = f.adapter.getObjectAsync;
        f.adapter.getObjectAsync = async (id) => {
            const object = await getObject(id);
            if (id === 'Removed._lastHere') {
                f.live([{ name: 'Removed' }]);
            }
            return object;
        };
        await f.run();
        assert.deepEqual(f.deleted, []);
        assert.equal(f.objects.size, 3);
    });
    it('preserves configured typed services and checks the same combined IDs against live config', async () => {
        const config = {devices: [], websites: [{name: 'Website-', url: 'https://example.com'}], currencies: [{name: 'Rates', codes: 'USD'}], printers: [{name:'Office',address:'printer.local'}]};
        const f = fixture(config);
        f.device('Website', 'URL');
        f.device('ECB-Rates', 'ECB');
        f.device('HP-Office', 'printer');
        f.device('Removed');
        await f.run();
        assert.deepEqual(f.deleted, ['Removed._lastHere', 'Removed._here', 'Removed']);
    });
    it('removes nested owned printer objects in the correct order', async () => {
        const f = fixture([]);
        f.put('HP-Test', 'channel', { radar2: { id: 'HP-Test', type: 'printer' } });
        f.put('HP-Test.ink', 'channel');
        f.put('HP-Test.ink.K', 'state');
        f.put('HP-Test.lastUpdate', 'state');
        await f.run();
        assert.equal(f.objects.size, 0);
        assert.ok(f.deleted.indexOf('HP-Test.ink.K') < f.deleted.indexOf('HP-Test.ink'));
    });
});

describe('classic Bluetooth repair authorization and diagnostics', () => {
    it('recognizes socket permission errors, not an unavailable phone', () => {
        assert.equal(isL2pingPermissionError("Can't create socket: Operation not permitted"), true);
        assert.equal(isL2pingPermissionError('Cannot create socket: Permission denied'), true);
        for (const message of [
            'Host is down',
            'Connection timed out',
            'No route to host',
            'Permission denied on another operation',
        ]) {
            assert.equal(isL2pingPermissionError(message), false);
        }
    });
    it('detects an ARP capture permission error but ignores vendor-file warnings and empty scans', () => {
        assert.equal(
            isArpScanPermissionError(
                "pcap_activate: wlan0: You don't have permission to perform this capture on that device\n(socket: Operation not permitted)",
            ),
            true,
        );
        assert.equal(isArpScanPermissionError('pcap_activate: eth0: Permission denied'), true);
        assert.equal(
            isArpScanPermissionError('WARNING: Cannot open MAC/Vendor file ieee-oui.txt: Permission denied'),
            false,
        );
        assert.equal(isArpScanPermissionError('0 packets received by filter, 0 responded'), false);
    });
    it('recognizes hcitool permission errors without treating radio or remote failures as permissions', () => {
        for (const error of [
            'Set scan parameters failed: Operation not permitted',
            'Set scan enable failed: Permission denied',
            'Enable scan failed: Operation not permitted',
            'Could not open device: Operation not permitted',
            "Can't open HCI socket: Permission denied",
        ])
            assert.equal(isHcitoolPermissionError(error), true, error);
        for (const error of [
            'Set scan parameters failed: Input/output error',
            'Set scan enable failed: Device or resource busy',
            'Could not open device: No such device',
            'LE Scan ...',
            'Permission denied on another operation',
        ])
            assert.equal(isHcitoolPermissionError(error), false, error);
    });
    it('requires an explicitly confirmed request from an authenticated administrator, including group members', () => {
        const from = 'system.adapter.admin.0';
        const user = {_id:'system.user.fixture',type:'user',common:{enabled:true}};
        const group = {_id:'system.group.administrator',type:'group',common:{members:[user._id]}};
        const instance = {_id:from,type:'instance',common:{enabled:true,name:'admin'},native:{auth:true}};
        const allowed = {from,user:'system.user.admin',message:'confirm'};
        assert.equal(mayRepairBluetooth(allowed,instance),true);
        assert.equal(mayRepairBluetooth({...allowed,user:user._id},instance,user,group),true);
        for (const change of [
            {from:'system.adapter.javascript.0'},
            {user:undefined},
            {user:'system.user.guest'},
            {message:true},
            {message:{user:'system.user.admin',command:'sudo'}},
        ]) {
            assert.equal(mayRepairBluetooth({...allowed,...change},instance,user,group),false);
        }
        const named = {...allowed,user:user._id};
        assert.equal(mayRepairBluetooth(named,instance,user,null),false);
        assert.equal(mayRepairBluetooth(named,instance,{...user,common:{enabled:false}},group),false);
        assert.equal(mayRepairBluetooth(named,instance,user,{...group,common:{members:[]}}),false);
        for (const bad of [null,{...instance,native:{auth:false,defaultUser:'fixture'}},{...instance,common:{enabled:false,name:'admin'}}]) {
            assert.equal(mayRepairBluetooth(named,bad,user,group),false);
            assert.equal(mayRepairBluetooth(allowed,bad),false);
        }
    });
    it('does not attempt file-capability repair on non-Linux hosts', async function () {
        if (process.platform === 'linux') this.skip();
        await assert.rejects(repairL2pingPermission(new AbortController().signal), /Only supported on Linux/);
        await assert.rejects(repairArpScanPermission(new AbortController().signal), /Only supported on Linux/);
        await assert.rejects(repairHcitoolPermission(new AbortController().signal), /Only supported on Linux/);
    });
});
