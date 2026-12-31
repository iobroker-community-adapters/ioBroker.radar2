![Logo](admin/radar2.png)

# Radar2 – network and Bluetooth presence detection

[![GitHub license](https://badgen.net/github/license/iobroker-community-adapters/ioBroker.radar2)](https://github.com/iobroker-community-adapters/ioBroker.radar2/blob/master/LICENSE)
[![Downloads](https://badgen.net/npm/dm/iobroker.radar2)](https://www.npmjs.com/package/iobroker.radar2)
[![GitHub commits](https://badgen.net/github/commits/iobroker-community-adapters/ioBroker.radar2)](https://github.com/iobroker-community-adapters/ioBroker.radar2/commits/master/)
[![GitHub last commit](https://badgen.net/github/last-commit/iobroker-community-adapters/ioBroker.radar2)](https://github.com/iobroker-community-adapters/ioBroker.radar2/commits/master/)
[![GitHub open issues](https://badgen.net/github/open-issues/iobroker-community-adapters/ioBroker.radar2)](https://github.com/iobroker-community-adapters/ioBroker.radar2/issues)

**Version:**

[![NPM version](https://badgen.net/npm/v/iobroker.radar2)](https://www.npmjs.com/package/iobroker.radar2)
![Current version in stable repository](https://iobroker.live/badges/radar2-stable.svg)
![Number of Installations](https://iobroker.live/badges/radar2-installed.svg)

**Tests:**

[![Test and Release](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/test-and-release.yml/badge.svg)](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/test-and-release.yml)

## What Radar2 does

Radar2 monitors whether devices and services are reachable from your ioBroker host. Use it for presence detection, network monitoring and simple availability checks.

| Feature | What it monitors |
| --- | --- |
| Network presence | IP addresses, hostnames and MAC addresses (IPv4/IPv6 ping, IPv4 ARP and DHCP observations) |
| Bluetooth presence | Bluetooth Low Energy (BLE) and classic Bluetooth, depending on platform and hardware |
| Website monitoring | HTTP(S) availability |
| Additional services | External IP address, [UWZ weather warnings](https://www.unwetterzentrale.de/), [ECB exchange rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) and compatible HP printer ink levels |

## Requirements

- Node.js **22.19.0 or newer**
- js-controller **7.2.5 or newer**
- Admin **8.3.5 or newer**
- Network access and a supported Bluetooth controller only if you use the corresponding monitoring method.

<a id="migration-of-parent-states"></a>

## Breaking change: upgrading to Radar2 3.0

When upgrading from a 2.x or earlier version to the 3.0 migration release, Admin displays a specific warning with a link to this guide and asks for confirmation.

**Before upgrading, create an ioBroker backup and review scripts, aliases, visualization widgets, scenes, history settings and other integrations that reference the old parent states.** A state must be a leaf in the ioBroker object tree. Radar2 formerly stored both a value and children at the same object ID. Radar2 3.0 converts those parent objects into channels at the **same object IDs**, retaining the existing child IDs. The values previously stored directly at the parent IDs are now available at the following states. Direct reads and subscriptions to the former parent states **must be adapted**.

| Former value-bearing state (example instance 0) | State to use after upgrading |
| --- | --- |
| `radar2.0.MyPhone` | `radar2.0.MyPhone._here` (already existed; identical presence flag) |
| `radar2.0._ExternalNetwork` | `radar2.0._ExternalNetwork.ip` |
| `radar2.0._uIPs` | `radar2.0._uIPs.list` |
| `radar2.0._uBTs` | `radar2.0._uBTs.list` |
| `radar2.0.ECB-Rates` | `radar2.0.ECB-Rates.date` |
| `radar2.0.HP-Printer` | `radar2.0.HP-Printer.lastUpdate` |
| `radar2.0.HP-Printer.ink` | `radar2.0.HP-Printer.ink.summary` |

The actual device names depend on your setup. Existing leaf IDs and their value formats remain unchanged. For example, replace `getState('radar2.0.MyPhone')` with `getState('radar2.0.MyPhone._here')` and update subscriptions to the former parent state.

**Historical records and external references are not migrated automatically.** Review and update scripts, aliases, visualizations and history configurations yourself. See the [complete migration guide](docs/migration.md) for permissions, preserved custom settings, migration conflicts and safe cleanup of removed devices.

## Installation

Install Radar2 from the **Adapters** page in ioBroker Admin, then open its instance configuration. Install published npm versions or a built npm archive (TGZ). Direct installation from GitHub source is not supported. Radar2 uses the native Admin JSONConfig interface; the old HTML configuration is no longer included. The adapter runs as the normal ioBroker service user; it does not automatically grant privileges at startup.

Linux installations normally receive the system packages `iputils-ping` and `arp-scan` through ioBroker. If `arp-scan` is unavailable, the on-demand network search uses a built-in fallback. On Windows and macOS, the built-in system ping is used. Linux-specific classic Bluetooth and legacy scanning tools are optional.

Docker users or administrators of systems where dependencies are missing should refer to [installation and platform instructions](docs/troubleshooting.md#system-utilities). Test packages installed from a file may not install system dependencies automatically.

## Getting started

1. Start the Radar2 instance and open its settings.
2. In **Devices**, use **Search network devices** or **Search Bluetooth devices**, or add a device manually. Select the desired search results and click **Add selected**. Review the rows; configured addresses cannot be added twice.
3. Set an appropriate shared scan interval and away delay (both in seconds). Each device can use the default delay, a manual delay in seconds or Disabled. Detection cannot be faster than the scan frequency.
4. If you use Bluetooth, choose a source in **Network & Bluetooth**. Select **Automatic** to prefer a local BLE Gateway, or explicitly select an available gateway or controller.
5. Save the settings. Inspect the monitored devices in Admin's Objects or Devices page.

A device row can contain multiple addresses (comma-separated). Remove any preconfigured example rows that do not match your installation. Existing configuration and object IDs are preserved where possible.

<a id="find-devices-in-the-settings"></a>

### Device discovery and presence

Searches work even when no devices are configured or periodic ARP scanning is disabled. They require a running instance and appropriate administrator access. Network discovery uses ARP where available; the on-demand fallback uses ping and the neighbor table on directly connected private IPv4 networks. IPv6 addresses can be observed through existing network mechanisms, but the scanner does not sweep arbitrary IPv6 ranges.

Some offline, out-of-range or non-advertising devices may not be found. Bluetooth devices using changing private addresses may not be suitable for permanent presence monitoring. See the [configuration guide](docs/configuration.md#device-discovery) for scan limitations and address handling.

Passive DHCP discovery is enabled by default and detects network devices between scheduled scans. If UDP port 67 is occupied (for example by a local DHCP server in a Docker setup), turn off **Enable DHCP discovery** in Expert mode on the **Network & Bluetooth** tab and save. Only passive DHCP observations stop; ping, ARP and Bluetooth monitoring and on-demand discovery are unchanged. See the [DHCP configuration guide](docs/configuration.md#passive-dhcp-discovery).

### Bluetooth usage

We recommend the [BLE Gateway adapter](https://github.com/ioBroker/ioBroker.ble-gateway) if several adapters need the same Bluetooth controller. Radar2's **Automatic** mode prefers a local enabled BLE Gateway when selected; existing source settings are retained until you change them. Restart Radar2 when changing gateway availability.

Direct BLE scanning with Noble depends on compatible platforms and hardware. Linux also supports legacy `hcitool` and classic `l2ping` for known addresses. Do not run competing raw-HCI scanners on the same controller. For BLE-only addresses, the optional `!` prefix excludes classic scanning. See [Bluetooth source configuration](docs/configuration.md#bluetooth-sources).

### Additional services

Use the Website, Currency and HP printer buttons on **Devices** to add the corresponding monitoring entries. The additional services table shows the effective intervals; external IP and weather warnings have fixed, editable rows.

- **Websites:** Enter one or more HTTP(S) URLs and select the polling interval and away delay.
- **Currencies:** Select a group of ECB reference currencies. Values represent the target currency amount per 1 EUR.
- **HP printers:** Legacy ink-level monitoring is retained for compatible printers. For new printer integrations, consider the [ioBroker.ipp adapter](https://github.com/Voodoo2man/ioBroker.ipp).
- **Weather:** Set your location in ioBroker Admin to receive UWZ warnings. Choose the polling interval and short or detailed warning text.

Existing service settings continue to work. If the **Move existing service settings** button is shown, use it to convert old entries, inspect the result and save. See [service configuration and legacy settings](docs/configuration.md#additional-services).

## Data points and Device Manager

A configured presence monitor has a `_here` flag, `_lastHere` timestamp, `_nHere` counter and `_whatHere` detection method. Group summary states include `_isHere`, `_notHere` and `_allHere`. The replacement states for external IP, currencies and legacy printer monitoring are listed in the [migration table](#migration-of-parent-states); the exact object names depend on your configuration.

Open the ioBroker Admin **Devices** page and select Radar2 to view read-only cards for configured presence and website monitors. Cards show live presence/reachability, last-seen time and detection details; disabled monitors are identified separately. Configure or delete devices in the Radar2 instance settings. Refresh the Devices page if the first scan has not yet completed.

## Troubleshooting

If device discovery or monitoring does not work, check the adapter log and System Health. Open **Diagnostics & permissions** in the running instance to check the reported status. Use a repair button only when the corresponding permission is missing; repairs require confirmation by an authenticated administrator, and no existing capabilities are overwritten.

- **Settings still show the previous version after an update:** Reload the entire Admin page to load the updated configuration components.
- **No network devices found:** Check the active network interface and scan range; without ARP, the built-in fallback may detect fewer devices. Normal IP monitoring continues if ARP fails.
- **Bluetooth not working:** Check the selected source, controller access and whether another adapter owns the BLE scanner. Prefer BLE Gateway for shared hardware.
- **Permissions missing:** Linux provides specific guided repair commands. Do not grant broad privileges to Node.js or Docker. See [permission repair instructions](docs/troubleshooting.md#diagnostics-and-permissions).

## More documentation

- [Configuration guide: discovery, Bluetooth, intervals and services](docs/configuration.md)
- [Installation and troubleshooting: Linux, Windows, macOS, Docker and ARP](docs/troubleshooting.md)
- [Migration and moving settings](docs/migration.md)
- [Development](DEVELOPMENT.md) and [validation and hardware test matrix](docs/test-matrix.md)

## Changelog

### **WORK IN PROGRESS**
- (copilot) Adapter requires node.js >= 22.22.2 now
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
- (@Speedbreaker12) Fixed hcitool controller selection on multi-controller hosts and added a warning when a BLE scan fails to start.

### 3.0.2 (2026-12-29)
- (@Voodoo2man) Simplified the adapter title and updated its description.
- (@Voodoo2man) Skipped interfaces without usable MAC addresses during automatic ARP scanning.
- (@Voodoo2man) Fixed startup migration for legacy parent states with a saved ACL from an earlier migration.

### 3.0.1 (2026-12-29)
- (@Voodoo2man) Aligned Admin component paths, translations, build and timer handling with ioBroker conventions.

### 3.0.0 (2026-12-29)
- (@Voodoo2man) **BREAKING CHANGE:** Corrected the object hierarchy. Existing references to former parent states must be updated; see the migration table. Existing leaf IDs remain unchanged.
- Requires Node.js >= 22.19.0, js-controller >= 7.2.5 and Admin >= 8.3.5.
- (@Voodoo2man) Replaced the old HTML configuration with a responsive JSONConfig interface and individual device and service settings.
- (@Voodoo2man) Improved network and Bluetooth device discovery and automatic selection between BLE Gateway and direct Bluetooth.
- (@Voodoo2man) Added Device Manager cards with live presence information.
- (@Voodoo2man) Improved network detection and System Health diagnostics, with optional DHCP discovery, safer DHCP packet handling and guided permission repair.
- (@Voodoo2man) Improved data point names and safe cleanup of removed devices.
- (@Voodoo2man) Migrated the backend to TypeScript 7 and modernized development tooling, including Node.js 22 types.

### 2.5.0 (2026-11-23)
- (GermanBluefox) BT-LE devices can be received through the ble-gateway adapter, which shares one Bluetooth stick with other adapters
- (copilot) Adapter requires node.js >= 22.19.0 now
- (copilot) Adapter requires node.js >= 22 now
- (copilot) Adapter requires admin >= 7.7.22 now

### 2.4.0 (2025-08-24)
* (Apollon77) Only execute arpscan if there are IPs configured
* (mcm1957) Adapter requires admin >= 7.6.17 now
* (mcm1957) 'debug:' logs are recorded with level 'debug' now [#391].
* (mcm1957) Several issues reported by adapter checker have been fixed.
* (mcm1957) Dependencies have been updated

Older release notes: [CHANGELOG_OLD.md](CHANGELOG_OLD.md).

## License

The MIT License (MIT)

Copyright (c) 2024-2026 iobroker-community-adapters <iobroker-community-adapters@gmx.de>  
Copyright (c) 2018-2023, frankjoke <frankjoke@hotmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
