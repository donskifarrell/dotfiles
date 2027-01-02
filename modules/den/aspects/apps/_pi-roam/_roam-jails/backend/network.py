"""HTTP proxy for a jail with a private network namespace. The host checks each TCP destination."""

import ipaddress
import json
import os
import re
import select
import socket
import subprocess
import sys
import tempfile
import threading
from urllib.parse import urlsplit


IP = '/run/current-system/sw/bin/ip'
MOUNT = '/run/roam-net'
PROXY = 'http://127.0.0.1:3128'
TAIL = tuple(map(ipaddress.ip_network, ('100.64.0.0/10', 'fd7a:115c:a1e0::/48')))
LAN = tuple(map(ipaddress.ip_network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7')))
BLOCK = tuple(map(ipaddress.ip_network, (
    '100.100.100.100', '100.100.100.200', '168.63.129.16', 'fd7a:115c:a1e0::53',
    'fd7a:115c:a1e0:b1a::/64', '2002::/16', '2001::/32', '64:ff9b::/96', '64:ff9b:1::/48',
)))


def validate_network(policy):
    if policy['internet'] not in ('none', 'host', 'direct') or policy['exitNode']:
        raise ValueError('The unprivileged proxy cannot guarantee named exit-node routing')
    if not all(type(policy[k]) is bool for k in ('host', 'lan', 'tailscale')):
        raise ValueError('Expected boolean network permissions')


def _ip(*args):
    result = subprocess.check_output([IP, '-j', *args], env={}, stdin=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, timeout=3)
    return json.loads(result)


def _interface(address, policy):
    # Never let a disabled category fall through into a broader one.
    if address.is_loopback:
        return 'lo' if policy['host'] else None
    if address.is_multicast or any(address in net for net in BLOCK):
        return None
    tail = any(address in net for net in TAIL)
    private = any(address in net for net in LAN)
    if tail:
        if not policy['tailscale']:
            return None
    elif private:
        if not policy['lan']:
            return None
    elif policy['internet'] == 'none' or not address.is_global or address.is_reserved:
        return None

    # The host can have local addresses in any range, including public IPs.
    attached = None
    for link in _ip('address', 'show'):
        for entry in link.get('addr_info', []):
            local = entry['local']
            if address == ipaddress.ip_address(local):
                return None
            subnet = ipaddress.ip_network((local, entry['prefixlen']), strict=False)
            if address in subnet and link['ifname'] not in ('lo', 'tailscale0'):
                attached = link['ifname']
    direct = not (tail or private) and policy['internet'] == 'direct'
    if tail:
        device = 'tailscale0'
    elif private:
        if not attached:
            return None
        device = attached
    elif attached:
        return None
    elif direct:
        routes = _ip('-6' if address.version == 6 else '-4', 'route', 'show', 'table', 'main', 'default')
        uplinks = {r['dev'] for r in routes if r.get('dev') and
                   os.path.exists('/sys/class/net/' + r['dev'] + '/device')}
        if len(uplinks) != 1:
            return None
        device, = uplinks
    else:
        device = None
    args = ['route', 'get', str(address)]
    if device:
        args.extend(['oif', device])
    route, = _ip(*args)
    if route.get('type', 'unicast') != 'unicast' or route.get('dev') in (None, 'lo'):
        return None
    if device and (route['dev'] != device or (not direct and 'gateway' in route)):
        return None
    return route['dev']


def _connect(host, port, policy):
    try:
        addresses = [ipaddress.ip_address(host)]
    except ValueError:
        if policy['internet'] != 'host' or not re.fullmatch(r'[a-zA-Z0-9._-]{1,253}', host):
            raise PermissionError
        addresses = [ipaddress.ip_address(info[4][0]) for info in
                     socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]
    for address in dict.fromkeys(addresses):
        address = getattr(address, 'ipv4_mapped', None) or address
        device = _interface(address, policy)
        if not device:
            continue
        peer = socket.socket(socket.AF_INET6 if address.version == 6 else socket.AF_INET)
        try:
            peer.settimeout(15)
            peer.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, os.fsencode(device) + b'\0')
            # Connect to the checked numeric address, never the original name.
            peer.connect((str(address), port))
            return peer
        except OSError:
            peer.close()
    raise PermissionError


def _request(client):
    data = b''
    while b'\r\n\r\n' not in data:
        block = client.recv(4096)
        if not block or len(data) + len(block) > 65536:
            raise ValueError
        data += block
    header, rest = data.split(b'\r\n\r\n', 1)
    line, *headers = header.split(b'\r\n')
    method, target, version = line.decode('ascii').split(' ')
    if version not in ('HTTP/1.0', 'HTTP/1.1') or not re.fullmatch('[A-Z]+', method):
        raise ValueError
    tunnel = method == 'CONNECT'
    url = urlsplit('http://' + target if tunnel else target)
    if url.scheme != 'http' or not url.hostname or re.search(r'[@%\\\s]', url.netloc) or url.port == 0:
        raise ValueError
    if tunnel:
        if not url.port or url.path or url.query or url.fragment:
            raise ValueError
    else:
        path = (url.path or '/') + ('?' + url.query if url.query else '')
        lines = [f'{method} {path} {version}'.encode(), b'Connection: close']
        lines.extend(h for h in headers if h.partition(b':')[0].strip().lower() not in
                     (b'connection', b'proxy-connection', b'proxy-authorization', b'keep-alive',
                      b'te', b'trailer', b'upgrade'))
        rest = b'\r\n'.join(lines) + b'\r\n\r\n' + rest
    return url.hostname, url.port or 80, tunnel, rest


def _copy(left, right):
    peers = {left: right, right: left}
    while peers:
        ready, _, _ = select.select(list(peers), [], [], 300)
        if not ready:
            break
        for source in ready:
            data = source.recv(65536)
            if data:
                peers[source].sendall(data)
            else:
                peers.pop(source).shutdown(socket.SHUT_WR)


def _proxy(client, policy):
    try:
        host, port, tunnel, rest = _request(client)
        peer = _connect(host, port, policy)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError):
        client.sendall(b'HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return
    with peer:
        if tunnel:
            client.sendall(b'HTTP/1.1 200 Connection established\r\n\r\n')
        peer.sendall(rest)
        _copy(client, peer)


def _relay(client):
    with socket.socket(socket.AF_UNIX) as peer:
        peer.settimeout(15)
        peer.connect(MOUNT + '/proxy')
        _copy(client, peer)


def _serve(listener, parent, handler):
    slots = threading.BoundedSemaphore(64)

    def handle(client):
        try:
            with client:
                client.settimeout(15)
                handler(client)
        except OSError:
            pass
        finally:
            slots.release()

    while True:
        ready, _, _ = select.select([listener, parent], [], [])
        if parent in ready:
            return
        client, _ = listener.accept()
        if slots.acquire(False):
            threading.Thread(target=handle, args=(client,), daemon=True).start()
        else:
            client.close()


def _background(listener, handler, cleanup=None):
    # The launcher execs bwrap. The pidfd stays valid through exec and cannot follow a reused PID.
    parent = os.pidfd_open(os.getpid())
    if os.fork() == 0:
        try:
            os.setsid()
            with open(os.devnull, 'r+b') as null:
                for fd in (0, 1, 2):
                    os.dup2(null.fileno(), fd)
            for fd in map(int, os.listdir('/proc/self/fd')):
                if fd > 2 and fd not in (listener.fileno(), parent):
                    os.closerange(fd, fd + 1)
            _serve(listener, parent, handler)
        finally:
            try:
                if cleanup:
                    cleanup()
            finally:
                os._exit(0)
    os.close(parent)


def start_proxy(policy, argv, python, state):
    validate_network(policy)
    if policy['internet'] == 'none' and not any(policy[k] for k in ('host', 'lan', 'tailscale')):
        return []
    folder = tempfile.mkdtemp(prefix='net-', dir=state)
    path = folder + '/proxy'

    def cleanup():
        try:
            os.unlink(path)
        except FileNotFoundError:
            pass
        os.rmdir(folder)

    try:
        with socket.socket(socket.AF_UNIX) as listener:
            # A long state path can exceed the Unix socket address limit.
            folder_fd = os.open(folder, os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                listener.bind(f'/proc/self/fd/{folder_fd}/proxy')
            finally:
                os.close(folder_fd)
            listener.listen()
            _background(listener, lambda client: _proxy(client, policy), cleanup)
    except BaseException:
        cleanup()
        raise
    argv.extend(['--ro-bind', folder, MOUNT, '--ro-bind', os.path.abspath(__file__), MOUNT + '.py'])
    for name in ('http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY'):
        argv.extend(['--setenv', name, PROXY])
    return [python, '-I', MOUNT + '.py']


if __name__ == '__main__':
    with socket.socket() as server:
        server.bind(('127.0.0.1', 3128))
        server.listen()
        _background(server, _relay)
    os.execv(sys.argv[1], sys.argv[1:])
