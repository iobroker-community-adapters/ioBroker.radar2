'use strict';

const assert = require('node:assert/strict');
const {
    ObjectHierarchy,
    FIXED_PARENTS,
    deviceParents,
    stateDefinition,
    isDefaultName,
} = require('../build/objectHierarchy');

function fixture() {
    const namespace = 'radar2.0';
    const objects = new Map();
    const states = new Map();
    const deletions = [];
    const warnings = [];
    const clone = (value) => (value == null ? value : structuredClone(value));
    const full = (id) => `${namespace}.${id}`;
    const state = (id, value, custom = {}, native = {}, name = id) => {
        objects.set(id, {
            _id: full(id),
            type: 'state',
            common: { name, type: typeof value, role: 'value', read: true, write: false, custom },
            native,
        });
        states.set(id, { val: value, ack: true, ts: 100, lc: 80, from: `system.adapter.${namespace}` });
    };
    const adapter = {
        namespace,
        log: { warn: (str) => warnings.push(str) },
        getAdapterObjectsAsync: async () =>
            Object.fromEntries([...objects].map(([id, object]) => [full(id), clone(object)])),
        getObjectAsync: async (id) => clone(objects.get(id)),
        getStateAsync: async (id) => clone(states.get(id)),
        setObjectAsync: async (id, object) => {
            objects.set(id, { _id: full(id), ...clone(object) });
        },
        setObjectNotExistsAsync: async (id, object) => {
            // Model strict controller rules for object creation: the immediate parent cannot be a state.
            const parent = id.slice(0, id.lastIndexOf('.'));
            assert.notEqual(objects.get(parent)?.type, 'state');
            if (!objects.has(id)) await adapter.setObjectAsync(id, object);
        },
        extendObjectAsync: async (id, patch) => {
            const object = objects.get(id);
            assert.ok(object);
            if (patch.common)
                object.common = {
                    ...object.common,
                    ...clone(patch.common),
                    ...(patch.common.custom
                        ? { custom: { ...object.common.custom, ...clone(patch.common.custom) } }
                        : {}),
                };
            if (patch.native) object.native = { ...object.native, ...clone(patch.native) };
        },
        setStateAsync: async (id, value) => {
            assert.equal(objects.get(id)?.type, 'state');
            states.set(id, { from: `system.adapter.${namespace}`, ...clone(value) });
        },
        delStateAsync: async (id) => {
            deletions.push(id);
            states.delete(id);
        },
    };
    return { adapter, objects, states, state, deletions, warnings, hierarchy: new ObjectHierarchy(adapter) };
}

