'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { permissionManualCommand, permissionCapabilities } = require('../src-admin/src/permissionManualCommand.ts');
const { permissionPlatformGuide } = require('../src-admin/src/permissionPlatformGuide.ts');

describe('Manual system permission command', () => {
    it('never offers Linux commands in Windows/macOS instructions', () => {
        for (const lang of ['en','de','ru','pt','nl','fr','it','es','pl','uk','zh-cn']) {
            for (const utility of Object.keys(permissionCapabilities)) {
                for (const platform of ['win32','darwin','freebsd']) {
                    const guide = permissionPlatformGuide(platform, utility, lang);
                    assert.ok(guide && !guide.includes('setcap'));
                }
            }
        }
        assert.match(permissionPlatformGuide('win32','hcitool','de'), /Windows/);
        assert.match(permissionPlatformGuide('darwin','l2ping','de'), /macOS/);
        assert.match(permissionPlatformGuide('darwin','arp-scan','de'), /IP-Adresse/);
    });

    it('has valid shell syntax and fails closed before touching permissions (all tools mocked)', function () {
        this.timeout(20000);
        if (process.platform === 'win32' || !fs.existsSync('/bin/sh')) this.skip();
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'radar-manual-command-'));
        const marker=path.join(dir,'changed');
        const stub=(name,body)=>fs.writeFileSync(path.join(dir,name),'#!/bin/sh\n'+body+'\n',{mode:0o755});
        try {
            stub('uname','echo "${MOCK_PLATFORM:-Linux}"');
            stub('id','echo 0');
            stub('realpath','printf "%s\\n" "$1"');
            stub('stat','if [ "$2" = "%u" ]; then echo "${MOCK_OWNER:-0}"; else echo "${MOCK_MODE:-755}"; fi');
            stub('getcap','if [ "${MOCK_GETCAP_ERROR:-0}" = 1 ]; then exit 1; fi; if [ -f "$MOCK_MARKER" ]; then cat "$MOCK_MARKER"; elif [ "${MOCK_EXISTING:-0}" = 1 ]; then echo "$1 cap_net_raw=p"; fi');
            stub('setcap','printf "%s %s\\n" "$2" "$1" > "$MOCK_MARKER"');
            for (const utility of Object.keys(permissionCapabilities)) stub(utility,'if [ "${MOCK_LIBCAP:-1}" = 1 ]; then echo "Built with libcap POSIX.1e capability support"; else echo "No support"; fi');
            for (const [utility,capability] of Object.entries(permissionCapabilities)) {
                const command=permissionManualCommand(utility);
                assert.equal(spawnSync('/bin/sh',['-n'],{input:command,encoding:'utf8'}).status,0);
                // Replace only the environment and conventional directory patterns; run the body
                // with non-privileged fake tools. No real sudo or setcap is ever invoked.
                const body=command.split("<<'RADAR2'\n")[1].replace(/\nRADAR2$/,'').replace('PATH=/usr/bin:/usr/sbin:/bin:/sbin','PATH='+dir+':/usr/bin:/bin').replaceAll('/usr/bin/"$1"',dir+'/"$1"');
                const run=(overrides={})=>{
                    fs.rmSync(marker,{force:true});
                    return spawnSync('/bin/sh',['-eu'],{input:body,encoding:'utf8',env:{...process.env,MOCK_MARKER:marker,...overrides}});
                };
                for (const failure of [{MOCK_PLATFORM:'Darwin'},{MOCK_OWNER:'1000'},{MOCK_MODE:'775'},{MOCK_EXISTING:'1'},{MOCK_GETCAP_ERROR:'1'},...(utility==='arp-scan'?[{MOCK_LIBCAP:'0'}]:[])]) {
                    const result=run(failure);
                    assert.notEqual(result.status,0,JSON.stringify(failure));
                    assert.ok(!fs.existsSync(marker),JSON.stringify(failure));
                }
                const result=run();
                assert.equal(result.status,0,result.stderr);
                assert.equal(fs.readFileSync(marker,'utf8').trim(),path.join(dir,utility)+' '+capability);
            }
        } finally { fs.rmSync(dir,{recursive:true,force:true}); }
    });
});
