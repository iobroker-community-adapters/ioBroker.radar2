import { useId } from 'react';
import { FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { isLongWeatherWarning } from '../../src/weatherWarningConfig';

const labels: Record<string, [string, string, string]> = {
    en: ['Weather warning text', 'Short', 'Detailed'],
    de: ['Text der Unwetterwarnung', 'Kurzfassung', 'Ausführlich'],
    ru: ['Текст предупреждения о погоде', 'Краткий', 'Подробный'],
    pt: ['Texto do aviso meteorológico', 'Resumido', 'Detalhado'],
    nl: ['Tekst van weerwaarschuwing', 'Kort', 'Uitgebreid'],
    fr: ['Texte de l’alerte météo', 'Résumé', 'Détaillé'],
    it: ['Testo dell’avviso meteo', 'Breve', 'Dettagliato'],
    es: ['Texto del aviso meteorológico', 'Resumen', 'Detallado'],
    pl: ['Tekst ostrzeżenia pogodowego', 'Krótki', 'Szczegółowy'],
    uk: ['Текст метеопопередження', 'Короткий', 'Докладний'],
    'zh-cn': ['天气警报文本', '简短', '详细'],
};

export default function WarningDetailSelect(props: ConfigGenericProps) {
    const id = useId();
    const t = labels[I18n.getLanguage()] || labels.en;
    const raw: unknown = props.data.longuwz;
    const selected = isLongWeatherWarning(raw) ? 'true' : 'false';
    return (
        <FormControl variant="standard" fullWidth disabled={props.disabled} sx={{ maxWidth: 320 }}>
            <InputLabel id={id}>{t[0]}</InputLabel>
            <Select
                labelId={id}
                value={selected}
                onChange={(event) => {
                    const next = event.target.value;
                    if (props.disabled || next === selected || (next !== 'true' && next !== 'false')) return;
                    const data = { ...props.data, longuwz: typeof raw === 'boolean' ? next === 'true' : next };
                    props.onChange(data, undefined, () => props.oContext.forceUpdate(['longuwz'], data));
                }}
            >
                <MenuItem value="false">{t[1]}</MenuItem>
                <MenuItem value="true">{t[2]}</MenuItem>
            </Select>
        </FormControl>
    );
}
