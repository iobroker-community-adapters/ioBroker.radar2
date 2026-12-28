'use strict';
const assert = require('node:assert/strict');
const { systemPingCommand, systemPingReply, runSystemPing } = require('../build/systemPing');

describe('direct system ping', () => {
    it('uses the correct family and timeout units without a shell', () => {
        assert.deepEqual(systemPingCommand('192.0.2.1', 5000, 'linux'), {program:'ping', args:['-n','-c','1','-W','5','192.0.2.1']});
        assert.deepEqual(systemPingCommand('2001:db8::1', 5000, 'linux'), {program:'ping', args:['-6','-n','-c','1','-W','5','2001:db8::1']});
        assert.deepEqual(systemPingCommand('192.0.2.1', 2000, 'darwin'), {program:'/sbin/ping', args:['-n','-c','1','-W','2000','192.0.2.1']});
        assert.deepEqual(systemPingCommand('::1', 2000, 'darwin'), {program:'/sbin/ping6', args:['-n','-c','1','::1']});
        const win = systemPingCommand('::1', 2000, 'win32');
        assert.match(win.program, /ping\.exe$/i);
        assert.deepEqual(win.args, ['-6','-n','1','-w','2000','::1']);
        assert.equal(systemPingCommand('-I eth0; echo injected', 5000, 'linux'), undefined);
        assert.equal(systemPingCommand('192.0.2.1', 0, 'linux'), undefined);
    });
    it('rejects unreachable Windows reports and recognizes real replies in both IP families', () => {
        assert.equal(systemPingReply('Reply from 192.0.2.1: Destination host unreachable.', 'win32','192.0.2.2'), false);
        assert.equal(systemPingReply('Antwort von 192.0.2.2: Bytes=32 Zeit=1ms TTL=64','win32','192.0.2.2'),true);
        assert.equal(systemPingReply('Reply from ::1: time<1ms','win32','::1'),true);
        assert.equal(systemPingReply('Réponse de 2001:db8:0:0:0:0:0:1 : temps<1 ms','win32','2001:db8::1'),true);
        assert.equal(systemPingReply('Reply from fe80::1%12: time=1ms','win32','fe80::1%12'),true);
        assert.equal(systemPingReply('Reply from 2001:db8::2: Destination host unreachable.\nMinimum = 0ms, Maximum = 0ms','win32','2001:db8::1'),false);
        assert.equal(systemPingReply('Reply from 2001:db8::2: time=1ms','win32','2001:db8::1'),false);
        assert.equal(systemPingReply(undefined,'linux','::1'),false);
    });
    it('bounds the command and treats timeout, execution errors and cancellation as absence', async () => {
        const ctrl = new AbortController();
        let calls = 0;
        assert.equal(await runSystemPing('::1', ctrl.signal, 2000, 'darwin', async (program,args,signal,timeout) => {
            calls++;
            assert.equal(program,'/sbin/ping6'); assert.equal(timeout,2500); assert.equal(signal,ctrl.signal); assert.deepEqual(args,['-n','-c','1','::1']);
            return undefined;
        }),false);
        assert.equal(await runSystemPing('::1',ctrl.signal,2000,'darwin',async()=>{throw new Error('missing binary');}),false);
        ctrl.abort();
        assert.equal(await runSystemPing('::1',ctrl.signal,2000,'darwin',async()=>{calls++;return 'success';}),false);
        assert.equal(calls,1);
        const inFlight = new AbortController();
        assert.equal(await runSystemPing('127.0.0.1',inFlight.signal,1000,'linux',async()=>{inFlight.abort();return 'success';}),false);
    });
    it('probes real IPv4 and IPv6 loopback on Linux, macOS and Windows CI', async function () {
        this.timeout(15000);
        if (!['linux','darwin','win32'].includes(process.platform)) this.skip();
        const signal = new AbortController().signal;
        assert.equal(await runSystemPing('127.0.0.1',signal,2000),true,'IPv4 loopback');
        assert.equal(await runSystemPing('::1',signal,2000),true,'IPv6 loopback');
    });
});
