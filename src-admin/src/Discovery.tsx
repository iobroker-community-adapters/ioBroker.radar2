import { configuredStandardAwaySeconds } from '../../src/standardAwayDelay';
import SectionHeading, { sectionLabel } from './SectionHeading';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Checkbox,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    SvgIcon,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Typography,
    useMediaQuery,
} from '@mui/material';
import type { ConfigGenericProps } from '@iobroker/json-config';
import { I18n } from '@iobroker/gui-components';
import DelayControl from './DelayControl';
import { applyDelayToNewRows, initialDelayDraft } from './deviceDelay';
import {
    appendDiscoverySelection,
    isAlreadyConfigured,
    validDiscoveryDraft,
    type DiscoveryKind,
    type DiscoveryResult,
} from '../../src/discoverySelection';

// Labels kept beside this small discovery component; no external translation or data requests.
const words: Record<string, string[]> = {
    en: [
        'Search network devices',
        'Search Bluetooth devices',
        'Search',
        'Filter results',
        'Name',
        'IP / hostname',
        'Network MAC',
        'Bluetooth address',
        'Source',
        'Configured',
        'Add selected',
        'Close',
        'Searching…',
        'No devices found',
        'Search failed',
        'Results expire after five minutes. Save the settings to start monitoring.',
        'Select all visible results',
        'Selected',
        'Results',
    ],
    de: [
        'Netzwerkgeräte suchen',
        'Bluetooth-Geräte suchen',
        'Suchen',
        'Ergebnisse filtern',
        'Name',
        'IP / Hostname',
        'Netzwerk-MAC',
        'Bluetooth-Adresse',
        'Quelle',
        'Konfiguriert',
        'Ausgewählte übernehmen',
        'Schließen',
        'Suche läuft…',
        'Keine Geräte gefunden',
        'Suche fehlgeschlagen',
        'Ergebnisse verfallen nach fünf Minuten. Erst mit Speichern der Einstellungen wird die Überwachung aktiviert.',
        'Alle sichtbaren Ergebnisse auswählen',
        'Ausgewählt',
        'Ergebnisse',
    ],
    es: [
        'Buscar dispositivos de red',
        'Buscar dispositivos Bluetooth',
        'Buscar',
        'Filtrar resultados',
        'Nombre',
        'IP / host',
        'MAC de red',
        'Dirección Bluetooth',
        'Origen',
        'Configurado',
        'Añadir seleccionados',
        'Cerrar',
        'Buscando…',
        'No se encontraron dispositivos',
        'Error de búsqueda',
        'Los resultados caducan en cinco minutos. Guarda los ajustes para iniciar la supervisión.',
        'Seleccionar todos los resultados visibles',
        'Seleccionados',
        'Resultados',
    ],
    fr: [
        'Rechercher des appareils réseau',
        'Rechercher des appareils Bluetooth',
        'Rechercher',
        'Filtrer les résultats',
        'Nom',
        'IP / hôte',
        'MAC réseau',
        'Adresse Bluetooth',
        'Source',
        'Configuré',
        'Ajouter la sélection',
        'Fermer',
        'Recherche…',
        'Aucun appareil trouvé',
        'Échec de la recherche',
        'Les résultats expirent après cinq minutes. Enregistrez pour démarrer la surveillance.',
        'Sélectionner tous les résultats visibles',
        'Sélectionnés',
        'Résultats',
    ],
    it: [
        'Cerca dispositivi di rete',
        'Cerca dispositivi Bluetooth',
        'Cerca',
        'Filtra risultati',
        'Nome',
        'IP / hostname',
        'MAC di rete',
        'Indirizzo Bluetooth',
        'Fonte',
        'Configurato',
        'Aggiungi selezionati',
        'Chiudi',
        'Ricerca…',
        'Nessun dispositivo trovato',
        'Ricerca fallita',
        'I risultati scadono dopo cinque minuti. Salva per avviare il monitoraggio.',
        'Seleziona tutti i risultati visibili',
        'Selezionati',
        'Risultati',
    ],
    nl: [
        'Netwerkapparaten zoeken',
        'Bluetooth-apparaten zoeken',
        'Zoeken',
        'Resultaten filteren',
        'Naam',
        'IP / host',
        'Netwerk-MAC',
        'Bluetooth-adres',
        'Bron',
        'Geconfigureerd',
        'Geselecteerde toevoegen',
        'Sluiten',
        'Zoeken…',
        'Geen apparaten gevonden',
        'Zoeken mislukt',
        'Resultaten verlopen na vijf minuten. Sla op om bewaking te starten.',
        'Alle zichtbare resultaten selecteren',
        'Geselecteerd',
        'Resultaten',
    ],
    pl: [
        'Szukaj urządzeń sieciowych',
        'Szukaj urządzeń Bluetooth',
        'Szukaj',
        'Filtruj wyniki',
        'Nazwa',
        'IP / host',
        'MAC sieci',
        'Adres Bluetooth',
        'Źródło',
        'Skonfigurowano',
        'Dodaj wybrane',
        'Zamknij',
        'Wyszukiwanie…',
        'Nie znaleziono urządzeń',
        'Wyszukiwanie nieudane',
        'Wyniki wygasają po pięciu minutach. Zapisz ustawienia, aby rozpocząć monitorowanie.',
        'Zaznacz wszystkie widoczne wyniki',
        'Wybrane',
        'Wyniki',
    ],
    pt: [
        'Pesquisar dispositivos de rede',
        'Pesquisar dispositivos Bluetooth',
        'Pesquisar',
        'Filtrar resultados',
        'Nome',
        'IP / host',
        'MAC de rede',
        'Endereço Bluetooth',
        'Origem',
        'Configurado',
        'Adicionar selecionados',
        'Fechar',
        'A pesquisar…',
        'Nenhum dispositivo encontrado',
        'Pesquisa falhou',
        'Os resultados expiram após cinco minutos. Guarde para iniciar a monitorização.',
        'Selecionar todos os resultados visíveis',
        'Selecionados',
        'Resultados',
    ],
    ru: [
        'Поиск сетевых устройств',
        'Поиск Bluetooth-устройств',
        'Поиск',
        'Фильтр результатов',
        'Имя',
        'IP / хост',
        'MAC сети',
        'Адрес Bluetooth',
        'Источник',
        'Настроено',
        'Добавить выбранные',
        'Закрыть',
        'Поиск…',
        'Устройства не найдены',
        'Ошибка поиска',
        'Результаты действительны пять минут. Сохраните настройки для начала мониторинга.',
        'Выбрать все видимые результаты',
        'Выбрано',
        'Результаты',
    ],
    uk: [
        'Пошук мережевих пристроїв',
        'Пошук Bluetooth-пристроїв',
        'Пошук',
        'Фільтр результатів',
        'Назва',
        'IP / хост',
        'MAC мережі',
        'Адреса Bluetooth',
        'Джерело',
        'Налаштовано',
        'Додати вибрані',
        'Закрити',
        'Пошук…',
        'Пристрої не знайдено',
        'Помилка пошуку',
        'Результати дійсні п’ять хвилин. Збережіть налаштування для початку моніторингу.',
        'Позначити всі видимі результати',
        'Вибрано',
        'Результати',
    ],
    'zh-cn': [
        '搜索网络设备',
        '搜索蓝牙设备',
        '搜索',
        '筛选结果',
        '名称',
        'IP / 主机名',
        '网络 MAC',
        '蓝牙地址',
        '来源',
        '已配置',
        '添加选定设备',
        '关闭',
        '搜索中…',
        '未找到设备',
        '搜索失败',
        '结果五分钟后过期。保存设置后开始监测。',
        '全选可见结果',
        '已选择',
        '结果',
    ],
};

