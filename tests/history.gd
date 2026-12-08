extends SceneTree
## A PIECE'S HISTORY AS A SHORT (his 12-07, "a short for the King Development"): his saves of one piece, oldest first, each
## falling onto its square on his board and turning once; then his set grows in round the newest and the camera settles where
## the recaps rest; then back to the first frame, so the Short loops. tests/history.js runs this in a COPY of the board with
## history/plan.json beside it. Frames go straight into ffmpeg; the landings go to sounds.json for tests/wc-sound.js.

const HOOK := 2.0          ## the newest turning under the title: frame 0 is the Short's cover
const DROP := 0.42         ## a save falls onto the square…
const FALL := 1.0          ## …from this high
const GONE := 0.30         ## the one before fades as it falls
const TURN := 3.8          ## one whole turn a save, easing in and out
const FACE := 90.0         ## ⚠ his kings' crosses are flat: at the board's 0 the camera sees one EDGE-ON
const SET := 3.0           ## the set grows in while the camera settles
const WAVE := 0.38         ## a rank of the set after the one before
const GROW := 0.36
const CREDIT := 1.8
const BACK := 1.4          ## back to the first frame
const LABEL_Y := 370.0
const DATE_Y := 494.0
const PLATE_Y := 516.0
const PLATE_FS := 44           ## the recaps' plates are 34: small on a phone for the one line that says what changed
const WAVES := [["R a1", "N b1", "B c1", "Q d1", "B f1", "N g1", "R h1"], ["P a2", "P b2", "P c2", "P d2", "P e2", "P f2", "P g2", "P h2"],
	["p a7", "p b7", "p c7", "p d7", "p e7", "p f7", "p g7", "p h7"], ["r a8", "n b8", "b c8", "q d8", "k e8", "b f8", "n g8", "r h8"]]

var plan: Dictionary
var board: TiltBoard
var ink: Control
var t := 0.0
var shop := {}
var hook: Node3D
var saves: Array = []      ## [{ node, d (starts falling), out (the next one starts falling), label, date, note }]
var men: Array = []        ## [{ node, wave }]
var events: Array = []
var s0 := 0.0              ## the set starts growing
var c1 := 0.0              ## the loop starts
var total := 0.0


func _initialize() -> void:
	plan = JSON.parse_string(FileAccess.get_file_as_string("res://history/plan.json"))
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

	var sq := String(plan.get("square", "e1"))
	var letter := String(plan.get("letter", "K"))
	var shot: Dictionary = plan.get("shot", {})
	shop = { "aim": board.world(sq) + Vector3(0.0, float(shot.get("aim_y", 0.70)), 0.0), "yaw": 0.0, "pitch": float(shot.get("pitch", 20.0)),
		"dist": float(shot.get("dist", 3.1)), "at": Vector2(TiltPaint.CLEAR.get_center().x / 540.0 - 1.0, 1.0 - float(shot.get("at_y", 1080.0)) / 960.0),
		"fov": TiltBoard.FOV }
	var list: Array = plan["saves"]
	var d := HOOK
	for i in list.size():
		var s: Dictionary = list[i]
		board._scenes[letter] = load(String(s["scene"]))
		var n := board._make(letter)
		n.visible = false
		board.add_child(n)
		if i == list.size() - 1:
			hook = board._make(letter)
			board.add_child(hook)
		saves.append({ "node": n, "d": d, "out": INF, "label": s["label"], "date": s["date"], "note": s.get("note", "") })
		events.append({ "t": d + DROP, "kind": "knock", "slow": i == list.size() - 1, "x": 0.0 })
		if i > 0:
			saves[i - 1]["out"] = d
		d += DROP + TURN
	s0 = d
	c1 = s0 + SET + CREDIT
	total = c1 + BACK
	board._scenes.erase(letter)
	for w in WAVES.size():
		for e in WAVES[w]:
			var code := String(e).get_slice(" ", 0)
			var n := board._make(code)
			n.position = board.world(String(e).get_slice(" ", 1))
			n.visible = false
			board.add_child(n)
			men.append({ "node": n, "wave": w })
		events.append({ "t": s0 + 0.25 + float(w) * WAVE + GROW * 0.7, "kind": "knock", "x": 0.0 })
	board.go(shop, 0.0)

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
	var glided := false
	var back := false
	var t0 := Time.get_ticks_msec()
	for i in frames:
		t = float(i) * dt
		if not glided and t >= s0:
			board.go(board.rest(), 2.2)
			glided = true
		if not back and t >= c1:
			board.go(shop, BACK - 0.15)
			back = true
		_pose_all()
		board.step(dt)
		ink.queue_redraw()
		await RenderingServer.frame_post_draw
		var want := pipe != null or i == 0 or stills.any(func(s: Variant) -> bool: return absf(float(s) - t) < dt * 0.5)
		if not want:
			continue
		var img := root.get_texture().get_image()
		if i == 0:
			img.save_png(String(plan["thumb"]))
		if pipe != null:
			img.convert(Image.FORMAT_RGB8)
			pipe.store_buffer(img.get_data())
		else:
			img.save_png(String(plan["dir"]).path_join("still-%05.2f.png" % t))
		if i % 90 == 0:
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


