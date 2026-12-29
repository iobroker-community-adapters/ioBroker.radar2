import config from '@iobroker/ox-config';

export default {
    ...config,
    ignorePatterns: [
        ...(config.ignorePatterns ?? []),
        '.*/',
        '/build/',
        '/admin/',
        '/www/',
        '/lib/',
        '/test/',
        '**/*.test.js',
        '**/adapter-config.d.ts',
        '/src/lib/ble-gateway-client.ts', // upstream ioBroker.ble-gateway source with adapter-managed retry timer
    ],
    rules: {
        ...config.rules,
        'typescript/explicit-function-return-type': 'off',
        'typescript/explicit-module-boundary-types': 'off',
        'typescript/no-require-imports': [
            'error',
            {
                allowAsImport: true,
                allow: [
                    '^@iobroker/adapter-core$',
                    '^xml2js$',
                    '^ping$',
                    '^net-ping$',
                    '^@abandonware/noble$',
                    '^@stoprocent/noble$',
                    '^\\.\\./lib/vendors\\.json$',
                ],
            },
        ],
    },
};
