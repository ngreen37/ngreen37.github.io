extends SceneTree
## WHAT HE MODELED, SAVE BY SAVE, AS A SHORT (his 12-07): a hook over the finished thing; his boards wipe from first save to
## last; each save of a piece or a character falls onto e1 and turns (earlier ones flip past, the newest turns once, a clip he
## animated plays); the set grows back; both sites close it, and the last frame is the first. tests/history.js runs this in a
## COPY of the board with history/plan.json beside it. Frames go straight into ffmpeg; landings go to sounds.json.

const OPEN := 1.3          ## the hook over the finished thing…
const UNBUILD := 0.28      ## …goes, a rank at a time, the far one first
const SHRINK := 0.30
const SWOOP := 0.95        ## the camera down to the first piece
const FIRST := 2.2         ## when the first save falls, with no boards before it
const REWIND := 0.6        ## the board wipes back to its first save…
const WIPE := 0.5          ## …then each save after it wipes across
const BHOLD := 1.1
const DROP := 0.34         ## a save falls onto the square…
const FALL := 1.0          ## …from this high
const GONE := 0.25         ## the one before fades as it falls
const FLIP := 0.68         ## an earlier save stays this long, turning a quarter…
const NOTED := 1.25        ## …this long when it carries a note
const PLAYED := 2.6        ## …this long, turning once, when it plays a clip he animated
const TURN := 2.6          ## the newest of a piece turns once
const GLIDE := 0.45        ## the camera to the next piece
const WAVE := 0.30         ## the set grows back a rank at a time
const GROW := 0.34
const SETTLE := 2.0        ## the camera back to the recaps' view
const OUTRO := 3.2
const LOOP := 0.45         ## the hook comes back over the picture frame 0 has
const AFTER := 0.35        ## intro "after" (a time-lapse cuts to the board): the empty board this long, then the save falls
const TAIL := 1.2          ## a Short with no set to grow back (a time-lapse, a character) ends on four of his knocks, WAVE apart, the
                           ## first this long before the end (his 12-21: "The important thing is the triple knock at the tail end",
                           ## then on a sample: "go with four knocks"; 12-22 on his dogs: "end it on the same note as the others")
## --tree on (his 12-25: "a small christmas tree with a star on it ... keep it super simple"): its right half from the tip down,
## mirrored into ONE outline, so its tiers never double up in a fade; above the hook's first line
const TREE := [Vector2(0, 0), Vector2(39, 55), Vector2(26, 55), Vector2(55, 88), Vector2(36, 88), Vector2(70, 124)]
const TREE_TIP := 150.0
const LABEL_Y := 370.0
const DATE_Y := 494.0
const PLATE_Y := 516.0
const PLATE_FS := 44       ## the recaps' plates are 34: small on a phone
const FACE := { "K": 90.0 }    ## ⚠ his kings' crosses are flat: at 0 the camera sees one EDGE-ON
## ⚠ a last piece that is no king stood on e1 through the outro, the set's king never back (his 12-17: "have the knight NOT be
## on e1 for the last four seconds of video - it looks odd"): as the set grows back it hops to its own square nearest e1
const HOME := { "Q": "d1", "B": "f1", "N": "g1", "R": "h1", "P": "e2" }
const HOP := 0.5
const RANKS := [["R a1", "N b1", "B c1", "Q d1", "K e1", "B f1", "N g1", "R h1"], ["P a2", "P b2", "P c2", "P d2", "P e2", "P f2", "P g2", "P h2"],
	["p a7", "p b7", "p c7", "p d7", "p e7", "p f7", "p g7", "p h7"], ["r a8", "n b8", "b c8", "q d8", "k e8", "b f8", "n g8", "r h8"]]
const WIPE_SHADER := "shader_type spatial;
uniform sampler2D was : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D now : source_color, filter_linear_mipmap_anisotropic;
uniform float at = 9.0;
uniform float dir = 1.0;
varying float wx;
void vertex() { wx = (MODEL_MATRIX * vec4(VERTEX, 1.0)).x; }
void fragment() {
	float shown = 1.0 - smoothstep(at - 0.7, at + 0.7, dir * wx);
	ALBEDO = mix(texture(was, UV).rgb, texture(now, UV).rgb, shown);
	ROUGHNESS = 0.5;
	EMISSION = vec3(1.0, 0.8, 0.42) * 0.3 * (1.0 - abs(shown * 2.0 - 1.0));
}"

