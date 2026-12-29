'use strict';

const assert = require('node:assert/strict');
const config = require('../admin/jsonConfig.json');
const metadata = require('../io-package.json');

describe('Native Admin JSONConfig', () => {
    const fields = Object.assign({}, ...Object.values(config.items).map(tab => tab.items));

    it('activates native JSONConfig while preserving all previously editable keys and their storage types', () => {
        assert.equal(metadata.common.adminUI.config, 'json');
        assert.equal(config.type, 'tabs');
        assert.equal(Object.keys(config.items).length, 3);
        const editableKeys = Object.keys(fields).filter(key => !key.startsWith('_'));
        assert.deepEqual(editableKeys.sort(), Object.keys(metadata.native).filter(key => key !== 'l2ponly').sort());
        for (const key of editableKeys) {
            if (['devices', 'websites', 'currencies', 'printers'].includes(key)) continue;
            const value = metadata.native[key];
            assert.equal(fields[key].type, typeof value === 'boolean' ? 'checkbox' : 'text');
            // No defaults/normalizers that could change existing native values when the settings open.
            assert.equal(fields[key].default, undefined);
            assert.equal(fields[key].onChange, undefined);
        }
    });

    it('defines every control breakpoint explicitly without changing the established responsive widths', () => {
        const breakpoints = ['xs', 'sm', 'md', 'lg', 'xl'];
        const compactCheckboxes = ['suIP', 'hcionly', 'suBT', 'debug'];
        const mediumControls = ['_knownIPsChips', '_knownBTsChips', '_controllerChoice'];
        for (const [tabName, tab] of Object.entries(config.items)) {
            for (const [key, field] of Object.entries(tab.items)) {
                // Header widths are optional; tab panels and table columns use their own layout.
                if (field.type === 'header') continue;
                const expected = compactCheckboxes.includes(key) ? [12, 6, 4, 4, 4]
                    : mediumControls.includes(key) ? [12, 12, 8, 8, 8]
                    : key === '_permissionsHelp' ? [12, 12, 12, 8, 6]
                    : [12, 12, 12, 12, 12];
                assert.deepEqual(breakpoints.map(size => field[size]), expected, tabName + '.' + key);
            }
        }
        assert.deepEqual(breakpoints.map(size => config.items._diagnose.items._permissionHeader[size]), [12, 12, 12, 8, 6]);
    });

    it('offers passive DHCP discovery in Network & Bluetooth Expert mode, enabled by default', () => {
        assert.equal(metadata.native.dhcpEnabled, true);
        const field = config.items._network.items.dhcpEnabled;
        assert.equal(field.type, 'checkbox');
        assert.equal(field.expertMode, true);
        assert.equal(field.default, undefined);
        for (const language of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'uk', 'zh-cn']) {
            const words = require('../admin/i18n/' + language + '.json');
            assert.ok(words[field.label].trim());
            assert.ok(words[field.help].trim());
        }
    });

    it('ships only the active Admin configuration without legacy pages or their helpers', () => {
        const fs = require('node:fs');
        const path = require('node:path');
        const root = path.join(__dirname, '..');
        for (const filename of ['index.html', 'index_m.html', 'words.js', 'words.json', 'bluetoothPermission.js', 'network_test.js', 'tools.js', 'vendors.json']) {
            assert.equal(fs.existsSync(path.join(root, 'admin', filename)), false, filename);
        }
        assert.equal(fs.existsSync(path.join(root, 'admin_n')), false);
        assert.ok(fs.existsSync(path.join(root, 'admin', metadata.common.icon)));
        assert.ok(fs.existsSync(path.join(root, 'lib', 'vendors.json')));
    });

    it('uses one source chooser with hidden unchanged native values', () => {
        for (const key of ['blegateway','btadapterid','bluetoothMethod','autoGatewayInstance']) {
            assert.equal(fields[key].hidden,true);
            assert.equal(fields[key].default,undefined);
            assert.equal(fields[key].onChange,undefined);
        }
        assert.equal(metadata.native.blegateway,'');
        assert.equal(metadata.native.bluetoothMethod,'configured');
        assert.equal(metadata.native.autoGatewayInstance,'');
        assert.equal(metadata.native.btadapterid,'-1');
        assert.equal(fields._controllerChoice.type,'custom');
        assert.equal(fields._controllerChoice.doNotSave,true);
        assert.equal(fields._controllerChoice.expertMode,undefined);
        assert.equal(fields._autoGatewayChoice,undefined);
        assert.equal(fields.hcionly.expertMode,true);
        assert.equal(fields.knownBTs.hidden,true);
        assert.equal(fields._knownBTsChips.hidden,'!data.suBT');
    });

    it('offers controlled address chips and retains the hidden weather detail key', () => {
        for (const [key, custom] of [['knownIPs','_knownIPsChips'], ['knownBTs','_knownBTsChips']]) {
            assert.equal(fields[key].hidden,true);
            assert.equal(fields[key].doNotSave,undefined);
            assert.equal(fields[key].default,undefined);
            assert.equal(fields[custom].type,'custom');
            assert.equal(fields[custom].guiApi,2);
            assert.equal(fields[custom].doNotSave,true);
        }
        assert.deepEqual(metadata.native.knownIPs,['192.168.178.10','192.168.178.10']);
        assert.deepEqual(metadata.native.knownBTs,['01:12:23:34:45:56']);
        assert.equal(metadata.native.longuwz,'false');
        assert.equal(fields._knownIPsChips.hidden,undefined);
        assert.equal(fields._knownBTsChips.hidden,'!data.suBT');
    });

    it('uses the existing device row format without mutating hidden values', () => {
        const table = fields.devices;
        assert.equal(table.type, 'table');
        assert.equal(table.expertMode,undefined);
        assert.equal(table.hidden,true);
        assert.equal(table.onChange,undefined);
        const editor=fields._devicesEditor;
        assert.equal(editor.type,'custom');
        assert.equal(editor.name, 'Radar2Discovery/Components/DeviceEditor');
        assert.equal(editor.guiApi,2);
        assert.equal(editor.doNotSave,true);
        assert.equal(table.noDelete, undefined);
        assert.equal(table.objKeyName, undefined);
        assert.equal(table.objValueName, undefined);
        assert.deepEqual(table.items.map(item => [item.attr, item.type]), [
            ['name', 'text'], ['ip', 'text'], ['macs', 'text'], ['bluetooth', 'text'],
        ]);
        assert.deepEqual(table.useCardFor, ['xs', 'sm']);
        assert.equal(table.style, undefined);
    });

    it('uses one stable federation remote and no alternate device view', () => {
        const dialog=fields._discoveryDialog;
        assert.equal(dialog.type,'custom');
        assert.equal(dialog.guiApi,2);
        assert.equal(dialog.doNotSave,true);
        assert.equal(dialog.url, 'discovery/customComponents.js');
        const remote = 'Radar2Discovery';
        for (const [component, schema] of [['Discovery', dialog], ['DeviceEditor', fields._devicesEditor], ['ControllerChoice', fields._controllerChoice], ['KnownIpChips', fields._knownIPsChips], ['KnownBluetoothChips', fields._knownBTsChips], ['PermissionDiagnostics', fields._permissions]]) {
            assert.equal(schema.url, dialog.url);
            assert.equal(schema.name, remote + '/Components/' + component);
        }
        const fs = require('node:fs');
        const path = require('node:path');
        const dir=path.join(__dirname,'../admin',path.dirname(dialog.url));
        assert.ok(fs.existsSync(path.join(dir,'customComponents.js')));
        const manifest=require(path.join(dir,'mf-manifest.json'));
        assert.equal(manifest.name,remote);
        const files=manifest.exposes.flatMap(exposure=>[...(exposure.assets.js.sync||[]),...(exposure.assets.js.async||[])]);
        assert.ok(files.length);
        for(const file of files) assert.ok(fs.existsSync(path.join(dir,file)),file);
        assert.ok(!fs.readdirSync(dir).some(name => /^[a-f0-9]{20}$/.test(name)), 'obsolete fingerprinted output');
        assert.ok(files.some(file => /^assets\/.+-[A-Za-z0-9_-]+\.js$/.test(file)), 'content-hashed asset chunks');
        for (const key of ['_showDiscoveryFallback','_discoveryHelp','_searchNetwork','_searchBluetooth','_discoveredNetwork','_discoveredBluetooth','_addNetwork','_addBluetooth','_discoveryNetworkStatus','_discoveryBluetoothStatus']) {
            assert.equal(fields[key],undefined);
        }
    });

    it('validates empty device rows on each possible initial Admin tab without introducing saved settings', () => {
        for (const [tab, panel] of Object.entries(config.items)) {
            if (tab === '_devices') continue;
            const guard = panel.items._deviceRowsValidation;
            assert.equal(guard.type, 'custom');
            assert.equal(guard.guiApi, 2);
            assert.equal(guard.doNotSave, true);
            assert.equal(guard.url, fields._devicesEditor.url);
            assert.equal(guard.name, fields._devicesEditor.name.replace('DeviceEditor', 'DeviceRowsValidation'));
        }
    });

    it('only exposes narrowly scoped, explicitly confirmed repairs and bounded read-only checks', () => {
        const buttons = require('../src-admin/src/permissionDefinitions.json').flatMap(row => [row.check, row.repair]);
        assert.equal(buttons.length, 6);
        assert.equal(fields._permissions.type, 'custom');
        assert.equal(fields._permissions.doNotSave, true);
        assert.equal(fields._permissions.guiApi, 2);
        for (const suffix of ['L2ping', 'ArpScan', 'Hcitool']) {
            const check = buttons.find(button => button.command === (suffix === 'L2ping'
                ? 'getBluetoothPermissionStatus' : 'get' + suffix + 'PermissionStatus'));
            const repair = buttons.find(button => button.command === 'repair' + suffix + 'Permission');
            assert.ok(check && repair);
            assert.deepEqual(check.data, {});
            assert.deepEqual(Object.keys(check.result).sort(), ['missing', 'ok']);
            assert.equal(JSON.parse(repair.jsonData), 'confirm');
            assert.equal(repair.confirm.type, 'warning');
            assert.deepEqual(Object.keys(repair.error).sort(), ['denied', 'failed']);
            assert.deepEqual(Object.keys(repair.result), ['ok']);
            for (const button of [check, repair]) {
                assert.equal(button.timeout, 20000);
                assert.equal(button.onLoaded, undefined);
                assert.equal(button.useNative, undefined);
            }
        }
    });

    it('offers only the exact capability for each supported manual repair', () => {
        const { permissionManualCommand } = require('../src-admin/src/permissionManualCommand.ts');
        for (const [utility, capability] of [
            ['l2ping', 'cap_net_raw=ep'],
            ['hcitool', 'cap_net_admin,cap_net_raw=ep'],
            ['arp-scan', 'cap_net_raw=p'],
        ]) {
            const command = permissionManualCommand(utility);
            assert.ok(command.includes('trusted ' + utility));
            assert.ok(command.includes('"$set" ' + capability + ' "$p"'));
            assert.ok(command.includes('[ -z "$existing" ] || fail'));
            assert.ok(command.includes('Linux'));
            if (utility === 'arp-scan') assert.ok(command.includes('libcap'));
        }
        assert.throws(() => permissionManualCommand('node'), /Unsupported utility/);
    });

    it('shows service editors alongside devices and keeps native service settings hidden', () => {
        const services = config.items._devices.items;
        assert.deepEqual(services.websites.items.map(item => item.attr), ['name', 'url', 'enabled']);
        assert.deepEqual(services.currencies.items.map(item => item.attr), ['name', 'codes', 'enabled']);
        assert.deepEqual(services.printers.items.map(item => item.attr), ['name', 'address', 'enabled']);
        for (const key of ['scandelay','delayaway','delayawaySeconds','external', 'printerdelay', 'delayuwz', 'numuwz', 'longuwz','websiteIntervalMinutes','currencyIntervalMinutes']) {
            assert.equal(services[key].hidden, true);
            assert.equal(services[key].doNotSave, undefined);
            assert.equal(services[key].default, undefined);
        }
        const migrate = services._migrateLegacy;
        assert.equal(migrate.command, 'migrateLegacyServices');
        assert.equal(migrate.useNative, true);
        assert.equal(migrate.onLoaded, undefined);
        assert.ok(migrate.confirm);
        assert.equal(migrate.timeout, 20000);
        assert.ok(migrate.jsonData.includes('JSON.stringify(data.devices)'));
        for (const key of ['websites', 'currencies', 'printers']) {
            assert.deepEqual(metadata.native[key], []);
            assert.equal(services[key].hidden,true);
            assert.equal(services[key].doNotSave,undefined);
        }
    });

    it('offers current ECB country/currency options and preserves historical selections', () => {
        const services = config.items._devices.items;
        const codes = services.currencies.items.find(item => item.attr === 'codes');
        assert.equal(codes.type,'text');
        assert.equal(services.currencies.hidden,true);
        const options = require('../src-admin/src/currencyOptions.json');
        assert.deepEqual(options.filter(item=>item.value!=='RUB').map(item=>item.value).sort(),
            'AUD BRL CAD CHF CNY CZK DKK GBP HKD HUF IDR ILS INR ISK JPY KRW MXN MYR NOK NZD PHP PLN RON SEK SGD THB TRY USD ZAR'.split(' '));
        for (const option of options) {
            assert.equal(Object.keys(option.label).length,11);
            assert.ok(option.label.de.includes(option.value));
            assert.ok(option.label.en.includes(option.value));
        }
    });
    it('loads all native labels, table titles, help, confirmation and error text through Weblate-compatible catalogues', () => {
        const fs = require('node:fs');
        const path = require('node:path');
        const languages = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'uk', 'zh-cn'];
        assert.equal(config.i18n, true);
        assert.deepEqual(fs.readdirSync(path.join(__dirname, '../admin/i18n')).sort(), languages.map(lang => lang + '.json'));
        const texts = new Set();
        function collect(node) {
            if (!node || typeof node !== 'object') return;
            assert.notEqual(typeof node.en, 'string', 'no inline translations in JSONConfig');
            for (const [key, value] of Object.entries(node)) {
                if (['label', 'title', 'text', 'help', 'tooltip', 'placeholder'].includes(key) ||
                    key === 'invalid' && typeof value === 'string') {
                    assert.match(value, /^radar2_[A-Za-z]+$/);
                    texts.add(value);
                }
                if (node.type === 'custom') {
                    assert.equal(node.i18n, false, 'custom components use shared root catalogue; no extra remote fetch');
                }
                collect(value);
            }
        }
        collect(config);
        const keys = [...texts].sort();
        assert.ok(keys.length > 0);
        for (const lang of languages) {
            const words = require('../admin/i18n/' + lang + '.json');
            assert.deepEqual(Object.keys(words).sort(), keys, lang);
            assert.ok(Object.values(words).every(text => typeof text === 'string' && text.trim()), lang);
        }
        const de = require('../admin/i18n/de.json');
        assert.equal(de[config.items._devices.label], 'Geräte');
        assert.equal(de[fields._knownIPsChips.label], 'Bekannte IP-Adressen');
        assert.ok(de[fields._knownIPsChips.help].includes('Enter'));
        assert.equal(de[fields.dhcpEnabled.label], 'DHCP-Erkennung aktivieren');
        assert.equal(de[fields.devices.items[0].title], 'Name');
        assert.equal(fields._migrateLegacy.confirm.text, fields._legacyServiceHint.text);
        assert.ok(de[fields._migrateLegacy.error.invalid].includes('Keine Einstellungen geändert'));
    });

    it('keeps the existing permission-component translations in the eleven supported languages', () => {
        const languages = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru', 'uk', 'zh-cn'];
        function validateLabels(node) {
            if (node && typeof node === 'object') {
                if (typeof node.en === 'string') {
                    assert.deepEqual(Object.keys(node).sort(), languages);
                    assert.ok(Object.values(node).every(value => value.trim()));
                } else Object.values(node).forEach(validateLabels);
            }
        }
        validateLabels(require('../src-admin/src/permissionDefinitions.json'));
    });
});
