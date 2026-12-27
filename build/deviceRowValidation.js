"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isEmptyDeviceRow = isEmptyDeviceRow;
/**
 * A device row with no visible identity or address cannot be monitored. Legacy metadata is preserved.
 *
 * @param row The unchanged native configuration row.
 */
function isEmptyDeviceRow(row) {
    const hasValue = (value) => {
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
//# sourceMappingURL=deviceRowValidation.js.map