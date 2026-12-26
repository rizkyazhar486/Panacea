#!/bin/zsh
# Rantai rig laki-laki dewasa yang dapat direproduksi — SELALU mulai dari rig ISB (tanpa --hinges), supaya fit engsel
# tidak pernah dijalankan pada pusat yang sudah disempurnakan (kesalahan yang pernah terjadi: pergeseran bertumpuk).
#   bodyexposure/pipeline/rig_chain.sh [--preview]
set -euo pipefail
B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
ROOT=${PANACEA_BE_ROOT:-$HOME/Documents/Panaceamed.id/bodyexposure}
M=$ROOT/PANACEA_HUMAN_MASTER_v011.blend; R=$ROOT/bodies; P=bodyexposure/pipeline; MAN=bodyexposure/manifest; QA=bodyexposure/qa_reports
# Preserve process and Python-script failure status; stale outputs must not be reused.
run() { "$B" -b --python-exit-code 1 "$@"; }
# Blender can exit 0 without writing what a step promises; last run's file would then be packed as if it were new.
# step <output>... -- <blender args>: every declared output must be non-empty and written by this step.
step() {
  local -a outs; local f
  while [[ $1 != -- ]]; do outs+=("$1"); shift; done; shift
  touch $RAW/stamp
  run "$@"
  for f in $outs; do
    [[ -s $f && $f -nt $RAW/stamp ]] || { echo "CHAIN FAILED: $f was not written by this step" >&2; exit 65; }
  done
}
RAW=$(mktemp -d)  # the GLB and its timeline are built here and published together at the end
TRAPEXIT() {
  local code=$?
  rm -rf -- "$RAW"
  (( code == 0 )) || echo "CHAIN FAILED (exit $code): public/bodyexposure is unchanged. Reports in $MAN and $QA may come from this partial run; restore them with git checkout." >&2
}
step $R/PANACEA_RIG_ADULT_MALE.blend $MAN/rig_adult_male.json -- \
  $M -P $P/build_rig.py -- --out $R/PANACEA_RIG_ADULT_MALE.blend --report $MAN/rig_adult_male.json            # 1. ISB
python3 -c "import json,sys; d=json.load(open('$MAN/rig_adult_male.json')); sys.exit(1 if d.get('hinge_refinement') else 0)"  # wajib ISB murni
step $MAN/rig_hinge_refinement.json -- \
  $M -P $P/fit_hinge_centres.py -- --rig $MAN/rig_adult_male.json --out $MAN/rig_hinge_refinement.json           # 2. fit dari ISB
step $R/PANACEA_RIG_ADULT_MALE.blend $MAN/rig_adult_male.json -- \
  $M -P $P/build_rig.py -- --out $R/PANACEA_RIG_ADULT_MALE.blend --report $MAN/rig_adult_male.json --hinges $MAN/rig_hinge_refinement.json  # 3
step $QA/rig_pose_adult_male.json -- \
  $R/PANACEA_RIG_ADULT_MALE.blend -P $P/check_rig_pose.py -- --rom $MAN/rig_adult_male.json --out $QA/rig_pose_adult_male.json
PV=(); [[ "${1:-}" == "--preview" ]] && PV=(--preview $ROOT/renders/rom_preview_1280x720.mp4)
step $R/PANACEA_RIG_ADULT_MALE_ROM.blend $QA/rig_rom_animation.json -- \
  $R/PANACEA_RIG_ADULT_MALE.blend -P $P/animate_rom.py -- --rom $MAN/rig_adult_male.json --out $R/PANACEA_RIG_ADULT_MALE_ROM.blend --report $QA/rig_rom_animation.json $PV
# gerak berjalan & berlari dari motion capture CMU (sources/cmu_mocap: 07.asf/07_01.amc, 09.asf/09_02.amc)
step $R/PANACEA_RIG_ADULT_MALE_GAIT.blend $QA/rig_gait.json -- \
  $R/PANACEA_RIG_ADULT_MALE_ROM.blend -P $P/retarget_cmu_gait.py -- --rom $MAN/rig_adult_male.json --src $ROOT/sources/cmu_mocap --clips WALK:07:07_01,RUN:09:09_02 --out $R/PANACEA_RIG_ADULT_MALE_GAIT.blend --report $QA/rig_gait.json
step $RAW/adult_male.rig_rom.glb $RAW/adult_male.rig_motion.json -- \
  $R/PANACEA_RIG_ADULT_MALE_GAIT.blend -P $P/export_rig_glb.py -- --out $RAW/adult_male.rig_rom.glb --timeline $QA/rig_rom_animation.json --gait $QA/rig_gait.json --timeline-out $RAW/adult_male.rig_motion.json
# -af 0: jangan resample animasi (default 30 Hz menggeser kunci 24 fps); -ar 16: rotasi 16 bit (sambungan loop < 0,1°)
npx -y gltfpack -i $RAW/adult_male.rig_rom.glb -o $RAW/adult_male.packed.glb -c -kn -km -ke -af 0 -ar 16 >/dev/null
# ENG-D7-03: node landmark kaki bernama (tumit = kalkaneus, bola = kepala MT1) sebagai anak FOOT.L/R; hanya JSON yang berubah
node scripts/qa/glb-add-foot-landmarks.mjs $RAW/adult_male.packed.glb
[[ -s $RAW/adult_male.packed.glb ]] || { echo "CHAIN FAILED: gltfpack wrote no GLB" >&2; exit 65; }
mv -f $RAW/adult_male.packed.glb public/bodyexposure/adult_male.rig_rom.glb
mv -f $RAW/adult_male.rig_motion.json public/bodyexposure/adult_male.rig_motion.json
echo "CHAIN done"