const METAL := 2          ## render layer of a metal figure: the only thing its probe lights
const DOME := 1 << 19     ## render layer of the probe's sky: no camera draws it
const DOME_SHADER := "shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
void fragment() {
	float y = 1.0 - UV.y * 2.0;
	vec3 sky = mix(vec3(0.205, 0.231, 0.296), vec3(0.624, 0.672, 0.823), smoothstep(0.0, 0.8, y));
	vec3 ground = mix(vec3(0.147, 0.068, 0.027), vec3(0.027, 0.012, 0.006), smoothstep(0.0, -0.6, y));
	ALBEDO = y >= 0.0 ? sky : ground;
}"

var plan: Dictionary
var board: TiltBoard
var ink: Control
var t := 0.0
var saves: Array = []      ## [{ node, d (starts falling), land, out (the next one falls), final, file, date, note, face, clip, ap, from }]
var groups: Array = []     ## [{ word, from, to, shot }]
var men: Array = []        ## [{ node, rank, back (grows back at the end) }]
var woods: Array = []      ## [{ top, edge, file, date }]: his boards, oldest first
var wipes: Array = []      ## [{ t, was, now, dir }]
var wood_mats: Array = []  ## the board's two wipe materials, top and edge
var cams: Array = []       ## [{ t, shot, secs }]
var hook: Dictionary = {}  ## the finished character under the hook, when there is no set
var back := INF            ## with a second character after the first, the hook figure grows back here: the outro is over the
                           ## one the hook names, and the last frame is the first again
var events: Array = []
var set_on := false
var after := false         ## the hook's words hold from frame 0 until the save has turned: no hook figure, word or label
var b0 := INF              ## the boards' part: from…
var b1 := INF              ## …to
var s0 := 0.0              ## the end: the set grows back, or the last save plays on
var o0 := 0.0              ## the outro
var total := 0.0
var open_t := OPEN
var home := "e1"           ## where the last piece stands at the end
## ⭐ HIS VOICE SETS THE PACE (his 12-17, "slow the video down"): plan.pace = { open, wipes, drops, end } in the video's seconds,
## from tests/voice.js: the hook holds while he speaks, each board wipes in on his word, each save lands on his word, and the
## newest of a piece turns once over all he says about it
var pace: Dictionary = {}


