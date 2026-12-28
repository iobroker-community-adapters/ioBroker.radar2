import react from '@vitejs/plugin-react';
import commonjs from 'vite-plugin-commonjs';
import { federation } from '@module-federation/vite';
import { moduleFederationShared } from '@iobroker/gui-components/modulefederation.admin.config';
import { readFileSync } from 'node:fs';

const buildId = process.env.RADAR2_ADMIN_BUILD_ID;
if (!buildId || !/^[a-f0-9]{20}$/.test(buildId)) {
    throw new Error('Use npm run build to create a fingerprinted Admin bundle.');
}

const config = {
    plugins: [
        federation({
            manifest: true,
            name: `Radar2Discovery_${buildId}`,
            filename: 'customComponents.js',
            exposes: { './Components': './src/Components.tsx' },
            remotes: {},
            shared: Object.fromEntries(
                Object.entries(moduleFederationShared(JSON.parse(readFileSync('./package.json', 'utf8'))))
                    .filter(([name]) => name !== '@iobroker/json-config')
                    .map(([name, config]) => [name, { ...config, import: false }]),
            ),
            dts: false,
        }),
        react(),
        commonjs(),
    ],
    resolve: { tsconfigPaths: true },
    base: './',
    build: {
        target: 'chrome89',
        outDir: `../admin/discovery/${buildId}`,
        emptyOutDir: true,
    },
};

export default config;
