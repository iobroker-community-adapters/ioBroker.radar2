import { useState } from 'react';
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
    SvgIcon,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { explicitServiceInterval, MAX_SERVICE_INTERVAL_MINUTES } from '../../src/servicePollIntervals';
import { isLongWeatherWarning } from '../../src/weatherWarningConfig';

type Kind = 'external' | 'weather';
type Labels = {
    external: string;
    externalName: string;
    weather: string;
    weatherName: string;
    monitoring: string;
    active: string;
    off: string;
    interval: string;
    minutes: string;
    maximum: string;
    all: string;
    allValue: string;
    detail: string;
    short: string;
    detailed: string;
    away: string;
    edit: string;
    cancel: string;
    apply: string;
    invalid: string;
};
const words: Record<string, Labels> = {
    en: {
        external: 'External IP',
        externalName: 'Public IP address',
        weather: 'Weather',
        weatherName: 'Severe weather warnings',
        monitoring: 'Monitoring',
        active: 'Active',
        off: 'Off',
        interval: 'Interval',
        minutes: 'Minutes',
        maximum: 'Maximum warnings',
        all: '0 = all (plain text); negative = all (HTML); positive = maximum entries.',
        allValue: 'All',
        detail: 'Warning text',
        short: 'Short',
        detailed: 'Detailed',
        away: 'Away delay',
        edit: 'Edit',
        cancel: 'Cancel',
        apply: 'Apply',
        invalid: 'These settings changed while the dialog was open. Reopen it to edit the current values.',
    },
    de: {
        external: 'Externe IP',
        externalName: 'Öffentliche IP-Adresse',
        weather: 'Unwetter',
        weatherName: 'Unwetterwarnungen',
        monitoring: 'Überwachung',
        active: 'Aktiv',
        off: 'Aus',
        interval: 'Intervall',
        minutes: 'Minuten',
        maximum: 'Maximale Warnungen',
        all: '0 = alle (Text); negativ = alle (HTML); positiv = maximale Anzahl.',
        allValue: 'Alle',
        detail: 'Text der Unwetterwarnung',
        short: 'Kurzfassung',
        detailed: 'Ausführlich',
        away: 'Ausfallzeit',
        edit: 'Bearbeiten',
        cancel: 'Abbrechen',
        apply: 'Übernehmen',
        invalid:
            'Die Einstellungen wurden während der Bearbeitung geändert. Öffne den Dialog erneut, um die aktuellen Werte zu bearbeiten.',
    },
    ru: {
        external: 'Внешний IP',
        externalName: 'Публичный IP-адрес',
        weather: 'Погода',
        weatherName: 'Предупреждения о непогоде',
        monitoring: 'Мониторинг',
        active: 'Вкл.',
        off: 'Выкл.',
        interval: 'Интервал',
        minutes: 'Минуты',
        maximum: 'Максимум предупреждений',
        all: '0 = все (текст); отрицательное = все (HTML); положительное = максимум записей.',
        allValue: 'Все',
        detail: 'Текст предупреждения',
        short: 'Краткий',
        detailed: 'Подробный',
        away: 'Задержка отказа',
        edit: 'Изменить',
        cancel: 'Отмена',
        apply: 'Применить',
        invalid: 'Настройки изменились, пока диалог был открыт. Откройте его снова для изменения текущих значений.',
    },
    pt: {
        external: 'IP externo',
        externalName: 'Endereço IP público',
        weather: 'Meteorologia',
        weatherName: 'Avisos de tempo severo',
        monitoring: 'Monitorização',
        active: 'Ativo',
        off: 'Desligado',
        interval: 'Intervalo',
        minutes: 'Minutos',
        maximum: 'Máximo de avisos',
        all: '0 = todos (texto); negativo = todos (HTML); positivo = máximo de entradas.',
        allValue: 'Todos',
        detail: 'Texto do aviso',
        short: 'Resumido',
        detailed: 'Detalhado',
        away: 'Atraso de falha',
        edit: 'Editar',
        cancel: 'Cancelar',
        apply: 'Aplicar',
        invalid:
            'As definições mudaram enquanto o diálogo estava aberto. Abra-o novamente para editar os valores atuais.',
    },
    nl: {
        external: 'Extern IP',
        externalName: 'Openbaar IP-adres',
        weather: 'Weer',
        weatherName: 'Waarschuwingen voor noodweer',
        monitoring: 'Bewaking',
        active: 'Aan',
        off: 'Uit',
        interval: 'Interval',
        minutes: 'Minuten',
        maximum: 'Maximaal aantal waarschuwingen',
        all: '0 = alle (tekst); negatief = alle (HTML); positief = maximaal aantal.',
        allValue: 'Alle',
        detail: 'Waarschuwingstekst',
        short: 'Kort',
        detailed: 'Uitgebreid',
        away: 'Uitvalvertraging',
        edit: 'Bewerken',
        cancel: 'Annuleren',
        apply: 'Toepassen',
        invalid:
            'De instellingen zijn gewijzigd terwijl het dialoogvenster open was. Open dit opnieuw om de huidige waarden te bewerken.',
    },
    fr: {
        external: 'IP externe',
        externalName: 'Adresse IP publique',
        weather: 'Météo',
        weatherName: 'Alertes météo sévères',
        monitoring: 'Surveillance',
        active: 'Actif',
        off: 'Arrêt',
        interval: 'Intervalle',
        minutes: 'Minutes',
        maximum: 'Nombre maximal d’alertes',
        all: '0 = toutes (texte) ; négatif = toutes (HTML) ; positif = nombre maximal.',
        allValue: 'Toutes',
        detail: 'Texte de l’alerte',
        short: 'Résumé',
        detailed: 'Détaillé',
        away: 'Délai d’arrêt',
        edit: 'Modifier',
        cancel: 'Annuler',
        apply: 'Appliquer',
        invalid:
            'Les paramètres ont changé pendant l’ouverture de la boîte de dialogue. Rouvrez-la pour modifier les valeurs actuelles.',
    },
    it: {
        external: 'IP esterno',
        externalName: 'Indirizzo IP pubblico',
        weather: 'Meteo',
        weatherName: 'Avvisi di maltempo',
        monitoring: 'Monitoraggio',
        active: 'Attivo',
        off: 'Spento',
        interval: 'Intervallo',
        minutes: 'Minuti',
        maximum: 'Numero massimo di avvisi',
        all: '0 = tutti (testo); negativo = tutti (HTML); positivo = numero massimo.',
        allValue: 'Tutti',
        detail: 'Testo dell’avviso',
        short: 'Breve',
        detailed: 'Dettagliato',
        away: 'Ritardo guasto',
        edit: 'Modifica',
        cancel: 'Annulla',
        apply: 'Applica',
        invalid:
            'Le impostazioni sono cambiate mentre il dialogo era aperto. Riaprilo per modificare i valori correnti.',
    },
    es: {
        external: 'IP externa',
        externalName: 'Dirección IP pública',
        weather: 'Meteorología',
        weatherName: 'Alertas de tiempo severo',
        monitoring: 'Supervisión',
        active: 'Activo',
        off: 'Apagado',
        interval: 'Intervalo',
        minutes: 'Minutos',
        maximum: 'Máximo de alertas',
        all: '0 = todas (texto); negativo = todas (HTML); positivo = máximo de entradas.',
        allValue: 'Todas',
        detail: 'Texto de la alerta',
        short: 'Resumen',
        detailed: 'Detallado',
        away: 'Retraso de fallo',
        edit: 'Editar',
        cancel: 'Cancelar',
        apply: 'Aplicar',
        invalid:
            'Los ajustes cambiaron mientras el diálogo estaba abierto. Ábrelo de nuevo para editar los valores actuales.',
    },
    pl: {
        external: 'Zewnętrzne IP',
        externalName: 'Publiczny adres IP',
        weather: 'Pogoda',
        weatherName: 'Ostrzeżenia pogodowe',
        monitoring: 'Monitorowanie',
        active: 'Wł.',
        off: 'Wył.',
        interval: 'Interwał',
        minutes: 'Minuty',
        maximum: 'Maksymalna liczba ostrzeżeń',
        all: '0 = wszystkie (tekst); ujemna = wszystkie (HTML); dodatnia = maksymalna liczba.',
        allValue: 'Wszystkie',
        detail: 'Tekst ostrzeżenia',
        short: 'Krótki',
        detailed: 'Szczegółowy',
        away: 'Opóźnienie awarii',
        edit: 'Edytuj',
        cancel: 'Anuluj',
        apply: 'Zastosuj',
        invalid:
            'Ustawienia zmieniły się podczas otwarcia okna dialogowego. Otwórz je ponownie, aby zmienić aktualne wartości.',
    },
    uk: {
        external: 'Зовнішній IP',
        externalName: 'Публічна IP-адреса',
        weather: 'Погода',
        weatherName: 'Метеопопередження',
        monitoring: 'Моніторинг',
        active: 'Увімк.',
        off: 'Вимк.',
        interval: 'Інтервал',
        minutes: 'Хвилини',
        maximum: 'Максимум попереджень',
        all: '0 = усі (текст); від’ємне = усі (HTML); додатне = максимальна кількість.',
        allValue: 'Усі',
        detail: 'Текст попередження',
        short: 'Короткий',
        detailed: 'Докладний',
        away: 'Затримка відмови',
        edit: 'Редагувати',
        cancel: 'Скасувати',
        apply: 'Застосувати',
        invalid:
            'Налаштування змінилися, поки діалог був відкритий. Відкрийте його знову, щоб змінити поточні значення.',
    },
    'zh-cn': {
        external: '外部 IP',
        externalName: '公网 IP 地址',
        weather: '天气',
        weatherName: '恶劣天气警报',
        monitoring: '监控',
        active: '启用',
        off: '关闭',
        interval: '间隔',
        minutes: '分钟',
        maximum: '最大警报数',
        all: '0 = 全部（纯文本）；负数 = 全部（HTML）；正数 = 最大条目数。',
        allValue: '全部',
        detail: '警报文本',
        short: '简短',
        detailed: '详细',
        away: '故障延迟',
        edit: '编辑',
        cancel: '取消',
        apply: '应用',
        invalid: '对话框打开时设置已更改。请重新打开并编辑当前值。',
    },
};

