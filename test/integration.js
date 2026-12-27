const path = require('path');
const assert = require('node:assert/strict');
const { tests } = require('@iobroker/testing');

// Run integration tests - See https://github.com/ioBroker/testing for a detailed explanation and further options
tests.integration(path.join(__dirname, '..'), {
    // Leave the testing library's default in CI; opt in to a released controller for local compatibility tests.
    controllerVersion: process.env.RADAR2_TEST_CONTROLLER_VERSION || undefined,
    defineAdditionalTests({ suite }) {
        suite('Empty configuration discovery-only mode', (getHarness) => {
            it('stays alive without starting a periodic scan', async function () {
                this.timeout(60000);
                const harness = getHarness();
                const instance = await harness.getAdapterConfig('radar2');
                instance.native = {...instance.native, devices: [], knownIPs: [], knownBTs: [], external: '0', delayuwz: '0', hcionly: true, blegateway: ''};
                await harness.objects.setObjectAsync(instance._id, instance);
                await harness.startAdapterAndWait(false, {DEBUG: 'testing:radar2'});
                const deadline = Date.now() + 15000;
                while (!harness.hasLog('Discovery-only mode ready; no scheduled scans.') && Date.now() < deadline) {
                    await new Promise(resolve => setTimeout(resolve, 200));
                }
                assert.ok(harness.hasLog('Discovery-only mode ready; no scheduled scans.'));
                assert.ok(harness.isAdapterRunning());
                assert.equal(harness.hasLog('first scan took'), false);
                assert.equal(harness.getLogs('error').length, 0);
            });
        });
        suite('Currency units in an ordinary isolated ECB scan', (getHarness) => {
            it('creates new currency units, upgrades missing units, and preserves custom metadata and protected values', async function () {
                this.timeout(60000);
                const harness = getHarness();
                const instance = await harness.getAdapterConfig('radar2');
                instance.native = {
                    ...instance.native,
                    devices: [],
                    websites: [],
                    printers: [],
                    currencies: [{ name: 'Rates', codes: ['USD', 'CHF', 'GBP', 'JPY'], enabled: -1 }],
                    external: '1',
                    delayuwz: '0',
                    knownIPs: [],
                    knownBTs: [],
                    hcionly: true,
                    blegateway: '',
                };
                await harness.objects.setObjectAsync(instance._id, instance);
                const parent = 'radar2.0.ECB-Rates';
                await harness.objects.setObjectAsync(parent, {
                    _id: parent,
                    type: 'channel',
                    common: { name: 'Rates' },
                    native: { radar2: { type: 'ECB', name: 'ECB-Rates' } },
                });
                for (const [code, unit, protect] of [
                    ['USD', undefined, false],
                    ['CHF', 'custom CHF', false],
                    ['JPY', undefined, true],
                ]) {
                    const id = `${parent}.${code}`;
                    await harness.objects.setObjectAsync(id, {
                        _id: id,
                        type: 'state',
                        common: {
                            name: `My ${code}`,
                            type: 'number',
                            role: 'value.currency',
                            read: true,
                            write: false,
                            ...(unit ? { unit } : {}),
                            ...(protect ? { dontDelete: true } : {}),
                        },
                        native: {},
                    });
                    await harness.states.setStateAsync(id, { val: 3, ack: true });
                }
                await harness.startAdapterAndWait(false, {
                    DEBUG: 'testing:radar2',
                    NODE_OPTIONS: `--require=${JSON.stringify(path.join(__dirname, 'fixtures', 'isolatedEcbHttp.cjs'))}`,
                });
                const deadline = Date.now() + 15000;
                while (!harness.hasLog('Adapter initialization finished!') && Date.now() < deadline)
                    await new Promise((resolve) => setTimeout(resolve, 200));
                assert.ok(harness.hasLog('Adapter initialization finished!'));
                for (const [code, unit, value] of [
                    ['USD', 'USD', 1.125],
                    ['CHF', 'custom CHF', 0.925],
                    ['GBP', 'GBP', 0.825],
                    ['JPY', undefined, 3],
                ]) {
                    const id = `${parent}.${code}`;
                    const object = await harness.objects.getObjectAsync(id);
                    assert.equal(object.common.unit, unit, code);
                    assert.equal((await harness.states.getStateAsync(id)).val, value, code);
                    if (code !== 'GBP') {
                        assert.equal(object.common.name, `My ${code}`);
                        assert.equal(object.common.role, 'value.currency');
                    }
                }
                assert.equal((await harness.objects.getObjectAsync(`${parent}.date`)).common.unit, undefined);
                assert.equal(harness.getLogs('error').length, 0);
            });
        });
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
                assert.equal((await harness.objects.getObjectAsync('radar2.0.ECB.USD')).common.unit, 'USD');
                assert.equal((await harness.objects.getObjectAsync('radar2.0.ECB.date')).common.unit, undefined);
                for (const id of ['Deleted', 'Deleted._here', 'Deleted._lastHere']) {
                    assert.equal(await harness.objects.getObjectAsync(`radar2.0.${id}`), null, id);
                    assert.ok((await harness.states.getStateAsync(`radar2.0.${id}`)) == null, id);
                }
                assert.equal((await harness.objects.getObjectAsync('radar2.0.Test-disabled'))?.type, 'channel');
                assert.ok(harness.isAdapterRunning());
                // Exercise real SDK messaging against the running controller, not an independent fake adapter.
                await harness.enableSendTo();
                const dm = (command, message) =>
                    new Promise((resolve) => harness.sendTo('radar2.0', `dm:${command}`, message, resolve));
                const dmInfo = await dm('instanceInfo', null);
                assert.equal(dmInfo.apiVersion, 'v3');
                assert.equal(dmInfo.smallCards, true);
                const result = await dm('loadDevices', null);
                assert.equal(result.total, 1);
                assert.equal(result.add[0].id, 'Test-disabled');
                assert.equal(result.add[0].enabled, undefined);
                assert.equal(result.add[0].identifier, undefined);
                assert.equal(result.add[0].status, undefined);
                assert.equal(result.add[0].indicators[0].text.de, 'Deaktiviert');
                assert.equal(result.add[0].actions, undefined);
                const details = await dm('deviceDetails', 'Test-disabled');
                assert.equal(details.data.methods, 'BLE');
                assert.equal(details.schema.items.presence, undefined);
                assert.equal(await harness.objects.getObjectAsync('radar2.0.info.deviceManager'), null);
                assert.deepEqual((await harness.getAdapterConfig('radar2')).native.devices, instance.native.devices);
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
