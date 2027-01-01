#!/usr/bin/env python3
"""Reproducibly extracts public/scale/cell-cochlear-ihc-mouse.glb (sensory-ent/sel)
from BioImage Archive S-BIAD4285 (CochleaNet, CC BY 4.0, DOI 10.6019/S-BIAD4285).
Single median-volume wild-type mouse right cochlear Inner Hair Cell (M_02R, ID=137,
Vglut3+, 0.38 um isotropic light-sheet, NOT used in CochleaNet training).
"""
import hashlib
import json
import os
import struct
import zipfile
import zlib
from pathlib import Path
import numpy as np
from scipy import ndimage
from skimage.measure import marching_cubes
import fast_simplification
from PIL import Image, ImageDraw

ZIP_PATH = "/tmp/cochlea/M_IHC.ome.zarr.zip"
OUT_GLB = str(Path(__file__).resolve().parents[2] / "public/scale/cell-cochlear-ihc-mouse.glb")
QA_PNG = "/tmp/cochlea/qa-cell-cochlear-ihc-mouse.png"
TARGET_ID = 137
SPACING = 0.38  # um isotropic (s0)
VOX_VOL = SPACING ** 3
COPYRIGHT = (
    "BioImage Archive S-BIAD4285 (DOI 10.6019/S-BIAD4285) — CochleaNet mouse cochlea M_02R "
    "Vglut3+ IHC #137 (automatic 3D U-Net, unproofread; Roos L et al., DOI 10.1101/2025.11.16.688700); "
    "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/"
)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def check_manifold(faces: np.ndarray) -> tuple[int, int]:
    e = np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    es = np.sort(e, axis=1)
    _, counts = np.unique(es, axis=0, return_counts=True)
    return int((counts > 2).sum()), int((counts == 1).sum())


def signed_volume(verts: np.ndarray, faces: np.ndarray) -> float:
    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    return float(np.sum(np.einsum("ij,ij->i", v0, np.cross(v1, v2))) / 6.0)


def compute_normals(verts: np.ndarray, faces: np.ndarray) -> np.ndarray:
    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    n = np.zeros_like(verts, dtype=np.float64)
    np.add.at(n, faces[:, 0], fn)
    np.add.at(n, faces[:, 1], fn)
    np.add.at(n, faces[:, 2], fn)
    norm = np.linalg.norm(n, axis=1, keepdims=True)
    norm[norm < 1e-12] = 1.0
    return (n / norm).astype(np.float32)


def pad4(b: bytes) -> bytes:
    r = len(b) % 4
    return b if r == 0 else b + b"\x00" * (4 - r)


