"""Regression for the offline gait source-build chain (no anatomy assets required).

A failed Blender step must abort before later steps can consume stale outputs.
The stub exercises shell execution and exit propagation, not geometry acceptance.
"""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

PIPELINE = Path(__file__).resolve().parent


@unittest.skipUnless(shutil.which("zsh"), "zsh required by the rig scripts")
class RigChainFailure(unittest.TestCase):
    def test_both_chains_stop_on_first_failed_blender_step(self):
        for chain in ("rig_chain.sh", "rig_chain_female.sh"):
            with self.subTest(chain=chain), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                log = root / "invocations"
                stub = root / "blender-stub"
                stub.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$RIG_TEST_LOG"\necho "Error: synthetic Blender failure" >&2\nexit 17\n')
                stub.chmod(0o755)
                # A stale manifest must not permit a subsequent Blender step.
                manifest = root / "bodyexposure" / "manifest"
                manifest.mkdir(parents=True)
                (manifest / "rig_adult_male.json").write_text("{}")
                # Prevent any external packaging invocation on the broken path.
                packer = root / "npx"
                packer.write_text('#!/bin/sh\necho "unexpected packer" >> "$RIG_TEST_LOG"\nexit 19\n')
                packer.chmod(0o755)
                env = {**os.environ, "BLENDER": str(stub), "PANACEA_BE_ROOT": str(root),
                       "RIG_TEST_LOG": str(log), "PATH": f"{root}:{os.environ['PATH']}",
                       "TMPDIR": str(root)}
                result = subprocess.run(["zsh", str(PIPELINE / chain)], cwd=root, env=env,
                                        capture_output=True, text=True, timeout=15)
                invocations = log.read_text().splitlines()
                self.assertEqual(result.returncode, 17, result.stdout + result.stderr)
                self.assertEqual(len(invocations), 1, invocations)
                self.assertIn("--python-exit-code 1", invocations[0])
                self.assertIn("synthetic Blender failure", result.stderr)


if __name__ == "__main__":
    unittest.main()
