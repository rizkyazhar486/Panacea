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

    def run_chain(self, chain, tmp, skip_step=0, skip_packer=False):
        """Run a real chain with a stub Blender that writes every declared output, except at step `skip_step`,
        where it exits 0 and writes nothing. All outputs already exist with stale content."""
        root = Path(tmp); name = {"rig_chain.sh": "adult_male", "rig_chain_female.sh": "vhf_denver_ct_adult_female"}[chain]
        public = root / "public/bodyexposure"
        for d in (public, root / "bodyexposure/manifest", root / "bodyexposure/qa_reports", root / "bodies", root / "bin", root / "tmp"):
            d.mkdir(parents=True)
        rig = {"adult_male": "PANACEA_RIG_ADULT_MALE", "vhf_denver_ct_adult_female": "PANACEA_RIG_VHF_DENVER_CT"}[name]
        for suffix in ("", "_ROM", "_GAIT"):
            (root / "bodies" / f"{rig}{suffix}.blend").write_text("STALE")
        for f in ("rig_adult_male", "rig_hinge_refinement", "rig_vhf_denver_ct"):
            (root / "bodyexposure/manifest" / f"{f}.json").write_text("{}")
        for f in ("rig_pose_adult_male", "rig_rom_animation", "rig_gait", "rig_vhf_denver_ct_rom", "rig_vhf_denver_ct_gait"):
            (root / "bodyexposure/qa_reports" / f"{f}.json").write_text("{}")
        for f in (f"{name}.rig_rom.glb", f"{name}.rig_motion.json"):
            (public / f).write_text("OLD")
        # Writes the value after --out/--report/--timeline-out. Fresh JSON is a valid ISB manifest.
        (root / "blender-stub").write_text("""#!/bin/sh
echo step >> "$RIG_TEST_LOG"
n=$(wc -l < "$RIG_TEST_LOG")
[ "$n" -eq "$RIG_TEST_SKIP" ] && exit 0
sleep 0.05
while [ $# -gt 0 ]; do
  case "$1" in --out|--report|--timeline-out) echo '{"fresh": true}' > "$2"; shift;; esac
  shift
done
""")
        (root / "bin/npx").write_text("""#!/bin/sh
[ -n "$RIG_TEST_SKIP_PACKER" ] && exit 0
while [ $# -gt 0 ]; do [ "$1" = -o ] && echo NEW > "$2"; shift; done
""")
        (root / "bin/node").write_text("#!/bin/sh\nexit 0\n")
        for f in ("blender-stub", "bin/npx", "bin/node"):
            (root / f).chmod(0o755)
        env = {**os.environ, "BLENDER": str(root / "blender-stub"), "PANACEA_BE_ROOT": str(root), "RIG_TEST_LOG": str(root / "log"),
               "RIG_TEST_SKIP": str(skip_step), "RIG_TEST_SKIP_PACKER": "1" if skip_packer else "",
               "PATH": f"{root}/bin:{os.environ['PATH']}", "TMPDIR": str(root / "tmp")}
        result = subprocess.run(["zsh", "-f", str(PIPELINE / chain)], cwd=root, env=env, capture_output=True, text=True, timeout=30)
        steps = len((root / "log").read_text().splitlines())
        self.assertEqual(list((root / "tmp").iterdir()), [], "temporary build directory must be removed")
        return result, steps, [(public / f"{name}.{f}").read_text().strip() for f in ("rig_rom.glb", "rig_motion.json")]

    CHAINS = {"rig_chain.sh": 7, "rig_chain_female.sh": 4}

    def test_complete_run_publishes_the_new_glb_and_timeline(self):
        for chain, count in self.CHAINS.items():
            with self.subTest(chain=chain), tempfile.TemporaryDirectory() as tmp:
                result, steps, public = self.run_chain(chain, tmp)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(steps, count)
                self.assertEqual(public, ["NEW", '{"fresh": true}'])

    def test_blender_success_without_output_stops_at_that_step(self):
        for chain, count in self.CHAINS.items():
            for skip in range(1, count + 1):
                with self.subTest(chain=chain, step=skip), tempfile.TemporaryDirectory() as tmp:
                    result, steps, public = self.run_chain(chain, tmp, skip_step=skip)
                    self.assertEqual(result.returncode, 65, result.stdout + result.stderr)
                    self.assertEqual(steps, skip, "no later step may read the stale file")
                    self.assertIn("was not written by this step", result.stderr)
                    self.assertNotIn("CHAIN done", result.stdout)
                    self.assertEqual(public, ["OLD", "OLD"])

    def test_packer_success_without_output_keeps_public_assets(self):
        for chain in self.CHAINS:
            with self.subTest(chain=chain), tempfile.TemporaryDirectory() as tmp:
                result, _, public = self.run_chain(chain, tmp, skip_packer=True)
                self.assertEqual(result.returncode, 65, result.stdout + result.stderr)
                self.assertEqual(public, ["OLD", "OLD"])


if __name__ == "__main__":
    unittest.main()
