import { useEffect, useRef, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    TextField,
    Typography,
} from '@mui/material';
import { I18n, Utils } from '@iobroker/gui-components';
import type { ConfigGenericProps } from '@iobroker/json-config';
import definitions from './permissionDefinitions.json';
import { permissionManualCommand, type PermissionUtility } from './permissionManualCommand';
import { permissionDialogWords } from './permissionDialogWords';
import { permissionPlatformGuide } from './permissionPlatformGuide';

type Definition = (typeof definitions)[number];
type Localized = Record<string, string>;
type Notice = {
    row: Definition;
    text: string;
    manual?: boolean;
    platform?: string;
    severity: 'success' | 'info' | 'warning' | 'error';
};
type Status = { result: 'ok' | 'missing'; missing: boolean; platform?: string };

const translated = (label: Localized) => label[I18n.getLanguage()] || label.en;

export default function PermissionDiagnostics(props: ConfigGenericProps) {
    const lang = I18n.getLanguage();
    const t = permissionDialogWords[lang] || permissionDialogWords.en;
    const instance = `${props.oContext.adapterName}.${props.oContext.instance}`;
    const [busy, setBusy] = useState(false);
    const [confirm, setConfirm] = useState<Definition | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [copied, setCopied] = useState<boolean | undefined>(undefined);
    const generation = useRef(0);
    const running = useRef(false);
    useEffect(() => {
        // oxlint-disable-next-line react/set-state-in-effect -- Preserve synchronization of existing state with external configuration or instance changes.
        setConfirm(null);
        setNotice(null);
        setBusy(false);
        return () => {
            generation.current++;
            running.current = false;
        };
    }, [instance]);
    const disabled = !props.alive || props.disabled || props.commandRunning || busy;
    const hostPlatform = props.oContext.hostInfo?.os;
    const request = async (command: string, payload: Record<string, never> | 'confirm'): Promise<unknown> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([
                props.oContext.socket.sendTo(instance, command, payload),
                new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new Error('Timeout')), 20_000);
                }),
            ]);
        } finally {
            clearTimeout(timer);
        }
    };
    const status = async (row: Definition): Promise<Status> => {
        const response = (await request(row.check.command, {})) as Partial<Status> | undefined;
        if (
            !response ||
            (response.result !== 'missing' && response.result !== 'ok') ||
            response.missing !== (response.result === 'missing')
        ) {
            throw Error('Invalid status');
        }
        return response as Status;
    };
    const show = (next: Notice) => {
        setCopied(undefined);
        setNotice(next);
    };
    const noticeFor = (row: Definition, s: Status): Notice => {
        const platform = s.platform || hostPlatform;
        if (platform !== 'linux') {
            return { row, text: platform ? t[8] : t[9], platform, severity: 'info' };
        }
        return {
            row,
            text: translated(row.check.result[s.result]),
            severity: s.missing ? 'warning' : 'success',
            manual: s.missing,
        };
    };
    const run = async (row: Definition, repair: boolean, confirmed = false) => {
        if (disabled || running.current) {
            return;
        }
        running.current = true;
        const id = ++generation.current;
        setBusy(true);
        setConfirm(null);
        setNotice(null);
        try {
            if (!confirmed) {
                const s = await status(row);
                if (id !== generation.current) {
                    return;
                }
                const info = noticeFor(row, s);
                if (repair && s.missing && (s.platform || hostPlatform) === 'linux') {
                    setConfirm(row);
                } else {
                    show(info);
                }
            } else {
                const response = (await request(row.repair.command, 'confirm')) as
                    | { result?: string; error?: string }
                    | undefined;
                if (id !== generation.current) {
                    return;
                }
                if (response?.result === 'ok' && !response.error) {
                    show({ row, text: translated(row.repair.result.ok), severity: 'success' });
                } else {
                    // A rejected or failed repair does not itself prove a missing permission.
                    // Read the current status again before offering an explicitly manual command.
                    const s = await status(row);
                    if (id !== generation.current) {
                        return;
                    }
                    const info = noticeFor(row, s);
                    const text =
                        response?.error === 'denied'
                            ? translated(row.repair.error.denied)
                            : translated(row.repair.error.failed);
                    show({ ...info, text, severity: 'error' });
                }
            }
        } catch {
            if (id === generation.current) {
                show({ row, text: t[9], severity: 'error' });
            }
        } finally {
            if (id === generation.current) {
                running.current = false;
                setBusy(false);
            }
        }
    };
    const command = notice?.manual ? permissionManualCommand(notice.row.utility as PermissionUtility) : '';
    const guide =
        notice?.platform && notice.platform !== 'linux'
            ? permissionPlatformGuide(notice.platform, notice.row.utility as PermissionUtility, lang)
            : '';
    return (
        <Box sx={{ maxWidth: 1050, width: '100%', minWidth: 0 }}>
            {definitions.map((row, i) => (
                <Box
                    key={row.utility}
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                            xs: 'minmax(0, 5fr) minmax(0, 7fr)',
                            md: 'minmax(0, 4fr) minmax(0, 3fr) minmax(0, 5fr)',
                        },
                        alignItems: 'center',
                        gap: 1.5,
                        py: 1.5,
                        borderBottom: i === definitions.length - 1 ? 0 : '1px solid',
                        borderColor: 'divider',
                        '& button': {
                            minWidth: 0,
                            minHeight: 40,
                            fontWeight: 500,
                            textTransform: 'none',
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                            lineHeight: 1.25,
                            '@media(max-width:600px)': { fontSize: '0.8rem' },
                        },
                    }}
                >
                    <Typography
                        sx={{
                            gridColumn: { xs: '1 / -1', md: 'auto' },
                            fontSize: '0.95rem',
                            fontWeight: 600,
                            overflowWrap: 'anywhere',
                        }}
                    >
                        {translated(row.title)}
                    </Typography>
                    <Button
                        color="primary"
                        variant="outlined"
                        disabled={disabled}
                        onClick={() => void run(row, false)}
                    >
                        {translated(row.check.label)}
                    </Button>
                    <Button
                        variant="outlined"
                        disabled={disabled}
                        onClick={() => void run(row, true)}
                    >
                        {translated(row.repair.label)}
                    </Button>
                </Box>
            ))}
            <Dialog
                open={!!confirm}
                onClose={() => setConfirm(null)}
                fullWidth
                maxWidth="sm"
            >
                <DialogTitle>{confirm && translated(confirm.repair.label)}</DialogTitle>
                <DialogContent>
                    <Alert severity="warning">{confirm && translated(confirm.repair.confirm.text)}</Alert>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirm(null)}>{t[0]}</Button>
                    <Button
                        variant="contained"
                        color="warning"
                        disabled={disabled}
                        onClick={() => confirm && void run(confirm, true, true)}
                    >
                        {t[1]}
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog
                open={!!notice}
                onClose={() => setNotice(null)}
                fullWidth
                maxWidth="sm"
                scroll="paper"
                slotProps={{
                    paper: {
                        sx: {
                            '@media(max-width:600px)': {
                                m: 1,
                                width: 'calc(100% - 16px)',
                                maxHeight: 'calc(100% - 16px)',
                            },
                        },
                    },
                }}
            >
                <DialogTitle sx={{ overflowWrap: 'anywhere' }}>{notice && translated(notice.row.title)}</DialogTitle>
                <DialogContent
                    dividers
                    sx={{ px: { xs: 1.5, sm: 3 } }}
                >
                    {notice && <Alert severity={notice.severity}>{notice.text}</Alert>}
                    {guide && (
                        <Typography
                            sx={{ mt: 2, whiteSpace: 'pre-line' }}
                            variant="body2"
                        >
                            {guide}
                        </Typography>
                    )}
                    {command && (
                        <Stack
                            spacing={1.5}
                            sx={{ mt: 2, minWidth: 0 }}
                        >
                            <Typography
                                variant="subtitle1"
                                sx={{ fontWeight: 600 }}
                            >
                                {t[3]}
                            </Typography>
                            <Typography variant="body2">{t[4]}</Typography>
                            <TextField
                                fullWidth
                                multiline
                                minRows={4}
                                maxRows={7}
                                value={command}
                                size="small"
                                slotProps={{ input: { readOnly: true }, htmlInput: { 'aria-label': t[3] } }}
                                sx={{
                                    '& textarea': {
                                        fontFamily: 'monospace',
                                        fontSize: '0.75rem',
                                        overflowWrap: 'anywhere',
                                    },
                                }}
                            />
                            <Button
                                variant="contained"
                                onClick={() => setCopied(Utils.copyToClipboard(command))}
                            >
                                {t[5]}
                            </Button>
                            {copied !== undefined && (
                                <Alert severity={copied ? 'success' : 'warning'}>{copied ? t[6] : t[7]}</Alert>
                            )}
                        </Stack>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="outlined"
                        onClick={() => setNotice(null)}
                    >
                        {t[2]}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