func _ramp(a: float, b: float) -> float:
	return clampf((t - a) / (b - a), 0.0, 1.0)


func _pose_all() -> void:
	var at := board.world(String(plan.get("square", "e1")))
	var hk := _ramp(HOOK, HOOK + GONE)
	_show(hook, t < HOOK + GONE, at + Vector3(0.0, 0.25 * hk, 0.0), FACE + 15.0 * minf(t, HOOK), hk)
	for s in saves:
		var d := float(s["d"])
		var land := d + DROP
		var out := float(s["out"])
		var k := _ramp(d, land)
		var go := _ramp(out, out + GONE) if out < INF else 0.0
		var y := FALL * (1.0 - k * k) + 0.25 * go
		var turn := _ramp(land, land + TURN)
		_show(s["node"], t >= d and t < out + GONE, at + Vector3(0.0, y, 0.0), FACE + 360.0 * turn * turn * (3.0 - 2.0 * turn), go)
	for m in men:
		var a := s0 + 0.25 + float(m["wave"]) * WAVE
		var g := _ramp(a, a + GROW)
		var sc := g * g * (3.0 - 2.0 * g) * (1.0 - _ramp(c1, c1 + 0.5))
		var n: Node3D = m["node"]
		n.visible = sc > 0.002
		n.scale = Vector3.ONE * TiltBoard.SIZE * maxf(sc, 0.001)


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
	var hook_a := 1.0 - _ramp(HOOK - 0.25, HOOK)
	var sub_a := maxf(hook_a, _ramp(total - 0.5, total - 0.15))
	_slot(String(plan["title"]), String(plan["sub"]), maxf(hook_a, _ramp(s0 + 0.5, s0 + 0.8)), sub_a, gold, words, x)
	for i in saves.size():
		var s: Dictionary = saves[i]
		var d := float(s["d"])
		var out := float(s["out"]) if float(s["out"]) < INF else s0 + 0.1
		var a := _ramp(d + 0.12, d + 0.32) * (1.0 - _ramp(out, out + 0.2))
		_slot(String(s["label"]), String(s["date"]), a, a, gold, words, x)
		var na := _ramp(d + DROP + 0.9, d + DROP + 1.15) * (1.0 - _ramp(out, out + 0.2))
		if String(s["note"]) != "" and na > 0.0:
			_plate(String(s["note"]), gold, gold, na)
	var credit := _ramp(s0 + 1.2, s0 + 1.5) * (1.0 - _ramp(c1, c1 + 0.3))
	if credit > 0.0:
		_plate(String(plan["credit"]), words, Broadcast.STYLE["dim"], credit)


func _slot(big: String, small: String, a: float, b: float, gold: Color, words: Color, x: float) -> void:
	if a > 0.0:
		TiltPaint._big(ink, big, Vector2(x, LABEL_Y), 150, 1.0, TiltPaint._fade(gold, a), 1, 1.0)
	if b > 0.0 and small != "":
		TiltPaint._mid(ink, TiltPaint.face("face"), small, Vector2(x, DATE_Y), 56, 1.0, TiltPaint._fade(words, b))


func _plate(s: String, words: Color, edge: Color, a: float) -> void:
	var f := TiltPaint.face("face")
	var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, PLATE_FS).x + 64.0
	var r := Rect2(TiltPaint.CLEAR.get_center().x - w * 0.5, PLATE_Y, w, 72.0)
	ink.draw_rect(r, TiltPaint._fade(Color("100e16"), 0.92 * a))
	ink.draw_rect(r.grow(-1.5), TiltPaint._fade(edge, a), false, 3.0)
	TiltPaint._mid(ink, f, s, Vector2(r.get_center().x, r.get_center().y + float(PLATE_FS) * 0.36), PLATE_FS, 1.0, TiltPaint._fade(words, a))
