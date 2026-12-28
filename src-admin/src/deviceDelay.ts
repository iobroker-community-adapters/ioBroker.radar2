/** UI-only interpretation of the existing numeric-or-string `enabled` minutes field. */
export type DelayMode = 'default' | 'manual' | 'disabled';
export interface DelayDraft {
    mode: DelayMode;
    /** The editable seconds text; hidden when using Standard or Disabled. */
    seconds: string;
    /** The last accepted legacy minutes value, including its original type. */
    enabled: unknown;
    /** Ephemeral remembered manual value; never included in the persisted device. */
    manualEnabled?: unknown;
    invalid: boolean;
}

// Match Radar2's runtime Number(string) / number / -1 normalization exactly.
const minutes = (value: unknown): number =>
    typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : -1;

export function delayMode(value: unknown): DelayMode {
    const n = minutes(value);
    return n === 0 ? 'disabled' : n > 0 ? 'manual' : 'default';
}

export function secondsText(value: unknown): string {
    if (delayMode(value) !== 'manual') {
        return '';
    }
    const seconds = minutes(value) * 60;
    // Avoid binary arithmetic noise such as 60.00000000000001. This is display only;
    // an untouched legacy value is never rounded or rewritten.
    return Number.isFinite(seconds) ? String(Number(seconds.toPrecision(15))) : String(seconds);
}

export function manualMinutes(input: string): number | undefined {
    const normalized = input.trim().replace(',', '.');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) {
        return undefined;
    }
    const seconds = Number(normalized);
    return Number.isFinite(seconds) && seconds >= 1 ? seconds / 60 : undefined;
}

export function initialDelayDraft(enabled: unknown): DelayDraft {
    return {
        mode: delayMode(enabled),
        seconds: secondsText(enabled),
        enabled,
        ...(delayMode(enabled) === 'manual' ? { manualEnabled: enabled } : {}),
        invalid: false,
    };
}

export function selectDelayMode(draft: DelayDraft, mode: DelayMode, globalMinutes: unknown): DelayDraft {
    if (mode === draft.mode) {
        return draft;
    }
    // Remember the accepted manual setting for this draft when toggling modes; do not
    // persist a new field or resurrect an incomplete/invalid input as a different delay.
    const remembered = draft.mode === 'manual' ? draft.enabled : draft.manualEnabled;
    const previous = secondsText(remembered);
    const global = secondsText(globalMinutes);
    const reuse = manualMinutes(previous) !== undefined;
    const seconds = reuse ? previous : manualMinutes(global) !== undefined ? global : '180';
    const manualEnabled = reuse ? remembered : manualMinutes(seconds);
    return {
        mode,
        seconds,
        enabled: mode === 'manual' ? manualEnabled : mode === 'disabled' ? 0 : -1,
        manualEnabled,
        invalid: false,
    };
}

export function editDelaySeconds(draft: DelayDraft, seconds: string): DelayDraft {
    if (draft.mode !== 'manual') {
        return draft;
    }
    const next = manualMinutes(seconds);
    const enabled = next === undefined || next === minutes(draft.enabled) ? draft.enabled : next;
    return {
        ...draft,
        seconds,
        enabled,
        manualEnabled: enabled,
        invalid: next === undefined,
    };
}

/** Apply the chosen delay exclusively to rows just appended by discovery. */
export function applyDelayToNewRows<T extends Record<string, unknown>>(
    existing: T[],
    appended: T[],
    draft: DelayDraft,
): T[] {
    if (
        draft.invalid ||
        (draft.mode === 'manual' &&
            (manualMinutes(draft.seconds) === undefined || delayMode(draft.enabled) !== 'manual')) ||
        appended === existing ||
        appended.length <= existing.length ||
        !existing.every((row, i) => appended[i] === row)
    ) {
        return existing;
    }
    return [...existing, ...appended.slice(existing.length).map(row => ({ ...row, enabled: draft.enabled }))];
}
