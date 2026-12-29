/**
 *      iobroker radar2 Adapter
 *      (c) 2016- <frankjoke@hotmail.com>
 *      MIT License
 *      v 1.5.0 May 2020
 */
/*jslint node: true, bitwise: true, sub:true */

'use strict';

import A = require('./fjadapter-core');
import { setTimeout as delay } from 'node:timers/promises';
import { Network, Bluetooth, checkSystemPing } from './myNetworks';
import { scanLocalNetwork, arpScanFailureReason } from './localNetworkDiscovery';
import { ObjectHierarchy, FIXED_PARENTS, deviceParents } from './objectHierarchy';
import { cleanupRemovedDevices } from './deviceCleanup';
import { listBluetoothControllers } from './bluetoothControllers';
import { isLongWeatherWarning } from './weatherWarningConfig';
import { explicitStandardAwaySeconds } from './standardAwayDelay';
import { inkIntervalGroups, legacyInkInterval } from './printerIntervals';
import { explicitServiceInterval, serviceIntervalGroups } from './servicePollIntervals';
import { recordWebsiteCheck, websitePresence, type WebsitePollingEvidence } from './websitePolling';
import { resolveBluetoothGateway, isAutomaticBluetooth, hasLocalHciController } from './bluetoothConfig';
import { configuredServiceRows, migrateLegacyServices } from './serviceConfig';
import { detectionMethods, RadarDeviceManagement, type PresenceDevice } from './deviceManager';
import {
    DeviceDiscovery,
    mayReadDiscovery,
    isAdminMessageSender,
    discoveryPrincipal,
    inventoryOnlyObservation,
    explicitArpArguments,
    DiscoveryScanLock,
    isDiscoveryKind,
    discoveryStatusText,
} from './deviceDiscovery';
import { BleGatewayClient } from './lib/ble-gateway-client';
import {
    mayRepairBluetooth,
    repairL2pingPermission,
    repairArpScanPermission,
    repairHcitoolPermission,
} from './bluetoothPermission';
interface XmlParser {
    parseString(body: string, callback: (error: Error | null, result: unknown) => void): void;
}
const xml2js = require('xml2js') as {
    Parser: new (options: {
        explicitArray: boolean;
        trim: boolean;
        tagNameProcessors: Array<(value: string) => string>;
        valueProcessors: Array<(value: string) => string | number>;
    }) => XmlParser;
};

type DeviceType = '' | 'IP' | 'BT' | 'URL' | 'ECB' | 'printer';
interface RadarDevice {
    name: string;
    id: string;
    enabled: number;
    inkIntervalMinutes?: unknown;
    pollIntervalMinutes?: unknown;
    type: DeviceType;
    ip?: string[];
    macs?: string | string[];
    bluetooth: string[];
    rip?: string[];
    hasMAC?: string[];
    ipVendor?: string | null;
    btVendor?: string | null;
    ipHere?: Date | 0;
    btHere?: Date | 0;
    lasthere?: Date;
    anwesend?: boolean;
    countHere?: number;
}
interface IpObservation {
    ipAddress?: string;
    macAddress?: string;
    hostName?: string;
    hosts?: string[];
    type?: string;
    by: string;
    macVendor?: string | null;
    getMacVendor?: string | null;
}
interface BluetoothObservation {
    address: string;
    btName?: string;
    btVendor?: string | null;
    rssi?: number;
    by: string;
}
interface EcbData {
    Envelope: {
        Cube: { Cube?: { $: { time: string }; Cube: Array<{ $: { currency: string; rate: string | number } }> } };
    };
}
interface ConsumableInfo {
    ConsumableTypeEnum: string;
    ConsumableStation: string | number;
    ConsumableLabelCode: string;
    Installation?: { Date?: string };
    ConsumablePercentageLevelRemaining: string | number;
    ConsumableIcon: { Shape: string; FillColor: { Blue: number; Green: number; Red: number } };
    ConsumableSelectibilityNumber: string | number;
}
interface PrinterData {
    ConsumableConfigDyn?: { ConsumableInfo: ConsumableInfo[] };
    ConsumableInfo?: ConsumableInfo[];
}
interface WeatherData {
    results?: {
        payload: {
            translationsLongText: { DE: string };
            translationsShortText: { DE: string };
            longText: string;
            shortText: string;
            levelName: string;
        };
    }[];
}
const scanList: Record<string, RadarDevice> = {},
    ipList: Record<string, RadarDevice> = {},
    macList: Record<string, RadarDevice> = {},
    btList: Record<string, RadarDevice> = {},
    scansBTs: Record<string, RadarDevice> = {},
    network = new Network(),
    bluetooth = new Bluetooth();
let scanDelay = 30 * 1000, // in ms = 30 sec
    printerDelay = 100,
    delayAway = 10,
    arpcmd = '',
    doArp: boolean | string = false,
    doUwz: string | number | null = null,
    suBt = false,
    suIp = true,
    ukBt: Record<string, BluetoothObservation> = {},
    ukIp: Record<string, IpObservation> = {},
    knownIPs: string[] = [],
    knownBTs: string[] = [],
    wlast: string | null = null,
    lang = '',
    numuwz = 0,
    delayuwz = 0,
    longuwz = false,
    btid = 0,
    scanBt = false;
const devices: RadarDevice[] = [];
const websiteEvidence = new Map<RadarDevice, WebsitePollingEvidence>();
const websiteInterval = (item: RadarDevice): number | undefined =>
    explicitServiceInterval('URL', item.pollIntervalMinutes) ??
    explicitServiceInterval('URL', A.C.websiteIntervalMinutes);

const isTesting = !!process.env.DEBUG?.startsWith('testing:');
let hierarchyReady = false;
const discovery = new DeviceDiscovery();
const scanLock = new DiscoveryScanLock();
let stopTemporaryGateway: (() => Promise<void>) | undefined;
const lastDiscoveryScan = { network: 0, bluetooth: 0 };
const lastDiscoveryStatus = { network: '', bluetooth: '' };
let lastDiscoveryAdd = 0;
let emptyGateway = '';
let automaticBluetoothUnavailable = false;
let discoveryOnly = false;
let connectionWithoutDhcp: ReturnType<typeof A.makeState> | undefined;
let explicitDiscovery = false;
let discoveryArpArgs = '';
let discoveryArpUnavailable = 'ARP unavailable/disabled';
const blockedParents = new Set<string>();
const pendingObservations = new Set<Promise<void>>();
let repairingSystemPermission = false;
let pingHealthCheck: Promise<number[]> | undefined;

// Read the actual sender's configuration on each fallback request; no cached
// authorization can outlive a change to the Admin authentication settings.
async function adminInstance(from: string): Promise<ioBroker.InstanceObject | null> {
    if (!isAdminMessageSender(from)) {
        return null;
    }
    const object = await A.adapter.getForeignObjectAsync(from).catch(() => null);
    return object?.type === 'instance' ? object : null;
}

async function mayReadAdminDiscovery(
    message: { from: string; user?: string; message?: unknown },
    repair = false,
): Promise<boolean> {
    if (!isAdminMessageSender(message.from)) {
        return false;
    }
    const instance = repair || message.user === undefined ? await adminInstance(message.from) : null;
    const principal = discoveryPrincipal(message, instance);
    if (!principal) {
        return false;
    }
    const authorize = (user?: ioBroker.UserObject | null, group?: ioBroker.GroupObject | null): boolean =>
        repair
            ? mayRepairBluetooth({ ...message, message: message.message }, instance, user, group)
            : mayReadDiscovery(message, instance, user, group);
    if (principal === 'system.user.admin') {
        return authorize();
    }
    const [user, group] = await Promise.all([
        A.adapter.getForeignObjectAsync(principal).catch(() => null),
        A.adapter.getForeignObjectAsync('system.group.administrator').catch(() => null),
    ]);
    return authorize(user?.type === 'user' ? user : null, group?.type === 'group' ? group : null);
}

async function unavailablePingFamilies(): Promise<number[]> {
    if (!pingHealthCheck) {
        const families = new Set<4 | 6>();
        for (const device of devices) {
            if (!device.enabled || (device.type !== 'IP' && device.type !== 'BT')) {
                continue;
            }
            if (device.type === 'IP' || device.hasMAC?.length || device.rip?.length) {
                for (const ip of device.rip?.length ? device.rip : ['127.0.0.1']) {
                    const family = Network.isIP(ip);
                    if (family === 4 || family === 6) {
                        families.add(family);
                    }
                }
            }
        }
        pingHealthCheck = Promise.all([...families].map(async family => ((await checkSystemPing(family)) ? 0 : family)))
            .then(results => results.filter(Boolean))
            .finally(() => {
                pingHealthCheck = undefined;
            });
    }
    return pingHealthCheck;
}

