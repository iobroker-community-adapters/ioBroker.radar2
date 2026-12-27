import { Box, InputAdornment, MenuItem, TextField } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import { editDelaySeconds, selectDelayMode, type DelayDraft, type DelayMode } from './deviceDelay';

type Labels = [string, string, string, string, string, string, string, string];
const words: Record<string, Labels> = {
    en: [
        'Away delay',
        'Default',
        'Manual (seconds)',
        'Disabled',
        'Seconds',
        'Enter at least 1 second. Previous value retained.',
        'Detection is limited by the scan frequency.',
        'Away delay for selected devices',
    ],
    de: [
        'Abwesenheitszeit',
        'Standard',
        'Manuell (Sekunden)',
        'Deaktiviert',
        'Sekunden',
        'Mindestens 1 Sekunde eingeben. Bisheriger Wert bleibt erhalten.',
        'Die Erkennungsgenauigkeit hängt vom Scanintervall ab.',
        'Abwesenheitszeit für ausgewählte Geräte',
    ],
    ru: [
        'Задержка отсутствия',
        'По умолчанию',
        'Вручную (секунды)',
        'Отключено',
        'Секунды',
        'Введите не менее 1 секунды. Прежнее значение сохранено.',
        'Точность обнаружения зависит от интервала сканирования.',
        'Задержка отсутствия для выбранных устройств',
    ],
    pt: [
        'Atraso de ausência',
        'Padrão',
        'Manual (segundos)',
        'Desativado',
        'Segundos',
        'Introduza pelo menos 1 segundo. O valor anterior é mantido.',
        'A precisão depende da frequência de deteção.',
        'Atraso de ausência para os dispositivos selecionados',
    ],
    nl: [
        'Afwezigheidsvertraging',
        'Standaard',
        'Handmatig (seconden)',
        'Uitgeschakeld',
        'Seconden',
        'Voer minimaal 1 seconde in. De vorige waarde blijft behouden.',
        'De nauwkeurigheid hangt af van het scaninterval.',
        'Afwezigheidsvertraging voor geselecteerde apparaten',
    ],
    fr: [
        'Délai d’absence',
        'Par défaut',
        'Manuel (secondes)',
        'Désactivé',
        'Secondes',
        'Saisissez au moins 1 seconde. La valeur précédente est conservée.',
        'La précision dépend de la fréquence de détection.',
        'Délai d’absence pour les appareils sélectionnés',
    ],
    it: [
        'Ritardo assenza',
        'Predefinito',
        'Manuale (secondi)',
        'Disattivato',
        'Secondi',
        'Inserisci almeno 1 secondo. Il valore precedente viene mantenuto.',
        'La precisione dipende dalla frequenza di scansione.',
        'Ritardo assenza per i dispositivi selezionati',
    ],
    es: [
        'Retraso de ausencia',
        'Predeterminado',
        'Manual (segundos)',
        'Desactivado',
        'Segundos',
        'Introduce al menos 1 segundo. Se conserva el valor anterior.',
        'La precisión depende de la frecuencia de detección.',
        'Retraso de ausencia para los dispositivos seleccionados',
    ],
    pl: [
        'Opóźnienie nieobecności',
        'Domyślnie',
        'Ręcznie (sekundy)',
        'Wyłączone',
        'Sekundy',
        'Wpisz co najmniej 1 sekundę. Poprzednia wartość pozostaje.',
        'Dokładność zależy od częstotliwości skanowania.',
        'Opóźnienie nieobecności dla wybranych urządzeń',
    ],
    uk: [
        'Затримка відсутності',
        'Стандарт',
        'Вручну (секунди)',
        'Вимкнено',
        'Секунди',
        'Введіть щонайменше 1 секунду. Попереднє значення збережено.',
        'Точність залежить від частоти сканування.',
        'Затримка відсутності для вибраних пристроїв',
    ],
    'zh-cn': [
        '离开延迟',
        '默认',
        '手动（秒）',
        '已禁用',
        '秒',
        '请输入至少 1 秒。保留之前的值。',
        '检测精度取决于扫描频率。',
        '所选设备的离开延迟',
    ],
};
export const delayLabels = (): Labels => words[I18n.getLanguage()] || words.en;

interface Props {
    draft: DelayDraft;
    globalMinutes: unknown;
    onChange: (draft: DelayDraft) => void;
    disabled?: boolean;
    label?: boolean;
    batch?: boolean;
    row?: number;
}

/** Compact native controls used both in a device row and the discovery batch dialog. */
export default function DelayControl({ draft, globalMinutes, onChange, disabled, label, batch, row }: Props) {
    const t = delayLabels();
    const title = batch ? t[7] : t[0];
    const minutes = Number(globalMinutes);
    const defaultLabel =
        t[1] + ' (' + String(Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : 60) + ' s)';
    const a11y = `${title}${row === undefined ? '' : ` ${row + 1}`}`;
    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 0.75, minWidth: 0 }}>
            <TextField
                select
                fullWidth
                variant="standard"
                size="small"
                sx={{ flex: '1 1 124px', minWidth: 0 }}
                label={label ? title : undefined}
                disabled={disabled}
                value={draft.mode}
                slotProps={{
                    select: {
                        inputProps: { 'aria-label': a11y },
                        // The adjacent input already labels seconds; the full option stays in the menu.
                        ...(!batch
                            ? {
                                  renderValue: (value: unknown) =>
                                      value === 'manual'
                                          ? t[2].replace(/\s*[（(].*$/, '')
                                          : value === 'disabled'
                                            ? t[3]
                                            : defaultLabel,
                              }
                            : {}),
                    },
                }}
                onChange={(event) => onChange(selectDelayMode(draft, event.target.value as DelayMode, globalMinutes))}
            >
                <MenuItem value="default">{defaultLabel}</MenuItem>
                <MenuItem value="manual">{t[2]}</MenuItem>
                <MenuItem value="disabled">{t[3]}</MenuItem>
            </TextField>
            {draft.mode === 'manual' && (
                <TextField
                    size="small"
                    variant="standard"
                    label={label ? t[4] : undefined}
                    sx={{ flex: '1 1 72px', minWidth: 0, maxWidth: batch ? 180 : undefined }}
                    disabled={disabled}
                    error={draft.invalid}
                    helperText={draft.invalid ? t[5] : undefined}
                    value={draft.seconds}
                    slotProps={{
                        htmlInput: { inputMode: 'decimal', 'aria-label': `${a11y} (${t[4]})` },
                        // Table rows have no floating labels. Place the unit inline to keep both fields aligned.
                        ...(!label
                            ? { input: { endAdornment: <InputAdornment position="end">s</InputAdornment> } }
                            : {}),
                    }}
                    onChange={(event) => onChange(editDelaySeconds(draft, event.target.value))}
                />
            )}
        </Box>
    );
}
