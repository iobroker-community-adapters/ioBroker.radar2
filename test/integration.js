const path = require('path');
const assert = require('node:assert/strict');
const { tests } = require('@iobroker/testing');

// Run integration tests - See https://github.com/ioBroker/testing for a detailed explanation and further options
tests.integration(path.join(__dirname, '..'), {
    // Leave the testing library's default in CI; opt in to a released controller for local compatibility tests.
    controllerVersion: process.env.RADAR2_TEST_CONTROLLER_VERSION || undefined,
    defineAdditionalTests({ suite }) {
        suite('Upgrade the legacy parent states in a real controller', (getHarness) => {
            it('converts only the invalid parents and retains legacy child states and data', async function () {
                this.timeout(60000);
                const harness = getHarness();
                // Only a disabled synthetic BLE fixture; no real devices, native scan, printer, weather or external-IP services.
                const fixtureInstance = await harness.getAdapterConfig('radar2');
                fixtureInstance.native = {
                    ...fixtureInstance.native,
                    devices: [
                        { name: 'Test-disabled', ip: [], macs: [], bluetooth: ['!02:00:00:00:00:02'], enabled: 0 },
                    ],
                    knownIPs: [],
                    knownBTs: [],
                    external: '0',
                    delayuwz: '0',
                    suIP: false,
                    suBT: false,
                    hcionly: true,
                    blegateway: '',
                    debug: false,
                };
                // Replace, rather than deep-merge, the test fixture's device array.
                await harness.objects.setObjectAsync(fixtureInstance._id, fixtureInstance);
                const instance = await harness.getAdapterConfig('radar2');
                assert.equal(instance.native.devices.length, 1);
                const observations = [
                    ['radar2.0.Retired', true, { radar2: { type: 'BT', name: 'Retired' } }],
                    ['radar2.0.Retired._here', true, {}],
                    ['radar2.0.Retired._lastHere', '2026-01-01@01:02:03', {}],
                    ['radar2.0._ExternalNetwork', '203.0.113.1', {}],
                    ['radar2.0._ExternalNetwork.lastChanged', '2026-01-01@01:02:03', {}],
                    ['radar2.0.ECB', '2026-01-01', { radar2: { type: 'ECB', name: 'ECB-' } }],
                    ['radar2.0.ECB.USD', 1.2, {}],
                    ['radar2.0.HP-Test', '2026-01-01@01:02:03', { radar2: { type: 'printer', name: 'HP-Test' } }],
                    ['radar2.0.HP-Test.ink', 'K', {}],
                    ['radar2.0.HP-Test.ink.K', '5%', {}],
                ];
                for (const [id, value, native] of observations) {
                    // Recreate the objects as a pre-2.5.0 installation stored them in its database.
                    await harness.objects.setObjectAsync(id, {
                        _id: id,
                        type: 'state',
                        common: {
                            name: id.slice('radar2.0.'.length),
                            type: typeof value,
                            role: 'value',
                            read: true,
                            write: false,
                        },
                        native,
                        ...(id === 'radar2.0._ExternalNetwork'
                            ? {
                                  acl: {
                                      owner: 'system.user.admin',
                                      ownerGroup: 'system.group.administrator',
                                      object: 0x644,
                                      state: 0x600,
                                  },
                              }
                            : {}),
                    });
                    await harness.states.setStateAsync(id, { val: value, ack: true });
                }
                // A proven obsolete channel from a previously configured device must be removed.
                for (const [id, type, native] of [
                    ['Deleted', 'channel', { radar2: { id: 'Deleted', name: 'Deleted', type: 'IP' } }],
                    ['Deleted._here', 'state', {}],
                    ['Deleted._lastHere', 'state', {}],
                ]) {
                    const full = `radar2.0.${id}`;
                    await harness.objects.setObjectAsync(full, {
                        _id: full,
                        from: 'system.adapter.radar2.0',
                        type,
                        native,
                        common: {
                            name: id,
                            ...(type === 'state'
                                ? {
                                      type: id.endsWith('._here') ? 'boolean' : 'string',
                                      role: 'value',
                                      read: true,
                                      write: false,
                                  }
                                : {}),
                        },
                    });
                    if (type === 'state')
                        await harness.states.setStateAsync(full, {
                            val: id.endsWith('._here') ? true : '2026-01-01',
                            ack: true,
                        });
                }
                await harness.startAdapterAndWait(false, { DEBUG: 'testing:radar2' });
                const parents = ['Retired', '_ExternalNetwork', 'ECB', 'HP-Test', 'HP-Test.ink'];
                const deadline = Date.now() + 30000;
                let ready = false;
                do {
                    const migrated = await Promise.all(
                        parents.map((id) => harness.objects.getObjectAsync(`radar2.0.${id}`)),
                    );
                    ready =
                        migrated.every(
                            (object) =>
                                object?.type === 'channel' &&
                                object.native?.radar2HierarchyMigration?.complete === true,
                        ) && harness.hasLog('Adapter initialization finished!');
                    if (!ready) await new Promise((resolve) => setTimeout(resolve, 200));
                } while (!ready && Date.now() < deadline);
                assert.ok(
                    ready,
                    `Legacy migration did not complete. ${harness
                        .getLogs('error')
                        .map((log) => log.message)
                        .join('; ')}`,
                );
                for (const id of parents) assert.ok((await harness.states.getStateAsync(`radar2.0.${id}`)) == null, id);
                assert.equal((await harness.objects.getObjectAsync('radar2.0._ExternalNetwork')).acl.object, 0x600);
                assert.equal((await harness.objects.getObjectAsync('radar2.0._ExternalNetwork.ip')).acl.state, 0x600);
                assert.equal((await harness.objects.getObjectAsync('radar2.0._uIPs')).type, 'channel');
                assert.equal((await harness.objects.getObjectAsync('radar2.0._uBTs')).type, 'channel');
                assert.equal((await harness.states.getStateAsync('radar2.0._uBTs.list')).val, '[]');
                assert.equal((await harness.states.getStateAsync('radar2.0.ECB.date')).val, '2026-01-01');
                assert.equal((await harness.states.getStateAsync('radar2.0.ECB.USD')).val, 1.2);
                for (const id of ['Deleted', 'Deleted._here', 'Deleted._lastHere']) {
                    assert.equal(await harness.objects.getObjectAsync(`radar2.0.${id}`), null, id);
                    assert.ok((await harness.states.getStateAsync(`radar2.0.${id}`)) == null, id);
                }
                assert.equal((await harness.objects.getObjectAsync('radar2.0.Test-disabled'))?.type, 'channel');
                assert.ok(harness.isAdapterRunning());
                assert.equal(harness.getLogs('error').length, 0);
                for (const [id, value] of [
                    ['Retired._here', true],
                    ['Retired._lastHere', '2026-01-01@01:02:03'],
                    ['_ExternalNetwork.ip', '203.0.113.1'],
                    ['_ExternalNetwork.lastChanged', '2026-01-01@01:02:03'],
                    ['HP-Test.lastUpdate', '2026-01-01@01:02:03'],
                    ['HP-Test.ink.summary', 'K'],
                    ['HP-Test.ink.K', '5%'],
                ]) {
                    assert.equal((await harness.objects.getObjectAsync(`radar2.0.${id}`))?.type, 'state', id);
                    assert.equal((await harness.states.getStateAsync(`radar2.0.${id}`))?.val, value, id);
                }
            });
        });
    },
});
