'use strict';
const assert = require('node:assert/strict');
const { recordWebsiteCheck, websitePresence } = require('../src/websitePolling.ts');

describe('explicit website polling evidence and away grace', () => {
    it('does not expire a healthy result during a longer cadence, skipped tick or pending check', () => {
        assert.equal(websitePresence(undefined, 60_000, 1), false);
        const evidence = recordWebsiteCheck(undefined, true, 60_000);
        assert.deepEqual(evidence, { lastSuccessMs: 60_000 });
        assert.equal(websitePresence(evidence, 60_000, 1), true);
        assert.equal(websitePresence(evidence, 600_000, 1), true);
        assert.equal(websitePresence(evidence, 60_000_000, 1), true);
    });
    it('does not fabricate presence when the first completed check fails', () => {
        const failed = recordWebsiteCheck(undefined, false, 1_000);
        assert.equal(failed.lastSuccessMs, undefined);
        assert.equal(failed.failureSinceMs, 1_000);
        assert.equal(websitePresence(failed, 1_000, 10), false);
        assert.equal(websitePresence(failed, 600_000, 10), false);
    });
    it('starts away grace on first failure, does not renew during consecutive failures, and accepts fractional grace', () => {
        const healthy = recordWebsiteCheck(undefined, true, 10_000);
        const failed = recordWebsiteCheck(healthy, false, 600_000);
        assert.deepEqual(healthy, { lastSuccessMs: 10_000 });
        assert.equal(failed.lastSuccessMs, 10_000);
        assert.equal(failed.failureSinceMs, 600_000);
        assert.equal(websitePresence(failed, 600_000, 1), true);
        assert.equal(websitePresence(failed, 660_000, 1), true);
        assert.equal(websitePresence(failed, 660_001, 1), false);
        assert.equal(websitePresence(failed, 615_001, 0.25), false);
        const stillFailed = recordWebsiteCheck(failed, false, 900_000);
        assert.deepEqual(stillFailed, failed);
        assert.equal(websitePresence(stillFailed, 900_000, 1), false);
    });
    it('recovery resets grace and retains the actual observation time, never an invented success', () => {
        const success = recordWebsiteCheck(recordWebsiteCheck(undefined, false, 1_000), true, 15_000);
        assert.deepEqual(success, { lastSuccessMs: 15_000 });
        assert.equal(websitePresence(success, 900_000, 1), true);
        const failure = recordWebsiteCheck(success, false, 900_000);
        assert.equal(failure.failureSinceMs, 900_000);
        assert.equal(failure.lastSuccessMs, 15_000);
        assert.equal(websitePresence(failure, 900_000, 1), true);
        assert.equal(recordWebsiteCheck(success, false, NaN), success);
    });
});
