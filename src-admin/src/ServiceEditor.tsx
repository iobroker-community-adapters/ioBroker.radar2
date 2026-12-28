import { configuredStandardAwaySeconds } from '../../src/standardAwayDelay';
import { useState } from 'react';
import { alpha } from '@mui/material/styles';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    MenuItem,
    Paper,
    SvgIcon,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import CurrencySelect from './CurrencySelect';
import ServiceGlobalRows from './ServiceGlobalRows';
import SectionHeading from './SectionHeading';
import {
    explicitServiceInterval,
    MIN_WEBSITE_INTERVAL_MINUTES,
    MIN_CURRENCY_INTERVAL_MINUTES,
    MAX_SERVICE_INTERVAL_MINUTES,
} from '../../src/servicePollIntervals';
import { explicitInkInterval, legacyInkInterval, MIN_INK_INTERVAL_MINUTES } from '../../src/printerIntervals';
import {
    editWebsiteMinutes,
    initialWebsiteDelay,
    selectWebsiteDelay,
    serviceIsDisabled,
    type WebsiteDelayDraft,
    type WebsiteDelayMode,
} from './serviceDelay';

type Kind = 'websites' | 'currencies' | 'printers';
type Row = Record<string, unknown>;
type Draft = {
    kind: Kind;
    index: number | null;
    original?: Row;
    row: Row;
    websiteDelay?: WebsiteDelayDraft;
    intervalMode?: 'default' | 'manual';
    intervalText?: string;
    intervalInvalid?: boolean;
};
const groups: Kind[] = ['websites', 'currencies', 'printers'];
const valueKey = { websites: 'url', currencies: 'codes', printers: 'address' } as const;
const words: Record<string, string[]> = {
    en: [
        'Additional services',
        'Website',
        'Currency',
        'HP printer',
        'Name',
        'Service',
        'Value',
        'HTTP(S) URL',
        'Country / currency',
        'Printer IP / hostname',
        'Away delay (min)',
        'Enabled (-1) / off (0)',
        'Cancel',
        'Apply',
        'Edit',
        'Delete',
        '-1 = global delay; 0 = off',
        'For new printer integrations, consider the ipp adapter.',
        'Invalid or conflicting service settings. Existing values remain unchanged.',
    ],
    de: [
        'Zusatzfunktionen',
        'Website',
        'Währung',
        'HP-Drucker',
        'Name',
        'Funktion',
        'Wert',
        'HTTP(S)-URL',
        'Land / Währung',
        'Drucker-IP / Hostname',
        'Ausfallzeit (min)',
        'Aktiv (-1) / aus (0)',
        'Abbrechen',
        'Übernehmen',
        'Bearbeiten',
        'Löschen',
        '-1 = globale Verzögerung; 0 = aus',
        'Für neue Druckerintegrationen empfehlen wir den ipp-Adapter.',
        'Ungültige oder widersprüchliche Dienstdaten. Bestehende Werte bleiben unverändert.',
    ],
    ru: [
        'Дополнительные службы',
        'Сайт',
        'Валюта',
        'Принтер HP',
        'Имя',
        'Служба',
        'Значение',
        'HTTP(S) URL',
        'Страна / валюта',
        'IP / имя принтера',
        'Задержка отказа (мин)',
        'Вкл. (-1) / выкл. (0)',
        'Отмена',
        'Применить',
        'Изменить',
        'Удалить',
        '-1 = общий таймаут; 0 = выкл.',
        'Для новых принтеров используйте адаптер ipp.',
        'Неверные или конфликтующие настройки. Ничего не изменено.',
    ],
    pt: [
        'Serviços adicionais',
        'Site',
        'Moeda',
        'Impressora HP',
        'Nome',
        'Serviço',
        'Valor',
        'URL HTTP(S)',
        'País / moeda',
        'IP / nome da impressora',
        'Atraso de falha (min)',
        'Ativo (-1) / desligado (0)',
        'Cancelar',
        'Aplicar',
        'Editar',
        'Eliminar',
        '-1 = atraso global; 0 = desligado',
        'Para novas impressoras, considere o adaptador ipp.',
        'Definições inválidas ou em conflito. Valores existentes mantidos.',
    ],
    nl: [
        'Aanvullende diensten',
        'Website',
        'Valuta',
        'HP-printer',
        'Naam',
        'Dienst',
        'Waarde',
        'HTTP(S)-URL',
        'Land / valuta',
        'Printer-IP / hostnaam',
        'Uitvalvertraging (min)',
        'Aan (-1) / uit (0)',
        'Annuleren',
        'Toepassen',
        'Bewerken',
        'Verwijderen',
        '-1 = globale vertraging; 0 = uit',
        'Gebruik voor nieuwe printers bij voorkeur de ipp-adapter.',
        'Ongeldige of conflicterende instellingen. Bestaande waarden behouden.',
    ],
    fr: [
        'Services supplémentaires',
        'Site web',
        'Devise',
        'Imprimante HP',
        'Nom',
        'Service',
        'Valeur',
        'URL HTTP(S)',
        'Pays / devise',
        'IP / nom d’hôte imprimante',
        'Délai d’arrêt (min)',
        'Actif (-1) / arrêt (0)',
        'Annuler',
        'Appliquer',
        'Modifier',
        'Supprimer',
        '-1 = délai global ; 0 = arrêt',
        'Pour de nouvelles imprimantes, privilégiez l’adaptateur ipp.',
        'Réglages invalides ou en conflit. Valeurs existantes conservées.',
    ],
    it: [
        'Servizi aggiuntivi',
        'Sito web',
        'Valuta',
        'Stampante HP',
        'Nome',
        'Servizio',
        'Valore',
        'URL HTTP(S)',
        'Paese / valuta',
        'IP / nome host stampante',
        'Ritardo guasto (min)',
        'Attivo (-1) / spento (0)',
        'Annulla',
        'Applica',
        'Modifica',
        'Elimina',
        '-1 = ritardo globale; 0 = spento',
        'Per nuove stampanti, usare l’adattatore ipp.',
        'Impostazioni non valide o in conflitto. Valori esistenti invariati.',
    ],
    es: [
        'Servicios adicionales',
        'Sitio web',
        'Divisa',
        'Impresora HP',
        'Nombre',
        'Servicio',
        'Valor',
        'URL HTTP(S)',
        'País / divisa',
        'IP / nombre de impresora',
        'Retraso de fallo (min)',
        'Activo (-1) / apagado (0)',
        'Cancelar',
        'Aplicar',
        'Editar',
        'Eliminar',
        '-1 = demora global; 0 = apagado',
        'Para nuevas impresoras, considere el adaptador ipp.',
        'Ajustes no válidos o en conflicto. Valores existentes conservados.',
    ],
    pl: [
        'Usługi dodatkowe',
        'Witryna',
        'Waluta',
        'Drukarka HP',
        'Nazwa',
        'Usługa',
        'Wartość',
        'URL HTTP(S)',
        'Kraj / waluta',
        'IP / nazwa drukarki',
        'Opóźnienie awarii (min)',
        'Włączone (-1) / wył. (0)',
        'Anuluj',
        'Zastosuj',
        'Edytuj',
        'Usuń',
        '-1 = globalne opóźnienie; 0 = wył.',
        'Dla nowych drukarek zalecamy adapter ipp.',
        'Nieprawidłowe lub konfliktujące ustawienia. Wartości zachowane.',
    ],
    uk: [
        'Додаткові служби',
        'Сайт',
        'Валюта',
        'Принтер HP',
        'Назва',
        'Служба',
        'Значення',
        'HTTP(S)-URL',
        'Країна / валюта',
        'IP / ім’я принтера',
        'Затримка відмови (хв)',
        'Увімк. (-1) / вимк. (0)',
        'Скасувати',
        'Застосувати',
        'Редагувати',
        'Видалити',
        '-1 = загальна затримка; 0 = вимк.',
        'Для нових принтерів радимо адаптер ipp.',
        'Недійсні чи конфліктні налаштування. Наявні значення збережено.',
    ],
    'zh-cn': [
        '附加服务',
        '网站',
        '货币',
        'HP 打印机',
        '名称',
        '服务',
        '值',
        'HTTP(S) URL',
        '国家 / 货币',
        '打印机 IP / 主机名',
        '故障延迟（分钟）',
        '启用 (-1) / 禁用 (0)',
        '取消',
        '应用',
        '编辑',
        '删除',
        '-1 = 全局延迟；0 = 关闭',
        '新打印机建议使用 ipp 适配器。',
        '设置无效或冲突。现有值已保留。',
    ],
};
const serviceModeLabels: Record<string, string[]> = {
    en: [
        'Away delay',
        'Monitoring',
        'Default',
        'Off',
        'Manual',
        'Minutes',
        'Active',
        'Enter a positive number of minutes.',
    ],
    de: [
        'Ausfallzeit',
        'Überwachung',
        'Standard',
        'Aus',
        'Manuell',
        'Minuten',
        'Aktiv',
        'Bitte eine positive Minutenzahl eingeben.',
    ],
    ru: [
        'Задержка отказа',
        'Мониторинг',
        'По умолчанию',
        'Выкл.',
        'Вручную',
        'Минуты',
        'Вкл.',
        'Введите положительное число минут.',
    ],
    pt: [
        'Atraso de falha',
        'Monitorização',
        'Padrão',
        'Desligado',
        'Manual',
        'Minutos',
        'Ativo',
        'Introduza um número positivo de minutos.',
    ],
    nl: [
        'Uitvalvertraging',
        'Bewaking',
        'Standaard',
        'Uit',
        'Handmatig',
        'Minuten',
        'Aan',
        'Voer een positief aantal minuten in.',
    ],
    fr: [
        'Délai d’arrêt',
        'Surveillance',
        'Par défaut',
        'Arrêt',
        'Manuel',
        'Minutes',
        'Actif',
        'Saisissez un nombre positif de minutes.',
    ],
    it: [
        'Ritardo guasto',
        'Monitoraggio',
        'Predefinito',
        'Spento',
        'Manuale',
        'Minuti',
        'Attivo',
        'Inserisci un numero positivo di minuti.',
    ],
    es: [
        'Retraso de fallo',
        'Supervisión',
        'Predeterminado',
        'Apagado',
        'Manual',
        'Minutos',
        'Activo',
        'Introduce un número positivo de minutos.',
    ],
    pl: [
        'Opóźnienie awarii',
        'Monitorowanie',
        'Domyślnie',
        'Wył.',
        'Ręcznie',
        'Minuty',
        'Wł.',
        'Wpisz dodatnią liczbę minut.',
    ],
    uk: [
        'Затримка відмови',
        'Моніторинг',
        'Стандарт',
        'Вимк.',
        'Вручну',
        'Хвилини',
        'Увімк.',
        'Введіть додатне число хвилин.',
    ],
    'zh-cn': ['故障延迟', '监控', '默认', '关闭', '手动', '分钟', '启用', '请输入正数分钟。'],
};
const sharedScanLabels: Record<string, string> = {
    en: 'Shared scan interval',
    de: 'Gemeinsames Scanintervall',
    ru: 'Общий интервал сканирования',
    pt: 'Intervalo de pesquisa comum',
    nl: 'Gedeeld scaninterval',
    fr: 'Intervalle de scan commun',
    it: 'Intervallo di scansione condiviso',
    es: 'Intervalo de escaneo compartido',
    pl: 'Wspólny interwał skanowania',
    uk: 'Спільний інтервал сканування',
    'zh-cn': '共享扫描间隔',
};
const pollLabels: Record<string, [string, string, string]> = {
    en: ['Check interval', 'Away time', 'Interval (minutes)'],
    de: ['Abfrageintervall', 'Ausfallzeit', 'Intervall (Minuten)'],
    ru: ['Интервал проверки', 'Задержка отказа', 'Интервал (минуты)'],
    pt: ['Intervalo de verificação', 'Tempo de falha', 'Intervalo (minutos)'],
    nl: ['Controle-interval', 'Uitvalvertraging', 'Interval (minuten)'],
    fr: ['Intervalle de contrôle', 'Délai d’arrêt', 'Intervalle (minutes)'],
    it: ['Intervallo di controllo', 'Ritardo guasto', 'Intervallo (minuti)'],
    es: ['Intervalo de comprobación', 'Retraso de fallo', 'Intervalo (minutos)'],
    pl: ['Interwał sprawdzania', 'Opóźnienie awarii', 'Interwał (minuty)'],
    uk: ['Інтервал перевірки', 'Затримка відмови', 'Інтервал (хвилини)'],
    'zh-cn': ['检查间隔', '故障延迟', '间隔（分钟）'],
};
const printerIntervalLabels: Record<string, [string, string]> = {
    en: ['Ink check interval (minutes)', 'Enter a whole number between 100 and 35,791 minutes.'],
    de: ['Tintenabfrage (Minuten)', 'Ganze Minuten zwischen 100 und 35.791 eingeben.'],
    ru: ['Интервал проверки чернил (минуты)', 'Введите целое число от 100 до 35 791 минут.'],
    pt: ['Intervalo da tinta (minutos)', 'Introduza um número inteiro entre 100 e 35 791 minutos.'],
    nl: ['Inktcontrole (minuten)', 'Voer een geheel getal tussen 100 en 35.791 minuten in.'],
    fr: ['Contrôle d’encre (minutes)', 'Saisissez un entier entre 100 et 35 791 minutes.'],
    it: ['Controllo inchiostro (minuti)', 'Inserisci un intero tra 100 e 35.791 minuti.'],
    es: ['Comprobación de tinta (minutos)', 'Introduce un entero entre 100 y 35.791 minutos.'],
    pl: ['Kontrola tuszu (minuty)', 'Wpisz liczbę całkowitą od 100 do 35 791 minut.'],
    uk: ['Перевірка чорнил (хвилини)', 'Введіть ціле число від 100 до 35 791 хвилин.'],
    'zh-cn': ['墨水检查间隔（分钟）', '请输入 100 到 35,791 之间的整数分钟。'],
};
const currencyRateHelp: Record<string, string> = {
    en: 'Exchange rates show how much 1 EUR is worth in the selected currency.',
    de: 'Die Wechselkurse geben an, wie viel 1 EUR in der ausgewählten Währung entspricht.',
    ru: 'Курс показывает, сколько стоит 1 EUR в выбранной валюте.',
    pt: 'As taxas de câmbio indicam quanto vale 1 EUR na moeda selecionada.',
    nl: 'De wisselkoersen geven aan hoeveel 1 EUR waard is in de geselecteerde valuta.',
    fr: 'Les taux de change indiquent la valeur de 1 EUR dans la devise sélectionnée.',
    it: 'I tassi di cambio indicano quanto vale 1 EUR nella valuta selezionata.',
    es: 'Los tipos de cambio indican cuánto vale 1 EUR en la divisa seleccionada.',
    pl: 'Kursy wymiany pokazują, ile wart jest 1 EUR w wybranej walucie.',
    uk: 'Курси показують, скільки коштує 1 EUR у вибраній валюті.',
    'zh-cn': '汇率表示 1 EUR 等于所选货币的金额。',
};
const currencyReactivation: Record<string, string> = {
    en: 'Previously disabled currency group. Applying this dialog activates it when the settings are saved.',
    de: 'Diese Währungsgruppe war bisher deaktiviert. Mit Übernehmen wird sie beim Speichern der Einstellungen aktiviert.',
    ru: 'Эта группа валют ранее была отключена. Применение активирует её после сохранения настроек.',
    pt: 'Este grupo de moedas estava desativado. Ao aplicar, será ativado quando guardar as definições.',
    nl: 'Deze valutagroep was uitgeschakeld. Bij toepassen wordt deze geactiveerd wanneer de instellingen worden opgeslagen.',
    fr: 'Ce groupe de devises était désactivé. Il sera activé après application et enregistrement des réglages.',
    it: 'Questo gruppo di valute era disattivato. Applicandolo, sarà attivato al salvataggio delle impostazioni.',
    es: 'Este grupo de divisas estaba desactivado. Al aplicar, se activará cuando se guarden los ajustes.',
    pl: 'Ta grupa walut była wyłączona. Zastosowanie aktywuje ją po zapisaniu ustawień.',
    uk: 'Ця група валют була вимкнена. Після застосування її буде активовано під час збереження налаштувань.',
    'zh-cn': '此货币组此前已禁用。应用后将在保存设置时启用。',
};
// Match the backend's historical numeric/string flag semantics. A missing
// setting or non-numeric flag is already treated as active by the runtime.
const currencyDisabled = (row: Row): boolean =>
    (typeof row.enabled === 'number' || typeof row.enabled === 'string') && Number(row.enabled) === 0;
