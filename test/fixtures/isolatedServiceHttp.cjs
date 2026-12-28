// Test-process preload: no real HTTP requests leave this fixture.
const Module = require('node:module');
const fs = require('node:fs');
const original = Module._load;
const trace = line => fs.appendFileSync(process.env.RADAR2_SERVICE_TRACE, line+'\n');
const accelerated = new Map([[15000,100],[60000,150],[120000,300],[3600000,150],[7200000,300],[6000000,150],[9000000,300]]);
Module._load = function(request,parent,isMain){
    if(request==='axios' && /[\\/]build[\\/]fjadapter-core\.js$/.test(parent?.filename||'')) return async(url,options)=>{
        trace('HTTP '+url);
        if(url==='https://good.example.invalid/' || url==='https://other.example.invalid/') return {data:''};
        if(url==='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml') return {data:'<Envelope><Cube><Cube time="2026-01-02"><Cube currency="USD" rate="1.125"/><Cube currency="CHF" rate="0.925"/></Cube></Cube></Envelope>'};
        if(url==='http://printer-one.invalid/DevMgmt/ConsumableConfigDyn.xml'||url==='http://printer-two.invalid/DevMgmt/ConsumableConfigDyn.xml') return {data:'<ConsumableConfigDyn/>'};
        throw new Error('Unexpected HTTP in isolated service fixture: '+url);
    };
    const result=original.call(this,request,parent,isMain);
    if(request==='./fjadapter-core' && /[\\/]build[\\/]radar2\.js$/.test(parent?.filename||'')){
        const poll=result.poll;
        result.poll=function(task,interval,signal){trace('POLL '+interval);return poll.call(this,task,accelerated.get(interval)||interval,signal)};
    }
    return result;
};
