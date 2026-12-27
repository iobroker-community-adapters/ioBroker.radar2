import type { AdapterInstance } from '@iobroker/adapter-core';
import {
    DeviceManagement,
    type DeviceInfo,
    type DeviceLoadContext,
    type DeviceDetails,
    type DeviceStatus,
    type InstanceDetails,
} from '@iobroker/dm-utils';
import { stateDefinition } from './objectHierarchy';

/** A view of already validated, initialized Radar2 presence devices. No scans or writes. */
export interface PresenceDevice {
    /** Stable local channel ID. */
    id: string;
    /** Radar2 presence timeout, zero for disabled. */
    enabled: number;
    /** Validated presence/availability category. */
    type: 'IP' | 'BT' | 'URL';
    /** Configured methods, never hardware addresses. */
    methods: string[];
}

interface UnavailableDetails {
    error: string;
}
const labels = {
    present: {
        en: 'Present',
        de: 'Anwesend',
        ru: 'Присутствует',
        pt: 'Presente',
        nl: 'Aanwezig',
        fr: 'Présent',
        it: 'Presente',
        es: 'Presente',
        pl: 'Obecny',
        uk: 'Присутній',
        'zh-cn': '在场',
    },
    absent: {
        en: 'Absent',
        de: 'Abwesend',
        ru: 'Отсутствует',
        pt: 'Ausente',
        nl: 'Afwezig',
        fr: 'Absent',
        it: 'Assente',
        es: 'Ausente',
        pl: 'Nieobecny',
        uk: 'Відсутній',
        'zh-cn': '不在场',
    },
    reachable: {
        en: 'Reachable',
        de: 'Erreichbar',
        ru: 'Доступен',
        pt: 'Acessível',
        nl: 'Bereikbaar',
        fr: 'Accessible',
        it: 'Raggiungibile',
        es: 'Accesible',
        pl: 'Dostępny',
        uk: 'Доступний',
        'zh-cn': '可访问',
    },
    unreachable: {
        en: 'Unreachable',
        de: 'Nicht erreichbar',
        ru: 'Недоступен',
        pt: 'Inacessível',
        nl: 'Onbereikbaar',
        fr: 'Inaccessible',
        it: 'Non raggiungibile',
        es: 'Inaccesible',
        pl: 'Niedostępny',
        uk: 'Недоступний',
        'zh-cn': '无法访问',
    },
    disabled: {
        en: 'Disabled',
        de: 'Deaktiviert',
        ru: 'Отключено',
        pt: 'Desativado',
        nl: 'Uitgeschakeld',
        fr: 'Désactivé',
        it: 'Disattivato',
        es: 'Desactivado',
        pl: 'Wyłączony',
        uk: 'Вимкнено',
        'zh-cn': '已禁用',
    },
    unknown: {
        en: 'Unknown',
        de: 'Unbekannt',
        ru: 'Неизвестно',
        pt: 'Desconhecido',
        nl: 'Onbekend',
        fr: 'Inconnu',
        it: 'Sconosciuto',
        es: 'Desconocido',
        pl: 'Nieznany',
        uk: 'Невідомо',
        'zh-cn': '未知',
    },
    lastSeen: {
        en: 'Last seen',
        de: 'Zuletzt erkannt',
        ru: 'Последнее обнаружение',
        pt: 'Última deteção',
        nl: 'Laatst gezien',
        fr: 'Dernière détection',
        it: 'Ultimo rilevamento',
        es: 'Última detección',
        pl: 'Ostatnie wykrycie',
        uk: 'Останнє виявлення',
        'zh-cn': '上次检测时间',
    },
    unavailable: {
        en: 'Device unavailable',
        de: 'Gerät nicht verfügbar',
        ru: 'Устройство недоступно',
        pt: 'Dispositivo indisponível',
        nl: 'Apparaat niet beschikbaar',
        fr: 'Appareil indisponible',
        it: 'Dispositivo non disponibile',
        es: 'Dispositivo no disponible',
        pl: 'Urządzenie niedostępne',
        uk: 'Пристрій недоступний',
        'zh-cn': '设备不可用',
    },
    methods: {
        en: 'Configured detection methods',
        de: 'Konfigurierte Erkennungsmethoden',
        ru: 'Настроенные методы обнаружения',
        pt: 'Métodos de deteção configurados',
        nl: 'Geconfigureerde detectiemethoden',
        fr: 'Méthodes de détection configurées',
        it: 'Metodi di rilevamento configurati',
        es: 'Métodos de detección configurados',
        pl: 'Skonfigurowane metody wykrywania',
        uk: 'Налаштовані методи виявлення',
        'zh-cn': '已配置的检测方法',
    },
    yes: {
        en: 'Yes',
        de: 'Ja',
        ru: 'Да',
        pt: 'Sim',
        nl: 'Ja',
        fr: 'Oui',
        it: 'Sì',
        es: 'Sí',
        pl: 'Tak',
        uk: 'Так',
        'zh-cn': '是',
    },
    no: {
        en: 'No',
        de: 'Nein',
        ru: 'Нет',
        pt: 'Não',
        nl: 'Nee',
        fr: 'Non',
        it: 'No',
        es: 'No',
        pl: 'Nie',
        uk: 'Ні',
        'zh-cn': '否',
    },
    settings: {
        en: 'Edit monitored devices in Radar2 instance settings.',
        de: 'Überwachte Geräte in den Radar2-Instanzeinstellungen bearbeiten.',
        ru: 'Изменить отслеживаемые устройства в настройках экземпляра Radar2.',
        pt: 'Editar dispositivos monitorizados nas definições da instância Radar2.',
        nl: 'Bewaakte apparaten wijzigen in de Radar2-instantie-instellingen.',
        fr: 'Modifier les appareils surveillés dans les paramètres de l’instance Radar2.',
        it: 'Modificare i dispositivi monitorati nelle impostazioni dell’istanza Radar2.',
        es: 'Editar los dispositivos supervisados en la configuración de la instancia Radar2.',
        pl: 'Edytuj monitorowane urządzenia w ustawieniach instancji Radar2.',
        uk: 'Редагувати відстежувані пристрої в налаштуваннях екземпляра Radar2.',
        'zh-cn': '在 Radar2 实例设置中编辑监控设备。',
    },
} satisfies Record<string, ioBroker.StringOrTranslated>;

