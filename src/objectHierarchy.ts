import type {} from '@iobroker/types';

/** All state IDs except the former value-bearing parents remain stable. */
export type RadarKind = 'IP' | 'BT' | 'URL' | 'ECB' | 'printer';
type Name = ioBroker.StringOrTranslated;
type StateDefinition = Pick<ioBroker.StateCommon, 'name' | 'type' | 'role' | 'read' | 'write' | 'unit'>;
type ObjectStore = Pick<
    ioBroker.Adapter,
    | 'namespace'
    | 'getObjectAsync'
    | 'getStateAsync'
    | 'getAdapterObjectsAsync'
    | 'getObjectListAsync'
    | 'setObjectAsync'
    | 'setObjectNotExistsAsync'
    | 'extendObjectAsync'
    | 'setStateAsync'
    | 'delStateAsync'
    | 'log'
>;

export interface ParentPlan {
    id: string;
    name: Name;
    /** A direct child that replaces the former value of the parent. */
    target: string;
    native?: Record<string, unknown>;
}

interface MigrationRecord {
    version: 1;
    target: string;
    previousCommon: ioBroker.StateCommon;
    previousState: ioBroker.State | null;
    previousAcl?: ioBroker.StateACL;
    preserveTarget?: true;
    complete: boolean;
}

const label = (
    en: string,
    de: string,
    ru: string,
    pt: string,
    nl: string,
    fr: string,
    it: string,
    es: string,
    pl: string,
    uk: string,
    zh: string,
): Name => ({ en, de, ru, pt, nl, fr, it, es, pl, uk, 'zh-cn': zh });
const definition = (name: Name, type: ioBroker.CommonType, role: string, unit?: string): StateDefinition => ({
    name,
    type,
    role,
    read: true,
    write: false,
    ...(unit ? { unit } : {}),
});

const INK_COLORS: Readonly<Record<string, Name>> = {
    K: label(
        'Black ink',
        'Schwarze Tinte',
        'Чёрные чернила',
        'Tinta preta',
        'Zwarte inkt',
        'Encre noire',
        'Inchiostro nero',
        'Tinta negra',
        'Czarny atrament',
        'Чорне чорнило',
        '黑色墨水',
    ),
    BK: label(
        'Black ink',
        'Schwarze Tinte',
        'Чёрные чернила',
        'Tinta preta',
        'Zwarte inkt',
        'Encre noire',
        'Inchiostro nero',
        'Tinta negra',
        'Czarny atrament',
        'Чорне чорнило',
        '黑色墨水',
    ),
    C: label(
        'Cyan ink',
        'Cyan-Tinte',
        'Голубые чернила',
        'Tinta ciano',
        'Cyaaninkt',
        'Encre cyan',
        'Inchiostro ciano',
        'Tinta cian',
        'Cyjanowy atrament',
        'Блакитне чорнило',
        '青色墨水',
    ),
    M: label(
        'Magenta ink',
        'Magenta-Tinte',
        'Пурпурные чернила',
        'Tinta magenta',
        'Magenta-inkt',
        'Encre magenta',
        'Inchiostro magenta',
        'Tinta magenta',
        'Purpurowy atrament',
        'Пурпурове чорнило',
        '品红色墨水',
    ),
    Y: label(
        'Yellow ink',
        'Gelbe Tinte',
        'Жёлтые чернила',
        'Tinta amarela',
        'Gele inkt',
        'Encre jaune',
        'Inchiostro giallo',
        'Tinta amarilla',
        'Żółty atrament',
        'Жовте чорнило',
        '黄色墨水',
    ),
    PB: label(
        'Photo black ink',
        'Fotoschwarze Tinte',
        'Фоточёрные чернила',
        'Tinta preta fotográfica',
        'Fotozwarte inkt',
        'Encre noire photo',
        'Inchiostro nero fotografico',
        'Tinta negra fotográfica',
        'Czarny atrament fotograficzny',
        'Фоточорне чорнило',
        '照片黑色墨水',
    ),
    LC: label(
        'Light cyan ink',
        'Hellcyan-Tinte',
        'Светло-голубые чернила',
        'Tinta ciano-claro',
        'Lichtcyaaninkt',
        'Encre cyan clair',
        'Inchiostro ciano chiaro',
        'Tinta cian claro',
        'Jasny cyjanowy atrament',
        'Світло-блакитне чорнило',
        '浅青色墨水',
    ),
    LM: label(
        'Light magenta ink',
        'Hellmagenta-Tinte',
        'Светло-пурпурные чернила',
        'Tinta magenta-claro',
        'Lichtmagenta-inkt',
        'Encre magenta clair',
        'Inchiostro magenta chiaro',
        'Tinta magenta claro',
        'Jasny purpurowy atrament',
        'Світло-пурпурове чорнило',
        '浅品红色墨水',
    ),
    G: label(
        'Gray ink',
        'Graue Tinte',
        'Серые чернила',
        'Tinta cinzenta',
        'Grijze inkt',
        'Encre grise',
        'Inchiostro grigio',
        'Tinta gris',
        'Szary atrament',
        'Сіре чорнило',
        '灰色墨水',
    ),
};

/**
 * Meaningful localizable names and types, without changing the existing payload formats.
 *
 * @param id
 */
