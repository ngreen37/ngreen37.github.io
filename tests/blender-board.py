# Run inside headless Blender:  blender -b Chessboard5.blend --factory-startup --python this -- <out folder> [size]
# His chess board as the model every 3D board stands on (gen-board.js): board.glb for a program that loads the wood itself
# (Godot), board-web.glb with the wood inside it (the site). His wood is made of nodes, which a model file
# cannot carry, so it is baked: top.jpg (the playing side) and edge.jpg (the bevels and the sides). ⚠ The color alone: his
# relief is so fine that its own baked picture came out flat.
# ⭐ THE BOARD SIZES ITSELF OFF ITS OWN SQUARES: one square is one unit, the playing side is at height 0, a1 is dark.
import sys
import math
import bpy
import bmesh
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0].replace("\\", "/")
SIZE = int(argv[1]) if len(argv) > 1 else 4096
STRIP = 192 * SIZE // 4096          # an edge's strip of the edge picture, two of them a side: its bevel and its face

sc = bpy.context.scene
meshes = [o for o in sc.objects if o.type == 'MESH' and not o.hide_render]
for o in list(sc.objects):
    if o not in meshes:
        bpy.data.objects.remove(o, do_unlink=True)
if len(meshes) != 1:
    print("BOARD_FAIL one mesh wanted, found %d" % len(meshes))
    sys.exit(0)
ob = meshes[0]
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
if ob.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data

# ── what it measures ──
up = max(v.co.z for v in me.vertices)
top = [p for p in me.polygons if p.normal.z > 0.99 and abs(p.center.z - up) < 1e-3]
areas = {}
for p in top:
    areas.setdefault(round(p.area, 4), []).append(p)
squares = [ps for ps in areas.values() if len(ps) == 64]
if len(squares) != 1:
    print("BOARD_FAIL 64 equal squares wanted, found %s" % sorted((len(v), k) for k, v in areas.items()))
    sys.exit(0)
squares = squares[0]
xs = sorted(set(round(p.center.x, 3) for p in squares))
ys = sorted(set(round(p.center.y, 3) for p in squares))
step = (xs[-1] - xs[0]) / 7.0
if len(xs) != 8 or len(ys) != 8 or abs((ys[-1] - ys[0]) / 7.0 - step) > 1e-3:
    print("BOARD_FAIL the squares are not a grid")
    sys.exit(0)
mid = ((xs[0] + xs[-1]) * 0.5, (ys[0] + ys[-1]) * 0.5)
hx = max(abs(v.co.x - mid[0]) for p in top for v in [me.vertices[i] for i in p.vertices])
ex = max(abs(v.co.x - mid[0]) for v in me.vertices)
down = min(v.co.z for v in me.vertices)
rim = max([v.co.z for v in me.vertices if abs(abs(v.co.x - mid[0]) - ex) < 1e-3 or abs(abs(v.co.y - mid[1]) - ex) < 1e-3])
line = sorted(set(round(abs(me.vertices[i].co.x - mid[0]), 4) for p in top for i in p.vertices))


def value(p):
    """How light a square's own wood is: its ramp's two ends, middled."""
    m = me.materials[p.material_index]
    for n in m.node_tree.nodes:
        if n.type == 'VALTORGB':
            return sum(sum(e.color[:3]) for e in n.color_ramp.elements) / len(n.color_ramp.elements)
    b = m.node_tree.nodes.get("Principled BSDF")
    return sum(b.inputs["Base Color"].default_value[:3]) if b else 0.0


a1 = [p for p in squares if abs(p.center.x - xs[0]) < 1e-2 and abs(p.center.y - ys[0]) < 1e-2][0]
b1 = [p for p in squares if abs(p.center.x - xs[1]) < 1e-2 and abs(p.center.y - ys[0]) < 1e-2][0]
turn = 90 if value(a1) > value(b1) else 0      # ⚠ a1 is a dark square: modeled the other way, the board is turned a quarter

