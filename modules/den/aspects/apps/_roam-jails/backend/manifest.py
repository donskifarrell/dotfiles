import hashlib
import json
import os
import re
import stat


def _manifest_parse(text):
    tokens = iter(t for t in re.findall(
        r'#[^\n]*|"[ A-Za-z0-9._+~/\-]*"|[A-Za-z0-9]+|\S', text
    ) if not t.startswith('#'))
    token = next(tokens, '')

    def take(expected=None):
        nonlocal token
        if not token or (expected is not None and token != expected):
            raise ValueError('jail.nix: expected ' + (expected or 'a value'))
        current, token = token, next(tokens, '')
        return current

    def value(depth):
        if depth > 3:
            raise ValueError('jail.nix: too many nested values')
        start = take()
        if start == '{':
            attrs = {}
            while token != '}':
                key = take()
                if not re.fullmatch('[a-z][A-Za-z0-9]*', key):
                    raise ValueError('jail.nix: expected a field name')
                dest = attrs
                if token == '.':
                    take('.')
                    dest = attrs.setdefault(key, {})
                    key = take()
                if not isinstance(dest, dict) or key in dest:
                    raise ValueError('jail.nix: duplicate or conflicting field ' + key)
                take('=')
                dest[key] = value(depth + 1)
                take(';')
            take('}')
            return attrs
        if start == '[':
            items = []
            while token != ']':
                items.append(value(depth + 1))
            take(']')
            return items
        if start in ('true', 'false'):
            return start == 'true'
        if len(start) >= 2 and start.startswith('"'):
            return start[1:-1]
        raise ValueError('jail.nix: expected a literal set, list, boolean or string')

    result = value(0)
    if token:
        raise ValueError('jail.nix: trailing input')
    return result


def _manifest_pairs(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate field in jail draft')
    return result


def _manifest_fields(data, section, **defaults):
    if not isinstance(data, dict):
        raise ValueError(section + ': expected a set')
    for key, val in data.items():
        if key not in defaults or type(val) is not type(defaults[key]):
            raise ValueError(f'{section}: unknown field or invalid type for {key}')
    return defaults | data


def _manifest_config(raw, root, has_devenv):
    cfg = _manifest_fields(raw, 'jail', name=os.path.basename(root), readOnly=True,
                           mounts=[], packages=[], network={}, nix={}, devenv={})
    if not re.fullmatch(r'[ A-Za-z0-9._+\-]{1,64}', cfg['name']) or not cfg['name'].strip():
        raise ValueError('Invalid jail name')
    packages = cfg['packages']
    for pkg in packages:
        if not isinstance(pkg, str) or not all(
            re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_+\-]*', part) for part in pkg.split('.')
        ):
            raise ValueError('Expected a dotted nixpkgs package name')
    if len(set(packages)) != len(packages):
        raise ValueError('Duplicate package')
    for index, item in enumerate(cfg['mounts']):
        mount = _manifest_fields(item, 'mount', source='', target='', readOnly=True)
        if not re.fullmatch(r'(?:~/|/)[ A-Za-z0-9._+/\-]+', mount['source']):
            raise ValueError('Expected an absolute or ~/ mount source')
        if 'target' not in item:
            mount['target'] = '/mnt/' + os.path.basename(mount['source'])
        if not re.fullmatch(r'/[ A-Za-z0-9._+/\-]+', mount['target']):
            raise ValueError('Expected an absolute mount target')
        cfg['mounts'][index] = mount
    net = cfg['network'] = _manifest_fields(cfg['network'], 'network', host=False,
                                             lan=False, tailscale=False, internet='none', exitNode='')
    if net['internet'] not in ('none', 'host', 'direct', 'exit-node'):
        raise ValueError('Invalid network.internet route')
    if net['internet'] == 'exit-node':
        if not re.fullmatch(r'[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?', net['exitNode']):
            raise ValueError('Expected a network.exitNode hostname')
    elif net['exitNode']:
        raise ValueError('network.exitNode requires exit-node routing')
    for field in ('nix', 'devenv'):
        cfg[field] = _manifest_fields(cfg[field], field, enable=False)
    if cfg['devenv']['enable']:
        if not has_devenv:
            raise ValueError('devenv.enable requires devenv.nix')
        cfg['nix']['enable'] = True
    return cfg


def _manifest_render(value, indent=''):
    sub = indent + '  '
    if isinstance(value, dict):
        rows = [f'{sub}{key} = {_manifest_render(item, sub)};' for key, item in value.items()]
        return '{\n' + '\n'.join(rows) + '\n' + indent + '}'
    if isinstance(value, list):
        if not value:
            return '[ ]'
        rows = [sub + _manifest_render(item, sub) for item in value]
        return '[\n' + '\n'.join(rows) + '\n' + indent + ']'
    return json.dumps(value)


def read_manifest(fd, root, draft, save):
    if not isinstance(draft, str) or type(save) is not bool or len(draft) > 65536:
        raise ValueError('Invalid or oversized jail draft')
    digest = hashlib.sha256()

    def read_file(filename, limit):
        try:
            f = os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        except FileNotFoundError:
            digest.update(b'missing;')
            return None
        with os.fdopen(f, 'rb') as src:
            info = os.fstat(f)
            if not stat.S_ISREG(info.st_mode):
                raise ValueError('Expected regular ' + filename)
            data = src.read(limit + 1)
            if len(data) > limit:
                raise ValueError(filename + ' too large')
            digest.update(f'{info.st_dev}:{info.st_ino}:{len(data)}:'.encode())
            digest.update(data)
            return data

    disk = read_file('jail.nix', 65536)
    has_devenv = read_file('devenv.nix', 1048576) is not None
    if draft:
        try:
            raw = json.loads(draft, object_pairs_hook=_manifest_pairs)
        except RecursionError as exc:
            raise ValueError('Jail draft nested too deeply') from exc
    else:
        raw = {} if disk is None else _manifest_parse(disk.decode('ascii'))
    cfg = _manifest_config(raw, root, has_devenv)
    generated = _manifest_render(cfg) + '\n'
    if len(generated) > 65536 or len(json.dumps(cfg)) > 65536:
        raise ValueError('Generated jail configuration too large')
    return cfg, generated, disk is not None, has_devenv, digest.hexdigest()
