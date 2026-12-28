'use strict';
const assert = require('node:assert/strict');
const {
    initialWebsiteDelay,
    selectWebsiteDelay,
    editWebsiteMinutes,
    serviceIsDisabled,
} = require('../src-admin/src/serviceDelay.ts');
describe('website and printer service controls', () => {
    it('matches legacy flags and preserves their stored types until changed', () => {
        for (const [raw, mode] of [
            [-1, 'default'],
            ['-4', 'default'],
            [null, 'default'],
            [undefined, 'default'],
            ['bad', 'default'],
            [0, 'disabled'],
            ['0', 'disabled'],
            ['', 'disabled'],
            ['  ', 'disabled'],
            [0.25, 'manual'],
            ['0003', 'manual'],
        ]) {
            const draft = initialWebsiteDelay(raw);
            assert.equal(draft.mode, mode);
            assert.equal(draft.enabled, raw);
            assert.equal(selectWebsiteDelay(draft, mode, 3), draft);
            assert.equal(serviceIsDisabled(raw), mode === 'disabled');
        }
    });
    it('manual minutes use the actual global default and retain decimal precision and accepted values', () => {
        const initial = selectWebsiteDelay(initialWebsiteDelay(-1), 'manual', '2.5');
        assert.equal(initial.enabled, 2.5);
        assert.equal(initial.text, '2.5');
        assert.equal(editWebsiteMinutes(initial, '1,25').enabled, 1.25);
        assert.equal(editWebsiteMinutes(initialWebsiteDelay('0.25'), '0.250').enabled, '0.25');
        for (const text of ['', '0', '-1', 'Infinity', '0x10', '1e999', '1,2,3']) {
            const invalid = editWebsiteMinutes(initial, text);
            assert.ok(invalid.invalid);
            assert.equal(invalid.enabled, 2.5);
            const off = selectWebsiteDelay(invalid, 'disabled', 9);
            assert.equal(off.enabled, 0);
            assert.equal(selectWebsiteDelay(off, 'manual', 9).enabled, 2.5);
        }
        assert.equal(selectWebsiteDelay(initial, 'default', 9).enabled, -1);
    });
});
