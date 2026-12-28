import config from '@iobroker/ox-config';

export default {
    ...config,
    ignorePatterns: [
        ...(config.ignorePatterns ?? []),
        '.*/',
        '/build/',
        '/admin/',
        '/admin_n/',
        '/www/',
        '/lib/',
        '/test/',
        '**/*.test.js',
        '**/adapter-config.d.ts',
        '/src/lib/ble-gateway-client.ts', // upstream source vendored verbatim from ioBroker.ble-gateway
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
