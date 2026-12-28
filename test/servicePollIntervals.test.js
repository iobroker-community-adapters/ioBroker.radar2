'use strict';
const assert = require('node:assert/strict');
const {
    MIN_WEBSITE_INTERVAL_MINUTES,
    MIN_CURRENCY_INTERVAL_MINUTES,
    MAX_SERVICE_INTERVAL_MINUTES,
    explicitServiceInterval,
    effectiveServiceIntervalMs,
    serviceIntervalGroups,
} = require('../src/servicePollIntervals.ts');

describe('Per-service polling intervals', () => {
    it('validates whole-minute explicit overrides independently for websites and ECB', () => {
        assert.equal(MIN_WEBSITE_INTERVAL_MINUTES, 1);
        assert.equal(MIN_CURRENCY_INTERVAL_MINUTES, 60);
        assert.equal(MAX_SERVICE_INTERVAL_MINUTES, 35791);
        for (const [value, expected] of [[1,1],['1',1],[' 15 ',15],[35791,35791],['35791',35791]]) {
            assert.equal(explicitServiceInterval('URL',value),expected);
        }
        assert.equal(explicitServiceInterval('ECB',59),undefined);
        assert.equal(explicitServiceInterval('ECB','60'),60);
        assert.equal(explicitServiceInterval('ECB',35791),35791);
        for (const value of [undefined,null,'',' ',false,true,0,-1,'-1',1.5,'1.5','1junk','1e3','1.0','+1',Infinity,NaN,35792,'35792',{},[]]) {
            assert.equal(explicitServiceInterval('URL',value),undefined,String(value));
            assert.equal(explicitServiceInterval('ECB',value),undefined,String(value));
        }
    });
    it('preserves inherited website milliseconds and inherited legacy ECB minutes', () => {
        assert.equal(effectiveServiceIntervalMs('URL',undefined,15000,'60'),15000);
        assert.equal(effectiveServiceIntervalMs('URL','bad',32500,'0'),32500);
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,'5'),300000);
        assert.equal(effectiveServiceIntervalMs('ECB','bad',30000,'12legacy'),720000);
        assert.equal(effectiveServiceIntervalMs('ECB',59,30000,30),1800000);
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,'0'),0);
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,'bad'),0);
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,-1),0);
    });
    it('allows valid independent overrides even when the inherited ECB poll is disabled', () => {
        assert.equal(effectiveServiceIntervalMs('ECB','60',30000,'0'),3600000);
        assert.equal(effectiveServiceIntervalMs('URL','2',30000,'0'),120000);
        assert.equal(effectiveServiceIntervalMs('ECB',0,30000,'0'),0);
        assert.equal(effectiveServiceIntervalMs('URL',0,30000,'0'),30000);
    });
    it('never schedules invalid or oversized timers', () => {
        assert.equal(effectiveServiceIntervalMs('URL',undefined,2147483647,'60'),2147483647);
        for (const value of [2147483648,Infinity,NaN,0,-1,1.5]) {
            assert.equal(effectiveServiceIntervalMs('URL',undefined,value,'60'),0);
        }
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,'35791'),2147460000);
        assert.equal(effectiveServiceIntervalMs('ECB',undefined,30000,'35792'),0);
        assert.equal(effectiveServiceIntervalMs('ECB',35792,30000,'60'),3600000);
    });
    it('groups matching enabled rows by interval without interpreting enabled as the new override', () => {
        const rows = [
            { id: 'legacyURL', type:'URL', enabled: 8 },
            { id: 'fastURL', type:'URL', enabled: -1, pollIntervalMinutes:'2' },
            { id: 'sameURL', type:'URL', enabled: 13, pollIntervalMinutes:2 },
            { id: 'disabledURL', type:'URL', enabled:0, pollIntervalMinutes:2 },
            { id: 'legacyECB', type:'ECB', enabled:-1 },
            { id: 'manualECB', type:'ECB', enabled:-1, pollIntervalMinutes:'60' },
            { id: 'disabledECB', type:'ECB', enabled:0, pollIntervalMinutes:'60' },
            { id: 'printer', type:'printer', enabled:1, pollIntervalMinutes:'2' },
        ];
        const snapshot=structuredClone(rows);
        const urls = serviceIntervalGroups(rows,'URL',30000,0);
        assert.deepEqual([...urls.entries()],[[30000,[rows[0]]],[120000,[rows[1],rows[2]]]]);
        const ecb = serviceIntervalGroups(rows,'ECB',30000,'0');
        assert.deepEqual([...ecb.entries()],[[3600000,[rows[5]]]]);
        const ecbWithDefault=serviceIntervalGroups(rows,'ECB',30000,'60');
        assert.deepEqual([...ecbWithDefault.entries()],[[3600000,[rows[4],rows[5]]]]);
        assert.deepEqual(rows,snapshot);
    });
});
