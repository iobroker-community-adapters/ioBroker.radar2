// ioBroker eslint template configuration file for js and ts files
// Please note that esm or react based modules need additional modules loaded.
import config from '@iobroker/eslint-config';

export default [
    ...config,
    {
        // specify files to exclude from linting here
        ignores: [
            '.dev-server/',
            '.vscode/',
            '*.test.js',
            'test/**/*.js',
            '*.config.mjs',
            'build',
            'admin/build',
            'admin/words.js',
            'admin/admin.d.ts',
            'admin/blockly.js',
            '**/adapter-config.d.ts',
            'src/lib/ble-gateway-client.ts', // upstream source vendored verbatim from ioBroker.ble-gateway
        ],
    },
    {
        // you may disable some 'jsdoc' warnings - but using jsdoc is highly recommended
        // as this improves maintainability. jsdoc warnings will not block buiuld process.
        rules: {
            // Strict TypeScript checks parameters and infers return types from implementations.
            '@typescript-eslint/explicit-function-return-type': 'off',
            '@typescript-eslint/explicit-module-boundary-types': 'off',
            // These modules are loaded lazily or are legacy CommonJS packages.
            '@typescript-eslint/no-require-imports': ['error', {
                allowAsImport: true,
                allow: ['^@iobroker/adapter-core$', '^xml2js$', '^ping$', '^net-ping$', '^@abandonware/noble$', '^@stoprocent/noble$', '^\.\./lib/vendors\.json$'],
            }],
            // 'jsdoc/require-jsdoc': 'off',
            // 'jsdoc/require-param-description': 'off',
            // 'jsdoc/require-returns-description': 'off',
            // 'jsdoc/require-returns-check': 'off',
        },
    },
];