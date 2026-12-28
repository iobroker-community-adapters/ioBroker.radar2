'use strict';
const assert = require('node:assert/strict');
const {
    explicitInkInterval,
    legacyInkInterval,
    inkIntervalGroups,
    MIN_INK_INTERVAL_MINUTES,
    MAX_INK_INTERVAL_MINUTES,
} = require('../src/printerIntervals.ts');
describe('HP ink polling intervals', () => {
    it('validates explicit intervals while preserving the original global normalization', () => {
        assert.equal(MIN_INK_INTERVAL_MINUTES, 100);
        assert.equal(MAX_INK_INTERVAL_MINUTES, 35791);
        for (const raw of [undefined, null, '', 99, 0, -1, '1e2', '100.1', '100bad', Infinity, NaN, 35792])
            assert.equal(explicitInkInterval(raw), undefined);
        for (const raw of [100, '0100', 720, '720', 35791]) assert.equal(explicitInkInterval(raw), Number(raw));
        assert.equal(legacyInkInterval('720'), 720);
        assert.equal(legacyInkInterval('30'), 100);
        assert.equal(legacyInkInterval('720old'), 720);
        assert.ok(Number.isNaN(legacyInkInterval('invalid')));
    });
    it('groups only active HP printers, retaining global cadence and ignoring old enabled magnitudes', () => {
        const a = { type: 'printer', enabled: -1 };
        const b = { type: 'printer', enabled: 42, inkIntervalMinutes: '100' };
        const c = { type: 'printer', enabled: 0, inkIntervalMinutes: 300 };
        const d = { type: 'printer', enabled: 10 };
        const e = { type: 'URL', enabled: 1 };
        assert.deepEqual(
            [...inkIntervalGroups([a, b, c, d, e], 720)],
            [
                [720, [a, d]],
                [100, [b]],
            ],
        );
        assert.deepEqual([...inkIntervalGroups([a, b, c, d, e], NaN)], [[100, [b]]]);
    });
});
