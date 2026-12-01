import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import os
import subprocess
import sys
from contextlib import redirect_stderr
from io import StringIO


def load(name):
    script = Path(__file__).resolve().parents[1] / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


protocol = load("check-protocol-copies")
reports = load("check-test-results")
backend = load("checkout-backend")


class CiCheckTest(unittest.TestCase):
    def test_private_checkout_requires_credentials_before_running_git(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(backend.subprocess, "run") as run, redirect_stderr(StringIO()):
            self.assertEqual(1, backend.checkout("backend"))
            run.assert_not_called()

    def test_private_checkout_uses_temporary_askpass_and_clean_url(self):
        credentials = {"GITEE_USERNAME": "fixture-user", "GITEE_TOKEN": "fixture-token"}
        helpers = []

        def fetch(command, env, check):
            if "init" in command:
                return subprocess.CompletedProcess(command, 0)
            self.assertIn(backend.BACKEND_URL, command)
            self.assertIn("credential.helper=", command)
            self.assertRegex(command[-1], r"^[0-9a-f]{40}$")
            self.assertIn("fetch", command)
            self.assertNotIn("main", command)
            self.assertEqual("0", env["GIT_TERMINAL_PROMPT"])
            self.assertNotIn(credentials["GITEE_TOKEN"], repr(command))
            helper = Path(env["GIT_ASKPASS"])
            helpers.append(helper)
            self.assertNotIn(credentials["GITEE_TOKEN"], helper.read_text(encoding="utf-8"))
            for prompt, key in (("Username for URL", "GITEE_USERNAME"), ("Password for URL", "GITEE_TOKEN")):
                response = real_run([sys.executable, str(helper), prompt], env=env,
                                    capture_output=True, text=True, check=True)
                self.assertEqual(credentials[key], response.stdout.strip())
            return subprocess.CompletedProcess(command, 128)

        real_run = subprocess.run
        with patch.dict(os.environ, credentials), patch.object(backend.subprocess, "run", side_effect=fetch):
            self.assertEqual(128, backend.checkout("backend"))
        self.assertTrue(helpers)
        self.assertFalse(helpers[0].exists())

    def test_success_checks_out_the_same_pinned_commit_without_askpass(self):
        credentials = {"GITEE_USERNAME": "fixture-user", "GITEE_TOKEN": "fixture-token"}
        with patch.dict(os.environ, credentials, clear=True), patch.object(backend.subprocess, "run") as run:
            run.return_value = subprocess.CompletedProcess([], 0)
            self.assertEqual(0, backend.checkout("backend"))
        init, fetch, checkout = run.call_args_list
        self.assertIn("init", init.args[0])
        self.assertEqual(fetch.args[0][-1], checkout.args[0][-1])
        self.assertIn("--detach", checkout.args[0])
        for local_call in (init, checkout):
            self.assertNotIn("GITEE_USERNAME", local_call.kwargs["env"])
            self.assertNotIn("GITEE_TOKEN", local_call.kwargs["env"])
            self.assertNotIn("GIT_ASKPASS", local_call.kwargs["env"])

    def test_no_reports_all_skipped_or_failing_tests_cannot_pass(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            self.assertEqual(1, reports.check(directory))
            report = directory / "TEST-fixture.xml"
            for attributes in ('tests="0"', 'tests="2" skipped="2"',
                               'tests="2" failures="1"', 'tests="2" errors="1"'):
                report.write_text(f"<testsuite {attributes}/>", encoding="utf-8")
                self.assertEqual(1, reports.check(directory))
            report.write_text('<testsuite tests="2" skipped="1"/>', encoding="utf-8")
            self.assertEqual(0, reports.check(directory))

    def test_both_protocols_and_every_copy_are_checked_without_rewriting(self):
        with tempfile.TemporaryDirectory() as folder:
            client, backend = Path(folder) / "client", Path(folder) / "backend"
            directories = ("src/main/proto", "proto", "web/src/proto", "web/public/proto")
            for name in ("message.proto", "agent_stream.proto"):
                for root, locations in ((backend, (directories[0],)), (client, directories)):
                    for location in locations:
                        target = root / location / name
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.write_text("fixture\n", encoding="utf-8")
            self.assertEqual(0, protocol.check(client, backend))
            for directory in directories:
                target = client / directory / "agent_stream.proto"
                target.write_text("changed\n", encoding="utf-8")
                self.assertEqual(1, protocol.check(client, backend))
                self.assertEqual("changed\n", target.read_text(encoding="utf-8"))
                target.write_text("fixture\n", encoding="utf-8")
            (backend / directories[0] / "message.proto").unlink()
            self.assertEqual(1, protocol.check(client, backend))


if __name__ == "__main__":
    unittest.main()
