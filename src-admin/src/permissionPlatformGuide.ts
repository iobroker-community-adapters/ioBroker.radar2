import type { PermissionUtility } from './permissionManualCommand';

const guides: Record<string, [string, string, string, string]> = {
    en: [
        'For network devices, use IP/hostname monitoring. ARP scan requires Linux in Radar2.',
        'On Windows, turn on Bluetooth in Settings > Bluetooth & devices. Use Noble (disable hcitool in expert mode) with a compatible adapter/driver, or a BLE Gateway on a supported host. Classic Bluetooth via l2ping is unavailable.',
        'On macOS, turn on Bluetooth in System Settings and allow the app running ioBroker in Privacy & Security > Bluetooth. Use Noble (disable hcitool in expert mode) or a BLE Gateway. Classic Bluetooth via l2ping is unavailable; macOS may not expose a device MAC address.',
        'Use IP monitoring or a compatible BLE Gateway instead. See the adapter README.',
    ],
    de: [
        'Nutze für Netzwerkgeräte die Überwachung per IP-Adresse oder Hostname. Der ARP-Scan von Radar2 benötigt Linux.',
        'Aktiviere unter Windows Bluetooth in Einstellungen > Bluetooth und Geräte. Nutze Noble (hcitool im Expertenmodus abwählen) mit passendem Bluetooth-Adapter und Treiber oder einen BLE Gateway auf einem unterstützten Host. Klassisches Bluetooth per l2ping ist hier nicht verfügbar.',
        'Aktiviere Bluetooth in den macOS-Systemeinstellungen und erlaube der Anwendung, die ioBroker ausführt, den Zugriff unter Datenschutz & Sicherheit > Bluetooth. Nutze Noble (hcitool im Expertenmodus abwählen) oder einen BLE Gateway. l2ping ist hier nicht verfügbar; macOS stellt ggf. keine Geräte-MAC-Adresse bereit.',
        'Nutze stattdessen IP-Überwachung oder einen kompatiblen BLE Gateway. Siehe die Adapter-Anleitung.',
    ],
    ru: [
        'Для сетевых устройств используйте IP-адрес или имя хоста. ARP-сканирование Radar2 требует Linux.',
        'Включите Bluetooth в параметрах Windows > Bluetooth и устройства. Используйте Noble (отключите hcitool в экспертном режиме) с подходящим адаптером и драйвером или BLE Gateway. l2ping недоступен.',
        'Включите Bluetooth в настройках macOS и разрешите приложению ioBroker Bluetooth в разделе Конфиденциальность и безопасность. Используйте Noble (отключите hcitool) или BLE Gateway. l2ping недоступен, MAC может отсутствовать.',
        'Используйте IP-мониторинг или BLE Gateway. См. инструкцию адаптера.',
    ],
    pt: [
        'Use monitorização por IP/nome de host. O scan ARP requer Linux no Radar2.',
        'Ative Bluetooth nas definições do Windows. Use Noble (desative hcitool no modo avançado) com adaptador/controlador compatível ou BLE Gateway. l2ping não está disponível.',
        'Ative Bluetooth no macOS e permita acesso à aplicação do ioBroker em Privacidade e Segurança > Bluetooth. Use Noble (desative hcitool) ou BLE Gateway. l2ping não está disponível; o MAC pode não estar acessível.',
        'Use monitorização IP ou BLE Gateway. Consulte o README.',
    ],
    nl: [
        'Gebruik IP-/hostnaambewaking. ARP-scans vereisen Linux in Radar2.',
        'Schakel Bluetooth in Windows-instellingen in. Gebruik Noble (hcitool in expertmodus uitschakelen) met een geschikte adapter en driver of BLE Gateway. l2ping is niet beschikbaar.',
        'Schakel Bluetooth in op macOS en geef de ioBroker-app toegang via Privacy en beveiliging > Bluetooth. Gebruik Noble (hcitool uit) of BLE Gateway. l2ping is niet beschikbaar; het MAC-adres kan ontbreken.',
        'Gebruik IP-bewaking of BLE Gateway. Zie de adapterhandleiding.',
    ],
    fr: [
        'Utilisez la surveillance par IP/nom d’hôte. Le scan ARP de Radar2 nécessite Linux.',
        'Activez Bluetooth dans les paramètres Windows. Utilisez Noble (désactivez hcitool en mode expert) avec un adaptateur/pilote compatible ou BLE Gateway. l2ping est indisponible.',
        'Activez Bluetooth dans macOS et autorisez l’application ioBroker dans Confidentialité et sécurité > Bluetooth. Utilisez Noble (désactivez hcitool) ou BLE Gateway. l2ping est indisponible ; l’adresse MAC peut manquer.',
        'Utilisez la surveillance IP ou BLE Gateway. Consultez le README.',
    ],
    it: [
        'Usa il monitoraggio IP/nome host. La scansione ARP di Radar2 richiede Linux.',
        'Attiva Bluetooth nelle impostazioni di Windows. Usa Noble (disattiva hcitool in modalità esperto) con adattatore/driver compatibile o BLE Gateway. l2ping non è disponibile.',
        'Attiva Bluetooth in macOS e consenti all’app ioBroker di usare Bluetooth in Privacy e sicurezza. Usa Noble (disattiva hcitool) o BLE Gateway. l2ping non è disponibile; il MAC potrebbe mancare.',
        'Usa il monitoraggio IP o BLE Gateway. Consulta il README.',
    ],
    es: [
        'Usa la supervisión por IP/nombre de host. El escaneo ARP de Radar2 requiere Linux.',
        'Activa Bluetooth en la configuración de Windows. Usa Noble (desactiva hcitool en modo experto) con adaptador/controlador compatible o BLE Gateway. l2ping no está disponible.',
        'Activa Bluetooth en macOS y permite a la aplicación ioBroker usar Bluetooth en Privacidad y seguridad. Usa Noble (desactiva hcitool) o BLE Gateway. l2ping no está disponible; puede faltar la MAC.',
        'Usa supervisión IP o BLE Gateway. Consulta el README.',
    ],
    pl: [
        'Użyj monitorowania IP/nazwy hosta. Skanowanie ARP Radar2 wymaga Linux.',
        'Włącz Bluetooth w ustawieniach Windows. Użyj Noble (wyłącz hcitool w trybie eksperta) z odpowiednim adapterem/sterownikiem lub BLE Gateway. l2ping jest niedostępny.',
        'Włącz Bluetooth w macOS i zezwól aplikacji ioBroker na Bluetooth w Prywatność i ochrona. Użyj Noble (wyłącz hcitool) lub BLE Gateway. l2ping jest niedostępny; adres MAC może być niedostępny.',
        'Użyj monitorowania IP lub BLE Gateway. Zobacz instrukcję adaptera.',
    ],
    uk: [
        'Для мережевих пристроїв використовуйте IP/ім’я хоста. ARP-скан Radar2 потребує Linux.',
        'Увімкніть Bluetooth у налаштуваннях Windows. Використовуйте Noble (вимкніть hcitool у режимі експерта) із сумісним адаптером/драйвером або BLE Gateway. l2ping недоступний.',
        'Увімкніть Bluetooth у macOS і дозвольте програмі ioBroker доступ у Конфіденційність і безпека > Bluetooth. Використовуйте Noble (вимкніть hcitool) або BLE Gateway. l2ping недоступний; MAC може бути відсутня.',
        'Використовуйте IP-моніторинг або BLE Gateway. Див. інструкцію адаптера.',
    ],
    'zh-cn': [
        '网络设备使用 IP/主机名监控。Radar2 的 ARP 扫描需要 Linux。',
        '在 Windows 设置中开启蓝牙。使用 Noble（在专家模式关闭 hcitool）及兼容适配器/驱动，或 BLE Gateway。l2ping 不可用。',
        '在 macOS 系统设置开启蓝牙，在隐私与安全性 > 蓝牙允许运行 ioBroker 的应用。使用 Noble（关闭 hcitool）或 BLE Gateway。l2ping 不可用；可能无法读取 MAC 地址。',
        '请使用 IP 监控或 BLE Gateway。参阅适配器说明。',
    ],
};

export function permissionPlatformGuide(platform: string, utility: PermissionUtility, language: string): string {
    const t = guides[language] || guides.en;
    if (utility === 'arp-scan') {
        return t[0];
    }
    return platform === 'win32' ? t[1] : platform === 'darwin' ? t[2] : t[3];
}
