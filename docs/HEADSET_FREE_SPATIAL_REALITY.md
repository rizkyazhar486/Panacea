# Headset-free spatial reality: integration and release gates

Base: d0fb383acc18128f3c6e2d60f0366df341b64631. This change adds an opt-in reference-atlas interaction slice, not a clinical device or production verification.

## Existing foundations
- Shared Body3D and AtlasViewer: #3022 merged. Existing touch, pointer, layer selection, source-aware raycast, camera and render scheduler remain.
- MediaPipe Tasks Vision already used for face capture; the hand model is a pinned static download. Video is processed locally, no new upload or recording path.
- Existing biological particles, CAD/CAE, RealityViewCockpit and clinical data contracts remain authoritative for their own scope.
- #1706 Doppler microphone control was closed unmerged; it is not equivalent to camera hand tracking and is not reintroduced.

## Implementation
The Body overview and /body-exposure use the existing AtlasViewer. A Spatial launcher offers optional camera and manual particle controls. Three modes: pinch-drag orbit / two-hand zoom, release-then-pinch selection, two-hand particle spread. A reference geometry particle overlay shares the Body3D scene and scheduler. The original mesh is unchanged. No headset, no additional WebGL canvas, no clinical write or patient-specific claim. The hand model runs only after explicit camera start; stopping, unmounting and hidden tab release resources. Thresholds are engineering heuristics, not validated clinical measures.

## Unverified / follow-through
- Exact-head typecheck, architecture lint, build, test script and existing QA suites.
- Real iPhone Safari and Android Chrome plus desktop webcam: permission granted/denied, restart, mirrored coordinate calibration, two hands, tracking loss, camera stop, switch tabs, fallback touch/mouse; measure latency/FPS/thermal/memory. Verify CDN/CSP and model compatibility.
- Verify mesh-derived overlay visibility, selection, dissection and GPU cleanup; visual regression on mobile.
- Clinical read-only authorized atlas projection: reuse this viewer and bind only authorized context after clinical security review. Do not link camera gestures to clinical orders or real surgery.
- Extend to anatomy source-to-target particle morphing, validated exploded views/section planes, head-tracked off-axis projection, environmental AR with capability detection and honest fallback; connect existing scientific particle and physiological simulations by canonical entity identifiers. Distinguish illustrative effects from physics solver output.
- Audit all previous Body/Clinical spatial directives, preserve existing CAD/CAE/CAM/CAS, multiscale and 4D functionality, and record source paths, actual integration, evidence and unresolved dependencies. No claim of complete integration until verified.
- Release via normal PR CI and production build-info exact SHA, followed by real-device test. No VR or camera requirement for basic use.

References: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js ; https://threejs.org/docs/#api/en/objects/Points ; https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia

## Corrective verification, 4 December 2026

The reference atlas offers anatomical surface, transparent cyan and wireframe in its existing Spatial control. All three use the same loaded mesh, camera, picked entity and dissection state. The exploded-view slider reuses the Body dissection transform. In the two-hand exploded-view mode the same 0–1 value controls separation. This transform illustrates assembly geometry. The particle overlay samples vertex positions and its spread is dimensionless.

| Capability | Implementation and test | Evidence and limits |
|---|---|---|
| Appearance | `Body3D.tsx`, `atlasRepresentation.ts`, `scripts/qa/spatial-hand-lifecycle.mjs` | Chromium rendered the repository skeletal GLB on one canvas. Switching cyan and wireframe changed the rendered pixels. Restoring the anatomical material restored the initial image. This fixture uses software WebGL. |
| Hand coordinates | `spatialGestureMath.ts`, `scripts/uji/spatial-gesture-math.mts` | A 56 px fingertip separation and 200 px palm give a 0.28 pinch ratio in landscape and portrait. Input uses image width and height. A 45 ms time constant filters the display pointer. The visibility, timing and confidence thresholds are interaction heuristics. |
| Optical input lifecycle | `SpatialHandControls.tsx`, `scripts/qa/spatial-hand-lifecycle.mjs` | The spatial camera has one owner per document, including a pending permission prompt. Stop, track interruption, hidden document and unmount release acquired tracks. Late permission results are discarded. An interruption requires deliberate restart. |
| Model loading | Same smoke command with `SPATIAL_REAL_DETECTOR=1` | Chromium loaded the packaged WASM and pinned external MediaPipe model with a synthetic browser camera. This verifies asset compatibility and initialization. Accuracy on a physical hand and real-device timing remain unknown. |
| Access and deployment baseline | Production frontend marker `ec8fd8c360f72c741b0abb44b384c6c4ebf5c8a5`, clean artifact | An anonymous 390 × 844 Chromium session reached Body Explorer. Body and Clinical workspace links showed the public landing experience. Authenticated clinical projection, patient-specific geometry, headset-free AR and head tracking have no release proof here. |
| Other branches | #3090 contains a separate spatial command surface. #3087 contains a CAE studio. #3022 supplied the merged shared-viewer path. #1706 was closed unmerged. | This integration uses the existing Body viewport. Geometry appearance and hand input produce visual commands only. |

Use `node scripts/uji/spatial-gesture-math.mts` and `node scripts/qa/spatial-hand-lifecycle.mjs` after installing the repository and browser dependencies. The default smoke uses a fake camera and a deterministic detector. The real-detector variant requires access to the pinned model. A camera-free render check follows the lifecycle cases. Production GO also requires the exact merged build marker, the actual deployed journey and appropriate device-specific evidence. The 30-minute memory, thermal and gesture latency targets remain open.


## Phone atlas inspector

The phone atlas exposes Spatial from the existing inspector header. Appearance and exploded view work with camera permission unset. The camera-live indicator and Stop control remain available when the Spatial panel is collapsed.

The Chromium regression suite uses the real phone stage and skeletal GLB with software WebGL. At 320 and 390 CSS px, it verifies one canvas, Spatial alongside Focus, reachable scale and reset controls, and release of one synthetic camera track per viewport. Physical-device optics and production deployment require separate evidence.