export function stateDefinition(id: string): StateDefinition | undefined {
    const text = (...translations: Parameters<typeof label>) => definition(label(...translations), 'string', 'text');
    switch (id) {
        case 'info.connection':
            return definition(
                label(
                    'Adapter connected',
                    'Adapter verbunden',
                    'Адаптер подключён',
                    'Adaptador ligado',
                    'Adapter verbonden',
                    'Adaptateur connecté',
                    'Adattatore connesso',
                    'Adaptador conectado',
                    'Adapter połączony',
                    'Адаптер підключено',
                    '适配器已连接',
                ),
                'boolean',
                'indicator.connected',
            );
        case '_allHere':
            return text(
                'All detected devices',
                'Alle erkannten Geräte',
                'Все обнаруженные устройства',
                'Todos os dispositivos detetados',
                'Alle gedetecteerde apparaten',
                'Tous les appareils détectés',
                'Tutti i dispositivi rilevati',
                'Todos los dispositivos detectados',
                'Wszystkie wykryte urządzenia',
                'Усі виявлені пристрої',
                '检测到的所有设备',
            );
        case '_isHere':
            return text(
                'Present devices',
                'Anwesende Geräte',
                'Присутствующие устройства',
                'Dispositivos presentes',
                'Aanwezige apparaten',
                'Appareils présents',
                'Dispositivi presenti',
                'Dispositivos presentes',
                'Obecne urządzenia',
                'Присутні пристрої',
                '在场设备',
            );
        case '_notHere':
            return text(
                'Absent devices',
                'Abwesende Geräte',
                'Отсутствующие устройства',
                'Dispositivos ausentes',
                'Afwezige apparaten',
                'Appareils absents',
                'Dispositivi assenti',
                'Dispositivos ausentes',
                'Nieobecne urządzenia',
                'Відсутні пристрої',
                '不在场设备',
            );
        case '_nHere':
            return definition(
                label(
                    'Number of present devices',
                    'Anzahl anwesender Geräte',
                    'Количество присутствующих устройств',
                    'Número de dispositivos presentes',
                    'Aantal aanwezige apparaten',
                    'Nombre d’appareils présents',
                    'Numero di dispositivi presenti',
                    'Número de dispositivos presentes',
                    'Liczba obecnych urządzeń',
                    'Кількість присутніх пристроїв',
                    '在场设备数量',
                ),
                'number',
                'value',
            );
        case '_ExternalNetwork.ip':
            return text(
                'External IP address',
                'Externe IP-Adresse',
                'Внешний IP-адрес',
                'Endereço IP externo',
                'Extern IP-adres',
                'Adresse IP externe',
                'Indirizzo IP esterno',
                'Dirección IP externa',
                'Zewnętrzny adres IP',
                'Зовнішня IP-адреса',
                '外部 IP 地址',
            );
        // Existing format uses a local date string or numeric 0 if disconnected.
        case '_ExternalNetwork.lastChanged':
            return definition(
                label(
                    'External IP last changed',
                    'Letzte Änderung der externen IP',
                    'Последнее изменение внешнего IP',
                    'Última alteração do IP externo',
                    'Laatste wijziging van extern IP',
                    'Dernière modification de l’adresse IP externe',
                    'Ultima modifica dell’IP esterno',
                    'Último cambio de IP externa',
                    'Ostatnia zmiana zewnętrznego IP',
                    'Остання зміна зовнішньої IP-адреси',
                    '外部 IP 上次更改时间',
                ),
                'mixed',
                'state',
            );
        case '_uIPs.list':
            return text(
                'Unknown IP addresses',
                'Unbekannte IP-Adressen',
                'Неизвестные IP-адреса',
                'Endereços IP desconhecidos',
                'Onbekende IP-adressen',
                'Adresses IP inconnues',
                'Indirizzi IP sconosciuti',
                'Direcciones IP desconocidas',
                'Nieznane adresy IP',
                'Невідомі IP-адреси',
                '未知 IP 地址',
            );
        case '_uBTs.list':
            return definition(
                label(
                    'Unknown Bluetooth addresses',
                    'Unbekannte Bluetooth-Adressen',
                    'Неизвестные адреса Bluetooth',
                    'Endereços Bluetooth desconhecidos',
                    'Onbekende Bluetooth-adressen',
                    'Adresses Bluetooth inconnues',
                    'Indirizzi Bluetooth sconosciuti',
                    'Direcciones Bluetooth desconocidas',
                    'Nieznane adresy Bluetooth',
                    'Невідомі адреси Bluetooth',
                    '未知蓝牙地址',
                ),
                'string',
                'json',
            );
        case '_UWZ':
            return text(
                'Weather warnings',
                'Unwetterwarnungen',
                'Предупреждения об опасной погоде',
                'Avisos meteorológicos',
                'Weerwaarschuwingen',
                'Alertes météorologiques',
                'Allerte meteo',
                'Alertas meteorológicas',
                'Ostrzeżenia pogodowe',
                'Попередження про негоду',
                '恶劣天气预警',
            );
    }
    const warning = /^_UWZ(\d+)$/.exec(id);
    if (warning) {
        return text(
            `Weather warning ${Number(warning[1]) + 1}`,
            `Unwetterwarnung ${Number(warning[1]) + 1}`,
            `Предупреждение о погоде ${Number(warning[1]) + 1}`,
            `Aviso meteorológico ${Number(warning[1]) + 1}`,
            `Weerwaarschuwing ${Number(warning[1]) + 1}`,
            `Alerte météorologique ${Number(warning[1]) + 1}`,
            `Allerta meteo ${Number(warning[1]) + 1}`,
            `Alerta meteorológica ${Number(warning[1]) + 1}`,
            `Ostrzeżenie pogodowe ${Number(warning[1]) + 1}`,
            `Попередження про негоду ${Number(warning[1]) + 1}`,
            `恶劣天气预警 ${Number(warning[1]) + 1}`,
        );
    }
    if (id.startsWith('_uIPs.')) {
        return text(
            `Unknown IP device: ${id.slice(6)}`,
            `Unbekanntes IP-Gerät: ${id.slice(6)}`,
            `Неизвестное IP-устройство: ${id.slice(6)}`,
            `Dispositivo IP desconhecido: ${id.slice(6)}`,
            `Onbekend IP-apparaat: ${id.slice(6)}`,
            `Appareil IP inconnu : ${id.slice(6)}`,
            `Dispositivo IP sconosciuto: ${id.slice(6)}`,
            `Dispositivo IP desconocido: ${id.slice(6)}`,
            `Nieznane urządzenie IP: ${id.slice(6)}`,
            `Невідомий IP-пристрій: ${id.slice(6)}`,
            `未知 IP 设备：${id.slice(6)}`,
        );
    }
    if (id.startsWith('_uBTs.')) {
        return text(
            `Unknown Bluetooth device: ${id.slice(6)}`,
            `Unbekanntes Bluetooth-Gerät: ${id.slice(6)}`,
            `Неизвестное устройство Bluetooth: ${id.slice(6)}`,
            `Dispositivo Bluetooth desconhecido: ${id.slice(6)}`,
            `Onbekend Bluetooth-apparaat: ${id.slice(6)}`,
            `Appareil Bluetooth inconnu : ${id.slice(6)}`,
            `Dispositivo Bluetooth sconosciuto: ${id.slice(6)}`,
            `Dispositivo Bluetooth desconocido: ${id.slice(6)}`,
            `Nieznane urządzenie Bluetooth: ${id.slice(6)}`,
            `Невідомий пристрій Bluetooth: ${id.slice(6)}`,
            `未知蓝牙设备：${id.slice(6)}`,
        );
    }
    const parts = id.split('.');
    switch (parts.at(-1)) {
        case '_here':
            return definition(
                label(
                    'Present',
                    'Anwesend',
                    'Присутствует',
                    'Presente',
                    'Aanwezig',
                    'Présent',
                    'Presente',
                    'Presente',
                    'Obecny',
                    'Присутній',
                    '在场',
                ),
                'boolean',
                'indicator',
            );
        case '_lastHere':
            return text(
                'Last seen',
                'Zuletzt erkannt',
                'Последнее обнаружение',
                'Última deteção',
                'Laatst gezien',
                'Dernière détection',
                'Ultimo rilevamento',
                'Última detección',
                'Ostatnie wykrycie',
                'Останнє виявлення',
                '上次检测时间',
            );
        case '_whatHere':
            return text(
                'Detection method (IP/Bluetooth)',
                'Erkennungsmethode (IP/Bluetooth)',
                'Метод обнаружения (IP/Bluetooth)',
                'Método de deteção (IP/Bluetooth)',
                'Detectiemethode (IP/Bluetooth)',
                'Méthode de détection (IP/Bluetooth)',
                'Metodo di rilevamento (IP/Bluetooth)',
                'Método de detección (IP/Bluetooth)',
                'Metoda wykrywania (IP/Bluetooth)',
                'Спосіб виявлення (IP/Bluetooth)',
                '检测方式（IP/蓝牙）',
            );
        case '_nHere':
            return definition(
                label(
                    'Consecutive detections',
                    'Aufeinanderfolgende Erkennungen',
                    'Последовательные обнаружения',
                    'Deteções consecutivas',
                    'Opeenvolgende detecties',
                    'Détections consécutives',
                    'Rilevamenti consecutivi',
                    'Detecciones consecutivas',
                    'Kolejne wykrycia',
                    'Послідовні виявлення',
                    '连续检测次数',
                ),
                'number',
                'value',
            );
    }
    if ((parts[0] === 'ECB' || parts[0]?.startsWith('ECB-')) && parts.length === 2) {
        if (parts[1] === 'date') {
            return definition(
                label(
                    'Exchange rate date',
                    'Datum der Wechselkurse',
                    'Дата валютных курсов',
                    'Data das taxas de câmbio',
                    'Datum wisselkoersen',
                    'Date des taux de change',
                    'Data dei tassi di cambio',
                    'Fecha de los tipos de cambio',
                    'Data kursów walut',
                    'Дата валютних курсів',
                    '汇率日期',
                ),
                'string',
                'date',
            );
        }
        if (/^[A-Z]{3}$/.test(parts[1])) {
            return definition(
                label(
                    `EUR to ${parts[1]} exchange rate`,
                    `Wechselkurs EUR zu ${parts[1]}`,
                    `Курс EUR к ${parts[1]}`,
                    `Taxa de câmbio EUR para ${parts[1]}`,
                    `Wisselkoers EUR naar ${parts[1]}`,
                    `Taux de change EUR vers ${parts[1]}`,
                    `Tasso di cambio da EUR a ${parts[1]}`,
                    `Tipo de cambio EUR a ${parts[1]}`,
                    `Kurs wymiany EUR na ${parts[1]}`,
                    `Курс EUR до ${parts[1]}`,
                    `EUR 兑 ${parts[1]} 汇率`,
                ),
                'number',
                'value',
                parts[1],
            );
        }
    }
    if (parts[0] === 'HP' || parts[0]?.startsWith('HP-')) {
        if (parts.length === 2 && parts[1] === 'lastUpdate') {
            return text(
                'Last printer update',
                'Letzte Druckerabfrage',
                'Последнее обновление принтера',
                'Última atualização da impressora',
                'Laatste printerupdate',
                'Dernière actualisation de l’imprimante',
                'Ultimo aggiornamento della stampante',
                'Última actualización de la impresora',
                'Ostatnia aktualizacja drukarki',
                'Останнє оновлення принтера',
                '打印机上次更新时间',
            );
        }
        if (parts.length === 3 && parts[1] === 'ink') {
            if (parts[2] === 'summary') {
                return text(
                    'Ink level summary',
                    'Zusammenfassung der Tintenstände',
                    'Сводка уровней чернил',
                    'Resumo dos níveis de tinta',
                    'Overzicht inktniveaus',
                    'Résumé des niveaux d’encre',
                    'Riepilogo dei livelli di inchiostro',
                    'Resumen de niveles de tinta',
                    'Podsumowanie poziomów atramentu',
                    'Зведення рівнів чорнила',
                    '墨水余量汇总',
                );
            }
            const color = INK_COLORS[parts[2].toUpperCase()];
            return definition(
                color ??
                    label(
                        `Ink cartridge ${parts[2]}`,
                        `Tintenpatrone ${parts[2]}`,
                        `Картридж ${parts[2]}`,
                        `Cartucho de tinta ${parts[2]}`,
                        `Inktcartridge ${parts[2]}`,
                        `Cartouche d’encre ${parts[2]}`,
                        `Cartuccia di inchiostro ${parts[2]}`,
                        `Cartucho de tinta ${parts[2]}`,
                        `Wkład atramentowy ${parts[2]}`,
                        `Картридж ${parts[2]}`,
                        `墨盒 ${parts[2]}`,
                    ),
                'string',
                'text',
            );
        }
    }
    return undefined;
}

