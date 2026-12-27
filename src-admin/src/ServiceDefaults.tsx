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
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import {
    effectiveServiceIntervalMs,
    explicitServiceInterval,
    MIN_WEBSITE_INTERVAL_MINUTES,
    MIN_CURRENCY_INTERVAL_MINUTES,
    MAX_SERVICE_INTERVAL_MINUTES,
} from '../../src/servicePollIntervals';
import {
    explicitInkInterval,
    legacyInkInterval,
    MIN_INK_INTERVAL_MINUTES,
    MAX_INK_INTERVAL_MINUTES,
} from '../../src/printerIntervals';

const words: Record<string, string[]> = {
    en: [
        'Defaults',
        'Website',
        'Currency',
        'HP printer',
        'Edit defaults',
        'Cancel',
        'Apply',
        'Shared scan interval',
        'Custom interval',
        'Interval (min)',
        'Disabled',
        'Enter a whole number between',
        'A previous value is retained until you change it.',
        'Settings changed while editing. Reopen this dialog.',
    ],
    de: [
        'Standardwerte',
        'Website',
        'Währung',
        'HP-Drucker',
        'Standardwerte bearbeiten',
        'Abbrechen',
        'Übernehmen',
        'Gemeinsames Scanintervall',
        'Eigenes Intervall',
        'Intervall (min)',
        'Deaktiviert',
        'Ganze Zahl eingeben zwischen',
        'Ein bisheriger Wert bleibt erhalten, bis du ihn änderst.',
        'Die Einstellungen wurden während der Bearbeitung geändert. Öffne den Dialog erneut.',
    ],
    ru: [
        'Значения по умолчанию',
        'Сайт',
        'Валюта',
        'Принтер HP',
        'Изменить значения по умолчанию',
        'Отмена',
        'Применить',
        'Общий интервал сканирования',
        'Свой интервал',
        'Интервал (мин)',
        'Отключено',
        'Введите целое число между',
        'Прежнее значение сохраняется до его изменения.',
        'Настройки изменились. Откройте диалог повторно.',
    ],
    pt: [
        'Valores predefinidos',
        'Site',
        'Moeda',
        'Impressora HP',
        'Editar valores predefinidos',
        'Cancelar',
        'Aplicar',
        'Intervalo de pesquisa comum',
        'Intervalo próprio',
        'Intervalo (min)',
        'Desativado',
        'Introduza um número inteiro entre',
        'O valor anterior é mantido até ser alterado.',
        'As definições mudaram. Reabra este diálogo.',
    ],
    nl: [
        'Standaardwaarden',
        'Website',
        'Valuta',
        'HP-printer',
        'Standaardwaarden bewerken',
        'Annuleren',
        'Toepassen',
        'Gedeeld scaninterval',
        'Eigen interval',
        'Interval (min)',
        'Uitgeschakeld',
        'Voer een geheel getal in tussen',
        'Een vorige waarde blijft behouden tot u deze wijzigt.',
        'De instellingen zijn gewijzigd. Open dit dialoogvenster opnieuw.',
    ],
    fr: [
        'Valeurs par défaut',
        'Site web',
        'Devise',
        'Imprimante HP',
        'Modifier les valeurs par défaut',
        'Annuler',
        'Appliquer',
        'Intervalle de scan commun',
        'Intervalle personnalisé',
        'Intervalle (min)',
        'Désactivé',
        'Saisissez un entier compris entre',
        'La valeur précédente est conservée jusqu’à modification.',
        'Les réglages ont changé. Rouvrez ce dialogue.',
    ],
    it: [
        'Valori predefiniti',
        'Sito web',
        'Valuta',
        'Stampante HP',
        'Modifica valori predefiniti',
        'Annulla',
        'Applica',
        'Intervallo di scansione condiviso',
        'Intervallo personalizzato',
        'Intervallo (min)',
        'Disattivato',
        'Inserire un numero intero tra',
        'Il valore precedente viene conservato finché non viene modificato.',
        'Le impostazioni sono cambiate. Riaprire questa finestra.',
    ],
    es: [
        'Valores predeterminados',
        'Sitio web',
        'Divisa',
        'Impresora HP',
        'Editar valores predeterminados',
        'Cancelar',
        'Aplicar',
        'Intervalo de escaneo compartido',
        'Intervalo personalizado',
        'Intervalo (min)',
        'Desactivado',
        'Introduzca un número entero entre',
        'El valor anterior se conserva hasta que se modifique.',
        'Los ajustes han cambiado. Vuelva a abrir este diálogo.',
    ],
    pl: [
        'Wartości domyślne',
        'Witryna',
        'Waluta',
        'Drukarka HP',
        'Edytuj wartości domyślne',
        'Anuluj',
        'Zastosuj',
        'Wspólny interwał skanowania',
        'Własny interwał',
        'Interwał (min)',
        'Wyłączone',
        'Wprowadź liczbę całkowitą pomiędzy',
        'Poprzednia wartość pozostaje do czasu zmiany.',
        'Ustawienia zmieniły się podczas edycji. Otwórz okno ponownie.',
    ],
    uk: [
        'Типові значення',
        'Сайт',
        'Валюта',
        'Принтер HP',
        'Редагувати типові значення',
        'Скасувати',
        'Застосувати',
        'Спільний інтервал сканування',
        'Власний інтервал',
        'Інтервал (хв)',
        'Вимкнено',
        'Введіть ціле число між',
        'Попереднє значення зберігається до його зміни.',
        'Налаштування змінилися. Відкрийте діалог повторно.',
    ],
    'zh-cn': [
        '默认值',
        '网站',
        '货币',
        'HP 打印机',
        '编辑默认值',
        '取消',
        '应用',
        '共享扫描间隔',
        '自定义间隔',
        '间隔（分钟）',
        '已禁用',
        '输入整数，范围',
        '旧值会保留，直到您修改它。',
        '编辑期间设置已更改。请重新打开此对话框。',
    ],
};

