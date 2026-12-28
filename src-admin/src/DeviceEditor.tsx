import { configuredStandardAwaySeconds } from '../../src/standardAwayDelay';
import { useEffect, useRef, useState } from 'react';
import { alpha } from '@mui/material/styles';
import { Alert, Box, IconButton, InputAdornment, Paper, SvgIcon, TextField, Tooltip, Typography } from '@mui/material';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import ServiceEditor from './ServiceEditor';
import SectionHeading, { sectionLabel } from './SectionHeading';
import DeviceDefaults from './DeviceDefaults';
import DelayControl, { delayLabels } from './DelayControl';
import { initialDelayDraft, type DelayDraft } from './deviceDelay';
import { isEmptyDeviceRow } from '../../src/deviceRowValidation';

type DeviceRow = Record<string, unknown>;
const fields = ['name', 'ip', 'macs', 'bluetooth'] as const;
type Field = (typeof fields)[number];
const words: Record<string, string[]> = {
    en: [
        'Name',
        'IP / hostname',
        'Network MAC',
        'Bluetooth MAC',
        'Add device',
        'Move up',
        'Move down',
        'Delete device',
        'Clear field',
        'Invalid device list. The existing settings have been retained.',
        'Fill in or delete every empty device row before saving.',
    ],
    de: [
        'Name',
        'IP / Hostname',
        'Netzwerk-MAC',
        'Bluetooth-MAC',
        'Gerät hinzufügen',
        'Nach oben',
        'Nach unten',
        'Gerät löschen',
        'Feld leeren',
        'Ungültige Geräteliste. Die bisherigen Einstellungen bleiben erhalten.',
        'Fülle oder lösche alle leeren Gerätezeilen vor dem Speichern.',
    ],
    ru: [
        'Имя',
        'IP / имя хоста',
        'MAC сети',
        'MAC Bluetooth',
        'Добавить устройство',
        'Вверх',
        'Вниз',
        'Удалить устройство',
        'Очистить поле',
        'Недопустимый список устройств. Настройки сохранены.',
        'Перед сохранением заполните или удалите все пустые строки устройств.',
    ],
    pt: [
        'Nome',
        'IP / nome de host',
        'MAC de rede',
        'MAC Bluetooth',
        'Adicionar dispositivo',
        'Mover para cima',
        'Mover para baixo',
        'Eliminar dispositivo',
        'Limpar campo',
        'Lista de dispositivos inválida. As definições existentes foram mantidas.',
        'Preencha ou elimine todas as linhas de dispositivos vazias antes de guardar.',
    ],
    nl: [
        'Naam',
        'IP / hostnaam',
        'Netwerk-MAC',
        'Bluetooth-MAC',
        'Apparaat toevoegen',
        'Omhoog',
        'Omlaag',
        'Apparaat verwijderen',
        'Veld wissen',
        'Ongeldige apparatenlijst. Bestaande instellingen zijn behouden.',
        'Vul alle lege apparaatregels in of verwijder ze voordat u opslaat.',
    ],
    fr: [
        'Nom',
        'IP / nom d’hôte',
        'MAC réseau',
        'MAC Bluetooth',
        'Ajouter un appareil',
        'Monter',
        'Descendre',
        'Supprimer l’appareil',
        'Vider le champ',
        'Liste d’appareils invalide. Les réglages existants sont conservés.',
        'Remplissez ou supprimez toutes les lignes d’appareils vides avant d’enregistrer.',
    ],
    it: [
        'Nome',
        'IP / nome host',
        'MAC di rete',
        'MAC Bluetooth',
        'Aggiungi dispositivo',
        'Sposta su',
        'Sposta giù',
        'Elimina dispositivo',
        'Svuota campo',
        'Elenco dispositivi non valido. Le impostazioni esistenti sono conservate.',
        'Compilare o eliminare tutte le righe dei dispositivi vuote prima di salvare.',
    ],
    es: [
        'Nombre',
        'IP / nombre de host',
        'MAC de red',
        'MAC Bluetooth',
        'Añadir dispositivo',
        'Mover arriba',
        'Mover abajo',
        'Eliminar dispositivo',
        'Borrar campo',
        'Lista de dispositivos no válida. Se mantienen los ajustes existentes.',
        'Complete o elimine todas las filas de dispositivos vacías antes de guardar.',
    ],
    pl: [
        'Nazwa',
        'IP / nazwa hosta',
        'MAC sieci',
        'MAC Bluetooth',
        'Dodaj urządzenie',
        'Przesuń w górę',
        'Przesuń w dół',
        'Usuń urządzenie',
        'Wyczyść pole',
        'Nieprawidłowa lista urządzeń. Zachowano dotychczasowe ustawienia.',
        'Przed zapisaniem uzupełnij lub usuń wszystkie puste wiersze urządzeń.',
    ],
    uk: [
        'Назва',
        'IP / ім’я хоста',
        'MAC мережі',
        'MAC Bluetooth',
        'Додати пристрій',
        'Перемістити вгору',
        'Перемістити вниз',
        'Видалити пристрій',
        'Очистити поле',
        'Неприпустимий список пристроїв. Наявні налаштування збережено.',
        'Перед збереженням заповніть або видаліть усі порожні рядки пристроїв.',
    ],
    'zh-cn': [
        '名称',
        'IP / 主机名',
        '网络 MAC',
        '蓝牙 MAC',
        '添加设备',
        '上移',
        '下移',
        '删除设备',
        '清空字段',
        '设备列表无效。现有设置已保留。',
        '保存前请填写或删除所有空白的设备行。',
    ],
};
const paths = {
    add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z',
    up: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.59 5.58L20 12l-8-8-8 8Z',
    down: 'M20 12l-1.41-1.41L13 16.17V4h-2v12.17l-5.59-5.58L4 12l8 8 8-8Z',
    delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12ZM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4Z',
    clear: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z',
};
const icon = (name: keyof typeof paths) => (
    <SvgIcon fontSize="small">
        <path d={paths[name]} />
    </SvgIcon>
);
const text = (value: unknown): string =>
    // oxlint-disable-next-line typescript/no-base-to-string -- Keep existing conversion of legacy or external configuration values.
    Array.isArray(value) ? value.join(',') : value === undefined || value === null ? '' : String(value);
