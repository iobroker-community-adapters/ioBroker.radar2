/**
 * Existing configurations store this switch as either a string or a boolean.
 *
 * @param value Persisted weather warning detail setting.
 */
export function isLongWeatherWarning(value: unknown): boolean {
    return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}