type Values = { websiteMode: 'shared' | 'custom'; website: string; currency: string; printer: string };
type Draft = { values: Values; original: Values; snapshot: unknown[] };
const rawKeys = ['websiteIntervalMinutes', 'currencyIntervalMinutes', 'external', 'printerdelay'] as const;
const snapshot = (data: Record<string, unknown>) => rawKeys.map((key) => data[key]);
function sharedScanSeconds(raw: unknown): number {
    const n = Number(raw);
    const seconds = Number.parseInt(String(Number.isNaN(n) ? 0 : n));
    return seconds < 15 ? 15 : seconds;
}
const finiteText = (n: number) => (Number.isFinite(n) ? String(n) : '');
function initialValues(data: Record<string, unknown>): Values {
    const website = explicitServiceInterval('URL', data.websiteIntervalMinutes);
    const currency =
        effectiveServiceIntervalMs('ECB', undefined, 0, data.currencyIntervalMinutes ?? data.external) / 60_000;
    return {
        websiteMode: website === undefined ? 'shared' : 'custom',
        website:
            website === undefined
                ? String(Math.max(1, Math.ceil(sharedScanSeconds(data.scandelay) / 60)))
                : String(website),
        currency: String(currency),
        printer: finiteText(legacyInkInterval(data.printerdelay)),
    };
}

