"""Start a frozen plan. Never read project configuration here."""
import os
import re
import sys
import subprocess


def directory(path):
    flags = os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open('/', flags)
    for component in path.split('/')[1:]:
        child = os.open(component, flags, dir_fd=fd)
        os.close(fd)
        fd = child
    s = os.fstat(fd)
    # Birth time disambiguates a deleted checkout whose inode was recycled.
    birth = subprocess.check_output(['/run/current-system/sw/bin/stat', '-Lc', '%w', f'/proc/self/fd/{fd}'],
                                    pass_fds=(fd,), env={'TZ':'UTC'}, text=True).strip()
    if birth == '-':
        raise ValueError('mount source must provide a creation timestamp')
    return fd, [s.st_dev, s.st_ino, birth, s.st_uid, s.st_gid, s.st_mode]


def launch(plan):
    args = sys.argv[1:] or ['serve', '--token', os.urandom(16).hex()]
    if len(args) != 3 or args[:2] != ['serve', '--token'] or not re.fullmatch('[0-9a-f]{32}', args[2]):
        sys.exit('invalid pi-env invocation')
    if os.getuid() != plan['uid']:
        sys.exit('owner changed: review again')
    os.chdir('/')
    os.umask(0o077)
    argv = plan['argv']
    for source, target, readonly, expected in plan['mounts']:
        fd, identity = directory(source)
        if identity != expected or os.fstat(fd).st_uid != os.getuid():
            sys.exit('mounted folder changed: review again')
        os.set_inheritable(fd, True)
        argv.extend(['--ro-bind-fd' if readonly else '--bind-fd', str(fd), target])
    command = plan['command']
    if plan['network']:
        from network import start_proxy
        command = start_proxy(plan['network'], argv, sys.executable, plan['state']) + command
    if plan['store']:
        from overlay import join_store
        join_store(plan['store'], argv)
    os.execve(argv[0], argv + ['--chdir', '/workspace', '--'] + command + args, {})
