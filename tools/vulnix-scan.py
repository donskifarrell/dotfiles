"""Daily local reports for the two active system closures, run by df's user timer."""

import json
import os
import re
import subprocess as sp
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryFile


def closure(host):
    if host == "abhaile":
        return str(Path("/run/current-system").resolve(strict=True))
    path = sp.check_output([
        "ssh", "-oBatchMode=yes", "-oStrictHostKeyChecking=yes", "-oConnectTimeout=15",
        "-oForwardAgent=no", "-oClearAllForwardings=yes", "eachtrach", "readlink -f /run/current-system",
    ], text=True, timeout=30).strip()
    if not re.fullmatch(r"/nix/store/[0-9a-z]{32}-nixos-system-eachtrach-[\w.+-]+", path, re.ASCII):
        raise ValueError("unexpected running system path from eachtrach")
    if not Path(path).is_dir():
        raise ValueError("deployed eachtrach closure is not in the local store")
    return path


def findings(report):
    return {(row['pname'], cve) for row in report for cve in row['affected_by']}


def scan(path):
    # The pinned scanner only discloses skipped runtime paths at debug level.
    with TemporaryFile() as log:
        result = sp.run(["vulnix", "-vv", "--json", "--closure", path], stdout=sp.PIPE,
                        stderr=log, text=True, timeout=5400, check=False)
        if result.returncode not in (0, 2) or not result.stdout.strip():
            log.seek(max(0, log.tell() - 2048))
            raise ValueError(f"Vulnix exited {result.returncode}: {log.read().decode(errors='replace')}")
        log.seek(0)
        skipped = sum(b'Skipping closure path without deriver:' in line for line in log)
    # Vulnix 1.12.5 uses status 2 for both findings and operational errors.
    rows = json.loads(result.stdout)
    if not isinstance(rows, list) or bool(findings(rows)) != (result.returncode == 2):
        raise ValueError("inconsistent Vulnix JSON report and exit status")
    return rows, skipped


def save(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, indent=2) + '\n')
    tmp.replace(path)


def notify(host, message):
    print(f"{host}: {message}", flush=True)
    sp.run(["notify-send", "--app-name=Vulnix", f"Vulnix: {host}", message], check=True, timeout=15)


def main():
    state = Path(os.environ['STATE_DIRECTORY'])
    failed = False
    for host in ('abhaile', 'eachtrach'):
        report = state / f'{host}.json'
        error = state / f'{host}.error.json'
        now = datetime.now(timezone.utc).isoformat()
        try:
            path = closure(host)
            rows, skipped = scan(path)
            previous = json.loads(report.read_text()) if report.exists() else {}
            new = findings(rows) - findings(previous.get('packages', []))
            save(report, dict(scanned_at=now, closure=path, skipped_paths=skipped, packages=rows))
            error.unlink(missing_ok=True)
            changes = []
            if new:
                changes.append(f"{len(new)} new package/CVE matches")
            if skipped > previous.get('skipped_paths', 0):
                changes.append(f"partial scan: {skipped} store paths lacked derivations")
            message = f"{'; '.join(changes)}. See {report}" if changes else None
        except (OSError, ValueError, TypeError, KeyError, sp.SubprocessError) as exc:
            failed = True
            save(error, dict(failed_at=now, error=str(exc)))
            print(f"{host}: scan failed; see {error}", file=sys.stderr)
            continue  # The unit's OnFailure handler notifies once, even for an exec failure.
        if message:
            try:
                notify(host, message)
            except (OSError, sp.SubprocessError) as exc:
                failed = True
                print(f"Notification unavailable: {exc}", file=sys.stderr)
    return int(failed)


if __name__ == '__main__':
    sys.exit(main())
