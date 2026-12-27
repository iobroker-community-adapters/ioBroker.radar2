![Logo](admin/radar2.png)

# radar2 network and bluetooth availability

[![GitHub license](https://img.shields.io/github/license/iobroker-community-adapters/ioBroker.radar2)](https://github.com/iobroker-community-adapters/ioBroker.radar2/blob/master/LICENSE)
[![Downloads](https://img.shields.io/npm/dm/iobroker.radar2.svg)](https://www.npmjs.com/package/iobroker.radar2)
![GitHub repo size](https://img.shields.io/github/repo-size/iobroker-community-adapters/ioBroker.radar2)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/radar2/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)</br>
![GitHub commit activity](https://img.shields.io/github/commit-activity/m/iobroker-community-adapters/ioBroker.radar2)
![GitHub commits since latest release (by date)](https://img.shields.io/github/commits-since/iobroker-community-adapters/ioBroker.radar2/latest)
![GitHub last commit](https://img.shields.io/github/last-commit/iobroker-community-adapters/ioBroker.radar2)
![GitHub issues](https://img.shields.io/github/issues/iobroker-community-adapters/ioBroker.radar2)
</br>
**Version:** </br>
[![NPM version](http://img.shields.io/npm/v/iobroker.radar2.svg)](https://www.npmjs.com/package/iobroker.radar2)
![Current version in stable repository](https://iobroker.live/badges/radar2-stable.svg)
![Number of Installations](https://iobroker.live/badges/radar2-installed.svg)
</br>
**Tests:** </br>
[![Test and Release](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/test-and-release.yml/badge.svg)](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/test-and-release.yml)
[![CodeQL](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/codeql.yml/badge.svg)](https://github.com/iobroker-community-adapters/ioBroker.radar2/actions/workflows/codeql.yml)

<!--
## Sentry
**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.**
For more details and for information how to disable the error reporting see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.
-->

## ioBroker radar2 visibility testing for network and bluetooth devices, HP printers, UWZ-warnungs and ECB-currencies

This adapter tries to find the devices specified on the network or with bluetooth. It also shows the current external IP of the network, can read ink status of HP printers and also Weather warnings from UWZ for several european countries. It also can read daily currency exchange rates from ECB.

It works by:

* Using arp-scan and ping to lookup devices on the network with IPv4 und IPv6!
* Listening to dhcp messages which announces new devices coming to the network.
* It works on multiple interfaces which mean iof your system has Wlan and lan on different networks it can see both lans.
* Normal Bluetooth and Bluetooth LE is supported
* HP-printer ink-status
* European central bank currency exchange for Euero
* UWZ Weather warnings for the area where ioBroker is set to
* Uses arp-scan and ping on network as only expernal programs, everything else is internal to nodejs.
* The adapter works also without root rights but some configuration actions are required before installation
* Each item can now configured with individual time before it goes away or it can be disabled as well.

For existing installations, Radar2 retains ink-level monitoring for compatible HP printers. For dedicated printer monitoring across IPP-compatible brands and models, we recommend the [ioBroker.ipp adapter](https://github.com/Voodoo2man/ioBroker.ipp), which supports printer status, supplies and page counters where the printer exposes these attributes.

If you put a `-` at the end of a name the device will not be counted in the _notHere or _isHere.

If IP-address starts with 'http' radar2 will interpret it as an URL/web address and tries to read a page from the server, this can be used to test availability of web servers (like for example http://iobroker.net). In case of https it can happen that the server is not accessible if he does not have updated security keys!

To use UWZ you need to have your location configured in ioBroker.Admin!
If the value of max messages is >0 the each warning will be written in a separate state, otherwisde they will be combined.
You can also set if you want to use long warning text but all info is available in short one as well.

European Central Bank currencies can be seen here: `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml` 

### Bluetooth usage

There are two different types of BT devices: BT-LE (V 4.x+) and normal BT (V<=3.x). The adapter has two different scan functions for each of the different device types.

 1) for BT-LE: Noble (Nodejs modile) and 'hcitool lescan' command
 2) for normal BT: BT scan (Nodejs module) and 'l2ping' command

Each BT device can use only one of the two methods of the same time.

Noble and BT scan are modules which are compiled on adapter installation with npm and the should work on linux and also most windows setups. 
Hcitool and l2ping are installed with the bluetooth tools in the setup script and available only for linux..

In the Adapter-config BT-LE macs schould be identified with a '!' before the mac-address to avoid scanning them with normal BT scans like l2ping.
Usually Noble is a bit better than hcitool lescan identifying devices but it generates also more errors and might not install on all systems.
Likewise l2ping is better finding normal BT devices but is not available on other platforms than linux.
Therefore you can configure the usage separately in adapter config.

Alternatively BT-LE devices can be received through the [ble-gateway](https://github.com/ioBroker/ioBroker.ble-gateway) adapter: it owns the Bluetooth stick and shares it with other adapters (e.g. ble, wattcycle), so radar2 does not need a stick of its own. Enter its instance (e.g. `ble-gateway.0`) as *BLE gateway instance*; Noble and hcitool are not used then. Normal BT devices are still found with l2ping.

If you use multiple BT devices you can specify the device number in config, the defailt is '-1' which uses the first available. A list of all available devices can be seen on linux with `lescan dev`.
In de same adapter you can use only one device, if you want to scan multiple devices you need to use differennt adapter(s or instances).

## Installation

Radar2 uses the operating system's ping utility for IP presence detection (IPv4 and IPv6); no native Node.js raw-socket module is required. On Debian, Ubuntu and Raspberry Pi OS, ioBroker can install `iputils-ping` as a system dependency. If automatic installation is unavailable, install it with your distribution's package manager (on RPM-based systems the package is generally called `iputils`). Windows and macOS include their own ping utilities. Missing or unusable ping utilities are reported in the log and System Health when IP detection is configured.

For the official [ioBroker Docker image](https://github.com/buanet/ioBroker.docker), add `iputils-ping` to the space-separated `PACKAGES` environment variable in the container configuration and recreate the container if needed. Keep any existing list of packages and the persistent ioBroker volume. Ping must be executable by the ioBroker service user. MAC discovery with arp-scan additionally requires appropriate network access to the local LAN; container networking can limit this independently of ping.

Before installing the adapter into ioBroker you need to install on linux `arp-scan` and `libcap2-bin` and some drivers which you can do by running below commands.
On Debian (Raspi-Stretch, Ubuntu, ...) it looks like:
```
sudo apt-get install -y coreutils libcap2-bin arp-scan bluetooth bluez libbluetooth-dev libudev-dev net-tools
```
and below need to be run whenever you or the system updates nodejs, or any of the apps installed above!
```
sudo setcap cap_net_admin,cap_net_raw,cap_net_bind_service=+eip $(eval readlink -f `which node`)
sudo setcap cap_net_admin,cap_net_raw,cap_net_bind_service=+eip $(eval readlink -f `which arp`)

```

If first line installs everything but `readlink` or `hcitools` cannot be found a path is missing most probably, try to search for the path with `sudo find / -name readlink` (in my case it was `/usr/bin`) which was not included in $PATH! Edit then `.bashrc` and add a line with `export PATH=$PATH:/usr/bin`!

For classic Bluetooth, Radar2 detects a missing socket permission from `l2ping` and reports it in the log and System Health (on Admin versions supporting adapter health). If this happens, open the Radar2 instance settings and click **Repair Bluetooth permission**. Confirm the change. The repair grants only `CAP_NET_RAW` to the root-owned system `l2ping` executable, on the host running that instance. It requires the authenticated built-in Admin user, js-controller 7.2.5 or newer with authenticated Admin messaging, Linux, and an existing non-interactive sudo permission. No rights are changed during startup. The next successful Bluetooth scan verifies whether the issue is resolved. Existing file capabilities are not overwritten. If the repair is unavailable (for example on a hardened or containerized installation), ask your host administrator to check the security policy. On a suitable Linux host, the administrator can manually grant the minimum capability if the file has no existing capabilities:

```bash
getcap "$(readlink -f "$(command -v l2ping)")"
sudo setcap cap_net_raw=ep "$(readlink -f "$(command -v l2ping)")"
```

When using the legacy BLE scanner (hcitool), a local privilege error is also reported in System Health as `hcitoolPermission`. In **System permissions**, select **Repair hcitool permission** and confirm. The same authenticated-admin, trusted-system-binary, existing-capabilities and non-interactive-sudo safeguards apply. The repair grants only `CAP_NET_ADMIN` and `CAP_NET_RAW` to hcitool, not to Node.js or hciconfig; no rights are changed during startup. The next positively started BLE scan verifies recovery. I/O errors or unavailable Bluetooth controllers are not treated as missing privileges. Noble and BLE gateway do not require this repair. Radar2 ends its native scans with SIGINT before stopping or restarting and no longer powers the Bluetooth controller down and up for each legacy BLE scan. Do not run independent raw-HCI scanners concurrently on the same controller. An I/O error after an interrupted scan is not a permission problem: first check for competing or stale scans. See [hcitool troubleshooting](docs/test-matrix.md#hcitool-troubleshooting-and-safe-recovery) for the verified recovery procedure.

Classic Bluetooth detection may require this again after a BlueZ package update; BLE gateway and IP-only detection do not require it. If you update node or other system tools the relevant permissions above may need to be restored.

On Windows (and maybe osx) there is no arp-scan which means that only ping will be used but no IP-mac addresses can be scanned!

On Osx also bluetooth may not work at all!

After installation setup adapter config, you can remove the demo line items.

### Special information for arp-scan:

When an enabled ARP scan reports that it cannot open a capture socket, the log and System Health show a missing permission. In the Radar2 settings, under **System permissions**, select **Repair ARP scan permission** and confirm. The same safeguards as the Bluetooth repair apply; arp-scan must be built with libcap support (as available in arp-scan 1.10.0 and newer). Radar2 grants only the permitted `CAP_NET_RAW` capability to the verified system binary. This allows arp-scan itself to enable the capability only while opening sockets. No existing file capabilities are overwritten. If the repair is unavailable, the host administrator can check the permission and, when no capability was previously set, use the [upstream documented command](https://github.com/royhills/arp-scan/blob/master/NEWS.md):

```bash
getcap "$(readlink -f "$(command -v arp-scan)")"
sudo setcap cap_net_raw+p "$(readlink -f "$(command -v arp-scan)")"
```

A successful scan returning zero devices is not a permission error. Normal IP ping continues if ARP capture lacks permission.

There is a standard command line `-lgq --retry=5 --timeout=400` defined which would scan on all IPv4 interfaces all 254 addresses if it won't answer within 400ms it would retry 5 times!
If you need to scan s specific interface only you can add for example ` --interface=br0` but normally bridge interfaces are used now rightfully, but still in docker environments iot might be necessary.The repeat=5 can be changed to 6 or 7 for better detection, above 7 I did not find improvement! The same is with the timeout, above 500 I could not find any improvement. 

### Tip for those moving from radar to radar2-adapter or from machine one to another machine

* If you move radar adapters you can easily copy whole device list or settings by
* - Go in admin to objects and enable expert mode
* - Look for an object tree which is called `system.adapter.radar.0` (where `0` is the instance, if you had multiple instgances select the right one)
* - On the very right of this line is a buttom with a pencil, click on it
* - On the window you get select NATIVE
* - you should see then the config fields, select the content of the 'devices' field and copy it to the clipboard
* - do the same on destination machine selecting `system.adapter.radar2.0` in Admin/objects and go here also to NATIVE.
* - Delete the text in the 'devices' field and past in the old ones from clipboard
* - save the changes

This methodology of moving settings is working also between systems but may not work if other adapter has different structure. The device list is the same for radar and radar2, the only difference is that in radar2 you can have multiple ip addresses/entry separated by ','.

## Important/Wichtig

* The adapter requires Node.js >= 22.19.0, js-controller >= 6.0.11 and Admin >= 7.7.22.
* Adapter may not be available to use bluetooth and arp-scan on osx, only ping ror ip which cannot detect IP mac adresses!
* Adapter may have problems with bluetooth on windows as well, also arp-scan is not available on windows, will use only ping then which cannot detect IP mac adresses!.

## Differences to radar-Adapter

Radar2 sets devices which are seen immediately when they become visible, for new ip's even before the scan starts again.
Radar2 uses nodejs-libraries to find bluetooth devices but it can run now also in user space from iobroker and does not need to get root access (see below installation requirements).
You can configure more than one IP (now IPv4 AND IPv6) address or host address (not URL's) in same line which allows you to ping on multiple ways to devices.
`arp-scan` is used to look for mac adresses, it will run (if not specified differently in it's command line) on all network interfaces which has external IPv4, so it will not detect devices based on mac addresses on IPv6, but it will now detect devices on wireless and fixed networks at the same time!

Availability of devices is handled differently. Each device will get a `_lasthere` state updated with current date & time whenever it is seen. At the end of each scan the adapter check all lasthere entries if they are older than the current time - the configured minutes of absence. Devecies which never have been here will also not have a `_lasthere` state! 

Web URL's can better manage now https servers.
The mac address vendor resolution is now done internally and not via the web. Only on adapter start file lib/vendor.json is loaded, if this file gets older than 31 days then a new version is downloaded from web - ONLY at adapter start!

The bluetooth part have been updated in a way that you can define the bluetooth device to be used (0,1, ... default: -1=first). In this way you can use multiple BT sticks to run multiple adapters like BLE and radar2 on the same device (bluetooth LE drivers for one device cannot be accessed by multiple programs at the same time).

If ip addresses or bluetooth devices  are found which you did not specify in your device list they will be shown in unknown IP and BT lists and a state will be generated for each of them. In this way you can identify people loggingh into your network or ned devices which can be integrated.
If you do not want to get them listed as unknown put them into the respective known IP/BT lists in adapter config.

Also new is that intervals for HP-Printer, ECB-, UWZ- and normal scans can be defined separately.

## Breaking change: migration of states with child objects (next release)

**Before upgrading, create an ioBroker backup and review scripts, aliases, visualization widgets, scenes, history settings and other integrations that reference the old parent states.** A state must be a leaf in the ioBroker object tree. Radar2 formerly stored both a value and children at the same object ID. The next release converts those parent objects into channels at the **same object IDs**, retaining the existing child IDs. The values previously stored directly at the parent IDs are now available at the following states. Direct reads and subscriptions to the former parent states **must be adapted**.

| Former value-bearing state (example instance 0) | State to use after upgrading |
| --- | --- |
| `radar2.0.MyPhone` | `radar2.0.MyPhone._here` (already existed; identical presence flag) |
| `radar2.0._ExternalNetwork` | `radar2.0._ExternalNetwork.ip` |
| `radar2.0._uIPs` | `radar2.0._uIPs.list` |
| `radar2.0._uBTs` | `radar2.0._uBTs.list` |
| `radar2.0.ECB-Rates` | `radar2.0.ECB-Rates.date` |
| `radar2.0.HP-Printer` | `radar2.0.HP-Printer.lastUpdate` |
| `radar2.0.HP-Printer.ink` | `radar2.0.HP-Printer.ink.summary` |

The actual device names depend on your configured device list. The existing `_lastHere`, `_here`, `_nHere`, `_whatHere`, `lastChanged`, individual unknown-IP/Bluetooth entries, currency and cartridge-state IDs, as well as `_allHere`, `_isHere`, `_notHere`, `_nHere` and weather-warning states, remain unchanged. The payload formats also remain unchanged. For example, replace `getState('radar2.0.MyPhone')` with `getState('radar2.0.MyPhone._here')` and update any subscriptions to the old value-bearing parent.

On startup, Radar2 migrates recognized legacy parent objects in place, initializes a missing replacement state from the former value, and keeps any already existing replacement state and custom settings. Missing custom settings are copied only where permissions allow; conflicts are logged and the previous settings and value remain in the channel's native migration record. The channel's object permissions are limited to the intersection of its former object and state permissions to protect that record. A newly created replacement state inherits the former ACL; existing replacement-state permissions are never broadened. Migration is restart-safe and never recursively deletes a device or child object. Unrecognized or protected legacy objects and conflicting replacement objects are left for manual review; the affected scan category or device is skipped if its hierarchy cannot be prepared. Historical records stored by logging adapters under the former IDs are **not relocated** automatically. Scripts, aliases, VIS projects, scenes and history queries are **not rewritten** automatically. Check these references and logging settings before and after the upgrade, and update them yourself where necessary. When a device is removed from the saved configuration, Radar2 removes its recognized adapter-owned states and channels at the next startup. Disabled, temporarily unreachable and still-configured devices are retained. The adapter does not recursively remove unknown, manually maintained, protected or conflicting objects; these may leave a channel for manual review. Historical records and external references are not rewritten; check System Health for missing references after removing a device. Existing personalized object names are preserved, while former automatic IDs-as-names are replaced with meaningful names.

## Development

The Node.js adapter backend is written in TypeScript. Run `npm ci`, `npm run build`, `npm run check`, `npm run lint` and `npm test` locally. Use `npm run test:integration` for tests in an isolated ioBroker controller. A build creates JavaScript in `build/`, which is used by ioBroker at runtime. Use `npm pack` after a successful build to generate a test installation archive. Real Bluetooth, printer and LAN tests require compatible hardware and a suitable test network. See the [validation and hardware test matrix](docs/test-matrix.md) for the development candidate, including the verified permission repair, restart behavior and remaining test coverage.


## Changelog
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
- (Voodoo2man) **BREAKING CHANGE:** Corrected the object hierarchy: former parent states are now channels, with their values moved to child states. References to the former parent states in scripts, aliases, VIS, scenes and history configurations must be updated; see the migration table above. Existing leaf IDs remain unchanged.
- (Voodoo2man) Migrated the adapter backend to TypeScript and gave the data points meaningful localized names while preserving personalized names.
- (Voodoo2man) Preserved existing child values, settings and legacy migration information, and safely removed adapter-owned objects of devices deleted from the configuration.
- (Voodoo2man) Added System Health findings and administrator-triggered repairs for missing classic Bluetooth, legacy hcitool BLE and ARP scan socket permissions.
- (Voodoo2man) Replaced the outdated native ping dependency with system ping and added diagnostics for missing or unusable ping utilities, including Docker setup guidance.
- (Voodoo2man) Made network discovery more robust with bounded requests and non-overlapping scans, and updated vulnerable dependencies.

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

### 2.3.1 (2025-08-16)
* (Apollon77) Updates dependencies

### 2.3.0 (2025-05-14)
* (speebreaker12) Deprecated 'delObject' call have been replaced to meet current standards.
* (mcm1957) Adapter requires node.js 20, js-controller >= 6.0.11 and admin >= 7.4.10 now
* (mcm1957) Dependencies have been updated

### 2.2.0 (2024-04-13)
* (mcm1957) Adapter requires node.js 18 and js-controller >= 5 now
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
