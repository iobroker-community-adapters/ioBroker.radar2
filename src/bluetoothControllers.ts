import { readdir } from 'node:fs/promises';

/**
 * Read the Linux kernel's controller inventory without opening any Bluetooth socket.
 *
 * @param platform Node host platform, not the browser platform.
 * @param readEntries Injectable filesystem inventory reader.
 */
export async function listBluetoothControllers(
    platform: NodeJS.Platform = process.platform,
    readEntries: (path: string) => Promise<string[]> = readdir,
): Promise<{ status: 'ok' | 'unavailable'; ids: string[] }> {
    if (platform !== 'linux') {
        return { status: 'unavailable', ids: [] };
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const entries = await Promise.race([
            readEntries('/sys/class/bluetooth'),
            new Promise<never>((_, reject) => {
                // Bound the in-flight inventory request even when ioBroker unload
                // cancels its timers; this read has no adapter-owned resources.
                timer = setTimeout(() => reject(new Error('Controller inventory timeout')), 2000);
            }),
        ]);
        const ids = [
            ...new Set(entries.filter(entry => /^hci(?:0|[1-9]\d{0,8})$/.test(entry)).map(entry => entry.slice(3))),
        ];
        ids.sort((a, b) => Number(a) - Number(b));
        return { status: 'ok', ids };
    } catch {
        return { status: 'unavailable', ids: [] };
    } finally {
        clearTimeout(timer);
    }
}
