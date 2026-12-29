/**
 * ioBroker MyAdapter helper
 * Copyright (c) 2020 frankjoke <frankjoke@hotmail.com>
 * MIT License
 */
import type { Adapter as AdapterConstructor, AdapterOptions } from '@iobroker/adapter-core';
import { exec } from 'node:child_process';
import { format, inspect, promisify } from 'node:util';
import { platform } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import axios, { type AxiosRequestConfig } from 'axios';
import {
    stateDefinition as radarStateDefinition,
    isDefaultName,
    isMigrationTarget,
    validateTargetState,
    currencyRateUnit,
    ensureCurrencyRateUnit,
} from './objectHierarchy';

type Adapter = ioBroker.Adapter;
type Logger = 'debug' | 'info' | 'warn' | 'error';
type StateValue = ioBroker.StateValue;
type Thenable<T> = T | PromiseLike<T>;
type Loggable = unknown;
type ConfiguredDevice = {
    name: string;
    enabled?: string | number;
    ip?: string | string[];
    macs?: string | string[];
    bluetooth?: string | string[];
    rip?: string | string[];
};
interface RadarConfig {
    devices: ConfiguredDevice[];
    websites?: Array<ConfiguredDevice & { url: string | string[] }>;
    currencies?: Array<ConfiguredDevice & { codes: string | string[] }>;
    printers?: Array<ConfiguredDevice & { address: string | string[] }>;
    scandelay: string;
    arp_scan_cmd: string;
    dhcpEnabled?: boolean;
    btadapterid: string;
    printerdelay: string | number;
    websiteIntervalMinutes?: string | number | null;
    currencyIntervalMinutes?: string | number | null;
    debug: boolean;
    knownIPs: string | string[];
    knownBTs: string | string[];
    external: string;
    delayaway: string;
    delayawaySeconds?: number | string | null;
    delayuwz: string;
    numuwz: string;
    hcionly: boolean;
    blegateway: string;
    bluetoothMethod?: string;
    autoGatewayInstance?: string;
    l2ponly: boolean;
    longuwz: string | boolean;
    suBT: boolean;
    suIP: boolean;
    forceinit?: boolean;
    lang?: string;
    latitude?: number;
    longitude?: number;
    adapterConf?: ioBroker.InstanceCommon;
    loglevel?: string;
}
interface AdapterCallbacks {
    onMessage?: (message: ioBroker.Message) => Thenable<unknown>;
    onUnload?: (how: unknown) => Thenable<unknown>;
    onStop?: (how: unknown) => Thenable<unknown>;
    objChange?: (id: string, object: ioBroker.Object | null | undefined) => void;
    stateChange?: (id: string, state: ioBroker.State | null | undefined) => Thenable<unknown>;
}
type StartOptions = Partial<ioBroker.AdapterOptions> & AdapterCallbacks;
type StateDefinition = Partial<ioBroker.StateCommon> & {
    id: string;
    native?: Record<string, unknown>;
    val?: StateValue;
};
interface StateOptions {
    ack?: boolean;
    always?: boolean;
    ts?: number;
    define?: boolean;
    common?: Partial<ioBroker.StateCommon>;
}
interface StateObjectInfo {
    type: 'state';
    _id: string;
    common: ioBroker.StateCommon;
    native: Record<string, unknown>;
}
class CacheP<V> {
    private values = new Map<string, V>();
    constructor(
        private readonly fun: (item: string) => V | Promise<V>,
        private readonly delay = 0,
    ) {}
    async cacheItem(item: string, preferCache = true, fun = this.fun): Promise<V> {
        if (this.delay) {
            await MyAdapter.wait(this.delay);
        }
        if (preferCache && this.values.has(item)) {
            return this.values.get(item)!;
        }
        const value = await fun(item);
        this.values.set(item, value);
        return value;
    }
    isCached(item: string): boolean {
        return this.values.has(item);
    }
    clearCache(): void {
        this.values.clear();
    }
    get cache(): Record<string, V> {
        return Object.fromEntries(this.values);
    }
    cacheSync(item: string, preferCache = true, fun = this.fun): V | null {
        if (preferCache && this.values.has(item)) {
            return this.values.get(item)!;
        }
        const result = fun(item);
        if (result instanceof Promise) {
            throw new TypeError('cacheSync requires a synchronous function');
        }
        if (result) {
            this.values.set(item, result);
            return result;
        }
        return null;
    }
}
class HrTime {
    private start: [number, number];
    constructor(time = process.hrtime()) {
        this.start = time;
    }
    get diff(): [number, number] {
        return process.hrtime(this.start);
    }
    get text(): string {
        const [seconds, nanos] = this.diff;
        return `${seconds}.${nanos.toString().padStart(9, '0').slice(0, 6)}`;
    }
    get time(): number {
        return Number(this.text);
    }
    set time(time: [number, number]) {
        this.start = time || process.hrtime();
    }
}
class Sequence {
    private current: Promise<unknown>;
    constructor(
        p: Promise<unknown> = Promise.resolve(),
        private readonly delay = 0,
    ) {
        this.current = p;
    }
    get p(): Promise<unknown> {
        return this.current;
    }
    set p(value: Promise<unknown>) {
        this.add(value);
    }
    add(value: unknown, ...args: unknown[]): this {
        if (this.delay) {
            this.current = this.current.then(
                () => MyAdapter.wait(this.delay),
                () => MyAdapter.wait(this.delay),
            );
        }
        const fn = typeof value === 'function' ? (value as (...args: unknown[]) => unknown) : () => value;
        this.current = this.current.then(
            () => fn(...args),
            () => fn(...args),
        );
        return this;
    }
    then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: unknown) => Thenable<TResult1>) | null,
        onrejected?: ((reason: unknown) => Thenable<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
        const result = this.current.then(onfulfilled, onrejected);
        this.current = result;
        return result;
    }
    catch<TResult = never>(onrejected?: ((reason: unknown) => Thenable<TResult>) | null): Promise<unknown> {
        const result = this.current.catch(onrejected);
        this.current = result;
        return result;
    }
}

