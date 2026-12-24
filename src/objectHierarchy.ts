import type {} from '@iobroker/types';

/** All state IDs except the former value-bearing parents remain stable. */
export type RadarKind = 'IP' | 'BT' | 'URL' | 'ECB' | 'printer';
type Name = ioBroker.StringOrTranslated;
type StateDefinition = Pick<ioBroker.StateCommon, 'name' | 'type' | 'role' | 'read' | 'write'>;
type ObjectStore = Pick<
    ioBroker.Adapter,
    | 'namespace'
    | 'getObjectAsync'
    | 'getStateAsync'
    | 'getAdapterObjectsAsync'
    | 'setObjectAsync'
    | 'setObjectNotExistsAsync'
    | 'extendObjectAsync'
    | 'setStateAsync'
    | 'delStateAsync'
    | 'log'
>;

export interface ParentPlan {
    id: string;
    name: Name;
    /** A direct child that replaces the former value of the parent. */
    target: string;
    native?: Record<string, unknown>;
}

interface MigrationRecord {
    version: 1;
    target: string;
    previousCommon: ioBroker.StateCommon;
    previousState: ioBroker.State | null;
    previousAcl?: ioBroker.StateACL;
    complete: boolean;
}

const label = (en: string, de: string): Name => ({ en, de });
const definition = (name: Name, type: ioBroker.CommonType, role: string): StateDefinition => ({
    name,
    type,
    role,
    read: true,
    write: false,
});

const INK_COLORS: Readonly<Record<string, Name>> = {
    K: label('Black ink', 'Schwarze Tinte'),
    BK: label('Black ink', 'Schwarze Tinte'),
    C: label('Cyan ink', 'Cyan-Tinte'),
    M: label('Magenta ink', 'Magenta-Tinte'),
    Y: label('Yellow ink', 'Gelbe Tinte'),
    PB: label('Photo black ink', 'Fotoschwarze Tinte'),
    LC: label('Light cyan ink', 'Hellcyan-Tinte'),
    LM: label('Light magenta ink', 'Hellmagenta-Tinte'),
    G: label('Gray ink', 'Graue Tinte'),
};

/**
 * Meaningful localizable names and types, without changing the existing payload formats.
 *
 * @param id
 */
export function stateDefinition(id: string): StateDefinition | undefined {
    const text = (en: string, de: string) => definition(label(en, de), 'string', 'text');
    switch (id) {
        case 'info.connection':
            return definition(label('Adapter connected', 'Adapter verbunden'), 'boolean', 'indicator.connected');
        case '_allHere':
            return text('All detected devices', 'Alle erkannten Geräte');
        case '_isHere':
            return text('Present devices', 'Anwesende Geräte');
        case '_notHere':
            return text('Absent devices', 'Abwesende Geräte');
        case '_nHere':
            return definition(label('Number of present devices', 'Anzahl anwesender Geräte'), 'number', 'value');
        case '_ExternalNetwork.ip':
            return text('External IP address', 'Externe IP-Adresse');
        // Existing format uses a local date string or numeric 0 if disconnected.
        case '_ExternalNetwork.lastChanged':
            return definition(label('External IP last changed', 'Letzte Änderung der externen IP'), 'mixed', 'state');
        case '_uIPs.list':
            return text('Unknown IP addresses', 'Unbekannte IP-Adressen');
        case '_uBTs.list':
            return definition(label('Unknown Bluetooth addresses', 'Unbekannte Bluetooth-Adressen'), 'string', 'json');
        case '_UWZ':
            return text('Weather warnings', 'Unwetterwarnungen');
    }
    const warning = /^_UWZ(\d+)$/.exec(id);
    if (warning) {
        return text(`Weather warning ${Number(warning[1]) + 1}`, `Unwetterwarnung ${Number(warning[1]) + 1}`);
    }
    if (id.startsWith('_uIPs.')) {
        return text(`Unknown IP device: ${id.slice(6)}`, `Unbekanntes IP-Gerät: ${id.slice(6)}`);
    }
    if (id.startsWith('_uBTs.')) {
        return text(`Unknown Bluetooth device: ${id.slice(6)}`, `Unbekanntes Bluetooth-Gerät: ${id.slice(6)}`);
    }
    const parts = id.split('.');
    switch (parts.at(-1)) {
        case '_here':
            return definition(label('Present', 'Anwesend'), 'boolean', 'indicator');
        case '_lastHere':
            return text('Last seen', 'Zuletzt erkannt');
        case '_whatHere':
            return text('Detection method (IP/Bluetooth)', 'Erkennungsmethode (IP/Bluetooth)');
        case '_nHere':
            return definition(label('Consecutive detections', 'Aufeinanderfolgende Erkennungen'), 'number', 'value');
    }
    if (parts[0]?.startsWith('ECB-') && parts.length === 2) {
        if (parts[1] === 'date') {
            return definition(label('Exchange rate date', 'Datum der Wechselkurse'), 'string', 'date');
        }
        if (/^[A-Z]{3}$/.test(parts[1])) {
            return definition(
                label(`EUR to ${parts[1]} exchange rate`, `Wechselkurs EUR zu ${parts[1]}`),
                'number',
                'value',
            );
        }
    }
    if (parts[0]?.startsWith('HP-')) {
        if (parts.length === 2 && parts[1] === 'lastUpdate') {
            return text('Last printer update', 'Letzte Druckerabfrage');
        }
        if (parts.length === 3 && parts[1] === 'ink') {
            if (parts[2] === 'summary') {
                return text('Ink level summary', 'Zusammenfassung der Tintenstände');
            }
            const color = INK_COLORS[parts[2].toUpperCase()];
            return definition(
                color ?? label(`Ink cartridge ${parts[2]}`, `Tintenpatrone ${parts[2]}`),
                'string',
                'text',
            );
        }
    }
    return undefined;
}