describe('Radar2 object hierarchy migration', () => {
    it('uses the existing presence child without changing its ID, value or customized name', async () => {
        const { hierarchy, objects, states, state, deletions } = fixture();
        state(
            'Phone',
            true,
            { 'history.0': { enabled: true }, 'sql.0': { enabled: true } },
            { radar2: { type: 'BT' } },
        );
        state('Phone._here', false, { 'history.0': { enabled: false } }, {}, 'My presence');
        state('Phone._lastHere', '2026-01-01@01:02:03');
        state('Phone._nHere', 3);
        state('Phone._whatHere', 'BT');
        const oldChild = structuredClone(states.get('Phone._here'));
        const plan = deviceParents('Phone', 'BT', 'My phone')[0];
        await hierarchy.ensureParent(plan);
        assert.equal(objects.get('Phone').type, 'channel');
        assert.equal(objects.get('Phone').common.name, 'My phone');
        assert.equal(objects.get('Phone').native.radar2.type, 'BT');
        assert.equal(objects.get('Phone._here').common.name, 'My presence');
        assert.deepEqual(states.get('Phone._here'), oldChild);
        assert.deepEqual(objects.get('Phone._here').common.custom, {
            'history.0': { enabled: false },
            'sql.0': { enabled: true },
        });
        assert.deepEqual(objects.get('Phone').native.radar2HierarchyMigration.previousCommon.custom, {
            'history.0': { enabled: true },
            'sql.0': { enabled: true },
        });
        assert.equal(objects.get('Phone._lastHere').type, 'state');
        assert.equal(states.get('Phone._nHere').val, 3);
        assert.equal(states.get('Phone._whatHere').val, 'BT');
        assert.deepEqual(deletions, ['Phone']);
        assert.equal(states.has('Phone'), false);
        await hierarchy.ensureParent(plan);
        assert.deepEqual(deletions, ['Phone'], 'idempotent restart');
    });

    it('migrates the other parent values while preserving all former leaf IDs', async () => {
        const { hierarchy, objects, states, state, deletions } = fixture();
        state('_ExternalNetwork', '203.0.113.1');
        state('_ExternalNetwork.lastChanged', '2026-01-01@01:02:03');
        state('_uIPs', '[ 192.0.2.1 ]');
        state('_uIPs.example-192-0-2-1', 'legacy details');
        state('_uBTs', '["00:00:00:00:00:01"]');
        state('_uBTs.example-BT', 'legacy details');
        state('ECB-rates', '2026-01-01', {}, { radar2: { type: 'ECB' } });
        state('ECB-rates.USD', 1.2);
        state('HP-printer', '2026-01-01@01:02:03', {}, { radar2: { type: 'printer' } });
        state('HP-printer.ink', 'K');
        state('HP-printer.ink.K', '5%');
        const children = [...states.keys()].filter(
            (id) => !['_ExternalNetwork', '_uIPs', '_uBTs', 'ECB-rates', 'HP-printer', 'HP-printer.ink'].includes(id),
        );
        const before = children.map((id) => [id, structuredClone(states.get(id))]);
        await hierarchy.repairExisting();
        for (const [id, old] of before) {
            assert.deepEqual(states.get(id), old);
            assert.equal(objects.get(id).type, 'state');
        }
        const migrated = {
            '_ExternalNetwork.ip': '203.0.113.1',
            '_uIPs.list': '[ 192.0.2.1 ]',
            '_uBTs.list': '["00:00:00:00:00:01"]',
            'ECB-rates.date': '2026-01-01',
            'HP-printer.lastUpdate': '2026-01-01@01:02:03',
            'HP-printer.ink.summary': 'K',
        };
        for (const [id, value] of Object.entries(migrated)) assert.equal(states.get(id).val, value);
        for (const parent of deletions) assert.equal(objects.get(parent).type, 'channel');
        assert.equal(deletions.length, 6);
        for (const [id, obj] of objects)
            if (obj.type === 'state') assert.ok(![...objects.keys()].some((other) => other.startsWith(`${id}.`)), id);
    });

    it('recovers when copying the legacy value fails after the channel conversion', async () => {
        const { hierarchy, adapter, objects, states, state, deletions } = fixture();
        state('_ExternalNetwork', '203.0.113.1');
        const plan = FIXED_PARENTS[0];
        const write = adapter.setStateAsync;
        adapter.setStateAsync = async () => {
            throw new Error('simulated write failure');
        };
        await assert.rejects(hierarchy.ensureParent(plan), /simulated write failure/);
        assert.equal(states.get('_ExternalNetwork').val, '203.0.113.1');
        assert.deepEqual(deletions, []);
        assert.equal(objects.get('_ExternalNetwork').native.radar2HierarchyMigration.complete, false);
        adapter.setStateAsync = write;
        await hierarchy.ensureParent(plan);
        assert.equal(states.get('_ExternalNetwork.ip').val, '203.0.113.1');
        assert.equal(objects.get('_ExternalNetwork').native.radar2HierarchyMigration.complete, true);
        assert.deepEqual(deletions, ['_ExternalNetwork']);
    });

    it('refuses to mutate a protected or incompatible legacy state', async () => {
        const { hierarchy, objects, states, state, deletions } = fixture();
        state('Phone', true);
        objects.get('Phone').common.dontDelete = true;
        const plan = deviceParents('Phone', 'BT', 'Phone')[0];
        await assert.rejects(hierarchy.ensureParent(plan), /protected/);
        assert.equal(objects.get('Phone').type, 'state');
        assert.equal(states.get('Phone').val, true);
        delete objects.get('Phone').common.dontDelete;
        objects.set('Phone._here', { type: 'channel', common: { name: 'Conflicting object' }, native: {} });
        await assert.rejects(hierarchy.ensureParent(plan), /not a state/);
        assert.deepEqual(deletions, []);
    });

    it('protects the migration backup and new child using the previous object and state ACLs', async () => {
        const { hierarchy, objects, states, state } = fixture();
        state('_ExternalNetwork', '203.0.113.1', { 'history.0': { enabled: true } });
        const acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 0x644,
            state: 0x600,
        };
        objects.get('_ExternalNetwork').acl = acl;
        await hierarchy.ensureParent(FIXED_PARENTS[0]);
        assert.deepEqual(objects.get('_ExternalNetwork').acl, {
            owner: acl.owner,
            ownerGroup: acl.ownerGroup,
            object: 0x600,
        });
        assert.deepEqual(objects.get('_ExternalNetwork.ip').acl, acl);
        assert.deepEqual(objects.get('_ExternalNetwork.ip').common.custom, { 'history.0': { enabled: true } });
        assert.equal(states.get('_ExternalNetwork.ip').val, '203.0.113.1');
    });

    it('restores a null placeholder only when its ACL is no broader than the legacy state', async () => {
        const { hierarchy, objects, states, state, warnings } = fixture();
        const acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 0x640,
            state: 0x600,
        };
        state('Private', true, { 'history.0': { enabled: true } });
        state('Private._here', null);
        objects.get('Private._here').common.type = 'boolean';
        objects.get('Private').acl = acl;
        objects.get('Private._here').acl = { ...acl, object: 0x644, state: 0x644 };
        await hierarchy.ensureParent(deviceParents('Private', 'BT', 'Private')[0]);
        assert.equal(states.get('Private._here').val, null);
        assert.deepEqual(objects.get('Private._here').common.custom, {});
        assert.equal(objects.get('Private').native.radar2HierarchyMigration.previousState.val, true);
        assert.equal(objects.get('Private').acl.object, 0x600);
        assert.ok(warnings.some((warning) => warning.includes('less restricted state')));
        state('SameAcl', false);
        state('SameAcl._here', null);
        objects.get('SameAcl._here').common.type = 'boolean';
        objects.get('SameAcl').acl = acl;
        objects.get('SameAcl._here').acl = acl;
        await hierarchy.ensureParent(deviceParents('SameAcl', 'BT', 'Same ACL')[0]);
        assert.equal(states.get('SameAcl._here').val, false);
        assert.deepEqual(objects.get('SameAcl._here').acl, acl);
    });

    it('leaves unrelated objects and user-customized names alone; names recognizable old leaves', async () => {
        const { hierarchy, objects, states, state, warnings } = fixture();
        state('CustomRoot', false, {}, {}, 'Custom state');
        state('CustomRoot.Child', 2);
        state('Retired', true);
        state('Retired._lastHere', 'legacy');
        state('Retired._here', true);
        state('Protected', false, {}, { radar2: { type: 'BT' } });
        objects.get('Protected').common.dontDelete = true;
        state('Protected._here', false);
        state('_nHere', 1, {}, {}, 'My count');
        state('info.connection', true, {}, {}, 'If connected to Meross Cloud');
        await hierarchy.repairExisting();
        assert.equal(objects.get('CustomRoot').type, 'state');
        assert.equal(states.get('CustomRoot.Child').val, 2);
        assert.equal(objects.get('Retired').type, 'channel');
        assert.equal(objects.get('Protected').type, 'state');
        assert.ok(warnings.some((warning) => warning.includes('Protected') && warning.includes('requires attention')));
        assert.deepEqual(objects.get('Retired._here').common.name, { en: 'Present', de: 'Anwesend' });
        assert.equal(objects.get('_nHere').common.name, 'My count');
        assert.deepEqual(objects.get('info.connection').common.name, {
            en: 'Adapter connected',
            de: 'Adapter verbunden',
        });
    });

    it('gives all actual leaf families meaningful names without changing historic IDs or formats', () => {
        for (const id of [
            'info.connection',
            '_allHere',
            '_isHere',
            '_notHere',
            '_nHere',
            '_UWZ',
            '_UWZ0',
            '_ExternalNetwork.ip',
            '_ExternalNetwork.lastChanged',
            '_uIPs.list',
            '_uIPs.example',
            '_uBTs.list',
            '_uBTs.example',
            'Phone._here',
            'Phone._lastHere',
            'Phone._nHere',
            'Phone._whatHere',
            'ECB-foo.date',
            'ECB-foo.USD',
            'HP-foo.lastUpdate',
            'HP-foo.ink.K',
            'HP-foo.ink.summary',
        ]) {
            const def = stateDefinition(id);
            assert.ok(def, id);
            assert.ok(def.name.en && def.name.de, id);
            assert.notEqual(def.name.en, id);
            assert.equal(def.read, true);
            assert.equal(def.write, false);
        }
        assert.equal(stateDefinition('_ExternalNetwork.lastChanged').type, 'mixed');
        assert.equal(stateDefinition('Phone._here').type, 'boolean');
        assert.equal(stateDefinition('ECB-foo.USD').type, 'number');
        assert.equal(isDefaultName('radar2.0.Phone._here', 'Phone._here', 'radar2.0'), true);
        assert.equal(isDefaultName('My presence', 'Phone._here', 'radar2.0'), false);
    });
});