/**
 * ISO currency code only for ECB exchange-rate leaves, never date or other families.
 *
 * @param id Local state ID.
 */
export function currencyRateUnit(id: string): string | undefined {
    return /^(?:ECB|ECB-[^.]+)\.([A-Z]{3})$/.exec(id)?.[1];
}

/**
 * Fill a missing currency unit without changing values, history, custom name/role or explicit units.
 *
 * @param store Adapter object store.
 * @param id Validated local rate state ID.
 * @param signal Optional lifecycle cancellation signal.
 * @param recognizedLegacyParent True only after a successful legacy ECB parent migration.
 */
export async function ensureCurrencyRateUnit(
    store: ObjectStore,
    id: string,
    signal?: AbortSignal,
    recognizedLegacyParent = false,
): Promise<boolean> {
    const unit = currencyRateUnit(id);
    if (!unit) {
        return false;
    }
    signal?.throwIfAborted();
    const parent = await store.getObjectAsync(id.slice(0, id.lastIndexOf('.')));
    signal?.throwIfAborted();
    if (
        !parent ||
        !['channel', 'device', 'folder'].includes(parent.type) ||
        parent.nonEdit ||
        parent.common.dontDelete ||
        (parent.native?.radar2?.type !== 'ECB' && !(recognizedLegacyParent && !parent.native?.radar2?.type))
    ) {
        return false;
    }
    const prefix = `${store.namespace}.${id}.`;
    const children = await store.getObjectListAsync({
        startkey: prefix,
        endkey: `${prefix.slice(0, -1)}/`,
        include_docs: false,
    });
    signal?.throwIfAborted();
    if (children.rows.some(row => row.id.startsWith(prefix))) {
        return false;
    }
    const object = await store.getObjectAsync(id);
    signal?.throwIfAborted();
    if (
        !object ||
        object.type !== 'state' ||
        object.nonEdit ||
        object.common.alias ||
        object.common.dontDelete ||
        object.common.type !== 'number' ||
        object.common.read !== true ||
        object.common.write !== false ||
        !(
            object.common.role === 'value' ||
            (typeof object.common.role === 'string' && object.common.role.startsWith('value.'))
        )
    ) {
        return false;
    }
    if (object.common.unit == null || object.common.unit === '') {
        await store.extendObjectAsync(id, { common: { unit } });
    }
    signal?.throwIfAborted();
    return true;
}