const objects: Record<string, ioBroker.Object> = {};
const states: Record<string, ioBroker.State | undefined | null> = {};
const createdStates: Record<string, string> = {};
const stateNames: Record<string, string> = {};
const ambiguousNames: Record<string, string[]> = {};
const blockedTargets = new Map<string, string>();
const queue = new Sequence();
let adapter: Adapter;
let callbacks: AdapterCallbacks;
let adapterName = '';
let stopping = false;
let lifecycle = new AbortController();
let cleanup: Promise<void> | undefined;
let debug: boolean | number = false;
let debugLevel = 1;
let messages = (message: ioBroker.Message): Promise<unknown> =>
    Promise.resolve(MyAdapter.W(`Message ${MyAdapter.O(message)} received and no handler defined!`));

function log(level: Logger, text: Loggable): void {
    if (adapter?.log) {
        adapter.log[level](typeof text === 'string' ? text : inspect(text));
    } else {
        console.log(`${level}: ${typeof text === 'string' ? text : inspect(text)}`);
    }
}
function addSState(name: string | ioBroker.StringOrTranslated, id: string): void {
    const key = typeof name === 'string' ? name : name.en;
    if (!key) {
        return;
    }
    if (!ambiguousNames[key]) {
        if (stateNames[key] && stateNames[key] !== id) {
            stateNames[id] = id;
            ambiguousNames[key] = [id];
            delete stateNames[key];
        } else {
            stateNames[key] = id;
        }
    } else {
        ambiguousNames[key].push(id);
        stateNames[id] = id;
    }
}
function createAdapter(options: StartOptions, main: (instance: Adapter) => Thenable<unknown>): Adapter {
    // Defer loading adapter-core until the actual entry point is called so utility tests do not require a controller.
    const { Adapter: Constructor } = require('@iobroker/adapter-core') as { Adapter: typeof AdapterConstructor };
    callbacks = options;
    stopping = false;
    lifecycle = new AbortController();
    cleanup = undefined;
    blockedTargets.clear();
    adapter = new Constructor({
        ...options,
        name: options.name || adapterName,
    } as AdapterOptions);
    adapter.on('ready', async () => {
        try {
            await MyAdapter.initAdapter();
            if (!stopping) {
                await Promise.resolve(main(adapter));
            }
        } catch (error) {
            if (stopping) {
                return;
            }
            adapter.log.error(
                `Radar2 initialization failed: ${error instanceof Error ? error.message : String(error)}`,
            );
            await MyAdapter.stop(1);
        }
    });
    adapter.on('objectChange', (id, object) => {
        if (stopping) {
            return;
        }
        if (callbacks.objChange) {
            setImmediate(() => {
                if (!stopping) {
                    callbacks.objChange!(id, object);
                }
            });
        }
        if (object) {
            objects[id] = object;
            if (object.type !== 'state') {
                delete createdStates[id];
            }
        } else {
            delete states[id];
            delete stateNames[id];
            delete objects[id];
            delete createdStates[id];
        }
    });
    adapter.on('stateChange', (id, state) => {
        if (stopping) {
            return;
        }
        if (callbacks.stateChange && (!state || state.from !== `system.adapter.${adapter.namespace}`)) {
            setImmediate(() => {
                if (!stopping) {
                    Promise.resolve(callbacks.stateChange!(id, state)).catch(err =>
                        MyAdapter.W(`Error in StateChange for ${id}: ${MyAdapter.O(err)}`),
                    );
                }
            });
        }
        if (state) {
            states[id] = state;
        } else {
            delete states[id];
            delete stateNames[id];
        }
    });
    adapter.on('message', message => {
        if (!stopping && message && message.command !== 'send' && callbacks.onMessage) {
            void Promise.resolve(callbacks.onMessage(message)).catch(error => adapter.log.warn(String(error)));
        } else if (!stopping && message?.message && message.command === 'send') {
            adapter.log.info('send command');
            if (message.callback) {
                adapter.sendTo(message.from, message.command, 'Message received', message.callback);
            }
        }
    });
    adapter.on('unload', async callback => {
        await MyAdapter.stop(null, callback);
    });
    return adapter;
}

