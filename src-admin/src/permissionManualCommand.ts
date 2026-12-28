/** The only system utilities and exact capabilities permitted by the adapter. */
export const permissionCapabilities = {
    l2ping: 'cap_net_raw=ep',
    hcitool: 'cap_net_admin,cap_net_raw=ep',
    'arp-scan': 'cap_net_raw=p',
} as const;
export type PermissionUtility = keyof typeof permissionCapabilities;

/**
 * An explicitly copied, manually run Linux command. It never trusts a user-provided
 * path or overwrites pre-existing capabilities. The GUI never executes this command.
 */
export function permissionManualCommand(utility: PermissionUtility): string {
    if (!Object.hasOwn(permissionCapabilities, utility)) {
        throw new Error('Unsupported utility');
    }
    const capability = permissionCapabilities[utility];
    const lines = [
        'if [ "$(id -u)" = 0 ]; then',
        '  radar_admin() { /bin/sh "$@"; }',
        'else',
        '  radar_admin() { sudo /bin/sh "$@"; }',
        'fi',
        "radar_admin -eu <<'RADAR2'",
        'PATH=/usr/bin:/usr/sbin:/bin:/sbin',
        'export PATH LC_ALL=C',
        'cd /',
        'fail() { echo "Repair stopped. Contact your host administrator." >&2; exit 1; }',
        '[ "$(uname -s)" = Linux ] && [ "$(id -u)" = 0 ] || fail',
        'trusted() {',
        '  p=$(realpath "$(command -v "$1")") || return 1',
        '  case "$p" in /usr/bin/"$1"|/usr/sbin/"$1"|/bin/"$1"|/sbin/"$1") ;; *) return 1;; esac',
        '  [ -f "$p" ] && [ -x "$p" ] || return 1',
        '  q=$p',
        '  while :; do',
        '    [ "$(stat -c %u "$q")" = 0 ] || return 1',
        '    m=$(stat -c %a "$q") || return 1',
        '    case "$m" in *[2367][0-7]|*[0-7][2367]) return 1;; esac',
        '    [ "$q" = / ] && break',
        '    q=$(dirname "$q")',
        '  done',
        '  printf "%s\\n" "$p"',
        '}',
        `p=$(trusted ${utility}) || fail`,
        'get=$(trusted getcap) || fail',
        'set=$(trusted setcap) || fail',
        ...(utility === 'arp-scan'
            ? [
                  'version=$("$p" --version) || fail',
                  'printf "%s\\n" "$version" | grep -qi "Built with libcap POSIX.1e capability support" || fail',
              ]
            : []),
        'existing=$("$get" "$p") || fail',
        '[ -z "$existing" ] || fail',
        `"$set" ${capability} "$p" || fail`,
        'result=$("$get" "$p") || fail',
        `[ "$result" = "$p ${capability}" ] || fail`,
        'echo "Permission applied. Wait for the next scan."',
        'RADAR2',
    ];
    return lines.join('\n');
}
