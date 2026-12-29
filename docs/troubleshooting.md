# Radar2 installation and troubleshooting

[Back to the README](../README.md)

## System utilities

Radar2 invokes the operating system's ping utility directly for IPv4 and IPv6 presence detection and local device discovery. Neither a native Node.js raw-socket module nor the npm `ping` wrapper is required. On Debian, Ubuntu and Raspberry Pi OS, ioBroker installs `iputils-ping` and `arp-scan` as declared Linux system dependencies when its package installer is available. The latter enables on-demand IPv4 device discovery without a separate manual installation; periodic ARP configuration is unchanged. If automatic installation is unavailable, install it with your distribution's package manager (on RPM-based systems the package is generally called `iputils`). Windows and macOS include their own ping utilities and use the built-in network discovery fallback. Missing or unusable ping utilities are reported in the log and System Health when IP detection is configured. The normal ioBroker installation and upgrade paths install OS dependencies. Installing a test tarball or GitHub URL with `iob url` does not run this step in js-controller 8.0.2; use the normal release installation path to verify automatic dependency installation. If arp-scan is unavailable, the search automatically uses the built-in fallback and shows the actual scan status, including any limited range.

For the official [ioBroker Docker image](https://github.com/buanet/ioBroker.docker), add `iputils-ping arp-scan` to the space-separated `PACKAGES` environment variable in the container configuration and recreate the container if needed. Keep any existing list of packages and the persistent ioBroker volume. Ping must be executable by the ioBroker service user. MAC discovery with arp-scan additionally requires appropriate network access to the local LAN; container networking can limit this independently of ping.

If the host cannot install system dependencies automatically, install the missing utilities with its package manager. Install optional Bluetooth and capability-management tools only as needed. For example, on Debian/Ubuntu/Raspberry Pi OS:

```bash
# IPv4 MAC discovery (fallback if automatic installation failed) and file-capability management
sudo apt-get install arp-scan libcap2-bin
# Optional classic Bluetooth or legacy hcitool scanning
sudo apt-get install bluez
```

System ping does not require adding file capabilities to Node.js or to the ARP neighbor-table utility. For direct Noble BLE scanning, the required privileges and native driver setup depend on the platform and selected Noble transport; consult the [Noble documentation](https://github.com/stoprocent/noble) and the host security policy. Do not blanket-grant Linux network-administration capabilities to Node.js. Alternatively, use the BLE gateway to share a controller. The adapter does not automatically grant privileges at startup.

## Diagnostics and permissions

The instance settings use the native Admin interface, with three tabs for configured devices and additional services, network and Bluetooth, and diagnostics and permissions. Existing device lists and address formats remain compatible. In Diagnostics & permissions, the three permission categories are displayed in clearly separated rows, with a check and a repair action for each. Use **Check permission** to display the last detected permission status and **Repair … permission** only if a repair is required. The instance must be running; repair still requires explicit confirmation. If a missing permission is detected on Linux, the dialog offers a visible, copyable manual SSH repair command. It checks the system executable, directories and existing permissions before making any change. Never execute it on another host. It is not executed automatically. If the repair cannot be completed, contact your host administrator.

### Classic Bluetooth (l2ping)

For classic Bluetooth, Radar2 detects a missing socket permission from `l2ping` and reports it in the log and System Health (on Admin versions supporting adapter health). If this happens, open the Radar2 instance settings and click **Repair Bluetooth permission**. Confirm the change. The repair grants only `CAP_NET_RAW` to the root-owned system `l2ping` executable, on the host running that instance. It requires an authenticated administrator (built-in Admin or an enabled member of the administrators group), js-controller 7.2.5 or newer with authenticated Admin messaging, Linux, and an existing non-interactive sudo permission. No rights are changed during startup. The next successful Bluetooth scan verifies whether the issue is resolved. Existing file capabilities are not overwritten. If the repair is unavailable (for example on a hardened or containerized installation), ask your host administrator to check the security policy. On a suitable Linux host, the administrator can manually grant the minimum capability only after verifying the root-owned, non-writable system executable and its parent directories and confirming that the file has no existing capabilities. For example, use the actual trusted absolute system path on that host:

```bash
getcap /usr/bin/l2ping
# Only if the verified executable is here and getcap produces no output:
sudo setcap cap_net_raw=ep /usr/bin/l2ping
```

### Legacy BLE (hcitool)

When using the legacy BLE scanner (hcitool), a local privilege error is also reported in System Health as `hcitoolPermission`. In **Diagnostics & permissions**, under System permissions, select **Repair hcitool permission** and confirm. The same authenticated-admin, trusted-system-binary, existing-capabilities and non-interactive-sudo safeguards apply. The repair grants only `CAP_NET_ADMIN` and `CAP_NET_RAW` to hcitool, not to Node.js or hciconfig; no rights are changed during startup. The next positively started BLE scan verifies recovery. I/O errors or unavailable Bluetooth controllers are not treated as missing privileges. Noble and BLE gateway do not require this repair. Radar2 ends its native scans with SIGINT before stopping or restarting and no longer powers the Bluetooth controller down and up for each legacy BLE scan. Do not run independent raw-HCI scanners concurrently on the same controller. An I/O error after an interrupted scan is not a permission problem: first check for competing or stale scans. See [hcitool troubleshooting](test-matrix.md#hcitool-troubleshooting-and-safe-recovery) for the verified recovery procedure.

If a verified legacy hcitool permission error requires manual repair, use the actual trusted absolute path on the Linux host and verify it as described above:

```bash
getcap /usr/bin/hcitool
# Only if the verified executable is here and getcap produces no output:
sudo setcap cap_net_admin,cap_net_raw=ep /usr/bin/hcitool
```

Classic Bluetooth detection may require this again after a BlueZ package update; BLE gateway and IP-only detection do not require it. An update of the relevant system executable may remove its file capability; check the permission again if the scanner reports a missing privilege.

## Windows, macOS and Docker

Radar2's l2ping, legacy hcitool and arp-scan permission repairs are Linux-specific. Windows and macOS use their built-in ping utilities for IP/hostname monitoring; the Linux ARP and classic Bluetooth methods are not available. For BLE, choose a compatible BLE Gateway or, with supported hardware and drivers, use the direct Noble scanner (disable **use hcitool lescan** in Expert mode). Native BLE availability depends on the environment and has not been validated on every platform.

- **Windows:** Enable Bluetooth in Settings > Bluetooth & devices and ensure a compatible driver is installed; see [Microsoft Bluetooth settings](https://support.microsoft.com/en-us/windows/hardware/bluetooth/turn-bluetooth-on-or-off-in-windows) and the [Noble platform requirements](https://github.com/stoprocent/noble). Do not apply Linux capability commands.
- **macOS:** Enable Bluetooth in System Settings. Under Privacy & Security > Bluetooth, grant access to the application running ioBroker if macOS asks; see [Apple Privacy & Security settings](https://support.apple.com/guide/mac-help/mchl211c911f/mac). Noble may return no MAC address for a device that has not previously been connected; use IP monitoring or a compatible BLE Gateway if direct BLE discovery cannot identify it.
- **Docker:** Install only the required tools in the ioBroker container using the supported image mechanism (for the official image, see [its documentation](https://github.com/buanet/ioBroker.docker)). If a repair is required and authorized, open a terminal in the container where Radar2 runs, not on the host, and run the applicable repair command there; an existing root shell does not require sudo. Whether the container can use file capabilities, raw sockets and Bluetooth depends on its networking, device access and security policy. If the command stops or discovery still fails, consult the image documentation or host administrator; do not broaden container privileges indiscriminately. A BLE Gateway is an alternative to local Bluetooth access.

When the DHCP listener cannot bind UDP port 67 (`EADDRINUSE`, for example with another DHCP server on a Synology/Docker host), disable **Enable DHCP discovery** in Expert mode under **Network & Bluetooth** and save. Radar2 then skips opening the DHCP socket, while regular network and Bluetooth detection continue. See [passive DHCP discovery](configuration.md#passive-dhcp-discovery).

## ARP scanning

When an enabled ARP scan reports that it cannot open a capture socket, the log and System Health show a missing permission. In the Radar2 settings, under **System permissions**, select **Repair ARP scan permission** and confirm. The same safeguards as the Bluetooth repair apply; arp-scan must be built with libcap support (as available in arp-scan 1.10.0 and newer). Radar2 grants only the permitted `CAP_NET_RAW` capability to the verified system binary. This allows arp-scan itself to enable the capability only while opening sockets. No existing file capabilities are overwritten. If the repair is unavailable, the host administrator can check the permission and, when no capability was previously set, use the [upstream documented capability](https://github.com/royhills/arp-scan/blob/master/NEWS.md) only on an administrator-verified, root-owned, non-writable system executable in trusted parent directories. The path is distribution-dependent; for example:

```bash
getcap /usr/sbin/arp-scan
# Only if the verified executable is here and getcap produces no output:
sudo setcap cap_net_raw=p /usr/sbin/arp-scan
```

A successful scan returning zero devices is not a permission error. Normal IP ping continues if ARP capture lacks permission.

The default **ARP scan arguments** are `-lgq --retry=5 --timeout=400`. The retry setting limits the total attempts per host, and the timeout is the initial response timeout in milliseconds. By default, Radar2 scans distinct IPv4 interfaces with usable unicast MAC addresses, skipping MAC-less VPN tunnels such as `tailscale0`. Normal IP monitoring continues through system ping. To restrict scanning to a specific interface, append e.g. `--interface=br0` or `--interface=wlan0`; explicitly configured interfaces are honored.

If ARP scanning causes problems on a Wi-Fi network, you can optionally append `--interval=<milliseconds>` to the existing ARP scan arguments to reduce the rate at which requests are sent. Start with a small increase and check the scan duration and results. Large intervals can make scans time out: `--interval=200` takes about 51 seconds for one pass over a /24 network, before further attempts. Radar2 limits execution of the ARP command to 60 seconds. Leave the default arguments unchanged unless tuning is necessary. For more details, see the [arp-scan manual](https://manpages.debian.org/trixie/arp-scan/arp-scan.1.en.html).
