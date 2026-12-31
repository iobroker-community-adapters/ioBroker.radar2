# Older changes
## 2.4.0 (2025-08-24)
* (Apollon77) Only execute arpscan if there are IPs configured
* (mcm1957) Adapter requires admin >= 7.6.17 now
* (mcm1957) 'debug:' logs are recorded with level 'debug' now [#391].
* (mcm1957) Several issues reported by adapter checker have been fixed.
* (mcm1957) Dependencies have been updated

## 2.3.1 (2025-08-16)
* (Apollon77) Updates dependencies

## 2.3.0 (2025-05-14)
* (speebreaker12) Deprecated 'delObject' call have been replaced to meet current standards.
* (mcm1957) Adapter requires node.js 20, js-controller >= 6.0.11 and admin >= 7.4.10 now
* (mcm1957) Dependencies have been updated

## 2.2.0 (2024-04-13)
* (mcm1957) Adapter requires node.js 18 and js-controller >= 5 now
* (mcm1957) Dependencies have been updated

## 2.1.0 (2023-10-29)
* (mcm1957) Adapter has been moved to iobroker-community-adapters area
* (mcm1957) Adapter requires nodejs 16 now
* (mcm1957) Dependencies have been updated

## 2.0.8
* (ta2k) fix arp-scan detection for debian 12

## 2.0.7 (2023-01-05)
* (Apollon77) Upgrade noble

## 2.0.5 (2022-12-31)
* (Apollon77) Downgrade noble again

## 2.0.4 (2022-12-22)
* Update noble

## 1.2.5

* Updated to use the adapter for js-controller 3.0 
* Updated HP printer routine to understand some newer inkjet printers

## 1.2.0

* You may use now hcitool as only BT scanner instead of noble on linux (standatd)
* _LastHere will not be change on restart
* Standard scan cycle set to 20 seconds
* Removed the 'remove-end' field and replaced it with a debug flag

## 1.0.7

* check on linux the availability of BT-devices and if no devices are found do not run any BT scans to avoid SIGSEGV

## 1.0.3

* Added possibility to add more than one BT mac address for a device

## 1.0.2

* Corrected version which works with _lastHere and all new devices

## 1.0.0

* First public realease

[Older changelogs can be found there](CHANGELOG_OLD.md)
