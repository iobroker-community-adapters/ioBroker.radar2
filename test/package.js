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