export default function ServiceDefaults({
    config,
    narrow,
    columns,
}: {
    config: ConfigGenericProps;
    narrow: boolean;
    columns: string;
}) {
    const t = words[I18n.getLanguage()] || words.en;
    const [draft, setDraft] = useState<Draft | null>(null);
    const [conflict, setConflict] = useState(false);
    const current = initialValues(config.data);
    const disabled = !!config.disabled;
    const scanSeconds = sharedScanSeconds(config.data.scandelay);
    const shared = `${finiteText(scanSeconds) || '—'} s · ${t[7]}`;
    const summaries = [
        [t[1], current.websiteMode === 'shared' ? shared : `${current.website} min`],
        [t[2], current.currency === '0' ? t[10] : `${current.currency} min`],
        [t[3], current.printer ? `${current.printer} min` : '—'],
    ];
    const open = () => {
        setConflict(false);
        setDraft({ values: { ...current }, original: current, snapshot: snapshot(config.data) });
    };
    const update = <K extends keyof Values>(key: K, value: Values[K]) => {
        setDraft((old) => (old ? { ...old, values: { ...old.values, [key]: value } } : null));
    };
    const websiteChanged =
        !!draft &&
        (draft.values.websiteMode !== draft.original.websiteMode ||
            (draft.values.websiteMode === 'custom' && draft.values.website !== draft.original.website));
    const currencyChanged = !!draft && draft.values.currency !== draft.original.currency;
    const printerChanged = !!draft && draft.values.printer !== draft.original.printer;
    const websiteInvalid =
        websiteChanged &&
        draft?.values.websiteMode === 'custom' &&
        explicitServiceInterval('URL', draft.values.website) === undefined;
    const currencyInvalid = currencyChanged && explicitServiceInterval('ECB', draft?.values.currency) === undefined;
    const printerInvalid = printerChanged && explicitInkInterval(draft?.values.printer) === undefined;
    const range = (min: number, max: number) => `${t[11]} ${min} – ${max}.`;
    const apply = () => {
        if (!draft || disabled || websiteInvalid || currencyInvalid || printerInvalid) return;
        // Don't overwrite another edit or import that changed these native fields.
        if (JSON.stringify(snapshot(config.data)) !== JSON.stringify(draft.snapshot)) {
            setConflict(true);
            return;
        }
        const changes: Record<string, unknown> = {};
        if (websiteChanged)
            changes.websiteIntervalMinutes =
                draft.values.websiteMode === 'shared' ? '' : explicitServiceInterval('URL', draft.values.website);
        if (currencyChanged) changes.currencyIntervalMinutes = explicitServiceInterval('ECB', draft.values.currency);
        if (printerChanged)
            changes.printerdelay =
                typeof config.data.printerdelay === 'number'
                    ? explicitInkInterval(draft.values.printer)
                    : draft.values.printer.trim();
        const keys = Object.keys(changes);
        if (keys.length) {
            const next = { ...config.data, ...changes };
            config.onChange(next, undefined, () => config.oContext.forceUpdate(keys, next));
        }
        setDraft(null);
    };
    const edit = (
        <Tooltip title={t[4]}>
            <span>
                <IconButton size="small" type="button" aria-label={t[4]} disabled={disabled} onClick={open}>
                    <SvgIcon fontSize="small">
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83L18.88 8.87l1.83-1.83Z" />
                    </SvgIcon>
                </IconButton>
            </span>
        </Tooltip>
    );
    return (
        <>
            <Box
                data-radar-service-defaults="true"
                sx={{
                    display: 'grid',
                    gridTemplateColumns: narrow ? 'minmax(0,1fr) auto' : columns,
                    alignItems: 'center',
                    columnGap: narrow ? 1 : 1.5,
                    rowGap: narrow ? 0.3 : 0,
                    px: 1.5,
                    py: 0.75,
                    borderBottom: 1,
                    borderColor: 'divider',
                    bgcolor: 'action.hover',
                }}
            >
                <Typography variant="body2" sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>
                    {t[0]}
                </Typography>
                <Box
                    sx={{
                        gridColumn: narrow ? '1 / -1' : '5 / 6',
                        gridRow: narrow ? 2 : 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: narrow ? 'row' : 'column',
                        flexWrap: 'wrap',
                        gap: narrow ? '2px 12px' : 0.25,
                    }}
                >
                    {summaries.map(([name, value]) => (
                        <Typography key={name} variant="caption" sx={{ overflowWrap: 'anywhere' }}>
                            {name}: {value}
                        </Typography>
                    ))}
                </Box>
                <Box sx={{ gridColumn: narrow ? 2 : 7, gridRow: 1, display: 'flex', justifyContent: 'flex-end' }}>
                    {edit}
                </Box>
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
                        <DialogTitle>{t[4]}</DialogTitle>
                        <DialogContent>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
                                {conflict && <Alert severity="warning">{t[13]}</Alert>}
                                <TextField
                                    select
                                    autoFocus
                                    fullWidth
                                    label={t[1]}
                                    value={draft.values.websiteMode}
                                    onChange={(event) =>
                                        update('websiteMode', event.target.value as Values['websiteMode'])
                                    }
                                >
                                    <MenuItem value="shared">{shared}</MenuItem>
                                    <MenuItem value="custom">{t[8]}</MenuItem>
                                </TextField>
                                {draft.values.websiteMode === 'custom' && (
                                    <TextField
                                        fullWidth
                                        label={`${t[1]} · ${t[9]}`}
                                        value={draft.values.website}
                                        error={websiteInvalid}
                                        helperText={range(MIN_WEBSITE_INTERVAL_MINUTES, MAX_SERVICE_INTERVAL_MINUTES)}
                                        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                                        onChange={(event) => update('website', event.target.value)}
                                    />
                                )}
                                <TextField
                                    fullWidth
                                    label={`${t[2]} · ${t[9]}`}
                                    value={draft.values.currency}
                                    error={currencyInvalid}
                                    helperText={range(MIN_CURRENCY_INTERVAL_MINUTES, MAX_SERVICE_INTERVAL_MINUTES)}
                                    slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                                    onChange={(event) => update('currency', event.target.value)}
                                />
                                <TextField
                                    fullWidth
                                    label={`${t[3]} · ${t[9]}`}
                                    value={draft.values.printer}
                                    error={printerInvalid}
                                    helperText={range(MIN_INK_INTERVAL_MINUTES, MAX_INK_INTERVAL_MINUTES)}
                                    slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                                    onChange={(event) => update('printer', event.target.value)}
                                />
                                {(!explicitServiceInterval('ECB', draft.original.currency) ||
                                    !explicitInkInterval(draft.original.printer)) && (
                                    <Alert severity="info">{t[12]}</Alert>
                                )}
                            </Box>
                        </DialogContent>
                        <DialogActions>
                            <Button type="button" onClick={() => setDraft(null)}>
                                {t[5]}
                            </Button>
                            <Button
                                variant="contained"
                                type="button"
                                disabled={disabled || !!websiteInvalid || currencyInvalid || printerInvalid || conflict}
                                onClick={apply}
                            >
                                {t[6]}
                            </Button>
                        </DialogActions>
                    </>
                )}
            </Dialog>
        </>
    );
}
