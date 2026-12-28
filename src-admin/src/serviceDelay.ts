/** UI interpretation of existing service enabled flags. The runtime still stores minutes. */
export type WebsiteDelayMode = 'default' | 'manual' | 'disabled';
export interface WebsiteDelayDraft {
    mode: WebsiteDelayMode;
    text: string;
    enabled: unknown;
    remembered: unknown;
    invalid: boolean;
}
const numeric = (value: unknown): number =>
    typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : -1;
const positive = (value: unknown): boolean => Number.isFinite(numeric(value)) && numeric(value) > 0;
export const serviceIsDisabled = (value: unknown): boolean => numeric(value) === 0;
export function initialWebsiteDelay(enabled: unknown): WebsiteDelayDraft {
    const mode = serviceIsDisabled(enabled) ? 'disabled' : numeric(enabled) > 0 ? 'manual' : 'default';
    return {
        mode,
        text: mode === 'manual' ? String(numeric(enabled)) : '',
        enabled,
        remembered: mode === 'manual' ? enabled : undefined,
        invalid: false,
    };
}
export function selectWebsiteDelay(
    draft: WebsiteDelayDraft,
    mode: WebsiteDelayMode,
    global: unknown,
): WebsiteDelayDraft {
    if (mode === draft.mode) {
        return draft;
    }
    const remembered = positive(draft.remembered) ? draft.remembered : positive(global) ? numeric(global) : 3;
    return {
        mode,
        enabled: mode === 'manual' ? remembered : mode === 'disabled' ? 0 : -1,
        remembered,
        text: mode === 'manual' ? String(numeric(remembered)) : '',
        invalid: false,
    };
}
export function editWebsiteMinutes(draft: WebsiteDelayDraft, text: string): WebsiteDelayDraft {
    if (draft.mode !== 'manual') {
        return draft;
    }
    const normalized = text.trim().replace(',', '.');
    const n = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized) ? Number(normalized) : NaN;
    const invalid = !Number.isFinite(n) || n <= 0;
    const enabled = invalid || n === numeric(draft.enabled) ? draft.enabled : n;
    return { ...draft, text, enabled, remembered: enabled, invalid };
}
