import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const frontend = join(root, 'src-admin');
const files = [
    'src-admin/build.mjs',
    'src-admin/package.json',
    'src-admin/package-lock.json',
    'src-admin/tsconfig.json',
    'src-admin/vite.config.ts',
    'src-admin/index.html',
    'src/discoverySelection.ts',
    'src/bluetoothConfig.ts',
    'src/deviceRowValidation.ts',
    'src/weatherWarningConfig.ts',
    'src/printerIntervals.ts',
    'src/servicePollIntervals.ts',
    'src/standardAwayDelay.ts',
];

function collect(path) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) {
            collect(child);
        } else if (entry.isFile() && entry.name !== '.DS_Store') {
            files.push(relative(root, child));
        }
    }
}
collect(join(frontend, 'src'));

// Deterministic identity for every frontend input and locked dependency graph.
// Both the HTTP module URL and federation remote name must change: Admin's
// ConfigCustom remembers promises by URL, federation also caches by name.
const hash = createHash('sha256');
hash.update(process.version);
for (const file of files.sort()) {
    const bytes = readFileSync(join(root, file));
    hash.update(`${file}\0${bytes.length}\0`);
    hash.update(bytes);
}
const id = hash.digest('hex').slice(0, 20);
const remote = `Radar2Discovery_${id}`;
const directory = join(root, 'admin', 'discovery');
const output = join(directory, id);
const configFile = join(root, 'admin', 'jsonConfig.json');
const schema = JSON.parse(readFileSync(configFile, 'utf8'));
const expected = new Map([
    ['Discovery', 1],
    ['DeviceEditor', 1],
    ['ControllerChoice', 1],
    ['DeviceRowsValidation', 2],
    ['KnownIpChips', 1],
    ['KnownBluetoothChips', 1],
    ['PermissionDiagnostics', 1],
]);
function update(node) {
    if (!node || typeof node !== 'object') {
        return;
    }
    if (
        node.type === 'custom' &&
        typeof node.name === 'string' &&
        /^Radar2Discovery(?:_[a-f0-9]+)?\/Components\//.test(node.name)
    ) {
        const component = node.name.split('/').at(-1);
        const remaining = expected.get(component) || 0;
        if (!remaining) {
            throw Error(`Unexpected or duplicate Radar2 component: ${component}`);
        }
        if (remaining === 1) {
            expected.delete(component);
        } else {
            expected.set(component, remaining - 1);
        }
        node.name = `${remote}/Components/${component}`;
        node.url = `discovery/${id}/customComponents.js`;
    }
    for (const child of Object.values(node)) {
        update(child);
    }
}
update(schema);
if (expected.size) {
    throw Error(`Missing component references: ${[...expected.keys()].join(', ')}`);
}

process.env.RADAR2_ADMIN_BUILD_ID = id;
process.chdir(frontend);
await build();
if (!existsSync(join(output, 'customComponents.js')) || !existsSync(join(output, 'mf-manifest.json'))) {
    throw Error('Missing generated federation output');
}

// Publish the schema only after the referenced build succeeded. Do not retain
// previous generated artifacts in newly packed archives.
const temporary = `${configFile}.tmp`;
writeFileSync(temporary, `${JSON.stringify(schema, null, 2)}\n`);
renameSync(temporary, configFile);
const oldLayout = new Set([
    'customComponents.js',
    'index.html',
    'mf-manifest.json',
    'mf-stats.json',
    '.vite',
    'assets',
]);
for (const item of readdirSync(directory)) {
    if (item !== id && (oldLayout.has(item) || /^[a-f0-9]{20}$/.test(item))) {
        rmSync(join(directory, item), { recursive: true, force: true });
    }
}
console.log(`Radar2 Admin federation: ${remote} → discovery/${id}/customComponents.js`);
