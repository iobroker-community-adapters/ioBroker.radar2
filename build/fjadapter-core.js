"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const node_os_1 = require("node:os");
const promises_1 = require("node:timers/promises");
const axios_1 = __importDefault(require("axios"));
const objectHierarchy_1 = require("./objectHierarchy");
class CacheP {
    fun;
    delay;
    values = new Map();
    constructor(fun, delay = 0) {
        this.fun = fun;
        this.delay = delay;
    }
    async cacheItem(item, preferCache = true, fun = this.fun) {
        if (this.delay) {
            await MyAdapter.wait(this.delay);
        }
        if (preferCache && this.values.has(item)) {
            return this.values.get(item);
        }
        const value = await fun(item);
        this.values.set(item, value);
        return value;
    }
    isCached(item) {
        return this.values.has(item);
    }
    clearCache() {
        this.values.clear();
    }
    get cache() {
        return Object.fromEntries(this.values);
    }
    cacheSync(item, preferCache = true, fun = this.fun) {
        if (preferCache && this.values.has(item)) {
            return this.values.get(item);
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
    start;
    constructor(time = process.hrtime()) {
        this.start = time;
    }
    get diff() {
        return process.hrtime(this.start);
    }
    get text() {
        const [seconds, nanos] = this.diff;
        return `${seconds}.${nanos.toString().padStart(9, '0').slice(0, 6)}`;
    }
    get time() {
        return Number(this.text);
    }
    set time(time) {
        this.start = time || process.hrtime();
    }
}
class Sequence {
    delay;
    current;
    constructor(p = Promise.resolve(), delay = 0) {
        this.delay = delay;
        this.current = p;
    }
    get p() {
        return this.current;
    }
    set p(value) {
        this.add(value);
    }
    add(value, ...args) {
        if (this.delay) {
            this.current = this.current.then(() => MyAdapter.wait(this.delay), () => MyAdapter.wait(this.delay));
        }
        const fn = typeof value === 'function' ? value : () => value;
        this.current = this.current.then(() => fn(...args), () => fn(...args));
        return this;
    }
    then(onfulfilled, onrejected) {
        const result = this.current.then(onfulfilled, onrejected);
        this.current = result;
        return result;
    }
    catch(onrejected) {
        const result = this.current.catch(onrejected);
        this.current = result;
        return result;
    }
}
const objects = {};
const states = {};
const createdStates = {};
const stateNames = {};
const ambiguousNames = {};
const blockedTargets = new Map();
const queue = new Sequence();
let adapter;
let callbacks;
let adapterName = '';
let stopping = false;
let lifecycle = new AbortController();
let cleanup;
let debug = false;
let debugLevel = 1;
let messages = (message) => Promise.resolve(MyAdapter.W(`Message ${MyAdapter.O(message)} received and no handler defined!`));
function log(level, text) {
    if (adapter?.log) {
        adapter.log[level](typeof text === 'string' ? text : (0, node_util_1.inspect)(text));
    }
    else {
        console.log(`${level}: ${typeof text === 'string' ? text : (0, node_util_1.inspect)(text)}`);
    }
}
function addSState(name, id) {
    const key = typeof name === 'string' ? name : name.en;
    if (!key) {
        return;
    }
    if (!ambiguousNames[key]) {
        if (stateNames[key] && stateNames[key] !== id) {
            stateNames[id] = id;
            ambiguousNames[key] = [id];
            delete stateNames[key];
        }
        else {
            stateNames[key] = id;
        }
    }
    else {
        ambiguousNames[key].push(id);
        stateNames[id] = id;
    }
}
function createAdapter(options, main) {
    // Defer loading adapter-core until the actual entry point is called so utility tests do not require a controller.
    const { Adapter: Constructor } = require('@iobroker/adapter-core');
    callbacks = options;
    stopping = false;
    lifecycle = new AbortController();
    cleanup = undefined;
    blockedTargets.clear();
    adapter = new Constructor({
        ...options,
        name: options.name || adapterName,
    });
    adapter.on('ready', async () => {
        try {
            await MyAdapter.initAdapter();
            if (!stopping) {
                await Promise.resolve(main(adapter));
            }
        }
        catch (error) {
            if (stopping) {
                return;
            }
            adapter.log.error(`Radar2 initialization failed: ${error instanceof Error ? error.message : String(error)}`);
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
                    callbacks.objChange(id, object);
                }
            });
        }
        if (object) {
            objects[id] = object;
            if (object.type !== 'state') {
                delete createdStates[id];
            }
        }
        else {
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
                    Promise.resolve(callbacks.stateChange(id, state)).catch(err => MyAdapter.W(`Error in StateChange for ${id}: ${MyAdapter.O(err)}`));
                }
            });
        }
        if (state) {
            states[id] = state;
        }
        else {
            delete states[id];
            delete stateNames[id];
        }
    });
    adapter.on('message', message => {
        if (!stopping && message && message.command !== 'send' && callbacks.onMessage) {
            void Promise.resolve(callbacks.onMessage(message)).catch(error => adapter.log.warn(String(error)));
        }
        else if (!stopping && message?.message && message.command === 'send') {
            adapter.log.info('send command');
            if (message.callback) {
                adapter.sendTo(message.from, message.command, 'Message received', message.callback);
            }
        }
    });
    adapter.on('unload', async (callback) => {
        await MyAdapter.stop(null, callback);
    });
    return adapter;
}
class MyAdapter {
    static Sequence = Sequence;
    static CacheP = CacheP;
    static HrTime = HrTime;
    static timer = [];
    static get signal() {
        return lifecycle.signal;
    }
    static get AI() {
        return adapter;
    }
    static get adapter() {
        return adapter;
    }
    static get config() {
        return adapter.config;
    }
    static get C() {
        return this.config;
    }
    static get ains() {
        return adapter.namespace;
    }
    static get ain() {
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
    static get debug() {
        return debug;
    }
    static set debug(value) {
        debug = value;
    }
    static get debugLevel() {
        return debugLevel;
    }
    static set debugLevel(value) {
        debugLevel = value;
    }
    static get messages() {
        return messages;
    }
    static set messages(value) {
        messages = value;
    }
    static set addq(value) {
        queue.p = value;
    }
    static init(amodule, options, main) {
        const settings = typeof options === 'string' ? { name: options } : options;
        adapterName = settings.name || 'radar2';
        if (amodule.parent) {
            amodule.exports = (overrides = {}) => createAdapter({ ...settings, ...overrides }, main);
        }
        else {
            createAdapter(settings, main);
        }
    }
    static getObjectList = (...args) => adapter.getObjectListAsync(...args);
    static getForeignState = (...args) => adapter.getForeignStateAsync(...args);
    static setForeignState = adapterMethod('setForeignStateAsync');
    static getState = (...args) => adapter.getStateAsync(...args);
    static setState = adapterMethod('setStateAsync');
    static getStates = (...args) => adapter.getStatesAsync(...args);
    static extendObject = (id, obj) => adapter.extendObjectAsync(id, obj);
    static async removeState(id, options) {
        await adapter.delStateAsync(id, options).catch(this.nop);
        delete states[id];
        await adapter.delObjectAsync(id, options).catch(this.nop);
    }
    static async getObjects(name = '') {
        const prefix = name === '*' ? '' : name;
        const options = { include_docs: true };
        if (name) {
            options.startkey = (name.startsWith('system.') ? '' : this.ain) + prefix;
            options.endkey = `${options.startkey}\u9999`;
        }
        return adapter.getObjectListAsync(options).then(res => res?.rows || [], () => []);
    }
    static async initAdapter() {
        try {
            this.Df('Adapter %s starting.', this.ains);
            Object.assign(states, await adapter.getStatesAsync('*'));
            const rows = await this.getObjects('*');
            if (this.C.forceinit) {
                adapter.log.warn('Ignoring legacy forceinit: existing objects and history settings are preserved during hierarchy migration.');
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
                .getForeignObjectAsync(`system.adapter.${this.ains}`)
                .catch(() => null);
            if (instance?.type === 'instance') {
                this.C.adapterConf = instance.common;
                this.C.loglevel = instance.common.loglevel;
                if (this.C.loglevel === 'debug' || this.C.loglevel === 'silly') {
                    this.debug = true;
                }
            }
            this.D(`${adapter.name} received ${rows.length} objects and ${this.ownKeys(states).length} states, with config ${this.ownKeys(this.C).join(', ')}`);
            this.signal.throwIfAborted();
            await adapter.subscribeStatesAsync('*');
            this.signal.throwIfAborted();
            await adapter.subscribeObjectsAsync('*');
            this.I(`${adapterName} initialization started...`);
        }
        catch (error) {
            if (!stopping) {
                await this.stop(this.E(`${adapterName} Initialization Error:${this.F(error)}`));
            }
        }
    }
    static fullName(id) {
        return this.ain + id;
    }
    static idName(id) {
        return objects[id]?.common?.name ?? id;
    }
    static nop(value) {
        return value;
    }
    static pE(error) {
        MyAdapter.Wf('Promise failed: %O', error);
        return error;
    }
    static D(str, val) {
        if (debug && debugLevel <= Number(debug)) {
            log('debug', `debug: ${str}`);
        }
        return val === undefined ? str : val;
    }
    static Df(...args) {
        if (debug || debugLevel <= Number(debug)) {
            log('debug', debug ? `debug: ${this.f(...args)}` : this.f(...args));
        }
    }
    static F(...args) {
        return (0, node_util_1.format)(...args);
    }
    static f(...args) {
        return (0, node_util_1.format)(...args).replace(/\n\s+/g, ' ');
    }
    static I(str, val) {
        log('info', str);
        return val === undefined ? str : val;
    }
    static W(str, val) {
        log('warn', str);
        return val === undefined ? str : val;
    }
    static E(str, val) {
        log('error', str);
        return val === undefined ? str : val;
    }
    static If(...args) {
        log('info', this.f(...args));
    }
    static Wf(...args) {
        log('warn', this.f(...args));
    }
    static Ef(...args) {
        log('error', this.f(...args));
    }
    static Dr(val, ...args) {
        this.Df(...args);
        return val;
    }
    static Ir(val, ...args) {
        this.If(...args);
        return val;
    }
    static Wr(val, ...args) {
        this.Wf(...args);
        return val;
    }
    static Er(val, ...args) {
        this.Ef(...args);
        return val;
    }
    static J(str, reviewer) {
        if (!str) {
            return str;
        }
        try {
            return JSON.parse(typeof str === 'string' ? str : (0, node_util_1.inspect)(str), reviewer);
        }
        catch (error) {
            return {
                error,
                error_description: `${error instanceof Error ? error.message : (0, node_util_1.inspect)(error)} on string ${typeof str === 'string' ? str : (0, node_util_1.inspect)(str)}`,
            };
        }
    }
    static split(x, s) {
        return String(x)
            .split(s)
            .map(x => x.trim());
    }
    static trim(x) {
        return Array.isArray(x) ? x.map(v => String(v).trim()) : String(x).trim();
    }
    static toNumber(value) {
        return isNaN(Number(value)) ? 0 : Number(value);
    }
    static toInteger(value) {
        return Number.parseInt(String(this.toNumber(value)));
    }
    static clone(value) {
        return JSON.parse(JSON.stringify(value));
    }
    static async nextTick(value) {
        return new Promise(resolve => process.nextTick(() => resolve(value)));
    }
    static async resolve(value) {
        return new Promise(resolve => process.nextTick(() => resolve(value)));
    }
    static async reject(value) {
        await this.nextTick();
        throw value instanceof Error ? value : new Error((0, node_util_1.inspect)(value));
    }
    static async wait(time, arg) {
        // A bounded shutdown race must still settle after lifecycle abort. A controller
        // delay can remain pending during unload, so keep this controller-independent.
        return time < 0 ? this.nextTick(arg) : (0, promises_1.setTimeout)(this.toInteger(time), arg);
    }
    static async Ptime(promise, arg) {
        const start = Date.now();
        if (typeof promise === 'function') {
            promise = promise(arg);
        }
        await Promise.resolve(promise).catch(() => null);
        return Date.now() - start;
    }
    static O(obj, level = 2) {
        return (0, node_util_1.inspect)(obj, { depth: level || 2, colors: false }).replace(/\n\s*/g, '');
    }
    static S(obj, level = 2) {
        return typeof obj === 'string' ? obj : this.O(obj, level);
    }
    static removeEmpty(obj) {
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
            return obj;
        }
        const copy = this.clone(obj);
        for (const key of Object.keys(copy)) {
            if (!copy[key] && typeof copy[key] !== 'boolean') {
                delete copy[key];
            }
        }
        return copy;
    }
    static N(fn, ...args) {
        return setImmediate(fn, ...args);
    }
    static T(value, other) {
        let type = typeof value;
        if (type === 'object') {
            if (Array.isArray(value)) {
                type = 'array';
            }
            else if (value instanceof RegExp) {
                type = 'regexp';
            }
            else if (value === null) {
                type = 'null';
            }
        }
        else if (type === 'number' && Number.isNaN(value)) {
            type = 'NaN';
        }
        return other === undefined ? type : this.T(other) === type;
    }
    static locDate(date) {
        const timezone = new Date().getTimezoneOffset() * 60000;
        return date instanceof Date
            ? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
            : typeof date === 'string'
                ? new Date(Date.parse(date) - timezone)
                : !Number.isNaN(Number(date))
                    ? new Date(Number(date) - timezone)
                    : new Date(Date.now() - timezone);
    }
    static dateTime(date) {
        return this.locDate(date).toISOString().slice(0, -5).replace('T', '@');
    }
    static obToArray(obj) {
        return Object.values(obj);
    }
    static ownKeys(obj) {
        return this.T(obj) === 'object' ? Object.getOwnPropertyNames(obj) : [];
    }
    static ownKeysSorted(obj) {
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
    static async poll(task, interval, signal = this.signal) {
        if (!Number.isFinite(interval) || interval <= 0 || interval > 2_147_483_647) {
            this.W(`Ignoring invalid polling interval: ${interval} ms`);
            return;
        }
        let waitMs = interval;
        while (!signal.aborted) {
            try {
                await (0, promises_1.setTimeout)(waitMs, undefined, { signal });
            }
            catch (error) {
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
            }
            catch (error) {
                if (!signal.aborted) {
                    this.W(`Polling cycle failed: ${this.O(error)}`);
                }
            }
            // On overrun wait for the next full interval; no back-to-back catch-up cycles.
            const remaining = interval - (performance.now() - started);
            waitMs = remaining > 0 ? remaining : interval;
        }
    }
    static async stop(dostop, callback) {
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
                }
                finally {
                    await callbacks?.onStop?.(dostop);
                }
            })().catch(error => {
                this.W(`Adapter cleanup failed: ${this.O(error)}`);
            });
        }
        await cleanup;
        if (callback) {
            callback();
        }
        else if (first) {
            this.I(`Adapter disconnected and stopped with dostop(${(0, node_util_1.inspect)(dostop)})`);
            const code = typeof dostop === 'number' ? Math.max(dostop, 0) : dostop ? 1 : 0;
            adapter.terminate(code);
        }
    }
    static c2p = node_util_1.promisify;
    static async exec(command) {
        const test = command.startsWith('!');
        const signal = this.signal;
        signal.throwIfAborted();
        return new Promise((resolve, reject) => (0, node_child_process_1.exec)(test ? command.slice(1) : command, { timeout: 60_000, signal }, (error, stdout, stderr) => {
            if (signal.aborted || (error && (test || error.killed))) {
                return reject(Object.assign(error ?? new Error('Command aborted'), { stderr }));
            }
            resolve(stdout);
        }));
    }
    static async get(url, retry) {
        const options = typeof retry === 'object' ? retry : {};
        let tries = this.toInteger(typeof retry === 'object' ? retry.retry || 1 : retry);
        const requestedTimeout = Number(options.timeout);
        const timeout = Number.isFinite(requestedTimeout) && requestedTimeout > 0 ? Math.min(15_000, requestedTimeout) : 15_000;
        const lifecycleSignal = this.signal;
        while (tries >= 0) {
            lifecycleSignal.throwIfAborted();
            // The absolute request deadline also covers DNS/connect and a response that
            // keeps sending small chunks, where Axios's socket timeout alone is insufficient.
            const signal = options.signal instanceof AbortSignal
                ? AbortSignal.any([lifecycleSignal, options.signal, AbortSignal.timeout(timeout)])
                : AbortSignal.any([lifecycleSignal, AbortSignal.timeout(timeout)]);
            try {
                return (await (0, axios_1.default)(url, { ...options, timeout, signal })).data;
            }
            catch (error) {
                if (lifecycleSignal.aborted || options.signal?.aborted || tries <= 0) {
                    throw error;
                }
            }
            finally {
                tries--;
            }
        }
        return null;
    }
    static equal(a, b) {
        if (a == b) {
            return true;
        }
        const ta = this.T(a), tb = this.T(b);
        if (ta === tb && ['array', 'function', 'object'].includes(ta)) {
            return JSON.stringify(a) === JSON.stringify(b);
        }
        return ta === 'string' && ['array', 'function', 'object'].includes(tb) && a === this.O(b);
    }
    /** Re-check replacement states at runtime: a user may have changed them since startup. */
    static async checkMigrationTarget(localId, existing, allowMissing) {
        if (!(0, objectHierarchy_1.isMigrationTarget)(localId)) {
            return true;
        }
        try {
            if (existing) {
                (0, objectHierarchy_1.validateTargetState)(localId, existing);
            }
            else if (!allowMissing) {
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
        }
        catch (error) {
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
    static async changeState(id, value, options) {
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
        const state = { val: value, ack: confirmed, ...(ts === undefined ? {} : { ts }) };
        const previous = states[fullId] ?? (await adapter.getStateAsync(localId));
        if (previous && !always && Object.is(previous.val, value) && previous.ack === confirmed) {
            return previous;
        }
        if (stopping) {
            return null;
        }
        if ((0, objectHierarchy_1.isMigrationTarget)(localId)) {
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
    static async myGetState(id) {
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
    static async makeState(ido, value, ack, always, define) {
        if (stopping) {
            return null;
        }
        const options = typeof ack === 'object' ? { ...ack } : { ack };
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
        const { native, id: _id, val: _val, ...common } = description;
        const type = (typeof value === 'object' ? 'mixed' : typeof value);
        const meta = (0, objectHierarchy_1.stateDefinition)(localId);
        const object = {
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
        if (existing && !(0, objectHierarchy_1.isDefaultName)(existing.common.name, localId, this.ains)) {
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
            if ((0, objectHierarchy_1.currencyRateUnit)(localId)) {
                // Existing currency metadata is intentionally updated only by the narrow unit helper.
                if (!(await (0, objectHierarchy_1.ensureCurrencyRateUnit)(adapter, localId, this.signal))) {
                    return null;
                }
            }
            else {
                await adapter.extendObjectAsync(localId, {
                    type: 'state',
                    common: object.common,
                    native: object.native,
                });
            }
        }
        else {
            await adapter.setObjectNotExistsAsync(localId, object);
            // setObjectNotExists may have lost a race to a conflicting user-created object.
            if ((0, objectHierarchy_1.currencyRateUnit)(localId) && !(await (0, objectHierarchy_1.ensureCurrencyRateUnit)(adapter, localId, this.signal))) {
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
    static async isLinuxApp(name) {
        return ((0, node_os_1.platform)() === 'linux' &&
            this.exec(`!which ${name}`).then(x => x.length >= name.length, () => false));
    }
}
function adapterMethod(name) {
    return ((...args) => Reflect.apply(adapter[name], adapter, args));
}
module.exports = MyAdapter;
//# sourceMappingURL=fjadapter-core.js.map