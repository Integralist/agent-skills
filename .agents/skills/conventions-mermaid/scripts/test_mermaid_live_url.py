import subprocess
import sys
import unittest
from pathlib import Path

from mermaid_live_url import PREFIX, decode, encode

SCRIPT = Path(__file__).with_name("mermaid_live_url.py")
SOURCE = 'sequenceDiagram\n    A->>B: say "hi" & wave ✓'


class MermaidLiveUrlTest(unittest.TestCase):
    def test_round_trips_source(self):
        url = encode(SOURCE)
        self.assertTrue(url.startswith(PREFIX))
        self.assertNotIn("=", url.removeprefix(PREFIX))
        self.assertEqual(decode(url), SOURCE)

    def test_cli_encodes_stdin_and_decodes_link(self):
        url = subprocess.run(
            [sys.executable, SCRIPT], input=SOURCE + "\n",
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        back = subprocess.run(
            [sys.executable, SCRIPT, "--decode", url],
            capture_output=True, text=True, check=True,
        ).stdout
        self.assertEqual(back, SOURCE)

    def test_cli_rejects_unknown_arguments(self):
        result = subprocess.run(
            [sys.executable, SCRIPT, "--bogus"], capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn("Usage:", result.stderr)


if __name__ == "__main__":
    unittest.main()
