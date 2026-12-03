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
