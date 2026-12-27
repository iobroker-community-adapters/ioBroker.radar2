import { stateDefinition } from './objectHierarchy';
import { configuredServiceRows } from './serviceConfig';

type Store = Pick<
    ioBroker.Adapter,
    | 'namespace'
    | 'getAdapterObjectsAsync'
    | 'getObjectAsync'
    | 'getObjectListAsync'
    | 'getForeignObjectAsync'
    | 'delObjectAsync'
    | 'log'
>;

/**
 * Normalize exactly as radar2 does, including names ending in a dash.
 *
 * @param config
 */
export function configuredDeviceIds(config: unknown): Set<string> | null {
    if (!Array.isArray(config)) {
        return null;
    }
    const ids = new Set<string>();
    for (const entry of config) {
        if (!entry || typeof entry.name !== 'string') {
            return null;
        }
        const name = entry.name.trim().replace(/[\s.]/g, '_');
        const id = name.replace(/-$/, '');
        // An invalid or ambiguous configuration must not trigger deletion.
        if (name.length < 2 || !id || ids.has(id)) {
            return null;
        }
        ids.add(id);
    }
    return ids;
}

/**
 * Only a previously configured device with its original adapter metadata is a deletion candidate.
 *
 * @param adapter
 * @param config
 * @param signal
 */
export async function cleanupRemovedDevices(adapter: Store, config: unknown, signal: AbortSignal): Promise<void> {
    const configured = configuredDeviceIds(Array.isArray(config) ? config : configuredServiceRows(config));
    if (!configured) {
        return;
    }
    const prefix = `${adapter.namespace}.`;
    const from = `system.adapter.${adapter.namespace}`;
    const objects = await adapter.getAdapterObjectsAsync();
    const protectedObject = (obj: ioBroker.Object) =>
        obj.from !== from ||
        !!obj.nonEdit ||
        !!obj.common.dontDelete ||
        (obj.type === 'state' && (!!obj.common.alias || obj.common.write));
    const stillRemoved = async (id: string) => {
        signal.throwIfAborted();
        const instance = await adapter.getForeignObjectAsync(from);
        const live = instance?.type === 'instance' ? configuredDeviceIds(configuredServiceRows(instance.native)) : null;
        return (
            !!live && !live.has(id) && live.size === configured.size && [...configured].every((key) => live.has(key))
        );
    };
    const hasChildren = async (id: string) => {
        const children = await adapter.getObjectListAsync({
            startkey: `${prefix}${id}.`,
            endkey: `${prefix}${id}/`,
            include_docs: false,
        });
        return children.rows.length > 0;
    };
    for (const [full, root] of Object.entries(objects)) {
        signal.throwIfAborted();
        if (!full.startsWith(prefix)) {
            continue;
        }
        const id = full.slice(prefix.length);
        if (
            id.includes('.') ||
            configured.has(id) ||
            ['info', '_ExternalNetwork', '_uIPs', '_uBTs', '_allHere', '_isHere', '_notHere', '_nHere'].includes(id) ||
            /^_UWZ\d*$/.test(id)
        ) {
            continue;
        }
        const radar = root.native?.radar2 as { id?: string; type?: string } | undefined;
        if (
            root.type !== 'channel' ||
            radar?.id !== id ||
            !['IP', 'BT', 'URL', 'ECB', 'printer'].includes(radar.type || '') ||
            protectedObject(root) ||
            root.native.radar2HierarchyMigration?.complete === false
        ) {
            continue;
        }
        try {
            if (!(await stillRemoved(id))) {
                continue;
            }
            const subtree = Object.keys(objects)
                .filter((key) => key.startsWith(`${full}.`))
                .sort((a, b) => b.length - a.length);
            for (const key of [...subtree, full]) {
                const relative = key.slice(prefix.length);
                const snapshot = objects[key];
                // Unknown/custom objects and protected objects are deliberately not deleted.
                const expected =
                    key === full ||
                    (radar.type === 'printer' && relative === `${id}.ink` && snapshot.type === 'channel') ||
                    (snapshot.type === 'state' &&
                        !!stateDefinition(relative) &&
                        (radar.type === 'printer' ||
                            radar.type === 'ECB' ||
                            (relative.split('.').length === 2 && /\._(here|lastHere|whatHere|nHere)$/.test(relative))));
                if (
                    !expected ||
                    protectedObject(snapshot) ||
                    snapshot.native?.radar2HierarchyMigration?.complete === false
                ) {
                    continue;
                }
                if (!(await stillRemoved(id))) {
                    break;
                }
                const currentRoot = await adapter.getObjectAsync(id);
                if (!currentRoot || JSON.stringify(currentRoot) !== JSON.stringify(root)) {
                    break;
                }
                if (await hasChildren(relative)) {
                    continue;
                }
                const current = await adapter.getObjectAsync(relative);
                // Recheck identity and metadata immediately before a non-recursive removal.
                if (!current || protectedObject(current) || JSON.stringify(current) !== JSON.stringify(snapshot)) {
                    continue;
                }
                // The live config can change during the asynchronous object/child reads.
                // Recheck immediately before the non-recursive removal. The controller
                // does not expose an atomic compare-and-delete across these objects.
                if (!(await stillRemoved(id))) {
                    break;
                }
                signal.throwIfAborted();
                await adapter.delObjectAsync(relative, { recursive: false });
                adapter.log.info(`Removed obsolete device object ${prefix}${relative}`);
            }
        } catch (error) {
            signal.throwIfAborted();
            adapter.log.warn(`Could not completely remove obsolete device ${prefix}${id}: ${String(error)}`);
        }
    }
}
