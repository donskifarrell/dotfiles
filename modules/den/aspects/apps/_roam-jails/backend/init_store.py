"""Run only inside Bubblewrap. Never open private Nix metadata from the host."""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys

with open('/nix/var/initialise', 'a') as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    marker = Path('/nix/var/seed')
    seed = Path('/run/registration')
    stamp = str(seed.stat().st_mtime_ns)
    if not marker.exists() or marker.read_text() != stamp:
        with seed.open('rb') as data:
            subprocess.run(['nix-store', '--load-db'], stdin=data, stdout=sys.stderr, check=True)
        marker.write_text(stamp)
    pending, roots = json.loads(sys.argv[1])
    if pending and any(not Path(p).exists() for p in roots):
        subprocess.run(pending, cwd='/', stdout=sys.stderr, check=True)
        if any(not Path(p).exists() for p in roots):
            sys.exit('package resolution changed; review again')
os.execvp(sys.argv[2], sys.argv[2:])
