# Run inside headless Blender:  blender -b X.blend --factory-startup --python this -- out.glb HEIGHT [TURN]
# A save AS HE SAVED IT, for tests/history.js (his 12-07 on Queen3: "it's a big difference before the smoothing"): his own
# shading (faceted where he never smoothed), nothing cut; scaled to HEIGHT, stood at z=0 and centered the way the game's
# blender_glb.py stands a piece, so a save and the board's own export of the next one stand alike.
import sys
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
HEIGHT = float(argv[1])
TURN = float(argv[2]) if len(argv) > 2 else 0.0

palette = bpy.data.collections.get("Palette")
if palette is not None:
    for ob in list(palette.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
scene = bpy.context.scene
for o in list(scene.objects):
    if o.type in ('CAMERA', 'LIGHT') or (o.type == 'MESH' and o.hide_render):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in scene.objects if o.type == 'MESH']
if not meshes:
    print("GLB_FAIL no mesh")
    sys.exit(0)
# ⚠ the rook's crown faces point INTO it (the board's export turns them out too): lit from behind they render as a smudge
if os.environ.get("PIECE_OUTWARD") == "1":
    if bpy.context.view_layer.objects.active and bpy.context.view_layer.objects.active.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in meshes:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        o.data.update()

lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        for i in range(3):
            lo[i] = min(lo[i], w[i])
            hi[i] = max(hi[i], w[i])
if hi.z - lo.z <= 0.0:
    print("GLB_FAIL no height")
    sys.exit(0)
k = HEIGHT / (hi.z - lo.z)
root = bpy.data.objects.new("Piece", None)
scene.collection.objects.link(root)
for o in list(scene.objects):
    if o is not root and o.parent is None:
        o.parent = root
        o.matrix_parent_inverse = root.matrix_world.inverted()
root.scale = (k, k, k)
root.rotation_euler = (0.0, 0.0, math.radians(TURN))
mid = (lo + hi) * 0.5
off = Matrix.Rotation(math.radians(TURN), 3, 'Z') @ Vector((mid.x * k, mid.y * k, 0.0))
root.location = (-off.x, -off.y, -lo.z * k)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_apply=True,
                          export_cameras=False, export_lights=False, export_yup=True, export_texcoords=False)
tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
print("GLB_OK %s tris=%d height=%.3f turn=%g as-saved" % (OUT, tris, HEIGHT, TURN))