func _initialize() -> void:
	plan = JSON.parse_string(FileAccess.get_file_as_string("res://history/plan.json"))
	pace = plan.get("pace", {})
	open_t = float(pace.get("open", OPEN))
	root.content_scale_size = Vector2i(1080, 1920)
	Engine.max_fps = 0
	board = TiltBoard.new()
	board.plate_font = TiltPaint.face("bold")
	root.add_child(board)
	await process_frame
	board.place(TiltPaint.BOARD, Vector2(1080.0, 1920.0))
	var layer := CanvasLayer.new()
	root.add_child(layer)
	ink = Control.new()
	ink.size = Vector2(1080.0, 1920.0)
	ink.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(ink)
	ink.draw.connect(_paint)
	set_on = String(plan.get("intro", "set")) == "set"
	after = String(plan.get("intro", "set")) == "after"
	if set_on:
		home = String(HOME.get(String((plan["groups"] as Array)[-1].get("letter", "")), "e1"))
		for r in RANKS.size():
			for e in RANKS[r]:
				var code := String(e).get_slice(" ", 0)
				var n := board._make(code)
				n.position = board.world(String(e).get_slice(" ", 1))
				n.rotation_degrees.y += float(FACE.get(code, 0.0))
				board.add_child(n)
				men.append({ "node": n, "rank": r, "back": String(e).get_slice(" ", 1) != home })
	var shot: Dictionary = plan.get("shot", {})
	var at := Vector2(TiltPaint.CLEAR.get_center().x / 540.0 - 1.0, 1.0 - float(shot.get("at_y", 1090.0)) / 960.0)
	var list: Array = plan["groups"]
	for g in list:
		var h := float(g["tall"]) * TiltBoard.SIZE
		groups.append({ "word": g["word"], "shot": { "aim": board.world("e1") + Vector3(0.0, h * 0.49, 0.0), "yaw": 0.0,
			"pitch": float(shot.get("pitch", 20.0)), "dist": float(shot.get("dist", 3.25)) * pow(float(g["tall"]) / 1.65, 0.75), "at": at,
			"fov": TiltBoard.FOV } })

	var drops: Array = pace.get("drops", [])
	## ⚠ paced, the first save falls at drops[0]: from FIRST its word ("KING") showed over a 2.4 s hook (Puzzles, frames 70–71)
	var d := (float(drops[0]) if not drops.is_empty() else FIRST) if set_on else (AFTER if after else open_t + SHRINK + 0.1)
	cams.append({ "t": 0.0, "shot": _pushed(1.0) if set_on else groups[0]["shot"], "secs": 0.0 })
	if set_on:
		cams.append({ "t": 0.0, "shot": _pushed(0.95), "secs": open_t + 0.2 })
	elif not after:
		# the hook names the first character (history.js: a + starts the next), so it shows the first's newest
		hook = _figure(String(list[0]["saves"][-1]["scene"]), float(list[0]["tall"]), float(list[0].get("wide", 0.0)))
		hook["clip"] = String(list[0]["saves"][-1].get("clip", ""))
	var boards: Array = plan.get("boards", [])
	if not boards.is_empty():
		_woods(boards)
		b0 = open_t + 0.6
		wipes.append({ "t": b0, "was": woods.size() - 1, "now": 0, "dir": -1.0 })
		for v in range(1, woods.size()):
			var wt := float(pace["wipes"][v - 1]) if pace.has("wipes") else b0 + REWIND + BHOLD * float(v)
			wipes.append({ "t": wt, "was": v - 1, "now": v, "dir": 1.0 })
			events.append({ "t": wt + 0.12, "kind": "knock", "x": 0.0 })
		b1 = wipes[-1]["t"] + WIPE + 0.5
		if not drops.is_empty():
			b1 = maxf(float(wipes[-1]["t"]) + WIPE + 0.2, float(drops[0]) - 0.4)
		cams.append({ "t": b0, "shot": _pushed(0.8), "secs": b1 - b0 })
		cams.append({ "t": b1 - 0.3, "shot": groups[0]["shot"], "secs": SWOOP })
		d = b1 + 0.4
	else:
		cams.append({ "t": open_t + 0.2, "shot": groups[0]["shot"], "secs": SWOOP })

	for gi in list.size():
		var g: Dictionary = list[gi]
		var L := String(g["letter"])
		groups[gi]["from"] = d
		if gi > 0:
			cams.append({ "t": d, "shot": groups[gi]["shot"], "secs": GLIDE })
		var ss: Array = g["saves"]
		for j in ss.size():
			var s: Dictionary = ss[j]
			var final := j == ss.size() - 1
			var clip := String(s.get("clip", ""))
			var n: Node3D
			var ap: AnimationPlayer = null
			if L == "":
				var f := _figure(String(s["scene"]), float(g["tall"]), float(g.get("wide", 0.0)))
				n = f["node"]
				ap = f["ap"]
			else:
				board._scenes[L] = load(String(s["scene"]))
				n = board._make(L)
				board.add_child(n)
			n.visible = false
			var hold := TURN if final else (PLAYED if clip != "" else (NOTED if String(s.get("note", "")) != "" else FLIP))
			var turn := TURN
			if not drops.is_empty():
				var k := saves.size()
				d = float(drops[k])
				hold = (float(drops[k + 1]) if k + 1 < drops.size() else float(pace["end"])) - d - DROP
				turn = maxf(TURN, hold - 0.3)
			if not saves.is_empty():
				saves[-1]["out"] = d
			saves.append({ "node": n, "d": d, "land": d + DROP, "out": INF, "final": final, "file": s["file"], "date": s["date"],
				"note": s.get("note", ""), "face": float(FACE.get(L, 0.0)) if L != "" else float(plan.get("face", 0.0)), "clip": clip, "ap": ap, "turn": turn })
			events.append({ "t": d + DROP, "kind": "knock", "slow": final and gi == list.size() - 1, "x": 0.0 })
			# a long hold (he is talking about it) pushes in, slowly, while it turns
			if final and hold > 4.0:
				var near: Dictionary = (groups[gi]["shot"] as Dictionary).duplicate()
				near["dist"] = float(near["dist"]) * 0.88
				cams.append({ "t": d + DROP + 0.15, "shot": near, "secs": hold - 0.3 })
			d += DROP + hold
		if L != "":
			board._scenes.erase(L)
		groups[gi]["to"] = d
	_metal_probe()
	s0 = d
	if not hook.is_empty() and list.size() > 1:
		back = s0
		saves[-1]["out"] = s0
	if set_on:
		o0 = s0 + 1.4
		cams.append({ "t": s0, "shot": board.rest(), "secs": SETTLE })
		for r in RANKS.size():
			events.append({ "t": s0 + 0.25 + float(r) * WAVE + GROW * 0.7, "kind": "knock", "x": 0.0 })
	else:
		o0 = s0 + 0.3
	total = o0 + OUTRO
	if not set_on:
		for r in 4:
			events.append({ "t": total - TAIL + float(r) * WAVE, "kind": "knock", "x": 0.0 })

	var fps := int(plan.get("fps", 30))
	var dt := 1.0 / float(fps)
	var frames := int(ceil(total * float(fps) - 0.001))
	var stills: Array = plan.get("stills", [])
	var pipe: FileAccess = null
	var ff := {}
	if stills.is_empty():
		ff = OS.execute_with_pipe("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920",
			"-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", String(plan["out"])])
		if ff.is_empty():
			push_error("ffmpeg did not start")
			quit(1)
			return
		pipe = ff["stdio"]
	_pose_all()
	for i in 6:                                   # shadows and the contact dark settle before frame 0
		ink.queue_redraw()
		await RenderingServer.frame_post_draw
	var cue := 0
	var t0 := Time.get_ticks_msec()
	for i in frames:
		t = float(i) * dt
		while cue < cams.size() and t >= float(cams[cue]["t"]):
			board.go(cams[cue]["shot"], float(cams[cue]["secs"]))
			cue += 1
		_pose_all()
		board.step(dt)
		ink.queue_redraw()
		await RenderingServer.frame_post_draw
		var still := stills.any(func(s: Variant) -> bool: return roundi(float(s) * float(fps)) == i)
		if pipe == null and i > 0 and not still:
			continue
		var img := root.get_texture().get_image()
		if i == 0:
			img.save_png(String(plan["thumb"]))
		if pipe != null:
			img.convert(Image.FORMAT_RGB8)
			pipe.store_buffer(img.get_data())
		elif still:
			img.save_png(String(plan["dir"]).path_join("still-%05.2f.png" % t))
		if i % 150 == 0:
			print("  … %d / %d frames (%d s)" % [i, frames, (Time.get_ticks_msec() - t0) / 1000])
	if pipe != null:
		pipe.close()
		while OS.is_process_running(int(ff["pid"])):
			OS.delay_msec(50)
	var fs := FileAccess.open(String(plan["dir"]).path_join("sounds.json"), FileAccess.WRITE)
	fs.store_string(JSON.stringify({ "fps": fps, "frames": frames, "events": events }, " "))
	fs.close()
	print("HISTORY %d frames %.2f s" % [frames, float(frames) / float(fps)])
	quit(0)