def build_glb(parts: list[dict], extras: dict) -> bytes:
    bin_chunks, buffer_views, accessors, meshes, nodes, materials = [], [], [], [], [], []
    offset = 0
    for idx, part in enumerate(parts):
        pos = part["verts"].astype(np.float32)
        nrm = compute_normals(pos, part["faces"])
        ind = part["faces"].astype(np.uint32)
        for arr, target in [(pos.tobytes(), 34962), (nrm.tobytes(), 34962), (ind.tobytes(), 34963)]:
            padded = pad4(arr)
            buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(arr), "target": target})
            bin_chunks.append(padded)
            offset += len(padded)
        b = idx * 3
        accessors.append({
            "bufferView": b, "componentType": 5126, "count": int(len(pos)), "type": "VEC3",
            "min": [float(x) for x in pos.min(axis=0)], "max": [float(x) for x in pos.max(axis=0)],
        })
        accessors.append({"bufferView": b + 1, "componentType": 5126, "count": int(len(nrm)), "type": "VEC3"})
        accessors.append({"bufferView": b + 2, "componentType": 5125, "count": int(ind.size), "type": "SCALAR"})
        materials.append({
            "name": part["name"],
            "pbrMetallicRoughness": {"baseColorFactor": part["color"], "metallicFactor": 0.04, "roughnessFactor": 0.55},
            "doubleSided": False,
        })
        meshes.append({"name": part["name"], "primitives": [{"attributes": {"POSITION": b, "NORMAL": b + 1}, "indices": b + 2, "material": idx, "mode": 4}]})
        nodes.append({"name": part["name"], "mesh": idx, "extras": {"class": part["class"]}})

    bin_data = b"".join(bin_chunks)
    gltf = {
        "asset": {"version": "2.0", "generator": "PanaceaMed ekstrak-cochlea-ihc-sbiad4285.py", "copyright": COPYRIGHT},
        "scene": 0,
        "scenes": [{"name": "cochlear_ihc_m02r_137", "nodes": list(range(len(nodes))), "extras": extras}],
        "nodes": nodes, "materials": materials, "meshes": meshes,
        "buffers": [{"byteLength": len(bin_data)}], "bufferViews": buffer_views, "accessors": accessors,
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    jr = len(json_bytes) % 4
    if jr:
        json_bytes += b" " * (4 - jr)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    return (
        struct.pack("<III", 0x46546C67, 2, total)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
        + struct.pack("<II", len(bin_data), 0x004E4942) + bin_data
    )


def render_qa_sheet(verts: np.ndarray, faces: np.ndarray, out_path: str) -> None:
    size = 320
    sheet = Image.new("RGB", (size * 3, size), (12, 16, 22))
    center = (verts.min(0) + verts.max(0)) / 2.0
    span = float(max((verts.max(0) - verts.min(0)).max(), 1e-3)) * 1.25
    views = [("XY", (0, 1, 2)), ("XZ", (0, 2, 1)), ("YZ", (1, 2, 0))]
    light = np.array([0.4, 0.5, 0.77])
    light /= np.linalg.norm(light)
    for vi, (label, ax) in enumerate(views):
        im = Image.new("RGB", (size, size), (14, 19, 28))
        draw = ImageDraw.Draw(im)
        c = verts - center
        px = (c[:, ax[0]] / span + 0.5) * size
        py = (0.5 - c[:, ax[1]] / span) * size
        pz = c[:, ax[2]]
        # Painter sort back-to-front
        tri_z = pz[faces].mean(axis=1)
        order = np.argsort(tri_z)
        for fi in order:
            f = faces[fi]
            v0, v1, v2 = verts[f[0]], verts[f[1]], verts[f[2]]
            n = np.cross(v1 - v0, v2 - v0)
            nl = np.linalg.norm(n)
            if nl < 1e-9:
                continue
            n /= nl
            shade = max(0.18, abs(float(np.dot([n[ax[0]], n[ax[1]], n[ax[2]]], light))))
            col = (int(90 + 140 * shade), int(175 + 70 * shade), int(130 + 95 * shade))
            draw.polygon([(px[f[0]], py[f[0]]), (px[f[1]], py[f[1]]), (px[f[2]], py[f[2]])], fill=col)
        draw.text((10, 10), f"{label} ({span/1.25:.1f} um span)", fill=(230, 240, 250))
        sheet.paste(im, (vi * size, 0))
    sheet.save(out_path)


def main() -> None:
    # Assemble bounding box around TARGET_ID from s0 chunks
    z0, y0, x0 = 1215 - 6, 2106 - 6, 687 - 6
    z1, y1, x1 = 1267 + 7, 2165 + 7, 721 + 7
    vol = np.zeros((z1 - z0, y1 - y0, x1 - x0), dtype=np.uint64)
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        for cz in range(z0 // 64, (z1 - 1) // 64 + 1):
            for cy in range(y0 // 64, (y1 - 1) // 64 + 1):
                for cx in range(x0 // 64, (x1 - 1) // 64 + 1):
                    key = f"M_IHC.ome.zarr/s0/{cz}/{cy}/{cx}"
                    if key not in zf.namelist():
                        continue
                    arr = np.frombuffer(zlib.decompress(zf.read(key)), dtype="<u8").reshape(64, 64, 64)
                    sz0, sz1 = max(z0, cz * 64), min(z1, (cz + 1) * 64)
                    sy0, sy1 = max(y0, cy * 64), min(y1, (cy + 1) * 64)
                    sx0, sx1 = max(x0, cx * 64), min(x1, (cx + 1) * 64)
                    vol[sz0 - z0 : sz1 - z0, sy0 - y0 : sy1 - y0, sx0 - x0 : sx1 - x0] = arr[
                        sz0 - cz * 64 : sz1 - cz * 64, sy0 - cy * 64 : sy1 - cy * 64, sx0 - cx * 64 : sx1 - cx * 64
                    ]
    mask = (vol == TARGET_ID)
    # Hard unclipped check on all 6 faces
    face_touch = int(
        mask[0].sum() + mask[-1].sum() + mask[:, 0].sum() + mask[:, -1].sum() + mask[:, :, 0].sum() + mask[:, :, -1].sum()
    )
    assert face_touch == 0, f"IHC #{TARGET_ID} touches crop boundary: {face_touch}"
    lbl, n_comp = ndimage.label(mask)
    assert n_comp == 1, f"Expected 1 connected component, got {n_comp}"
    raw_vox = int(mask.sum())
    raw_vol = raw_vox * VOX_VOL

    # Smooth binary mask slightly for marching cubes & match exact voxel volume
    sm = ndimage.gaussian_filter(mask.astype(np.float32), sigma=0.7)
    lo, hi = 0.35, 0.65
    best = None
    for _ in range(12):
        mid = 0.5 * (lo + hi)
        v, f, _, _ = marching_cubes(sm, level=mid, spacing=(SPACING, SPACING, SPACING))
        v = v[:, [2, 1, 0]].astype(np.float64)
        f = f[:, [0, 2, 1]].astype(np.uint32)
        sv = signed_volume(v, f)
        if sv < 0:
            f = f[:, [0, 2, 1]]
            sv = -sv
        if best is None or abs(sv - raw_vol) < abs(best[2] - raw_vol):
            best = (v, f, sv, mid)
        if sv > raw_vol:
            lo = mid
        else:
            hi = mid
    verts, faces, mc_vol, iso = best
    # Simplify while preserving closed 2-manifold
    vs, fs = fast_simplification.simplify(verts.astype(np.float32), faces.astype(np.int32), target_reduction=0.72, agg=6)
    e1 = vs[fs[:, 1]] - vs[fs[:, 0]]
    e2 = vs[fs[:, 2]] - vs[fs[:, 0]]
    fs = fs[np.linalg.norm(np.cross(e1, e2), axis=1) > 1e-8].astype(np.uint32)
    used = np.unique(fs)
    remap = np.full(len(vs), -1, dtype=np.int32)
    remap[used] = np.arange(len(used), dtype=np.int32)
    verts = vs[used].astype(np.float64)
    faces = remap[fs].astype(np.uint32)
    # Center mesh around origin (preserving micrometre scale)
    verts -= (verts.min(0) + verts.max(0)) / 2.0
    mesh_vol = signed_volume(verts, faces)
    if mesh_vol < 0:
        faces = faces[:, [0, 2, 1]]
        mesh_vol = -mesh_vol
    nm_e, bnd_e = check_manifold(faces)
    assert nm_e == 0 and bnd_e == 0, f"Not watertight 2-manifold: nm={nm_e}, bnd={bnd_e}"
    vol_diff_pct = 100.0 * (mesh_vol - raw_vol) / raw_vol
    assert abs(vol_diff_pct) <= 2.0, f"Volume diff too high: {vol_diff_pct:.2f}%"
    ext = verts.max(0) - verts.min(0)

    extras = {
        "unit": "micrometre",
        "sourceAccession": "S-BIAD4285",
        "specimen": "M_02R",
        "instanceId": TARGET_ID,
        "species": "Mus musculus",
        "ageDays": 52,
        "sex": "unknown",
        "uberon": "UBERON:0001844",
        "segmentationMethod": "CochleaNet automatic 3D U-Net (unproofread; not in training set)",
        "rawVoxels": raw_vox,
        "voxelVolumeUm3": round(raw_vol, 2),
        "meshVolumeUm3": round(mesh_vol, 2),
        "volumeDiffPct": round(vol_diff_pct, 2),
        "isoLevel": round(iso, 4),
        "nonManifoldEdges": nm_e,
        "boundaryEdges": bnd_e,
        "clippedFaces": face_touch,
        "zipSha256": sha256_file(ZIP_PATH),
    }
    glb = build_glb(
        [{"name": "Cochlear_IHC_Vglut3_137", "class": "cochlear_ihc_vglut3", "verts": verts, "faces": faces, "color": [0.32, 0.78, 0.62, 1.0]}],
        extras,
    )
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    with open(OUT_GLB, "wb") as f:
        f.write(glb)
    render_qa_sheet(verts, faces, QA_PNG)
    glb_sha = sha256_file(OUT_GLB)
    print(f"Wrote {OUT_GLB} ({len(glb):,} B, sha256={glb_sha})")
    print(f"  verts={len(verts)}, tris={len(faces)}, nm={nm_e}, bnd={bnd_e}, clipped={face_touch}")
    print(f"  extent={ext[0]:.2f} x {ext[1]:.2f} x {ext[2]:.2f} um | raw={raw_vol:.2f} um^3 vs mesh={mesh_vol:.2f} um^3 ({vol_diff_pct:+.2f}%) | iso={iso:.4f}")
    print(f"  QA PNG: {QA_PNG}")


if __name__ == "__main__":
    main()