/** Replacement IDs introduced to make former value-bearing parents into channels. */
export function isMigrationTarget(id: string): boolean {
    return (
        id === '_ExternalNetwork.ip' ||
        id === '_uIPs.list' ||
        id === '_uBTs.list' ||
        /^[^.]+\._here$/.test(id) ||
        /^ECB(?:-[^.]+)?\.date$/.test(id) ||
        /^HP(?:-[^.]+)?\.(?:lastUpdate|ink\.summary)$/.test(id)
    );
}

/** Refuse to overwrite existing replacement IDs that have incompatible semantics or protections. */
export function validateTargetState(id: string, object: ioBroker.Object): void {
    const expected = stateDefinition(id);
    if (!expected || object.type !== 'state') {
        throw new Error(`Cannot use ${id}: object is not a state`);
    }
    const common = object.common;
    if (object.nonEdit || common.alias || common.dontDelete) {
        throw new Error(`Cannot use ${id}: protected or alias state`);
    }
    // The historical _here leaf used the generic value role. Keep accepting it.
    const legacyPresence = id.endsWith('._here') && common.role === 'value';
    if (
        common.type !== expected.type ||
        common.read !== true ||
        common.write !== false ||
        (common.role !== expected.role && !legacyPresence)
    ) {
        throw new Error(`Cannot use ${id}: incompatible state metadata`);
    }
}