class MyAdapter {
    static readonly Sequence = Sequence;
    static readonly CacheP = CacheP;
    static readonly HrTime = HrTime;
    static timer: NodeJS.Timeout[] = [];
    static get signal(): AbortSignal {
        return lifecycle.signal;
    }
    static get AI(): Adapter {
        return adapter;
    }
    static get adapter(): Adapter {
        return adapter;
    }
    static get config(): RadarConfig {
        return adapter.config as unknown as RadarConfig;
    }
    static get C(): RadarConfig {
        return this.config;
    }
    static get ains(): string {
        return adapter.namespace;
    }
    static get ain(): string {
        return `${this.ains}.`;
    }
    static get states() {
        return states;
    }
    static get getMyStates() {
        return states;
    }
    static get objects() {
        return objects;
    }
    static get debug(): boolean | number {
        return debug;
    }
    static set debug(value: boolean | number) {
        debug = value;
    }
    static get debugLevel(): number {
        return debugLevel;
    }
    static set debugLevel(value: number) {
        debugLevel = value;
    }
    static get messages() {
        return messages;
    }
    static set messages(value: typeof messages) {
        messages = value;
    }
    static set addq(value: Promise<unknown>) {
        queue.p = value;
    }

    static init(
        amodule: NodeModule,
        options: StartOptions | string,
        main: (instance: Adapter) => Thenable<unknown>,
    ): void {
        const settings = typeof options === 'string' ? { name: options } : options;
        adapterName = settings.name || 'radar2';
        if (amodule.parent) {
            amodule.exports = (overrides: StartOptions = {}) => createAdapter({ ...settings, ...overrides }, main);
        } else {
            createAdapter(settings, main);
        }
    }

