'use strict';

const assert = require('node:assert/strict');
const {
    ObjectHierarchy,
    FIXED_PARENTS,
    deviceParents,
    stateDefinition,
    isDefaultName,
    ensureCurrencyRateUnit,
    currencyRateUnit,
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
        getObjectListAsync: async ({ startkey, endkey, limit }) => ({
            rows: [...objects.keys()]
                .map(full)
                .filter((id) => id >= startkey && id <= endkey)
                .sort()
                .slice(0, limit)
                .map((id) => ({ id })),
        }),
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

    it('refuses incompatible replacement states before any parent conversion or rename', async () => {
        const cases = [
            [
                'wrong type',
                (object) => {
                    object.common.type = 'number';
                },
            ],
            [
                'alias',
                (object) => {
                    object.common.alias = { id: 'foreign.0.state' };
                },
            ],
            [
                'nonEdit',
                (object) => {
                    object.nonEdit = { passHash: 'protected' };
                },
            ],
            [
                'dontDelete',
                (object) => {
                    object.common.dontDelete = true;
                },
            ],
            [
                'writable',
                (object) => {
                    object.common.write = true;
                },
            ],
            [
                'unreadable',
                (object) => {
                    object.common.read = false;
                },
            ],
            [
                'incompatible role',
                (object) => {
                    object.common.role = 'switch';
                },
            ],
            [
                'wrong stored value',
                (_object, f) => {
                    f.states.get('Phone._here').val = 'wrong';
                },
            ],
            [
                'existing descendants',
                (_object, f) => {
                    f.state('Phone._here.龘', 9);
                },
            ],
        ];
        for (const [description, configure] of cases) {
            for (const alreadyMigrated of [false, true]) {
                const f = fixture();
                f.state('Phone', true, {}, { radar2: { type: 'BT' } });
                f.state('Phone._here', false);
                if (alreadyMigrated) {
                    const parent = f.objects.get('Phone');
                    parent.type = 'channel';
                    parent.common = { name: 'Phone' };
                    f.states.delete('Phone');
                }
                configure(f.objects.get('Phone._here'), f);
                const before = structuredClone([f.objects, f.states]);
                const plan = deviceParents('Phone', 'BT', 'Phone')[0];
                await assert.rejects(f.hierarchy.ensureParent(plan), /Cannot use Phone\._here/, description);
                assert.deepEqual([f.objects, f.states], before, description);
                assert.deepEqual(f.deletions, [], description);
                // Even the background repair must not rename a replacement that was rejected.
                await f.hierarchy.repairExisting();
                assert.deepEqual([f.objects, f.states], before, description);
                assert.deepEqual(f.deletions, [], description);
            }
        }
    });

    it('requires a new replacement target to have compatible role as well as type', async () => {
        const f = fixture();
        f.state('_ExternalNetwork', '198.51.100.1');
        f.state('_ExternalNetwork.ip', '203.0.113.1');
        const before = structuredClone([f.objects, f.states]);
        await assert.rejects(f.hierarchy.ensureParent(FIXED_PARENTS[0]), /incompatible state metadata/);
        assert.deepEqual([f.objects, f.states], before);
        f.objects.get('_ExternalNetwork.ip').common.role = 'text';
        await f.hierarchy.ensureParent(FIXED_PARENTS[0]);
        assert.equal(f.states.get('_ExternalNetwork.ip').val, '203.0.113.1');
        assert.equal(f.objects.get('_ExternalNetwork').type, 'channel');
    });

    it('refuses a legacy value that cannot be represented by the replacement state type', async () => {
        const f = fixture();
        f.state('_ExternalNetwork', 12345);
        const before = structuredClone([f.objects, f.states]);
        await assert.rejects(f.hierarchy.ensureParent(FIXED_PARENTS[0]), /former value does not match/);
        assert.deepEqual([f.objects, f.states], before);
        assert.deepEqual(f.deletions, []);
    });

    it('stops issuing mutations after abort and can resume the saved migration on restart', async () => {
        const f = fixture();
        f.state('_ExternalNetwork', '203.0.113.1');
        const controller = new AbortController();
        const write = f.adapter.setObjectAsync;
        f.adapter.setObjectAsync = async (id, object) => {
            await write(id, object);
            if (id === '_ExternalNetwork') controller.abort();
        };
        await assert.rejects(new ObjectHierarchy(f.adapter, controller.signal).ensureParent(FIXED_PARENTS[0]), {
            name: 'AbortError',
        });
        assert.equal(f.objects.get('_ExternalNetwork').native.radar2HierarchyMigration.complete, false);
        assert.equal(f.states.get('_ExternalNetwork').val, '203.0.113.1');
        assert.equal(f.objects.has('_ExternalNetwork.ip'), false);
        assert.deepEqual(f.deletions, []);
        f.adapter.setObjectAsync = write;
        await new ObjectHierarchy(f.adapter).ensureParent(FIXED_PARENTS[0]);
        assert.equal(f.states.get('_ExternalNetwork.ip').val, '203.0.113.1');
        assert.equal(f.objects.get('_ExternalNetwork').native.radar2HierarchyMigration.complete, true);
    });

    it('rejects a missing target ID that already has child objects', async () => {
        const f = fixture();
        f.state('_ExternalNetwork', '203.0.113.1');
        f.state('_ExternalNetwork.ip.existing', 42);
        const before = structuredClone([f.objects, f.states]);
        await assert.rejects(f.hierarchy.ensureParent(FIXED_PARENTS[0]), /child objects/);
        assert.deepEqual([f.objects, f.states], before);
        assert.deepEqual(f.deletions, []);
    });

    it('does not copy private data into a target created concurrently instead of setObjectNotExists', async () => {
        for (const kind of ['broader ACL', 'alias', 'child']) {
            const f = fixture();
            const parent = '_ExternalNetwork';
            const target = parent + '.ip';
            const acl = {
                owner: 'system.user.admin',
                ownerGroup: 'system.group.administrator',
                object: 0x600,
                state: 0x600,
            };
            f.state(parent, '203.0.113.1', { 'history.0': { enabled: true } });
            f.objects.get(parent).acl = acl;
            const create = f.adapter.setObjectNotExistsAsync;
            f.adapter.setObjectNotExistsAsync = async (id, object) => {
                if (id !== target) return create(id, object);
                // Simulate another writer winning the database create race.
                f.state(target, null);
                const concurrent = f.objects.get(target);
                concurrent.common.type = 'string';
                concurrent.common.role = 'text';
                concurrent.acl = kind === 'broader ACL' ? { ...acl, object: 0x644, state: 0x644 } : acl;
                if (kind === 'alias') concurrent.common.alias = { id: 'foreign.0.state' };
                if (kind === 'child') f.state(target + '.existing', 42);
                await create(id, object); // no-op because the target now exists
            };
            await assert.rejects(
                f.hierarchy.ensureParent(FIXED_PARENTS[0]),
                /unsafe or changed ACL|protected or alias|child objects/,
            );
            assert.equal(f.states.get(parent).val, '203.0.113.1');
            assert.equal(f.states.get(target).val, null);
            assert.deepEqual(f.objects.get(target).common.custom, {});
            assert.equal(f.objects.get(parent).native.radar2HierarchyMigration.complete, false);
            assert.deepEqual(f.deletions, []);
        }
    });

    it('rechecks ACL before restoring a value even if the previous custom write succeeded', async () => {
        const f = fixture();
        const acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 0x600,
            state: 0x600,
        };
        f.state('Private', true, { 'history.0': { enabled: true } });
        f.state('Private._here', null);
        f.objects.get('Private._here').common.type = 'boolean';
        f.objects.get('Private').acl = acl;
        f.objects.get('Private._here').acl = acl;
        const extend = f.adapter.extendObjectAsync;
        f.adapter.extendObjectAsync = async (id, patch) => {
            await extend(id, patch);
            if (id === 'Private._here') f.objects.get(id).acl = { ...acl, object: 0x644, state: 0x644 };
        };
        await assert.rejects(
            f.hierarchy.ensureParent(deviceParents('Private', 'BT', 'Private')[0]),
            /unsafe or changed ACL/,
        );
        assert.equal(f.states.get('Private._here').val, null);
        assert.equal(f.states.get('Private').val, true);
        assert.equal(f.objects.get('Private').native.radar2HierarchyMigration.complete, false);
        assert.deepEqual(f.deletions, []);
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

    it('repairs migrated parents rewritten as legacy states while preserving their existing child states', async () => {
        const { hierarchy, objects, states, state, deletions } = fixture();
        const acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 1636,
            state: 1636,
        };
        state('Phone', true, {}, { radar2: { type: 'BT' } });
        state('Phone._here', false, {}, {}, 'My presence');
        state('_uIPs', '["192.0.2.1"]');
        state('_uBTs', '[]');
        const parents = ['Phone', '_uIPs', '_uBTs'];
        for (const id of parents) objects.get(id).acl = acl;
        await hierarchy.repairExisting();

        const children = ['Phone._here', '_uIPs.list', '_uBTs.list'];
        const before = children.map((id) => structuredClone([objects.get(id), states.get(id)]));
        for (const id of parents) {
            const parent = objects.get(id);
            parent.type = 'state';
            parent.common = parent.native.radar2HierarchyMigration.previousCommon;
            assert.equal(parent.acl.state, undefined);
        }
        await hierarchy.repairExisting();

        for (const id of parents) {
            const parent = objects.get(id);
            assert.equal(parent.type, 'channel');
            assert.equal(parent.acl.state, undefined);
            assert.equal(parent.native.radar2HierarchyMigration.complete, true);
            assert.deepEqual(parent.native.radar2HierarchyMigration.previousAcl, acl);
        }
        assert.deepEqual(children.map((id) => [objects.get(id), states.get(id)]), before);
        assert.equal(objects.get('Phone').native.radar2HierarchyMigration.previousState.val, true);
        await hierarchy.repairExisting();
        assert.equal(deletions.length, parents.length * 2, 'idempotent restart');
    });

    it('keeps the restricted object permissions when a recovered migration recreates its replacement', async () => {
        const { hierarchy, objects, states, state } = fixture();
        const [plan] = FIXED_PARENTS;
        state(plan.id, '203.0.113.1', { 'history.0': { enabled: true }, 'sql.0': { enabled: true } });
        objects.get(plan.id).acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 0x644,
            state: 0x600,
        };
        await hierarchy.ensureParent(plan);
        const parent = objects.get(plan.id);
        parent.type = 'state';
        parent.common = {
            ...parent.native.radar2HierarchyMigration.previousCommon,
            custom: { 'history.0': { enabled: false } },
        };
        objects.delete(plan.target);
        states.delete(plan.target);
        await hierarchy.ensureParent(plan);
        assert.equal(objects.get(plan.id).acl.object, 0x600);
        assert.deepEqual(objects.get(plan.target).acl, { ...parent.acl, state: 0x600 });
        assert.deepEqual(objects.get(plan.target).common.custom, {
            'history.0': { enabled: false },
            'sql.0': { enabled: true },
        });
        assert.equal(states.get(plan.target).val, '203.0.113.1');
    });

    it('does not repopulate cleared values or removed custom settings when repairing a completed migration', async () => {
        const { adapter, hierarchy, objects, states, state } = fixture();
        const [plan] = FIXED_PARENTS;
        const settings = { 'history.0': { enabled: true } };
        state(plan.id, '203.0.113.1', settings);
        objects.get(plan.id).acl = {
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
            object: 1636,
            state: 1636,
        };
        await hierarchy.ensureParent(plan);
        const parent = objects.get(plan.id);
        parent.type = 'state';
        parent.common = { ...parent.native.radar2HierarchyMigration.previousCommon, custom: {} };
        delete objects.get(plan.target).common.custom;
        states.delete(plan.target);
        const target = structuredClone(objects.get(plan.target));

        const deleteState = adapter.delStateAsync;
        adapter.delStateAsync = async () => {
            throw new Error('simulated interruption');
        };
        await assert.rejects(hierarchy.ensureParent(plan), /simulated interruption/);
        assert.equal(objects.get(plan.id).native.radar2HierarchyMigration.complete, false);
        adapter.delStateAsync = deleteState;
        await hierarchy.ensureParent(plan);

        assert.deepEqual(objects.get(plan.target), target);
        assert.equal(states.has(plan.target), false);
        const record = objects.get(plan.id).native.radar2HierarchyMigration;
        assert.deepEqual(record.previousCommon.custom, settings);
        assert.equal(record.previousState.val, '203.0.113.1');
        assert.equal(record.complete, true);
    });

    it('still rejects missing or invalid state permissions without a matching migration record', async () => {
        for (const change of [
            (parent) => delete parent.native.radar2HierarchyMigration,
            (parent) => (parent.native.radar2HierarchyMigration.target = 'Phone.custom'),
            (parent) => (parent.acl.owner = 'system.user.other'),
            (parent) => (parent.acl.ownerGroup = 'system.group.other'),
            (parent) => (parent.acl.object = 0x600),
            (parent) => (parent.acl.state = '1636'),
            (parent) => (parent.native.radar2HierarchyMigration.previousAcl.state = -1),
        ]) {
            const { hierarchy, objects, states, state, deletions } = fixture();
            state('Phone', true);
            const parent = objects.get('Phone');
            const previousAcl = {
                owner: 'system.user.admin',
                ownerGroup: 'system.group.administrator',
                object: 1636,
                state: 1636,
            };
            const { state: _statePermission, ...channelAcl } = previousAcl;
            parent.acl = channelAcl;
            parent.native.radar2HierarchyMigration = {
                version: 1,
                target: 'Phone._here',
                previousCommon: structuredClone(parent.common),
                previousState: structuredClone(states.get('Phone')),
                previousAcl,
                complete: true,
            };
            change(parent);
            const before = structuredClone([objects, states]);
            await assert.rejects(hierarchy.ensureParent(deviceParents('Phone', 'BT', 'Phone')[0]), /invalid ACL/);
            assert.deepEqual([objects, states], before);
            assert.deepEqual(deletions, []);
        }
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
        assert.deepEqual(objects.get('Retired._here').common.name, stateDefinition('Retired._here').name);
        assert.equal(objects.get('_nHere').common.name, 'My count');
        assert.deepEqual(objects.get('info.connection').common.name, stateDefinition('info.connection').name);
    });

    it('expands former generated EN/DE labels but preserves user translations', async () => {
        const f = fixture();
        f.state('_nHere', 3, {}, {}, { en: 'Number of present devices', de: 'Anzahl anwesender Geräte' });
        f.state('_notHere', 'foo', {}, {}, { en: 'My personal list', de: 'Abwesende Geräte' });
        await f.hierarchy.repairExisting();
        assert.deepEqual(f.objects.get('_nHere').common.name, stateDefinition('_nHere').name);
        assert.deepEqual(f.objects.get('_notHere').common.name, { en: 'My personal list', de: 'Abwesende Geräte' });
    });

    it('migrates devices whose trailing dash is removed from the configured name', async () => {
        const { hierarchy, objects, states, state } = fixture();
        state('ECB', '2026-01-01', {}, { radar2: { type: 'ECB', name: 'ECB-' } });
        state('ECB.USD', 1.2);
        state('HP', '2026-01-01', {}, { radar2: { type: 'printer', name: 'HP-' } });
        state('HP.ink', 'K');
        state('HP.ink.K', '5%');
        await hierarchy.repairExisting();
        assert.equal(objects.get('ECB').type, 'channel');
        assert.equal(states.get('ECB.date').val, '2026-01-01');
        assert.equal(states.get('ECB.USD').val, 1.2);
        assert.equal(objects.get('HP').type, 'channel');
        assert.equal(states.get('HP.lastUpdate').val, '2026-01-01');
        assert.equal(objects.get('HP.ink').type, 'channel');
        assert.equal(states.get('HP.ink.summary').val, 'K');
        assert.equal(states.get('HP.ink.K').val, '5%');
    });

    it('adds ISO units to legitimate existing ECB rates without altering values, roles, custom names or history', async () => {
        const { hierarchy, objects, states, state, adapter } = fixture();
        state('ECB', '2026-01-01', {}, { radar2: { type: 'ECB', name: 'ECB-' } });
        state('ECB.USD', 1.2, { 'history.0': { enabled: true } }, {}, 'My USD rate');
        objects.get('ECB.USD').common.role = 'value.currency';
        state('ECB.CHF', 0.9);
        objects.get('ECB.CHF').common.unit = 'custom CHF';
        state('ECB.GBP', 0.8);
        objects.get('ECB.GBP').common.dontDelete = true;
        state('ECB.JPY', 150);
        objects.get('ECB.JPY').common.alias = { id: 'foreign.0.state' };
        state('ECB.CAD', 'manual');
        state('ECB.AUD', 1.4);
        objects.get('ECB.AUD').nonEdit = { passHash: 'protected' };
        state('ECB.NOK', 11);
        state('ECB.NOK.child', 5);
        state('Phone.USD', 1.2);
        state('ECB-unrelated.USD', 1.2);
        const old = structuredClone(states.get('ECB.USD'));
        await hierarchy.repairExisting();
        assert.equal(objects.get('ECB.USD').common.unit, 'USD');
        assert.equal(objects.get('ECB.USD').common.name, 'My USD rate');
        assert.equal(objects.get('ECB.USD').common.role, 'value.currency');
        assert.deepEqual(objects.get('ECB.USD').common.custom, { 'history.0': { enabled: true } });
        assert.deepEqual(states.get('ECB.USD'), old);
        assert.equal(objects.get('ECB.CHF').common.unit, 'custom CHF');
        for (const id of [
            'ECB.GBP',
            'ECB.JPY',
            'ECB.CAD',
            'ECB.AUD',
            'ECB.NOK',
            'Phone.USD',
            'ECB-unrelated.USD',
            'ECB.date',
        ]) {
            assert.equal(objects.get(id).common.unit, undefined, id);
        }
        // Re-running the same helper during the ordinary scan fills missing units only.
        delete objects.get('ECB.USD').common.unit;
        assert.equal(await ensureCurrencyRateUnit(adapter, 'ECB.USD'), true);
        assert.equal(objects.get('ECB.USD').common.unit, 'USD');
        assert.equal(await ensureCurrencyRateUnit(adapter, 'ECB.CHF'), true);
        assert.equal(objects.get('ECB.CHF').common.unit, 'custom CHF');
        assert.equal(await ensureCurrencyRateUnit(adapter, 'ECB.GBP'), false);
        assert.equal(await ensureCurrencyRateUnit(adapter, 'Phone.USD'), false);
    });
    it('defines the target currency as the unit for new ECB rates only', () => {
        for (const code of ['USD', 'CHF', 'GBP', 'JPY']) {
            assert.equal(currencyRateUnit(`ECB.${code}`), code);
            assert.equal(stateDefinition(`ECB-Rates.${code}`).unit, code);
            assert.equal(stateDefinition(`ECB-Rates.${code}`).role, 'value');
        }
        for (const id of ['ECB.date', 'ECB-Rates.date', 'Phone.USD', 'HP.ink.K']) {
            assert.equal(currencyRateUnit(id), undefined);
            assert.equal(stateDefinition(id)?.unit, undefined);
        }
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
            'ECB.date',
            'ECB.USD',
            'HP.lastUpdate',
            'HP.ink.K',
            'HP.ink.summary',
            'ECB-foo.date',
            'ECB-foo.USD',
            'HP-foo.lastUpdate',
            'HP-foo.ink.K',
            'HP-foo.ink.summary',
        ]) {
            const def = stateDefinition(id);
            assert.ok(def, id);
            assert.deepEqual(Object.keys(def.name).sort(), [
                'de',
                'en',
                'es',
                'fr',
                'it',
                'nl',
                'pl',
                'pt',
                'ru',
                'uk',
                'zh-cn',
            ]);
            assert.ok(
                Object.values(def.name).every((value) => typeof value === 'string' && value.trim()),
                id,
            );
            assert.notEqual(def.name.en, id);
            assert.equal(def.read, true);
            assert.equal(def.write, false);
        }
        for (const plan of [...FIXED_PARENTS, ...deviceParents('HP-Test', 'printer', 'Printer').slice(1)]) {
            assert.equal(Object.keys(plan.name).length, 11);
        }
        assert.equal(stateDefinition('_ExternalNetwork.lastChanged').type, 'mixed');
        assert.equal(stateDefinition('Phone._here').type, 'boolean');
        assert.equal(stateDefinition('ECB-foo.USD').type, 'number');
        assert.equal(isDefaultName('radar2.0.Phone._here', 'Phone._here', 'radar2.0'), true);
        assert.equal(isDefaultName('My presence', 'Phone._here', 'radar2.0'), false);
    });
});
