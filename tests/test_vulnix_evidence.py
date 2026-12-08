import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('evidence', Path(__file__).resolve().parents[1] / 'tools/vulnix-evidence.py')
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


def path(name):
    return '/nix/store/' + 'a' * 32 + '-' + name


class Evidence(unittest.TestCase):
    def test_exact_outputs_not_same_name(self):
        root, app, lib, other, drv = map(path, ['system', 'app', 'old-lib', 'new-lib', 'old-lib.drv'])
        info = {p: {'references': refs} for p, refs in [(root, [app, other]), (app, [lib]), (lib, [lib]), (other, [])]}
        doc = {'derivations': {Path(drv).name: {'system': 'x86_64-linux', 'env': {'TOKEN': 'must-not-export'},
               'structuredAttrs': {'patches': [path('fix.patch')]}, 'outputs': {'lib': {'path': Path(lib).name}}}}}
        report = dict(closure=root, skipped_paths=1, scanned_at='yesterday', packages=[dict(
            derivation=drv, pname='lib', version='1', affected_by=['CVE-example'], cvssv3_basescore={})])
        with patch.object(evidence, 'query', side_effect=[json.dumps(info), json.dumps(doc), '', '']), \
             patch.object(evidence, 'mapped_outputs', return_value=({}, 3)):
            data = evidence.collect(report, root)
        row = data['packages'][0]
        self.assertEqual(row['live_outputs'], [dict(path=lib, shortest_chain=[root, app, lib], direct_consumers=[app])])
        self.assertEqual(row['recipe']['declared_patch_paths'], [path('fix.patch')])
        self.assertNotIn('must-not-export', json.dumps(data))
        with self.assertRaisesRegex(ValueError, 'differs'):
            evidence.collect(report, other)

    def test_mappings_only_identify_store_packages(self):
        with TemporaryDirectory(dir='.') as tmp:
            proc = Path(tmp) / '123'
            proc.mkdir()
            (proc / 'exe').symlink_to(path('viewer') + '/bin/private-name')
            (proc / 'maps').write_text('0 r--p 0 00:00 0 ' + path('codec') + '/lib/private-name\n')
            loaded, unreadable = evidence.mapped_outputs({path('codec')}, Path(tmp))
            self.assertEqual(loaded, {path('codec'): [Path(path('viewer')).name]})
            self.assertEqual(unreadable, 0)

    def test_redact_listener_addresses(self):
        raw = 'tcp LISTEN 0 16 127.0.0.1:631 0.0.0.0:*\nudp UNCONN 0 0 [::]:5353 [::]:*\n'
        self.assertEqual(evidence.listeners(raw), [('tcp', 631, 'loopback'), ('udp', 5353, 'wildcard')])


if __name__ == '__main__':
    unittest.main()
