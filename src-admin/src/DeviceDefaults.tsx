import { useEffect, useState } from 'react';
import { Box, InputAdornment, TextField, Typography } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { configuredStandardAwaySeconds, MAX_STANDARD_AWAY_SECONDS } from '../../src/standardAwayDelay';

type Labels = [string, string, string, string, string, string];
const words: Record<string, Labels> = {
    en: [
        'Default values',
        'Scan interval',
        'Default away delay',
        'Minimum 15 seconds.',
        'Minimum 1 second.',
        'Enter a valid whole number. Previous value retained.',
    ],
    de: [
        'Standardwerte',
        'Scanintervall',
        'Standard-Abwesenheitszeit',
        'Mindestens 15 Sekunden.',
        'Mindestens 1 Sekunde.',
        'Gültige ganze Zahl eingeben. Bisheriger Wert bleibt erhalten.',
    ],
    ru: [
        'Значения по умолчанию',
        'Интервал сканирования',
        'Стандартная задержка отсутствия',
        'Минимум 15 секунд.',
        'Минимум 1 секунда.',
        'Введите допустимое целое число. Прежнее значение сохранено.',
    ],
    pt: [
        'Valores predefinidos',
        'Intervalo de deteção',
        'Atraso de ausência padrão',
        'Mínimo de 15 segundos.',
        'Mínimo de 1 segundo.',
        'Introduza um número inteiro válido. O valor anterior é mantido.',
    ],
    nl: [
        'Standaardwaarden',
        'Scaninterval',
        'Standaard afwezigheidsvertraging',
        'Minimaal 15 seconden.',
        'Minimaal 1 seconde.',
        'Voer een geldig geheel getal in. De vorige waarde blijft behouden.',
    ],
    fr: [
        'Valeurs par défaut',
        'Intervalle de détection',
        'Délai d’absence par défaut',
        'Au moins 15 secondes.',
        'Au moins 1 seconde.',
        'Saisissez un entier valide. La valeur précédente est conservée.',
    ],
    it: [
        'Valori predefiniti',
        'Intervallo di scansione',
        'Ritardo assenza predefinito',
        'Almeno 15 secondi.',
        'Almeno 1 secondo.',
        'Inserisci un numero intero valido. Il valore precedente viene mantenuto.',
    ],
    es: [
        'Valores predeterminados',
        'Intervalo de detección',
        'Retraso de ausencia predeterminado',
        'Mínimo 15 segundos.',
        'Mínimo 1 segundo.',
        'Introduce un número entero válido. Se conserva el valor anterior.',
    ],
    pl: [
        'Wartości domyślne',
        'Interwał skanowania',
        'Domyślne opóźnienie nieobecności',
        'Co najmniej 15 sekund.',
        'Co najmniej 1 sekunda.',
        'Wpisz poprawną liczbę całkowitą. Poprzednia wartość pozostaje.',
    ],
    uk: [
        'Стандартні значення',
        'Інтервал сканування',
        'Стандартна затримка відсутності',
        'Щонайменше 15 секунд.',
        'Щонайменше 1 секунда.',
        'Введіть допустиме ціле число. Попереднє значення збережено.',
    ],
    'zh-cn': ['默认值', '扫描间隔', '默认离开延迟', '至少 15 秒。', '至少 1 秒。', '请输入有效的整数。保留之前的值。'],
};

type NativeKey = 'scandelay' | 'delayawaySeconds';
interface FieldProps {
    raw: unknown;
    nativeKey: NativeKey;
    label: string;
    help: string;
    errorText: string;
    disabled?: boolean;
    onChange: (key: NativeKey, value: string | number) => void;
}
// oxlint-disable-next-line typescript/no-base-to-string -- Keep existing conversion of legacy or external configuration values.
const text = (raw: unknown): string => (raw === null || raw === undefined ? '' : String(raw));
function DefaultField({ raw, nativeKey, label, help, errorText, disabled, onChange }: FieldProps) {
    const [draft, setDraft] = useState(() => text(raw));
    // oxlint-disable-next-line react/set-state-in-effect -- Preserve synchronization of existing state with external configuration or instance changes.
    useEffect(() => setDraft(text(raw)), [raw]);
    const min = nativeKey === 'scandelay' ? 15 : 1;
    // Avoid overflowing Node timers or the date arithmetic used to calculate absence.
    const max = nativeKey === 'scandelay' ? Math.floor(2_147_483_647 / 1000) : MAX_STANDARD_AWAY_SECONDS;
    const number = Number(draft);
    const valid = /^\d+$/.test(draft.trim()) && Number.isSafeInteger(number) && number >= min && number <= max;
    return (
        <TextField
            fullWidth
            size="small"
            variant="standard"
            label={label}
            value={draft}
            disabled={disabled}
            error={!valid}
            helperText={valid ? help : `${help} ${errorText}`}
            sx={{ flex: '1 1 138px', minWidth: 0, maxWidth: 350 }}
            slotProps={{
                htmlInput: { inputMode: 'numeric', 'aria-label': label },
                input: {
                    endAdornment: <InputAdornment position="end">s</InputAdornment>,
                },
            }}
            onChange={event => {
                if (disabled) {
                    return;
                }
                const next = event.target.value;
                setDraft(next);
                const n = Number(next);
                if (!/^\d+$/.test(next.trim()) || !Number.isSafeInteger(n) || n < min || n > max) {
                    return;
                }
                if (n === Number(raw) && (typeof raw === 'number' || typeof raw === 'string')) {
                    return;
                }
                onChange(nativeKey, typeof raw === 'number' ? n : next);
            }}
        />
    );
}

/** Edit existing native settings directly; never initialize or migrate them just for displaying this section. */
export default function DeviceDefaults({ config }: { config: ConfigGenericProps }) {
    const t = words[I18n.getLanguage()] || words.en;
    const update = (key: NativeKey, value: string | number) => {
        if (config.disabled) {
            return;
        }
        const next = { ...config.data, [key]: value };
        config.onChange(next, undefined, () => config.oContext.forceUpdate([key], next));
    };
    return (
        <Box
            sx={{ px: 1.5, py: 1.25, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}
            data-radar-device-defaults="true"
        >
            <Typography
                variant="body2"
                sx={{ fontWeight: 500, mb: 0.75 }}
            >
                {t[0]}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'flex-start' }}>
                <DefaultField
                    raw={config.data.scandelay}
                    nativeKey="scandelay"
                    label={t[1]}
                    help={t[3]}
                    errorText={t[5]}
                    disabled={!!config.disabled}
                    onChange={update}
                />
                <DefaultField
                    raw={configuredStandardAwaySeconds(config.data.delayaway, config.data.delayawaySeconds)}
                    nativeKey="delayawaySeconds"
                    label={t[2]}
                    help={t[4]}
                    errorText={t[5]}
                    disabled={!!config.disabled}
                    onChange={update}
                />
            </Box>
        </Box>
    );
}