export function isDefaultName(name: Name | undefined, id: string, namespace: string): boolean {
    if (!name) {
        return true;
    }
    if (id === 'info.connection' && name === 'If connected to Meross Cloud') {
        return true;
    }
    const automatic = (value: string) => value === id || value === `${namespace}.${id}`;
    return typeof name === 'string' ? automatic(name) : Object.values(name).every(automatic);
}

function isGeneratedName(name: Name | undefined, generated: Name, id: string, namespace: string): boolean {
    if (isDefaultName(name, id, namespace)) {
        return true;
    }
    if (typeof name !== 'object' || typeof generated !== 'object') {
        return false;
    }
    const translations = generated as Record<string, string>;
    return (
        Object.keys(name).length < Object.keys(translations).length &&
        Object.entries(name).every(([language, value]) => translations[language] === value)
    );
}

export const FIXED_PARENTS: readonly ParentPlan[] = [
    {
        id: '_ExternalNetwork',
        name: label(
            'External network',
            'Externes Netzwerk',
            'Внешняя сеть',
            'Rede externa',
            'Extern netwerk',
            'Réseau externe',
            'Rete esterna',
            'Red externa',
            'Sieć zewnętrzna',
            'Зовнішня мережа',
            '外部网络',
        ),
        target: '_ExternalNetwork.ip',
    },
    {
        id: '_uIPs',
        name: label(
            'Unknown IP devices',
            'Unbekannte IP-Geräte',
            'Неизвестные IP-устройства',
            'Dispositivos IP desconhecidos',
            'Onbekende IP-apparaten',
            'Appareils IP inconnus',
            'Dispositivi IP sconosciuti',
            'Dispositivos IP desconocidos',
            'Nieznane urządzenia IP',
            'Невідомі IP-пристрої',
            '未知 IP 设备',
        ),
        target: '_uIPs.list',
    },
    {
        id: '_uBTs',
        name: label(
            'Unknown Bluetooth devices',
            'Unbekannte Bluetooth-Geräte',
            'Неизвестные устройства Bluetooth',
            'Dispositivos Bluetooth desconhecidos',
            'Onbekende Bluetooth-apparaten',
            'Appareils Bluetooth inconnus',
            'Dispositivi Bluetooth sconosciuti',
            'Dispositivos Bluetooth desconocidos',
            'Nieznane urządzenia Bluetooth',
            'Невідомі пристрої Bluetooth',
            '未知蓝牙设备',
        ),
        target: '_uBTs.list',
    },
];

export function deviceParents(
    id: string,
    kind: RadarKind,
    name: string,
    native?: Record<string, unknown>,
): ParentPlan[] {
    const target = kind === 'ECB' ? `${id}.date` : kind === 'printer' ? `${id}.lastUpdate` : `${id}._here`;
    const plans: ParentPlan[] = [{ id, name, target, native }];
    if (kind === 'printer') {
        plans.push({
            id: `${id}.ink`,
            name: label(
                'Ink cartridges',
                'Tintenpatronen',
                'Картриджи с чернилами',
                'Cartuchos de tinta',
                'Inktcartridges',
                'Cartouches d’encre',
                'Cartucce d’inchiostro',
                'Cartuchos de tinta',
                'Wkłady atramentowe',
                'Картриджі з чорнилом',
                '墨盒',
            ),
            target: `${id}.ink.summary`,
        });
    }
    return plans;
}

function commonForChannel(name: Name, old?: ioBroker.Object): ioBroker.ChannelCommon {
    // Keep display and protection settings, but never leave state-specific metadata on a channel.
    const common: ioBroker.ChannelCommon = { name };
    if (old?.common.desc !== undefined) {
        common.desc = old.common.desc;
    }
    if (old?.common.icon !== undefined) {
        common.icon = old.common.icon;
    }
    if (old?.common.color !== undefined) {
        common.color = old.common.color;
    }
    if (old?.common.expert) {
        common.expert = true;
    }
    if (old?.common.dontDelete) {
        common.dontDelete = true;
    }
    return common;
}

/**
 * ioBroker uses hexadecimal Unix-style access bits (owner/group/everyone read = 0x444).
 *
 * @param oldAcl
 * @param targetAcl
 * @param permission
 */
function safeToCopyToExistingTarget(
    oldAcl: ioBroker.StateACL | undefined,
    targetAcl: ioBroker.StateACL | undefined,
    permission: 'object' | 'state',
): boolean {
    if (!oldAcl) {
        return true;
    }
    if (!targetAcl) {
        return false;
    }
    if (!Number.isInteger(oldAcl[permission]) || !Number.isInteger(targetAcl[permission])) {
        return false;
    }
    const targetRead = targetAcl[permission] & 0x444;
    if ((targetRead & ~(oldAcl[permission] & 0x444)) !== 0) {
        return false;
    }
    if ((targetRead & 0x400) !== 0 && targetAcl.owner !== oldAcl.owner) {
        return false;
    }
    return (targetRead & 0x40) === 0 || targetAcl.ownerGroup === oldAcl.ownerGroup;
}

