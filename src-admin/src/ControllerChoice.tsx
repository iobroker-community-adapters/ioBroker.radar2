import { useEffect, useState } from 'react';
import { Button, FormControl, FormHelperText, InputLabel, MenuItem, Select, Stack } from '@mui/material';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import { bluetoothSourceValue, enabledGatewayChoices, selectBluetoothSource } from '../../src/bluetoothConfig';

const labels: Record<string, string[]> = {
    en: [
        'Bluetooth source',
        'Automatic',
        'Previous local Bluetooth selection',
        'Saved value',
        'Local controller list unavailable',
        'Refresh',
    ],
    de: [
        'Bluetooth-Quelle',
        'Automatisch',
        'Bisherige lokale Bluetooth-Auswahl',
        'Gespeicherter Wert',
        'Lokale Adapterliste nicht verfügbar',
        'Aktualisieren',
    ],
    ru: [
        'Источник Bluetooth',
        'Автоматически',
        'Прежний выбор локального Bluetooth',
        'Сохранённое значение',
        'Список локальных адаптеров недоступен',
        'Обновить',
    ],
    pt: [
        'Fonte Bluetooth',
        'Automático',
        'Seleção anterior de Bluetooth local',
        'Valor guardado',
        'Lista de adaptadores locais indisponível',
        'Atualizar',
    ],
    nl: [
        'Bluetooth-bron',
        'Automatisch',
        'Vorige lokale Bluetooth-selectie',
        'Opgeslagen waarde',
        'Lokale adapterlijst niet beschikbaar',
        'Vernieuwen',
    ],
    fr: [
        'Source Bluetooth',
        'Automatique',
        'Ancien choix Bluetooth local',
        'Valeur enregistrée',
        'Liste des adaptateurs locaux indisponible',
        'Actualiser',
    ],
    it: [
        'Sorgente Bluetooth',
        'Automatico',
        'Selezione Bluetooth locale precedente',
        'Valore salvato',
        'Elenco degli adattatori locali non disponibile',
        'Aggiorna',
    ],
    es: [
        'Fuente Bluetooth',
        'Automático',
        'Selección anterior de Bluetooth local',
        'Valor guardado',
        'Lista de adaptadores locales no disponible',
        'Actualizar',
    ],
    pl: [
        'Źródło Bluetooth',
        'Automatycznie',
        'Poprzedni wybór lokalnego Bluetooth',
        'Zapisana wartość',
        'Lista lokalnych adapterów niedostępna',
        'Odśwież',
    ],
    uk: [
        'Джерело Bluetooth',
        'Автоматично',
        'Попередній вибір локального Bluetooth',
        'Збережене значення',
        'Список локальних адаптерів недоступний',
        'Оновити',
    ],
    'zh-cn': ['蓝牙来源', '自动', '旧版蓝牙本地选择', '已保存的值', '本地适配器列表不可用', '刷新'],
};

