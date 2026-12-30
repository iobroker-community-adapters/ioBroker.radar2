'use strict';

const assert = require('node:assert/strict');
const A = require('../build/fjadapter-core');
const { Bluetooth, ScanCmd, Network } = require('../build/myNetworks');

describe('hcitool BLE scan permission diagnostics', () => {
    it('warns once per failed scan series and re-arms only after a verified start', async () => {
        const scanner = new Bluetooth();
        scanner._doHci = 'hci1';
        const oldRun = ScanCmd.runCmd;
        const oldWarn = A.W;
        const warnings = [];
        const failure = 'Set scan parameters failed: Input/output error';
        let stderr = failure;
        let started = false;
        try {
            A.W = message => warnings.push(message);
            ScanCmd.runCmd = async (command, opts) => {
                assert.equal(command, 'hcitool -i hci1 lescan --duplicates');
                if (stderr) opts.onStderr(stderr);
                if (started) opts.onStdout('LE Scan ...');
                return [];
            };
            await scanner.startScan([]);
            stderr = '';
            await scanner.startScan([]);
            stderr = failure;
            await scanner.startScan([]);
            assert.equal(warnings.length, 1);
            assert.match(warnings[0], /hci1.*Input\/output error/);
            assert.equal(scanner.hcitoolPermissionMissing, false);
            assert.equal(scanner.l2pingPermissionMissing, false);
            stderr = '';
            started = true;
            await scanner.startScan([]);
            stderr = failure;
            started = false;
            await scanner.startScan([]);
            assert.equal(warnings.length, 2);
        } finally {
            ScanCmd.runCmd = oldRun;
            A.W = oldWarn;
        }
    });

    it('sets only the hcitool finding on permission failure, preserves it on I/O failure and clears it after a verified scan', async () => {
        const scanner = new Bluetooth();
        scanner._doHci = 'hci0';
        const oldRun = ScanCmd.runCmd;
        const oldVendor = Network.getMacV;
        const found = [];
        scanner.on('found', (entry) => found.push(entry));
        let output = [];
        let stderr = '';
        let command;
        ScanCmd.runCmd = async (args, opts) => {
            if (String(args).includes('hciconfig')) return [];
            command = args;
            if (stderr) opts.onStderr(stderr);
            const records = new Map();
            for (const line of output) {
                opts.onStdout(line);
                const match = line.match(opts.match[0]);
                if (match && !records.has(match[1])) {
                    records.set(match[1], {
                        by: opts.match[1],
                        address: match[1],
                        btName: match[2],
                        vendor: Network.getMacV(match[1]),
                    });
                }
            }
            return [...records.values()];
        };
        Network.getMacV = () => 'Test Vendor';
        try {
            stderr = 'Set scan parameters failed: Operation not permitted';
            await scanner.startScan([]);
            assert.equal(scanner.hcitoolPermissionMissing, true);
            assert.equal(scanner.l2pingPermissionMissing, false);
            assert.match(String(command), /hcitool.*lescan.*--duplicates/);
            stderr = 'Set scan parameters failed: Input/output error';
            await scanner.startScan([]);
            assert.equal(scanner.hcitoolPermissionMissing, true);
            stderr = '';
            output = [];
            await scanner.startScan([]);
            assert.equal(scanner.hcitoolPermissionMissing, true);
            output = ['LE Scan ...'];
            await scanner.startScan([]);
            assert.equal(scanner.hcitoolPermissionMissing, false);
            output = ['LE Scan ...', '02:00:00:00:00:01 Demo', '02:00:00:00:00:01 (unknown)'];
            await scanner.startScan([]);
            assert.deepEqual(found, [
                { by: 'lescan', address: '02:00:00:00:00:01', btName: 'Demo', btVendor: 'Test Vendor' },
            ]);
        } finally {
            ScanCmd.runCmd = oldRun;
            Network.getMacV = oldVendor;
        }
    });
});
