'use strict';

// Mirror the js-controller timer contract: pending callbacks are cleared during unload,
// and new managed timers are refused while stopping.
function adapterTimers() {
    const pending = new Map();
    const timers = {
        scheduled: 0,
        stopping: false,
        get size() { return pending.size; },
        setTimeout(callback, timeout) {
            if (timers.stopping) return undefined;
            ++timers.scheduled;
            const handle = setTimeout(() => {
                pending.delete(handle);
                callback();
            }, timeout);
            pending.set(handle, callback);
            return handle;
        },
        clearTimeout(handle) {
            clearTimeout(handle);
            pending.delete(handle);
        },
        fireAll() {
            for (const [handle, callback] of [...pending]) {
                timers.clearTimeout(handle);
                callback();
            }
        },
        stop() {
            timers.stopping = true;
            for (const handle of pending.keys()) timers.clearTimeout(handle);
        },
    };
    return timers;
}

function installAdapterTimers(A) {
    const original = Object.getOwnPropertyDescriptor(A, 'adapter');
    const timers = adapterTimers();
    Object.defineProperty(A, 'adapter', { configurable: true, get: () => timers });
    return { timers, restore() { timers.stop(); Object.defineProperty(A, 'adapter', original); } };
}

module.exports = { adapterTimers, installAdapterTimers };
