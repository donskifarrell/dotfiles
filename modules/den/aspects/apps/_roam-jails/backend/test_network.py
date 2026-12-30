"""Proxy checks. All real TCP connections stay on loopback."""

import os
import shutil
import socket
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import network as net


OFF = dict(host=False, lan=False, tailscale=False, internet='none', exitNode='')
HOST = OFF | {'host': True}
WEB = OFF | {'internet': 'host'}


def routes(*args):
    if args[0] == 'address':
        return [{'ifname': 'lan0', 'addr_info': [
            {'local': '10.0.0.1', 'prefixlen': 24}, {'local': 'fd00::1', 'prefixlen': 64},
            {'local': '8.8.8.1', 'prefixlen': 24}]}]
    return [{'dev': args[4] if len(args) == 5 else 'uplink'}]


class Network(unittest.TestCase):
    def test_validate(self):
        for mode in ('exit-node', 'other'):
            with self.assertRaises(ValueError):
                net.validate_network(OFF | {'internet': mode})
        with self.assertRaises(ValueError):
            net.validate_network(WEB | {'exitNode': 'peer'})
        args = []
        self.assertEqual(net.start_proxy(OFF, args, '', ''), [])
        self.assertFalse(args)

    @patch.object(net, '_ip', routes)
    def test_categories(self):
        for key, device, ips in (
            ('host', 'lo', ('127.0.0.1', '::1')),
            ('lan', 'lan0', ('10.0.0.2', 'fd00::2')),
            ('tailscale', 'tailscale0', ('100.64.1.1', 'fd7a:115c:a1e0::1234')),
            ('internet', 'uplink', ('1.1.1.1', '2606:4700:4700::1111')),
        ):
            for ip in ips:
                address = net.ipaddress.ip_address(ip)
                for option in ('host', 'lan', 'tailscale', 'internet'):
                    policy = WEB if option == 'internet' else OFF | {option: True}
                    self.assertEqual(net._interface(address, policy), device if option == key else None, ip)
        for ip in ('10.0.0.1', '10.0.1.1', 'fd00::1', '8.8.8.1', '8.8.8.2', '169.254.169.254',
                   '100.100.100.100', 'fd7a:115c:a1e0::53', '64:ff9b::7f00:1', '224.0.0.1', '::'):
            self.assertIsNone(net._interface(net.ipaddress.ip_address(ip), dict(WEB, host=True, lan=True, tailscale=True)), ip)

    def test_direct(self):
        address = net.ipaddress.ip_address('1.1.1.1')
        direct = OFF | {'internet': 'direct'}
        for dev, expected in [('eth0', 'eth0'), ('tailscale0', None)]:
            with patch.object(net, '_ip', side_effect=[[], [{'dev':'eth0'}], [{'dev':dev, 'gateway':'10.0.0.1'}]]), \
                    patch.object(os.path, 'exists', return_value=True):
                self.assertEqual(net._interface(address, direct), expected)
        with patch.object(socket, 'getaddrinfo', side_effect=AssertionError), self.assertRaises(PermissionError):
            net._connect('example.net', 443, direct)

    def test_deny_without_dns(self):
        with patch.object(socket, 'getaddrinfo', side_effect=AssertionError), patch.object(socket, 'socket') as sock:
            for host in ('example.com', 'localhost', '2130706433', '127.1', '::ffff:127.0.0.1'):
                with self.assertRaises(PermissionError):
                    net._connect(host, 443, OFF | {'lan': True})
            sock.assert_not_called()

    @patch.object(net, '_ip', routes)
    def test_pin_numeric_address(self):
        records = [(None, None, None, None, (addr, 443)) for addr in ('::ffff:127.0.0.1', '10.0.0.2', '1.1.1.1')]
        with patch.object(socket, 'getaddrinfo', return_value=records) as dns, patch.object(socket, 'socket') as sock:
            net._connect('example.com', 443, WEB)
            dns.assert_called_once()
            sock.return_value.connect.assert_called_once_with(('1.1.1.1', 443))
            sock.return_value.setsockopt.assert_called_once_with(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, b'uplink\0')

    def test_bad_requests(self):
        for target in ('CONNECT example.com:0', 'CONNECT 127.0.0.1', 'GET /', 'GET http://x@127.0.0.1/',
                       'CONNECT [fe80::1%lo]:443', 'CONNECT 127.0.0.1:65536'):
            client, peer = socket.socketpair()
            with client, peer:
                client.sendall((target + ' HTTP/1.1\r\n\r\n').encode())
                net._proxy(peer, HOST)
                self.assertIn(b'403 Forbidden', client.recv(1024))

    def test_http(self):
        client, peer = socket.socketpair()
        with client, peer, socket.socket() as dest:
            dest.bind(('127.0.0.1', 0))
            dest.listen()
            dest.settimeout(4)
            client.settimeout(4)
            worker = threading.Thread(target=net._proxy, args=(peer, HOST), daemon=True)
            worker.start()
            client.sendall(b'GET http://127.0.0.1:%d/foo?a=1 HTTP/1.1\r\nProxy-Authorization: x\r\nUpgrade: websocket\r\nKeep-Alive: 10\r\n\r\n' % dest.getsockname()[1])
            with dest.accept()[0] as upstream:
                upstream.settimeout(4)
                self.assertEqual(upstream.recv(1024), b'GET /foo?a=1 HTTP/1.1\r\nConnection: close\r\n\r\n')
                upstream.sendall(b'HTTP/1.1 200 OK\r\n\r\n')
                self.assertIn(b'200 OK', client.recv(1024))
            client.shutdown(socket.SHUT_WR)
            worker.join(4)
            self.assertFalse(worker.is_alive())

    def test_bubblewrap(self):
        bwrap = os.environ.get('ROAM_JAIL_BWRAP') or shutil.which('bwrap')
        if not bwrap:
            self.skipTest('set ROAM_JAIL_BWRAP for the integration test')
        with tempfile.TemporaryDirectory(dir=os.getcwd()) as state, socket.socket() as dest:
            dest.bind(('127.0.0.1', 0))
            dest.listen()
            dest.settimeout(4)
            guest = '''
import socket, os
assert os.environ['https_proxy'] == 'http://127.0.0.1:3128'
assert all(name == 'lo' for _, name in socket.if_nameindex())
for addr, expected in [('127.0.0.1', b'200'), ('example.org', b'403')]:
    with socket.create_connection(('127.0.0.1', 3128), timeout=4) as proxy:
        proxy.sendall(f'CONNECT {addr}:%d HTTP/1.1\\r\\n\\r\\n'.encode())
        assert expected in proxy.recv(1024)
''' % dest.getsockname()[1]
            pid = os.fork()
            if not pid:
                try:
                    python = os.path.realpath(sys.executable)
                    argv = [bwrap, '--unshare-all', '--unshare-user', '--disable-userns', '--cap-drop', 'ALL',
                            '--proc', '/proc', '--dev', '/dev', '--ro-bind', '/nix/store', '/nix/store']
                    prefix = net.start_proxy(HOST, argv, python, state)
                    os.execve(bwrap, argv + ['--'] + prefix + [python, '-I', '-c', guest], {})
                finally:
                    os._exit(1)
            self.assertEqual(os.waitpid(pid, 0)[1], 0)
            dest.accept()[0].close()
            for _ in range(100):
                if not os.listdir(state):
                    break
                time.sleep(.02)
            self.assertEqual(os.listdir(state), [])


if __name__ == '__main__':
    unittest.main()
