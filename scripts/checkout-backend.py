"""Checkout private CI contracts without persisting credentials in a URL or Git config."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

BACKEND_URL = "https://gitee.com/zhenye55/chat-room.git"
ASKPASS = """#!/usr/bin/env python3
import os
import sys
prompt = sys.argv[1].lower()
if 'username' in prompt:
    print(os.environ['GITEE_USERNAME'])
elif 'password' in prompt:
    print(os.environ['GITEE_TOKEN'])
else:
    sys.exit(1)
"""


def checkout(destination):
    environment = os.environ.copy()
    if not all(environment.get(key) for key in ("GITEE_USERNAME", "GITEE_TOKEN")):
        print("::error::Private backend checkout requires Actions variable GITEE_USERNAME and secret GITEE_TOKEN. "
              "Fork/Dependabot PRs do not receive normal repository secrets.", file=sys.stderr)
        return 1
    with tempfile.TemporaryDirectory(prefix="backend-askpass-") as folder:
        helper = Path(folder) / "askpass.py"
        helper.write_text(ASKPASS, encoding="utf-8")
        helper.chmod(0o700)
        environment.update(GIT_ASKPASS=str(helper), GIT_TERMINAL_PROMPT="0", LC_ALL="C")
        result = subprocess.run(
            ["git", "-c", "credential.helper=", "clone", "--depth", "1", "--branch", "main",
             BACKEND_URL, str(destination)], env=environment, check=False,
        )
    return result.returncode


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: checkout-backend.py <destination>")
    sys.exit(checkout(sys.argv[1]))