function recoverLegacyMigration(old: ioBroker.StateObject, target: string): MigrationRecord | undefined {
    const acl = old.acl;
    const record = old.native?.radar2HierarchyMigration as MigrationRecord | undefined;
    const savedAcl = record?.previousAcl;
    if (
        !acl ||
        acl.state !== undefined ||
        record?.version !== 1 ||
        record.target !== target ||
        typeof record.complete !== 'boolean' ||
        record.previousCommon?.type !== old.common.type ||
        !savedAcl ||
        typeof acl.owner !== 'string' ||
        typeof acl.ownerGroup !== 'string' ||
        savedAcl.owner !== acl.owner ||
        savedAcl.ownerGroup !== acl.ownerGroup ||
        !Number.isInteger(savedAcl.object) ||
        savedAcl.object < 0 ||
        savedAcl.object > 0xfff ||
        !Number.isInteger(savedAcl.state) ||
        savedAcl.state < 0 ||
        savedAcl.state > 0xfff ||
        acl.object !== (savedAcl.object & savedAcl.state)
    ) {
        return undefined;
    }

    // An older adapter can write a state at the already migrated channel ID again.
    // Recover the recorded state permissions, retaining the current object restriction.
    return { ...record, previousAcl: { ...savedAcl, object: acl.object } };
}

/**
 * Migrate the object at a former parent-state ID in place. Never recursively delete an object.
 * The old state and metadata are retained in the parent's native migration record before conversion;
 * a restart after an interruption can finish the operation without losing the previous value.
 */
export class ObjectHierarchy {
    constructor(
        private readonly adapter: ObjectStore,
        private readonly signal?: AbortSignal,
    ) {}

    private checkActive(): void {
        this.signal?.throwIfAborted();
    }

    /** Return a fresh validated snapshot. Do not rely on setObjectNotExistsAsync creating an object. */
    private async readTarget(target: string, targetDefinition: StateDefinition) {
        this.checkActive();
        const currentTarget = await this.adapter.getObjectAsync(target);
        this.checkActive();
        if (currentTarget && currentTarget.type !== 'state') {
            throw new Error(`Cannot use ${target}: object is not a state`);
        }
        const prefix = `${this.adapter.namespace}.${target}.`;
        const children = await this.adapter.getObjectListAsync({
            startkey: prefix,
            // '/' immediately follows '.'; this range also covers Unicode IDs.
            endkey: `${prefix.slice(0, -1)}/`,
            include_docs: false,
        });
        this.checkActive();
        if (children.rows.some(row => row.id.startsWith(prefix))) {
            throw new Error(`Cannot use ${target}: state has child objects`);
        }
        if (currentTarget) {
            validateTargetState(target, currentTarget);
            const currentValue = await this.adapter.getStateAsync(target);
            this.checkActive();
            if (
                currentValue?.val != null &&
                targetDefinition.type !== 'mixed' &&
                typeof currentValue.val !== targetDefinition.type
            ) {
                throw new Error(`Cannot use ${target}: incompatible state value`);
            }
            // Read the object metadata last, immediately before the caller's write.
            const latest = await this.adapter.getObjectAsync(target);
            this.checkActive();
            if (!latest || latest.type !== 'state') {
                throw new Error(`Cannot use ${target}: state changed during validation`);
            }
            validateTargetState(target, latest);
            return { object: latest, value: currentValue };
        }
        return undefined;
    }