const validRows = (value: unknown): value is DeviceRow[] =>
    Array.isArray(value) && value.every(row => !!row && typeof row === 'object' && !Array.isArray(row));

const deviceRowsError = (rows: unknown, t: string[]): string | undefined =>
    validRows(rows) && rows.some(isEmptyDeviceRow) ? t[10] : undefined;

// Admin forwards the same error to its dialog-wide map and the active tab's own badge.
// The documented forceUpdate callback belongs to one configuration dialog (including across tabs).
// Track only tabs that reported an invalid row, so fixing the row clears their badges too.
const reportedTabs = new WeakMap<ConfigGenericProps['oContext']['forceUpdate'], Set<ConfigGenericProps['onError']>>();
function reportDeviceRowsError(
    dialog: ConfigGenericProps['oContext']['forceUpdate'],
    onError: ConfigGenericProps['onError'],
    error: string | undefined,
): void {
    if (error) {
        const tabs = reportedTabs.get(dialog) || new Set<ConfigGenericProps['onError']>();
        tabs.add(onError);
        reportedTabs.set(dialog, tabs);
        onError('devices', error);
    } else {
        const tabs = reportedTabs.get(dialog);
        reportedTabs.delete(dialog);
        tabs?.forEach(report => report('devices'));
        if (!tabs?.has(onError)) {
            onError('devices');
        }
    }
}

/** Admin retains errors when its active tab is unmounted; never clear errors just for navigating. */
function useDeviceRowsError(props: ConfigGenericProps, t: string[]): string | undefined {
    const error = deviceRowsError(props.data.devices, t);
    const onError = props.onError;
    const dialog = props.oContext.forceUpdate;
    useEffect(() => {
        reportDeviceRowsError(dialog, onError, error);
    }, [dialog, onError, error]);
    return error;
}

/** Also guard saved/imported empty rows when Admin initially opens a different tab. */
export function DeviceRowsValidation(props: ConfigGenericProps) {
    const t = words[I18n.getLanguage()] || words.en;
    const error = useDeviceRowsError(props, t);
    return error ? <Alert severity="error">{error}</Alert> : null;
}

