# Radar2 configuration guide

[Back to the README](../README.md)

## Device discovery

In the running Radar2 instance, open **Devices** and use **Search network devices** or **Search Bluetooth devices**. Each search opens a separate dialog with its own result table (stacked, labelled rows on narrow screens), showing the observed name and IP/MAC addresses or Bluetooth address, plus the discovery source. Mark one or more rows (or select all filtered, unconfigured results) and click **Add selected** to close the dialog and append editable rows. Closing without adding does not change settings. Already configured addresses are marked and cannot be selected again. Review the rows and save normally to start monitoring. Existing rows and unsaved edits are preserved; addresses already in the list are not added twice. Manual entry remains possible for devices or services that cannot be discovered. A device row must contain at least a name or an address; fill in or delete empty rows before saving, including rows containing only whitespace. Existing entries are never removed automatically.

Device discovery is available to the built-in Admin user and enabled members of the administrators group. If an Admin instance is deliberately configured without login and without access restrictions, its configured administrator account is also supported when the controller omits the message user. Named non-administrators are denied. Automatic system-permission repair requires a logged-in administrator (the built-in Admin user or an enabled member of the administrators group).

The adapter's discovery cache is process-local and expires after five minutes. Normal Save does not persist discovery results. In the normal discovery dialog, the temporary results live only in its component state and are not included in Admin settings exports. Enabling or saving unknown-device states is not required. Refresh prefers the existing permitted arp-scan configuration for IPv4 LAN discovery (including when the legacy knownIPs list disables periodic ARP). When arp-scan is unavailable or fails, a built-in fallback probes directly attached private IPv4 subnets with the host’s ping utility and reads the system neighbor table for MAC addresses; no additional package or privilege is required on Linux, Windows or macOS with working system ping. The fallback runs only when requested in the search dialog. It is limited to 512 addresses, restricts very large subnets to the local /24 portion, and excludes the host’s own addresses. Devices that block ping and do not produce a new neighbor mapping may not be found; a reported limited range is not a full inventory. Bluetooth discovery uses bounded local BLE scans or existing BLE Gateway advertisements. Automatic scans remain serialized; if a scan is already running, refresh later for the latest results. Discovery works with an empty list: the instance stays idle until you explicitly search; a configured BLE Gateway is used through a temporary subscription instead of opening the local HCI controller. A disabled instance must first be started. Network discovery does not sweep arbitrary IPv6 subnets; IPv6 addresses are offered when observed through existing network mechanisms. Classic Bluetooth l2ping checks known addresses only, not nearby-device inquiry. Bluetooth devices using changing private addresses might not be suitable for permanent presence monitoring. Devices that are offline, not advertising, outside the local network or radio range, or inaccessible to the permitted scanner may not appear.

Network discovery uses the host's configured DNS servers to enrich already observed local IP addresses with available reverse-DNS (PTR) hostnames. Meaningful names reported by the devices themselves are retained. The hostname can differ from a custom display label in the router's interface; Radar2 does not log in to the router or read its private device registry. Missing or unavailable reverse DNS falls back to the observed name or address, and does not change presence monitoring or existing configured device names.

## Passive DHCP discovery

In **Network & Bluetooth**, enable Expert mode to find **Enable DHCP discovery**. By default this option is enabled, including for existing instances upgraded without the new setting. Radar2 listens passively on UDP port 67 for DHCP requests to observe network arrivals between scans; it is not a DHCP server. If the port is occupied by a local DHCP server (for example on a Synology host using Docker), disable the option and save the configuration. The restarted instance does not open a DHCP socket or bind port 67. Scheduled IP ping, ARP, Bluetooth monitoring and on-demand device discovery remain available as before. In discovery-only mode (no configured monitored devices), the adapter does not start the DHCP listener regardless of this setting. With DHCP disabled, `info.connection` becomes true when the adapter has initialized successfully, rather than waiting for DHCP listener status.

## Bluetooth sources

Radar2 supports Bluetooth Low Energy (BLE) and classic Bluetooth presence detection:

- Direct BLE: Noble (optional native Node.js dependency) or the legacy Linux `hcitool lescan` command.
- Classic Bluetooth: the Linux `l2ping` command.

