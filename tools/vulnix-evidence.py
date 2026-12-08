"""Collect local context for df's abhaile scan. Run from the dotfiles checkout."""

import hashlib
import ipaddress
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path


NIX = ['nix', '--extra-experimental-features', 'nix-command', '--offline']
STORE = re.compile(r'(?:/nix/store/)?([0-9abcdfghijklmnpqrsvwxyz]{32}-[A-Za-z0-9+._?=-]+)')
PORTS = {22, 631, 873, 3000, 5353}
UNITS = ['cups.service', 'cups.socket', 'cups-browsed.service', 'avahi-daemon.service',
         'NetworkManager.service', 'dhcpcd.service', 'nghttpx.service', 'grafana.service',
         'ovs-vswitchd.service', 'sshd.service', 'rsyncd.service']


def store(value):
    m = STORE.fullmatch(value) if isinstance(value, str) else None
    if not m:
        raise ValueError('invalid Nix store path')
    return '/nix/store/' + m[1]


def query(args, *, accept_unit_status=False):
    try:
        result = subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=180)
        # systemctl may return nonzero for a mixed list containing a missing unit.
        if not (accept_unit_status and 'LoadState=' in result.stdout):
            result.check_returncode()
        return result.stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise RuntimeError(f'{args[0]} {args[1]} failed ({type(exc).__name__})') from None


def graph(root, info):
    parents = {root: None}
    users = defaultdict(set)
    queue = deque([root])
    while queue:
        parent = queue.popleft()
        for ref in info[parent]['references']:
            child = store(ref)
            if child != parent:
                users[child].add(parent)
            if child not in parents:
                parents[child] = parent
                queue.append(child)
    return parents, users


def chain(path, parents):
    result = []
    while path is not None:
        result.append(path)
        path = parents[path]
    return result[::-1]


def recipe(drv):
    data = json.loads(query(NIX + ['derivation', 'show', drv]))
    entries = data.get('derivations', data)
    d = next(v for k, v in entries.items() if store(k) == drv)
    attrs = d.get('structuredAttrs') or d['env']
    patches = attrs.get('patches', [])
    if isinstance(patches, str):
        patches = patches.split()
    return {
        'system': d['system'],
        'src': attrs.get('src') if isinstance(attrs.get('src'), str) and STORE.fullmatch(attrs['src']) else None,
        'declared_patch_paths': [store(p) for p in patches if isinstance(p, str) and STORE.fullmatch(p)],
        'declared_outputs': [store(o['path']) for o in d['outputs'].values() if o.get('path')],
    }


def listeners(output):
    result = set()
    for line in output.splitlines():
        proto, _, _, _, local, *_ = line.split()
        addr, port = local.rsplit(':', 1)
        if not port.isdecimal() or int(port) not in PORTS:
            continue
        addr = addr.strip('[]').split('%')[0]
        ip = None if addr == '*' else ipaddress.ip_address(addr)
        scope = 'wildcard' if ip is None or ip.is_unspecified else 'loopback' if ip.is_loopback else 'non-loopback'
        result.add((proto, int(port), scope))
    return sorted(result)


def mapped_outputs(wanted, proc=Path('/proc')):
    """Only emit store owners, never PIDs, arguments, or mapped filenames."""
    loaded = defaultdict(set)
    unreadable = 0
    for process in proc.iterdir():
        if not process.name.isdecimal():
            continue
        try:
            exe = os.readlink(process / 'exe').split('/')
            owner = exe[3] if exe[:3] == ['', 'nix', 'store'] else '(non-store executable)'
            with (process / 'maps').open(errors='replace') as maps:
                for line in maps:
                    fields = line.rstrip().split(maxsplit=5)
                    if len(fields) == 6 and fields[5].startswith('/nix/store/'):
                        output = '/'.join(fields[5].split('/')[:4])
                        if output in wanted:
                            loaded[output].add(owner)
        except OSError:
            unreadable += 1
    return {p: sorted(v) for p, v in loaded.items()}, unreadable