function observe(task: Promise<void>): void {
    // ARP and Bluetooth events are asynchronous even though their emitter has finished.
    const pending = task.catch(error => {
        if (!A.signal.aborted) {
            A.Wf('Device observation failed: %O', error);
        }
    });
    pendingObservations.add(pending);
    void pending.then(() => pendingObservations.delete(pending));
}

A.init(
    module,
    {
        name: 'radar2',
        onUnload: async how => {
            hierarchyReady = false;
            // Stop accepting observations before closing the resources. Cleanup both
            // independently, even if one of them raises an exception.
            const results = await Promise.allSettled([
                Promise.resolve().then(() => network.stop()),
                Promise.resolve().then(() => bluetooth.stop()),
                Promise.resolve().then(async () => {
                    // Wait for a possible startup write before clearing the connection indicator.
                    // makeState refuses writes after lifecycle abort; this is the final shutdown update.
                    if (connectionWithoutDhcp && (await connectionWithoutDhcp)?.val === true) {
                        await A.setState('info.connection', false, true);
                    }
                }),
                Promise.resolve().then(() =>
                    stopTemporaryGateway ? Promise.race([stopTemporaryGateway(), A.wait(1000)]) : undefined,
                ),
            ]);
            for (const result of results) {
                if (result.status === 'rejected') {
                    A.Wf('Resource cleanup failed: %O', result.reason);
                }
            }
            return A.If('Unload adapter now with %s', how);
        },
        onMessage: async message => {
            if (message.command.startsWith('dm:') || !message.callback || A.signal.aborted) {
                return;
            }
            let result: ioBroker.MessagePayload;
            if (message.command === 'getHealth') {
                const findings = bluetooth.l2pingPermissionMissing
                    ? [
                          {
                              check: 'l2pingPermission',
                              severity: 'warning',
                              title: { en: 'Bluetooth permission missing', de: 'Bluetooth-Berechtigung fehlt' },
                              message: {
                                  en: 'Classic Bluetooth scans cannot open a socket. Open Radar2 settings to repair the permission.',
                                  de: 'Klassische Bluetooth-Scans können keinen Socket öffnen. Reparatur in den Radar2-Einstellungen.',
                              },
                              link: `#tab-instances/config/system.adapter.${A.adapter.namespace}`,
                          },
                      ]
                    : [];
                if (network.arpScanPermissionMissing) {
                    findings.push({
                        check: 'arpScanPermission',
                        severity: 'warning',
                        title: { en: 'ARP scan permission missing', de: 'ARP-Scan-Berechtigung fehlt' },
                        message: {
                            en: 'ARP discovery cannot open a capture socket. Open Radar2 settings to repair the permission.',
                            de: 'Der ARP-Scan kann keinen Capture-Socket öffnen. Reparatur in den Radar2-Einstellungen.',
                        },
                        link: `#tab-instances/config/system.adapter.${A.adapter.namespace}`,
                    });
                }
                if (bluetooth.hcitoolPermissionMissing) {
                    findings.push({
                        check: 'hcitoolPermission',
                        severity: 'warning',
                        title: { en: 'hcitool BLE permission missing', de: 'hcitool-BLE-Berechtigung fehlt' },
                        message: {
                            en: 'Legacy BLE scanning cannot use hcitool. Open Radar2 settings to repair the permission.',
                            de: 'Der klassische BLE-Scan kann hcitool nicht verwenden. Reparatur in den Radar2-Einstellungen.',
                        },
                        link: `#tab-instances/config/system.adapter.${A.adapter.namespace}`,
                    });
                }
                const missing = await unavailablePingFamilies();
                if (missing.length) {
                    const versions = missing.map(family => `IPv${family}`).join(', ');
                    findings.push({
                        check: 'systemPingUnavailable',
                        severity: 'warning',
                        title: { en: 'System ping unavailable', de: 'System-Ping nicht verfügbar' },
                        message: {
                            en: `Local ${versions} ping failed. Check the ping utility and permissions on this host. Debian/Ubuntu: iputils-ping; Docker: PACKAGES=iputils-ping.`,
                            de: `Lokaler ${versions}-Ping fehlgeschlagen. Ping-Programm und Berechtigungen prüfen. Debian/Ubuntu: iputils-ping; Docker: PACKAGES=iputils-ping.`,
                        },
                        link: `#tab-instances/config/system.adapter.${A.adapter.namespace}`,
                    });
                }
                result = findings;
            } else if (
                ['repairL2pingPermission', 'repairArpScanPermission', 'repairHcitoolPermission'].includes(
                    message.command,
                )
            ) {
                const arp = message.command === 'repairArpScanPermission';
                const hci = message.command === 'repairHcitoolPermission';
                const missing = () =>
                    arp
                        ? network.arpScanPermissionMissing
                        : hci
                          ? bluetooth.hcitoolPermissionMissing
                          : bluetooth.l2pingPermissionMissing;
                const repair = arp ? repairArpScanPermission : hci ? repairHcitoolPermission : repairL2pingPermission;
                const program = arp ? 'ARP scan' : hci ? 'hcitool' : 'Bluetooth';
                if (
                    repairingSystemPermission ||
                    !missing() ||
                    !(await mayReadAdminDiscovery(message, true)) ||
                    repairingSystemPermission ||
                    !missing() ||
                    A.signal.aborted
                ) {
                    result = { status: 'denied', error: 'denied' };
                } else {
                    repairingSystemPermission = true;
                    try {
                        await repair(A.signal);
                        result = { status: 'ok', result: 'ok' };
                    } catch (error) {
                        A.W(
                            `${program} permission repair failed: ${error instanceof Error ? error.message : String(error)}`,
                        );
                        result = { status: 'failed', error: 'failed' };
                    } finally {
                        repairingSystemPermission = false;
                    }
                }
            } else if (message.command === 'getBluetoothControllers') {
                result = (await mayReadAdminDiscovery(message))
                    ? await listBluetoothControllers()
                    : { status: 'unavailable', ids: [] };
            } else if (message.command === 'getDiscoveredDevices') {
                if (await mayReadAdminDiscovery(message)) {
                    await discovery.enrichNetworkNames(A.signal);
                    result = discovery.options();
                } else {
                    result = [];
                }
            } else if (message.command === 'refreshDiscoveredDevices') {
                result =
                    (await mayReadAdminDiscovery(message)) && isDiscoveryKind(message.message)
                        ? await refreshDiscovery(message.message)
                        : { error: 'denied' };
            } else if (message.command === 'addSelectedDiscovery') {
                result =
                    (await mayReadAdminDiscovery(message)) && isDiscoveryKind(message.message)
                        ? {
                              native: {
                                  [message.message === 'network' ? '_addNetwork' : '_addBluetooth']: (lastDiscoveryAdd =
                                      Math.max(lastDiscoveryAdd + 1, Date.now())),
                              },
                          }
                        : { error: 'denied' };
            } else if (message.command === 'migrateLegacyServices') {
                const migrated = (await mayReadAdminDiscovery(message)) ? migrateLegacyServices(message.message) : null;
                result = migrated ? { native: migrated } : { error: 'invalid' };
            } else if (message.command === 'getBluetoothPermissionStatus') {
                result = {
                    missing: bluetooth.l2pingPermissionMissing,
                    platform: process.platform,
                    result: bluetooth.l2pingPermissionMissing ? 'missing' : 'ok',
                };
            } else if (message.command === 'getArpScanPermissionStatus') {
                result = {
                    missing: network.arpScanPermissionMissing,
                    platform: process.platform,
                    result: network.arpScanPermissionMissing ? 'missing' : 'ok',
                };
            } else if (message.command === 'getHcitoolPermissionStatus') {
                result = {
                    missing: bluetooth.hcitoolPermissionMissing,
                    platform: process.platform,
                    result: bluetooth.hcitoolPermissionMissing ? 'missing' : 'ok',
                };
            } else {
                return;
            }
            if (!A.signal.aborted) {
                A.adapter.sendTo(message.from, message.command, result, message.callback);
            }
        },
        // async objChange(id, obj) {
        //     A.Df("Should change obj %s to %O", id, obj);
        // },
    },
    main,
);

async function xmlParseString<T>(body: string): Promise<T | null> {
    try {
        const parser = new xml2js.Parser({
            explicitArray: false,
            trim: true,
            tagNameProcessors: [
                item => {
                    const parts = item.split(':');
                    return parts.length === 2 ? parts[1] : parts[0];
                },
            ],
            //                attrNameProcessors: [tagnames],  // can but not must be same as tagNameProcessor
            valueProcessors: [
                str => (!isNaN(Number(str)) ? (Number(str) % 1 === 0 ? parseInt(str) : parseFloat(str)) : str),
            ],
        });
        return await new Promise<T>((resolve, reject) =>
            parser.parseString(body, (error, result) => (error ? reject(error) : resolve(result as T))),
        );
    } catch (e) {
        A.Df('ParseXML-Error: %O', e);
        return null;
    }
}

