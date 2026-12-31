'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const A = require('../build/fjadapter-core');
const { Bluetooth, ScanCmd } = require('../build/myNetworks');
const { installAdapterTimers } = require('./fixtures/adapterTimers.cjs');

function gate() {
    let open;
    const promise = new Promise((resolve) => (open = resolve));
    return { promise, open };
}

class FakeChild extends EventEmitter {
    constructor() {
        super();
        this.pid = 123;
        this.stdout = new PassThrough();
        this.stderr = new PassThrough();
        this.exitCode = null;
        this.signalCode = null;
        this.killed = false;
        this.signals = [];
    }

    unref() {}

    kill(signal) {
        this.killed = true; // Node reports sent, not necessarily exited.
        this.signals.push(signal);
        this.emit('signalSent', signal);
        return true;
    }

    finish(code = 0, signal = null) {
        this.exitCode = code;
        this.signalCode = signal;
        this.stdout.end();
        this.stderr.end();
        setImmediate(() => this.emit('close', code, signal));
    }
}

describe('Radar2 native BLE scan lifecycle', () => {
    let originalSpawn;
    let originalExec;
    let originalIsLinuxApp;
    let children;
    let spawned, timerFixture;
    beforeEach(() => {
        timerFixture = installAdapterTimers(A);
        originalSpawn = cp.spawn;
        originalExec = A.exec;
        originalIsLinuxApp = A.isLinuxApp;
        children = [];
        spawned = gate();
        cp.spawn = (program, args) => {
            const child = new FakeChild();
            children.push({ program, args, child });
            spawned.open(child);
            return child;
        };
        A.exec = async (command) => command.replace(/^which /, '');
    });

    afterEach(async () => {
        for (const { child } of children) {
            if (child.exitCode === null && child.signalCode === null && child instanceof FakeChild) child.finish();
        }
        await ScanCmd.stopAll();
        cp.spawn = originalSpawn;
        A.exec = originalExec;
        A.isLinuxApp = originalIsLinuxApp;
        timerFixture.restore();
    });

    it('sends SIGINT on unload and waits for close, including final stdout and stderr', async () => {
        const stderr = [];
        const result = ScanCmd.runCmd(['scan-unload-fixture'], {
            timeout: 5000,
            onStderr: (line) => stderr.push(line),
        });
        const child = await spawned.promise;
        let stopped = false;
        const stopping = ScanCmd.stopAll().then(() => (stopped = true));
        assert.deepEqual(child.signals, ['SIGINT']);
        await delay(20);
        assert.equal(stopped, false);
        child.stdout.write('LE Scan ...\n02:00:00:00:00:01 Device');
        child.stderr.write('cleanup completed');
        child.finish();
        assert.deepEqual(await result, ['LE Scan ...', '02:00:00:00:00:01 Device']);
        await stopping;
        assert.deepEqual(stderr, ['cleanup completed']);
        assert.equal(stopped, true);
        await delay(10);
        assert.deepEqual(child.signals, ['SIGINT']);
    });

    it('reports the scan header and every stdout line but retains one match per address', async () => {
        const stdout = [];
        const result = ScanCmd.runCmd(['scan-stdout-fixture'], {
            match: [/^\s*((?:[\dA-F]{2}:){5}[\dA-F]{2})\s+(.*?)\s*$/im, 'lescan', 'address', 'btName'],
            onStdout: (line) => stdout.push(line.trim()),
        });
        const child = await spawned.promise;
        child.stdout.write('LE Scan ...\n02:00:00:00:00:01 Device\n02:00:00:00:00:01 Duplicate\n');
        child.finish();
        const matches = await result;
        assert.deepEqual(stdout, ['LE Scan ...', '02:00:00:00:00:01 Device', '02:00:00:00:00:01 Duplicate']);
        assert.equal(matches.length, 1);
        assert.equal(matches[0].address, '02:00:00:00:00:01');
        assert.equal(matches[0].btName, 'Device');
    });

    it('also stops a timed scan gracefully and does not send SIGINT twice on unload', async () => {
        const result = ScanCmd.runCmd(['scan-timeout-fixture'], { timeout: 30 });
        const child = await spawned.promise;
        assert.equal(timerFixture.timers.size, 1);
        const { promise, open } = gate();
        child.once('signalSent', open);
        await promise;
        const stopping = ScanCmd.stopAll();
        assert.deepEqual(child.signals, ['SIGINT']);
        child.finish();
        await Promise.all([result, stopping]);
        assert.deepEqual(child.signals, ['SIGINT']);
    });

    it('escalates only a stuck child after the grace period, then awaits its close', async function () {
        this.timeout(4000);
        const result = ScanCmd.runCmd(['scan-stuck-fixture'], { timeout: 5000 });
        const child = await spawned.promise;
        let stopped = false;
        const { promise, open } = gate();
        child.on('signalSent', (signal) => {
            if (signal === 'SIGKILL') open();
        });
        // ioBroker has already cleared its managed timers during unload.
        timerFixture.timers.stop();
        assert.equal(timerFixture.timers.size, 0);
        const stopping = ScanCmd.stopAll().then(() => (stopped = true));
        assert.deepEqual(child.signals, ['SIGINT']);
        await promise;
        assert.deepEqual(child.signals, ['SIGINT', 'SIGKILL']);
        assert.equal(stopped, false);
        child.finish(null, 'SIGKILL');
        await Promise.all([result, stopping]);
        assert.equal(stopped, true);
    });

    it('stops a started scan when the controller refuses its managed deadline', async () => {
        timerFixture.timers.stop();
        const result = ScanCmd.runCmd(['scan-timer-refused-fixture'], { timeout: 5000 });
        const child = await spawned.promise;
        assert.deepEqual(child.signals, ['SIGINT']);
        assert.equal(timerFixture.timers.size, 0);
        child.finish();
        await result;
    });

    it('cancels a pending executable lookup without starting a late child', async () => {
        const lookup = gate();
        A.exec = () => lookup.promise;
        const result = ScanCmd.runCmd(['scan-lookup-fixture'], { timeout: 5000 });
        const rejection = assert.rejects(result, /cancelled before startup/);
        await ScanCmd.stopAll();
        await rejection;
        lookup.open('scan-lookup-fixture');
        await delay(20);
        assert.equal(children.length, 0);
    });

    for (const [btid, devices, expected] of [
        [1, ['hci0', 'hci1'], 'hci1'],
        ['1', ['hci1', 'hci0'], 'hci1'],
        [0, ['hci1', 'hci0'], 'hci0'],
        [-1, ['hci1', 'hci0'], 'hci1'],
        [2, ['hci0', 'hci1'], 'hci2'],
    ]) {
        it('routes lescan for ' + btid + ' with ' + devices.join(', ') + ' to ' + expected, async () => {
            const bluetooth = new Bluetooth();
            A.isLinuxApp = async (program) => program === 'hcitool';
            const init = bluetooth.init({ btid, doHci: true });
            const dev = await spawned.promise;
            dev.stdout.write('Devices:\n' + devices.map((name, i) => name + ' 02:00:00:00:00:0' + i + '\n').join(''));
            dev.finish();
            await init;
            spawned = gate();
            const scan = bluetooth.startScan([]);
            const hci = await spawned.promise;
            hci.finish();
            await scan;
            await bluetooth.stop();
            assert.deepEqual(children.map(({ program, args }) => [program, args]), [
                ['hcitool', ['dev']],
                ['hcitool', ['-i', expected, 'lescan', '--duplicates']],
            ]);
        });
    }

    it('never resets or powers off the controller when using hcitool', async () => {
        const bluetooth = new Bluetooth();
        A.isLinuxApp = async (program) => program === 'hcitool';
        const init = bluetooth.init({ btid: -1, doHci: true, scanTime: 5000 });
        const dev = await spawned.promise;
        dev.stdout.write('Devices:\nhci0 02:00:00:00:00:01\n');
        dev.finish();
        await init;
        assert.deepEqual(
            children.map(({ program, args }) => [program, args]),
            [['hcitool', ['dev']]],
        );
        spawned = gate();
        const scan = bluetooth.startScan([]);
        const hci = await spawned.promise;
        assert.deepEqual(
            children.map(({ program, args }) => [program, args]),
            [
                ['hcitool', ['dev']],
                ['hcitool', ['-i', 'hci0', 'lescan', '--duplicates']],
            ],
        );
        const stopping = bluetooth.stop();
        assert.deepEqual(hci.signals, ['SIGINT']);
        hci.finish();
        await Promise.all([scan, stopping]);
        assert.equal(children.length, 2);
    });

    it('suppresses local BLE when gateway ownership is unknown, retaining classic l2ping', async () => {
        A.isLinuxApp=async(program)=>program==='l2ping'||program==='hcitool';
        const bluetooth=new Bluetooth();
        await bluetooth.init({btid:2,doHci:true,bleEnabled:false,gateway:''});
        assert.equal(bluetooth.hasNoble,null);
        assert.equal(children.length,0);
        await bluetooth.startScan([]);
        assert.equal(children.length,0);
        spawned=gate();
        const result=bluetooth.startScan(['02:00:00:00:00:01']);
        const child=await spawned.promise;
        assert.deepEqual(children.map(({program,args})=>[program,args]),[['l2ping',['-i','hci2','-c','1','02:00:00:00:00:01']]]);
        child.finish(); await result; await bluetooth.stop();
    });
    it('uses the gateway without opening a native BLE controller or changing classic scan selection',async()=>{
        A.isLinuxApp=async(program)=>program==='l2ping'||program==='hcitool';
        const bluetooth=new Bluetooth(); let gateway='';
        bluetooth.initGateway=(name)=>{gateway=name;};
        await bluetooth.init({btid:2,doHci:true,gateway:'ble-gateway.2'});
        assert.equal(gateway,'ble-gateway.2'); assert.equal(children.length,0); assert.equal(bluetooth.hasNoble,null);
        await bluetooth.startScan([]);assert.equal(children.length,0);await bluetooth.stop();
    });
    it('allows a native child to perform real SIGINT cleanup on POSIX', async function () {
        if (process.platform === 'win32') this.skip();
        this.timeout(5000);
        const ready = gate();
        A.exec = async () => process.execPath;
        cp.spawn = (...args) => {
            const child = originalSpawn(...args);
            child.stdout.once('data', (data) => {
                if (String(data).includes('ready')) ready.open();
            });
            children.push({ child });
            return child;
        };
        const script = `process.on('SIGINT', () => { console.log('scan disabled'); process.exit(0); });
console.log('ready'); setInterval(() => {}, 1000);`;
        const result = ScanCmd.runCmd(['scan-real-fixture', '-e', script], { timeout: 4000 });
        await ready.promise;
        await ScanCmd.stopAll();
        assert.deepEqual(await result, ['ready', 'scan disabled']);
        assert.equal(children[0].child.exitCode, 0);
        assert.equal(children[0].child.signalCode, null);
    });
});
