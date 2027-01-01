# D7 source-bound measurement evidence

Base: `0b1ed844`. Scope: the public male and Denver female WALK/RUN rigs already claimed by the D7 reproducer. D7 remains **REPORTED**, with no ledger promotion.

The reproducer previously emitted rounded-only residuals and no source identity. A residual of 30.04 mm could become 30.0 mm before acceptance evaluated the 30 mm research placeholder. It could also emit a success-shaped report when a required animation was missing. The revised report keeps full-precision metre/second and millimetre values as acceptance inputs, with separate display rounding. It records SHA-256 of the actual GLB, reproducer, and regression implementation, the frame/unit contract, and each valid phase's sampled times and pelvis-relative AP coordinates. No geometry, landmark definition, or threshold changes are included.

## Reproduction

```sh
node scripts/qa/glb-foot-contact-reproduce.mjs public/bodyexposure/adult_male.rig_rom.glb
node scripts/qa/glb-foot-contact-reproduce.mjs public/bodyexposure/vhf_denver_ct_adult_female.rig_rom.glb
node --test scripts/qa/foot-contact-math.test.mjs
node --experimental-transform-types --import=./scripts/uji/typescript-resolver.mjs scripts/uji/body-gait-foot-contact-reproduction.mts
```

The mandatory `npm run uji` suite regenerates both complete reports and compares their complete JSON, including source identities and raw samples. The build's Node QA discovers the independent math regressions. Negative controls change copies of the real GLB: missing/duplicate WALK or RUN, missing pelvis/foot, zero scale and reflection. Each must exit unsuccessfully, identify its cause, and emit no success report. Invalid contact thresholds, malformed/nonfinite sample arrays, unordered times and regression overflow are also rejected. A 30.04 mm synthetic residual is still rejected by the actual acceptance evaluator although display rounding reads 30.0 mm. This fixture proves numerical behavior, not patient biomechanics.

## Source identity and current measurements

| Public GLB | SHA-256 |
| --- | --- |
| adult_male.rig_rom.glb | 0d4a95646feac9d64a8c734877090d11d5a366d0b825a3f8ac9bf3a8df35450b |
| vhf_denver_ct_adult_female.rig_rom.glb | 73b112ed087bbdbf0778232f2fede7ea27e1b55ca0d2d363b0260552821a4525 |

| Variant/clip/landmark | Valid phases | RMS mm | Maximum mm |
| --- | ---: | ---: | ---: |
| Male WALK plantar heel | 2 | 7.763764946696831 | 16.643469604190706 |
| Male WALK plantar toe | 2 | 8.68758191375185 | 16.57656235993915 |
| Male RUN plantar heel/toe | 0 | unavailable | unavailable |
| Female WALK/RUN plantar heel/toe | 0 | unavailable | unavailable |

The lowest-point method has one RUN phase for each variant and therefore lacks bilateral phase coverage. Switching lowest vertex identity adds rolling/selection noise, so its residual is not actual ground slip. A finite positive but wrong unit scale cannot be identified from arbitrary geometry alone: the GLB metre convention and pinned source hashes bind these measurements to the inspected source. Zero/singular/reflected transforms are rejected. This does not establish physical calibration for arbitrary replacement assets.

## Native Blender cross-check and limits

Blender **5.2.2 LTS**, build `d13f752e3b9c`, successfully reran the existing `bodyexposure/pipeline/check_foot_slide.py` against both local native GAIT sources without saving them:

- `PANACEA_RIG_ADULT_MALE_GAIT.blend`: SHA-256 `6b5b15a38bfc0ca0dc3f5d578fa8b577c8854ef4393f4b5bf4f9cb6cfb4cb660`, 21,660,197 bytes.
- `PANACEA_RIG_VHF_DENVER_CT_GAIT.blend`: SHA-256 `e5821ff40a5a0a879bb1f2946720325bf07bb700aa16bafc80c436ce45a086d1`, 27,676,730 bytes; `--arm RIG.VHF_LOWER_LIMB --body VHF_DENVER_CT.ADULT.FEMALE`.

The male legacy WALK heel was 24.5 RMS/32.5 maximum mm, toe 11.2/29.9 mm. Female legacy WALK heel was 5.0/7.7 mm, toe 7.6/12.9 mm. These reproduce legacy method results; they do **not** validate corrected plantar contact. The native legacy script uses each marker's own floor and duplicates loop end frames, while the GLB reproducer uses one clip-wide floor and joins loop phases. The native source files are local dependencies, not newly published artifacts. Its output cannot substitute for independent Blender reproduction of the corrected full contact methodology.