const descriptions: Record<string, string[]> = {
    en: [
        'Prefers an enabled local BLE Gateway; otherwise uses local Bluetooth.',
        'Preserves the historical local selection without a gateway.',
        'Uses the selected local Bluetooth controller.',
        'Uses the selected BLE Gateway instance.',
    ],
    de: [
        'Bevorzugt ein aktives BLE Gateway auf diesem Host; ansonsten lokales Bluetooth.',
        'Verwendet wie bisher lokales Bluetooth ohne Gateway.',
        'Verwendet den ausgewählten lokalen Bluetooth-Controller.',
        'Verwendet die ausgewählte BLE-Gateway-Instanz.',
    ],
    ru: [
        'Предпочитает активный локальный BLE Gateway; иначе локальный Bluetooth.',
        'Сохраняет прежний локальный выбор без шлюза.',
        'Использует выбранный локальный контроллер Bluetooth.',
        'Использует выбранный экземпляр BLE Gateway.',
    ],
    pt: [
        'Prefere um BLE Gateway local ativo; caso contrário, usa Bluetooth local.',
        'Mantém a seleção local anterior sem gateway.',
        'Usa o controlador Bluetooth local selecionado.',
        'Usa a instância BLE Gateway selecionada.',
    ],
    nl: [
        'Geeft de voorkeur aan een actieve lokale BLE Gateway, anders lokale Bluetooth.',
        'Behoudt de vorige lokale selectie zonder gateway.',
        'Gebruikt de gekozen lokale Bluetooth-controller.',
        'Gebruikt de gekozen BLE Gateway-instantie.',
    ],
    fr: [
        'Privilégie une passerelle BLE locale active, sinon le Bluetooth local.',
        'Conserve le choix local précédent, sans passerelle.',
        'Utilise le contrôleur Bluetooth local sélectionné.',
        'Utilise l’instance BLE Gateway sélectionnée.',
    ],
    it: [
        'Preferisce un BLE Gateway locale attivo, altrimenti Bluetooth locale.',
        'Mantiene la selezione locale precedente senza gateway.',
        'Usa il controller Bluetooth locale selezionato.',
        'Usa l’istanza BLE Gateway selezionata.',
    ],
    es: [
        'Prefiere una instancia BLE Gateway local activa; si no, Bluetooth local.',
        'Mantiene la selección local anterior sin gateway.',
        'Usa el controlador Bluetooth local seleccionado.',
        'Usa la instancia BLE Gateway seleccionada.',
    ],
    pl: [
        'Preferuje aktywną lokalną bramkę BLE Gateway, w przeciwnym razie lokalny Bluetooth.',
        'Zachowuje poprzedni lokalny wybór bez bramki.',
        'Używa wybranego lokalnego kontrolera Bluetooth.',
        'Używa wybranej instancji BLE Gateway.',
    ],
    uk: [
        'Надає перевагу активному локальному BLE Gateway, інакше використовує локальний Bluetooth.',
        'Зберігає попередній локальний вибір без шлюзу.',
        'Використовує обраний локальний контролер Bluetooth.',
        'Використовує обраний екземпляр BLE Gateway.',
    ],
    'zh-cn': [
        '优先使用本机已启用的 BLE Gateway，否则使用本地蓝牙。',
        '保留旧版不使用网关的本地选择。',
        '使用所选本地蓝牙控制器。',
        '使用所选 BLE Gateway 实例。',
    ],
};

