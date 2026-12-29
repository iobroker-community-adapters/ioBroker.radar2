import config from '@iobroker/ox-config/oxfmt.config.mjs';

export default {
    ...config,
    ignorePatterns: [
        ...config.ignorePatterns,
        '.*/',
        '/build/',
        '/admin/',
        '/www/',
        '/lib/',
        '/test/',
        '**/*.test.js',
        '**/adapter-config.d.ts',
        '/src/lib/ble-gateway-client.ts',
    ],
};
