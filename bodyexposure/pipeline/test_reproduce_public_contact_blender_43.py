"""Manual Blender 4.3 regression test for the source-bound legacy importer.

After decoding the public rigs, run:
  blender -b --factory-startup --python-exit-code 1 --python THIS -- \
    --decoded-dir /tmp/panacea-d7-decoded

Only synthetic changes to imported in-memory animation bindings are made.
This is engineering validation, not clinical gait validation.
"""
import argparse
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reproduce_public_contact_blender as probe


def main():
    if bpy.app.version[:2] != (4, 3):
        raise ValueError('this regression requires Blender 4.3 legacy importer')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--decoded-dir', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    name = 'adult_male'
    original = (probe.ROOT / 'public' / 'bodyexposure' / (name + '.rig_rom.glb')).read_bytes()
    if probe.digest(original) != probe.SOURCE_SHA256[name]:
        raise ValueError('public source changed')
    source = probe.glb_json(original)
    decoded = args.decoded_dir / (name + '.decoded.glb')
    decoded_json = probe.glb_json(decoded.read_bytes())
    for key in ('nodes', 'meshes', 'animations', 'skins', 'accessors', 'scenes', 'scene'):
        if source.get(key) != decoded_json.get(key):
            raise ValueError('decoded input changed source: ' + key)

    for case in ('missing', 'wrong_same_range', 'extra'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(decoded))
        probe.source_rest(source['nodes'])
        obj = bpy.data.objects['FOOT.L']
        tracks = obj.animation_data.nla_tracks
        walk = next(track for track in tracks if track.name == 'WALK')
        if case == 'missing':
            walk.name = 'UNKNOWN'
            expected = 'missing or ambiguous imported track: FOOT.L'
        elif case == 'wrong_same_range':
            other_walk = next(track for track in bpy.data.objects['FOOT.R'].animation_data.nla_tracks
                              if track.name == 'WALK')
            walk.strips[0].action = other_walk.strips[0].action
            expected = 'missing or mismatched imported action: FOOT.L'
        else:
            bpy.data.objects['PELVIS'].animation_data_create().nla_tracks.new().name = 'WALK'
            expected = 'missing or ambiguous imported track: PELVIS'
        try:
            probe.activate('WALK', source)
        except ValueError as error:
            if str(error) != expected:
                raise AssertionError(f'{case}: unexpected rejection {error}') from error
            print(f'PASS {case}: {error}')
        else:
            raise AssertionError('accepted invalid imported binding: ' + case)


    # Named landmarks, unlike historical mesh marker estimates, must be the
    # exact source-bound empty on the correct foot, without import displacement.
    for case in ('missing_landmark', 'duplicate_landmark', 'wrong_parent', 'moved_local'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(decoded))
        probe.named_landmarks(source)
        probe.source_rest(source['nodes'])
        probe.named_landmarks(source)
        landmark = bpy.data.objects['FOOT_LANDMARK_HEEL_L']
        if case == 'missing_landmark':
            landmark.name = 'UNKNOWN'
            expected = 'missing or ambiguous imported landmark: FOOT_LANDMARK_HEEL_L'
        elif case == 'duplicate_landmark':
            duplicate = landmark.copy()
            bpy.context.collection.objects.link(duplicate)
            expected = 'missing or ambiguous imported landmark: FOOT_LANDMARK_HEEL_L'
        elif case == 'wrong_parent':
            landmark.parent = bpy.data.objects['FOOT.R']
            expected = 'invalid imported landmark binding: FOOT_LANDMARK_HEEL_L'
        else:
            landmark.location.x += 0.001
            expected = 'invalid imported landmark binding: FOOT_LANDMARK_HEEL_L'
        try:
            probe.named_landmarks(source)
        except ValueError as error:
            if str(error) != expected:
                raise AssertionError(f'{case}: unexpected rejection {error}') from error
            print(f'PASS {case}: {error}')
        else:
            raise AssertionError('accepted invalid named landmark: ' + case)


if __name__ == '__main__':
    main()