const deniedText: Record<string, string> = {
    en: 'Device search requires administrator rights. Sign in as an administrator or check the Admin instance’s configured user.',
    de: 'Die Gerätesuche benötigt Administratorrechte. Melde dich als Administrator an oder prüfe den eingestellten Benutzer der Admin-Instanz.',
    ru: 'Поиск доступен только администратору. Войдите как Admin или используйте Admin без входа и ограничений.',
    pt: 'A pesquisa só está disponível para Admin. Inicie sessão como Admin ou utilize uma instância sem autenticação e sem restrições.',
    nl: 'Apparaten zoeken is alleen beschikbaar voor Admin. Meld u aan als Admin of gebruik een Admin-instantie zonder aanmelding en beperkingen.',
    fr: 'La recherche est réservée à Admin. Connectez-vous comme Admin ou utilisez une instance Admin sans connexion ni restrictions.',
    it: 'La ricerca è disponibile solo per Admin. Accedi come Admin o usa un’istanza Admin senza accesso e restrizioni.',
    es: 'La búsqueda solo está disponible para Admin. Inicia sesión como Admin o usa una instancia Admin sin inicio de sesión ni restricciones.',
    pl: 'Wyszukiwanie jest dostępne tylko dla Admin. Zaloguj się jako Admin lub użyj instancji bez logowania i ograniczeń.',
    uk: 'Пошук доступний лише адміністратору. Увійдіть як Admin або використовуйте Admin без входу й обмежень.',
    'zh-cn': '只有 Admin 可以搜索设备。请以 Admin 登录，或使用已配置为无需登录且不受限制的 Admin 实例。',
};
const expiredText: Record<string, string> = {
    en: 'Selected results are no longer available. Search again.',
    de: 'Ausgewählte Ergebnisse sind nicht mehr verfügbar. Erneut suchen.',
    es: 'Los resultados seleccionados ya no están disponibles. Busca de nuevo.',
    fr: 'Les résultats sélectionnés ne sont plus disponibles. Relancez la recherche.',
    it: 'I risultati selezionati non sono più disponibili. Cerca di nuovo.',
    nl: 'Geselecteerde resultaten zijn niet meer beschikbaar. Zoek opnieuw.',
    pl: 'Wybrane wyniki nie są już dostępne. Wyszukaj ponownie.',
    pt: 'Os resultados selecionados já não estão disponíveis. Pesquise novamente.',
    ru: 'Выбранные результаты недоступны. Повторите поиск.',
    uk: 'Вибрані результати недоступні. Повторіть пошук.',
    'zh-cn': '所选结果已不可用。请重新搜索。',
};
function isResult(value: unknown): value is DiscoveryResult {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const row = value as Record<string, unknown>;
    return ['name', 'ip', 'macs', 'bluetooth', 'source', 'token'].every(key => typeof row[key] === 'string');
}

