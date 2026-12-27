/** Explicit automatic mode is opt-in. The controller merges missing native defaults on upgrade. */
export const AUTOMATIC_BLUETOOTH = 'auto';
export const isAutomaticBluetooth = (mode: unknown): boolean => mode === AUTOMATIC_BLUETOOTH;

/** Minimal controller or Admin instance metadata needed for selecting a local gateway. */
export interface GatewayInstance {
    /** Full instance object ID. */
    _id?: string;
    /** Object type. */
    type?: string;
    /** Instance placement and enablement. */
    common?: {
        /** Configured enabled state. */
        enabled?: boolean;
        /** Assigned ioBroker host. */
        host?: string;
    };
}

/**
 * Only enabled BLE Gateway instances assigned to this Radar2 host can own its local controller.
 *
 * @param instances
 * @param host
 */
export function eligibleGatewayInstances(instances: readonly GatewayInstance[], host: string): string[] {
    if (!host) {
        return [];
    }
    const ids = new Set<string>();
    for (const instance of instances) {
        if (
            instance?.type === 'instance' &&
            typeof instance._id === 'string' &&
            /^system\.adapter\.ble-gateway\.\d+$/.test(instance._id) &&
            instance.common?.enabled === true &&
            instance.common.host === host
        ) {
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
export function chooseAutomaticGateway(
    instances: readonly GatewayInstance[],
    host: string,
    preferred: unknown,
): string {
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
export async function resolveBluetoothGateway(
    config: { bluetoothMethod?: unknown; blegateway?: unknown; autoGatewayInstance?: unknown },
    host: string,
    loadInstances: () => Promise<GatewayInstance[]>,
): Promise<{ automatic: boolean; gateway: string; bleEnabled: boolean }> {
    if (!isAutomaticBluetooth(config.bluetoothMethod)) {
        // eslint-disable-next-line @typescript-eslint/no-base-to-string -- preserve the historical conversion of native values exactly
        return { automatic: false, gateway: String(config.blegateway || '').trim(), bleEnabled: true };
    }
    try {
        const instances = await loadInstances();
        if (
            !Array.isArray(instances) ||
            !host ||
            instances.some(
                (instance) =>
                    !instance ||
                    typeof instance._id !== 'string' ||
                    (/^system\.adapter\.ble-gateway\.\d+$/.test(instance._id) &&
                        (instance.type !== 'instance' ||
                            typeof instance.common?.enabled !== 'boolean' ||
                            typeof instance.common.host !== 'string')),
            )
        ) {
            return { automatic: true, gateway: '', bleEnabled: false };
        }
        return {
            automatic: true,
            gateway: chooseAutomaticGateway(instances, host, config.autoGatewayInstance),
            bleEnabled: true,
        };
    } catch {
        // If ownership cannot be checked, do not start a competing local BLE scanner.
        return { automatic: true, gateway: '', bleEnabled: false };
    }
}

/**
 * Check whether the installed hcitool reports an actual HCI controller (without starting a scan).
 *
 * @param output Output from hcitool dev.
 */
export function hasLocalHciController(output: string): boolean {
    return /^\s*hci\d+\s+(?:[\da-f]{2}:){5}[\da-f]{2}/im.test(output);
}

/** Native values retained by the single source chooser. */
export interface BluetoothSourceConfig {
    /** Existing routing mode. */
    bluetoothMethod?: unknown;
    /** Existing explicit gateway. */
    blegateway?: unknown;
    /** Existing native controller index. */
    btadapterid?: unknown;
}

/**
 * Present the current source, not a default guessed from discovery results.
 *
 * @param config Existing native values.
 */
export function bluetoothSourceValue(config: BluetoothSourceConfig): string {
    if (isAutomaticBluetooth(config.bluetoothMethod)) {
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
export function selectBluetoothSource(config: BluetoothSourceConfig, value: string): BluetoothSourceConfig {
    const localId = (id: string): string | number => (typeof config.btadapterid === 'number' ? Number(id) : id);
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
export function enabledGatewayChoices(instances: readonly GatewayInstance[]): string[] {
    return [
        ...new Set(
            instances.flatMap((instance) =>
                instance?.type === 'instance' &&
                instance.common?.enabled === true &&
                typeof instance._id === 'string' &&
                /^system\.adapter\.ble-gateway\.\d+$/.test(instance._id)
                    ? [instance._id.slice('system.adapter.'.length)]
                    : [],
            ),
        ),
    ].sort((a, b) => Number(a.split('.').pop()) - Number(b.split('.').pop()));
}