/** Native-theme editor backed exclusively by the unsaved Admin dialog's devices array. */
export default function DeviceEditor(props: ConfigGenericProps) {
    const t = words[I18n.getLanguage()] || words.en;
    const container = useRef<HTMLDivElement>(null);
    const [narrow, setNarrow] = useState(false);
    // The row-index entries move with explicit reordering/deletion; a signature prevents
    // an externally replaced row inheriting the draft of a different device.
    const delayDrafts = useRef(new Map<number, { signature: string; draft: DelayDraft }>());
    const [, refreshDrafts] = useState(0);
    const delayT = delayLabels();
    useEffect(() => {
        const node = container.current;
        if (!node) {
            return;
        }
        const measure = () => setNarrow(node.getBoundingClientRect().width < 900);
        measure();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', measure);
            return () => window.removeEventListener('resize', measure);
        }
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    const rows = props.data.devices;
    const error = useDeviceRowsError(props, t);
    if (!validRows(rows)) {
        return <Alert severity="warning">{t[9]}</Alert>;
    }
    const disabled = !!props.disabled;
    const signature = (row: DeviceRow) => JSON.stringify([row.name, row.ip, row.macs, row.bluetooth, row.enabled]);
    const getDraft = (row: DeviceRow, index: number): DelayDraft => {
        const remembered = delayDrafts.current.get(index);
        return remembered && remembered.signature === signature(row) && Object.is(remembered.draft.enabled, row.enabled)
            ? remembered.draft
            : initialDelayDraft(row.enabled);
    };
    const remember = (row: DeviceRow, index: number, draft: DelayDraft): void => {
        delayDrafts.current.set(index, { signature: signature(row), draft });
    };
    const change = (devices: DeviceRow[]) => {
        if (disabled) {
            return;
        }
        const next = { ...props.data, devices };
        // Report synchronously with the draft change rather than waiting for rendering.
        reportDeviceRowsError(props.oContext.forceUpdate, props.onError, deviceRowsError(devices, t));
        props.onChange(next, undefined, () => props.oContext.forceUpdate(['devices'], next));
    };
    const edit = (index: number, field: Field, value: string) => {
        if (text(rows[index]?.[field]) === value) {
            return;
        }
        const current = rows[index];
        const updated = { ...current, [field]: value };
        remember(updated, index, getDraft(current, index));
        change(rows.map((row, i) => (i === index ? updated : row)));
    };
    const move = (index: number, direction: -1 | 1) => {
        const target = index + direction;
        if (target < 0 || target >= rows.length) {
            return;
        }
        const result = [...rows];
        const fromDraft = getDraft(rows[index], index);
        const toDraft = getDraft(rows[target], target);
        [result[index], result[target]] = [result[target], result[index]];
        remember(result[index], index, toDraft);
        remember(result[target], target, fromDraft);
        change(result);
    };
    const action = (
        name: 'up' | 'down' | 'delete',
        title: string,
        index: number,
        run: () => void,
        unavailable = false,
    ) => (
        <Tooltip title={title}>
            <span>
                <IconButton
                    type="button"
                    size="small"
                    aria-label={`${title} ${index + 1}`}
                    disabled={disabled || unavailable}
                    onClick={run}
                >
                    {icon(name)}
                </IconButton>
            </span>
        </Tooltip>
    );
    const controls = (index: number) => (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
            {action('up', t[5], index, () => move(index, -1), index === 0)}
            {action('down', t[6], index, () => move(index, 1), index === rows.length - 1)}
            {action('delete', t[7], index, () => {
                const remaining = rows
                    .map((row, i) => ({ row, draft: getDraft(row, i) }))
                    .filter((_, i) => i !== index);
                delayDrafts.current.clear();
                remaining.forEach(({ row, draft }, i) => remember(row, i, draft));
                change(remaining.map(({ row }) => row));
            })}
        </Box>
    );
    const input = (row: DeviceRow, index: number, field: Field, fieldIndex: number) => (
        <TextField
            key={field}
            fullWidth
            size="small"
            variant="standard"
            disabled={disabled}
            error={isEmptyDeviceRow(row)}
            label={narrow ? t[fieldIndex] : undefined}
            value={text(row[field])}
            onChange={event => edit(index, field, event.target.value)}
            slotProps={{
                htmlInput: { 'aria-label': `${t[fieldIndex]} ${index + 1}` },
                input: {
                    endAdornment: text(row[field]) ? (
                        <InputAdornment position="end">
                            <IconButton
                                type="button"
                                tabIndex={-1}
                                size="small"
                                disabled={disabled}
                                aria-label={`${t[8]}: ${t[fieldIndex]} ${index + 1}`}
                                onClick={() => edit(index, field, '')}
                            >
                                {icon('clear')}
                            </IconButton>
                        </InputAdornment>
                    ) : undefined,
                },
            }}
        />
    );
    const delayInput = (row: DeviceRow, index: number) => (
        <DelayControl
            draft={getDraft(row, index)}
            globalMinutes={configuredStandardAwaySeconds(props.data.delayaway, props.data.delayawaySeconds) / 60}
            disabled={disabled}
            label={narrow}
            row={index}
            onChange={draft => {
                if (disabled) {
                    return;
                }
                if (Object.is(row.enabled, draft.enabled)) {
                    remember(row, index, draft);
                    refreshDrafts(value => value + 1);
                    return;
                }
                const updated = { ...row, enabled: draft.enabled };
                remember(updated, index, draft);
                refreshDrafts(value => value + 1);
                change(rows.map((current, i) => (i === index ? updated : current)));
            }}
        />
    );
    const columns = 'minmax(0, 1fr) minmax(0, 1.3fr) minmax(0, 1.15fr) minmax(0, 1.15fr) minmax(205px, 1.65fr) 108px';
    return (
        <Box
            ref={container}
            data-radar-device-editor="true"
            sx={{
                width: '100%',
                minWidth: 0,
                '@media (max-width: 600px)': {
                    '& .MuiTypography-body2': { fontSize: '0.8125rem' },
                    '& .MuiButton-root': { fontSize: '0.75rem' },
                    '& .MuiFormLabel-root': { fontSize: '0.8125rem' },
                    '& .MuiInputBase-root': { fontSize: '1rem' },
                },
            }}
        >
            <SectionHeading title={sectionLabel(1)} />
            {error && (
                <Alert
                    severity="error"
                    sx={{ mb: 1 }}
                >
                    {error}
                </Alert>
            )}
            <Paper
                variant="outlined"
                sx={{ width: '100%', minWidth: 0 }}
            >
                <DeviceDefaults config={props} />
                {!narrow && (
                    <Box
                        role="row"
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: columns,
                            gap: 1.5,
                            py: 1,
                            px: 1.5,
                            bgcolor: theme =>
                                alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.26 : 0.18),
                            borderBottom: 1,
                            borderColor: 'divider',
                        }}
                    >
                        {fields.map((field, index) => (
                            <Typography
                                role="columnheader"
                                key={field}
                                variant="body2"
                                sx={{ fontWeight: 500 }}
                            >
                                {t[index]}
                            </Typography>
                        ))}
                        <Typography
                            role="columnheader"
                            variant="body2"
                            sx={{ fontWeight: 500 }}
                        >
                            {delayT[0]}
                        </Typography>
                    </Box>
                )}
                {/* oxlint-disable-next-line react/refs -- Existing callbacks reference refs for event handling, not render-time access. */}
                {rows.map((row, index) => (
                    <Box
                        key={index}
                        role="row"
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: narrow ? 'repeat(2,minmax(0,1fr))' : columns,
                            alignItems: 'center',
                            gap: narrow ? 1 : 1.5,
                            px: 1.5,
                            py: narrow ? 1 : 0.75,
                            borderBottom: index === rows.length - 1 ? 0 : narrow ? 2 : 1,
                            borderColor: narrow
                                ? theme =>
                                      alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.62 : 0.45)
                                : 'divider',
                            bgcolor: narrow && index % 2 === 1 ? 'action.hover' : undefined,
                        }}
                    >
                        {fields.map((field, fieldIndex) => input(row, index, field, fieldIndex))}
                        {narrow ? (
                            <Box
                                sx={{
                                    gridColumn: '1 / -1',
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'flex-end',
                                    gap: 0.75,
                                }}
                            >
                                <Box sx={{ flex: '1 1 205px', minWidth: 0 }}>{delayInput(row, index)}</Box>
                                {controls(index)}
                            </Box>
                        ) : (
                            <>
                                {delayInput(row, index)}
                                {controls(index)}
                            </>
                        )}
                    </Box>
                ))}
            </Paper>
            <ServiceEditor
                config={props}
                narrow={narrow}
                addLabel={t[4]}
                addDevice={() => change([...rows, { name: '', ip: '', macs: '', bluetooth: '', enabled: -1 }])}
            />
        </Box>
    );
}