async function scanExtIP() {
    A.signal.throwIfAborted();
    const oldip = await Network.getExtIP();
    A.signal.throwIfAborted();
    const existing = await A.myGetState('_ExternalNetwork.ip');
    try {
        const state = existing?.val;
        const time = Date.now();
        if (oldip !== '' && state !== oldip) {
            A.I(`New external IP address ${oldip}`, oldip);
            await A.makeState('_ExternalNetwork.lastChanged', A.dateTime(new Date(time)), true);
        } else if (oldip === '') {
            await A.makeState('_ExternalNetwork.lastChanged', A.W(`Not connected to external network!`, 0), true);
        } else {
            A.D(`Same external IP address ${oldip}`);
        }
        await A.makeState('_ExternalNetwork.ip', oldip, true);
        //                .then(() => A.makeState('ExternalNetwork.status', ++sameip));
    } catch (err) {
        A.If('scanExtIP error: %O', err);
    }
    return null;
}

async function scanECBs(currencies: readonly RadarDevice[]) {
    for (const item of currencies) {
        if (A.signal.aborted) {
            return;
        }
        if (item.type === 'ECB' && !!item.enabled) {
            try {
                const idn = `${item.id}.`;
                //    A.I(`ScanECB: ${item.id}`);
                const body = await A.get<string>('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', 2);
                const ecb = body && (await xmlParseString<EcbData>(body));
                if (ecb && ecb.Envelope.Cube.Cube) {
                    await A.makeState(`${idn}date`, ecb.Envelope.Cube.Cube.$.time, true);
                    for (const cur of ecb.Envelope.Cube.Cube.Cube) {
                        const ccur = cur.$.currency;
                        const rate = parseFloat(String(cur.$.rate));
                        if (!item.ip?.includes(ccur)) {
                            continue;
                        }
                        await A.makeState(idn + ccur, rate, { ack: true, define: true });
                    }
                }
            } catch (e) {
                A.Wf('Error on accessing ECB data:', e);
            }
        }
    }
    return A.wait(1);
}

/** Explicit website cadence records completed HTTP evidence independently of the global scan.
 * State writes remain in the serialized presence summary; no competing writer. */
async function scanWebsite(item: RadarDevice): Promise<void> {
    let lastSuccess: number | undefined;
    for (const url of item.ip || []) {
        A.signal.throwIfAborted();
        await A.wait(10);
        A.signal.throwIfAborted();
        await A.get(url.trim(), { method: 'HEAD' }).then(
            () => {
                if (!A.signal.aborted) {
                    lastSuccess = Date.now();
                }
            },
            () => null,
        );
    }
    A.signal.throwIfAborted();
    websiteEvidence.set(
        item,
        recordWebsiteCheck(websiteEvidence.get(item), lastSuccess !== undefined, lastSuccess ?? Date.now()),
    );
}

async function scanHPs(printers: readonly RadarDevice[]) {
    for (const pitem of printers) {
        if (A.signal.aborted) {
            return;
        }
        if (pitem && pitem.type === 'printer' && !!pitem.enabled) {
            try {
                const idn = `${pitem.id}.`;
                const below10: string[] = [];
                const body = await A.get<string>(`http://${pitem.ip?.[0]}/DevMgmt/ConsumableConfigDyn.xml`, 2);
                const result = body && (await xmlParseString<PrinterData>(body.trim()));
                if (!result) {
                    return null;
                }
                for (const item of result.ConsumableConfigDyn?.ConsumableInfo || result.ConsumableInfo || []) {
                    if (item.ConsumableTypeEnum === 'ink' || item.ConsumableTypeEnum === 'inkCartridge') {
                        const p = `P${item.ConsumableStation}`,
                            lc = item.ConsumableLabelCode,
                            idnc = `${idn}ink.${lc}`,
                            d = item.Installation ? item.Installation.Date : null,
                            l = parseInt(String(item.ConsumablePercentageLevelRemaining)),
                            ci = item.ConsumableIcon,
                            s = ci.Shape,
                            fc = ci.FillColor,
                            n = item.ConsumableSelectibilityNumber;
                        const rgbValue = fc.Blue | (fc.Green << 8) | (fc.Red << 16);
                        const rgb = `#${(0x1000000 + rgbValue).toString(16).slice(1)}`;
                        const ss = `${l}%, ${p}=${lc}, ${d ? `${d},` : ''}  ${n}, ${rgb}, ${s}`;
                        if (l <= 10) {
                            below10.push(lc);
                        }
                        //                A.I(`printer ${idn} = ${below10}`);
                        await A.makeState(idnc, ss, true);
                        await A.wait(1);
                    }
                }
                await A.makeState(`${idn}ink.summary`, below10.length > 0 ? below10.join(', ') : 'All >10%', true);
                await A.makeState(`${idn}lastUpdate`, A.dateTime(new Date()), true);
            } catch {
                A.Wf("Had error when reaching printer '%s'. Check link address!", pitem.id);
            }
        }
    }
    return A.wait(1);
}

/// @name getUWZ
/// @return Promise
///
async function getUWZ() {
    if (A.signal.aborted) {
        return;
    }
    try {
        const data = await A.get<WeatherData>(
            `http://feed.alertspro.meteogroup.com/AlertsPro/AlertsProPollService.php?method=getWarning&language=de&areaID=${doUwz}`,
            2,
        );
        const wr = data && data.results;
        if (!wr) {
            throw new Error(`UWZ data err: ${A.O(data)}`);
        }
        const w = wr.map(
            i =>
                (lang === 'de'
                    ? longuwz
                        ? i.payload.translationsLongText.DE
                        : i.payload.translationsShortText.DE
                    : longuwz
                      ? i.payload.longText
                      : i.payload.shortText) + (longuwz ? `: ${i.payload.levelName}` : ''),
        );
        let wt = w.join(numuwz < 0 ? '<br>\n' : '\n');
        wt = wt === '' ? 'No warnings' : wt;
        if (wt !== wlast) {
            wlast = wt;
            A.I(`UWZ found the following (changed) warnings: ${wt}`);
            if (numuwz > 0) {
                for (let x = 0; x < Math.min(numuwz, w.length); x++) {
                    await A.makeState(`_UWZ${x}`, w[x], true);
                }

                for (let n = w.length; n < numuwz; n++) {
                    await A.makeState(`_UWZ${n}`, '', true);
                }
            } else {
                await A.makeState('_UWZ', wlast, true);
            }
        }
    } catch (e) {
        A.W(`Error in getUWZ: ${A.O(e)}`);
    }
    return A.wait(1);
}

/// @name setItem
/// Process any scanlist item after lasthere for ipHere or btHere was set to new Date
///
/// @param {item from scanList} item - scanlist entry which found to be here.
async function setItem(item: RadarDevice) {
    if (A.signal.aborted || !item.enabled) {
        return;
    }
    const wasanw = !!item.anwesend;
    let lasthere = item.lasthere;
    let anw = true;
    const nDel = item.enabled < 0 ? delayAway : item.enabled;
    const idn = item.id;
    const whathere = `${item.ipHere ? 'IP' : ''}${item.btHere ? (item.ipHere ? '+BT' : 'BT') : ''}`;
    const here =
        item.ipHere && item.btHere
            ? item.btHere > item.ipHere
                ? item.btHere
                : item.ipHere
            : item.ipHere || item.btHere;
    if (here) {
        item.lasthere = here;
        //        A.I(A.F('item:',item.id,', anw:',anw, ', bht', item.btHere, ', iph: ',item.ipHere,', itemlh:', item.lasthere));
    } else {
        let n = Date.now();
        if (!lasthere) {
            lasthere = item.lasthere = new Date(n - nDel * 1001 * 60);
        }

        n -= lasthere.getTime();
        //                    A.I(A.F('item ',item.name, item.lasthere, d));
        if (n > nDel * 1000 * 60) {
            anw = false;
        }
    }
    //    if (!item.lasthere)
    //        item.lasthere = new Date(Date.now() - (delayAway * 1000 * 60 * 10));
    //    A.I(A.F('item:',item.id,', anw:',anw, ', bht', item.btHere, ', iph: ',item.ipHere,', anwesend', item.anwesend, ', lasthere: ',lasthere, ', itemlh:', item.lasthere));
    if (item.anwesend !== anw || anw !== wasanw || lasthere !== item.lasthere) {
        item.anwesend = anw;
        //        A.I(A.F('lasthere:',item.lasthere, ' locDate:', A.dateTime(item.lasthere),' anwesend:', anw, ' iphere: ',!!item.ipHere, ' bthere:',!!item.btHere))
        await A.makeState(`${idn}._lastHere`, A.dateTime(item.lasthere), true);
        //        A.makeState(idn + '.lasthere', item.lasthere)
        await A.makeState(`${item.id}._here`, !!anw, true);
        await A.makeState(`${item.id}._whatHere`, whathere, true);
        //            .then(() => A.makeState(idn + '.here', (item.ipHere ? 'IP ' : '') + (item.btHere ? 'BT' : '')))
        //            .then(() => item.hasIP ? A.makeState(idn + '.ipHere', !!item.ipHere) : false)
        //            .then(() => item.hasBT ? A.makeState(idn + '.btHere', !!item.btHere) : false);
    }
}