    async ensureParent(plan: ParentPlan): Promise<void> {
        this.checkActive();
        const { id, target } = plan;
        if (!target.startsWith(`${id}.`) || target.slice(id.length + 1).includes('.')) {
            throw new Error(`Invalid hierarchy migration ${id} -> ${target}`);
        }
        const targetDefinition = stateDefinition(target);
        if (!targetDefinition) {
            throw new Error(`Missing definition for ${target}`);
        }
        const old = await this.adapter.getObjectAsync(id);
        this.checkActive();
        const initialTarget = await this.readTarget(target, targetDefinition);
        if (old && old.type !== 'state' && old.type !== 'channel' && old.type !== 'device' && old.type !== 'folder') {
            throw new Error(`Cannot use ${id}: unexpected object type ${old.type}`);
        }

        const channelName = isGeneratedName(old?.common?.name, plan.name, id, this.adapter.namespace)
            ? plan.name
            : old!.common.name;
        let migration: MigrationRecord | undefined;
        if (old?.type === 'state') {
            if (old.nonEdit || old.common.alias || old.common.dontDelete) {
                throw new Error(`Refusing to convert protected/alias state ${id}`);
            }
            const recovered = recoverLegacyMigration(old, target);
            const previousAcl = recovered?.previousAcl ?? old.acl;
            if (previousAcl && (!Number.isInteger(previousAcl.object) || !Number.isInteger(previousAcl.state))) {
                throw new Error(`Refusing to convert ${id} with an invalid ACL`);
            }
            const previousState = (await this.adapter.getStateAsync(id)) ?? recovered?.previousState ?? null;
            const previousCommon = recovered
                ? {
                      ...old.common,
                      custom: { ...recovered.previousCommon.custom, ...old.common.custom },
                  }
                : old.common;
            this.checkActive();
            if (
                previousState?.val != null &&
                targetDefinition.type !== 'mixed' &&
                typeof previousState.val !== targetDefinition.type
            ) {
                throw new Error(`Cannot migrate ${id}: former value does not match the target state type`);
            }
            // Snapshot before changing the object type. Do not remove any child states.
            migration = {
                version: 1,
                target,
                previousCommon,
                previousState,
                ...(previousAcl ? { previousAcl } : {}),
                // A repaired parent must not reapply settings or values already removed from its migrated child.
                ...(initialTarget && (recovered?.complete || recovered?.preserveTarget)
                    ? { preserveTarget: true }
                    : {}),
                complete: false,
            };
            // Backup contains the previous value. A channel reader must never gain access to data
            // that previously had stricter state permissions than object metadata.
            const acl = previousAcl
                ? {
                      owner: previousAcl.owner,
                      ownerGroup: previousAcl.ownerGroup,
                      object: previousAcl.object & previousAcl.state,
                  }
                : undefined;
            this.checkActive();
            await this.adapter.setObjectAsync(id, {
                type: 'channel',
                common: commonForChannel(channelName, old),
                native: { ...old.native, ...plan.native, radar2HierarchyMigration: migration },
                ...(acl ? { acl } : {}),
            });
            this.adapter.log.warn(
                `Migrating legacy state ${this.adapter.namespace}.${id} to ${this.adapter.namespace}.${target}; update references to the old state.`,
            );
        } else if (old) {
            const record = old.native?.radar2HierarchyMigration as MigrationRecord | undefined;
            if (record?.version === 1 && record.target === target && !record.complete) {
                migration = record;
            }
            if (isGeneratedName(old.common.name, plan.name, id, this.adapter.namespace) || plan.native) {
                this.checkActive();
                await this.adapter.extendObjectAsync(id, { common: { name: channelName }, native: plan.native ?? {} });
            }
        } else {
            this.checkActive();
            await this.adapter.setObjectNotExistsAsync(id, {
                type: 'channel',
                common: { name: plan.name },
                native: plan.native ?? {},
            });
        }

        this.checkActive();
        if (!migration) {
            return;
        }
        // On an existing installation, the _here state already holds the same value. Keep that value and its custom options.
        const priorCustom = (migration.preserveTarget ? undefined : migration.previousCommon.custom) ?? {};
        const priorValue = migration.preserveTarget ? null : migration.previousState;
        if (!initialTarget) {
            this.checkActive();
            await this.adapter.setObjectNotExistsAsync(target, {
                type: 'state',
                common: targetDefinition,
                native: {},
                ...(migration.previousAcl ? { acl: migration.previousAcl } : {}),
            });
        }

        // Another process may have created or edited the target after our first read.
        // On a changed ACL, fail closed and retain the incomplete migration and original value.
        const previousAcl = migration.previousAcl;
        const checkedTarget = async () => {
            const snapshot = await this.readTarget(target, targetDefinition);
            if (!snapshot) {
                throw new Error(`Cannot migrate ${id}: target ${target} disappeared`);
            }
            const priorACL = previousAcl;
            const oldTargetAcl = initialTarget?.object.acl;
            const newTargetAcl = snapshot.object.acl;
            const aclChanged =
                !initialTarget ||
                oldTargetAcl?.owner !== newTargetAcl?.owner ||
                oldTargetAcl?.ownerGroup !== newTargetAcl?.ownerGroup ||
                oldTargetAcl?.object !== newTargetAcl?.object ||
                oldTargetAcl?.state !== newTargetAcl?.state;
            if (
                aclChanged &&
                (!safeToCopyToExistingTarget(priorACL, newTargetAcl, 'object') ||
                    !safeToCopyToExistingTarget(priorACL, newTargetAcl, 'state'))
            ) {
                throw new Error(`Cannot migrate ${id}: replacement ${target} has an unsafe or changed ACL`);
            }
            return snapshot;
        };
        const targetForCustom = await checkedTarget();
        const targetCustom = targetForCustom.object.common.custom ?? {};
        const missingSettings = Object.fromEntries(
            Object.entries(priorCustom).filter(([key]) => !(key in targetCustom)),
        );
        if (Object.keys(missingSettings).length) {
            if (safeToCopyToExistingTarget(migration.previousAcl, targetForCustom.object.acl, 'object')) {
                this.checkActive();
                await this.adapter.extendObjectAsync(target, { common: { custom: missingSettings } });
            } else {
                this.adapter.log.warn(
                    `Not copying custom settings from ${id} to the less restricted object ${target}; they remain in the protected migration record.`,
                );
            }
        }
        if (Object.keys(priorCustom).some(key => key in targetCustom)) {
            this.adapter.log.warn(
                `Both ${id} and ${target} have custom settings. Existing child settings remain unchanged; old settings are preserved in the channel migration record.`,
            );
        }

        // Re-read after custom object updates as well. Never use an ACL or value from a prior await.
        const targetForValue = await checkedTarget();
        const targetValue = targetForValue.value;
        if ((targetValue == null || targetValue.val == null) && priorValue) {
            if (safeToCopyToExistingTarget(migration.previousAcl, targetForValue.object.acl, 'state')) {
                const { val, ack, ts, lc, q } = priorValue;
                this.checkActive();
                await this.adapter.setStateAsync(target, { val, ack, ts, lc, ...(q === undefined ? {} : { q }) });
                this.checkActive();
                const restored = await this.adapter.getStateAsync(target);
                this.checkActive();
                if (!restored || !Object.is(restored.val, val)) {
                    throw new Error(`Could not restore the former value of ${id} to ${target}`);
                }
            } else {
                this.adapter.log.warn(
                    `Not copying the old value of ${id} to the less restricted state ${target}; it remains in the protected migration record.`,
                );
            }
        }

        // Delete only the now-orphaned value, never the object or any nested data points.
        this.checkActive();
        await this.adapter.delStateAsync(id);
        this.checkActive();
        await this.adapter.extendObjectAsync(id, {
            native: { radar2HierarchyMigration: { ...migration, complete: true } },
        });
        this.checkActive();
    }

