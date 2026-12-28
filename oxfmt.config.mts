import config from '@iobroker/ox-config/oxfmt.config.mjs';

export default {
    ...config,
    ignorePatterns: [
        ...config.ignorePatterns,
        '.*/',
        '/build/',
        '/admin/',
        '/admin_n/',
        '/www/',
        '/lib/',
        '/test/',
        '**/*.test.js',
        '**/adapter-config.d.ts',
        '/src/lib/ble-gateway-client.ts',
    ],
};
