/* global $, sendTo, _ */
function initBluetoothPermission() {
    function initPermission(options) {
        var button = $('#' + options.button);
        var status = $('#' + options.status);
        function show(key) { status.text(_(key)); }
        function request(command, message, done) {
            var complete = false;
            var timer = setTimeout(function () {
                if (!complete) { complete = true; show('Bluetooth permission unavailable'); button.prop('disabled', true); }
            }, 20000);
            sendTo(null, command, message, function (result) {
                if (complete) return;
                complete = true;
                clearTimeout(timer);
                done(result);
            });
        }
        function check() {
            button.prop('disabled', true);
            show('Bluetooth permission checking');
            request(options.read, {}, function (result) {
                if (!result || typeof result.missing !== 'boolean') { show('Bluetooth permission unavailable'); return; }
                button.prop('disabled', !result.missing);
                show(result.missing ? options.missing : options.noError);
            });
        }
        button.off('click.radar2').on('click.radar2', function () {
            if (!window.confirm(_(options.confirm))) return;
            button.prop('disabled', true);
            show('Bluetooth permission checking');
            request(options.repair, 'confirm', function (result) {
                var code = result && result.status;
                show(code === 'ok' ? 'Bluetooth permission repaired' :
                    code === 'denied' ? 'Bluetooth permission denied' : 'Bluetooth permission failed');
                if (code !== 'ok') button.prop('disabled', false);
            });
        });
        check();
    }
    initPermission({
        button: 'repair-bluetooth-permission', status: 'bluetooth-permission-status',
        read: 'getBluetoothPermissionStatus', repair: 'repairL2pingPermission',
        confirm: 'Confirm Bluetooth permission', missing: 'Bluetooth permission missing',
        noError: 'Bluetooth permission no error'
    });
    initPermission({
        button: 'repair-hcitool-permission', status: 'hcitool-permission-status',
        read: 'getHcitoolPermissionStatus', repair: 'repairHcitoolPermission',
        confirm: 'Confirm hcitool permission', missing: 'hcitool permission missing',
        noError: 'hcitool permission no error'
    });
    initPermission({
        button: 'repair-arp-permission', status: 'arp-permission-status',
        read: 'getArpScanPermissionStatus', repair: 'repairArpScanPermission',
        confirm: 'Confirm ARP scan permission', missing: 'ARP scan permission missing',
        noError: 'ARP scan permission no error'
    });
}
