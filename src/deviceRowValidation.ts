/**
 * A device row with no visible identity or address cannot be monitored. Legacy metadata is preserved.
 *
 * @param row The unchanged native configuration row.
 */
export function isEmptyDeviceRow(row: Record<string, unknown>): boolean {
    const hasValue = (value: unknown): boolean => {
        if (Array.isArray(value)) {
            return value.some(hasValue);
        }
        if (typeof value === 'string') {
            return value.trim().length > 0;
        }
        return value != null;
    };
    return !['name', 'ip', 'macs', 'bluetooth'].some((field) => hasValue(row[field]));
}