// The SDK accepts data:image SVG icons. Use only constant geometry with currentColor so Admin
// renders them at its native avatar/indicator size in either theme. No external resources or user data.
const glyph = (shape: string): string =>
    `data:image/svg+xml;base64,${Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shape}</svg>`,
    ).toString('base64')}`;
const icons = {
    IP: glyph(
        '<rect x="8" y="2.5" width="8" height="6" rx="1"/><rect x="2" y="15.5" width="7" height="6" rx="1"/><rect x="15" y="15.5" width="7" height="6" rx="1"/><path d="M12 8.5v3.5M5.5 15.5V12h13v3.5"/>',
    ),
    BT: glyph('<path d="m7 6 10 12-5 4V2l5 4L7 18"/>'),
    URL: glyph(
        '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.5" ry="9.5"/><path d="M3 9h18M3 15h18"/>',
    ),
    clock: glyph('<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/>'),
    status: glyph('<circle cx="12" cy="12" r="5" fill="currentColor"/>'),
    unknown: glyph('<circle cx="12" cy="12" r="5"/>'),
};

interface ConfiguredDetection {
    ip?: string | string[];
    macs?: string | string[];
    bluetooth?: string | string[];
}

const entries = (value: string | string[] | undefined): string[] =>
    (Array.isArray(value) ? value : (value || '').split(',')).map((value) => value.trim()).filter(Boolean);
const mac = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i;

/**
 * Use only configured methods, not incidental MAC/host resolution from runtime scans.
 *
 * @param config Persisted device configuration.
 * @param type Validated runtime category.
 */
export function detectionMethods(config: ConfiguredDetection, type: PresenceDevice['type']): string[] {
    if (type === 'URL') {
        return ['HTTP(S)'];
    }
    const bluetooth = entries(config.bluetooth);
    return [
        ...(entries(config.ip).length ? ['IP / DNS'] : []),
        ...(entries(config.macs).some((value) => mac.test(value)) ? ['MAC / ARP'] : []),
        ...(bluetooth.some((value) => mac.test(value)) ? ['Bluetooth / BLE'] : []),
        ...(!bluetooth.some((value) => mac.test(value)) &&
        bluetooth.some((value) => value.startsWith('!') && mac.test(value.slice(1).trim()))
            ? ['BLE']
            : []),
    ];
}

/** Native read-only Device Manager representation of the initialized monitor list. */
export class RadarDeviceManagement extends DeviceManagement {
    /**
     * Attach the SDK's message listener.
     *
     * @param adapter The current adapter instance.
     * @param presenceDevices Returns the current initialized monitor snapshot, or an empty list if not ready.
     */
    constructor(
        adapter: ioBroker.Adapter,
        private readonly presenceDevices: () => readonly PresenceDevice[],
    ) {
        // State subscriptions in Admin supply live status; no extra communication state is necessary.
        // The functional adapter wrapper exposes the same runtime instance with broader cache types.
        super(adapter as unknown as AdapterInstance, false);
    }

    protected async getInstanceInfo(): Promise<InstanceDetails> {
        return { ...(await super.getInstanceInfo()), smallCards: true };
    }

    protected loadDevices(context: DeviceLoadContext<string>): void {
        const devices = this.presenceDevices();
        context.setTotalDevices(devices.length);
        for (const device of devices) {
            context.addDevice(this.info(device));
        }
    }

    private info(device: PresenceDevice): DeviceInfo<string> {
        return {
            id: device.id,
            name: { objectId: `${this.adapter.namespace}.${device.id}`, property: 'common.name' },
            icon: icons[device.type],
            hasDetails: true,
            // Admin renders an LED AND a separate connection icon for status.connection, and a
            // switch for enabled, even when there is no action. The live native indicator communicates
            // one clear status without implying that read-only settings can be changed on the card.
            indicators: device.enabled
                ? [
                      {
                          id: 'presence',
                          value: { stateId: `${this.adapter.namespace}.${device.id}._here` },
                          hideIfEmpty: false,
                          levels: [
                              {
                                  value: true,
                                  color: 'ok',
                                  icon: icons.status,
                                  text: device.type === 'URL' ? labels.reachable : labels.present,
                              },
                              {
                                  value: false,
                                  color: 'error',
                                  icon: icons.status,
                                  text: device.type === 'URL' ? labels.unreachable : labels.absent,
                              },
                              { color: 'inactive', icon: icons.unknown, text: labels.unknown },
                          ],
                      },
                      {
                          id: 'lastSeen',
                          icon: icons.clock,
                          value: { stateId: `${this.adapter.namespace}.${device.id}._lastHere` },
                          showValue: true,
                          tooltip: labels.lastSeen,
                      },
                  ]
                : [{ id: 'presence', color: 'inactive', icon: 'pause', text: labels.disabled }],
        };
    }

    private status(device: PresenceDevice): DeviceStatus {
        return device.enabled
            ? {
                  connection: {
                      stateId: `${this.adapter.namespace}.${device.id}._here`,
                      mapping: { true: 'connected', false: 'disconnected' },
                  },
              }
            : {};
    }

    protected getDeviceInfo(id: string): DeviceInfo<string> {
        const device = this.presenceDevices().find((device) => device.id === id);
        if (!device) {
            // No state references derived from an unrecognized or caller-supplied ID.
            return { id, name: labels.unavailable };
        }
        return this.info(device);
    }

    protected getDeviceStatus(id: string): DeviceStatus {
        const device = this.presenceDevices().find((device) => device.id === id);
        return device ? this.status(device) : {};
    }

    private state(id: string, suffix: '_here' | '_lastHere' | '_whatHere') {
        return {
            type: 'state' as const,
            oid: `${this.adapter.namespace}.${id}.${suffix}`,
            foreign: true,
            control: 'text' as const,
            xs: 12 as const,
            label: stateDefinition(`${id}.${suffix}`)?.name ?? suffix,
        };
    }

    protected getDeviceDetails(id: string): DeviceDetails<string> | UnavailableDetails {
        const device = this.presenceDevices().find((device) => device.id === id);
        if (!device) {
            return { error: 'Device unavailable' };
        }
        return {
            id,
            schema: {
                type: 'panel',
                items: {
                    methods: {
                        type: 'text',
                        readOnly: true,
                        xs: 12,
                        label: labels.methods,
                    },
                    ...(device.enabled
                        ? {
                              presence: {
                                  ...this.state(id, '_here'),
                                  trueText: labels.yes,
                                  falseText: labels.no,
                              },
                              lastSeen: this.state(id, '_lastHere'),
                              lastMethod: this.state(id, '_whatHere'),
                          }
                        : {}),
                    settings: {
                        type: 'staticText',
                        xs: 12,
                        href: `#tab-instances/config/system.adapter.${this.adapter.namespace}`,
                        target: '_self',
                        close: true,
                        text: labels.settings,
                    },
                },
            },
            data: { methods: device.methods.join(', ') || '—' },
        };
    }
}
