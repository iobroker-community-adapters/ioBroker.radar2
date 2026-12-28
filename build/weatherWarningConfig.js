"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLongWeatherWarning = isLongWeatherWarning;
/**
 * Existing configurations store this switch as either a string or a boolean.
 *
 * @param value Persisted weather warning detail setting.
 */
function isLongWeatherWarning(value) {
    return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}
//# sourceMappingURL=weatherWarningConfig.js.map