/// @name foundIpMac
///
///
/// @param {object} what - object with one or more of {ipAddress, macAddress, by, ... }
/// @returns {void} -
async function foundIpMac(what: IpObservation) {
    if (A.signal.aborted) {
        return;
    }
    discovery.network(what);
    if (inventoryOnlyObservation('network', what.by, discoveryOnly, explicitDiscovery)) {
        return;
    }
    let found = false;
    const ip = what.ipAddress && Network.isIP(what.ipAddress) && what.ipAddress.trim().toLowerCase();
    const mac = what.macAddress && Network.isMac(what.macAddress) && what.macAddress.trim().toLowerCase();

    //    if (what.macAddress === 'dc:53:60:e6:e8:94')
    //        debugger;
    if (ip) {
        what.ipAddress = ip;
        const item = ipList[ip];
        if (item) {
            found = true;
            if (knownIPs.indexOf(ip) < 0) {
                knownIPs.push(ip);
            }
            if (!item.ipHere) {
                item.ipHere = new Date();
                await setItem(item);
            }
        } else {
            await network.dnsReverse(ip).then(
                names => (what.hosts = names),
                () => null,
            );
            if (!A.signal.aborted) {
                discovery.network(what);
            }
        }
    }

    //    A.Df(`foundIpMac: %s, %s, %j`, ip, mac, found ? ipList[ip] : what);
    if (A.signal.aborted) {
        return;
    }
    if (mac) {
        const item = macList[mac];
        what.getMacVendor = Network.getMacV(mac);
        if (ip) {
            discovery.network(what);
            network.combine(mac, ip, [...(what.hosts || []), ...((what.hostName && [what.hostName]) || [])]);
        }
        //        A.Df('found mac %s of %O: %O', mac, what, item);
        if (item) {
            found = true;
            if (knownIPs.indexOf(mac) < 0) {
                knownIPs.push(mac);
            }

            if (ip && knownIPs.indexOf(ip)) {
                knownIPs.push(mac);
                network.combine(mac, ip);
            }
            if (!item.ipHere) {
                item.ipHere = new Date();
                await setItem(item);
            }
        }
    }
    if (!found) {
        if (ip && knownIPs.indexOf(ip) < 0 && mac && knownIPs.indexOf(mac) < 0) {
            ukIp[ip] = what;
        }
    }
}
/// @name foundBt
///
///
/// @param {object} what - object with one or more of {address, by, ... }
async function foundBt(what: BluetoothObservation) {
    if (A.signal.aborted) {
        return;
    }
    discovery.bluetooth(what);
    if (inventoryOnlyObservation('bluetooth', what.by, discoveryOnly, explicitDiscovery)) {
        return;
    }
    const mac = what.address.toLowerCase().trim(),
        item = btList[mac];
    A.Df('-BtFound %s with %j', (item && item.id) || 'unknown', what); // REM
    if (item) {
        if (!item.btHere) {
            item.btHere = new Date();
            await setItem(item);
        }
    } else {
        what.btVendor = Network.getMacV(mac);
        if (knownBTs.indexOf(mac) < 0) {
            ukBt[mac] = what;
        }
        //        A.D(A.F('bt notf', what));
    }
}

/** Serialize explicit discovery with normal polling; no second active scanner. */
async function scanAll(): Promise<void> {
    await scanLock.periodic(runScanAll);
}

/**
 * One short gateway subscription for an empty instance; never open a competing local HCI scanner.
 *
 * @param gateway
 */
async function discoverViaGateway(gateway: string): Promise<string> {
    const adapter = A.adapter;
    const client = new BleGatewayClient(adapter, gateway);
    const message = (obj: ioBroker.Message): void => {
        client.handleMessage(obj);
    };
    const state = (id: string, value: ioBroker.State | null | undefined): void => {
        client.handleStateChange(id, value);
    };
    adapter.on('message', message);
    adapter.on('stateChange', state);
    let cleanupTask: Promise<void> | undefined;
    const cleanup = (): Promise<void> => {
        if (!cleanupTask) {
            adapter.removeListener('message', message);
            adapter.removeListener('stateChange', state);
            // Remove the exact subscription synchronously before closing this temporary client.
            // This idle-only client owns no permanent subscriptions or GATT connections.
            cleanupTask = client.unsubscribe('radar2-discovery').finally(() => client.destroy());
        }
        return cleanupTask;
    };
    stopTemporaryGateway = cleanup;
    try {
        await client.subscribe(
            'radar2-discovery',
            {},
            packet => {
                if (!A.signal.aborted) {
                    discovery.bluetooth({ address: packet.address, btName: packet.localName, by: 'gateway' });
                }
            },
            500,
        );
        if (!client.isGatewayAlive()) {
            return 'BLE Gateway unavailable';
        }
        await delay(15_000, undefined, { signal: A.signal });
        return 'BLE Gateway scan requested';
    } finally {
        try {
            await cleanup();
        } finally {
            if (stopTemporaryGateway === cleanup) {
                stopTemporaryGateway = undefined;
            }
        }
    }
}

async function refreshDiscovery(kind: 'network' | 'bluetooth'): Promise<ioBroker.MessagePayload> {
    if (!hierarchyReady || A.signal.aborted) {
        return { error: 'notReady' };
    }
    const response = async (status: string): Promise<ioBroker.MessagePayload> => {
        if (kind === 'network') {
            await discovery.enrichNetworkNames(A.signal);
        }
        if (A.signal.aborted) {
            return { error: 'notReady' };
        }
        const results = discovery.results(kind);
        const capital = kind === 'network' ? 'Network' : 'Bluetooth';
        return {
            native: {
                [`_discovered${capital}`]: results,
                [`_discovery${capital}Status`]: `${results.length} · ${discoveryStatusText(status, String(A.C.lang || 'en'))}`,
            },
        };
    };
    // Existing scan results are still selectable while a periodic scan is running.
    if (scanLock.active) {
        return response('busy (refresh after scan)');
    }
    if (Date.now() - lastDiscoveryScan[kind] < 30_000) {
        return response(['cached (30-second cooldown)', lastDiscoveryStatus[kind]].filter(Boolean).join(' · '));
    }
    lastDiscoveryScan[kind] = Date.now();
    const status: string[] = [];
    const task = scanLock.start(async () => {
        explicitDiscovery = true;
        try {
            const jobs: Promise<void>[] = [];
            if (kind === 'network') {
                let fallback = !discoveryArpArgs;
                if (discoveryArpArgs) {
                    try {
                        await network.arpScan(discoveryArpArgs);
                        fallback = network.arpScanPermissionMissing;
                        status.push(fallback ? 'ARP permission missing' : 'ARP scan completed');
                    } catch {
                        fallback = true;
                        status.push('ARP failed');
                    }
                }
                if (fallback && !A.signal.aborted) {
                    if (process.platform === 'linux' && !discoveryArpArgs) {
                        status.push(discoveryArpUnavailable);
                    }
                    try {
                        const result = await scanLocalNetwork(A.signal);
                        for (const observation of result.observations) {
                            discovery.network(observation);
                        }
                        status.push(result.status);
                    } catch {
                        if (!A.signal.aborted) {
                            status.push('Local network search failed');
                        }
                    }
                }
            } else {
                if (emptyGateway) {
                    jobs.push(
                        discoverViaGateway(emptyGateway)
                            .then(value => {
                                status.push(value);
                            })
                            .catch(() => {
                                status.push('BLE Gateway failed');
                            }),
                    );
                } else if (bluetooth.gateway) {
                    status.push(
                        bluetooth.gatewayAlive ? 'BLE Gateway (cached observations)' : 'BLE Gateway unavailable',
                    );
                } else if (!automaticBluetoothUnavailable && (scanBt || bluetooth.hasNoble)) {
                    const previous = bluetooth.scanTime;
                    bluetooth.scanTime = Math.min(previous, 20_000);
                    jobs.push(
                        bluetooth
                            .startScan([])
                            .then(() => {
                                status.push(
                                    bluetooth.hcitoolPermissionMissing
                                        ? 'BLE permission missing'
                                        : 'BLE scan requested',
                                );
                            })
                            .catch(() => {
                                status.push('BLE failed');
                            })
                            .finally(() => {
                                bluetooth.scanTime = previous;
                            }),
                    );
                } else {
                    status.push('BLE unavailable');
                }
            }
            await Promise.all(jobs);
        } finally {
            explicitDiscovery = false;
        }
    });
    await task;
    lastDiscoveryStatus[kind] = status.join(' · ');
    return response(lastDiscoveryStatus[kind]);
}

