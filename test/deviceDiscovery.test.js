'use strict';
const assert = require('node:assert/strict');
const { DeviceDiscovery, mayReadDiscovery, hasAuthenticatedAdminInstance, inventoryOnlyObservation, explicitArpArguments, DiscoveryScanLock, discoveryStatusText } = require('../build/deviceDiscovery');
const {appendDiscoverySelection}=require('../build/discoverySelection');
const now = Date.now();
const one = '02:00:00:00:00:01';
const two = '02:00:00:00:00:02';
const data = (options) => options.map(option => JSON.parse(Buffer.from(option.value,'base64url').toString('utf8')));
describe('device discovery', () => {
    it('combines fresh network observations and keeps Bluetooth identity separate', () => {
        const d = new DeviceDiscovery();
        d.network({ ipAddress: '192.0.2.1', macAddress: one, by: 'arp' }, now);
        d.network({ ipAddress: '2001:db8::1', macAddress: one, hostName: 'Test host', by: 'dhcp' }, now);
        d.network({ ipAddress: '192.0.2.1', by: 'ping' }, now);
        d.bluetooth({ address: one, btName: 'Test beacon', by: 'noble' }, now);
        const rows = data(d.options(now));
        assert.equal(rows.length, 2);
        assert.equal(rows.find(row => row.macs).ip, '192.0.2.1,2001:db8::1');
        assert.equal(rows.find(row => row.macs).name, 'Test host');
        assert.equal(rows.find(row => row.bluetooth).name, 'Test beacon');
    });
    it('never assigns a conflicting IP to either MAC', () => {
        const d = new DeviceDiscovery();
        d.network({ ipAddress: '192.0.2.2', macAddress: one, by: 'arp' }, now);
        d.network({ ipAddress: '192.0.2.2', macAddress: two, by: 'dhcp' }, now);
        assert.deepEqual(data(d.options(now)).map(row => row.ip), ['', '']);
    });
    it('rejects invalid addresses, expires results and caps cache size', () => {
        const d = new DeviceDiscovery();
        d.network({ ipAddress: 'not-an-ip', macAddress: 'not-a-mac', by: 'dhcp' }, now);
        d.bluetooth({ address: 'unknown', by: 'noble' }, now);
        assert.deepEqual(d.options(now), []);
        for (let i=0; i<1100; i++) d.network({ipAddress: `2001:db8::${i.toString(16)}`, by:'ping'}, now);
        assert.equal(d.options(now).length, 1000);
        assert.deepEqual(d.options(now+300001), []);
    });
    it('serializes explicit and periodic scans, rejects concurrent refresh, and releases on failure', async () => {
        const lock = new DiscoveryScanLock();
        let release;
        const events=[];
        const explicit=lock.start(async()=>{events.push('explicit');await new Promise(r=>release=r);events.push('end explicit');});
        assert.equal(lock.active,true);
        assert.equal(lock.start(async()=>{throw new Error('overlap');}),undefined);
        const periodic=lock.periodic(async()=>{events.push('periodic');});
        await Promise.resolve();
        assert.deepEqual(events,['explicit']);
        release(); await Promise.all([explicit,periodic]);
        assert.deepEqual(events,['explicit','end explicit','periodic']);
        await assert.rejects(lock.start(async()=>{throw new Error('failure');}),/failure/);
        assert.equal(lock.active,false);
    });
    it('routes explicit discovery only to temporary inventory while preserving regular scans and concurrent passive observations', () => {
        for (const [kind,source] of [['network','arp'],['bluetooth','noble'],['bluetooth','lescan']]) {
            assert.equal(inventoryOnlyObservation(kind,source,false,true),true);
            assert.equal(inventoryOnlyObservation(kind,source,false,false),false);
        }
        assert.equal(inventoryOnlyObservation('network','dhcp',false,true),false);
        assert.equal(inventoryOnlyObservation('bluetooth','gateway',false,true),false);
        assert.equal(inventoryOnlyObservation('network','dhcp',true,false),true);
    });
    it('localizes German search status and preserves English fallback', () => {
        assert.equal(discoveryStatusText('ARP scan completed','de'),'ARP-Suche abgeschlossen');
        assert.equal(discoveryStatusText('ARP scan completed','en'),'ARP scan completed');
        assert.equal(discoveryStatusText('cached (30-second cooldown) · ARP package missing (reinstall Radar2)','de'),'Zwischenergebnis (30 s Wartezeit) · Netzwerksuche: arp-scan fehlt (Radar2 erneut installieren)');
    });
    it('allows only explicitly configured shell-safe ARP arguments on demand', () => {
        assert.equal(explicitArpArguments('-lgq --retry=5 --timeout=400'),'-lgq --retry=5 --timeout=400');
        assert.equal(explicitArpArguments('--localnet --interface=wlan0'),'--localnet --interface=wlan0');
        for (const arg of ['',undefined,'-l; ls','-l $(ls)','-l | ls','-l\nls','-l `ls`']) assert.equal(explicitArpArguments(arg),'');
    });
    it('respects the Admin sender, administrator membership and explicitly configured no-login defaults', () => {
        const from = 'system.adapter.admin.1';
        const user = {_id:'system.user.fixture',type:'user',common:{enabled:true}};
        const group = {_id:'system.group.administrator',type:'group',common:{members:[user._id]}};
        const instance = {_id:from,type:'instance',common:{enabled:true,name:'admin'},native:{auth:false,defaultUser:'fixture',accessLimit:false}};
        assert.equal(mayReadDiscovery({from,user:'system.user.admin'}),true);
        assert.equal(mayReadDiscovery({from,user:user._id},null,user,group),true);
        assert.equal(mayReadDiscovery({from},instance,user,group),true);
        assert.equal(mayReadDiscovery({from},{...instance,native:{...instance.native,defaultUser:'admin'}}),true);
        assert.equal(mayReadDiscovery({from},{...instance,native:{...instance.native,defaultUser:user._id}},user,group),true);
        for (const msg of [{from:'system.adapter.javascript.0', user:'system.user.admin'}, {from}, {from,user:'system.user.guest'}]) {
            assert.equal(mayReadDiscovery(msg), false);
        }
        // An explicitly named guest never falls back to the configured administrator.
        assert.equal(mayReadDiscovery({from,user:'system.user.guest'},instance,user,group),false);
        for (const native of [{auth:true},{defaultUser:'guest'},{defaultUser:undefined},{accessLimit:true},{accessLimit:undefined},{accessApplyRights:true},{whiteListEnabled:true},{whiteListSettings:{default:{}}}]) {
            assert.equal(mayReadDiscovery({from},{...instance,native:{...instance.native,...native}},user,group),false);
        }
        assert.equal(mayReadDiscovery({from},{...instance,_id:'system.adapter.admin.2'},user,group),false);
        assert.equal(mayReadDiscovery({from},{...instance,common:{...instance.common,enabled:false}},user,group),false);
        assert.equal(mayReadDiscovery({from},instance,{...user,common:{enabled:false}},group),false);
        assert.equal(mayReadDiscovery({from},instance,user,{...group,common:{members:[]}}),false);
        assert.equal(mayReadDiscovery({from},instance,user,{...group,common:{...group.common,enabled:false}}),false);
        assert.equal(mayReadDiscovery({from},instance,user,null),false);
        assert.equal(hasAuthenticatedAdminInstance(from,instance),false);
        assert.equal(hasAuthenticatedAdminInstance(from,{...instance,native:{...instance.native,auth:true}}),true);
    });
    it('only adds explicit selections, preserves unsaved rows, avoids duplicates and names collisions', () => {
        const d = new DeviceDiscovery();
        d.network({ipAddress:'192.0.2.3',macAddress:one,hostName:'test',by:'dhcp'}, now);
        const selection = d.results('network',now)[0];
        const existing = [{name:'test',ip:['192.0.2.99'],enabled:15,custom:'keep'}];
        assert.equal(appendDiscoverySelection(existing,[],'network',now),existing);
        const next = appendDiscoverySelection(existing,[selection],'network',now);
        assert.equal(next.length,2);
        assert.equal(next[0],existing[0]);
        assert.deepEqual(next[1], {name:'test_2',ip:'192.0.2.3',macs:one,bluetooth:'',enabled:-1});
        assert.equal(appendDiscoverySelection(next,[selection],'network',now),next);
        assert.equal(appendDiscoverySelection(existing,[{...selection,token:'bad'}],'network',now),existing);
        assert.equal(appendDiscoverySelection(existing,[selection],'network',now+300001),existing);
    });
    it('adds multiple explicitly selected rows only from the latest requested scope', () => {
        const d=new DeviceDiscovery(); d.network({ipAddress:'192.0.2.10',macAddress:one,by:'arp'},now); d.network({ipAddress:'192.0.2.11',macAddress:two,by:'arp'},now); d.bluetooth({address:one,btName:'Gerät Привет',by:'gateway'},now);
        const n=d.results('network',now).map(row=>({...row,selected:true})); const b=d.results('bluetooth',now).map(row=>({...row,selected:true}));
        assert.equal(n.length,2); assert.equal(b.length,1);
        const selected=appendDiscoverySelection([],n,'network',now);
        assert.equal(selected.length,2);assert.ok(selected.every(row=>!row.bluetooth));
        const all=appendDiscoverySelection(selected,b,'bluetooth',now);
        assert.equal(all.length,3);assert.equal(all[2].name,'Gerät_Привет');
        assert.equal(appendDiscoverySelection(all,n,'network',now),all);
    });
});
