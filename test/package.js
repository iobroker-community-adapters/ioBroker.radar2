const path = require('path');
const { tests } = require('@iobroker/testing');

// Validate the package files
tests.packageFiles(path.join(__dirname, '..'));

describe('Linux system dependencies', () => {
    it('declares ping and ARP discovery utilities for installation by ioBroker on Linux only', () => {
        const assert = require('node:assert/strict');
        assert.deepEqual(require('../io-package.json').common.osDependencies, {linux:['iputils-ping','arp-scan']});
    });
});

describe('Migration warning', () => {
    it('requires explicit agreement when upgrading to the new data point hierarchy', () => {
        const assert = require('node:assert/strict');
        const fs = require('node:fs');
        const rule = require('../io-package.json').common.messages[0];
        assert.deepEqual(rule.condition, {operand:'and', rules:['installed','oldVersion<3.0.0-0','newVersion>=3.0.0-0']});
        assert.deepEqual(rule.buttons, ['agree','cancel']);
        assert.equal(rule.level, 'warn');
        for (const key of ['title','text','linkText']) {
            assert.deepEqual(Object.keys(rule[key]).sort(), ['en','de','ru','pt','nl','fr','it','es','pl','uk','zh-cn'].sort());
            assert.ok(Object.values(rule[key]).every(value=>typeof value==='string' && value.trim()));
        }
        assert.equal(rule.link,'https://github.com/iobroker-community-adapters/ioBroker.radar2#migration-of-parent-states');
        assert.ok(fs.readFileSync(require('node:path').join(__dirname,'..','README.md'),'utf8').includes('<a id="migration-of-parent-states"></a>'));
    });
});
