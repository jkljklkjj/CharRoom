"""Checkout private CI contracts without persisting credentials in a URL or Git config."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

BACKEND_URL = "https://gitee.com/zhenye55/chat-room.git"
BACKEND_COMMIT = "a68c8d5c7dc9c9a58c31592f21670e1e55934d47"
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
    credentials = {key: environment.pop(key, "") for key in ("GITEE_USERNAME", "GITEE_TOKEN")}
    if not all(credentials.values()):
        print("::error::Private backend checkout requires Actions variable GITEE_USERNAME and secret GITEE_TOKEN.",
              file=sys.stderr)
        return 1
    git = ["git", "-C", str(destination)]
    result = subprocess.run(["git", "init", str(destination)], env=environment, check=False)
    if result.returncode:
        return result.returncode
    with tempfile.TemporaryDirectory(prefix="backend-askpass-") as folder:
        helper = Path(folder) / "askpass.py"
        helper.write_text(ASKPASS, encoding="utf-8")
        helper.chmod(0o700)
        fetch_environment = dict(environment, **credentials, GIT_ASKPASS=str(helper),
                                 GIT_TERMINAL_PROMPT="0", LC_ALL="C")
        result = subprocess.run(
            [*git, "-c", "credential.helper=", "fetch", "--depth", "1", BACKEND_URL, BACKEND_COMMIT],
            env=fetch_environment, check=False,
        )
    if result.returncode:
        return result.returncode
    return subprocess.run([*git, "checkout", "--detach", BACKEND_COMMIT], env=environment, check=False).returncode


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: checkout-backend.py <destination>")
    sys.exit(checkout(sys.argv[1]))