    /** Repair existing adapter-owned parents, including disabled/removed devices retained from older releases. */
    async repairExisting(): Promise<void> {
        this.checkActive();
        const objects = await this.adapter.getAdapterObjectsAsync();
        this.checkActive();
        const ownPrefix = `${this.adapter.namespace}.`;
        const plans = new Map<string, ParentPlan>();
        for (const plan of FIXED_PARENTS) {
            if (objects[ownPrefix + plan.id]) {
                plans.set(plan.id, plan);
            }
        }
        for (const [full, object] of Object.entries(objects)) {
            if (!full.startsWith(ownPrefix)) {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            const radar = object.native?.radar2 as { type?: RadarKind; name?: string } | undefined;
            if (!id.includes('.') && radar?.type && ['IP', 'BT', 'URL', 'ECB', 'printer'].includes(radar.type)) {
                for (const plan of deviceParents(id, radar.type, radar.name || id)) {
                    if (objects[ownPrefix + plan.id]) {
                        plans.set(plan.id, plan);
                    }
                }
            } else if (
                !id.includes('.') &&
                object.type === 'state' &&
                isDefaultName(object.common.name, id, this.adapter.namespace)
            ) {
                // Some legacy installations never saved native.radar2. Recognize only the exact old layout
                // and adapter-generated names; do not convert arbitrary user-created objects.
                const has = (suffix: string) => !!objects[`${full}.${suffix}`];
                const kind: RadarKind | undefined =
                    object.common.type === 'boolean' && has('_here') && (has('_lastHere') || has('_nHere'))
                        ? 'IP'
                        : (id === 'HP' || id.startsWith('HP-')) && has('ink')
                          ? 'printer'
                          : (id === 'ECB' || id.startsWith('ECB-')) &&
                              Object.keys(objects).some(
                                  key => key.startsWith(`${full}.`) && /^[A-Z]{3}$/.test(key.slice(full.length + 1)),
                              )
                            ? 'ECB'
                            : undefined;
                if (kind) {
                    for (const plan of deviceParents(id, kind, id)) {
                        if (objects[ownPrefix + plan.id]) {
                            plans.set(plan.id, plan);
                        }
                    }
                }
            }
        }
        // Parent first, then nested printer container.
        const blockedTargets = new Set<string>();
        for (const plan of [...plans.values()].sort((a, b) => a.id.length - b.id.length)) {
            try {
                await this.ensureParent(plan);
            } catch (error) {
                this.checkActive();
                blockedTargets.add(plan.target);
                this.adapter.log.warn(
                    `Legacy migration of ${plan.id} requires attention: ${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
        const parentIds = new Set<string>();
        for (const full of Object.keys(objects)) {
            if (!full.startsWith(ownPrefix)) {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            for (let dot = id.indexOf('.'); dot >= 0; dot = id.indexOf('.', dot + 1)) {
                parentIds.add(id.slice(0, dot));
            }
        }
        for (const id of parentIds) {
            if (objects[ownPrefix + id]?.type === 'state' && !plans.has(id)) {
                this.adapter.log.warn(
                    `Leaving unrecognized state with children ${ownPrefix}${id} unchanged; verify ownership before migrating it.`,
                );
            }
        }
        // Existing leaf IDs and user-customized display names remain intact.
        for (const [full, object] of Object.entries(objects)) {
            if (!full.startsWith(ownPrefix) || object.type !== 'state') {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            if (
                plans.has(id) ||
                blockedTargets.has(id) ||
                parentIds.has(id) ||
                object.nonEdit ||
                object.common.alias ||
                object.common.dontDelete
            ) {
                continue;
            }
            const def = stateDefinition(id);
            let currentName = object.common.name;
            if (currencyRateUnit(id)) {
                const parentId = id.slice(0, id.lastIndexOf('.'));
                const plan = plans.get(parentId);
                if (
                    !plan ||
                    plan.target !== `${parentId}.date` ||
                    blockedTargets.has(plan.target) ||
                    !(await ensureCurrencyRateUnit(this.adapter, id, this.signal, true))
                ) {
                    continue;
                }
                const fresh = await this.adapter.getObjectAsync(id);
                this.checkActive();
                if (
                    !fresh ||
                    fresh.type !== 'state' ||
                    fresh.nonEdit ||
                    fresh.common.alias ||
                    fresh.common.dontDelete
                ) {
                    continue;
                }
                currentName = fresh.common.name;
            }
            if (def && isGeneratedName(currentName, def.name, id, this.adapter.namespace)) {
                this.checkActive();
                await this.adapter.extendObjectAsync(id, { common: { name: def.name } });
            }
        }
    }
}