## The recaps' resting shot, this much nearer.
func _pushed(k: float) -> Dictionary:
	var s := board.rest().duplicate()
	s["dist"] = float(s["dist"]) * k
	return s


## ⭐ A CHARACTER KEEPS HIS OWN PAINT (no skin), stood on e1 at the piece's height whatever his file's scale and place.
## A flat one (wide > 0, his checker) is as wide as that instead, whatever its height.
func _figure(scene: String, tall: float, wide: float) -> Dictionary:
	var inner := (load(scene) as PackedScene).instantiate() as Node3D
	var holder := Node3D.new()
	board.add_child(holder)
	holder.add_child(inner)
	var box := _drawn(inner)
	var k := wide * TiltBoard.SIZE / maxf(maxf(box.size.x, box.size.z), 0.001) if wide > 0.0 \
		else tall * TiltBoard.SIZE / maxf(box.size.y, 0.001)
	inner.scale = Vector3.ONE * k
	inner.position = -Vector3(box.get_center().x, box.position.y, box.get_center().z) * k
	var ap: AnimationPlayer = null
	for a in inner.find_children("", "AnimationPlayer", true, false):
		ap = a
		ap.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
	return { "node": holder, "ap": ap }


## ⚠⚠ WHERE A RIGGED MODEL IS DRAWN, NOT WHERE ITS MESH SAYS: a skinned mesh is drawn off its skeleton, so the mesh's own box
## (Nate_1.5's sits 5.9 up, under his Armature) stood him a third of his height into the board. Skinned here, at rest, as drawn.
func _drawn(inner: Node3D) -> AABB:
	var box := AABB()
	var first := true
	for node in inner.find_children("", "MeshInstance3D", true, false):
		var mi := node as MeshInstance3D
		var sk := mi.get_node_or_null(mi.skeleton) as Skeleton3D
		for s in mi.mesh.get_surface_count():
			var arr := mi.mesh.surface_get_arrays(s)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var bones: Variant = arr[Mesh.ARRAY_BONES]
			var weights: Variant = arr[Mesh.ARRAY_WEIGHTS]
			var skinned := sk != null and mi.skin != null and bones != null and weights != null
			var per := int((bones as PackedInt32Array).size() / maxi(verts.size(), 1)) if skinned else 0
			for vi in verts.size():
				var p := mi.global_transform * verts[vi]
				if skinned:
					p = Vector3.ZERO
					for j in per:
						var w: float = (weights as PackedFloat32Array)[vi * per + j]
						if w <= 0.0:
							continue
						var bi: int = (bones as PackedInt32Array)[vi * per + j]
						var bone := mi.skin.get_bind_bone(bi)
						if bone < 0:
							bone = sk.find_bone(mi.skin.get_bind_name(bi))
						p += w * ((sk.global_transform * sk.get_bone_global_pose(bone) * mi.skin.get_bind_pose(bi)) * verts[vi])
				box = AABB(p, Vector3.ZERO) if first else box.expand(p)
				first = false
	return box


