import { useMemo } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import currencyOptions from './currencyOptions.json';

const options = currencyOptions.filter((option) => option.value !== 'RUB');
const pickerLabel: Record<string, string> = {
    en: 'Country / currency',
    de: 'Land / Währung',
    ru: 'Страна / валюта',
    pt: 'País / moeda',
    nl: 'Land / valuta',
    fr: 'Pays / devise',
    it: 'Paese / valuta',
    es: 'País / divisa',
    pl: 'Kraj / waluta',
    uk: 'Країна / валюта',
    'zh-cn': '国家 / 货币',
};
const unknown: Record<string, string> = {
    en: 'Not currently published',
    de: 'Derzeit nicht veröffentlicht',
    ru: 'Сейчас не публикуется',
    pt: 'Atualmente não publicada',
    nl: 'Momenteel niet gepubliceerd',
    fr: 'Non publiée actuellement',
    it: 'Attualmente non pubblicata',
    es: 'Actualmente no publicada',
    pl: 'Obecnie niepublikowana',
    uk: 'Наразі не публікується',
    'zh-cn': '目前未公布',
};

/** A controlled, searchable picker inside the native JSONConfig table. */
export default function CurrencySelect(props: ConfigGenericProps) {
    const raw = props.data[props.attr || 'codes'];
    const language = I18n.getLanguage();
    const selected = useMemo(
        () => [
            ...new Set(
                (Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [])
                    .filter((value): value is string => typeof value === 'string')
                    .flatMap((value) => value.split(','))
                    .map((value) => value.trim())
                    .filter(Boolean),
            ),
        ],
        [raw],
    );
    // Only currently published codes are offered for new selection. Unknown and
    // suspended codes appear if already selected and can be retained or removed.
    const available = [...new Set([...options.map((option) => option.value), ...selected])];
    const getLabel = (code: string): string => {
        const labels = currencyOptions.find((option) => option.value === code)?.label as
            | Record<string, string>
            | undefined;
        return labels?.[language] || labels?.en || `${code} – ${unknown[language] || unknown.en}`;
    };
    return (
        <Autocomplete
            multiple
            size="small"
            fullWidth
            disabled={props.disabled}
            options={available}
            value={selected}
            getOptionLabel={getLabel}
            disableCloseOnSelect
            onChange={(_, codes) => props.onChange(props.attr || 'codes', codes)}
            renderInput={(params) => (
                <TextField
                    {...params}
                    variant="standard"
                    slotProps={{
                        ...params.slotProps,
                        htmlInput: {
                            ...params.slotProps.htmlInput,
                            'aria-label': pickerLabel[language] || pickerLabel.en,
                        },
                    }}
                />
            )}
        />
    );
}
