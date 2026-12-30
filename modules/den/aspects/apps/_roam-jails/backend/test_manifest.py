import json
import os
from pathlib import Path
import tempfile
import unittest

from manifest import read_manifest


class ManifestTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / 'project'
        self.root.mkdir()
        self.jail = self.root / 'jail.nix'
        self.devenv = self.root / 'devenv.nix'
        self.fd = os.open(self.root, os.O_DIRECTORY | os.O_PATH)
        self.addCleanup(os.close, self.fd)

    def read(self, draft='', save=False):
        return read_manifest(self.fd, str(self.root), draft, save)

    def test_defaults(self):
        cfg, _, has_jail, has_devenv, _ = self.read()
        self.assertFalse(has_jail or has_devenv)
        self.assertEqual(cfg, {
            'name': 'project', 'readOnly': True, 'mounts': [], 'packages': [],
            'network': {'host': False, 'lan': False, 'tailscale': False,
                        'internet': 'none', 'exitNode': ''},
            'nix': {'enable': False}, 'devenv': {'enable': False},
        })
        self.devenv.write_text('{ pkgs, ... }: { enterShell = "exit 1"; }')
        self.assertEqual(self.read()[0], cfg)
        self.assertTrue(self.read()[3])

    def test_roundtrip(self):
        self.jail.write_text('''{
          # Explicit permissions
          readOnly = false;
          network = { lan = true; internet = "exit-node"; exitNode = "eachtrach"; };
          packages = [ "7zip" "python313Packages.numpy" "herdr-core" ];
          mounts = [ { source = "~/My Docs"; } { source = "/data"; target = "/out"; readOnly = false; } ];
          devenv.enable = true;
        }''')
        with self.assertRaisesRegex(ValueError, 'requires devenv.nix'):
            self.read()
        self.devenv.write_text('{}')
        cfg, generated, has_jail, has_devenv, _ = self.read()
        self.assertTrue(has_jail and has_devenv)
        self.assertTrue(cfg['nix']['enable'])
        self.assertEqual(cfg['network']['exitNode'], 'eachtrach')
        self.assertEqual(cfg['mounts'][0], {'source': '~/My Docs', 'target': '/mnt/My Docs', 'readOnly': True})
        self.assertFalse(cfg['mounts'][1]['readOnly'])
        self.assertEqual(self.read(json.dumps(cfg), True)[:2], (cfg, generated))
        self.jail.write_text(generated)
        self.assertEqual(self.read()[:2], (cfg, generated))

    def test_draft_does_not_save_or_merge(self):
        self.jail.write_text('{ network.host = true; }')
        for save in (True, False):
            self.assertFalse(self.read('{}', save)[0]['network']['host'])
            self.assertTrue(self.read()[0]['network']['host'])

    def test_disk_changes_invalidate_draft(self):
        def digest():
            return self.read('{}')[-1]
        for path in (self.jail, self.devenv):
            missing = digest()
            path.write_text('{}')
            before = digest()
            self.assertNotEqual(before, missing)
            path.write_text('{ }')
            self.assertNotEqual(digest(), before)
            path.rename(self.root / 'previous')
            path.write_text('{}')
            self.assertNotEqual(digest(), before)

    def test_disk_rejects_non_literals(self):
        for text in ('', '[]', '{} {}', '{', '{ enableNetwork = true; }', '{ enableNix = false; }',
                     '{ network.lan = true; network.lan = false; }',
                     '{ nix = false; nix.enable = true; }', '{ name = "${x}"; }',
                     '{ packages = [ pkgs.git ]; }', '{ name = builtins.readFile "/etc/passwd"; }',
                     '{ readOnly = yes; }', '{ name = "unclosed; }', '[' * 1000):
            with self.subTest(text=text), self.assertRaises(ValueError):
                self.jail.write_text(text)
                self.read()

    def test_draft_rejects_invalid_fields(self):
        for draft in ('null', '{"nix":null}', '{"name":"${x}"}', '{"readOnly":1}',
                      '{"nix":{"enable":true,"enable":false}}', '{"network":{"foo":true}}',
                      '{"network":{"internet":"exit-node"}}', '{"network":{"exitNode":"node"}}',
                      '{"network":{"internet":"shared"}}', '{"mounts":[{}]}',
                      '{"mounts":[{"source":"relative"}]}', '{"mounts":[{"source":"/docs","readOnly":0}]}',
                      '{"packages":["git","git"]}', '{"packages":[1]}', '{"packages":["a..b"]}',
                      '{"packages":["-arg"]}', '{"packages":["a; b"]}', '{"packages":["../pkg"]}'):
            with self.subTest(draft=draft), self.assertRaises(ValueError):
                self.read(draft)

    def test_boundaries(self):
        self.jail.write_text('{}'.ljust(65536))
        self.read()
        self.jail.write_text('{}'.ljust(65537))
        with self.assertRaises(ValueError):
            self.read()
        self.jail.unlink()
        self.read(json.dumps({'name': 'a' * 64}))
        with self.assertRaises(ValueError):
            self.read(json.dumps({'name': 'a' * 65}))

    def test_file_types(self):
        self.jail.write_text('{}')
        self.devenv.symlink_to(self.jail)
        with self.assertRaises(OSError):
            self.read()
        self.devenv.unlink()
        self.jail.unlink()
        os.mkfifo(self.jail)
        with self.assertRaises(ValueError):
            self.read()


if __name__ == '__main__':
    unittest.main()
