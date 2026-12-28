const assert = require('node:assert/strict');
const {
    explicitStandardAwaySeconds,
    configuredStandardAwaySeconds,
    MAX_STANDARD_AWAY_SECONDS,
} = require('../src/standardAwayDelay.ts');
describe('standard away delay seconds', () => {
    it('preserves legacy minute truncation and displays seconds without changing stored values', () => {
        for (const [raw, seconds] of [
            ['3', 180],
            ['1.5', 60],
            ['0', 60],
            [-1, 60],
            ['bad', 60],
            [10, 600],
        ])
            assert.equal(configuredStandardAwaySeconds(raw, null), seconds);
    });
    it('accepts whole explicit seconds including sub-minute values and rejects invalid settings', () => {
        for (const n of [1, 15, 59, 61, 180, MAX_STANDARD_AWAY_SECONDS]) {
            assert.equal(explicitStandardAwaySeconds(n), n);
            assert.equal(configuredStandardAwaySeconds('3', String(n)), n);
        }
        for (const bad of [null, undefined, '', 0, -1, '1.2', '2e2', NaN, Infinity, MAX_STANDARD_AWAY_SECONDS + 1])
            assert.equal(explicitStandardAwaySeconds(bad), undefined);
    });
});