export function isDefaultName(name: Name | undefined, id: string, namespace: string): boolean {
    if (!name) {
        return true;
    }
    if (id === 'info.connection' && name === 'If connected to Meross Cloud') {
        return true;
    }
    const automatic = (value: string) => value === id || value === `${namespace}.${id}`;
    return typeof name === 'string' ? automatic(name) : Object.values(name).every(automatic);
}

export const FIXED_PARENTS: readonly ParentPlan[] = [
    { id: '_ExternalNetwork', name: label('External network', 'Externes Netzwerk'), target: '_ExternalNetwork.ip' },
    { id: '_uIPs', name: label('Unknown IP devices', 'Unbekannte IP-Geräte'), target: '_uIPs.list' },
    { id: '_uBTs', name: label('Unknown Bluetooth devices', 'Unbekannte Bluetooth-Geräte'), target: '_uBTs.list' },
];

export function deviceParents(
    id: string,
    kind: RadarKind,
    name: string,
    native?: Record<string, unknown>,
): ParentPlan[] {
    const target = kind === 'ECB' ? `${id}.date` : kind === 'printer' ? `${id}.lastUpdate` : `${id}._here`;
    const plans: ParentPlan[] = [{ id, name, target, native }];
    if (kind === 'printer') {
        plans.push({ id: `${id}.ink`, name: label('Ink cartridges', 'Tintenpatronen'), target: `${id}.ink.summary` });
    }
    return plans;
}

function commonForChannel(name: Name, old?: ioBroker.Object): ioBroker.ChannelCommon {
    // Keep display and protection settings, but never leave state-specific metadata on a channel.
    const common: ioBroker.ChannelCommon = { name };
    if (old?.common.desc !== undefined) {
        common.desc = old.common.desc;
    }
    if (old?.common.icon !== undefined) {
        common.icon = old.common.icon;
    }
    if (old?.common.color !== undefined) {
        common.color = old.common.color;
    }
    if (old?.common.expert) {
        common.expert = true;
    }
    if (old?.common.dontDelete) {
        common.dontDelete = true;
    }
    return common;
}

/**
 * ioBroker uses hexadecimal Unix-style access bits (owner/group/everyone read = 0x444).
 *
 * @param oldAcl
 * @param targetAcl
 * @param permission
 */
function safeToCopyToExistingTarget(
    oldAcl: ioBroker.StateACL | undefined,
    targetAcl: ioBroker.StateACL | undefined,
    permission: 'object' | 'state',
): boolean {
    if (!oldAcl) {
        return true;
    }
    if (!targetAcl) {
        return false;
    }
    if (!Number.isInteger(oldAcl[permission]) || !Number.isInteger(targetAcl[permission])) {
        return false;
    }
    const targetRead = targetAcl[permission] & 0x444;
    if ((targetRead & ~(oldAcl[permission] & 0x444)) !== 0) {
        return false;
    }
    if ((targetRead & 0x400) !== 0 && targetAcl.owner !== oldAcl.owner) {
        return false;
    }
    return (targetRead & 0x40) === 0 || targetAcl.ownerGroup === oldAcl.ownerGroup;
}

/**
 * Migrate the object at a former parent-state ID in place. Never recursively delete an object.
 * The old state and metadata are retained in the parent's native migration record before conversion;
 * a restart after an interruption can finish the operation without losing the previous value.
 */