Remaining D7 work: valid plantar contacts for RUN and female variants, independent corrected Blender/rig reproduction, and justified engineering acceptance limits. Existing 15 mm RMS/30 mm peak limits remain expressly research placeholders, without literature or clinical validation. Rigid ankle-attached markers and a fitted forward speed measure regression residuals, not ground-truth foot slip; no clinical approval or anatomical source modification is inferred.

## Validation

Focused final source replay, source identity, eight corrupted-GLB cases, four invalid threshold cases, and raw acceptance regression passed. Math QA: 3/3 passed. The build completed its 975/975 Node QA tests. Native Blender checks completed for both variants as described above. `git diff --check` passed.

Full local build/typecheck, frontend `npm run uji`, and server `npm run uji` were interrupted with exit 130 at the integrator's request to avoid concurrent heavy processes exhausting host resources. They are **not** recorded as passed. Remaining full gates are queued serially; exact-head CI and required integration checks must finish before merge. Local logs are supplementary; the committed automated suites are the reproducible contract.

## 2026-12-23 — Current exact-source engineering rerun (supersedes historical asset table above)

**Status: engineering measurements reproduced; legacy D7 still REPORTED; external threshold decision EXT-D7-A remains pending.** The dated historical tables above are retained for traceability, not a current verdict.

Baseline main `0519b4b397b086bffce898ad584eea80267809ac`; D7 metric-consistency correction was tested at draft head `552afb31181b341b73bfc04bd3d4a36e8f9dc609`. Actual public asset SHA-256:

| Rig | SHA-256 |
| --- | --- |
| adult_male.rig_rom.glb | 31ea46dc63eae512aab4303bcd2ed4df198cc508a72b7cbe7bcf0e00feaafbb7 |
| vhf_denver_ct_adult_female.rig_rom.glb | c91509620a4a777bc2b2e1d3b40349f7dd233939957dc2e6efc74a6aab9d1719 |

The deterministic JavaScript reproducer regenerated both complete committed JSON reports exactly, including every source hash, raw sample, and clip. Three repository tests (foot metrics, source contact replay, gait measurability) passed with real GLBs and the metric-consistency correction. Under the **existing engineering research bounds** of 15 mm RMS, 30 mm peak and at least two qualifying phases with bilateral coverage, all four fixtures are measurable and within the bounds.

| Body | Clip | Landmark | RMS / peak (mm) | Sample counts per continuous phase L / R |
| --- | --- | --- | ---: | --- |
| Male | WALK | Heel/calcaneus | 7.7316 / 16.5836 | 9 / 4 |
| Male | WALK | Forefoot/ball | 6.8624 / 16.0694 | 11 / 6 |
| Male | RUN | Heel | N/A, no measured rearfoot stance | 0 / 0 |
| Male | RUN | Forefoot/ball | 4.4554 / 6.0321 | 3 / 3 |
| Female | WALK | Heel/calcaneus | 5.1091 / 9.6700 | 10 / 3, 4 |
| Female | WALK | Forefoot/ball | 6.1916 / 12.3002 | 5 / 11 |
| Female | RUN | Heel | N/A, no measured rearfoot stance | 0 / 0 |
| Female | RUN | Forefoot/ball | 1.9875 / 3.1358 | 3 / 3 |

### Independent native importer reproduction

The published-rig Blender reproducer initially failed on Blender 4.3.2 because its importer binds each target object's actions via named NLA tracks, not the Blender 5 action-slot representation. The focused correction supports the observed Blender 4.3 layout by checking every target/property/index/frame range and exact object action binding against the source GLB; it leaves the layered importer path intact. No asset geometry, movement, clinical claims or thresholds change.

```sh
node scripts/qa/decode-rig-for-blender.mjs --decoded-dir /tmp/pmd-gait-decoded
node scripts/qa/glb-foot-contact-reproduce.mjs public/bodyexposure/adult_male.rig_rom.glb --out /tmp/pmd-gait-male.json
node scripts/qa/glb-foot-contact-reproduce.mjs public/bodyexposure/vhf_denver_ct_adult_female.rig_rom.glb --out /tmp/pmd-gait-female.json
blender -b --factory-startup --python-exit-code 1 --python bodyexposure/pipeline/reproduce_public_contact_blender.py -- --decoded-dir /tmp/pmd-gait-decoded --out /tmp/pmd-gait-native.json
node scripts/qa/compare-blender-gait-contact.mjs /tmp/pmd-gait-native.json /tmp/pmd-gait-male.json /tmp/pmd-gait-female.json
blender -b --factory-startup --python-exit-code 1 --python bodyexposure/pipeline/test_reproduce_public_contact_blender_43.py -- --decoded-dir /tmp/pmd-gait-decoded
```