# ── two pictures: the top, and everything that goes round it ──
tops = set(p.index for p in top)
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.new("Bake")
drop = []
where = {}
for f in bm.faces:
    if f.index in tops:
        for lo in f.loops:
            lo[uv].uv = ((lo.vert.co.x - mid[0] + hx) / (2.0 * hx), (lo.vert.co.y - mid[1] + hx) / (2.0 * hx))
        where[f.index] = "top"
        continue
    n = f.normal
    if n.z < -0.5:
        drop.append(f)
        continue
    side = 0 if n.y < -0.4 else 1 if n.x > 0.4 else 2 if n.y > 0.4 else 3
    bevel = n.z > 0.2
    row = side * 2 + (0 if bevel else 1)
    zs = [v.co.z for v in f.verts]
    for lo in f.loops:
        c = lo.vert.co
        along = (c.x - mid[0]) if side in (0, 2) else (c.y - mid[1])
        t = (c.z - min(zs)) / max(max(zs) - min(zs), 1e-6)
        lo[uv].uv = ((along + ex) / (2.0 * ex), (row + 0.08 + 0.84 * t) / 8.0)
    where[f.index] = "edge"
base = len(me.materials)
for f in bm.faces:
    if where.get(f.index) == "edge":
        f.material_index += base
bm.faces.ensure_lookup_table()
bmesh.ops.delete(bm, geom=drop, context='FACES')
bm.to_mesh(me)
bm.free()
for i in range(base):
    me.materials.append(me.materials[i].copy() if me.materials[i] else None)
me.uv_layers.active = me.uv_layers["Bake"]
me.uv_layers["Bake"].active_render = True

imgs = {}
for k, (w, h) in {"top": (SIZE, SIZE), "edge": (SIZE, STRIP * 8)}.items():
    imgs[k] = bpy.data.images.new(k, w, h, alpha=False, float_buffer=False)


for i, m in enumerate(me.materials):
    if m is not None:
        n = m.node_tree.nodes.new('ShaderNodeTexImage')
        n.image = imgs["top" if i < base else "edge"]
        m.node_tree.nodes.active = n
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 4
sc.cycles.use_denoising = False
sc.render.bake.margin = 8
sc.view_settings.view_transform = 'Standard'
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True, margin=8)
for k, im in imgs.items():
    im.filepath_raw = "%s/%s.jpg" % (OUT, k)
    im.file_format = 'JPEG'
    im.save(quality=95)

# ── the model: one square is one unit, the playing side at 0, a1 dark ──
k = 1.0 / step
ob.data.transform(Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(k, 4) @ Matrix.Translation((-mid[0], -mid[1], -up)))
plain = [bpy.data.materials.new("BoardTop"), bpy.data.materials.new("BoardEdge")]
of = [(0 if p.material_index < base else 1) for p in me.polygons]
me.materials.clear()
for m in plain:
    me.materials.append(m)
for p, i in zip(me.polygons, of):
    p.material_index = i
    p.use_smooth = False
for u in [u.name for u in me.uv_layers if u.name != "Bake"]:
    me.uv_layers.remove(me.uv_layers[u])
me.update()
bpy.ops.export_scene.gltf(filepath=OUT + "/board.glb", export_format='GLB', use_selection=False, export_apply=True,
                          export_cameras=False, export_lights=False, export_yup=True, export_texcoords=True, export_normals=True)
# …and the same with its wood inside it, small enough for a page
WEB = 1024
for m, which in zip(plain, ("top", "edge")):
    small = imgs[which].copy()
    small.scale(WEB, WEB if which == "top" else WEB * imgs[which].size[1] // imgs[which].size[0])
    nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = small
    b = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    b.inputs["Roughness"].default_value = 0.5
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
bpy.ops.export_scene.gltf(filepath=OUT + "/board-web.glb", export_format='GLB', use_selection=False, export_apply=True,
                          export_cameras=False, export_lights=False, export_yup=True, export_texcoords=True, export_normals=True,
                          export_image_format='WEBP', export_image_quality=80)
tris = sum(len(p.vertices) - 2 for p in me.polygons)
inner = [round(x * k, 3) for x in line if x > abs(xs[0] - mid[0]) + step * 0.5 - 1e-3]
print("BOARD_OK tris=%d turn=%d square=%.4f half=%.4f flat=%.4f rim=%.4f deep=%.4f rings=%s"
      % (tris, turn, step, ex * k, hx * k, (up - rim) * k, (up - down) * k, ",".join(str(x) for x in inner)))