export default function Discovery(props: ConfigGenericProps) {
    const t = words[I18n.getLanguage()] || words.en;
    const compact = useMediaQuery('(max-width:820px)');
    const [kind, setKind] = useState<DiscoveryKind | null>(null);
    const [rows, setRows] = useState<DiscoveryResult[]>([]);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [filter, setFilter] = useState('');
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState<string>('');
    const [delay, setDelay] = useState(() => initialDelayDraft(-1));
    const generation = useRef(0);
    const mounted = useRef(true);
    const cancelRequest = useRef<AbortController | null>(null);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            generation.current++;
            cancelRequest.current?.abort();
        };
    }, []);
    const validDraft = validDiscoveryDraft(props.data.devices);
    const existing = validDraft ? props.data.devices : [];
    const filtered = useMemo(
        () =>
            rows.filter(row =>
                [row.name, row.ip, row.macs, row.bluetooth, row.source].some(value =>
                    value.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
                ),
            ),
        [rows, filter],
    );
    const eligible = filtered.filter(row => !isAlreadyConfigured(row, existing));
    const choices = rows.filter(row => selected.has(row.token) && !isAlreadyConfigured(row, existing));
    const scan = async (target: DiscoveryKind) => {
        const sequence = ++generation.current;
        cancelRequest.current?.abort();
        const controller = new AbortController();
        cancelRequest.current = controller;
        let timer: ReturnType<typeof setTimeout> | undefined;
        setLoading(true);
        setRows([]);
        setSelected(new Set());
        setStatus('');
        setError('');
        setFilter('');
        try {
            const response = (await Promise.race([
                props.oContext.socket.sendTo(
                    `${props.oContext.adapterName}.${props.oContext.instance}`,
                    'refreshDiscoveredDevices',
                    target,
                ),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error('Discovery timeout')), 100_000);
                    controller.signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
                }),
            ])) as { native?: Record<string, unknown>; error?: string };
            if (!mounted.current || sequence !== generation.current) {
                return;
            }
            const prefix = target === 'network' ? 'Network' : 'Bluetooth';
            const results = response?.native?.[`_discovered${prefix}`];
            if (!Array.isArray(results) || response.error) {
                setError(response?.error === 'denied' ? deniedText[I18n.getLanguage()] || deniedText.en : t[14]);
                return;
            }
            setRows(results.filter(isResult));
            // oxlint-disable-next-line typescript/no-base-to-string -- Keep existing conversion of legacy or external configuration values.
            setStatus(String(response.native?.[`_discovery${prefix}Status`] || ''));
        } catch {
            if (mounted.current && sequence === generation.current) {
                setError(t[14]);
            }
        } finally {
            clearTimeout(timer);
            if (mounted.current && sequence === generation.current) {
                setLoading(false);
            }
        }
    };
    const open = (target: DiscoveryKind) => {
        setDelay(initialDelayDraft(-1));
        setKind(target);
        void scan(target);
    };
    const close = () => {
        generation.current++;
        cancelRequest.current?.abort();
        setKind(null);
        setRows([]);
        setSelected(new Set());
        setLoading(false);
        setError('');
        setStatus('');
    };
    const add = () => {
        if (!kind || loading || !validDraft || props.disabled || delay.invalid) {
            return;
        }
        const appended = appendDiscoverySelection(existing, choices, kind, Date.now(), props.data);
        const devices = applyDelayToNewRows(existing, appended, delay);
        if (devices !== existing) {
            // Admin's normal config callback; only the devices attribute changes, no adapter object/state writes.
            const next = { ...props.data, devices };
            props.onChange(next, undefined, () => props.oContext.forceUpdate(['devices'], next));
        } else {
            setSelected(new Set());
            setStatus(expiredText[I18n.getLanguage()] || expiredText.en);
            return;
        }
        close();
    };
    const toggle = (token: string) =>
        setSelected(previous => {
            const next = new Set(previous);
            if (next.has(token)) {
                next.delete(token);
            } else {
                next.add(token);
            }
            return next;
        });
    const allVisible = eligible.length > 0 && eligible.every(row => selected.has(row.token));
    const toggleVisible = () =>
        setSelected(previous => {
            const next = new Set(previous);
            for (const row of eligible) {
                if (allVisible) {
                    next.delete(row.token);
                } else {
                    next.add(row.token);
                }
            }
            return next;
        });
    return (
        <>
            <SectionHeading title={sectionLabel(0)} />
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 1,
                    width: '100%',
                    '@media (max-width: 319px)': { gridTemplateColumns: '1fr' },
                }}
            >
                <Button
                    fullWidth
                    variant="contained"
                    color="primary"
                    startIcon={
                        <SvgIcon>
                            <path d="M4 10h16v6H4zM7 16h2v3H7zm8 0h2v3h-2zM11 5h2v5h-2zM8 3h8v3H8zM1 18h6v2H1zm16 0h6v2h-6zM9 18h6v2H9z" />
                        </SvgIcon>
                    }
                    sx={{
                        minWidth: 0,
                        minHeight: 44,
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        '@media (max-width:600px)': { fontSize: '0.75rem', px: 1, lineHeight: 1.2 },
                    }}
                    disabled={!props.alive || props.disabled || !validDraft}
                    onClick={() => open('network')}
                >
                    {t[0]}
                </Button>
                <Button
                    fullWidth
                    variant="contained"
                    color="primary"
                    startIcon={
                        <SvgIcon>
                            <path d="M12 2v8.24L6.76 5 5.34 6.42 10.93 12l-5.59 5.59L6.76 19 12 13.76V22l6-6-4-4 4-4-6-6Zm2 4.83L15.17 8 14 9.17V6.83Zm0 8L15.17 16 14 17.17v-2.34Z" />
                        </SvgIcon>
                    }
                    sx={{
                        minWidth: 0,
                        minHeight: 44,
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        '@media (max-width:600px)': { fontSize: '0.75rem', px: 1, lineHeight: 1.2 },
                    }}
                    disabled={!props.alive || props.disabled || !validDraft}
                    onClick={() => open('bluetooth')}
                >
                    {t[1]}
                </Button>
            </Box>
            <Dialog
                open={kind !== null}
                onClose={close}
                fullWidth
                maxWidth="lg"
                scroll="paper"
                aria-labelledby="radar-discovery-title"
                slotProps={{
                    paper: {
                        sx: {
                            '@media (max-width:820px)': {
                                m: 1,
                                width: 'calc(100% - 16px)',
                                maxHeight: 'calc(100% - 16px)',
                            },
                        },
                    },
                }}
            >
                <DialogTitle
                    id="radar-discovery-title"
                    sx={{ overflowWrap: 'anywhere', ...(compact && { px: 1.5, py: 1.25, fontSize: '1.1rem' }) }}
                >
                    {kind === 'network' ? t[0] : t[1]}
                </DialogTitle>
                <DialogContent
                    dividers
                    sx={compact ? { px: 1.5, py: 1.25, minWidth: 0 } : undefined}
                >
                    <Stack
                        spacing={compact ? 1.5 : 2}
                        sx={{ minWidth: 0 }}
                    >
                        <Typography
                            variant="body2"
                            color="text.secondary"
                        >
                            {t[15]}
                        </Typography>
                        <Box
                            sx={{
                                maxWidth: 440,
                                minWidth: 0,
                                ...(compact && { '& .MuiFormControl-root': { flexBasis: '100%' } }),
                            }}
                        >
                            <DelayControl
                                draft={delay}
                                globalMinutes={
                                    configuredStandardAwaySeconds(props.data.delayaway, props.data.delayawaySeconds) /
                                    60
                                }
                                onChange={setDelay}
                                disabled={props.disabled}
                                label
                                batch
                            />
                        </Box>
                        <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: 'center', minWidth: 0 }}
                        >
                            <TextField
                                fullWidth
                                size="small"
                                label={t[3]}
                                sx={{ minWidth: 0 }}
                                value={filter}
                                onChange={e => setFilter(e.target.value)}
                                disabled={loading}
                            />
                            <Button
                                variant="outlined"
                                sx={{ flexShrink: 0 }}
                                disabled={loading || !kind || !props.alive}
                                onClick={() => kind && void scan(kind)}
                            >
                                {t[2]}
                            </Button>
                        </Stack>
                        {loading ? (
                            <Stack
                                direction="row"
                                spacing={1}
                                sx={{ alignItems: 'center' }}
                                role="status"
                            >
                                <CircularProgress size={20} />
                                <Typography>{t[12]}</Typography>
                            </Stack>
                        ) : error ? (
                            <Alert severity="error">{error}</Alert>
                        ) : (
                            <Typography
                                role="status"
                                variant="body2"
                            >
                                {status || `${rows.length} ${t[18]}`}
                            </Typography>
                        )}
                        {!loading && !error && !filtered.length && <Alert severity="info">{t[13]}</Alert>}
                        {filtered.length > 0 && compact && (
                            <Box sx={{ minWidth: 0 }}>
                                <Stack
                                    direction="row"
                                    sx={{ alignItems: 'center', borderBottom: 1, borderColor: 'divider' }}
                                >
                                    <Checkbox
                                        slotProps={{ input: { 'aria-label': t[16] } }}
                                        checked={allVisible}
                                        indeterminate={!allVisible && eligible.some(row => selected.has(row.token))}
                                        disabled={!eligible.length}
                                        onChange={toggleVisible}
                                    />
                                    <Typography variant="body2">{t[16]}</Typography>
                                </Stack>
                                <Box
                                    component="ul"
                                    sx={{ listStyle: 'none', p: 0, m: 0 }}
                                    aria-label={kind === 'network' ? t[0] : t[1]}
                                >
                                    {filtered.map((row, index) => {
                                        const configured = isAlreadyConfigured(row, existing);
                                        const fields =
                                            kind === 'network'
                                                ? [
                                                      [t[5], row.ip],
                                                      [t[6], row.macs],
                                                      [t[8], row.source],
                                                  ]
                                                : [
                                                      [t[7], row.bluetooth],
                                                      [t[8], row.source],
                                                  ];
                                        return (
                                            <Box
                                                component="li"
                                                key={row.token}
                                                sx={{
                                                    display: 'grid',
                                                    gridTemplateColumns: '40px minmax(0, 1fr)',
                                                    alignItems: 'start',
                                                    py: 1,
                                                    borderBottom: 2,
                                                    borderColor: 'divider',
                                                    backgroundColor:
                                                        !configured && selected.has(row.token)
                                                            ? 'action.selected'
                                                            : index % 2
                                                              ? 'action.hover'
                                                              : 'transparent',
                                                }}
                                            >
                                                <Checkbox
                                                    slotProps={{ input: { 'aria-label': row.name } }}
                                                    checked={!configured && selected.has(row.token)}
                                                    disabled={configured}
                                                    onChange={() => toggle(row.token)}
                                                />
                                                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere', pr: 1 }}>
                                                    <Typography
                                                        variant="body2"
                                                        sx={{ fontWeight: 600, mb: 0.5 }}
                                                    >
                                                        {row.name}
                                                    </Typography>
                                                    {fields
                                                        .filter(([, value]) => value)
                                                        .map(([label, value]) => (
                                                            <Box
                                                                key={label}
                                                                sx={{
                                                                    display: 'grid',
                                                                    gridTemplateColumns:
                                                                        'minmax(0, 1fr) minmax(0, 1.65fr)',
                                                                    columnGap: 0.75,
                                                                    mb: 0.25,
                                                                }}
                                                            >
                                                                <Typography
                                                                    variant="caption"
                                                                    color="text.secondary"
                                                                    component="div"
                                                                >
                                                                    {label}
                                                                </Typography>
                                                                <Typography
                                                                    variant="caption"
                                                                    component="div"
                                                                    color="text.primary"
                                                                >
                                                                    {value}
                                                                </Typography>
                                                            </Box>
                                                        ))}
                                                    {configured && (
                                                        <Typography
                                                            variant="caption"
                                                            color="text.secondary"
                                                        >
                                                            ✓ {t[9]}
                                                        </Typography>
                                                    )}
                                                </Box>
                                            </Box>
                                        );
                                    })}
                                </Box>
                            </Box>
                        )}
                        {filtered.length > 0 && !compact && (
                            <TableContainer sx={{ overflowX: 'auto' }}>
                                <Table
                                    size="small"
                                    aria-label={kind === 'network' ? t[0] : t[1]}
                                    sx={{ minWidth: kind === 'network' ? 680 : 470 }}
                                >
                                    <TableHead>
                                        <TableRow>
                                            <TableCell padding="checkbox">
                                                <Checkbox
                                                    slotProps={{ input: { 'aria-label': t[16] } }}
                                                    checked={allVisible}
                                                    indeterminate={
                                                        !allVisible && eligible.some(row => selected.has(row.token))
                                                    }
                                                    disabled={!eligible.length}
                                                    onChange={toggleVisible}
                                                />
                                            </TableCell>
                                            <TableCell>{t[4]}</TableCell>
                                            {kind === 'network' ? (
                                                <>
                                                    <TableCell>{t[5]}</TableCell>
                                                    <TableCell>{t[6]}</TableCell>
                                                </>
                                            ) : (
                                                <TableCell>{t[7]}</TableCell>
                                            )}
                                            <TableCell>{t[8]}</TableCell>
                                            <TableCell>{t[9]}</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {filtered.map(row => {
                                            const configured = isAlreadyConfigured(row, existing);
                                            return (
                                                <TableRow
                                                    key={row.token}
                                                    selected={!configured && selected.has(row.token)}
                                                    hover
                                                >
                                                    <TableCell padding="checkbox">
                                                        <Checkbox
                                                            slotProps={{ input: { 'aria-label': row.name } }}
                                                            checked={!configured && selected.has(row.token)}
                                                            disabled={configured}
                                                            onChange={() => toggle(row.token)}
                                                        />
                                                    </TableCell>
                                                    <TableCell>{row.name}</TableCell>
                                                    {kind === 'network' ? (
                                                        <>
                                                            <TableCell sx={{ overflowWrap: 'anywhere' }}>
                                                                {row.ip}
                                                            </TableCell>
                                                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                                                {row.macs}
                                                            </TableCell>
                                                        </>
                                                    ) : (
                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                                            {row.bluetooth}
                                                        </TableCell>
                                                    )}
                                                    <TableCell>{row.source}</TableCell>
                                                    <TableCell>{configured ? '✓' : ''}</TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        )}
                    </Stack>
                </DialogContent>
                <DialogActions
                    sx={{
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        ...(compact && { px: 1.5, gap: 1 }),
                    }}
                >
                    <Typography
                        variant="body2"
                        color="text.secondary"
                    >
                        {t[17]}: {choices.length}
                    </Typography>
                    <Box
                        sx={{
                            display: 'flex',
                            gap: 1,
                            flexWrap: 'wrap',
                            ...(compact && {
                                width: '100%',
                                '& button': {
                                    flex: '1 1 110px',
                                    minWidth: 0,
                                    overflowWrap: 'anywhere',
                                    fontSize: '0.8rem',
                                },
                            }),
                        }}
                    >
                        <Button
                            variant="outlined"
                            onClick={close}
                        >
                            {t[11]}
                        </Button>
                        <Button
                            variant="contained"
                            disabled={loading || !choices.length || !validDraft || props.disabled || delay.invalid}
                            onClick={add}
                        >
                            {t[10]}
                        </Button>
                    </Box>
                </DialogActions>
            </Dialog>
        </>
    );
}
