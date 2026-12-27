'use strict';
const assert=require('node:assert/strict');
const {eligibleGatewayInstances,chooseAutomaticGateway,resolveBluetoothGateway,hasLocalHciController}=require('../build/bluetoothConfig');
const make=(n,host='local',enabled=true,type='instance',adapter='ble-gateway')=>({_id:`system.adapter.${adapter}.${n}`,type,common:{host,enabled}});
const instances=[make(10),make(2),make(0,'remote'),make(1,'local',false),make(3,'local',true,'instance','other'),make(2)];
describe('Backward compatible automatic Bluetooth configuration',()=>{
    it('never queries or changes legacy/absent/unknown mode configurations, even if gateway is remote, disabled or unavailable',async()=>{
        for(const mode of [undefined,null,'configured','legacy','unknown','']) for(const gateway of ['', 'ble-gateway.99',' ble-gateway.3 ']) {
            let calls=0;
            const config={bluetoothMethod:mode,blegateway:gateway,hcionly:true,btadapterid:'2',l2ponly:false};const before=structuredClone(config);
            const plan=await resolveBluetoothGateway(config,'local',async()=>{calls++;return instances});
            assert.deepEqual(plan,{automatic:false,gateway:gateway.trim(),bleEnabled:true});assert.equal(calls,0);assert.deepEqual(config,before);
        }
    });
    it('offers only enabled local installed gateway instances in numeric order',()=>{
        assert.deepEqual(eligibleGatewayInstances(instances,'local'),['ble-gateway.2','ble-gateway.10']);
        assert.deepEqual(eligibleGatewayInstances(instances,'remote'),['ble-gateway.0']);
        assert.deepEqual(eligibleGatewayInstances(instances,'unknown'),[]);
        assert.equal(chooseAutomaticGateway(instances,'local','ble-gateway.10'),'ble-gateway.10');
        for(const pref of ['','ble-gateway.0','ble-gateway.1','ble-gateway.99']) assert.equal(chooseAutomaticGateway(instances,'local',pref),'ble-gateway.2');
    });
    it('automatically chooses zero/one/multiple local instances and remains stable on restart without config mutation',async()=>{
        for(const [list,preference,gateway] of [[[],'ble-gateway.3',''],[[make(4)],'','ble-gateway.4'],[instances,'ble-gateway.10','ble-gateway.10'],[instances,'ble-gateway.99','ble-gateway.2']]) {
            const config={bluetoothMethod:'auto',blegateway:'ble-gateway.99',autoGatewayInstance:preference,hcionly:false};const before=structuredClone(config);
            for(let restart=0;restart<2;restart++) assert.deepEqual(await resolveBluetoothGateway(config,'local',async()=>list),{automatic:true,gateway,bleEnabled:true});
            assert.deepEqual(config,before);
        }
    });
    it('uses the existing hcitool path only if an actual controller is listed',()=>{
        assert.equal(hasLocalHciController('Devices:\n\thci0\t02:00:00:00:00:01\n'),true);
        assert.equal(hasLocalHciController('Devices:\n'),false);
        assert.equal(hasLocalHciController('hcitool: not found'),false);
    });
    it('fails closed on unavailable or malformed instance ownership; never starts competing local BLE',async()=>{
        const config={bluetoothMethod:'auto',blegateway:'ble-gateway.9'};
        for(const load of [async()=>{throw Error('offline')},async()=>null,async()=>[{_id:'system.adapter.ble-gateway.0'}]]) assert.deepEqual(await resolveBluetoothGateway(config,'local',load),{automatic:true,gateway:'',bleEnabled:false});
        assert.deepEqual(await resolveBluetoothGateway(config,'',async()=>[]),{automatic:true,gateway:'',bleEnabled:false});
    });
});

describe('Single Bluetooth source chooser', () => {
    const { bluetoothSourceValue, selectBluetoothSource, enabledGatewayChoices } = require('../build/bluetoothConfig');
    it('represents legacy source exactly even when no options are discovered', () => {
        assert.equal(bluetoothSourceValue({ btadapterid: '-1' }), 'local:auto');
        assert.equal(bluetoothSourceValue({ btadapterid: 2 }), 'local:2');
        assert.equal(bluetoothSourceValue({ btadapterid: 2, blegateway: 'ble-gateway.42' }), 'gateway:ble-gateway.42');
        assert.equal(bluetoothSourceValue({ bluetoothMethod: 'auto', blegateway: 'ble-gateway.42' }), 'auto');
        assert.equal(bluetoothSourceValue({ btadapterid: '' }), 'saved');
    });
    it('only explicit selections produce coherent typed native changes', () => {
        assert.deepEqual(selectBluetoothSource({btadapterid:'2'},'local:auto'), {bluetoothMethod:'configured',blegateway:'',btadapterid:'-1'});
        assert.deepEqual(selectBluetoothSource({btadapterid:2},'local:0'), {bluetoothMethod:'configured',blegateway:'',btadapterid:0});
        assert.deepEqual(selectBluetoothSource({btadapterid:2},'gateway:ble-gateway.7'), {bluetoothMethod:'configured',blegateway:'ble-gateway.7'});
        assert.deepEqual(selectBluetoothSource({btadapterid:'2'},'auto'), {bluetoothMethod:'auto',btadapterid:'-1'});
        assert.deepEqual(selectBluetoothSource({},'gateway:fake'), {});
    });
    it('includes enabled remote gateways for a manual selection, never disabled ones', () => {
        const gateway = (id, host, enabled) => ({_id:'system.adapter.ble-gateway.'+id,type:'instance',common:{host,enabled}});
        assert.deepEqual(enabledGatewayChoices([gateway(5,'remote',true),gateway(2,'local',true),gateway(3,'local',false)]),['ble-gateway.2','ble-gateway.5']);
    });
});
