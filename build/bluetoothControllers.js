"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listBluetoothControllers = listBluetoothControllers;
const promises_1 = require("node:fs/promises");
/**
 * Read the Linux kernel's controller inventory without opening any Bluetooth socket.
 *
 * @param platform Node host platform, not the browser platform.
 * @param readEntries Injectable filesystem inventory reader.
 */
async function listBluetoothControllers(platform = process.platform, readEntries = promises_1.readdir) {
    if (platform !== 'linux') {
        return { status: 'unavailable', ids: [] };
    }
    let timer;
    try {
        const entries = await Promise.race([
            readEntries('/sys/class/bluetooth'),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Controller inventory timeout')), 2000);
            }),
        ]);
        const ids = [
            ...new Set(entries.filter((entry) => /^hci(?:0|[1-9]\d{0,8})$/.test(entry)).map((entry) => entry.slice(3))),
        ];
        ids.sort((a, b) => Number(a) - Number(b));
        return { status: 'ok', ids };
    }
    catch {
        return { status: 'unavailable', ids: [] };
    }
    finally {
        clearTimeout(timer);
    }
}
//# sourceMappingURL=bluetoothControllers.js.map