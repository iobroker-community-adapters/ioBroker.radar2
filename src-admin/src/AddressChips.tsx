import { useId, useState } from 'react';
import { Box, Chip, FormControl, FormHelperText, IconButton, InputBase, Typography } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { addAddresses, addressEntries, displayAddress, removeAddress, type AddressKind } from './addressChipValues';

const labels: Record<string, [string, string, string, string, string, string]> = {
    en: [
        'Add address',
        'Remove address',
        'Enter IP or MAC address',
        'Enter Bluetooth address',
        'Invalid address',
        'Empty legacy entry',
    ],
    de: [
        'Adresse hinzufügen',
        'Adresse entfernen',
        'IP- oder MAC-Adresse eingeben',
        'Bluetooth-Adresse eingeben',
        'Ungültige Adresse',
        'Leerer bisheriger Eintrag',
    ],
    ru: [
        'Добавить адрес',
        'Удалить адрес',
        'Введите IP- или MAC-адрес',
        'Введите адрес Bluetooth',
        'Недопустимый адрес',
        'Пустая прежняя запись',
    ],
    pt: [
        'Adicionar endereço',
        'Remover endereço',
        'Introduza um endereço IP ou MAC',
        'Introduza um endereço Bluetooth',
        'Endereço inválido',
        'Entrada anterior vazia',
    ],
    nl: [
        'Adres toevoegen',
        'Adres verwijderen',
        'Voer IP- of MAC-adres in',
        'Voer Bluetooth-adres in',
        'Ongeldig adres',
        'Lege bestaande invoer',
    ],
    fr: [
        'Ajouter une adresse',
        'Supprimer une adresse',
        'Saisir une adresse IP ou MAC',
        'Saisir une adresse Bluetooth',
        'Adresse non valide',
        'Ancienne entrée vide',
    ],
    it: [
        'Aggiungi indirizzo',
        'Rimuovi indirizzo',
        'Inserisci un indirizzo IP o MAC',
        'Inserisci un indirizzo Bluetooth',
        'Indirizzo non valido',
        'Voce precedente vuota',
    ],
    es: [
        'Añadir dirección',
        'Eliminar dirección',
        'Introducir dirección IP o MAC',
        'Introducir dirección Bluetooth',
        'Dirección no válida',
        'Entrada anterior vacía',
    ],
    pl: [
        'Dodaj adres',
        'Usuń adres',
        'Wpisz adres IP lub MAC',
        'Wpisz adres Bluetooth',
        'Nieprawidłowy adres',
        'Pusty dotychczasowy wpis',
    ],
    uk: [
        'Додати адресу',
        'Видалити адресу',
        'Введіть IP- або MAC-адресу',
        'Введіть адресу Bluetooth',
        'Недійсна адреса',
        'Порожній попередній запис',
    ],
    'zh-cn': ['添加地址', '删除地址', '输入 IP 或 MAC 地址', '输入蓝牙地址', '地址无效', '旧空条目'],
};

function translated(value: unknown, language: string): string {
    if (typeof value === 'string') {
        return I18n.t(value);
    }
    const texts = value as Record<string, string> | undefined;
    return texts?.[language] || texts?.en || '';
}

