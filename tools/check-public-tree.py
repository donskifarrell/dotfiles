"""Check the Git index before publishing. Report paths, never matching text."""

import ipaddress
import re
import subprocess
import sys


PRIVATE = {
    '.claude/settings.local.json',
    'docs/dotfiles-security-audit.md',
    'docs/private-history-cleanup.md',
    '.pi/workflow/tasks/dotfiles-audit.md',
    '.pi/workflow/tasks/host-hardening.md',
}
TOKEN = re.compile(
    rb'-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|AGE-SECRET-KEY-1[A-Z0-9]{20}'
    rb'|gh[pours]_\w{30}|github_pat_\w{40}|tskey-\w+-[\w-]{20}|sk-(?:ant-|proj-)?[\w-]{32}'
)


def issues(path, data):
    if path in PRIVATE:
        yield 'local file'
    if TOKEN.search(data):
        yield 'possible private key or token'
    if path.endswith('facter.json') and re.search(rb'"serial"\s*:|/by-id/', data):
        yield 'hardware identifier'
    if path.endswith(('.md', '.nix', '.json')):
        for candidate in re.findall(rb'\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b', data):
            try:
                address = ipaddress.IPv4Address(candidate.decode())
            except ValueError:
                continue
            if address.is_global and not address.is_multicast:
                yield 'public IPv4 address'
                break


def main():
    errors = 0
    for entry in subprocess.check_output(['git', 'ls-files', '-sz']).split(b'\0'):
        if not entry:
            continue
        header, name = entry.split(b'\t', 1)
        mode, oid, stage = header.split()
        if stage != b'0':
            sys.exit('Resolve merge conflicts before checking the index.')
        if mode == b'160000':
            continue
        path = name.decode(errors='replace')
        data = subprocess.check_output(['git', 'cat-file', 'blob', oid])
        for reason in issues(path, data):
            print(f'{path}: {reason}')
            errors += 1
    print(f'Public tree: {errors} finding(s)')
    return int(errors != 0)


if __name__ == '__main__':
    sys.exit(main())