## ⚠ HIS METAL RENDERED BLACK (the Fridge, 12-21): a metal shows only what it reflects, and the board's background is near
## black. A figure carrying metal reads a probe of its own, over a dome only that probe sees. ⚠ Not the environment's sky:
## the board's wood reflects that too and went pale (mean 19.7 of 255 on the empty board).
func _metal_probe() -> void:
	var metal: Array = []
	for s in saves + ([] if hook.is_empty() else [hook]):
		var all: Array = (s["node"] as Node3D).find_children("", "MeshInstance3D", true, false)
		for mi in all:
			var mesh: Mesh = (mi as MeshInstance3D).mesh
			for k in mesh.get_surface_count():
				var m := mesh.surface_get_material(k) as BaseMaterial3D
				if m != null and m.metallic > 0.5 and not metal.has(all[0]):
					metal.append_array(all)
	if metal.is_empty():
		return
	for mi in metal:
		(mi as MeshInstance3D).layers = METAL
	var dome := MeshInstance3D.new()
	var ball := SphereMesh.new()
	ball.radius = 40.0
	ball.height = 80.0
	ball.flip_faces = true
	dome.mesh = ball
	var paint := ShaderMaterial.new()
	paint.shader = Shader.new()
	paint.shader.code = DOME_SHADER
	dome.material_override = paint
	dome.layers = DOME
	dome.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	board.add_child(dome)
	dome.position = board.world("e1")
	board.cam.cull_mask &= ~DOME
	var probe := ReflectionProbe.new()
	probe.size = Vector3.ONE * 4.0
	probe.max_distance = ball.radius * 2.0     # ⚠ 0 = the probe's own size: the dome went uncaptured and the metal stayed black
	probe.cull_mask = DOME
	probe.reflection_mask = METAL
	probe.update_mode = ReflectionProbe.UPDATE_ONCE
	board.add_child(probe)
	probe.position = board.world("e1") + Vector3(0.0, 0.7, 0.0)


