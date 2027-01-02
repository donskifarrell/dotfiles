"""Share one overlay mount between concurrent connections, not their other namespaces."""
import ctypes
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import time


def mount(source, target, kind, flags, options):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.mount(source, os.fsencode(target), kind, flags, options):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err), target)


def hold(base):
    uid, gid = os.getuid(), os.getgid()
    os.unshare(os.CLONE_NEWUSER)
    Path('/proc/self/setgroups').write_text('deny')
    Path('/proc/self/uid_map').write_text(f'0 {uid} 1')
    Path('/proc/self/gid_map').write_text(f'0 {gid} 1')
    os.unshare(os.CLONE_NEWNS)
    mount(None, '/', None, 0x4000 | 0x40000, None)  # MS_REC | MS_PRIVATE
    os.chdir(base)
    mount(b'overlay', 'merged', b'overlay', 0, b'lowerdir=/nix/store,upperdir=upper,workdir=work,userxattr')
    print(json.dumps([os.getpid(), os.stat('/proc/self/ns/mnt').st_ino]), flush=True)
    sys.stdout.close()
    with open('users', 'rb') as users:
        while True:
            time.sleep(1)
            try:
                fcntl.flock(users, fcntl.LOCK_EX | fcntl.LOCK_NB)
                (base / 'holder').unlink(missing_ok=True)
                return
            except BlockingIOError:
                continue


def join_store(path, argv):
    base = Path(path)
    with open(base / 'setup', 'a') as setup:
        fcntl.flock(setup, fcntl.LOCK_EX)
        users = os.open(base / 'users', os.O_CREAT | os.O_RDWR, 0o600)
        fcntl.flock(users, fcntl.LOCK_SH)
        record = base / 'holder'
        if record.exists():
            pid, expected = json.loads(record.read_text())
            try:
                stale = os.stat(f'/proc/{pid}/ns/mnt').st_ino != expected
            except (FileNotFoundError, PermissionError):
                stale = True
            if stale:
                # No other connection can still hold the previous mount.
                fcntl.flock(users, fcntl.LOCK_EX | fcntl.LOCK_NB)
                record.unlink(missing_ok=True)
                fcntl.flock(users, fcntl.LOCK_SH)
        if not record.exists():
            proc = subprocess.Popen([sys.executable, '-I', __file__, path], stdin=subprocess.DEVNULL,
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
            line = proc.stdout.readline()
            if not line:
                sys.exit('cannot mount private Nix overlay; check user namespaces and filesystem support')
            record.write_bytes(line)
        pid, expected = json.loads(record.read_text())
        user = os.open(f'/proc/{pid}/ns/user', os.O_RDONLY)
        mnt = os.open(f'/proc/{pid}/ns/mnt', os.O_RDONLY)
        if os.fstat(mnt).st_ino != expected:
            sys.exit('store namespace changed; refusing stale mount')
        argv.extend(['--sync-fd', str(users), '--uid', str(os.getuid()), '--gid', str(os.getgid())])
        os.set_inheritable(users, True)
        os.setns(user, os.CLONE_NEWUSER)
        os.setns(mnt, os.CLONE_NEWNS)


if __name__ == '__main__':
    hold(Path(sys.argv[1]))
