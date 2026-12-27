"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAutomaticBluetooth = exports.AUTOMATIC_BLUETOOTH = void 0;
exports.eligibleGatewayInstances = eligibleGatewayInstances;
exports.chooseAutomaticGateway = chooseAutomaticGateway;
exports.resolveBluetoothGateway = resolveBluetoothGateway;
exports.hasLocalHciController = hasLocalHciController;
exports.bluetoothSourceValue = bluetoothSourceValue;
exports.selectBluetoothSource = selectBluetoothSource;
exports.enabledGatewayChoices = enabledGatewayChoices;
/** Explicit automatic mode is opt-in. The controller merges missing native defaults on upgrade. */
exports.AUTOMATIC_BLUETOOTH = 'auto';
const isAutomaticBluetooth = (mode) => mode === exports.AUTOMATIC_BLUETOOTH;
exports.isAutomaticBluetooth = isAutomaticBluetooth;
/**
 * Only enabled BLE Gateway instances assigned to this Radar2 host can own its local controller.
 *
 * @param instances
 * @param host
 */
function eligibleGatewayInstances(instances, host) {
    if (!host) {
        return [];
    }
    const ids = new Set();
    for (const instance of instances) {
        if (instance?.type === 'instance' &&
            typeof instance._id === 'string' &&
            /^system\.adapter\.ble-gateway\.\d+$/.test(instance._id) &&
            instance.common?.enabled === true &&
            instance.common.host === host) {
            ids.add(instance._id.slice('system.adapter.'.length));
        }
    }
    return [...ids].sort((a, b) => Number(a.split('.').pop()) - Number(b.split('.').pop()));
}
/**
 * An unavailable preference is not written back; the first eligible local gateway is used.
 *
 * @param instances
 * @param host
 * @param preferred
 */
function chooseAutomaticGateway(instances, host, preferred) {
    const choices = eligibleGatewayInstances(instances, host);
    return typeof preferred === 'string' && choices.includes(preferred) ? preferred : choices[0] || '';
}
/**
 * Legacy configurations, including unknown and missing mode, are never reinterpreted.
 *
 * @param config
 * @param config.bluetoothMethod
 * @param config.blegateway
 * @param config.autoGatewayInstance
 * @param host
 * @param loadInstances
 */
async function resolveBluetoothGateway(config, host, loadInstances) {
    if (!(0, exports.isAutomaticBluetooth)(config.bluetoothMethod)) {
        // eslint-disable-next-line @typescript-eslint/no-base-to-string -- preserve the historical conversion of native values exactly
        return { automatic: false, gateway: String(config.blegateway || '').trim(), bleEnabled: true };
    }
    try {
        const instances = await loadInstances();
        if (!Array.isArray(instances) ||
            !host ||
            instances.some((instance) => !instance ||
                typeof instance._id !== 'string' ||
                (/^system\.adapter\.ble-gateway\.\d+$/.test(instance._id) &&
                    (instance.type !== 'instance' ||
                        typeof instance.common?.enabled !== 'boolean' ||
                        typeof instance.common.host !== 'string')))) {
            return { automatic: true, gateway: '', bleEnabled: false };
        }
        return {
            automatic: true,
            gateway: chooseAutomaticGateway(instances, host, config.autoGatewayInstance),
            bleEnabled: true,
        };
    }
    catch {
        // If ownership cannot be checked, do not start a competing local BLE scanner.
        return { automatic: true, gateway: '', bleEnabled: false };
    }
}
/**
 * Check whether the installed hcitool reports an actual HCI controller (without starting a scan).
 *
 * @param output Output from hcitool dev.
 */
function hasLocalHciController(output) {
    return /^\s*hci\d+\s+(?:[\da-f]{2}:){5}[\da-f]{2}/im.test(output);
}
/**
 * Present the current source, not a default guessed from discovery results.
 *
 * @param config Existing native values.
 */
function bluetoothSourceValue(config) {
    if ((0, exports.isAutomaticBluetooth)(config.bluetoothMethod)) {
        return 'auto';
    }
    if (typeof config.blegateway === 'string' && config.blegateway.trim()) {
        return `gateway:${config.blegateway.trim()}`;
    }
    const id = config.btadapterid;
    if (id === '-1' || id === -1) {
        return 'local:auto';
    }
    if ((typeof id === 'string' || typeof id === 'number') && /^(?:0|[1-9]\d{0,8})$/.test(String(id))) {
        return `local:${id}`;
    }
    return 'saved';
}
/**
 * Apply explicit source selection. Leave unrelated settings and legacy preferences alone.
 *
 * @param config Existing native values.
 * @param value Confirmed selectable source.
 */
function selectBluetoothSource(config, value) {
    const localId = (id) => (typeof config.btadapterid === 'number' ? Number(id) : id);
    if (value === 'auto') {
        return { bluetoothMethod: 'auto', btadapterid: localId('-1') };
    }
    if (value === 'local:auto') {
        return { bluetoothMethod: 'configured', blegateway: '', btadapterid: localId('-1') };
    }
    if (/^local:(?:0|[1-9]\d{0,8})$/.test(value)) {
        return { bluetoothMethod: 'configured', blegateway: '', btadapterid: localId(value.slice(6)) };
    }
    if (/^gateway:ble-gateway\.\d+$/.test(value)) {
        return { bluetoothMethod: 'configured', blegateway: value.slice(8) };
    }
    return {};
}
/**
 * Explicit selections can include enabled remote Gateway instances; automatic routing cannot.
 *
 * @param instances Current Admin instance objects.
 */
function enabledGatewayChoices(instances) {
    return [
        ...new Set(instances.flatMap((instance) => instance?.type === 'instance' &&
            instance.common?.enabled === true &&
            typeof instance._id === 'string' &&
            /^system\.adapter\.ble-gateway\.\d+$/.test(instance._id)
            ? [instance._id.slice('system.adapter.'.length)]
            : [])),
    ].sort((a, b) => Number(a.split('.').pop()) - Number(b.split('.').pop()));
}
//# sourceMappingURL=bluetoothConfig.js.map