/** A single chooser with live instance metadata and read-only local controller inventory. */
export default function ControllerChoice(props: ConfigGenericProps) {
    const [ids, setIds] = useState<string[]>([]);
    const [gateways, setGateways] = useState<string[]>([]);
    const [status, setStatus] = useState<'loading' | 'ok' | 'unavailable'>('loading');
    const [revision, setRevision] = useState(0);
    const { socket, adapterName, instance } = props.oContext;
    useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let retryTimer: ReturnType<typeof setTimeout> | undefined;
        let generation = 0;
        // oxlint-disable-next-line react/set-state-in-effect -- Preserve synchronization of existing state with external configuration or instance changes.
        setStatus('loading');
        setIds([]);
        setGateways([]);
        const loadGateways = async () => {
            const sequence = ++generation;
            try {
                const objects = await socket.getAdapterInstances('ble-gateway', true);
                if (active && sequence === generation) {
                    setGateways(enabledGatewayChoices(objects));
                }
            } catch {
                if (active && sequence === generation) {
                    setGateways([]);
                }
            }
        };
        const update = () => {
            void loadGateways();
        };
        void loadGateways();
        void socket.subscribeObject('system.adapter.ble-gateway.*', update).catch(() => undefined);
        const load = async (retried = false) => {
            if (!active) {
                return;
            }
            if (!props.alive) {
                setStatus('unavailable');
                return;
            }
            let available = false;
            try {
                const response = (await Promise.race([
                    socket.sendTo(`${adapterName}.${instance}`, 'getBluetoothControllers', {}),
                    new Promise((_, reject) => {
                        timer = setTimeout(() => reject(new Error('Controller inventory timeout')), 5000);
                    }),
                ])) as { status?: unknown; ids?: unknown };
                if (!active) {
                    return;
                }
                if (
                    response?.status === 'ok' &&
                    Array.isArray(response.ids) &&
                    response.ids.every(id => typeof id === 'string' && /^(?:0|[1-9]\d{0,8})$/.test(id))
                ) {
                    setIds([...new Set(response.ids)].sort((a, b) => Number(a) - Number(b)));
                    setStatus('ok');
                    available = true;
                }
            } catch {
                // A newly started instance can briefly be unable to answer. Try once more.
            } finally {
                clearTimeout(timer);
            }
            if (!active || available) {
                return;
            }
            if (retried) {
                setStatus('unavailable');
            } else {
                retryTimer = setTimeout(() => void load(true), 1000);
            }
        };
        void load();
        return () => {
            active = false;
            clearTimeout(timer);
            clearTimeout(retryTimer);
            void socket.unsubscribeObject('system.adapter.ble-gateway.*', update).catch(() => undefined);
        };
    }, [socket, adapterName, instance, revision, props.alive]);
    const [label, automatic, localAutomatic, savedLabel, unavailable, refresh] =
        labels[I18n.getLanguage()] || labels.en;
    const help = descriptions[I18n.getLanguage()] || descriptions.en;
    const selected = bluetoothSourceValue(props.data);
    const choices = [
        { value: 'auto', label: automatic },
        { value: 'local:auto', label: localAutomatic },
        ...ids.map(id => ({ value: `local:${id}`, label: `hci${id}` })),
        ...gateways.map(id => ({ value: `gateway:${id}`, label: id })),
    ];
    const missing = !choices.some(option => option.value === selected);
    let saved = '';
    if (selected.startsWith('local:')) {
        saved = `hci${selected.slice(6)}`;
    } else if (selected.startsWith('gateway:')) {
        saved = selected.slice(8);
    } else if (typeof props.data.btadapterid === 'string' || typeof props.data.btadapterid === 'number') {
        saved = String(props.data.btadapterid);
    }
    return (
        <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{ width: '100%', maxWidth: 760, minWidth: 0, alignItems: { xs: 'stretch', sm: 'flex-start' }, px: 0 }}
        >
            <FormControl
                variant="standard"
                fullWidth
                sx={{ flex: '1 1 auto', minWidth: 0 }}
            >
                <InputLabel
                    id="radar2-controller-label"
                    shrink
                >
                    {label}
                </InputLabel>
                <Select
                    labelId="radar2-controller-label"
                    aria-describedby="radar2-controller-help"
                    value={selected}
                    disabled={props.disabled}
                    displayEmpty
                    onChange={event => {
                        const value = event.target.value;
                        if (!choices.some(option => option.value === value) || value === selected || props.disabled) {
                            return;
                        }
                        const changes = selectBluetoothSource(props.data, value);
                        const next = { ...props.data, ...changes };
                        props.onChange(next, undefined, () => props.oContext.forceUpdate(Object.keys(changes), next));
                    }}
                >
                    {choices.map(option => (
                        <MenuItem
                            key={option.value}
                            value={option.value}
                        >
                            {option.label}
                        </MenuItem>
                    ))}
                    {missing && (
                        <MenuItem
                            value={selected}
                            disabled
                        >
                            {savedLabel}: {saved || '—'}
                        </MenuItem>
                    )}
                </Select>
                <FormHelperText
                    id="radar2-controller-help"
                    component="div"
                    sx={{ mt: 1, lineHeight: 1.5 }}
                >
                    {[automatic, localAutomatic, 'hci…', 'ble-gateway.…'].map((option, index) => (
                        <span
                            key={option}
                            style={{ display: 'block' }}
                        >
                            <strong>{option}:</strong> {help[index]}
                        </span>
                    ))}
                </FormHelperText>
                {status === 'unavailable' && <FormHelperText>{unavailable}</FormHelperText>}
            </FormControl>
            <Button
                size="small"
                variant="outlined"
                sx={{
                    flexShrink: 0,
                    minWidth: 'max-content',
                    whiteSpace: 'nowrap',
                    px: 2,
                    alignSelf: 'flex-start',
                    mt: { xs: 0, sm: 2 },
                }}
                disabled={status === 'loading'}
                onClick={() => setRevision(value => value + 1)}
            >
                {refresh}
            </Button>
        </Stack>
    );
}
