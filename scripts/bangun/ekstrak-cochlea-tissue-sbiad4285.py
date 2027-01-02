#!/usr/bin/env python3
"""Reproducibly extracts public/scale/tissue-cochlea-ihc-sgn-mouse.glb (sensory-ent/jaringan)
from BioImage Archive S-BIAD4285 (CochleaNet, CC BY 4.0, DOI 10.6019/S-BIAD4285).
Co-registered right mouse cochlea (M_02R, 52d WT, 0.38 um s0 / 0.76 um s1 isotropic light-sheet)
interior cochlear-turn region centered at s0=(2400, 1824, 2784) containing:
  - cochlear_ihc_row: Vglut3+ inner hair cells (IHC, unclipped full cell instances)
  - cochlear_sgn_cluster: PV+ spiral ganglion neurons (SGN, unclipped full cell instances)
Note: automatic 3D U-Net segmentations (unproofread; M_02R not in CochleaNet training set).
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

IHC_ZIP = "/tmp/cochlea/M_IHC.ome.zarr.zip"
SGN_ZIP = "/tmp/cochlea/M_SGN.ome.zarr.zip"
OUT_GLB = str(Path(__file__).resolve().parents[2] / "public/scale/tissue-cochlea-ihc-sgn-mouse.glb")
QA_PNG = "/tmp/cochlea/qa-tissue-cochlea-ihc-sgn-mouse.png"
SPACING_S1 = 0.76  # um isotropic (s1 = 2x downsample of s0 0.38 um)
CENTER_S1 = (1390, 930, 900)
HALF_S1 = (180, 140, 220)  # covers both Organ of Corti Vglut3+ IHC row & Rosenthal's canal PV+ SGNs
MAX_IHC = 18
MAX_SGN = 40
MIN_SGN_DIST_UM = 35.0  # strictly exclude PV+ IHC false-positives inside the Organ of Corti!
COPYRIGHT = (
    "BioImage Archive S-BIAD4285 (DOI: 10.6019/S-BIAD4285) — CochleaNet mouse cochlea M_02R "
    "Vglut3+ IHC + PV+ SGN co-registered region (automatic 3D U-Net, unproofread; "
    "Roos L et al., DOI 10.1101/2025.11.16.688700); "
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


def load_s1_box(zip_path: str, prefix: str, z0: int, z1: int, y0: int, y1: int, x0: int, x1: int) -> np.ndarray:
    vol = np.zeros((z1 - z0, y1 - y0, x1 - x0), dtype=np.uint64)
    with zipfile.ZipFile(zip_path, "r") as zf:
        meta = json.loads(zf.read(f"{prefix}/s1/.zarray"))
        assert meta["chunks"] == [64, 64, 64], meta["chunks"]
        names = set(zf.namelist())
        for cz in range(z0 // 64, (z1 - 1) // 64 + 1):
            for cy in range(y0 // 64, (y1 - 1) // 64 + 1):
                for cx in range(x0 // 64, (x1 - 1) // 64 + 1):
                    key = f"{prefix}/s1/{cz}/{cy}/{cx}"
                    if key not in names:
                        continue
                    arr = np.frombuffer(zlib.decompress(zf.read(key)), dtype="<u8").reshape(64, 64, 64)
                    sz0, sz1 = max(z0, cz * 64), min(z1, (cz + 1) * 64)
                    sy0, sy1 = max(y0, cy * 64), min(y1, (cy + 1) * 64)
                    sx0, sx1 = max(x0, cx * 64), min(x1, (cx + 1) * 64)
                    vol[sz0 - z0 : sz1 - z0, sy0 - y0 : sy1 - y0, sx0 - x0 : sx1 - x0] = arr[
                        sz0 - cz * 64 : sz1 - cz * 64, sy0 - cy * 64 : sy1 - cy * 64, sx0 - cx * 64 : sx1 - cx * 64
                    ]
    return vol


def mesh_unclipped_instances(vol: np.ndarray, max_keep: int, min_vox: int, target_red: float, exclude_mask: np.ndarray | None = None, min_dist_um: float = 0.0) -> tuple[np.ndarray, np.ndarray, list[int], float]:
    sz, sy, sx = vol.shape
    dist_um = ndimage.distance_transform_edt(~exclude_mask) * SPACING_S1 if (exclude_mask is not None and min_dist_um > 0) else None
    uniq, cnts = np.unique(vol, return_counts=True)
    cands = []
    for u, c in zip(uniq, cnts):
        if u == 0 or c < min_vox:
            continue
        cands.append((int(c), int(u)))
    cands.sort(reverse=True)
    all_v, all_f = [], []
    kept = []
    min_seen = float("inf")
    v_off = 0
    for _, inst_id in cands:
        if len(kept) >= max_keep:
            break
        mask = (vol == inst_id)
        # Skip instances touching any face of the box (no cut half-cells!)
        if mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any() or mask[:, :, 0].any() or mask[:, :, -1].any():
            continue
        if dist_um is not None:
            d_obj = float(dist_um[mask].min())
            if d_obj < min_dist_um:
                continue
        else:
            d_obj = 0.0
        zs, ys, xs = np.nonzero(mask)
        z0, z1 = max(0, int(zs.min()) - 2), min(sz, int(zs.max()) + 3)
        y0, y1 = max(0, int(ys.min()) - 2), min(sy, int(ys.max()) + 3)
        x0, x1 = max(0, int(xs.min()) - 2), min(sx, int(xs.max()) + 3)
        sub = mask[z0:z1, y0:y1, x0:x1]
        _, n_comp = ndimage.label(sub)
        if n_comp != 1:
            continue
        pad = np.pad(sub.astype(np.float32), 1, mode="constant", constant_values=0.0)
        sm = ndimage.gaussian_filter(pad, sigma=0.6)
        v, f, _, _ = marching_cubes(sm, level=0.48, spacing=(SPACING_S1, SPACING_S1, SPACING_S1))
        v = v.astype(np.float64)
        v[:, 0] += (z0 - 1) * SPACING_S1
        v[:, 1] += (y0 - 1) * SPACING_S1
        v[:, 2] += (x0 - 1) * SPACING_S1
        v = v[:, [2, 1, 0]]  # ZYX -> XYZ
        f = f[:, [0, 2, 1]].astype(np.uint32)
        if signed_volume(v, f) < 0:
            f = f[:, [0, 2, 1]]
        vs, fs = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=target_red, agg=6)
        e1 = vs[fs[:, 1]] - vs[fs[:, 0]]
        e2 = vs[fs[:, 2]] - vs[fs[:, 0]]
        fs = fs[np.linalg.norm(np.cross(e1, e2), axis=1) > 1e-8].astype(np.uint32)
        used = np.unique(fs)
        remap = np.full(len(vs), -1, dtype=np.int32)
        remap[used] = np.arange(len(used), dtype=np.int32)
        vc = vs[used].astype(np.float64)
        fc = remap[fs].astype(np.uint32)
        if signed_volume(vc, fc) < 0:
            fc = fc[:, [0, 2, 1]]
        nm, bnd = check_manifold(fc)
        if nm != 0 or bnd != 0:
            continue
        all_v.append(vc)
        all_f.append(fc + v_off)
        v_off += len(vc)
        kept.append(inst_id)
        if dist_um is not None:
            min_seen = min(min_seen, d_obj)
    return np.vstack(all_v), np.vstack(all_f), kept, (min_seen if dist_um is not None else 0.0)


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
        "asset": {"version": "2.0", "generator": "PanaceaMed ekstrak-cochlea-tissue-sbiad4285.py", "copyright": COPYRIGHT},
        "scene": 0,
        "scenes": [{"name": "cochlea_ihc_sgn_m02r", "nodes": list(range(len(nodes))), "extras": extras}],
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


def render_qa_sheet(parts: list[tuple[np.ndarray, np.ndarray, tuple[int, int, int]]], out_path: str) -> None:
    size = 360
    sheet = Image.new("RGB", (size * 3, size), (12, 16, 22))
    all_v = np.vstack([p[0] for p in parts])
    center = (all_v.min(0) + all_v.max(0)) / 2.0
    span = float(max((all_v.max(0) - all_v.min(0)).max(), 1e-3)) * 1.15
    views = [("XY", (0, 1, 2)), ("XZ", (0, 2, 1)), ("YZ", (1, 2, 0))]
    for vi, (label, ax) in enumerate(views):
        im = Image.new("RGB", (size, size), (14, 19, 28))
        draw = ImageDraw.Draw(im)
        tris = []
        for verts, faces, rgb in parts:
            c = verts - center
            px = (c[:, ax[0]] / span + 0.5) * size
            py = (0.5 - c[:, ax[1]] / span) * size
            pz = c[:, ax[2]]
            step = max(1, len(faces) // 6000)
            for f in faces[::step]:
                tris.append((float(pz[f].mean()), [(px[f[0]], py[f[0]]), (px[f[1]], py[f[1]]), (px[f[2]], py[f[2]])], rgb))
        tris.sort(key=lambda t: t[0])
        for _, pts, rgb in tris:
            draw.polygon(pts, fill=rgb)
        draw.text((10, 10), f"{label} ({span/1.15:.1f} um)", fill=(230, 240, 250))
        sheet.paste(im, (vi * size, 0))
    sheet.save(out_path)


def main() -> None:
    cz, cy, cx = CENTER_S1
    hz, hy, hx = HALF_S1
    ihc_v = load_s1_box(IHC_ZIP, "M_IHC.ome.zarr", cz - hz, cz + hz, cy - hy, cy + hy, cx - hx, cx + hx)
    sgn_v = load_s1_box(SGN_ZIP, "M_SGN.ome.zarr", cz - hz, cz + hz, cy - hy, cy + hy, cx - hx, cx + hx)
    vi, fi, ihc_ids, _ = mesh_unclipped_instances(ihc_v, MAX_IHC, min_vox=500, target_red=0.65)
    vs, fs, sgn_ids, min_sgn_dist = mesh_unclipped_instances(
        sgn_v, MAX_SGN, min_vox=400, target_red=0.72, exclude_mask=(ihc_v > 0), min_dist_um=MIN_SGN_DIST_UM
    )
    assert len(ihc_ids) > 0 and len(sgn_ids) > 0, f"Empty: ihc={len(ihc_ids)}, sgn={len(sgn_ids)}"
    assert min_sgn_dist >= MIN_SGN_DIST_UM, f"SGN too close to IHC: {min_sgn_dist:.1f} um"
    # Shared centering in micrometres (preserving exact relative anatomy!)
    combo = np.vstack([vi, vs])
    mid = (combo.min(0) + combo.max(0)) / 2.0
    vi -= mid
    vs -= mid
    ext = combo.max(0) - combo.min(0)
    nm_i, bnd_i = check_manifold(fi)
    nm_s, bnd_s = check_manifold(fs)
    assert nm_i == 0 and bnd_i == 0 and nm_s == 0 and bnd_s == 0
    extras = {
        "unit": "micrometre",
        "sourceAccession": "S-BIAD4285",
        "specimen": "M_02R",
        "species": "Mus musculus",
        "ageDays": 52,
        "sex": "unknown",
        "uberon": "UBERON:0001844",
        "scaleLevel": "s1 (0.76 um isotropic)",
        "ihcCount": len(ihc_ids),
        "sgnCount": len(sgn_ids),
        "minSgnToIhcDistanceUm": round(min_sgn_dist, 1),
        "clippedFaces": 0,
        "nonManifoldEdges": 0,
        "boundaryEdges": 0,
        "segmentationMethod": "CochleaNet automatic 3D U-Net (unproofread; not in training set)",
        "ihcZipSha256": sha256_file(IHC_ZIP),
        "sgnZipSha256": sha256_file(SGN_ZIP),
    }
    glb = build_glb([
        {"name": "Cochlear_IHC_Row_Vglut3", "class": "cochlear_ihc_vglut3", "verts": vi, "faces": fi, "color": [0.32, 0.78, 0.62, 1.0]},
        {"name": "Cochlear_SGN_Cluster_PV", "class": "cochlear_sgn_pv", "verts": vs, "faces": fs, "color": [0.95, 0.62, 0.24, 1.0]},
    ], extras)
    with open(OUT_GLB, "wb") as f:
        f.write(glb)
    render_qa_sheet([(vi, fi, (82, 199, 158)), (vs, fs, (242, 158, 61))], QA_PNG)
    print(f"Wrote {OUT_GLB} ({len(glb):,} B, sha256={sha256_file(OUT_GLB)})")
    print(f"  IHC={len(ihc_ids)} ({len(fi)} tris, nm={nm_i}, bnd={bnd_i}) | SGN={len(sgn_ids)} ({len(fs)} tris, nm={nm_s}, bnd={bnd_s}, minDistToIHC={min_sgn_dist:.1f} um)")
    print(f"  extent={ext[0]:.2f} x {ext[1]:.2f} x {ext[2]:.2f} um")


if __name__ == "__main__":
    main()