## His boards' wood, each save baked (blender-board.py), worn by the one board in turn through a wipe.
func _woods(list: Array) -> void:
	for w in list:
		var e := {}
		for k in ["top", "edge"]:
			var im := Image.load_from_file(String(w[k]))
			im.generate_mipmaps()
			e[k] = ImageTexture.create_from_image(im)
		e["file"] = w["file"]
		e["date"] = w["date"]
		woods.append(e)
	var shader := Shader.new()
	shader.code = WIPE_SHADER
	for k in ["top", "edge"]:
		var m := ShaderMaterial.new()
		m.shader = shader
		wood_mats.append(m)
	for c in board.get_children():
		if not c.has_meta("board"):
			continue
		for mi in c.find_children("", "MeshInstance3D", true, false):
			var mesh: Mesh = (mi as MeshInstance3D).mesh
			for s in mesh.get_surface_count():
				var top := mesh.surface_get_material(s) != null and mesh.surface_get_material(s).resource_name == "BoardTop"
				(mi as MeshInstance3D).set_surface_override_material(s, wood_mats[0 if top else 1])


func _ramp(a: float, b: float) -> float:
	return clampf((t - a) / (b - a), 0.0, 1.0)


func _ease(k: float) -> float:
	return k * k * (3.0 - 2.0 * k)


## A clip he animated, at this many seconds in, looping.
func _clip(ap: AnimationPlayer, clip: String, secs: float) -> void:
	if ap == null or clip == "":
		return
	var name := ""
	for a in ap.get_animation_list():
		if String(a).to_lower() == clip.to_lower() or String(a).to_lower().ends_with("|" + clip.to_lower()):
			name = a
	if name == "":
		return
	var anim := ap.get_animation(name)
	if ap.current_animation != name:
		ap.play(name)
	ap.seek(fmod(maxf(secs, 0.0), maxf(anim.length, 0.01)), true)


