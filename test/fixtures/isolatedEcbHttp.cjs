// Preloaded ONLY for the isolated test adapter process; no requests leave the fixture.
const Module = require('node:module');
const original = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'axios' && /[\\/]build[\\/]fjadapter-core\.js$/.test(parent?.filename || '')) {
        return async (url) => {
            if (url === 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml') {
                return {
                    data: '<?xml version="1.0"?><Envelope><Cube><Cube time="2026-01-02"><Cube currency="USD" rate="1.125"/><Cube currency="CHF" rate="0.925"/><Cube currency="GBP" rate="0.825"/><Cube currency="JPY" rate="150"/></Cube></Cube></Envelope>',
                };
            }
            if (
                [
                    'http://icanhazip.com/?x=2',
                    'http://wtfismyip.com/text',
                    'http://nst.sourceforge.net/nst/tools/ip.php',
                ].includes(url)
            ) {
                return { data: '203.0.113.1' };
            }
            throw new Error('Unexpected HTTP in isolated ECB fixture');
        };
    }
    return original.call(this, request, parent, isMain);
};