def collect(report, current):
    root = store(report['closure'])
    if root != current:
        raise ValueError('report closure differs from /run/current-system; run the daily scan first')
    info = json.loads(query(NIX + ['path-info', '--recursive', '--json', '--json-format', '1', root]))
    parents, users = graph(root, info)
    by_drv = defaultdict(set)
    for path in parents:
        drv = info[path].get('deriver')
        if isinstance(drv, str) and STORE.fullmatch(drv):
            by_drv[store(drv)].add(path)
    records = []
    for row in report['packages']:
        drv = store(row['derivation'])
        if not drv.endswith('.drv'):
            raise ValueError('expected .drv in original scan')
        r = {k: row[k] for k in ('pname', 'version', 'affected_by', 'cvssv3_basescore')}
        r['derivation'] = drv
        outputs = by_drv[drv].copy()
        try:
            r['recipe'] = recipe(drv)
            outputs.update(set(r['recipe']['declared_outputs']) & parents.keys())
        except (RuntimeError, ValueError, KeyError, StopIteration):
            r['recipe_error'] = 'derivation unavailable or unsupported; patch status unknown'
        r['live_outputs'] = [dict(path=p, shortest_chain=chain(p, parents), direct_consumers=sorted(users[p]))
                             for p in sorted(outputs)]
        records.append(r)
    evidence = {k: report[k] for k in ('closure', 'scanned_at', 'skipped_paths')}
    evidence.update(collected_at=datetime.now(timezone.utc).isoformat(), packages=records)
    wanted = {o['path'] for r in records for o in r['live_outputs']}
    mapped, unreadable = mapped_outputs(wanted)
    evidence.update(observed_mapped_outputs=mapped, unreadable_or_exited_processes=unreadable)
    try:
        raw = query(['systemctl', 'show', '--property=Id,LoadState,ActiveState', *UNITS], accept_unit_status=True)
        evidence['units'] = [dict(line.split('=', 1) for line in block.splitlines()) for block in raw.strip().split('\n\n') if block]
    except (RuntimeError, ValueError) as exc:
        evidence['units_error'] = str(exc)
    try:
        evidence['listener_ports_checked'] = sorted(PORTS)
        evidence['selected_listeners'] = listeners(query(['ss', '-Hlnut']))
    except (RuntimeError, ValueError) as exc:
        evidence['listeners_error'] = str(exc)
    return evidence


def main():
    if os.geteuid() == 0:
        raise ValueError('run as df, not root')
    state = Path(os.environ.get('XDG_STATE_HOME') or Path.home() / '.local/state') / 'vulnix-scan'
    dest = Path('.direnv/vulnix-evidence.json')
    if not Path('modules/den/hosts/abhaile.nix').is_file() or not dest.parent.is_dir():
        raise ValueError('run from the dotfiles checkout with .direnv present')
    result = collect(json.loads((state / 'abhaile.json').read_text()), str(Path('/run/current-system').resolve(strict=True)))
    result['checkout_lock_sha256'] = hashlib.sha256(Path('flake.lock').read_bytes()).hexdigest()
    result['scan_error_marker_present'] = (state / 'abhaile.error.json').exists()
    if str(Path('/run/current-system').resolve(strict=True)) != result['closure']:
        raise ValueError('system generation changed during collection; retry with a matching scan')
    with tempfile.NamedTemporaryFile(mode='w', dir=dest.parent, delete=False) as tmp:
        try:
            json.dump(result, tmp, indent=1)
            tmp.write('\n')
            tmp.close()
            os.replace(tmp.name, dest)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    print(f'{len(result["packages"])} package rows -> {dest} (private; not uploaded)')


if __name__ == '__main__':
    try:
        main()
    except (KeyError, OSError, RuntimeError, ValueError) as error:
        sys.exit(f'vulnix-evidence: {error}')
