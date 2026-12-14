import base64
import json
import subprocess
import sys
import unittest
import zlib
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

    def test_cli_rejects_settings_encoded_as_an_object(self) -> None:
        """Reject a link whose settings the editor cannot parse as JSON text."""
        state = json.dumps({"code": SOURCE, "mermaid": {"theme": "default"}})
        fragment = base64.urlsafe_b64encode(zlib.compress(state.encode())).decode()
        result = subprocess.run(
            [sys.executable, SCRIPT, "--decode", PREFIX + fragment.rstrip("=")],
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "")
        self.assertIn("Mermaid settings must be a JSON string", result.stderr)

    def test_cli_rejects_unknown_arguments(self):
        result = subprocess.run(
            [sys.executable, SCRIPT, "--bogus"], capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn("Usage:", result.stderr)


if __name__ == "__main__":
    unittest.main()
