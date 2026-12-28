'use strict';
const assert=require('node:assert/strict');
const {DeviceDiscovery}=require('../build/deviceDiscovery');
const {appendDiscoverySelection,isAlreadyConfigured,validDiscoveryDraft}=require('../build/discoverySelection');
describe('Discovery modal draft selection',()=>{
    const now=Date.now();
    const d=new DeviceDiscovery();
    d.network({ipAddress:'192.0.2.1',macAddress:'02:00:00:00:00:01',hostName:'Gerät Привет',by:'arp'},now);
    d.network({ipAddress:'192.0.2.2',macAddress:'02:00:00:00:00:02',by:'arp'},now);
    d.bluetooth({address:'02:00:00:00:00:01',btName:'BLE',by:'gateway'},now);
    const n=d.results('network',now), b=d.results('bluetooth',now);
    it('adds only selected current rows, retains all existing data, and supports multi-add and Unicode',()=>{
        const original=[{name:'Gerät_Привет',ip:'example.invalid',custom:'unsaved',enabled:8}];
        const added=appendDiscoverySelection(original,n,'network',now);
        assert.equal(added.length,3); assert.equal(added[0],original[0]);
        assert.ok(added.some(r=>r.name==='Gerät_Привет_2'));
        assert.equal(appendDiscoverySelection(added,n,'network',now),added);
        assert.ok(n.every(r=>isAlreadyConfigured(r,added)));
        assert.equal(appendDiscoverySelection(added,b,'bluetooth',now).length,4);
        assert.equal(appendDiscoverySelection(original,[],'network',now),original);
    });
    it('recognizes existing BLE-only addresses without altering their historical prefix or other fields',()=>{
        for (const bluetooth of ['!02:00:00:00:00:01', ['! 02:00:00:00:00:01'], '02:00:00:00:00:02, !02:00:00:00:00:01']) {
            const old=[{name:'BLE only',bluetooth,enabled:0,custom:'keep'}];
            const before=structuredClone(old);
            assert.equal(isAlreadyConfigured(b[0],old),true);
            assert.equal(appendDiscoverySelection(old,b,'bluetooth',now),old);
            assert.deepEqual(old,before);
            assert.equal(isAlreadyConfigured(n[0],old),false);
        }
    });
    it('avoids reserved and runtime service names and normalized IDs occupied by legacy and typed services',()=>{
        const d=new DeviceDiscovery();
        ['Phone','info','_UWZ2','ECB-monitor','HP-printer','Website','Trailing-','constructor','__proto__','a'.repeat(100)].forEach((name,index)=>d.network({ipAddress:`192.0.2.${30+index}`,hostName:name,by:'arp'},now));
        const old=[{name:'Phone-',ip:'192.0.2.99'},{name:'a'.repeat(100),ip:'192.0.2.100'}];
        const config={websites:[{name:'Website',url:'https://example.invalid'}],currencies:[{name:'Euro',codes:'USD'}],printers:[{name:'Printer',address:'192.0.2.9'}]};
        const selected=d.results('network',now);
        const added=appendDiscoverySelection(old,selected,'network',now,config);
        const names=added.slice(old.length).map(row=>row.name);
        for(const name of ['Phone_2','Device_info','Device__UWZ2','Device_ECB-monitor','Device_HP-printer','Website_2','Trailing','Device_constructor','Device___proto__','a'.repeat(98)+'_2']) assert.ok(names.includes(name),name);
    });
    it('fails closed on malformed draft instead of overwriting unrelated native configuration',()=>{
        for(const value of [null,undefined,[null],[{name:5}],{name:'bad'}]) assert.equal(validDiscoveryDraft(value),false);
        const invalid=[null]; assert.equal(appendDiscoverySelection(invalid,n,'network',now),invalid);
    });
    it('rejects expired, malformed, tampered, wrong-scope and duplicate selections',()=>{
        const original=[];
        for (const [rows,kind,time] of [[n,'bluetooth',now],[n,'network',now+300001],[[{...n[0],token:'invalid'}],'network',now],[[{...n[0],ip:'192.0.2.99'}],'network',now]]) assert.equal(appendDiscoverySelection(original,rows,kind,time),original);
        assert.equal(appendDiscoverySelection(original,[n[0],n[0]],'network',now).length,1);
    });
});