const paths = {
    add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z',
    edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83Z',
    delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12ZM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4Z',
};
const icon = (key: keyof typeof paths) => (
    <SvgIcon fontSize="small">
        <path d={paths[key]} />
    </SvgIcon>
);
const text = (value: unknown): string =>
    // oxlint-disable-next-line typescript/no-base-to-string -- Keep existing conversion of legacy or external configuration values.
    Array.isArray(value) ? value.join(', ') : value === null || value === undefined ? '' : String(value);
function rowList(data: Record<string, unknown>, kind: Kind): Row[] | null {
    const value = data[kind] ?? [];
    return Array.isArray(value) && value.every(row => row && typeof row === 'object' && !Array.isArray(row))
        ? value
        : null;
}
function runtimeName(name: unknown, kind?: Kind): string {
    let normalized = typeof name === 'string' ? name.trim().replace(/[\s.]/g, '_') : '';
    const prefix = kind === 'currencies' ? 'ECB' : kind === 'printers' ? 'HP' : '';
    if (prefix && normalized && normalized !== prefix && !normalized.startsWith(`${prefix}-`)) {
        normalized = `${prefix}-${normalized}`;
    }
    return normalized;
}
function normalizedId(name: unknown, kind?: Kind): string {
    return runtimeName(name, kind).replace(/-$/, '');
}