func _pose_all() -> void:
	var e1 := board.world("e1")
	if not hook.is_empty():
		var k := maxf(1.0 - _ease(_ramp(open_t, open_t + SHRINK)), _ease(_ramp(back, back + SHRINK)) if back < INF else 0.0)
		var hn: Node3D = hook["node"]
		hn.visible = k > 0.0
		hn.position = e1
		hn.scale = Vector3.ONE * maxf(k, 0.001)
		_clip(hook["ap"], String(hook["clip"]), t)
	var hop := _ramp(s0, s0 + HOP) if home != "e1" else 0.0
	for s in saves:
		var d := float(s["d"])
		var out := float(s["out"])
		var land := float(s["land"])
		var k := _ramp(d, land)
		var go := _ramp(out, out + GONE) if out < INF else 0.0
		var turn := float(s["turn"])
		var spin := 360.0 * _ease(_ramp(land, land + turn)) if bool(s["final"]) or String(s["clip"]) != "" else 90.0 * _ease(_ramp(d, out))
		var on := t >= d and t < out + GONE
		var pos := e1 + Vector3(0.0, FALL * (1.0 - k * k) + 0.25 * go, 0.0)
		if hop > 0.0 and is_same(s, saves[-1]):
			pos = e1.lerp(board.world(home), _ease(hop)) + Vector3(0.0, 0.7 * sin(PI * hop), 0.0)
		_show(s["node"], on, pos, float(s["face"]) + spin, go)
		var from := land + turn if bool(s["final"]) else land
		if on and String(s["clip"]) != "" and t >= from:
			# the newest turns at rest, then plays its clip through the outro
			_clip(s["ap"], String(s["clip"]), t - from)
	for m in men:
		var r := int(m["rank"])
		var u := open_t + float(3 - r) * UNBUILD
		var g := s0 + 0.25 + float(r) * WAVE
		var sc := (1.0 - _ease(_ramp(u, u + SHRINK))) if t < s0 else (_ease(_ramp(g, g + GROW)) if bool(m["back"]) else 0.0)
		var n: Node3D = m["node"]
		n.visible = sc > 0.002
		n.scale = Vector3.ONE * TiltBoard.SIZE * maxf(sc, 0.001)
	if not wood_mats.is_empty():
		var w: Dictionary = {}
		for x in wipes:
			if t >= float(x["t"]):
				w = x
		var was := woods.size() - 1 if w.is_empty() else int(w["was"])
		var now := was if w.is_empty() else int(w["now"])
		var dur := REWIND if not w.is_empty() and float(w["dir"]) < 0.0 else WIPE
		var front := lerpf(-6.0, 6.0, _ease(_ramp(float(w.get("t", 0.0)), float(w.get("t", 0.0)) + dur))) if not w.is_empty() else 9.0
		for i in wood_mats.size():
			var which := "top" if i == 0 else "edge"
			var m: ShaderMaterial = wood_mats[i]
			m.set_shader_parameter("was", woods[was][which])
			m.set_shader_parameter("now", woods[now][which])
			m.set_shader_parameter("at", front)
			m.set_shader_parameter("dir", float(w.get("dir", 1.0)))