First cross-library rerun: **9/9 measured mesh-marker metric pairs**, maximum floor difference 0.000074259 m, speed difference 0.000059543 m/s, slide difference 0.01157284 mm; below the existing 0.0001 m, 0.0002 m/s and 0.02 mm comparison tolerances respectively. Three synthetic invalid imported bindings (missing, wrong-object same-duration action, extra track) were all rejected. These 9 pairs cover mesh-derived markers and sole, not the anatomical landmark pairs listed above. Blender 5 runtime compatibility is not independently rerun in this session.

### Threshold review and unresolved scientific interpretation

The prepared reviewer record `DOCS/governance/decisions/EXT_D7_A_GAIT_THRESHOLD_REFERENCE.md` references a 15%-cycle minimum stance in addition to the numerical research limits. This needs an explicit definition of occupancy versus elapsed duration. At 24 Hz, a phase of three consecutive samples is 3/18 = 16.67% sample occupancy for RUN, but the elapsed timestamp span is only (3−1)/18 = 11.11% of the cycle. Both RUN fixtures therefore do **not** demonstrate a continuous 15% elapsed phase. WALK male right heel has four samples, 15.38% occupancy but 11.54% elapsed span. WALK female right heel has separate three- and four-sample phases, not a single continuous seven-sample phase. No threshold or contact window has been adjusted to make these pass. A qualified independent reviewer must resolve whether sample occupancy or elapsed duration is appropriate, rather than count unsupported time.

Primary related visual-perception research: Pražák M, Hoyet L, O'Sullivan C. *Perceptual evaluation of footskate cleanup*, SCA 2011, [DOI 10.1145/2019406.2019444](https://doi.org/10.1145/2019406.2019444), [author manuscript](https://mprazak.info/assets/sca2011.pdf). The experiment found that some small foot translations are perceptible and corrected animation is preferred. Its imposed trajectory displacement and viewing conditions are not the pelvis-relative fitted contact residual used here. It does not establish the Panacea 15/30 mm limits as clinically validated or guarantee invisibility. The limits remain provisional engineering targets for educational animation; medical diagnosis, force-plate or pedobarographic measurement, orthotic manufacturing and patient-specific gait prediction remain outside this evidence.

**Review decision required:** accept or revise the teaching-animation thresholds and define the phase duration convention with documented rationale; qualified independent reviewer and dated decision required by EXT-D7-A. Neither AI-generated comparison nor the present draft is a signature. Retain D7 as REPORTED until its original acceptance contract and integration are satisfied. No denominator modification.

### Updated native landmark evidence (same execution, schema 2)

A second correction adds strict native measurement of the **actual named anatomical node positions** `FOOT_LANDMARK_HEEL_<side>` and `FOOT_LANDMARK_BALL_<side>`, not a nearest mesh point or missing-data fallback. Source hash, exact node identity, parent, local transform and animation binding are checked before and after the rest reset. The independent comparator supports historical schema 1 without naming it anatomical proof; schema 2 requires bilateral named landmark identity, phase windows, applicable bilateral stance and measured residuals. Both named RUN heel exclusions remain zero-phase with no fabricated metric.

Actual Blender 4.3.2 report: `bodyexposure/qa_reports/gait_contact_blender_reproduction.v2.json`. Comparison against the unchanged source-bound JavaScript reports: **15/15 metric pairs pass**, of which **6/6 are named anatomical landmark pairs**; both named RUN heel no-stance windows agree. Maximum cross-library floor difference 0.000074259 m, speed difference 0.000128384 m/s and slide difference 0.01157284 mm. All seven native in-memory binding negative controls rejected (three animation action controls; missing, duplicate, displaced and wrong-parent anatomical landmark). The Node comparator suite uses explicit synthetic negatives and the actual generated schema 2 artifact against the independently regenerated JavaScript report. No assets or thresholds changed.

### Supplemental interpolation sensitivity (not acceptance evidence)

An isolated diagnostic copy of the JS reproducer resampled the same pinned clips at 120 and 240 Hz without changing the 15 mm contact window, then computed the timestamp span as a proportion of the clip for each continuous phase. This is animation interpolation, not new force-plate data or a new acceptance test. At 240 Hz: male RUN ball L 14.44%, R 12.22%; female RUN ball L 14.44%, R 17.22%; male WALK heel R 8.46% and ball R 7.31%; female WALK heel R 8.46% and 10.77% in two separate phases, ball L 13.46%. The 120 Hz estimates agree on the relevant below-15% cases. The phase-boundary and sampled-floor sensitivity reinforce the need for an explicit review of the duration criterion. These diagnostic results must not replace the existing 24 Hz contract, lower its threshold, or imply physiological gait validity.
