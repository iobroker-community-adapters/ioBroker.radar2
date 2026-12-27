# Validation of the TypeScript migration and network/Bluetooth changes

## Scope and environment

The results below are from practical testing on 26–27 December 2026 of the development builds for [PR #570](https://github.com/iobroker-community-adapters/ioBroker.radar2/pull/570). The test builds retain package version `2.5.0`; they are not the published 2.5.0 release. The latest tested package containing the hcitool permission and lifecycle fixes has SHA-256 `8c8fe681bb2024c983d90d536bbe27816580a35a30017079fc40b960137f3796`. Earlier rows refer to earlier development builds where appropriate.

- Raspberry Pi, Linux aarch64, Node.js 24.24.0, js-controller 8.0.2, Admin 8.4.4. The Bluetooth test controller was the onboard BCM4345C0 (`hci0`), kernel 6.18.65+rpt-rpi-v8, BlueZ 5.82.
- BLE gateway 0.5.0 development build and Easee 4.2.1 development build were used for the shared-controller scenario.
- Local automated validation: Node.js 22.23.2 on macOS, 50 unit and 49 package tests passed on the physically tested development candidate; the controller startup and migration integration tests (2) also passed on js-controller 8.0.3-alpha.5 before the final additional hcitool error-string case. TypeScript, build and lint completed with no errors; existing JSDoc warnings remain. All 28 files in the TGZ were compared with the source/build files used for packaging.
- After merging upstream master `86a0cfa593b4910ab3a65b173ae54c9024fcf8bf` and adding a regression test for a device restored during cleanup, the merged candidate passed 51 unit, 49 package and 2 real isolated controller integration tests on the new minimum js-controller 7.2.5. Build and type checking passed, lint had no errors, and the production dependency audit reported zero vulnerabilities. The merged candidate uses the updated upstream dependency set; physical hardware results above refer to the tested development TGZ, not a new hardware test of the merged candidate.
- The existing PR CI had passed with its configured Linux, Windows and macOS matrix; the later local changes must still pass CI after the PR is updated. CI is not evidence that real Bluetooth hardware was tested on those platforms.

## Practical test results

| Scenario | Result and verification |
| --- | --- |
| Upgrade an existing installation | Passed: two existing configured smartphones migrated to channel parents with leaf presence states; detection continued after upgrade. Direct references to former parent states need manual adaptation (see README migration table). |
| IPv4 presence / MAC discovery | Passed with ARP scanning enabled and with the system-ping fallback; an actual smartphone's presence changed when WLAN was disabled and restored. |
| DNS hostname | Passed: a dual-stack hostname was detected over IP even though the IPv6 address did not answer ICMP and IPv4 did. An invalid configured test hostname was not reported present. A changing DNS record without saving/restarting has not been separately tested. |
| IPv6 presence | Passed: an explicitly configured reachable IPv6 address was detected without a configured MAC or Bluetooth address. |
| Classic Bluetooth (l2ping) | Passed: configured smartphone detected; a missing socket permission was reproduced under the ioBroker service account and the targeted permission repair was exercised. |
| Direct BLE (Noble) | Passed: a configured BLE device was detected with the gateway stopped and Noble selected. |
| Direct BLE (hcitool lescan) | Passed: scanning as the ioBroker service account detected the same BLE device after the required capabilities were granted. Radar2 updated presence and consecutive detections across scan cycles. |
| hcitool permission repair | Passed on the latest TGZ: the file capabilities were removed while Radar2 was stopped on the test host; the adapter logged the missing permission, and the admin-confirmed repair restored the necessary capabilities. After a repeat of that workflow, presence recovered without a manual HCI reset. No capabilities on Node.js or other executables were changed by this repair. |
| hcitool restart | Passed: stopping/restarting Radar2 and starting it again resulted in a new detection and updated last-seen timestamp without resetting the controller. An old stale scan needed one-time cleanup before the first successful run of the new version (see below). |
| BLE gateway | Passed: BLE presence detection via the gateway while the Easee test instance was connected using the same gateway. Direct HCI/Noble scanning was not run concurrently on that controller during this test. |
| Remove a configured device | Passed: obsolete adapter-owned device entries were removed; removal and preservation boundaries are also covered by unit and real controller tests. |
| External network IP | Passed: external IP was retrieved; subsequent logs showed the unchanged value was recognized. |
| Website availability | Passed with a configured URL. |
| HP printer ink | Passed on an existing HP printer. Consider the dedicated IPP adapter when configuring new printer monitoring. |
| ECB exchange rates | Passed. |
| UWZ | Passed for a valid ioBroker geographical configuration: the area lookup succeeded and the service returned “No warnings”. A missing/invalid location was correctly warned about before configuration. No real active severe-weather warning was observed in this test. |

## hcitool troubleshooting and safe recovery

The actual failure that drove the change was `Set scan parameters failed: Operation not permitted` when running hcitool as the ioBroker service user. The same BLE device was visible from a privileged test scan. The tested targeted file capability is `cap_net_admin,cap_net_raw=ep` on the trusted, root-owned system hcitool executable. This is separate from l2ping's `cap_net_raw=ep` and arp-scan's permitted-only `cap_net_raw=p`. The adapter must never change these at startup or overwrite existing capabilities. Use the respective administrator-confirmed repair in System permissions when a corresponding observed permission failure occurs.

`Set scan parameters failed: Input/output error` is a different failure. In this test, it continued immediately after a previously interrupted scan, even with correct capabilities. Stopping all test scanners and clearing the stale legacy scan once restored scanning. Do not interpret I/O errors or a busy controller as permissions failures. On a shared Bluetooth controller, stopping scans or power cycling the controller can disrupt other adapters. First stop the relevant scanner and check whether another application is using Bluetooth. Prefer the BLE gateway when adapters must share a controller.

The development version now sends SIGINT to a native scan child, waits for its exit and consumes its final output, with bounded escalation if a child does not stop. It no longer cycles the entire controller at startup or before every hcitool scan. A crash or forced process kill can still leave a stale HCI scan; do not promise recovery from arbitrary controller state. On an **exclusively owned test controller**, with Radar2 and all other scanners stopped, the test operator cleared the prior LE scan using `hcitool -i hci0 cmd 0x08 0x000c 00 00` and restarted Radar2. This was a targeted, one-time diagnostic, not part of normal setup or automatic repair; the correct controller must be selected by the operator. Subsequent restart and permission-repair tests needed no such command.

For developers, test both a missing permission and a repaired scan, not merely a successful capability-setting command. Inspect `_lastHere` and `_nHere`, not just the previous `_here` flag. Allow the configured scan duration and absence delay to elapse. A positively started empty scan is enough to verify the hcitool permission; it is not evidence that a specific device is reachable. The System Health finding should clear only after verification, not when the command is merely requested. The missing-permission warning was observed and detection recovered in the final test; the separate Admin Health screen after recovery was not captured.

## Outstanding validation before a stable release

- Recheck the final merged/pushed candidate on the declared runtime and CI matrix, including a released js-controller version. Test an entirely fresh physical installation; the automated startup test used an isolated controller and the Raspberry Pi test was an upgrade.
- Test real-world Docker bridge/host-network configurations, Windows/macOS hardware where supported, multi-interface/DHCP behavior, other Bluetooth controller types, hardened host/sudo policy and package-update recovery. Some network and migration edge cases already have automated coverage, but these environments were not all hardware-tested.
- Verify a real active UWZ warning when available. Run broader community testing as a prerelease before stable publication because the state-to-channel conversion is a breaking change.

Do not include real device names, network addresses, MAC addresses, credentials or private logs in public test reports. Use a disposable test instance and a backup before testing migration, permission changes or removal of devices.
