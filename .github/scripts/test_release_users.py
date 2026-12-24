"""Run the EC2 release shell with fake AWS and Docker; no live services touched."""

import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tempfile
import unittest


def shell_path(path):
    value = Path(path).as_posix()
    if os.name == "nt":
        return "/" + value[0].lower() + value[2:]
    return value


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.bash = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else shutil.which("bash")
        if not self.bash or not Path(self.bash).exists():
            self.skipTest("Bash is required")
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        (self.root / "docker-compose.yml").write_text("services: {}\n")
        self.write_command("aws", "printf 'test-token'\n")
        self.write_command("flock", 'exit "${LOCK_RESULT:-0}"\n')
        self.write_command("sleep", "exit 0\n")
        self.write_command("docker", '''
test -f "$DOCKER_CONFIG/config.json" || exit 91
printf '%s' "$DOCKER_CONFIG" > "$TEST_ROOT/config-path"
printf '%s\\n' "$*" >> "$TEST_ROOT/docker-calls"
case "$*" in
  *" ps -q nationalactsusers") printf 'container-123\\n' ;;
  "inspect "*) printf 'sha256:previous-image\\n' ;;
  *" pull nationalactsusers") exit "${PULL_RESULT:-0}" ;;
  *" exec -T nationalactsusers "*) exit "${READY_RESULT:-0}" ;;
esac
''')

    def write_command(self, name, body):
        path = self.bin / name
        path.write_bytes(("#!/usr/bin/env bash\nset -eu\n" + body).encode())
        path.chmod(0o755)

    def run_release(self, **settings):
        script = Path(__file__).resolve().parents[2] / "aws/release-users.sh"
        env = {
            **os.environ,
            "TEST_ROOT": shell_path(self.root),
            "USERS_IMAGE": "804363746695.dkr.ecr.us-east-1.amazonaws.com/"
            "nationalactsvip/nationalactsusers@sha256:" + "a" * 64,
            **settings,
        }
        command = f"export PATH={shlex.quote(shell_path(self.bin))}:$PATH; bash {shlex.quote(shell_path(script))}"
        return subprocess.run(
            [self.bash, "-c", command], cwd=self.root, env=env,
            capture_output=True, text=True, timeout=30,
        )

    def assert_credentials_removed(self):
        path = (self.root / "config-path").read_text()
        check = subprocess.run([self.bash, "-c", f"test ! -e {shlex.quote(path)}"], timeout=10)
        self.assertEqual(check.returncode, 0)

    def test_pulls_before_replacement_preserves_rollback_and_checks_http(self):
        result = self.run_release()
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = (self.root / "docker-calls").read_text()
        self.assertLess(calls.index("pull nationalactsusers"), calls.index("up -d --no-deps"))
        self.assertIn("up -d --no-deps --no-build nationalactsusers", calls)
        self.assertIn("exec -T nationalactsusers node -e", calls)
        self.assertNotIn(" rm ", calls)
        self.assertNotIn("nationalactsapi", calls)
        release = next((self.root / ".releases").glob("users-*/"))
        self.assertEqual((release / "status").read_text().strip(), "successful")
        self.assertIn("sha256:previous-image", (release / "previous-compose.yml").read_text())
        self.assertTrue((self.root / ".releases/users-compose.yml").exists())
        self.assertEqual((self.root / "docker-compose.yml").read_text(), "services: {}\n")
        self.assert_credentials_removed()

    def test_pull_failure_leaves_running_service_alone(self):
        result = self.run_release(PULL_RESULT="1")
        self.assertNotEqual(result.returncode, 0)
        calls = (self.root / "docker-calls").read_text()
        self.assertNotIn("up -d", calls)
        self.assertFalse((self.root / ".releases/users-compose.yml").exists())
        self.assert_credentials_removed()

    def test_readiness_failure_keeps_previous_successful_override(self):
        state = self.root / ".releases"
        state.mkdir()
        current = state / "users-compose.yml"
        current.write_text("previous successful override")
        result = self.run_release(READY_RESULT="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Users readiness failed", result.stderr)
        self.assertEqual(current.read_text(), "previous successful override")
        release = next(state.glob("users-*/"))
        self.assertEqual((release / "status").read_text().strip(), "readiness-failed")
        self.assert_credentials_removed()

    def test_lock_contention_prevents_docker_operations(self):
        result = self.run_release(LOCK_RESULT="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Another release/rollback is running", result.stderr)
        self.assertFalse((self.root / "docker-calls").exists())


if __name__ == "__main__":
    unittest.main()
