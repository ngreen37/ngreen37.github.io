"""blender-editmode.py — his save in Blender's EDIT MODE, filmed (his 12-24: "Try to include edit mode of blender if possible
(I re-saved the final version in edit mode as 1.5"). In a WINDOWED Blender, on a COPY of his file:
  blender --factory-startup --window-geometry X Y W H <copy>.blend --python blender-editmode.py -- OUT FRAMES DEGREES ELEV NEAR
The 3D view maximized, his mesh framed NEAR diameters away at ELEV degrees up, the view turned DEGREES over FRAMES, a
screenshot a frame → OUT/00000.png…, then EDITMODE_OK. ⚠ The view is turned a step a frame, not by the clock: a screenshot
takes longer than a frame's 1/30 s, and the clip plays at 30 whatever the capture's speed."""
import bpy, math, os, sys
from mathutils import Euler, Vector

A = sys.argv[sys.argv.index('--') + 1:]
OUT, N, DEG, ELEV, NEAR = A[0], int(A[1]), float(A[2]), float(A[3]), float(A[4])
S = {'step': 0, 'i': 0}


def view3d():
    win = bpy.context.window_manager.windows[0]
    area = next((a for a in win.screen.areas if a.type == 'VIEW_3D'), None)
    return win, area, next(r for r in area.regions if r.type == 'WINDOW')


def aim(i):
    area = view3d()[1]
    r3d = area.spaces.active.region_3d
    r3d.view_rotation = Euler((math.radians(90 - ELEV), 0, math.radians(30 + DEG * i / max(N - 1, 1)))).to_quaternion()
    area.tag_redraw()


def tick():
    try:
        win, area, reg = view3d()
        if S['step'] == 0:
            # ⛑ his rule (12-07): "have any python scripted pieces stay out that were done by AI"
            if bpy.data.texts:
                raise RuntimeError('a script is saved in it: %s' % ', '.join(t.name for t in bpy.data.texts))
            bpy.context.preferences.view.smooth_view = 0
            with bpy.context.temp_override(window=win, area=area, region=reg):
                bpy.ops.screen.screen_full_area()
            S['step'] = 1
            return 0.5
        if S['step'] == 1:
            # ⚠ framed on HIS MESH, not view_all: the scene's camera and light would be framed too
            ob = next(o for o in bpy.context.view_layer.objects if o.type == 'MESH' and o.visible_get())
            pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
            mid = sum(pts, Vector()) / 8
            r3d = area.spaces.active.region_3d
            r3d.view_perspective = 'PERSP'
            r3d.view_location = mid
            r3d.view_distance = NEAR * max((max(p[k] for p in pts) - min(p[k] for p in pts)) for k in (0, 1))
            aim(0)
            S['step'] = 2
            return 4.0   # material preview compiles its shaders before the first frame is kept
        i = S['i']
        with bpy.context.temp_override(window=win):
            bpy.ops.screen.screenshot(filepath=os.path.join(OUT, '%05d.png' % i), check_existing=False)
        if i + 1 >= N:
            print('EDITMODE_OK %d frames, mode %s' % (N, bpy.context.mode), flush=True)
            bpy.ops.wm.quit_blender()
            return None
        S['i'] = i + 1
        aim(i + 1)
        return 0.03
    except Exception as e:
        print('EDITMODE_FAIL %r' % e, flush=True)
        bpy.ops.wm.quit_blender()
        return None


bpy.app.timers.register(tick, first_interval=1.5)
