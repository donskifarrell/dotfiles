import importlib.util
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('scan', Path(__file__).resolve().parents[1] / 'tools/vulnix-scan.py')
scan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scan)


class DailyScan(unittest.TestCase):
    def test_findings_then_failed_vps(self):
        rows = [{'pname': 'demo', 'affected_by': ['CVE-example']}]
        ok = subprocess.CompletedProcess([], 2, json.dumps(rows))
        bad = subprocess.CompletedProcess([], 2, '')  # same status as findings
        with tempfile.TemporaryDirectory(dir='.') as tmp, patch.dict(os.environ, STATE_DIRECTORY=tmp), \
             patch.object(scan, 'closure', side_effect=lambda host: '/store/' + host), \
             patch.object(scan.sp, 'run', side_effect=[ok, ok, ok, bad]), patch.object(scan, 'notify') as notify:
            self.assertEqual(scan.main(), 0)
            self.assertEqual(notify.call_count, 2)
            old = (Path(tmp) / 'eachtrach.json').read_text()
            notify.reset_mock()
            self.assertEqual(scan.main(), 1)
            notify.assert_not_called()  # unchanged findings are quiet; service OnFailure handles errors
            self.assertTrue((Path(tmp) / 'eachtrach.error.json').is_file())
            self.assertEqual((Path(tmp) / 'eachtrach.json').read_text(), old)

    def test_partial_coverage_is_not_clean(self):
        def skipped(*args, stderr, **kwargs):
            stderr.write(b'DEBUG: Skipping closure path without deriver: /nix/store/example\n')
            return subprocess.CompletedProcess([], 0, '[]')

        with patch.object(scan.sp, 'run', side_effect=skipped):
            self.assertEqual(scan.scan('/store/example'), ([], 1))


if __name__ == '__main__':
    unittest.main()
