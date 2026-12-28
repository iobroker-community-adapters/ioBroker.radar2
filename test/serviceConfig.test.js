'use strict';

const assert = require('node:assert/strict');
const { configuredServiceRows, migrateLegacyServices, legacyServiceKind, currencyCodes } = require('../build/serviceConfig');
const { configuredDeviceIds } = require('../build/deviceCleanup');

describe('Separate additional-service settings', () => {
    const original = {
        devices: [
            { name: 'Phone-', ip: ['example.local'], bluetooth: '01:02:03:04:05:06', enabled: 0 },
            { name: 'Website-', ip: ['https://example.com', 'https://example.org'], enabled: '3', extra: { custom: true } },
            { name: 'ECB-', ip: 'USD,GBP', enabled: -1, custom: 'unchanged' },
            { name: 'HP-Desk-', ip: 'printer.example.local', enabled: '0', rip: ['192.0.2.1'] },
        ],
        websites: [{ name: 'Already separate', url: 'https://example.net', enabled: 0 }],
        currencies: [],
        printers: [],
    };
    it('retains existing ID families and exact original service names, timing, metadata and mixed input types', () => {
        const input = structuredClone(original);
        const result = migrateLegacyServices(input);
        assert.deepEqual(input, original);
        assert.deepEqual(result.devices, [original.devices[0]]);
        assert.deepEqual(result.websites, [
            { name: 'Website-', url: original.devices[1].ip, enabled: '3', extra: { custom: true } },
            original.websites[0],
        ]);
        assert.deepEqual(result.currencies, [{ name: 'ECB-', codes: ['USD','GBP'], enabled: -1, custom: 'unchanged' }]);
        assert.deepEqual(result.printers, [{ name: 'HP-Desk-', address: 'printer.example.local', enabled: '0', rip: ['192.0.2.1'] }]);
        assert.deepEqual(configuredDeviceIds(configuredServiceRows(result)), configuredDeviceIds(configuredServiceRows(original)));
        assert.deepEqual(migrateLegacyServices(result), result);
        const newRows = configuredServiceRows(result);
        assert.deepEqual(newRows.find(row => row.name === 'Website-').ip, original.devices[1].ip);
        assert.equal(newRows.find(row => row.name === 'ECB-').serviceKind, 'ECB');
        assert.equal(newRows.find(row => row.name === 'HP-Desk-').serviceKind, 'printer');
    });
    it('reads legacy typed currency lists and arrays without modifying saved data', () => {
        const input = {
            devices: [],
            currencies: [
                { name: 'ECB-', codes: 'USD,RUB, XYZ', enabled: '0', extra: 123 },
                { name: 'Already separate', codes: ['CHF','UNKNOWN'], enabled: -1 },
                { name: 'Single', codes: 'GBP' },
            ],
        };
        const before = structuredClone(input);
        assert.deepEqual(currencyCodes(['JPY,USD','RUB','XYZ']), ['JPY','USD','RUB','XYZ']);
        assert.deepEqual(configuredServiceRows(input)[0].ip,['USD','RUB','XYZ']);
        assert.equal(configuredServiceRows(input)[0].enabled, '0');
        assert.equal(configuredServiceRows(input)[1].enabled, -1);
        const legacy = { devices: [{ name: 'ECB-Old', ip: 'USD,CHF', enabled: 0 }] };
        const migrated = migrateLegacyServices(legacy);
        assert.equal(migrated.currencies[0].enabled, 0);
        assert.equal(configuredServiceRows(migrated)[0].enabled, 0);
        assert.deepEqual(configuredServiceRows(input)[1].ip,['CHF','UNKNOWN']);
        assert.deepEqual(input,before);
    });
    it('does not require the user to enter service prefixes for new typed rows', () => {
        const rows = configuredServiceRows({
            devices: [{ name: 'Phone' }],
            websites: [{ name: 'Website', url: 'https://example.com' }],
            currencies: [{ name: 'Rates', codes: 'USD,CHF' }, { name: 'ECB-', codes: ['GBP'] }],
            printers: [{ name: 'Office', address: 'printer.example.local' }, { name: 'HP-', address: 'old.example.local' }],
        });
        assert.deepEqual(rows.map(row => row.name), ['Phone', 'Website', 'ECB-Rates', 'ECB-', 'HP-Office', 'HP-']);
        assert.deepEqual(rows.map(row => row.serviceKind), [undefined, 'URL', 'ECB', 'ECB', 'printer', 'printer']);
        assert.equal(rows[2].serviceDisplayName, 'Rates');
        assert.equal(rows[4].serviceDisplayName, 'Office');
        assert.deepEqual([...configuredDeviceIds(rows)], ['Phone', 'Website', 'ECB-Rates', 'ECB', 'HP-Office', 'HP']);
    });
    it('rejects duplicate IDs, ambiguous destination metadata and malformed service arrays without altering input', () => {
        for (const config of [
            { devices: [{ name: 'Website-', ip: 'https://example.net' }, { name: 'Website', ip: 'example.net' }] },
            { devices: [{ name: 'ECB-Foo', ip: 'USD' }], currencies: [{ name: 'Foo', codes: 'GBP' }] },
            { devices: [{ name: 'Test', ip: 'https://example.com', url: 'metadata' }] },
            { devices: [{ name: 'Test', ip: 'https://example.com', macs: ['00:01:02:03:04:05'] }] },
            { devices: [{ name: 'ECB-Test', ip: 'USD', bluetooth: '00:01:02:03:04:05' }] },
            { devices: [{ name: 'ECB-Test', ip: ['', ''] }] },
            { devices: [{ name: 'ECB-Test', ip: [' , '] }] },
            { devices: [{ name: 'Test', ip: ['https://example.com', 'httpfoo'] }] },
            { devices: [{ name: 'Test', ip: 'https://example.com' }], websites: [{ name: 'Other', url: 3 }] },
        ]) {
            const snapshot = structuredClone(config);
            assert.equal(migrateLegacyServices(config), null);
            assert.deepEqual(config, snapshot);
        }
        assert.equal(configuredServiceRows({ devices: [], websites: 4 }), null);
    });
    it('classifies existing rows using precisely the old priority and ignores incomplete legacy rows', () => {
        assert.equal(legacyServiceKind({ name: 'HP-Desk', ip: 'https://example.org' }), 'printer');
        assert.equal(legacyServiceKind({ name: 'ECB-Test', ip: 'USD' }), 'ECB');
        assert.equal(legacyServiceKind({ name: 'Test', ip: 'http://example.org' }), 'URL');
        assert.equal(legacyServiceKind({ name: 'ECB-Test', ip: [] }), undefined);
        assert.equal(legacyServiceKind({ name: 'Phone', bluetooth: '01:02:03:04:05:06' }), undefined);
    });
});