async function runScanAll() {
    A.signal.throwIfAborted();
    function makeId(str: string, name?: string | string[]) {
        if (name && Array.isArray(name)) {
            name = name[0];
        }
        str = name ? `${name}_${str}` : str;
        return str.replace(/[\][* ,;'"`<>\\?.]/g, '-');
    }

    //    A.D(`New scan stated now.`);
    const whoHere: string[] = [];
    const allHere: string[] = [];
    const notHere: string[] = [];

    const prom: Promise<unknown>[] = [];
    const btl = scanBt && A.ownKeys(btList).length;
    //    prom.push(btl ? bluetooth.startNoble(scanDelay * 0.8).catch(e => A.W(`noble error: ${A.O(e)}`)) : A.wait(1));
    prom.push(
        btl
            ? bluetooth
                  .startScan(A.ownKeys(scansBTs).filter(mac => !!scansBTs[mac].enabled))
                  .catch(e => A.W(`bl scan error: ${A.O(e)}`))
            : A.wait(1),
    );
    prom.push(
        A.wait(1).then(async () => {
            for (const item of Object.values(scanList)) {
                if (item.type === 'URL' && item.enabled && websiteInterval(item) === undefined) {
                    for (const url of item.ip || []) {
                        if (A.signal.aborted) {
                            return;
                        }
                        await A.wait(10);
                        A.signal.throwIfAborted();
                        await A.get(url.trim(), {
                            method: 'HEAD',
                        }).then(
                            () => {
                                if (A.signal.aborted) {
                                    return;
                                }
                                item.ipHere = new Date();
                                return setItem(item);
                            },
                            () => null,
                        );
                    }
                }
            }
            return true;
        }),
    );
    //    prom.push(A.seriesInOI(scanList, item => item.type === 'URL' ? A.get(item.ip.trim()).then(() => setItem(item, (item.ipHere = new Date()))).catch(e => e) : A.resolve(), 1));
    if (A.ownKeys(macList).length + A.ownKeys(ipList).length) {
        prom.push(
            A.wait(1).then(async () => {
                A.signal.throwIfAborted();
                if (doArp) {
                    await network.arpScan(arpcmd).catch(error => {
                        if (!A.signal.aborted) {
                            A.Wf('ARP discovery failed; continuing with IP ping: %s', arpScanFailureReason(error));
                            A.Df('ARP discovery error details: %O', error);
                        }
                    });
                } else {
                    await A.wait(1);
                }

                for (const it of Object.values(scanList)) {
                    if (A.signal.aborted) {
                        return;
                    }
                    if (!it.btHere && !it.ipHere && it.rip && it.rip.length > 0) {
                        //                        A.Df('check unreached %s: %O', it.name, it);
                        const x = await network.ping(it.rip);
                        if (x) {
                            for (const i of x) {
                                await foundIpMac({
                                    ipAddress: i,
                                    by: 'ping',
                                });
                            }
                        }
                    }
                }
            }),
        );
    }
    /*             (doArp ? network.arpScan(arpcmd) : A.wait(1))
                .then(() => {
                    return A.seriesInOI(scanList, it => {
                        if (!it.btHere && !it.ipHere && it.rip && it.rip.length > 0) {
                            //                        A.Df('check unreached %s: %O', it.name, it);
                            return A.wait(0).then(() => network.ping(it.rip)).then(x => x ? x.forEach(i => foundIpMac({
                                ipAddress: i,
                                by: 'ping'
                            })) : null).catch(e => A.W(`ping error: ${A.O(e)}`));
                        }
                        return Promise.resolve();
                    }, 1);
                }).catch(e => A.W(`ping error: ${A.O(e)}`)));
     */
    const results = await Promise.allSettled(prom);
    A.signal.throwIfAborted();
    for (const result of results) {
        if (result.status === 'rejected') {
            A.Wf('Network scan task failed: %O', result.reason);
        }
    }
    // Drain observations launched by this scan rather than racing the presence summary against them.
    await Promise.allSettled([...pendingObservations]);
    A.signal.throwIfAborted();

    for (const item of Object.values(scanList)) {
        A.signal.throwIfAborted();
        //            A.D(`Promise all  returned ${res}  ${res}:${A.O(res)}`);
        if (item.type !== 'IP' && item.type !== 'BT' && item.type !== 'URL') {
            continue;
        }
        if (!item.enabled) {
            continue;
        }
        const nDel = item.enabled < 0 ? delayAway : item.enabled;

        const d = new Date(),
            n = d.getTime();
        if (item.type === 'URL' && websiteInterval(item) !== undefined) {
            const evidence = websiteEvidence.get(item);
            item.anwesend = websitePresence(evidence, n, nDel);
            if (evidence?.lastSuccessMs !== undefined && item.lasthere?.getTime() !== evidence.lastSuccessMs) {
                item.lasthere = new Date(evidence.lastSuccessMs);
                await A.makeState(`${item.id}._lastHere`, A.dateTime(item.lasthere), true);
                if (item.anwesend) {
                    await A.makeState(`${item.id}._whatHere`, 'IP', true);
                }
            }
        } else {
            if (!item.lasthere) {
                item.lasthere = new Date(n - nDel * 1001 * 60);
            }
            if (n - item.lasthere.getTime() > nDel * 1000 * 60) {
                item.anwesend = false;
            }
        }
        if (item.anwesend) {
            allHere.push(item.id);
            if (item.name === item.id) {
                whoHere.push(item.id);
            }
        } else if (item.name === item.id) {
            notHere.push(item.id);
        }

        //            A.I(A.F('item:',item.id,',  anwesend', item.anwesend, ', here: ',item.here, ', dd: ',dd, ', itemlh:', item.lasthere));
        await A.makeState(`${item.id}._here`, !!item.anwesend, true);
        if (!item.anwesend) {
            item.countHere = 0;
        } else {
            item.countHere = (item.countHere || 0) + 1;
        }
        await A.makeState(`${item.id}._nHere`, item.countHere, true);
        if (!item.anwesend) {
            await A.makeState(`${item.id}._whatHere`, '', true);
        }
        await A.wait(1);
    }
    //            let wh = whoHere.join(', ');
    //            if (oldWhoHere !== wh) {
    //                oldWhoHere = wh;
    //                A.I(`ScanAll: From all ${allhere.length} devices dedected ${countHere} are whoHere: ${wh}`);
    //            }
    await A.makeState('_nHere', whoHere.length, true);
    const allHereText = allHere.join(', ');
    const notHereText = notHere.join(', ');
    const whoHereText = whoHere.join(', ');
    A.D(`radar2 found here (${allHereText})`);
    A.D(`and who here (${whoHereText})`);
    A.D(`and not here (${notHereText})`);
    await A.makeState('_allHere', allHereText, true);
    await A.makeState('_notHere', notHereText, true);
    await A.makeState('_isHere', whoHereText, true);
    const ubt = A.ownKeysSorted(ukBt);
    const uip = A.ownKeysSorted(ukIp);
    A.Df("radar2 found uBT's: %O", ubt);
    A.Df("radar2 found uIP's: %O", uip);
    if (!blockedParents.has('_uBTs') && suBt) {
        for (const mac of ubt) {
            await A.makeState(`_uBTs.${makeId(mac, ukBt[mac].btName)}`, A.f(ukBt[mac]), true);
        }
    }
    ukBt = {};
    if (!blockedParents.has('_uBTs')) {
        await A.makeState('_uBTs.list', JSON.stringify(ubt), true);
    }

    if (!blockedParents.has('_uIPs') && suIp) {
        for (const ip of uip) {
            await A.makeState(`_uIPs.${makeId(ip, ukIp[ip].hosts)}`, A.f(ukIp[ip]), true);
        }
    }
    if (!blockedParents.has('_uIPs')) {
        await A.makeState('_uIPs.list', A.O(A.ownKeysSorted(ukIp)), true);
    }
    ukIp = {};

    for (const item in scanList) {
        scanList[item].ipHere = scanList[item].btHere = 0;
    }
}

/*
process.on('SIGINT', () => {
    A.W('SIGINT signal received.');
    A.wait(1000).then(() => {
            A.stop(true);
            network.stop();
            bluetooth.stop();
        })
        .then(() => A.wait(2000))
        .then(() => process.exit(0));
});

*/

async function testLinux(name: string) {
    const res = await A.isLinuxApp(name).catch(() => false);
    return res ? res : false;
}

/* process.on('uncaughtException', function(error) {
    errorManagement.handler.handleError(error);
    if(!errorManagement.handler.isTrustedError(error))
    process.exit(1)
   });

 */
process.on('uncaughtException', err => {
    A.W(`Uncaught Exception: ${err.message}`);
});

process.on('unhandledRejection', (reason, promise) => {
    A.Wf('Unhandled rejection at %O, reason: %O', promise, reason);
});

async function main(adapter: ioBroker.Adapter) {
    hierarchyReady = false;
    websiteEvidence.clear();
    const presenceDevices: PresenceDevice[] = [];
    let firstScanComplete = false;
    const scanPresence = async () => {
        await scanAll();
        A.signal.throwIfAborted();
        firstScanComplete = true;
    };
    // Persisted presence may still reflect the previous run until the first scan has updated it.
    new RadarDeviceManagement(adapter, () =>
        firstScanComplete && hierarchyReady && !A.signal.aborted ? presenceDevices : [],
    );
    blockedParents.clear();
    // Migration must finish before discovery can write observations. Never connect to a different namespace.
    const hierarchy = new ObjectHierarchy(adapter, A.signal);
    await hierarchy.repairExisting();
    A.signal.throwIfAborted();
    for (const plan of FIXED_PARENTS) {
        A.signal.throwIfAborted();
        if (plan.id !== '_ExternalNetwork' || Number(A.C.external) > 0) {
            try {
                await hierarchy.ensureParent(plan);
            } catch (error) {
                blockedParents.add(plan.id);
                A.W(`Cannot migrate ${plan.id}; skipping this category without deleting existing data: ${A.O(error)}`);
            }
        }
    }

    A.signal.throwIfAborted();
    if (isTesting) {
        A.I('adapter in testing mode, no noble and DHCP!');
    }

    network.on('error', (error: unknown) => A.W(`Network listener error: ${A.O(error)}`));
    network.on('request', (items: IpObservation) => {
        if (!hierarchyReady || A.signal.aborted) {
            return;
        }
        items.macVendor = Network.getMacV(items.macAddress || '');
        delete items.type;
        items.by = 'dhcp';
        observe(foundIpMac(items));
        A.Df(
            'found item %s by dhcp: %s, %s, %s',
            items.hostName,
            items.ipAddress,
            items.macAddress,
            Network.getMacV(items.macAddress || ''),
        );
    });

    network.on('arp-scan', (found: string[]) => {
        if (hierarchyReady && !A.signal.aborted) {
            observe(foundIpMac({ ipAddress: found[0], macAddress: found[1], by: 'arp' }));
        }
    });

    network.on('listenState', (listen: boolean) => {
        if (!A.signal.aborted) {
            void A.makeState('info.connection', !!listen, true).catch(A.pE);
        }
    });
    bluetooth.on('found', (what: BluetoothObservation) => {
        if (hierarchyReady && !A.signal.aborted) {
            observe(foundBt(what));
        }
    });

    /*     A.unload = async (how) => {
            await network.stop().catch(A.nop);
            await bluetooth.stop().catch(A.nop);
            return A.If("Unload adapter now with %s", how);
        };
     */
    /*
    A.unload = () => {
        network.stop();
        bluetooth.stop();
    };
*/

    //    Network.updateMacdb()
    //    A.wait(1)
    //    await Network.updateMacdb();

    if (A.C.debug) {
        A.debug = A.C.debug;
    }

    const configuredDevices = configuredServiceRows(A.C);
    await cleanupRemovedDevices(adapter, A.C, A.signal);
    if (!configuredDevices) {
        A.W('Invalid service configuration; retaining existing objects and using configured legacy devices only.');
    }
    const effectiveDevices = configuredDevices || configuredServiceRows({ devices: A.C.devices }) || [];
    discoveryOnly = !effectiveDevices.length;
    if (discoveryOnly) {
        A.I('No monitored devices configured; waiting for an explicit discovery request.');
    }

    const requestedAutomatic = !isTesting && isAutomaticBluetooth(A.C.bluetoothMethod);
    btid =
        requestedAutomatic && (A.C.btadapterid === undefined || A.C.btadapterid === null || A.C.btadapterid === '')
            ? -1
            : Number(A.C.btadapterid);
    if (isNaN(btid) && requestedAutomatic) {
        btid = -1;
    }
    if (isNaN(btid)) {
        A.W(`BT interface number not defined in config, will use '0'`);
        btid = 0;
    }

    scanDelay = A.toInteger(A.C.scandelay);
    scanDelay = 1000 * (scanDelay < 15 ? 15 : scanDelay);

    A.signal.throwIfAborted();
    const gatewayPlan = isTesting
        ? { automatic: false, gateway: '', bleEnabled: true }
        : await resolveBluetoothGateway(A.C, adapter.host || '', async () => {
              const result = await adapter.getObjectViewAsync('system', 'instance', {
                  startkey: 'system.adapter.ble-gateway.',
                  endkey: 'system.adapter.ble-gateway.\u9999',
              });
              if (!result || !Array.isArray(result.rows)) {
                  throw new Error('Cannot read BLE Gateway instances');
              }
              return result.rows.map(row => ({ ...row.value, _id: row.id }));
          });
    A.signal.throwIfAborted();
    automaticBluetoothUnavailable = !gatewayPlan.bleEnabled;
    if (automaticBluetoothUnavailable) {
        A.W(
            'Automatic BLE Gateway lookup failed; local BLE scanning is suspended to avoid conflicting controller ownership.',
        );
    }
    const configuredGateway = gatewayPlan.gateway;
    let doHci = A.C.hcionly || isTesting;
    if (gatewayPlan.automatic) {
        if (!configuredGateway && gatewayPlan.bleEnabled) {
            // Prefer a usable existing hcitool controller, otherwise use the existing Noble path.
            const devices = (await testLinux('hcitool')) ? await A.exec('hcitool dev').catch(() => '') : '';
            doHci = hasLocalHciController(devices);
        }
        A.I(
            `Automatic Bluetooth: ${configuredGateway || (gatewayPlan.bleEnabled ? (doHci ? 'local hcitool' : 'local Noble') : 'BLE suspended')}`,
        );
    }
    emptyGateway = discoveryOnly ? configuredGateway : '';
    if (!emptyGateway) {
        await bluetooth.init({
            btid: btid,
            scanTime: Math.floor(scanDelay * 0.85),
            doHci,
            bleEnabled: gatewayPlan.bleEnabled,
            doL2p: A.C.l2ponly,
            gateway: configuredGateway,
        });
    }
    //    bluetooth.on('stateChange', (what) => A.D(`Noble state changed: ${what}`));
    A.signal.throwIfAborted();
    const dhcpDisabled = A.C.dhcpEnabled === false;
    if (dhcpDisabled) {
        A.I('Passive DHCP discovery disabled by configuration.');
    }
    await network.init(!isTesting && !discoveryOnly, A.C.dhcpEnabled);
    A.signal.throwIfAborted();

    function updatedelaway(delayAway: number) {
        delayAway = delayAway < 1 ? 1 : delayAway;
        if (Math.floor((scanDelay * 2) / 1000 / 60) > delayAway) {
            delayAway = Math.ceil((scanDelay * 2.5) / 1000 / 60);
        }
        return delayAway;
    }

    const standardAwaySeconds = explicitStandardAwaySeconds(A.C.delayawaySeconds);
    delayAway =
        standardAwaySeconds === undefined ? updatedelaway(A.toInteger(A.C.delayaway)) : standardAwaySeconds / 60;

    A.D(`radar2 set to flag items away if they are not seen for ${delayAway} minutes`);

    if (!A.C.printerdelay || parseInt(String(A.C.printerdelay)) < 100) {
        A.C.printerdelay = 100;
    }
    printerDelay = legacyInkInterval(A.C.printerdelay);

    if (A.C.knownBTs) {
        knownBTs =
            typeof A.C.knownBTs === 'string'
                ? A.C.knownBTs
                      .toLowerCase()
                      .replace(/['[\]\s]/g, '')
                      .split(',')
                : A.C.knownBTs;
    }
    A.D(`use known BT list: ${A.O(knownBTs)}`);

    if (A.C.knownIPs) {
        knownIPs = typeof A.C.knownIPs === 'string' ? A.C.knownIPs.replace(/['[\]\s]/g, '').split(',') : A.C.knownIPs;
    }
    A.D(`use known IP list: ${A.O(knownIPs)}`);

    if (!A.C.knownIPs || !A.C.knownIPs.length) {
        arpcmd = '';
    } else {
        arpcmd =
            A.C.arp_scan_cmd && A.C.arp_scan_cmd.length > 0
                ? A.C.arp_scan_cmd
                : A.W(
                      `arp-scan cmd line not configured in config! Will use '-lgq --retry=4 --timeout=400'`,
                      '-lgq --retry=4 --timeout=400',
                  );
        const explicitInterface = Network.hasExplicitArpInterface(arpcmd);
        const arpInterfaces = network.arpInterfaces();
        if (!explicitInterface) {
            A.I(`arp-scan will use the following interfaces: ${A.O(arpInterfaces)}`);
        }
        if (arpcmd && (explicitInterface || arpInterfaces.length > 0) && (await testLinux('arp-scan'))) {
            if (await A.exec('arp-scan --version')) {
                doArp = explicitInterface ? `"${arpcmd}"` : `"${arpcmd}" on ${arpInterfaces.join(', ')}`;
            } else {
                A.W('Adapter not running as root or iobroker has no sudo right, cannot use arp-scan!');
            }
        }
    }

    // A one-shot administrator request may use explicitly configured ARP arguments even
    // when the legacy knownIPs list disables periodic ARP. No default scan is added.
    const configuredDiscoveryArp = explicitArpArguments(A.C.arp_scan_cmd);
    const discoveryArpInstalled = !!doArp || (await testLinux('arp-scan'));
    if (
        configuredDiscoveryArp &&
        (Network.hasExplicitArpInterface(configuredDiscoveryArp) || network.arpInterfaces().length > 0) &&
        (doArp || (discoveryArpInstalled && (await A.exec('arp-scan --version'))))
    ) {
        discoveryArpArgs = configuredDiscoveryArp;
    } else if (process.platform === 'linux' && !discoveryArpInstalled) {
        discoveryArpUnavailable = 'ARP package missing';
    }

    A.D(`radar2 set to scan every ${A.C.scandelay} seconds and printers every ${printerDelay} minutes.`);
    suBt = Boolean(A.C.suBT);
    suIp = Boolean(A.C.suIP);
    A.Df(
        "Will '%s' unknown BT devices and will '%s' unknown IP devices!",
        suBt ? 'save' : 'not save',
        suIp ? 'save' : 'not save',
    );
    A.signal.throwIfAborted();
    if (await testLinux('hcitool')) {
        let x = await A.exec('hcitool dev').catch(() => '');
        if (x) {
            x = x.slice(8).trim();
        }
        if (x) {
            scanBt = !!x;
            A.If('Will try to scan BT devices: %s', x);
        }
    }
    if (gatewayPlan.automatic && gatewayPlan.bleEnabled && !configuredGateway && bluetooth.hasNoble) {
        scanBt = true;
    }
    // With DHCP deliberately disabled the listener cannot publish its connection status.
    // Only mark the instance operational after initialization has completed.
    const markReadyWithoutDhcp = async () => {
        if (dhcpDisabled) {
            A.signal.throwIfAborted();
            connectionWithoutDhcp = A.makeState('info.connection', true, true);
            await connectionWithoutDhcp;
        }
    };
    if (discoveryOnly) {
        hierarchyReady = true;
        await markReadyWithoutDhcp();
        A.I('Discovery-only mode ready; no scheduled scans.');
        return;
    }
    await A.wait(0);
    try {
        for (const configured of effectiveDevices) {
            A.signal.throwIfAborted();
            const enabled =
                typeof configured.enabled === 'string'
                    ? Number(configured.enabled)
                    : typeof configured.enabled === 'number'
                      ? configured.enabled
                      : -1;
            const item: RadarDevice = {
                ...configured,
                id: '',
                type: '',
                enabled: isNaN(enabled) ? -1 : enabled,
                ip: !configured.ip ? [] : Array.isArray(configured.ip) ? configured.ip : configured.ip.split(','),
                bluetooth: !configured.bluetooth
                    ? []
                    : Array.isArray(configured.bluetooth)
                      ? configured.bluetooth
                      : configured.bluetooth.split(','),
                rip: !configured.rip ? [] : Array.isArray(configured.rip) ? configured.rip : [configured.rip],
            };
            if (item.name) {
                item.name = item.name.trim().replace(/[\s.]/g, '_');
            }
            if (!item.name || item.name.length < 2) {
                A.Wf("Invalid item name '%s', must be at least 2 letters long!", item.name);
                continue;
            }
            if (
                item.name === 'Forum' &&
                Array.isArray(item.ip) &&
                item.ip[0] === 'https://forum.iobroker.net' &&
                item.enabled > 0
            ) {
                if (item.enabled === 10) {
                    A.Wf("Disable item '%s' because default and most likely unneeded", item.name);
                    item.enabled = 0;
                } else if (item.enabled < 600) {
                    A.Wf("Item '%s' should not be checked faster than every 600s", item.name);
                    item.enabled = 600;
                }
            }
            if (scanList[item.name]) {
                A.Wf("Double item name '%s', names cannot be used more than once!", item.name);
                continue;
            }
            item.id = item.name.endsWith('-') ? item.name.slice(0, -1) : item.name;
            if (
                ['info', '_ExternalNetwork', '_uIPs', '_uBTs', '_allHere', '_isHere', '_notHere', '_nHere'].includes(
                    item.id,
                ) ||
                /^_UWZ\d*$/.test(item.id) ||
                devices.some(existing => existing.id === item.id)
            ) {
                A.Wf(
                    "Device '%s' conflicts with another or reserved object ID '%s'; skipping it without changing its ID",
                    item.name,
                    item.id,
                );
                continue;
            }
            item.ip = (item.ip || []).map(i => i.trim());
            if (item.ip.length === 1 && !item.ip[0]) {
                item.ip.splice(0, 1);
            }
            if (configured.serviceKind && (!item.ip.length || !item.ip.some(Boolean))) {
                A.W(`Incomplete service configuration for ${item.name}; skipping it`);
                continue;
            }
            if (configured.serviceKind === 'URL' && item.ip.some(url => !/^https?:\/\//i.test(url))) {
                A.W(`Invalid HTTP(S) URL in service ${item.name}; skipping it`);
                continue;
            }
            item.type = '';
            item.macs = item.macs ? item.macs : [];
            let mmacs = Array.isArray(item.macs) ? item.macs : item.macs.split(',');
            mmacs = mmacs.map(i => i.trim().toLowerCase());
            if (mmacs.length === 1 && !mmacs[0]) {
                mmacs.splice(0, 1);
            }
            for (const val of mmacs) {
                const mac = val && typeof val === 'string' ? val : null;
                if (mac && Network.isMac(mac)) {
                    // A.Df("Found mac %s in device %s", mac, item.name);
                    item.type = 'IP';
                    item.hasMAC = item.hasMAC ? item.hasMAC.concat(mac) : [mac];
                    item.ipVendor = Network.getMacV(mac);
                    if (macList[mac]) {
                        A.W(
                            `mac address ${mac} in ${item.name} was used already for another device ${macList[mac].name}, this is forbidden!`,
                        );
                    } else {
                        macList[mac] = item;
                    }
                } else if (mac) {
                    A.W(`invalid MAC address in ${item.name}: '${val}'`);
                }
            }
            delete item.macs;
            item.bluetooth = item.bluetooth.map(x => x.trim().toLowerCase());
            if (item.bluetooth.length === 1 && !item.bluetooth[0]) {
                item.bluetooth.splice(0, 1);
            }
            for (let b of item.bluetooth) {
                const le = b.startsWith('!');
                if (le) {
                    b = b.slice(1).trim();
                }
                if (Network.isMac(b)) {
                    if (!le) {
                        scansBTs[b] = item;
                    }
                    if (btList[b] && btList[b] !== item) {
                        A.W(
                            `bluetooth address ${b} in ${item.name} was used already for another device ${btList[b].name}, this is forbidden!`,
                        );
                    } else {
                        btList[b] = item;
                        item.type = 'BT';
                        item.btVendor = Network.getMacV(b);
                    }
                } else if (b !== '') {
                    A.W(`Invalid bluetooth address '${b}' in ${item.name} , 6 hex numbers separated by ':'`);
                }
            }
            if (
                configured.serviceKind === 'printer' ||
                (item.ip.length && item.name.startsWith('HP-') && !configured.serviceKind)
            ) {
                item.type = 'printer';
                item.inkIntervalMinutes =
                    configured.serviceKind === 'printer' ? configured.inkIntervalMinutes : undefined;
            } else if (
                configured.serviceKind === 'ECB' ||
                (item.ip.length && item.name.startsWith('ECB-') && !configured.serviceKind)
            ) {
                item.type = 'ECB';
                item.pollIntervalMinutes =
                    configured.serviceKind === 'ECB' ? configured.pollIntervalMinutes : undefined;
            } else if (
                configured.serviceKind === 'URL' ||
                (item.ip.length && item.ip[0].startsWith('http') && !configured.serviceKind)
            ) {
                item.type = 'URL';
                item.pollIntervalMinutes =
                    configured.serviceKind === 'URL' ? configured.pollIntervalMinutes : undefined;
            } else if (item.ip.length) {
                if (item.type !== 'BT') {
                    item.type = 'IP';
                }
                item.rip = !item.rip ? [] : !Array.isArray(item.rip) ? [item.rip] : item.rip;
                for (const addr of item.ip) {
                    A.signal.throwIfAborted();
                    if (Network.isIP(addr)) {
                        if (item.rip.indexOf(addr) < 0) {
                            item.rip.push(addr);
                        }
                    } else {
                        const res = await network.dnsResolve(addr);
                        if (res) {
                            for (const i of res) {
                                if (item.rip.indexOf(i) < 0) {
                                    item.rip.push(i);
                                }
                            }
                        }
                    }
                }
                item.rip.forEach(ip =>
                    ipList[ip] && ipList[ip] !== item
                        ? A.W(
                              `ip address ${ip} in ${item.name} was used already for another device ${ipList[ip].name}, this is forbidden!`,
                          )
                        : (ipList[ip] = item),
                );
                for (const ip of item.rip) {
                    A.signal.throwIfAborted();
                    const x = await network
                        .ping(ip)
                        .catch(A.nop)
                        .then(() => Network.getMac(ip));
                    if (x) {
                        if (item.hasMAC) {
                            //                                            A.If('mac for %O is %O', item, item.hasMAC);
                            if (item.hasMAC.indexOf(x) < 0) {
                                item.hasMAC.push(x);
                            }
                        } else {
                            item.hasMAC = [x];
                        }
                        if (x && ip) {
                            network.combine(x, ip);
                        }
                        //                    A.I(A.F('ip %s has mac %s.',ip,x));
                        //                                        A.Df('add mac %s for ip %s in %s to %O and vendor: ', x, ip, item.name, item.hasMAC, item.mipVendor);
                        macList[x] = item;
                    }
                }
                delete item.ip;
            } else if (!item.type) {
                A.W(`Invalid Device '${item.name}' should have IP or BT set!`);
                continue;
            }
            if (!item.type) {
                continue;
            }
            const displayName = (configured.serviceDisplayName ?? configured.name).trim().replace(/-$/, '') || item.id;
            try {
                for (const plan of deviceParents(item.id, item.type, displayName, { radar2: item })) {
                    await hierarchy.ensureParent(plan);
                }
            } catch (error) {
                item.enabled = 0;
                A.W(`Cannot migrate ${item.id}; skipping this device without deleting existing data: ${A.O(error)}`);
                continue;
            }
            scanList[item.name] = item;
            devices.push(item);
            if (item.type === 'IP' || item.type === 'BT' || item.type === 'URL') {
                presenceDevices.push({
                    id: item.id,
                    enabled: item.enabled,
                    type: item.type,
                    methods: detectionMethods(configured, item.type),
                });
            }
            const st = await A.myGetState(`${item.id}._lastHere`);
            if (st && st.ts) {
                await A.makeState(`${item.id}._lastHere`, A.dateTime((item.lasthere = new Date(st.ts))), true);
            }
            A.I(`Init item ${item.name} with ${A.O(A.removeEmpty(item))}`);
            await A.wait(1);
        }
        A.signal.throwIfAborted();
        const missingPing = await unavailablePingFamilies();
        if (missingPing.length) {
            A.W(
                `System ping unavailable for ${missingPing.map(family => `IPv${family}`).join(', ')}. Check the executable and permissions; see System Health and README.`,
            );
        }
        A.signal.throwIfAborted();
        hierarchyReady = true;
        if (parseInt(A.C.external) > 0 && !blockedParents.has('_ExternalNetwork')) {
            await scanExtIP();
            A.signal.throwIfAborted();
            A.I(A.F('will scan external network every ', A.C.external, ' minutes'));
            void A.poll(scanExtIP, parseInt(A.C.external) * 1000 * 60);
        }

        A.I(
            `Adapter identified macs: (${A.ownKeys(macList).join(', ')}), \nips: (${A.ownKeys(ipList).join(', ')}), \nbts LE: (${A.ownKeys(btList).join(', ')}), \nbts norm: (${A.ownKeys(scansBTs).join(', ')})`,
        );
        // const res = await A.getObjectList({
        //     include_docs: true
        // });
        // const r = {};
        // res.rows.map(i => r[i.doc._id] = i.doc);
        if (!A.C.delayuwz || parseInt(A.C.delayuwz) <= 0) {
            A.I(`No UWZ warning because of Delay is ${A.C.delayuwz}`);
        } else {
            delayuwz = parseInt(A.C.delayuwz);
            numuwz = parseInt(A.C.numuwz);
            longuwz = isLongWeatherWarning(A.C.longuwz);
            lang = A.C.lang || '';
            if (A.C.latitude && A.C.longitude) {
                const res = await A.get<Array<{ AREA_ID: string | number }>>(
                    `http://feed.alertspro.meteogroup.com/AlertsPro/AlertsProPollService.php?method=lookupCoord&lat=${A.C.latitude}&lon=${A.C.longitude}`,
                    2,
                ).catch(e =>
                    A.W(
                        `Culd not get UWZ Area ID: ${A.O(e)} for Laenge: ${A.C.longitude} Breite: ${A.C.latitude}`,
                        null,
                    ),
                );
                doUwz = res?.[0]?.AREA_ID ?? null;
                if (doUwz && delayuwz > 0) {
                    A.I(`will scan UWZ with code ${doUwz} every ${delayuwz} minutes`);
                    await getUWZ();
                    void A.poll(getUWZ, delayuwz * 1000 * 60);
                }
            } else {
                A.W('No geo location data found configured in admin to calculate UWZ AREA ID or ID not valid!');
            }
        }
        const currencyDefault = A.C.currencyIntervalMinutes ?? A.C.external;
        const currencyGroups = serviceIntervalGroups(devices, 'ECB', scanDelay, currencyDefault);
        for (const [interval, currencies] of currencyGroups) {
            A.signal.throwIfAborted();
            A.I(
                A.F(
                    'Will scan ECB for ',
                    currencies.flatMap(item => item.ip || []),
                    ' every ',
                    interval / 60000,
                    ' minutes',
                ),
            );
            await scanECBs(currencies);
            A.signal.throwIfAborted();
            void A.poll(() => scanECBs(currencies), interval);
        }
        // A legacy out-of-range global timer had one startup check but no recurring poll.
        if (parseInt(String(currencyDefault)) * 60000 > 2_147_483_647) {
            const startupOnly = devices.filter(
                item =>
                    item.type === 'ECB' &&
                    item.enabled &&
                    explicitServiceInterval('ECB', item.pollIntervalMinutes) === undefined,
            );
            if (startupOnly.length) {
                await scanECBs(startupOnly);
            }
        }
        for (const [interval, printers] of inkIntervalGroups(devices, printerDelay)) {
            A.signal.throwIfAborted();
            A.I(
                A.F(
                    'will scan printers ',
                    printers.map(printer => printer.name),
                    ' every ',
                    interval,
                    ' minutes',
                ),
            );
            await scanHPs(printers);
            A.signal.throwIfAborted();
            void A.poll(() => scanHPs(printers), interval * 1000 * 60);
        }

        A.I(
            `radar2 found ${Object.keys(scanList).length} devices in config (${Object.keys(scanList).join(', ')}) and ${Object.entries(scanList).filter(i => !!i[1].enabled).length} enabled.`,
        );
        A.I(
            `radar2 set use of noble(${!!bluetooth.hasNoble}), ble-gateway(${bluetooth.gateway || 'no'}), doArp(${doArp}), btid(${btid}) and doUwz(${doUwz},${delayuwz},${numuwz},${lang},${longuwz}).`,
        );
        A.signal.throwIfAborted();
        // Initialize explicit websites before the first summary; each poll owns only its HTTP evidence.
        for (const item of devices) {
            const interval = item.type === 'URL' && item.enabled ? websiteInterval(item) : undefined;
            if (interval === undefined) {
                continue;
            }
            await scanWebsite(item);
            A.signal.throwIfAborted();
            void A.poll(() => scanWebsite(item), interval * 60000);
        }
        const started = Date.now();
        await scanPresence();
        const ms = Date.now() - started;
        A.signal.throwIfAborted();
        A.I(`first scan took ${ms / 1000} seconds`);
        if (scanDelay <= ms) {
            scanDelay = A.toInteger(ms + 2000);
            if (standardAwaySeconds === undefined) {
                delayAway = updatedelaway(delayAway);
            }
            A.W(`scanDelay increased to ${scanDelay / 1000} seconds, delayAway to ${delayAway} minutes!`);
        }
        void A.poll(scanPresence, scanDelay);
        // scan first time and generate states if they do not exist yet

        await markReadyWithoutDhcp();
        A.signal.throwIfAborted();
        A.I('Adapter initialization finished!');
    } catch (err) {
        if (A.signal.aborted) {
            return;
        }
        A.W(`radar initialization finished with error ${A.O(err)}, will stop adapter!`);
        await A.stop(1);
    }
}
