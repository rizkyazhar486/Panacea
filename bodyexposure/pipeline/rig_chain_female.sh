#!/bin/zsh
# Rantai rig tungkai bawah perempuan (Visible Human Female, Denver+CT) yang dapat direproduksi.
# Pasangan rig_chain.sh (laki-laki); sebelumnya rantai ini hanya ada sebagai perintah terpisah di PROVENANCE.
#   bodyexposure/pipeline/rig_chain_female.sh
# Masukan lokal (tidak ada di repo): $ROOT/bodies/PANACEA_BODY_VHF_DENVER_CT_ADULT_FEMALE.blend, $ROOT/sources/cmu_mocap
set -euo pipefail
B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
ROOT=${PANACEA_BE_ROOT:-$HOME/Documents/Panaceamed.id/bodyexposure}
R=$ROOT/bodies; P=bodyexposure/pipeline; MAN=bodyexposure/manifest; QA=bodyexposure/qa_reports
BODY=VHF_DENVER_CT.ADULT.FEMALE; ARM=RIG.VHF_LOWER_LIMB
COV="pelvis, legs and feet only"  # kunci "coverage" laporan gait
COVL="$COV; the skeleton above the pelvis, muscles and ligaments do not move"  # label klip di glTF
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
step $R/PANACEA_RIG_VHF_DENVER_CT.blend $MAN/rig_vhf_denver_ct.json -- \
  $R/PANACEA_BODY_VHF_DENVER_CT_ADULT_FEMALE.blend -P $P/build_rig_lower_limb.py -- --out $R/PANACEA_RIG_VHF_DENVER_CT.blend --report $MAN/rig_vhf_denver_ct.json --body $BODY --hinges $MAN/rig_vhf_lower_limb_hinge.json
step $R/PANACEA_RIG_VHF_DENVER_CT_ROM.blend $QA/rig_vhf_denver_ct_rom.json -- \
  $R/PANACEA_RIG_VHF_DENVER_CT.blend -P $P/animate_rom_lower_limb.py -- --rom $MAN/rig_vhf_denver_ct.json --out $R/PANACEA_RIG_VHF_DENVER_CT_ROM.blend --report $QA/rig_vhf_denver_ct_rom.json --body $BODY --coverage "$COVL"
step $R/PANACEA_RIG_VHF_DENVER_CT_GAIT.blend $QA/rig_vhf_denver_ct_gait.json -- \
  $R/PANACEA_RIG_VHF_DENVER_CT_ROM.blend -P $P/retarget_cmu_gait.py -- --rom $MAN/rig_vhf_denver_ct.json --src $ROOT/sources/cmu_mocap --clips WALK:07:07_01,RUN:09:09_02 --out $R/PANACEA_RIG_VHF_DENVER_CT_GAIT.blend --report $QA/rig_vhf_denver_ct_gait.json --arm $ARM --body $BODY --coverage "$COV"
step $RAW/vhf_denver_ct_adult_female.rig_rom.glb $RAW/vhf_denver_ct_adult_female.rig_motion.json -- \
  $R/PANACEA_RIG_VHF_DENVER_CT_GAIT.blend -P $P/export_rig_glb.py -- --out $RAW/vhf_denver_ct_adult_female.rig_rom.glb --timeline $QA/rig_vhf_denver_ct_rom.json --gait $QA/rig_vhf_denver_ct_gait.json --timeline-out $RAW/vhf_denver_ct_adult_female.rig_motion.json --arm $ARM --coverage "$COVL" --budget 20000
npx -y gltfpack -i $RAW/vhf_denver_ct_adult_female.rig_rom.glb -o $RAW/vhf_denver_ct_adult_female.packed.glb -c -kn -km -ke -af 0 -ar 16 >/dev/null
node scripts/qa/glb-add-foot-landmarks.mjs $RAW/vhf_denver_ct_adult_female.packed.glb
[[ -s $RAW/vhf_denver_ct_adult_female.packed.glb ]] || { echo "CHAIN FAILED: gltfpack wrote no GLB" >&2; exit 65; }
mv -f $RAW/vhf_denver_ct_adult_female.packed.glb public/bodyexposure/vhf_denver_ct_adult_female.rig_rom.glb
mv -f $RAW/vhf_denver_ct_adult_female.rig_motion.json public/bodyexposure/vhf_denver_ct_adult_female.rig_motion.json
echo "CHAIN done"
