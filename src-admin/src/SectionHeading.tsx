import { Typography } from '@mui/material';
import { getContrastRatio } from '@mui/material/styles';
import { I18n } from '@iobroker/gui-components';

const labels: Record<string, [string, string]> = {
    en: ['Device discovery', 'Devices'],
    de: ['Gerätesuche', 'Geräte'],
    ru: ['Поиск устройств', 'Устройства'],
    pt: ['Pesquisa de dispositivos', 'Dispositivos'],
    nl: ['Apparaten zoeken', 'Apparaten'],
    fr: ['Recherche d’appareils', 'Appareils'],
    it: ['Ricerca dispositivi', 'Dispositivi'],
    es: ['Búsqueda de dispositivos', 'Dispositivos'],
    pl: ['Wyszukiwanie urządzeń', 'Urządzenia'],
    uk: ['Пошук пристроїв', 'Пристрої'],
    'zh-cn': ['设备搜索', '设备'],
};
export function sectionLabel(index: 0 | 1): string {
    return (labels[I18n.getLanguage()] || labels.en)[index];
}
export default function SectionHeading({ title }: { title: string }) {
    return (
        <Typography
            component="h2"
            variant="subtitle2"
            sx={{
                fontWeight: 600,
                width: '100%',
                boxSizing: 'border-box',
                mb: 1,
                px: 1.25,
                py: 0.65,
                borderLeft: '4px solid',
                borderColor: 'primary.main',
                bgcolor: 'primary.dark',
                color: (theme) => (getContrastRatio(theme.palette.primary.dark, '#fff') >= 4.5 ? '#fff' : '#000'),
                borderRadius: 0.75,
                '@media (max-width:600px)': { fontSize: '0.8125rem', py: 0.5 },
            }}
        >
            {title}
        </Typography>
    );
}