Prefix a BLE-only MAC address with `!` in the device configuration to exclude it from classic Bluetooth scanning. Direct Noble support depends on the platform and compatible controller/driver; hcitool and l2ping require the legacy Linux tools. Configure only the scan method(s) needed for your installation.

Alternatively BT-LE devices can be received through the [ble-gateway](https://github.com/ioBroker/ioBroker.ble-gateway) adapter: it owns the Bluetooth stick and shares it with other adapters, so Radar2 does not need a stick of its own. In **Network & Bluetooth**, choose **Automatic** to use an enabled BLE Gateway on the same ioBroker host. When multiple eligible local instances exist, a previously saved eligible automatic preference is used, otherwise the first instance is chosen; remote and disabled instances are not considered for automatic routing. Select a specific enabled BLE Gateway in the same dropdown for manual routing. The selected gateway is resolved on Radar2 startup; restart Radar2 after enabling, disabling or moving a gateway instance. If the selected gateway is starting or temporarily offline, Radar2 waits for it instead of competing for the local BLE controller. If ownership cannot be checked, BLE scanning remains suspended; classic Bluetooth checks can still run. With no enabled local gateway, automatic mode uses the existing hcitool scanner when an HCI controller is listed, otherwise the existing Noble path.

Existing configured sources preserve the previous behavior exactly (including an explicitly selected remote, disabled or unavailable gateway, hcitool/Noble selection and adapter ID). The legacy hcitool/Noble selection is visible in Admin Expert mode. The single Bluetooth source dropdown lists enabled BLE Gateway instances and the running instance’s Linux HCI controllers without scanning or changing permissions. Automatic prefers an eligible local gateway; Previous local Bluetooth selection uses the historical `-1` ID without a gateway. Refresh after connecting a controller. If a previously configured source or inventory is unavailable, the saved source is retained until explicitly changed. The controller adds missing native defaults during upgrades, so the existing-settings mode is deliberately the default for new and upgraded installations; select Automatic explicitly to opt in. The dropdown shows the previous source without changing it: explicitly choosing a source updates the corresponding native configuration, while unrelated settings and the saved automatic gateway preference remain intact. Normal BT devices are still found with l2ping. The exclusion list for Bluetooth addresses is shown only when saving unknown Bluetooth devices is enabled; it does not change monitoring of configured devices.

For multiple local Bluetooth controllers, select the desired HCI controller. With hcitool, an explicit selection stays on that controller even if it is temporarily unavailable. Automatic local selection uses the first controller listed by `hcitool dev`. If a scan fails to start, check the controller named in the warning and see [hcitool troubleshooting](test-matrix.md#hcitool-troubleshooting-and-safe-recovery).

Each instance uses one local Bluetooth controller. Use separate instances or a shared BLE Gateway if more controllers are needed. Do not run independent raw-HCI BLE scanners concurrently on the same controller.

## Presence monitoring

A row can contain several IPv4/IPv6 addresses, hostnames, network MAC addresses or Bluetooth addresses; separate multiple addresses of the same kind with commas. The adapter updates `_lastHere` when a device is seen and derives `_here` from the last observation and the configured away delay. A device that has never been observed may not have a `_lastHere` value. DHCP observations can detect devices between scheduled scans. Append `-` to a device name to exclude it from `_isHere`, `_notHere` and the presence count `_nHere`; its own states are still maintained.

For each monitored network or Bluetooth device, use the **Away delay** dropdown in the device table: Default displays and uses the global away delay, Manual lets you enter the delay in seconds (including less than one minute), and Disabled retains the device configuration but disables presence evaluation for it. Actual detection is limited by the scan frequency. Existing per-device minute settings are displayed in seconds without changing their saved values. The discovery dialog also offers the same choice for all selected new devices; it defaults to Default and does not change already configured devices.

## Additional services

Website monitoring, ECB currency groups and legacy HP ink monitoring are added with the dedicated Website, Currency and HP printer buttons on the **Devices** tab. Their separate combined list below the device table provides modal editing and deletion. The **Devices** tab contains a standard row for the shared network/Bluetooth scan and away delay, both in seconds. Existing minute settings remain unchanged until an explicit whole-second standard delay is entered; legacy installations retain their existing scan-dependent adjustment. The additional services table shows monitoring status, effective polling interval and website away delay; the interval dropdown displays the inherited standard value without a separate service-default row. External IP and weather warnings are fixed rows with their own edit dialogs. The separate Scan intervals tab is no longer needed. Existing entries in the Devices table continue to work unchanged. With the adapter running, click **Move existing service settings** on the Devices tab when shown, confirm, inspect the new service list and save normally. The conversion changes the open settings dialog only, retains original names, object IDs, timing and metadata, and does not write or restart the adapter until you save. Duplicate IDs, mixed MAC/Bluetooth service entries, malformed URLs and conflicting fields prevent conversion; the original setup is retained.

### Websites

For new websites, enter a name and HTTP(S) URLs (comma-separated if needed); the away delay offers Default (uses the global setting), Off (disables monitoring), and Manual (enter the delay in minutes). Website, ECB currency and HP printer rows have separate Default or Manual polling intervals. Manual website polling is at least 1 minute; ECB polling is at least 60 minutes and HP ink polling at least 100 minutes. Existing rows without an override retain the former standard cadence.

Explicit website monitoring considers completed HTTP checks, not the age of a healthy observation; its failure grace starts with the first observed failure after a successful check and state updates occur on the shared presence summary.

Legacy entries beginning with HTTP(S) continue to work. Certificate or other HTTP connection failures may indicate an unavailable website; do not disable certificate validation to hide a failure.

### HP printers and currencies

HP monitoring can be Active or Off and only checks ink; currencies have no extra on/off switch.

Existing numeric and string settings retain their stored values until explicitly changed.

Choose countries/currencies in the multi-select of named ECB groups. New groups are active and can be removed rather than disabled. Previously disabled groups remain disabled until you explicitly apply their editor and save the settings; the editor explains that applying reactivates them. Opening or canceling their editor, editing other entries, or saving unrelated settings does not reactivate them. The options reflect the [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) published on 24 December 2026.

Old non-published currency codes remain visible and are not deleted; the ECB suspended RUB rates on 1 March 2022. Existing comma-delimited lists display as individual selections without changing the saved configuration; editing a selection stores only the selected currency codes. New service migrations automatically create the individual selections. Nothing is persisted until the normal Save action.

For new groups and legacy HP printers the usual ECB-/HP- ID prefix is derived internally; names do not need a manually entered prefix. Existing groups retain their exact IDs.

Currency states hold the target currency amount per 1 EUR, with the corresponding ISO currency code (such as USD, CHF or GBP) as the unit. Existing compatible ECB rate states receive missing units without resetting their values, history or explicitly customized units.

Currency groups initially inherit the former external IP/ECB interval; individual currency intervals can be changed independently of the external-IP interval. Existing inherited defaults are preserved.

Use the dedicated ipp adapter for new printer integrations. Legacy HP polling continues to work, with the original minimum interval of 100 minutes.

New installations start with empty service tables rather than fictitious ECB and HP examples; upgrading does not add duplicate sample entries.

### External IP and weather warnings

External IP and UWZ warnings have their own settings and polling intervals. To use UWZ, configure the ioBroker location in Admin. When the maximum number of warnings is greater than zero, warnings are written to separate states up to that limit; otherwise they are combined. In the weather warning row, edit the warning text and choose Short or Detailed. Existing strings `false` and `true` and legacy boolean values remain supported; unknown old values use Short until explicitly changed.

### Unknown devices

If saving unknown IP or Bluetooth devices is enabled, observed devices not in the configured list are exposed as unknown-device states. This can help identify devices to add. The lists are observations, not a complete network inventory.

If you do not want these devices listed as unknown, add their addresses to the respective known IP/Bluetooth lists under **Network & Bluetooth**. Each address is shown as a removable chip. Enter a new IP/MAC or Bluetooth MAC address and press Enter or +, or paste a list separated by commas, spaces or newlines. Invalid new addresses are rejected and new IPv6/MAC addresses are normalized. Effective duplicate addresses are not added; previously saved spellings remain untouched until explicitly edited, so a corrected address can be added if an old spelling does not match at runtime. Existing string and array storage formats are preserved. An empty known IP list continues to disable periodic ARP scanning, and the Bluetooth list remains visible only when saving unknown Bluetooth devices is enabled. Configured device monitoring is unaffected.

Vendor names use the bundled local `lib/vendors.json` database; no external vendor lookup or periodic runtime download is performed.