const kinds: Kind[] = ['external', 'weather'];
const intervalKey = (kind: Kind): 'external' | 'delayuwz' => (kind === 'external' ? 'external' : 'delayuwz');
const parseLegacy = (raw: unknown): number => parseInt(String(raw));
const displayCount = (raw: unknown): string => {
    const parsed = parseLegacy(raw);
    return Number.isFinite(parsed) ? String(parsed) : '0';
};
const asOriginalType = (raw: unknown, value: number): number | string =>
    typeof raw === 'number' ? value : String(value);
const parseCount = (text: string): number | undefined => {
    if (!/^-?\d+$/.test(text.trim())) {
        return undefined;
    }
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : undefined;
};
type Draft = {
    kind: Kind;
    original: { interval: unknown; count: unknown; detail: unknown };
    initial: { active: boolean; interval: string; count: string; detail: boolean };
    active: boolean;
    interval: string;
    count: string;
    detail: boolean;
};

export function openGlobalServiceDraft(kind: Kind, data: Record<string, unknown>): Draft {
    const interval = data[intervalKey(kind)];
    const active = parseLegacy(interval) > 0;
    const current = {
        active,
        interval: active ? String(parseLegacy(interval)) : kind === 'external' ? '60' : '120',
        count: displayCount(data.numuwz),
        detail: isLongWeatherWarning(data.longuwz),
    };
    return { kind, original: { interval, count: data.numuwz, detail: data.longuwz }, initial: current, ...current };
}
export function globalServiceChanges(draft: Draft, data: Record<string, unknown>): Record<string, unknown> | null {
    const changes: Record<string, unknown> = {};
    const key = intervalKey(draft.kind);
    // Do not overwrite another edit or changed instance settings while open.
    if (
        data[key] !== draft.original.interval ||
        (draft.kind === 'weather' && (data.numuwz !== draft.original.count || data.longuwz !== draft.original.detail))
    ) {
        return null;
    }
    if (draft.active !== draft.initial.active || (draft.active && draft.interval !== draft.initial.interval)) {
        const value = draft.active ? explicitServiceInterval('URL', draft.interval) : 0;
        if (value === undefined) {
            return null;
        }
        const next = asOriginalType(draft.original.interval, value);
        if (next !== draft.original.interval) {
            changes[key] = next;
            // Old instances share `external` with ECB. Freeze the exact
            // inherited value only when the external IP service is changed.
            if (draft.kind === 'external' && data.currencyIntervalMinutes == null) {
                changes.currencyIntervalMinutes = data.external ?? '0';
            }
        }
    }
    if (draft.kind === 'weather') {
        if (draft.count !== draft.initial.count) {
            const value = parseCount(draft.count);
            if (value === undefined) {
                return null;
            }
            changes.numuwz = asOriginalType(draft.original.count, value);
        }
        if (draft.detail !== draft.initial.detail) {
            changes.longuwz = typeof draft.original.detail === 'boolean' ? draft.detail : String(draft.detail);
        }
    }
    return changes;
}