    static getObjectList = (...args: Parameters<Adapter['getObjectListAsync']>) => adapter.getObjectListAsync(...args);
    static getForeignState = (...args: Parameters<Adapter['getForeignStateAsync']>) =>
        adapter.getForeignStateAsync(...args);
    static setForeignState = adapterMethod('setForeignStateAsync');
    static getState = (...args: Parameters<Adapter['getStateAsync']>) => adapter.getStateAsync(...args);
    static setState = adapterMethod('setStateAsync');
    static getStates = (...args: Parameters<Adapter['getStatesAsync']>) => adapter.getStatesAsync(...args);
    static extendObject = (id: string, obj: ioBroker.PartialObject) => adapter.extendObjectAsync(id, obj);
    static async removeState(id: string, options?: ioBroker.DelObjectOptions): Promise<void> {
        await adapter.delStateAsync(id, options).catch(this.nop);
        delete states[id];
        await adapter.delObjectAsync(id, options).catch(this.nop);
    }
    static async getObjects(name = '') {
        const prefix = name === '*' ? '' : name;
        const options: { include_docs: boolean; startkey?: string; endkey?: string } = { include_docs: true };
        if (name) {
            options.startkey = (name.startsWith('system.') ? '' : this.ain) + prefix;
            options.endkey = `${options.startkey}\u9999`;
        }
        return adapter.getObjectListAsync(options).then(
            res => res?.rows || [],
            () => [],
        );
    }
    static async initAdapter(): Promise<void> {
        try {
            this.Df('Adapter %s starting.', this.ains);
            Object.assign(states, await adapter.getStatesAsync('*'));
            const rows = await this.getObjects('*');
            if (this.C.forceinit) {
                adapter.log.warn(
                    'Ignoring legacy forceinit: existing objects and history settings are preserved during hierarchy migration.',
                );
            }
            for (const { doc } of rows) {
                if (!doc) {
                    continue;
                }
                objects[doc._id] = doc;
                if (doc.type === 'state' && doc.common?.name) {
                    addSState(doc.common.name, doc._id);
                }
            }
            const system = await adapter.getForeignObjectAsync('system.config').catch(() => null);
            if (system?.common) {
                if (system.common.language) {
                    this.C.lang = system.common.language;
                }
                if (system.common.latitude) {
                    this.C.latitude = Number.parseFloat(String(system.common.latitude));
                    this.C.longitude = Number.parseFloat(String(system.common.longitude));
                }
            }
            const instance = await adapter
                .getForeignObjectAsync<string>(`system.adapter.${this.ains}`)
                .catch(() => null);
            if (instance?.type === 'instance') {
                this.C.adapterConf = instance.common;
                this.C.loglevel = instance.common.loglevel;
                if (this.C.loglevel === 'debug' || this.C.loglevel === 'silly') {
                    this.debug = true;
                }
            }
            this.D(
                `${adapter.name} received ${rows.length} objects and ${this.ownKeys(states).length} states, with config ${this.ownKeys(this.C).join(', ')}`,
            );
            this.signal.throwIfAborted();
            await adapter.subscribeStatesAsync('*');
            this.signal.throwIfAborted();
            await adapter.subscribeObjectsAsync('*');
            this.I(`${adapterName} initialization started...`);
        } catch (error) {
            if (!stopping) {
                await this.stop(this.E(`${adapterName} Initialization Error:${this.F(error)}`));
            }
        }
    }

