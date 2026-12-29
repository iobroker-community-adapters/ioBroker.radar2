'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const A = require('../build/fjadapter-core');

describe('Controller-independent wait helper', () => {
    it('resolves defaults and preserves supplied timer values without an adapter instance', async () => {
        const value = { test: true };
        assert.equal(await A.wait(0), undefined);
        assert.equal(await A.wait(0, false), false);
        assert.equal(await A.wait(0, 0), 0);
        assert.equal(await A.wait(1, value), value);
        assert.equal(await A.wait(1, Promise.resolve(value)), value);
    });
    it('still settles a bounded wait after lifecycle abort during unload', () => {
        const helper = require.resolve('../build/fjadapter-core');
        const script = `const assert = require('node:assert/strict');
            const A = require(${JSON.stringify(helper)});
            (async () => {
                await A.stop(null, () => {});
                assert.equal(A.signal.aborted, true);
                assert.equal(await A.wait(1, 'settled'), 'settled');
                process.stdout.write('settled');
            })().catch(error => { console.error(error); process.exitCode = 1; });`;
        assert.equal(execFileSync(process.execPath, ['-e', script], {encoding:'utf8',timeout:3000}), 'settled');
    });
    it('retains the negative-time next-tick path', async () => {
        const value = { test: true };
        const original = A.nextTick;
        let received;
        A.nextTick = input => { received = input; return original.call(A, input); };
        try {
            assert.equal(await A.wait(-1, value), value);
            assert.equal(received, value);
        } finally {
            A.nextTick = original;
        }
    });
});