/** Fixed singleton rows within the shared service table; only update the open Admin draft. */
export default function ServiceGlobalRows({
    config,
    narrow,
    columns,
}: {
    config: ConfigGenericProps;
    narrow: boolean;
    columns: string;
}) {
    const t = words[I18n.getLanguage()] || words.en;
    const disabled = Boolean(config.disabled);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState(false);
    const open = (kind: Kind) => {
        setError(false);
        setDraft(openGlobalServiceDraft(kind, config.data));
    };
    const update = (patch: Partial<Draft>) => setDraft(current => (current ? { ...current, ...patch } : null));
    const title = (kind: Kind) => (kind === 'external' ? t.external : t.weather);
    const name = (kind: Kind) => (kind === 'external' ? t.externalName : t.weatherName);
    const intervalInvalid =
        !!draft &&
        draft.active &&
        (draft.active !== draft.initial.active || draft.interval !== draft.initial.interval) &&
        explicitServiceInterval('URL', draft.interval) === undefined;
    const countInvalid =
        !!draft &&
        draft.kind === 'weather' &&
        draft.count !== draft.initial.count &&
        parseCount(draft.count) === undefined;
    const apply = () => {
        if (!draft || disabled || intervalInvalid || countInvalid) {
            return;
        }
        const changes = globalServiceChanges(draft, config.data);
        if (!changes) {
            setError(true);
            return;
        }
        if (Object.keys(changes).length) {
            const next = { ...config.data, ...changes };
            config.onChange(next, undefined, () => config.oContext.forceUpdate(Object.keys(changes), next));
        }
        setDraft(null);
    };
    const value = (kind: Kind) => {
        if (kind === 'external') {
            return '—';
        }
        const count = displayCount(config.data.numuwz);
        const countLabel = count === '0' ? t.allValue : Number(count) < 0 ? `${count} (${t.allValue}, HTML)` : count;
        return `${t.maximum}: ${countLabel} · ${isLongWeatherWarning(config.data.longuwz) ? t.detailed : t.short}`;
    };
    return (
        <>
            {kinds.map((kind, index) => {
                const interval = parseLegacy(config.data[intervalKey(kind)]);
                const active = interval > 0;
                return (
                    <Box
                        key={kind}
                        data-radar-global-service={kind}
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: narrow ? 'repeat(2,minmax(0,1fr))' : columns,
                            alignItems: 'center',
                            gap: narrow ? 0.5 : 1.5,
                            px: 1.5,
                            py: 1,
                            borderBottom: index === kinds.length - 1 ? 0 : 1,
                            borderColor: 'divider',
                        }}
                    >
                        <Typography variant="body2">{title(kind)}</Typography>
                        <Typography
                            variant="body2"
                            sx={{ overflowWrap: 'anywhere' }}
                        >
                            {name(kind)}
                        </Typography>
                        <Typography
                            variant="body2"
                            sx={{
                                overflowWrap: 'anywhere',
                                gridColumn: narrow ? '1 / -1' : undefined,
                                display: narrow && kind === 'external' ? 'none' : undefined,
                            }}
                        >
                            {value(kind)}
                        </Typography>
                        <Typography variant="body2">
                            {narrow ? `${t.monitoring}: ` : ''}
                            {active ? t.active : t.off}
                        </Typography>
                        <Typography variant="body2">
                            {narrow ? `${t.interval}: ` : ''}
                            {active ? `${interval} min` : '—'}
                        </Typography>
                        <Typography
                            variant="body2"
                            sx={{ display: narrow ? 'none' : undefined }}
                        >
                            {narrow ? `${t.away}: ` : ''}—
                        </Typography>
                        <Box
                            sx={{
                                display: 'flex',
                                justifyContent: 'flex-end',
                                gridColumn: narrow ? '1 / -1' : undefined,
                            }}
                        >
                            <Tooltip title={t.edit}>
                                <span>
                                    <IconButton
                                        size="small"
                                        type="button"
                                        disabled={disabled}
                                        aria-label={`${t.edit} ${name(kind)}`}
                                        onClick={() => open(kind)}
                                    >
                                        <SvgIcon fontSize="small">
                                            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83Z" />
                                        </SvgIcon>
                                    </IconButton>
                                </span>
                            </Tooltip>
                        </Box>
                    </Box>
                );
            })}
            <Dialog
                open={draft !== null}
                onClose={() => setDraft(null)}
                maxWidth="sm"
                fullWidth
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
                        <DialogTitle>{name(draft.kind)}</DialogTitle>
                        <DialogContent>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
                                {error && <Alert severity="warning">{t.invalid}</Alert>}
                                <TextField
                                    select
                                    autoFocus
                                    fullWidth
                                    disabled={disabled}
                                    label={t.monitoring}
                                    value={draft.active ? 'active' : 'off'}
                                    onChange={event => update({ active: event.target.value === 'active' })}
                                >
                                    <MenuItem value="active">{t.active}</MenuItem>
                                    <MenuItem value="off">{t.off}</MenuItem>
                                </TextField>
                                {draft.active && (
                                    <TextField
                                        fullWidth
                                        disabled={disabled}
                                        label={`${t.interval} (${t.minutes})`}
                                        value={draft.interval}
                                        error={intervalInvalid}
                                        helperText={`1–${MAX_SERVICE_INTERVAL_MINUTES}`}
                                        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                                        onChange={event => update({ interval: event.target.value })}
                                    />
                                )}
                                {draft.kind === 'weather' && (
                                    <>
                                        <TextField
                                            fullWidth
                                            disabled={disabled}
                                            label={t.maximum}
                                            value={draft.count}
                                            error={countInvalid}
                                            helperText={t.all}
                                            slotProps={{ htmlInput: { inputMode: 'text' } }}
                                            onChange={event => update({ count: event.target.value })}
                                        />
                                        <TextField
                                            select
                                            fullWidth
                                            disabled={disabled}
                                            label={t.detail}
                                            value={draft.detail ? 'true' : 'false'}
                                            onChange={event => update({ detail: event.target.value === 'true' })}
                                        >
                                            <MenuItem value="false">{t.short}</MenuItem>
                                            <MenuItem value="true">{t.detailed}</MenuItem>
                                        </TextField>
                                    </>
                                )}
                            </Box>
                        </DialogContent>
                        <DialogActions>
                            <Button onClick={() => setDraft(null)}>{t.cancel}</Button>
                            <Button
                                variant="contained"
                                disabled={disabled || intervalInvalid || countInvalid}
                                onClick={apply}
                            >
                                {t.apply}
                            </Button>
                        </DialogActions>
                    </>
                )}
            </Dialog>
        </>
    );
}
