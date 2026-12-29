'use strict';

const assert = require('node:assert/strict');
const { BleGatewayClient, BleGatewayTimeoutError } = require('../build/lib/ble-gateway-client');
const { adapterTimers } = require('./fixtures/adapterTimers.cjs');

describe('BLE Gateway client timers', () => {
    let timers, client, adapter, commands;
    beforeEach(() => {
        timers = adapterTimers();
        commands = [];
        adapter = {
            setTimeout: timers.setTimeout,
            clearTimeout: timers.clearTimeout,
            sendTo(_instance, command, _message, callback) {
                commands.push(command);
                callback({});
            },
            subscribeForeignStatesAsync: async () => {},
            unsubscribeForeignStatesAsync: async () => {},
            getForeignStateAsync: async () => ({val:true}),
            log: {info() {}, warn() {}, error() {}, debug() {}},
        };
        client = new BleGatewayClient(adapter);
    });
    afterEach(async () => {
        try {
            await client.destroy();
        } finally {
            timers.stop();
        }
    });

    it('uses the controller timer for re-subscription and cancels it before re-sending on destroy', async () => {
        await client.subscribe('test', {}, () => {});
        client.handleStateChange('system.adapter.ble-gateway.0.alive', {val:false});
        client.handleStateChange('system.adapter.ble-gateway.0.alive', {val:true});
        assert.equal(timers.size, 1);
        assert.deepEqual(commands, ['subscribe']);
        await client.destroy();
        assert.equal(timers.size, 0);
        timers.fireAll();
        assert.deepEqual(commands, ['subscribe', 'unsubscribe']);
    });

    it('still bounds an unanswered request when the controller refuses timers during unload', async () => {
        timers.stop();
        adapter.sendTo = () => {};
        await assert.rejects(client.request('unsubscribe', {}, 20), BleGatewayTimeoutError);
        assert.equal(timers.scheduled, 0);
        adapter.sendTo = (_instance, _command, _message, callback) => callback({});
    });

    it('executes a scheduled re-subscription while the adapter is running', async () => {
        await client.subscribe('test', {}, () => {});
        client.handleStateChange('system.adapter.ble-gateway.0.alive', {val:false});
        client.handleStateChange('system.adapter.ble-gateway.0.alive', {val:true});
        timers.fireAll();
        assert.deepEqual(commands, ['subscribe', 'subscribe']);
        assert.equal(timers.size, 0);
    });
});