    static fullName(id: string): string {
        return this.ain + id;
    }
    static idName(id: string): string | ioBroker.StringOrTranslated {
        return objects[id]?.common?.name ?? id;
    }
    static nop<T>(value: T): T {
        return value;
    }
    static pE<T>(error: T): T {
        MyAdapter.Wf('Promise failed: %O', error);
        return error;
    }
    static D<T = string>(str: string, val?: T): T | string {
        if (debug && debugLevel <= Number(debug)) {
            log('debug', `debug: ${str}`);
        }
        return val === undefined ? str : val;
    }
    static Df(...args: unknown[]): void {
        if (debug || debugLevel <= Number(debug)) {
            log('debug', debug ? `debug: ${this.f(...args)}` : this.f(...args));
        }
    }
    static F(...args: unknown[]): string {
        return format(...args);
    }
    static f(...args: unknown[]): string {
        return format(...args).replace(/\n\s+/g, ' ');
    }
    static I(str: Loggable): Loggable;
    static I<T>(str: Loggable, val: T): T;
    static I<T>(str: Loggable, val?: T): unknown {
        log('info', str);
        return val === undefined ? str : val;
    }
    static W(str: Loggable): Loggable;
    static W<T>(str: Loggable, val: T): T;
    static W<T>(str: Loggable, val?: T): unknown {
        log('warn', str);
        return val === undefined ? str : val;
    }
    static E(str: Loggable): Loggable;
    static E<T>(str: Loggable, val: T): T;
    static E<T>(str: Loggable, val?: T): unknown {
        log('error', str);
        return val === undefined ? str : val;
    }
    static If(...args: unknown[]): void {
        log('info', this.f(...args));
    }
    static Wf(...args: unknown[]): void {
        log('warn', this.f(...args));
    }
    static Ef(...args: unknown[]): void {
        log('error', this.f(...args));
    }
    static Dr<T>(val: T, ...args: unknown[]): T {
        this.Df(...args);
        return val;
    }
    static Ir<T>(val: T, ...args: unknown[]): T {
        this.If(...args);
        return val;
    }
    static Wr<T>(val: T, ...args: unknown[]): T {
        this.Wf(...args);
        return val;
    }
    static Er<T>(val: T, ...args: unknown[]): T {
        this.Ef(...args);
        return val;
    }
    static J(str: unknown, reviewer?: (this: unknown, key: string, value: unknown) => unknown): unknown {
        if (!str) {
            return str;
        }
        try {
            return JSON.parse(typeof str === 'string' ? str : inspect(str), reviewer);
        } catch (error) {
            return {
                error,
                error_description: `${error instanceof Error ? error.message : inspect(error)} on string ${typeof str === 'string' ? str : inspect(str)}`,
            };
        }
    }
    static split(x: unknown, s: string | RegExp): string[] {
        return String(x)
            .split(s)
            .map(x => x.trim());
    }
    static trim(x: unknown): string | string[] {
        return Array.isArray(x) ? x.map(v => String(v).trim()) : String(x).trim();
    }
    static toNumber(value: unknown): number {
        return isNaN(Number(value)) ? 0 : Number(value);
    }
    static toInteger(value: unknown): number {
        return Number.parseInt(String(this.toNumber(value)));
    }
    static clone<T>(value: T): T {
        return JSON.parse(JSON.stringify(value)) as T;
    }
    static async nextTick<T = undefined>(value?: T): Promise<T | undefined> {
        return new Promise(resolve => process.nextTick(() => resolve(value)));
    }
    static async resolve<T>(value: T): Promise<T> {
        return new Promise(resolve => process.nextTick(() => resolve(value)));
    }
    static async reject(value?: unknown): Promise<never> {
        await this.nextTick();
        throw value instanceof Error ? value : new Error(inspect(value));
    }
    static async wait<T = undefined>(time: number, arg?: T): Promise<T | undefined> {
        // A bounded shutdown race must still settle after lifecycle abort. A controller
        // delay can remain pending during unload, so keep this controller-independent.
        return time < 0 ? this.nextTick(arg) : delay(this.toInteger(time), arg);
    }
    static async Ptime(promise: unknown, arg?: unknown): Promise<number> {
        const start = Date.now();
        if (typeof promise === 'function') {
            promise = promise(arg);
        }
        await Promise.resolve(promise).catch(() => null);
        return Date.now() - start;
    }
    static O(obj: unknown, level = 2): string {
        return inspect(obj, { depth: level || 2, colors: false }).replace(/\n\s*/g, '');
    }
    static S(obj: unknown, level = 2): string {
        return typeof obj === 'string' ? obj : this.O(obj, level);
    }
    static removeEmpty<T>(obj: T): T {
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
            return obj;
        }
        const copy = this.clone(obj) as Record<string, unknown>;
        for (const key of Object.keys(copy)) {
            if (!copy[key] && typeof copy[key] !== 'boolean') {
                delete copy[key];
            }
        }
        return copy as T;
    }
    static N<TResult>(fn: (...args: never[]) => TResult, ...args: never[]): NodeJS.Immediate {
        return setImmediate(fn, ...args);
    }
    static T(value: unknown): string;
    static T(value: unknown, other: unknown): boolean;
    static T(value: unknown, other?: unknown): string | boolean {
        let type: string = typeof value;
        if (type === 'object') {
            if (Array.isArray(value)) {
                type = 'array';
            } else if (value instanceof RegExp) {
                type = 'regexp';
            } else if (value === null) {
                type = 'null';
            }
        } else if (type === 'number' && Number.isNaN(value)) {
            type = 'NaN';
        }
        return other === undefined ? type : this.T(other) === type;
    }
    static locDate(date?: unknown): Date {
        const timezone = new Date().getTimezoneOffset() * 60000;
        return date instanceof Date
            ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
            : typeof date === 'string'
              ? new Date(Date.parse(date) - timezone)
              : !Number.isNaN(Number(date))
                ? new Date(Number(date) - timezone)
                : new Date(Date.now() - timezone);
    }
    static dateTime(date?: unknown): string {
        return this.locDate(date).toISOString().slice(0, -5).replace('T', '@');
    }
    static obToArray<T>(obj: Record<string, T>): T[] {
        return Object.values(obj);
    }
    static ownKeys(obj: unknown): string[] {
        return this.T(obj) === 'object' ? Object.getOwnPropertyNames(obj) : [];
    }
    static ownKeysSorted(obj: unknown): string[] {
        return this.ownKeys(obj).sort((a, b) => {
            a = a.toLowerCase();
            b = b.toLowerCase();
            return a > b ? 1 : a < b ? -1 : 0;
        });
    }
    /**
     * Wait for each polling cycle to settle before starting another. Keep the configured
     * start-to-start interval when possible, and skip missed ticks rather than queueing work.
     */
    static async poll(task: () => Thenable<unknown>, interval: number, signal = this.signal): Promise<void> {
        if (!Number.isFinite(interval) || interval <= 0 || interval > 2_147_483_647) {
            this.W(`Ignoring invalid polling interval: ${interval} ms`);
            return;
        }
        let waitMs = interval;
        while (!signal.aborted) {
            try {
                await delay(waitMs, undefined, { signal });
            } catch (error) {
                if (!signal.aborted) {
                    this.W(`Polling timer failed: ${this.O(error)}`);
                }
                return;
            }
            if (signal.aborted) {
                return;
            }
            const started = performance.now();
            try {
                await task();
            } catch (error) {
                if (!signal.aborted) {
                    this.W(`Polling cycle failed: ${this.O(error)}`);
                }
            }
            // On overrun wait for the next full interval; no back-to-back catch-up cycles.
            const remaining = interval - (performance.now() - started);
            waitMs = remaining > 0 ? remaining : interval;
        }
    }

    static async stop(dostop: unknown, callback?: () => void): Promise<void> {
        const first = !stopping;
        if (first) {
            // No new requests, scans or writes can begin once unloading starts.
            stopping = true;
            lifecycle.abort();
            this.timer.forEach(timer => clearInterval(timer));
            this.timer = [];
            cleanup = (async () => {
                try {
                    await callbacks?.onUnload?.(dostop);
                } finally {
                    await callbacks?.onStop?.(dostop);
                }
            })().catch(error => {
                this.W(`Adapter cleanup failed: ${this.O(error)}`);
            });
        }
        await cleanup;
        if (callback) {
            callback();
        } else if (first) {
            this.I(`Adapter disconnected and stopped with dostop(${inspect(dostop)})`);
            const code = typeof dostop === 'number' ? Math.max(dostop, 0) : dostop ? 1 : 0;
            adapter.terminate(code);
        }
    }
    static c2p = promisify;
    static async exec(command: string): Promise<string> {
        const test = command.startsWith('!');
        const signal = this.signal;
        signal.throwIfAborted();
        return new Promise((resolve, reject) =>
            exec(test ? command.slice(1) : command, { timeout: 60_000, signal }, (error, stdout, stderr) => {
                if (signal.aborted || (error && (test || error.killed))) {
                    return reject(Object.assign(error ?? new Error('Command aborted'), { stderr }));
                }
                resolve(stdout);
            }),
        );
    }
    static async get<T = unknown>(
        url: string,
        retry?: number | (AxiosRequestConfig & { retry?: number }),
    ): Promise<T | null> {
        const options = typeof retry === 'object' ? retry : {};
        let tries = this.toInteger(typeof retry === 'object' ? retry.retry || 1 : retry);
        const requestedTimeout = Number(options.timeout);
        const timeout =
            Number.isFinite(requestedTimeout) && requestedTimeout > 0 ? Math.min(15_000, requestedTimeout) : 15_000;
        const lifecycleSignal = this.signal;
        while (tries >= 0) {
            lifecycleSignal.throwIfAborted();
            // The absolute request deadline also covers DNS/connect and a response that
            // keeps sending small chunks, where Axios's socket timeout alone is insufficient.
            const signal =
                options.signal instanceof AbortSignal
                    ? AbortSignal.any([lifecycleSignal, options.signal, AbortSignal.timeout(timeout)])
                    : AbortSignal.any([lifecycleSignal, AbortSignal.timeout(timeout)]);
            try {
                return (await axios<T>(url, { ...options, timeout, signal })).data;
            } catch (error) {
                if (lifecycleSignal.aborted || options.signal?.aborted || tries <= 0) {
                    throw error;
                }
            } finally {
                tries--;
            }
        }
        return null;
    }
    static equal(a: unknown, b: unknown): boolean {
        if (a == b) {
            return true;
        }
        const ta = this.T(a),
            tb = this.T(b);
        if (ta === tb && ['array', 'function', 'object'].includes(ta)) {
            return JSON.stringify(a) === JSON.stringify(b);
        }
        return ta === 'string' && ['array', 'function', 'object'].includes(tb) && a === this.O(b);
    }
    /** Re-check replacement states at runtime: a user may have changed them since startup. */
    private static async checkMigrationTarget(
        localId: string,
        existing: ioBroker.Object | null | undefined,
        allowMissing: boolean,
    ): Promise<boolean> {
        if (!isMigrationTarget(localId)) {
            return true;
        }
        try {
            if (existing) {
                validateTargetState(localId, existing);
            } else if (!allowMissing) {
                throw new Error('Replacement state has disappeared');
            }
            const prefix = `${this.ain}${localId}.`;
            const children = await adapter.getObjectListAsync({
                startkey: prefix,
                endkey: `${prefix.slice(0, -1)}/`,
                include_docs: false,
            });
            if (children.rows.some(row => row.id.startsWith(prefix))) {
                throw new Error('Replacement state has child objects');
            }
            blockedTargets.delete(localId);
            return !stopping;
        } catch (error) {
            if (!stopping) {
                const message = error instanceof Error ? error.message : String(error);
                if (blockedTargets.get(localId) !== message) {
                    blockedTargets.set(localId, message);
                    this.W(`Skipping conflicting replacement state ${this.ain}${localId}: ${message}`);
                }
            }
            return false;
        }
    }

    static async changeState(
        id: string,
        value: StateValue,
        options: StateOptions,
    ): Promise<ioBroker.State | null | undefined> {
        if (stopping) {
            return null;
        }
        const { always, ts, ack } = options;
        if (value === undefined) {
            this.Wf("You tried to set state '%s' to 'undefined' with %j!", id, options);
            return null;
        }
        const fullId = id.startsWith(this.ain) ? id : this.ain + id;
        const localId = fullId.slice(this.ain.length);
        const confirmed = ack ?? true;
        const state: ioBroker.SettableState = { val: value, ack: confirmed, ...(ts === undefined ? {} : { ts }) };
        const previous = states[fullId] ?? (await adapter.getStateAsync(localId));
        if (previous && !always && Object.is(previous.val, value) && previous.ack === confirmed) {
            return previous;
        }
        if (stopping) {
            return null;
        }
        if (isMigrationTarget(localId)) {
            const existing = await adapter.getObjectAsync(localId);
            if (!(await this.checkMigrationTarget(localId, existing, false))) {
                return null;
            }
        }
        if (stopping) {
            return null;
        }
        await adapter.setStateAsync(localId, state);
        states[fullId] = await adapter.getStateAsync(localId);
        this.Df('ChangeState ack:%s of %s = %s', confirmed, fullId, value);
        return states[fullId];
    }
    static async myGetState(id: string): Promise<ioBroker.State | null | undefined> {
        // Callers supply exact local data point IDs. Do not resolve a customized display name as another object.
        const fullId = id.startsWith(this.ain) ? id : this.ain + id;
        if (states[fullId]) {
            return states[fullId];
        }
        const state = await adapter.getStateAsync(fullId.slice(this.ain.length));
        if (state) {
            states[fullId] = state;
        }
        return state;
    }
    static async makeState(
        ido: string | StateDefinition,
        value: StateValue,
        ack?: boolean | StateOptions,
        always?: boolean,
        define?: boolean,
    ) {
        if (stopping) {
            return null;
        }
        const options: StateOptions = typeof ack === 'object' ? { ...ack } : { ack };
        if (always) {
            options.always = always;
        }
        if (define) {
            options.define = define;
        }
        const id = typeof ido === 'string' ? ido : ido.id;
        const fullId = id.startsWith(this.ain) ? id : this.ain + id;
        const localId = fullId.slice(this.ain.length);
        if (!options.define && createdStates[fullId]) {
            return this.changeState(id, value, options);
        }
        if (value === undefined) {
            throw new Error(`Missing value for ${fullId}`);
        }
        const existing = await adapter.getObjectAsync(localId);
        if (!(await this.checkMigrationTarget(localId, existing, true))) {
            return null;
        }
        if (existing && existing.type !== 'state') {
            throw new Error(`Refusing to overwrite ${fullId} (${existing.type}) as a state`);
        }
        const lastDot = localId.lastIndexOf('.');
        if (lastDot > 0) {
            const parent = await adapter.getObjectAsync(localId.slice(0, lastDot));
            if (!parent || parent.type === 'state') {
                throw new Error(`Invalid parent for ${fullId}; hierarchy migration required`);
            }
        }
        const description = typeof ido === 'string' ? (id.endsWith('Percent') ? { unit: '%' } : {}) : ido;
        const { native, id: _id, val: _val, ...common } = description as StateDefinition;
        const type = (typeof value === 'object' ? 'mixed' : typeof value) as ioBroker.CommonType;
        const meta = radarStateDefinition(localId);
        const object: StateObjectInfo = {
            common: {
                name: localId,
                read: true,
                write: false,
                role: 'value',
                type,
                ...meta,
                ...options.common,
                ...common,
            },
            type: 'state',
            _id: fullId,
            native: native ?? {},
        };
        if (existing && !isDefaultName(existing.common.name, localId, this.ains)) {
            object.common.name = existing.common.name;
        }
        if (object.common.type === 'object') {
            object.common.type = 'mixed';
        }
        if (object.common.write) {
            object.common.role = object.common.role.replace(/^value/, 'level');
        }
        if (stopping) {
            return null;
        }
        if (existing) {
            if (currencyRateUnit(localId)) {
                // Existing currency metadata is intentionally updated only by the narrow unit helper.
                if (!(await ensureCurrencyRateUnit(adapter, localId, this.signal))) {
                    return null;
                }
            } else {
                await adapter.extendObjectAsync(localId, {
                    type: 'state',
                    common: object.common,
                    native: object.native,
                });
            }
        } else {
            await adapter.setObjectNotExistsAsync(localId, object);
            // setObjectNotExists may have lost a race to a conflicting user-created object.
            if (currencyRateUnit(localId) && !(await ensureCurrencyRateUnit(adapter, localId, this.signal))) {
                return null;
            }
        }
        addSState(id, fullId);
        createdStates[fullId] = id;
        this.Df('created State %s', fullId);
        if (!objects[fullId]) {
            objects[fullId] = object;
        }
        return this.changeState(fullId, value, options);
    }
    static async isLinuxApp(name: string): Promise<boolean> {
        return (
            platform() === 'linux' &&
            this.exec(`!which ${name}`).then(
                x => x.length >= name.length,
                () => false,
            )
        );
    }
}

function adapterMethod<K extends 'setForeignStateAsync' | 'setStateAsync'>(name: K): Adapter[K] {
    return ((...args: unknown[]) => Reflect.apply(adapter[name], adapter, args)) as Adapter[K];
}
export = MyAdapter;
