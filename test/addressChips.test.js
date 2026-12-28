'use strict';
const assert = require('node:assert/strict');
const { addressEntries, displayAddress, addAddresses, removeAddress, normalizeAddress } = require('../src-admin/src/addressChipValues.ts');
const { isLongWeatherWarning } = require('../build/weatherWarningConfig');

describe('Known address chips', () => {
    it('keeps array entries, duplicates, old tokens and original order on edit', () => {
        const list = ['192.0.2.1', 'legacy-hostname', '192.0.2.1', '', 'FE80::1'];
        assert.equal(addressEntries(list), list);
        assert.deepEqual(addressEntries(list).map(v=>displayAddress(v,list)), list);
        assert.equal(addAddresses(list,'192.0.2.1','network').value,list);
        assert.deepEqual(addAddresses(list,'fe80::1','network').value,[...list,'fe80::1']);
        const added=addAddresses(list,'192.0.2.2, 02-00-00-AB-CD-EF\n192.0.2.2','network');
        assert.deepEqual(added.invalid,[]);
        assert.deepEqual(added.value,[...list,'192.0.2.2','02:00:00:ab:cd:ef']);
        assert.deepEqual(removeAddress(list, 0),list.slice(1));
        assert.equal(list.length,5);
    });
    it('parses old string lists for display without rewriting the original tokens', () => {
        const list="['192.0.2.1', 'unknown-old-token', '192.0.2.1']";
        assert.deepEqual(addressEntries(list).map(v=>displayAddress(v,list)),['192.0.2.1','unknown-old-token','192.0.2.1']);
        assert.equal(addAddresses(list,'192.0.2.1','network').value,list);
        assert.equal(addAddresses(list,'192.0.2.2\n192.0.2.3','network').value,list+',192.0.2.2,192.0.2.3');
        const removed=removeAddress(list,1);
        assert.equal(typeof removed,'string');
        assert.deepEqual(addressEntries(removed).map(v=>displayAddress(v,removed)),['192.0.2.1','192.0.2.1']);
    });
    it('does not silently activate or disable periodic ARP through empty-list conversion', () => {
        const empty=[];
        assert.equal(addAddresses(empty,' , \n ','network').value,empty);
        assert.equal(addAddresses('',' , \n ','network').value,'');
        assert.equal(removeAddress('192.0.2.1',0),'');
        assert.deepEqual(removeAddress(['192.0.2.1'],0),[]);
        assert.equal(removeAddress('192.0.2.1,',0),'[]'); // one retained legacy blank entry, not an empty list
        assert.equal(removeAddress('[]',0),'');
        assert.deepEqual(addressEntries(''),[]);
        assert.deepEqual(addressEntries('[]'),['[]']);
    });
    it('accepts valid IPv4, IPv6 and canonical MAC notation only for the corresponding lists', () => {
        for(const [v,canonical] of [['192.0.2.4','192.0.2.4'],['::1','::1'],['2001:0db8:0:0::2','2001:db8::2'],['::ffff:192.0.2.1','::ffff:c000:201'],['fe80::a%ETH0.1','fe80::a%eth0.1'],['fe80::a%eth:0','fe80::a%eth:0']]) {
            assert.equal(normalizeAddress(v,'network'),canonical);
            assert.equal(normalizeAddress(v,'bluetooth'),undefined);
        }
        for (const v of ['AA:BB:CC:DD:EE:FF','AA-BB-CC-DD-EE-FF','aabb.ccdd.eeff','AABBCCDDEEFF']) {
            assert.equal(normalizeAddress(v,'network'),'aa:bb:cc:dd:ee:ff');
            assert.equal(normalizeAddress(v,'bluetooth'),'aa:bb:cc:dd:ee:ff');
        }
        for (const v of ['999.1.1.1','192.168.01.2','2001:::1','fe80::1%','fe80::1%bad~zone','[::1]:80','https://example.test','invalid','aa:bb:cc:dd:ee']) {
            assert.equal(normalizeAddress(v,'network'),undefined,v);
        }
        assert.deepEqual(addAddresses([], '2001:db8::1 2001:0db8:0:0:0:0:0:1', 'network').value,['2001:db8::1']);
    });
    it('deduplicates equivalent new addresses only against effective runtime keys', () => {
        const long='2001:0db8:0:0:0:0:0:1';
        const short='2001:db8::1';
        assert.deepEqual(addAddresses([],`${long} ${short}`,'network').value,[short]);
        const saved=[long,'AA:BB:CC:DD:EE:FF'];
        assert.deepEqual(addAddresses(saved,`${short} aa:bb:cc:dd:ee:ff`,'network').value,[...saved,short,'aa:bb:cc:dd:ee:ff']);
        assert.equal(addAddresses(`${long},AA:BB:CC:DD:EE:FF`,`${short} aa:bb:cc:dd:ee:ff`,'network').value,`${long},AA:BB:CC:DD:EE:FF,${short},aa:bb:cc:dd:ee:ff`);
        assert.equal(addAddresses("['AA:BB:CC:DD:EE:FF']",'aa:bb:cc:dd:ee:ff','bluetooth').value,"['AA:BB:CC:DD:EE:FF']");
        assert.deepEqual(addAddresses(['AA:BB:CC:DD:EE:FF'],'aa:bb:cc:dd:ee:ff','bluetooth').value,['AA:BB:CC:DD:EE:FF','aa:bb:cc:dd:ee:ff']);
        assert.deepEqual(addAddresses([short],long,'network').value,[short]);
    });
    it('rejects malformed or mixed-invalid paste atomically and never deduplicates existing data', () => {
        const list=['AA:BB:CC:DD:EE:FF','AA:BB:CC:DD:EE:FF'];
        assert.deepEqual(addAddresses(list,'02:00:00:00:00:01, no','bluetooth'),{value:list,invalid:['no']});
        assert.deepEqual(addAddresses(list,'aa-bb-cc-dd-ee-ff','bluetooth').value,[...list,'aa:bb:cc:dd:ee:ff']);
        assert.equal(addAddresses('AA:BB:CC:DD:EE:FF','aa-bb-cc-dd-ee-ff','bluetooth').value,'AA:BB:CC:DD:EE:FF');
        assert.deepEqual(addAddresses(list,'02:00:00:00:00:01 02:00:00:00:00:01','bluetooth').value,[...list,'02:00:00:00:00:01']);
        assert.deepEqual(removeAddress(list,0),[list[1]]);
    });
});

describe('Weather warning details', () => {
    it('correctly distinguishes boolean and string false from true; unknown values are Short', () => {
        for(const v of [true,'true',' TRUE ']) assert.equal(isLongWeatherWarning(v),true);
        for(const v of [false,'false','FALSE',' false ','','0','1',0,1,'yes',null,undefined,[],{}]) assert.equal(isLongWeatherWarning(v),false);
    });
});