export class ObjectHierarchy {
    constructor(private readonly adapter: ObjectStore) {}

    async ensureParent(plan: ParentPlan): Promise<void> {
        const { id, target } = plan;
        if (!target.startsWith(`${id}.`) || target.slice(id.length + 1).includes('.')) {
            throw new Error(`Invalid hierarchy migration ${id} -> ${target}`);
        }
        const targetDefinition = stateDefinition(target);
        if (!targetDefinition) {
            throw new Error(`Missing definition for ${target}`);
        }
        const old = await this.adapter.getObjectAsync(id);
        const currentTarget = await this.adapter.getObjectAsync(target);
        if (currentTarget && currentTarget.type !== 'state') {
            throw new Error(`Cannot use ${target}: object is not a state`);
        }
        if (old && old.type !== 'state' && old.type !== 'channel' && old.type !== 'device' && old.type !== 'folder') {
            throw new Error(`Cannot use ${id}: unexpected object type ${old.type}`);
        }

        const channelName = isDefaultName(old?.common?.name, id, this.adapter.namespace) ? plan.name : old!.common.name;
        let migration: MigrationRecord | undefined;
        if (old?.type === 'state') {
            if (old.nonEdit || old.common.alias || old.common.dontDelete) {
                throw new Error(`Refusing to convert protected/alias state ${id}`);
            }
            if (old.acl && (!Number.isInteger(old.acl.object) || !Number.isInteger(old.acl.state))) {
                throw new Error(`Refusing to convert ${id} with an invalid ACL`);
            }
            // Snapshot before changing the object type. Do not remove any child states.
            migration = {
                version: 1,
                target,
                previousCommon: old.common,
                previousState: (await this.adapter.getStateAsync(id)) ?? null,
                ...(old.acl ? { previousAcl: old.acl } : {}),
                complete: false,
            };
            // Backup contains the previous value. A channel reader must never gain access to data
            // that previously had stricter state permissions than object metadata.
            const acl = old.acl
                ? { owner: old.acl.owner, ownerGroup: old.acl.ownerGroup, object: old.acl.object & old.acl.state }
                : undefined;
            await this.adapter.setObjectAsync(id, {
                type: 'channel',
                common: commonForChannel(channelName, old),
                native: { ...old.native, ...plan.native, radar2HierarchyMigration: migration },
                ...(acl ? { acl } : {}),
            });
            this.adapter.log.warn(
                `Migrating legacy state ${this.adapter.namespace}.${id} to ${this.adapter.namespace}.${target}; update references to the old state.`,
            );
        } else if (old) {
            const record = old.native?.radar2HierarchyMigration as MigrationRecord | undefined;
            if (record?.version === 1 && record.target === target && !record.complete) {
                migration = record;
            }
            if (isDefaultName(old.common.name, id, this.adapter.namespace) || plan.native) {
                await this.adapter.extendObjectAsync(id, { common: { name: channelName }, native: plan.native ?? {} });
            }
        } else {
            await this.adapter.setObjectNotExistsAsync(id, {
                type: 'channel',
                common: { name: plan.name },
                native: plan.native ?? {},
            });
        }

        if (!migration) {
            return;
        }
        // On an existing installation, the _here state already holds the same value. Keep that value and its custom options.
        const previous = migration.previousCommon;
        const priorCustom = previous.custom ?? {};
        const targetCustom = currentTarget?.common.custom ?? {};
        const missingSettings = Object.fromEntries(
            Object.entries(priorCustom).filter(([key]) => !(key in targetCustom)),
        );
        if (!currentTarget) {
            await this.adapter.setObjectNotExistsAsync(target, {
                type: 'state',
                common: { ...targetDefinition, ...(Object.keys(priorCustom).length ? { custom: priorCustom } : {}) },
                native: {},
                ...(migration.previousAcl ? { acl: migration.previousAcl } : {}),
            });
        } else if (Object.keys(missingSettings).length) {
            if (safeToCopyToExistingTarget(migration.previousAcl, currentTarget.acl, 'object')) {
                await this.adapter.extendObjectAsync(target, { common: { custom: missingSettings } });
            } else {
                this.adapter.log.warn(
                    `Not copying custom settings from ${id} to the less restricted object ${target}; they remain in the protected migration record.`,
                );
            }
        }
        if (Object.keys(priorCustom).some((key) => key in targetCustom)) {
            this.adapter.log.warn(
                `Both ${id} and ${target} have custom settings. Existing child settings remain unchanged; old settings are preserved in the channel migration record.`,
            );
        }
        const targetValue = await this.adapter.getStateAsync(target);
        if ((targetValue == null || targetValue.val == null) && migration.previousState) {
            if (!currentTarget || safeToCopyToExistingTarget(migration.previousAcl, currentTarget.acl, 'state')) {
                const { val, ack, ts, lc, q } = migration.previousState;
                await this.adapter.setStateAsync(target, { val, ack, ts, lc, ...(q === undefined ? {} : { q }) });
                const restored = await this.adapter.getStateAsync(target);
                if (!restored || !Object.is(restored.val, val)) {
                    throw new Error(`Could not restore the former value of ${id} to ${target}`);
                }
            } else {
                this.adapter.log.warn(
                    `Not copying the old value of ${id} to the less restricted state ${target}; it remains in the protected migration record.`,
                );
            }
        }

        // Delete only the now-orphaned value, never the object or any nested data points.
        await this.adapter.delStateAsync(id);
        await this.adapter.extendObjectAsync(id, {
            native: { radar2HierarchyMigration: { ...migration, complete: true } },
        });
    }