func _show(n: Node3D, on: bool, pos: Vector3, yaw: float, fade: float) -> void:
	n.visible = on
	if not on:
		return
	n.position = pos
	n.rotation_degrees.y = yaw
	for mi in n.find_children("", "MeshInstance3D", true, false):
		(mi as MeshInstance3D).transparency = fade
		(mi as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if fade > 0.4 else GeometryInstance3D.SHADOW_CASTING_SETTING_ON


func _paint() -> void:
	var gold: Color = Broadcast.STYLE["gold"]
	var words: Color = Broadcast.STYLE["ink"]
	var x := TiltPaint.CLEAR.get_center().x
	var room := TiltPaint.CLEAR.size.x
	var bold := TiltPaint.face("bold")
	var face := TiltPaint.face("face")
	var hook_lines: Array = plan["hook"]
	var gone := s0 if after else open_t + 0.5
	var hook_a := maxf(1.0 - _ramp(gone, gone + 0.3), _ramp(total - LOOP, total - 0.1))
	if hook_a > 0.0:
		var fs := TiltPaint._size(bold, String(hook_lines[1]), 130, room)
		TiltPaint._mid(ink, bold, String(hook_lines[0]), Vector2(x, 384.0), fs, 1.0, TiltPaint._fade(words, hook_a), room)
		TiltPaint._mid(ink, bold, String(hook_lines[1]), Vector2(x, 384.0 + float(fs) * 1.05), fs, 1.0, TiltPaint._fade(gold, hook_a), room)
		TiltPaint._mid(ink, face, String(plan["sub"]), Vector2(x, 384.0 + float(fs) * 1.05 + 86.0), 48, 1.0, TiltPaint._fade(words, hook_a))
		if bool(plan.get("tree", false)):
			_tree(Vector2(x, TREE_TIP), hook_a)
	if not woods.is_empty():
		var a := _ramp(b0 + 0.1, b0 + 0.3) * (1.0 - _ramp(b1 - 0.2, b1))
		if a > 0.0:
			TiltPaint._big(ink, "BOARD", Vector2(x, LABEL_Y), 150, 1.0, TiltPaint._fade(gold, a), 1, 1.0)
		for v in woods.size():
			var from := b0 if v == 0 else float(wipes[v]["t"])
			var to := b1 - 0.2 if v == woods.size() - 1 else float(wipes[v + 1]["t"])
			var va := a * _ramp(from + 0.15, from + 0.3) * (1.0 - _ramp(to, to + 0.15))
			if va > 0.0:
				TiltPaint._mid(ink, face, "%s  ·  %s" % [woods[v]["file"], woods[v]["date"]], Vector2(x, DATE_Y), 46, 1.0, TiltPaint._fade(words, va), room)
	for g in groups:
		var a := _ramp(float(g["from"]) + 0.1, float(g["from"]) + 0.3) * (1.0 - _ramp(float(g["to"]), float(g["to"]) + 0.2))
		if a > 0.0 and not after:
			TiltPaint._big(ink, String(g["word"]), Vector2(x, LABEL_Y), 150, 1.0, TiltPaint._fade(gold, a), 1, 1.0)
	for s in ([] if after else saves):
		var d := float(s["d"])
		var out := float(s["out"]) if float(s["out"]) < INF else s0
		var a := _ramp(d + 0.08, d + 0.25) * (1.0 - _ramp(out, out + 0.15))
		if a > 0.0:
			TiltPaint._mid(ink, face, "%s  ·  %s" % [s["file"], s["date"]], Vector2(x, DATE_Y), 46, 1.0, TiltPaint._fade(words, a), room)
		var on := float(s["land"]) + (0.9 if bool(s["final"]) else 0.12)
		var na := _ramp(on, on + 0.2) * (1.0 - _ramp(out, out + 0.15))
		if String(s["note"]) != "" and na > 0.0:
			_plate(String(s["note"]), gold, gold, na)
	var outro: Dictionary = plan["outro"]
	var oa := _ramp(o0, o0 + 0.3) * (1.0 - _ramp(total - LOOP, total - 0.1))
	if oa > 0.0:
		TiltPaint._mid(ink, bold, String(outro["url"]), Vector2(x, 410.0), TiltPaint._size(bold, String(outro["url"]), 124, room), 1.0, TiltPaint._fade(gold, oa), room)
		TiltPaint._mid(ink, face, String(outro["line"]), Vector2(x, 484.0), 50, 1.0, TiltPaint._fade(words, oa), room)
		_plate(String(outro["plate"]), words, Broadcast.STYLE["dim"], oa)


## the tree (TREE) on its trunk, the star on its tip; each edge drawn again antialiased: a polygon's own edge is jagged
func _tree(tip: Vector2, a: float) -> void:
	var green := TiltPaint._fade(Color("2e9b55"), a)
	var pts := PackedVector2Array()
	for p in TREE:
		pts.append(tip + p)
	for i in range(TREE.size() - 1, 0, -1):
		pts.append(tip + Vector2(-TREE[i].x, TREE[i].y))
	ink.draw_rect(Rect2(tip + Vector2(-10, 122), Vector2(20, 18)), TiltPaint._fade(Color("8a5a35"), a))
	ink.draw_colored_polygon(pts, green)
	ink.draw_polyline(pts + PackedVector2Array([pts[0]]), green, 1.5, true)
	var star := PackedVector2Array()
	for i in 10:
		star.append(tip + Vector2.from_angle(-PI / 2.0 + PI * float(i) / 5.0) * (24.0 if i % 2 == 0 else 10.0))
	var gold := TiltPaint._fade(Broadcast.STYLE["gold"], a)
	ink.draw_colored_polygon(star, gold)
	ink.draw_polyline(star + PackedVector2Array([star[0]]), gold, 1.5, true)


func _plate(s: String, words: Color, edge: Color, a: float) -> void:
	var f := TiltPaint.face("face")
	var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, PLATE_FS).x + 64.0
	var r := Rect2(TiltPaint.CLEAR.get_center().x - w * 0.5, PLATE_Y, w, 72.0)
	ink.draw_rect(r, TiltPaint._fade(Color("100e16"), 0.92 * a))
	ink.draw_rect(r.grow(-1.5), TiltPaint._fade(edge, a), false, 3.0)
	TiltPaint._mid(ink, f, s, Vector2(r.get_center().x, r.get_center().y + float(PLATE_FS) * 0.36), PLATE_FS, 1.0, TiltPaint._fade(words, a))
