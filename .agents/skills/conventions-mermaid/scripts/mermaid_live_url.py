#!/usr/bin/env python3
"""Print a mermaid.live link for Mermaid source read from stdin.

Usage:
  mermaid_live_url.py < diagram.mmd          # print the link
  mermaid_live_url.py --decode '<link>'      # print the source back
"""

import base64
import json
import sys
import zlib

PREFIX = "https://mermaid.live/edit#pako:"


def encode(code: str) -> str:
    state = {
        "code": code,
        "mermaid": json.dumps({"theme": "default"}, separators=(",", ":")),
        "autoSync": True,
        "updateDiagram": True,
    }
    data = json.dumps(state, separators=(",", ":")).encode()
    token = base64.urlsafe_b64encode(zlib.compress(data, 9)).decode()
    return PREFIX + token.rstrip("=")


def decode(url: str) -> str:
    token = url.removeprefix(PREFIX)
    token += "=" * (-len(token) % 4)
    state = json.loads(zlib.decompress(base64.urlsafe_b64decode(token)))
    return state["code"]


if __name__ == "__main__":
    if sys.argv[1:2] == ["--decode"] and len(sys.argv) == 3:
        print(decode(sys.argv[2]), end="")
    elif len(sys.argv) == 1:
        print(encode(sys.stdin.read().strip()))
    else:
        sys.exit(__doc__)