    /** Repair existing adapter-owned parents, including disabled/removed devices retained from older releases. */
    async repairExisting(): Promise<void> {
        const objects = await this.adapter.getAdapterObjectsAsync();
        const ownPrefix = `${this.adapter.namespace}.`;
        const plans = new Map<string, ParentPlan>();
        for (const plan of FIXED_PARENTS) {
            if (objects[ownPrefix + plan.id]) {
                plans.set(plan.id, plan);
            }
        }
        for (const [full, object] of Object.entries(objects)) {
            if (!full.startsWith(ownPrefix)) {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            const radar = object.native?.radar2 as { type?: RadarKind; name?: string } | undefined;
            if (!id.includes('.') && radar?.type && ['IP', 'BT', 'URL', 'ECB', 'printer'].includes(radar.type)) {
                for (const plan of deviceParents(id, radar.type, radar.name || id)) {
                    if (objects[ownPrefix + plan.id]) {
                        plans.set(plan.id, plan);
                    }
                }
            } else if (
                !id.includes('.') &&
                object.type === 'state' &&
                isDefaultName(object.common.name, id, this.adapter.namespace)
            ) {
                // Some legacy installations never saved native.radar2. Recognize only the exact old layout
                // and adapter-generated names; do not convert arbitrary user-created objects.
                const has = (suffix: string) => !!objects[`${full}.${suffix}`];
                const kind: RadarKind | undefined =
                    object.common.type === 'boolean' && has('_here') && (has('_lastHere') || has('_nHere'))
                        ? 'IP'
                        : id.startsWith('HP-') && has('ink')
                          ? 'printer'
                          : id.startsWith('ECB-') &&
                              Object.keys(objects).some(
                                  (key) => key.startsWith(`${full}.`) && /^[A-Z]{3}$/.test(key.slice(full.length + 1)),
                              )
                            ? 'ECB'
                            : undefined;
                if (kind) {
                    for (const plan of deviceParents(id, kind, id)) {
                        if (objects[ownPrefix + plan.id]) {
                            plans.set(plan.id, plan);
                        }
                    }
                }
            }
        }
        // Parent first, then nested printer container.
        for (const plan of [...plans.values()].sort((a, b) => a.id.length - b.id.length)) {
            try {
                await this.ensureParent(plan);
            } catch (error) {
                this.adapter.log.warn(
                    `Legacy migration of ${plan.id} requires attention: ${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
        const parentIds = new Set<string>();
        for (const full of Object.keys(objects)) {
            if (!full.startsWith(ownPrefix)) {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            for (let dot = id.indexOf('.'); dot >= 0; dot = id.indexOf('.', dot + 1)) {
                parentIds.add(id.slice(0, dot));
            }
        }
        for (const id of parentIds) {
            if (objects[ownPrefix + id]?.type === 'state' && !plans.has(id)) {
                this.adapter.log.warn(
                    `Leaving unrecognized state with children ${ownPrefix}${id} unchanged; verify ownership before migrating it.`,
                );
            }
        }
        // Existing leaf IDs and user-customized display names remain intact.
        for (const [full, object] of Object.entries(objects)) {
            if (!full.startsWith(ownPrefix) || object.type !== 'state') {
                continue;
            }
            const id = full.slice(ownPrefix.length);
            if (plans.has(id)) {
                continue;
            }
            const def = stateDefinition(id);
            if (def && isDefaultName(object.common.name, id, this.adapter.namespace)) {
                await this.adapter.extendObjectAsync(id, { common: { name: def.name } });
            }
        }
    }
}
