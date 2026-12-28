'use strict';
const assert = require('node:assert/strict');
const {
    delayMode,
    secondsText,
    manualMinutes,
    initialDelayDraft,
    selectDelayMode,
    editDelaySeconds,
    applyDelayToNewRows,
} = require('../src-admin/src/deviceDelay.ts');
const { appendDiscoverySelection } = require('../build/discoverySelection');
const { DeviceDiscovery } = require('../build/deviceDiscovery');

describe('device away delay controls', () => {
    it('interprets numeric and string legacy values exactly as runtime, preserving untouched values and types', () => {
        for (const raw of [-1, -2.5, '-1', '-17', 'garbage', NaN, undefined, null, false]) {
            assert.equal(delayMode(raw), 'default');
            const draft = initialDelayDraft(raw);
            assert.ok(Object.is(draft.enabled, raw));
            assert.equal(selectDelayMode(draft, 'default', 3), draft);
        }
        for (const raw of [0, -0, '0', '0.0', '', '   ']) {
            const draft = initialDelayDraft(raw);
            assert.equal(draft.mode, 'disabled');
            assert.ok(Object.is(draft.enabled, raw));
            assert.equal(selectDelayMode(draft, 'disabled', 3), draft);
        }
        for (const [raw, seconds] of [
            [0.25, '15'],
            ['0.25', '15'],
            [1.5, '90'],
            ['2.34567', '140.7402'],
            [1234567.89, '74074073.4'],
            [0.01, '0.6'],
            ['0003', '180'],
        ]) {
            const draft = initialDelayDraft(raw);
            assert.equal(draft.mode, 'manual');
            assert.equal(draft.seconds, seconds);
            assert.equal(draft.enabled, raw);
            assert.equal(draft.invalid, false);
            assert.equal(selectDelayMode(draft, 'manual', 3), draft);
        }
    });
    it('writes seconds to unchanged legacy minutes with fractional delays below one minute', () => {
        const initial = selectDelayMode(initialDelayDraft(-1), 'manual', '3');
        assert.equal(initial.seconds, '180');
        assert.equal(initial.enabled, 3);
        const manual = editDelaySeconds(initial, '15');
        assert.equal(manual.enabled, 0.25);
        assert.equal(manual.enabled * 1000 * 60, 15000);
        assert.equal(manualMinutes('1'), 1 / 60);
        assert.equal(manualMinutes('1,5'), 0.025);
        assert.equal(manualMinutes('90.25'), 90.25 / 60);
        assert.equal(manualMinutes('7.5e2'), 12.5);
        assert.equal(editDelaySeconds(initialDelayDraft('0.25'), '15.00').enabled, '0.25');
    });
    it('preserves accepted values during invalid/empty manual drafts and restores remembered valid manual time when toggling', () => {
        const initial = initialDelayDraft('0.25');
        for (const text of ['', ' ', '0', '-1', '0.5', 'Infinity', 'NaN', '0x10', 'invalid', '1e99x', '1,2,3']) {
            const bad = editDelaySeconds(initial, text);
            assert.equal(bad.invalid, true, text);
            assert.equal(bad.seconds, text);
            assert.equal(bad.enabled, '0.25');
            const disabled = selectDelayMode(bad, 'disabled', '3');
            assert.equal(disabled.enabled, 0);
            assert.equal(disabled.invalid, false);
            const back = selectDelayMode(disabled, 'manual', '10');
            assert.equal(back.enabled, '0.25');
            assert.equal(back.seconds, '15');
            assert.equal(back.invalid, false);
        }
        const empty = editDelaySeconds(initial, '');
        assert.equal(editDelaySeconds(empty, '30').enabled, 0.5);
        const standard = selectDelayMode(initial, 'default', '3');
        assert.equal(standard.enabled, -1);
        assert.equal(selectDelayMode(standard, 'manual', '3').seconds, '15');
    });
    it('preserves tiny historical and long/decimal legacy settings even if an explicitly new value must be valid', () => {
        const tiny = initialDelayDraft('0.00001');
        assert.equal(tiny.enabled, '0.00001');
        assert.equal(tiny.seconds, '0.0006');
        assert.equal(tiny.invalid, false);
        assert.equal(editDelaySeconds(tiny, '0.0006').enabled, '0.00001');
        const huge = '123456789012.3456789';
        assert.equal(initialDelayDraft(huge).enabled, huge);
        assert.ok(Number.isFinite(Number(secondsText(huge))));
        const off = selectDelayMode(initialDelayDraft(huge), 'disabled', 3);
        assert.equal(selectDelayMode(off, 'manual', 3).enabled, huge);
        assert.equal(selectDelayMode(initialDelayDraft('unrecognized'), 'manual', '').enabled, 3);
    });
    it('batch selection applies only to actual appended rows and keeps existing rows unchanged', () => {
        const discovery = new DeviceDiscovery();
        discovery.network({ ipAddress: '192.0.2.1', name: 'Existing', by: 'arp' });
        discovery.network({ ipAddress: '192.0.2.2', name: 'New', by: 'arp' });
        discovery.network({ ipAddress: '192.0.2.3', name: 'New Other', by: 'arp' });
        const existing = [{ name: 'Existing', ip: '192.0.2.1', enabled: '-4', custom: { keep: true } }];
        const choices = discovery.results('network');
        const appended = appendDiscoverySelection(existing, choices, 'network');
        assert.equal(appended.length, 3);
        const manual = editDelaySeconds(selectDelayMode(initialDelayDraft(-1), 'manual', 3), '15');
        const applied = applyDelayToNewRows(existing, appended, manual);
        assert.equal(applied[0], existing[0]);
        assert.equal(applied[0].enabled, '-4');
        assert.deepEqual(
            applied.slice(1).map((row) => row.enabled),
            [0.25, 0.25],
        );
        assert.deepEqual(
            appended.slice(1).map((row) => row.enabled),
            [-1, -1],
        );
        assert.deepEqual(
            applyDelayToNewRows(existing, appended, initialDelayDraft(-1))
                .slice(1)
                .map((row) => row.enabled),
            [-1, -1],
        );
        assert.deepEqual(
            applyDelayToNewRows(existing, appended, selectDelayMode(manual, 'disabled', 3))
                .slice(1)
                .map((row) => row.enabled),
            [0, 0],
        );
        assert.equal(applyDelayToNewRows(existing, appended, editDelaySeconds(manual, '')), existing);
        assert.equal(applyDelayToNewRows(existing, [{ ...existing[0] }, ...appended.slice(1)], manual), existing);
        assert.equal(applyDelayToNewRows(existing, existing, manual), existing);
    });
});