function AddressChips({
    props,
    field,
    kind,
}: {
    props: ConfigGenericProps;
    field: 'knownIPs' | 'knownBTs';
    kind: AddressKind;
}) {
    const [input, setInput] = useState('');
    const [invalid, setInvalid] = useState<string[]>([]);
    const id = useId();
    const language = I18n.getLanguage();
    const t = labels[language] || labels.en;
    const label = translated(props.schema.label, language);
    const help = translated(props.schema.help, language);
    const original: unknown = props.data[field];
    const entries = addressEntries(original);
    const disabled = Boolean(props.disabled);
    const apply = (value: unknown) => {
        if (!disabled && value !== original) {
            const next = { ...props.data, [field]: value };
            props.onChange(next, undefined, () => props.oContext.forceUpdate([field], next));
        }
    };
    const commit = (text: string) => {
        if (disabled || !text.trim()) {
            return;
        }
        const result = addAddresses(original, text, kind);
        setInvalid(result.invalid);
        if (result.invalid.length) {
            setInput(text);
            return;
        }
        apply(result.value);
        setInput('');
    };
    return (
        <FormControl
            data-radar-address-chips={field}
            fullWidth
            error={invalid.length > 0}
            disabled={disabled}
            sx={{ minWidth: 0 }}
        >
            <Typography
                component="label"
                htmlFor={id}
                variant="caption"
                color="text.secondary"
            >
                {label}
            </Typography>
            <Box
                sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 0.75,
                    minWidth: 0,
                    py: 0.5,
                    borderBottom: 1,
                    borderColor: invalid.length ? 'error.main' : 'divider',
                    '&:focus-within': { borderColor: invalid.length ? 'error.main' : 'primary.main' },
                }}
            >
                {entries.map((entry, index) => {
                    const text = displayAddress(entry, original) || t[5];
                    return (
                        <Chip
                            key={index}
                            size="small"
                            label={text}
                            disabled={disabled}
                            aria-label={`${t[1]}: ${text}`}
                            title={text}
                            onDelete={disabled ? undefined : () => apply(removeAddress(original, index))}
                            sx={{ maxWidth: '100%', '& .MuiChip-label': { textOverflow: 'ellipsis' } }}
                        />
                    );
                })}
                <Box sx={{ display: 'flex', alignItems: 'center', flex: '1 1 190px', minWidth: 0 }}>
                    <InputBase
                        id={id}
                        value={input}
                        disabled={disabled}
                        placeholder={kind === 'network' ? t[2] : t[3]}
                        slotProps={{
                            input: {
                                'aria-label': label,
                                'aria-describedby': `${id}-help`,
                                'aria-invalid': invalid.length > 0,
                            },
                        }}
                        sx={{ flex: '1 1 auto', minWidth: 0, fontSize: '0.875rem' }}
                        onChange={event => {
                            setInput(event.target.value);
                            setInvalid([]);
                        }}
                        onKeyDown={event => {
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                event.stopPropagation();
                                commit(input);
                            }
                        }}
                        onBlur={() => commit(input)}
                        onPaste={event => {
                            const text = event.clipboardData.getData('text');
                            if (!text.trim()) {
                                return;
                            }
                            event.preventDefault();
                            const target = event.target as HTMLInputElement;
                            // Paste can replace the selected part of a pending draft.
                            const start = target.selectionStart ?? input.length;
                            const end = target.selectionEnd ?? start;
                            commit(input.slice(0, start) + text.replace(/[\r\n]+/g, ', ') + input.slice(end));
                        }}
                    />
                    <IconButton
                        type="button"
                        size="small"
                        aria-label={t[0]}
                        title={t[0]}
                        disabled={disabled || !input.trim()}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => commit(input)}
                    >
                        <Box
                            component="span"
                            sx={{ fontSize: 22, lineHeight: 1 }}
                        >
                            +
                        </Box>
                    </IconButton>
                </Box>
            </Box>
            <FormHelperText
                id={`${id}-help`}
                sx={{ mx: 0 }}
            >
                {invalid.length ? `${t[4]}: ${invalid.join(', ')}. ${help}` : help}
            </FormHelperText>
        </FormControl>
    );
}

export function KnownIpChips(props: ConfigGenericProps) {
    return (
        <AddressChips
            props={props}
            field="knownIPs"
            kind="network"
        />
    );
}
export function KnownBluetoothChips(props: ConfigGenericProps) {
    // Custom component visibility formulas are not consistently applied by supported Admin versions.
    return props.data.suBT ? (
        <AddressChips
            props={props}
            field="knownBTs"
            kind="bluetooth"
        />
    ) : null;
}
