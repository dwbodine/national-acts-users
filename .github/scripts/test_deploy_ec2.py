"""Validate SSM submission, quoting, and failure handling without contacting AWS."""

import importlib.util
import json
import os
from pathlib import Path
import shlex
from subprocess import CompletedProcess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "deploy_ec2", Path(__file__).with_name("deploy_ec2.py")
)
deployment = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(deployment)


def result(body=None, error=""):
    return CompletedProcess([], bool(error), json.dumps(body), error)


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.settings = {
            "DEPLOY_INSTANCE_ID": "i-0123456789abcdef0",
            "DEPLOY_DIRECTORY": "/home/ec2-user/production stack's directory",
            "DEPLOY_USER": "ec2-user",
            "USERS_IMAGE": "804363746695.dkr.ecr.us-east-1.amazonaws.com/"
            "nationalactsvip/nationalactsusers@sha256:" + "a" * 64,
            "GITHUB_SHA": "b" * 40,
            "GITHUB_STEP_SUMMARY": str(Path(self.directory.name) / "summary.md"),
        }
        env_patch = patch.dict(os.environ, self.settings)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_waits_for_remote_completion_and_quotes_directory(self):
        responses = [
            result({"Command": {"CommandId": "command-123"}}),
            result(error="InvocationDoesNotExist"),
            result({"Status": "InProgress"}),
            result({"Status": "Success", "ResponseCode": 0}),
        ]
        with patch.object(deployment, "aws", side_effect=responses) as aws, patch.object(
            deployment.time, "sleep"
        ):
            deployment.main()
        submission = aws.call_args_list[0].args
        parameters = json.loads(submission[submission.index("--parameters") + 1])
        command = shlex.split(parameters["commands"][0])
        self.assertEqual(command[:7], ["sudo", "-H", "-u", "ec2-user", "--", "bash", "-lc"])
        script = command[7]
        cd_line = script.splitlines()[1]
        self.assertEqual(shlex.split(cd_line), ["cd", "--", self.settings["DEPLOY_DIRECTORY"]])
        self.assertIn('compose up -d --no-deps --no-build nationalactsusers', script)
        self.assertIn('exec 9>.releases/deploy.lock', script)
        self.assertIn('export DOCKER_CONFIG="$deployment_docker_config"', script)
        self.assertNotIn('docker compose rm', script)
        self.assertEqual(parameters["executionTimeout"], ["3600"])
        self.assertEqual(aws.call_count, 4)
        summary = Path(self.settings["GITHUB_STEP_SUMMARY"]).read_text()
        self.assertIn("command-123", summary)
        self.assertIn("**Success**", summary)

    def test_rejects_invalid_settings_before_contacting_aws(self):
        for key, value in [
            ("USERS_IMAGE", "repository:latest"),
            ("DEPLOY_INSTANCE_ID", "not-an-instance"),
            ("DEPLOY_DIRECTORY", "/"),
            ("DEPLOY_DIRECTORY", "relative/path"),
            ("DEPLOY_USER", "user; echo injected"),
        ]:
            with self.subTest(key=key, value=value), patch.dict(os.environ, {key: value}), patch.object(
                deployment, "aws"
            ) as aws:
                with self.assertRaises(ValueError):
                    deployment.main()
                aws.assert_not_called()

    def test_fails_when_submission_is_denied(self):
        with patch.object(deployment, "aws", return_value=result(error="AccessDenied")):
            with self.assertRaisesRegex(RuntimeError, "AccessDenied"):
                deployment.main()

    def test_propagates_remote_failure_and_nonzero_response(self):
        for status, code in [("Failed", 1), ("TimedOut", -1), ("Success", 1)]:
            with self.subTest(status=status, code=code), patch.object(
                deployment,
                "aws",
                side_effect=[
                    result({"Command": {"CommandId": "command-123"}}),
                    result({"Status": status, "ResponseCode": code}),
                ],
            ):
                with self.assertRaisesRegex(RuntimeError, "Deployment failed"):
                    deployment.main()

    def test_fails_if_command_cannot_be_monitored(self):
        with patch.object(deployment, "aws", side_effect=[
            result({"Command": {"CommandId": "command-123"}}),
            result(error="AccessDenied"),
        ]):
            with self.assertRaisesRegex(RuntimeError, "Cannot monitor SSM command command-123"):
                deployment.main()

    def test_monitoring_has_a_deadline(self):
        with patch.object(deployment, "aws", return_value=result(
            {"Command": {"CommandId": "command-123"}}
        )), patch.object(deployment.time, "monotonic", side_effect=[0, 4201]):
            with self.assertRaisesRegex(RuntimeError, "Inspect SSM command command-123"):
                deployment.main()


if __name__ == "__main__":
    unittest.main()
