'use strict';
const assert = require('node:assert/strict');
const { localDiscoveryTargets, parseLocalNeighbors, localPingArguments, localPingReply, scanLocalNetwork } = require('../build/localNetworkDiscovery');
const { DeviceDiscovery } = require('../build/deviceDiscovery');
const MAC = '02:00:00:00:00:01';
const nic = (address,cidr,netmask,extra={}) => ({address,cidr:address+'/'+cidr,netmask,mac:MAC,internal:false,family:'IPv4',...extra});
describe('built-in network discovery', () => {
    it('sweeps only actual private attached subnet hosts, excluding own, network and broadcast addresses', () => {
        const one=nic('192.168.10.2',29,'255.255.255.248');
        const result=localDiscoveryTargets({
            eth0:[one], duplicate:[one], wlan0:[nic('192.168.10.3',29,'255.255.255.248')],
            external:[nic('203.0.113.1',24,'255.255.255.0')],
            loopback:[nic('127.0.0.1',8,'255.0.0.0',{internal:true})],
            tunnel:[nic('10.0.0.2',32,'255.255.255.255',{mac:'00:00:00:00:00:00'})],
            bad:[nic('10.0.1.2',24,'255.0.0.0')], ipv6:[nic('fd00::1',64,'ffff:ffff:ffff:ffff::')]
        });
        assert.deepEqual(result,{addresses:['192.168.10.1','192.168.10.4','192.168.10.5','192.168.10.6'],limited:false});
    });
    it('bounds large and multiple network scans to 512 private local IPs and labels partial range', () => {
        const result=localDiscoveryTargets({a:[nic('10.1.2.3',8,'255.0.0.0')],b:[nic('192.168.2.1',16,'255.255.0.0')],c:[nic('172.16.0.1',24,'255.255.255.0')]});
        assert.equal(result.addresses.length,512);
        assert.equal(result.limited,true);
        assert.ok(result.addresses.slice(0,255).every(ip=>ip.startsWith('10.1.2.')));
        assert.ok(!result.addresses.includes('10.1.2.3'));
    });
    it('parses Linux, macOS and Windows neighbor formats and rejects multicast, unresolved and conflicting addresses', () => {
        const table=parseLocalNeighbors([
            '192.168.1.1 dev eth0 lladdr 02:00:00:00:00:01 REACHABLE',
            'hostname (192.168.1.2) at 2:0:0:0:0:2 on en0 ifscope [ethernet]',
            '  192.168.1.3          02-00-00-00-00-03     dynamic',
            '192.168.1.4 dev eth0 FAILED', '? (192.168.1.5) at (incomplete) on en0',
            '192.168.1.6  ff-ff-ff-ff-ff-ff static',
            '192.168.1.7  00-00-00-00-00-00 static',
            '192.168.1.8 dev eth0 lladdr 02:00:00:00:00:08 STALE',
            '192.168.1.8 dev eth1 lladdr 02:00:00:00:00:09 STALE',
            '192.168.1.8 dev eth0 lladdr 02:00:00:00:00:08 STALE',
            'Interface: 192.168.1.10 --- 0x7'
        ].join('\n'));
        assert.deepEqual([...table],[['192.168.1.1',MAC],['192.168.1.2','02:00:00:00:00:02'],['192.168.1.3','02:00:00:00:00:03']]);
    });
    it('uses platform-specific ping deadlines and rejects Windows unreachable messages', () => {
        assert.deepEqual(localPingArguments('192.168.1.1','linux'),['-n','-c','1','-W','1','192.168.1.1']);
        assert.deepEqual(localPingArguments('192.168.1.1','darwin'),['-n','-c','1','-W','1000','192.168.1.1']);
        assert.deepEqual(localPingArguments('192.168.1.1','win32'),['-n','1','-w','1000','192.168.1.1']);
        assert.equal(localPingReply('Reply: Destination host unreachable.','win32'),false);
        assert.equal(localPingReply('Antwort von 192.168.1.1: Bytes=32 Zeit=1ms TTL=64','win32'),true);
        assert.equal(localPingReply(undefined,'linux'),false);
        assert.equal(localPingReply('success','darwin'),true);
    });
    it('finds unknown responsive hosts and fresh ARP-only hosts, but not unchanged stale neighbors', async () => {
        const iface={eth0:[nic('192.168.1.2',29,'255.255.255.248')]};
        const before=new Map([['192.168.1.4','02:00:00:00:00:04']]);
        const after=new Map([...before,['192.168.1.1',MAC],['192.168.1.3','02:00:00:00:00:03'],['10.0.0.1','02:00:00:00:00:09']]);
        let calls=0;
        const result=await scanLocalNetwork(new AbortController().signal,iface,async ip=>['127.0.0.1','192.168.1.1','192.168.1.5'].includes(ip),async()=>calls++?after:before);
        assert.deepEqual(result.observations,[{ipAddress:'192.168.1.1',macAddress:MAC,by:'ping'},{ipAddress:'192.168.1.3',macAddress:'02:00:00:00:00:03',by:'neighbor'},{ipAddress:'192.168.1.5',macAddress:undefined,by:'ping'}]);
        const inventory=new DeviceDiscovery(); result.observations.forEach(o=>inventory.network(o));
        assert.equal(inventory.results('network').length,3);
        assert.equal(result.status,'Local network search completed');
    });
    it('keeps bounded probe concurrency and aborts without scanning further addresses', async () => {
        const a=new AbortController();let pending=0,max=0,calls=0;
        const result=scanLocalNetwork(a.signal,{eth0:[nic('192.168.1.2',24,'255.255.255.0')]},async(ip,signal)=>{
            if(ip==='127.0.0.1')return true;
            calls++;pending++;max=Math.max(max,pending);
            await new Promise(resolve=>setTimeout(resolve,1));pending--;
            if(calls>=32)a.abort();
            return !signal.aborted;
        },async()=>new Map());
        await assert.rejects(result,/abort/i);
        assert.ok(max<=32 && calls<=32);
    });
    it('does not launch a sweep if system ping is unavailable or no local subnet exists',async()=>{
        const signal=new AbortController().signal;let calls=0;
        const probe=async()=>{calls++;return false;};
        assert.equal((await scanLocalNetwork(signal,{},probe)).status,'No eligible local IPv4 network');
        assert.equal((await scanLocalNetwork(signal,{eth0:[nic('192.168.1.2',24,'255.255.255.0')]},probe)).status,'Local network search: ping unavailable');
        assert.equal(calls,1);
    });
});
