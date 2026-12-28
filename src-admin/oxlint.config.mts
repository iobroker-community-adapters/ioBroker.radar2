import { esmConfig, reactConfig } from '@iobroker/ox-config';

export default {
    ...reactConfig,
    options: undefined,
    extends: [...esmConfig.extends, ...reactConfig.extends],
    ignorePatterns: [...(reactConfig.ignorePatterns ?? []), '/build/', '/dist/'],
    rules: {
        ...reactConfig.rules,
        'react/react-in-jsx-scope': 'off',
        'typescript/explicit-function-return-type': 'off',
        'typescript/explicit-module-boundary-types': 'off',
    },
};