/** Add/edit service drafts alongside the device table; no adapter calls or persistence. */
export default function ServiceEditor({
    config,
    narrow,
    addDevice,
    addLabel,
}: {
    config: ConfigGenericProps;
    narrow: boolean;
    addDevice: () => void;
    addLabel: string;
}) {
    const t = words[I18n.getLanguage()] || words.en;
    const modes = serviceModeLabels[I18n.getLanguage()] || serviceModeLabels.en;
    const intervalLabels = printerIntervalLabels[I18n.getLanguage()] || printerIntervalLabels.en;
    const pollT = pollLabels[I18n.getLanguage()] || pollLabels.en;
    const minInterval = (kind: Kind) =>
        kind === 'printers'
            ? MIN_INK_INTERVAL_MINUTES
            : kind === 'currencies'
              ? MIN_CURRENCY_INTERVAL_MINUTES
              : MIN_WEBSITE_INTERVAL_MINUTES;
    const intervalKey = (kind: Kind) => (kind === 'printers' ? 'inkIntervalMinutes' : 'pollIntervalMinutes');
    const explicitInterval = (kind: Kind, raw: unknown) =>
        kind === 'printers'
            ? explicitInkInterval(raw)
            : explicitServiceInterval(kind === 'currencies' ? 'ECB' : 'URL', raw);
    const defaultInterval = (kind: Kind): number => {
        if (kind === 'printers') {
            return legacyInkInterval(config.data.printerdelay);
        }
        if (kind === 'currencies') {
            return parseInt(String(config.data.currencyIntervalMinutes ?? config.data.external));
        }
        return (
            explicitServiceInterval('URL', config.data.websiteIntervalMinutes) ??
            Math.max(15, parseInt(String(config.data.scandelay)) || 30) / 60
        );
    };
    const defaultIntervalLabel = (kind: Kind): string => {
        const n = defaultInterval(kind);
        if (!Number.isFinite(n) || n <= 0) {
            return `${modes[2]} (${modes[3]})`;
        }
        const sharedWebsite =
            kind === 'websites' && explicitServiceInterval('URL', config.data.websiteIntervalMinutes) === undefined;
        const text = sharedWebsite
            ? `${String(Math.round(n * 60))} s · ${sharedScanLabels[I18n.getLanguage()] || sharedScanLabels.en}`
            : `${String(n)} min`;
        return `${modes[2]} (${text})`;
    };
    const modeText = (kind: Kind, row: Row): string => {
        if (serviceIsDisabled(row.enabled)) {
            return modes[3];
        }
        if (kind === 'currencies' && !((explicitInterval(kind, row[intervalKey(kind)]) ?? defaultInterval(kind)) > 0)) {
            return modes[3];
        }
        return modes[6];
    };
    const intervalDisplay = (kind: Kind, row: Row): string => {
        const override = explicitInterval(kind, row[intervalKey(kind)]);
        const n = override ?? defaultInterval(kind);
        if (serviceIsDisabled(row.enabled) || !(n > 0) || !Number.isFinite(n)) {
            return '—';
        }
        const text = kind === 'websites' && n < 1 ? `${String(n * 60)} s` : `${String(n)} min`;
        return override === undefined ? `${text} (${modes[2]})` : text;
    };
    const awayDisplay = (kind: Kind, row: Row): string => {
        if (kind !== 'websites' || serviceIsDisabled(row.enabled)) {
            return '—';
        }
        const delay = initialWebsiteDelay(row.enabled);
        return delay.mode === 'default'
            ? `${String(configuredStandardAwaySeconds(config.data.delayaway, config.data.delayawaySeconds))} s (${
                  modes[2]
              })`
            : `${delay.text} min`;
    };
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState(false);
    const disabled = !!config.disabled;
    const lists = Object.fromEntries(groups.map(kind => [kind, rowList(config.data, kind)])) as Record<
        Kind,
        Row[] | null
    >;
    const kindLabel = (kind: Kind) => t[groups.indexOf(kind) + 1];
    const open = (kind: Kind, index: number | null) => {
        const row =
            index === null
                ? { name: '', [valueKey[kind]]: kind === 'currencies' ? [] : '', enabled: -1 }
                : lists[kind]?.[index];
        if (!row) {
            return;
        }
        setError(false);
        setDraft({
            kind,
            index,
            row: { ...row },
            ...(kind === 'websites' ? { websiteDelay: initialWebsiteDelay(row.enabled) } : {}),
            intervalMode: explicitInterval(kind, row[intervalKey(kind)]) === undefined ? 'default' : 'manual',
            intervalText: String(
                explicitInterval(kind, row[intervalKey(kind)]) ??
                    explicitInterval(kind, defaultInterval(kind)) ??
                    minInterval(kind),
            ),
            intervalInvalid: false,
            original: index === null ? undefined : JSON.parse(JSON.stringify(row)),
        });
    };
    const update = (field: string, value: unknown) =>
        setDraft(current => (current ? { ...current, row: { ...current.row, [field]: value } } : null));
    const updateWebsite = (change: (current: WebsiteDelayDraft) => WebsiteDelayDraft) => {
        setDraft(current => {
            if (!current?.websiteDelay) {
                return current;
            }
            const websiteDelay = change(current.websiteDelay);
            return {
                ...current,
                websiteDelay,
                row: Object.is(websiteDelay.enabled, current.row.enabled)
                    ? current.row
                    : { ...current.row, enabled: websiteDelay.enabled },
            };
        });
    };
    const setIntervalMode = (mode: 'default' | 'manual') => {
        setDraft(current => {
            if (!current || current.intervalMode === mode) {
                return current;
            }
            const key = intervalKey(current.kind);
            const row = { ...current.row };
            const interval =
                explicitInterval(current.kind, current.intervalText) ??
                explicitInterval(current.kind, defaultInterval(current.kind)) ??
                minInterval(current.kind);
            if (mode === 'default') {
                delete row[key];
            } else {
                row[key] = interval;
            }
            return { ...current, row, intervalMode: mode, intervalText: String(interval), intervalInvalid: false };
        });
    };
    const editInterval = (text: string) => {
        setDraft(current => {
            if (!current) {
                return current;
            }
            const key = intervalKey(current.kind);
            const parsed = explicitInterval(current.kind, text);
            return {
                ...current,
                intervalText: text,
                intervalInvalid: parsed === undefined,
                row:
                    parsed === undefined || parsed === explicitInterval(current.kind, current.row[key])
                        ? current.row
                        : { ...current.row, [key]: parsed },
            };
        });
    };
    const invalidDraft = (value: Draft | null) =>
        !!value?.websiteDelay?.invalid ||
        !!(value?.intervalInvalid && (value.kind === 'currencies' || !serviceIsDisabled(value.row.enabled)));
    const saveRows = (kind: Kind, rows: Row[]) => {
        const next = { ...config.data, [kind]: rows };
        config.onChange(next, undefined, () => config.oContext.forceUpdate([kind], next));
    };
    const apply = () => {
        if (!draft || disabled || invalidDraft(draft)) {
            return;
        }
        const { kind, index, original } = draft;
        // Reactivation requires an explicit Apply and the normal Admin Save.
        // Other edits or merely opening/canceling this dialog never change the flag.
        const row = kind === 'currencies' && currencyDisabled(draft.row) ? { ...draft.row, enabled: -1 } : draft.row;
        const list = rowList(config.data, kind);
        if (!list || (index !== null && JSON.stringify(list[index]) !== JSON.stringify(original))) {
            setError(true);
            return;
        }
        if (index !== null && JSON.stringify(row) === JSON.stringify(original)) {
            setDraft(null);
            return;
        }
        const id = normalizedId(row.name, kind);
        const name = runtimeName(row.name, kind);
        const rawValue = row[valueKey[kind]];
        const values = Array.isArray(rawValue) ? rawValue : typeof rawValue === 'string' ? rawValue.split(',') : [];
        const input = values.some(value => typeof value === 'string' && value.trim());
        const valid =
            typeof row.name === 'string' &&
            name.length >= 2 &&
            input &&
            (kind !== 'websites' || values.every(url => typeof url === 'string' && /^https?:\/\//i.test(url.trim()))) &&
            (kind === 'currencies' || row.enabled === undefined || Number.isFinite(Number(row.enabled)));
        const otherIds = [
            ...((Array.isArray(config.data.devices) ? config.data.devices : []) as Row[])
                .filter(Boolean)
                .map(row => normalizedId(row.name)),
            ...groups.flatMap(type =>
                (rowList(config.data, type) || [])
                    .filter((_, i) => type !== kind || i !== index)
                    .map(row => normalizedId(row.name, type)),
            ),
        ];
        const reserved = [
            'info',
            '_ExternalNetwork',
            '_uIPs',
            '_uBTs',
            '_allHere',
            '_isHere',
            '_notHere',
            '_nHere',
            ...Object.getOwnPropertyNames(Object.prototype),
        ];
        if (
            !valid ||
            !id ||
            reserved.includes(id) ||
            reserved.includes(name) ||
            /^_UWZ\d*$/.test(id) ||
            ((index === null || id !== normalizedId(original?.name, kind)) && otherIds.includes(id))
        ) {
            setError(true);
            return;
        }
        saveRows(kind, index === null ? [...list, row] : list.map((item, i) => (i === index ? row : item)));
        setDraft(null);
    };
    const rows = groups.flatMap(kind => (lists[kind] || []).map((row, index) => ({ kind, row, index })));
    const columns =
        'minmax(78px,.8fr) minmax(70px,1fr) minmax(0,1.35fr) minmax(72px,.8fr) minmax(96px,1fr) minmax(88px,1fr) 76px';
    return (
        <>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
                <Button
                    variant="outlined"
                    color="primary"
                    type="button"
                    startIcon={icon('add')}
                    disabled={disabled}
                    onClick={addDevice}
                    sx={{ minHeight: 40 }}
                >
                    {addLabel}
                </Button>
                {groups.map(kind => (
                    <Button
                        key={kind}
                        variant="outlined"
                        color="primary"
                        type="button"
                        startIcon={icon('add')}
                        disabled={disabled || lists[kind] === null}
                        onClick={() => open(kind, null)}
                        sx={{ minHeight: 40 }}
                    >
                        {kindLabel(kind)}
                    </Button>
                ))}
            </Box>
            {groups.some(kind => lists[kind] === null) && (
                <Alert
                    severity="warning"
                    sx={{ mt: 1.5 }}
                >
                    {t[18]}
                </Alert>
            )}
            <Box
                data-radar-service-editor="true"
                sx={{ mt: 2.5, width: '100%', minWidth: 0 }}
            >
                <SectionHeading title={t[0]} />
                <Paper variant="outlined">
                    {!narrow && (
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: columns,
                                gap: 1.5,
                                p: 1.5,
                                bgcolor: theme =>
                                    alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.26 : 0.18),
                                borderBottom: 1,
                                borderColor: 'divider',
                            }}
                        >
                            {[t[5], t[4], t[6], modes[1], pollT[0], pollT[1]].map(label => (
                                <Typography
                                    key={label}
                                    variant="body2"
                                    sx={{ fontWeight: 500 }}
                                >
                                    {label}
                                </Typography>
                            ))}
                        </Box>
                    )}
                    {rows.map(({ kind, row, index }) => (
                        <Box
                            key={kind + index}
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: narrow ? 'repeat(2,minmax(0,1fr))' : columns,
                                alignItems: 'center',
                                gap: narrow ? 0.5 : 1.5,
                                px: 1.5,
                                py: 1,
                                borderBottom: 1,
                                borderColor: 'divider',
                            }}
                        >
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: narrow ? 500 : 400 }}
                            >
                                {kindLabel(kind)}
                            </Typography>
                            <Typography
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere' }}
                            >
                                {text(row.name)}
                            </Typography>
                            <Typography
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere', gridColumn: narrow ? '1 / -1' : undefined }}
                            >
                                {text(row[valueKey[kind]])}
                            </Typography>
                            <Typography
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere' }}
                            >
                                {narrow ? `${modes[1]}: ` : ''}
                                {modeText(kind, row)}
                            </Typography>
                            <Typography
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere' }}
                            >
                                {narrow ? `${pollT[0]}: ` : ''}
                                {intervalDisplay(kind, row)}
                            </Typography>
                            <Typography
                                variant="body2"
                                sx={{ overflowWrap: 'anywhere' }}
                            >
                                {narrow ? `${pollT[1]}: ` : ''}
                                {awayDisplay(kind, row)}
                            </Typography>
                            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                                <Tooltip title={t[14]}>
                                    <span>
                                        <IconButton
                                            size="small"
                                            type="button"
                                            disabled={disabled}
                                            aria-label={`${t[14]} ${kindLabel(kind)} ${text(row.name)}`}
                                            onClick={() => open(kind, index)}
                                        >
                                            {icon('edit')}
                                        </IconButton>
                                    </span>
                                </Tooltip>
                                <Tooltip title={t[15]}>
                                    <span>
                                        <IconButton
                                            size="small"
                                            type="button"
                                            disabled={disabled}
                                            aria-label={`${t[15]} ${kindLabel(kind)} ${text(row.name)}`}
                                            onClick={() => {
                                                const list = rowList(config.data, kind);
                                                if (list && JSON.stringify(list[index]) === JSON.stringify(row)) {
                                                    saveRows(
                                                        kind,
                                                        list.filter((_, i) => i !== index),
                                                    );
                                                }
                                            }}
                                        >
                                            {icon('delete')}
                                        </IconButton>
                                    </span>
                                </Tooltip>
                            </Box>
                        </Box>
                    ))}
                    <ServiceGlobalRows
                        config={config}
                        narrow={narrow}
                        columns={columns}
                    />
                </Paper>
            </Box>
            <Dialog
                open={draft !== null}
                onClose={() => setDraft(null)}
                fullWidth
                maxWidth="sm"
                slotProps={{
                    paper: {
                        sx: {
                            '@media (max-width: 600px)': {
                                m: 1.5,
                                width: 'calc(100% - 24px)',
                                maxHeight: 'calc(100% - 24px)',
                                '& .MuiTypography-body2': { fontSize: '0.8125rem' },
                                '& .MuiDialogTitle-root': { fontSize: '1.1rem' },
                            },
                        },
                    },
                }}
            >
                {draft && (
                    <>
                        <DialogTitle>{kindLabel(draft.kind)}</DialogTitle>
                        <DialogContent>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
                                {error && <Alert severity="warning">{t[18]}</Alert>}
                                <TextField
                                    autoFocus
                                    fullWidth
                                    label={t[4]}
                                    value={text(draft.row.name)}
                                    onChange={event => update('name', event.target.value)}
                                />
                                {draft.kind === 'currencies' ? (
                                    <Box>
                                        <Typography
                                            variant="body2"
                                            sx={{ mb: 0.5 }}
                                        >
                                            {t[8]}
                                        </Typography>
                                        <CurrencySelect
                                            {...config}
                                            data={draft.row}
                                            attr="codes"
                                            onChange={(_, codes) => update('codes', codes)}
                                        />
                                        <Typography
                                            variant="body2"
                                            color="text.secondary"
                                            sx={{ mt: 1 }}
                                        >
                                            {currencyRateHelp[I18n.getLanguage()] || currencyRateHelp.en}
                                        </Typography>
                                    </Box>
                                ) : (
                                    <TextField
                                        fullWidth
                                        label={draft.kind === 'websites' ? t[7] : t[9]}
                                        value={text(draft.row[valueKey[draft.kind]])}
                                        onChange={event => update(valueKey[draft.kind], event.target.value)}
                                    />
                                )}
                                {draft.kind === 'currencies' ? (
                                    currencyDisabled(draft.row) && (
                                        <Alert severity="info">
                                            {currencyReactivation[I18n.getLanguage()] || currencyReactivation.en}
                                        </Alert>
                                    )
                                ) : draft.websiteDelay ? (
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label={modes[0]}
                                            value={draft.websiteDelay.mode}
                                            sx={{ flex: '1 1 160px', minWidth: 0 }}
                                            onChange={event =>
                                                updateWebsite(current =>
                                                    selectWebsiteDelay(
                                                        current,
                                                        event.target.value as WebsiteDelayMode,
                                                        configuredStandardAwaySeconds(
                                                            config.data.delayaway,
                                                            config.data.delayawaySeconds,
                                                        ) / 60,
                                                    ),
                                                )
                                            }
                                        >
                                            <MenuItem value="default">
                                                {modes[2]} (
                                                {configuredStandardAwaySeconds(
                                                    config.data.delayaway,
                                                    config.data.delayawaySeconds,
                                                )}{' '}
                                                s)
                                            </MenuItem>
                                            <MenuItem value="disabled">{modes[3]}</MenuItem>
                                            <MenuItem value="manual">{modes[4]}</MenuItem>
                                        </TextField>
                                        {draft.websiteDelay.mode === 'manual' && (
                                            <TextField
                                                label={modes[5]}
                                                value={draft.websiteDelay.text}
                                                sx={{ flex: '1 1 100px', minWidth: 0 }}
                                                error={draft.websiteDelay.invalid}
                                                helperText={draft.websiteDelay.invalid ? modes[7] : undefined}
                                                slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                                                onChange={event =>
                                                    updateWebsite(current =>
                                                        editWebsiteMinutes(current, event.target.value),
                                                    )
                                                }
                                            />
                                        )}
                                    </Box>
                                ) : (
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label={modes[1]}
                                            value={serviceIsDisabled(draft.row.enabled) ? 'off' : 'on'}
                                            sx={{ flex: '1 1 160px', minWidth: 0 }}
                                            onChange={event => {
                                                const off = event.target.value === 'off';
                                                if (off !== serviceIsDisabled(draft.row.enabled)) {
                                                    update('enabled', off ? 0 : -1);
                                                }
                                            }}
                                        >
                                            <MenuItem value="on">{modes[6]}</MenuItem>
                                            <MenuItem value="off">{modes[3]}</MenuItem>
                                        </TextField>
                                    </Box>
                                )}
                                {(draft.kind === 'currencies' || !serviceIsDisabled(draft.row.enabled)) && (
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label={pollT[0]}
                                            value={draft.intervalMode ?? 'default'}
                                            sx={{
                                                flex: '1 1 160px',
                                                minWidth: 0,
                                                '& .MuiSelect-select': {
                                                    whiteSpace: 'normal',
                                                    overflowWrap: 'anywhere',
                                                },
                                            }}
                                            onChange={event =>
                                                setIntervalMode(event.target.value as 'default' | 'manual')
                                            }
                                        >
                                            <MenuItem
                                                value="default"
                                                sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                                            >
                                                {defaultIntervalLabel(draft.kind)}
                                            </MenuItem>
                                            <MenuItem value="manual">{modes[4]}</MenuItem>
                                        </TextField>
                                        {draft.intervalMode === 'manual' && (
                                            <TextField
                                                label={draft.kind === 'printers' ? intervalLabels[0] : pollT[2]}
                                                value={draft.intervalText ?? ''}
                                                sx={{ flex: '1 1 170px', minWidth: 0 }}
                                                error={draft.intervalInvalid}
                                                helperText={`${String(minInterval(draft.kind))}–${String(
                                                    MAX_SERVICE_INTERVAL_MINUTES,
                                                )} min`}
                                                slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                                                onChange={event => editInterval(event.target.value)}
                                            />
                                        )}
                                    </Box>
                                )}
                                {draft.kind === 'printers' && (
                                    <Typography
                                        variant="body2"
                                        color="text.secondary"
                                    >
                                        {t[17]}
                                    </Typography>
                                )}
                            </Box>
                        </DialogContent>
                        <DialogActions>
                            <Button onClick={() => setDraft(null)}>{t[12]}</Button>
                            <Button
                                variant="contained"
                                disabled={disabled || invalidDraft(draft)}
                                onClick={apply}
                            >
                                {t[13]}
                            </Button>
                        </DialogActions>
                    </>
                )}
            </Dialog>
        </>
    );
}
