extends SceneTree
## HIS PIECES, SAVE BY SAVE, AS A SHORT (his 12-07): the finished set under the hook; it un-builds; each save falls onto e1 of his
## board, oldest first, a piece at a time (the earlier saves flip past, the newest turns once); the set grows back round the newest
## king; both sites close it, and the last frame is the first. tests/history.js runs this in a COPY of the board with
## history/plan.json beside it. Frames go straight into ffmpeg; the landings go to sounds.json for tests/wc-sound.js.

const OPEN := 1.3          ## the finished set under the hook…
const UNBUILD := 0.28      ## …goes a rank at a time, the far one first
const SHRINK := 0.30
const SWOOP := 0.95        ## the camera down to the first piece
const FIRST := 2.2         ## when the first save starts falling
const DROP := 0.34         ## a save falls onto the square…
const FALL := 1.0          ## …from this high
const GONE := 0.25         ## the one before fades as it falls
const FLIP := 0.68         ## an earlier save stays this long, turning a quarter…
const NOTED := 1.25        ## …this long when it carries a note
const TURN := 2.6          ## the newest of a piece turns once
const GLIDE := 0.45        ## the camera to the next piece
const WAVE := 0.30         ## the set grows back a rank at a time
const GROW := 0.34
const SETTLE := 2.0        ## the camera back to the recaps' view
const OUTRO := 3.2
const LOOP := 0.45         ## the hook comes back over the same picture frame 0 has
const LABEL_Y := 370.0
const DATE_Y := 494.0
const PLATE_Y := 516.0
const PLATE_FS := 44       ## the recaps' plates are 34: small on a phone
const FACE := { "K": 90.0 }    ## ⚠ his kings' crosses are flat: at 0 the camera sees one EDGE-ON
const RANKS := [["R a1", "N b1", "B c1", "Q d1", "K e1", "B f1", "N g1", "R h1"], ["P a2", "P b2", "P c2", "P d2", "P e2", "P f2", "P g2", "P h2"],
	["p a7", "p b7", "p c7", "p d7", "p e7", "p f7", "p g7", "p h7"], ["r a8", "n b8", "b c8", "q d8", "k e8", "b f8", "n g8", "r h8"]]

var plan: Dictionary
var board: TiltBoard
var ink: Control
var t := 0.0
var saves: Array = []      ## [{ node, piece, d (starts falling), land, out (the next one falls), final, file, date, note, face }]
var pieces: Array = []     ## [{ word, from, to, shot }]
var men: Array = []        ## [{ node, rank, back (grows back at the end) }]
var events: Array = []
var s0 := 0.0              ## the set starts growing back
var o0 := 0.0              ## the outro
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

	for r in RANKS.size():
		for e in RANKS[r]:
			var code := String(e).get_slice(" ", 0)
			var n := board._make(code)
			n.position = board.world(String(e).get_slice(" ", 1))
			n.rotation_degrees.y += float(FACE.get(code, 0.0))
			board.add_child(n)
			men.append({ "node": n, "rank": r, "back": code != "K" })
	var shot: Dictionary = plan.get("shot", {})
	var at := Vector2(TiltPaint.CLEAR.get_center().x / 540.0 - 1.0, 1.0 - float(shot.get("at_y", 1090.0)) / 960.0)
	var d := FIRST
	var list: Array = plan["pieces"]
	for p in list.size():
		var piece: Dictionary = list[p]
		var L := String(piece["letter"])
		var h := float(piece["tall"]) * TiltBoard.SIZE
		var k := pow(float(piece["tall"]) / 1.65, 0.75)
		pieces.append({ "word": piece["word"], "from": d, "shot": { "aim": board.world("e1") + Vector3(0.0, h * 0.49, 0.0), "yaw": 0.0,
			"pitch": float(shot.get("pitch", 20.0)), "dist": float(shot.get("dist", 3.25)) * k, "at": at, "fov": TiltBoard.FOV } })
		var ss: Array = piece["saves"]
		for j in ss.size():
			var s: Dictionary = ss[j]
			board._scenes[L] = load(String(s["scene"]))
			var n := board._make(L)
			n.visible = false
			board.add_child(n)
			var final := j == ss.size() - 1
			var hold := TURN if final else (NOTED if String(s.get("note", "")) != "" else FLIP)
			if not saves.is_empty():
				saves[-1]["out"] = d
			saves.append({ "node": n, "d": d, "land": d + DROP, "out": INF, "final": final, "file": s["file"], "date": s["date"],
				"note": s.get("note", ""), "face": float(FACE.get(L, 0.0)) })
			events.append({ "t": d + DROP, "kind": "knock", "slow": final and p == list.size() - 1, "x": 0.0 })
			d += DROP + hold
		board._scenes.erase(L)
		pieces[-1]["to"] = d
	s0 = d
	o0 = s0 + 1.4
	total = o0 + OUTRO
	for r in RANKS.size():
		events.append({ "t": s0 + 0.25 + float(r) * WAVE + GROW * 0.7, "kind": "knock", "x": 0.0 })
	board.go(_pushed(1.0), 0.0)
	board.go(_pushed(0.95), OPEN + 0.2)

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
	var cue := 0                                  # the next camera move: the swoop, a glide a piece, the settle
	var t0 := Time.get_ticks_msec()
	for i in frames:
		t = float(i) * dt
		if cue == 0 and t >= OPEN + 0.2:
			board.go(pieces[0]["shot"], SWOOP)
			cue = 1
		while cue >= 1 and cue < pieces.size() and t >= float(pieces[cue]["from"]):
			board.go(pieces[cue]["shot"], GLIDE)
			cue += 1
		if cue == pieces.size() and t >= s0:
			board.go(board.rest(), SETTLE)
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


func _ramp(a: float, b: float) -> float:
	return clampf((t - a) / (b - a), 0.0, 1.0)


func _ease(k: float) -> float:
	return k * k * (3.0 - 2.0 * k)


func _pose_all() -> void:
	var e1 := board.world("e1")
	for s in saves:
		var d := float(s["d"])
		var out := float(s["out"])
		var k := _ramp(d, float(s["land"]))
		var go := _ramp(out, out + GONE) if out < INF else 0.0
		var spin := 360.0 * _ease(_ramp(float(s["land"]), float(s["land"]) + TURN)) if bool(s["final"]) else 90.0 * _ease(_ramp(d, out))
		_show(s["node"], t >= d and t < out + GONE, e1 + Vector3(0.0, FALL * (1.0 - k * k) + 0.25 * go, 0.0), float(s["face"]) + spin, go)
	for m in men:
		var r := int(m["rank"])
		var u := OPEN + float(3 - r) * UNBUILD
		var g := s0 + 0.25 + float(r) * WAVE
		var sc := (1.0 - _ease(_ramp(u, u + SHRINK))) if t < s0 else (_ease(_ramp(g, g + GROW)) if bool(m["back"]) else 0.0)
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
	var room := TiltPaint.CLEAR.size.x
	var bold := TiltPaint.face("bold")
	var hook: Array = plan["hook"]
	var hook_a := maxf(1.0 - _ramp(OPEN + 0.5, OPEN + 0.8), _ramp(total - LOOP, total - 0.1))
	if hook_a > 0.0:
		var fs := TiltPaint._size(bold, String(hook[1]), 130, room)
		TiltPaint._mid(ink, bold, String(hook[0]), Vector2(x, 384.0), fs, 1.0, TiltPaint._fade(words, hook_a), room)
		TiltPaint._mid(ink, bold, String(hook[1]), Vector2(x, 384.0 + float(fs) * 1.05), fs, 1.0, TiltPaint._fade(gold, hook_a), room)
		TiltPaint._mid(ink, TiltPaint.face("face"), String(plan["sub"]), Vector2(x, 384.0 + float(fs) * 1.05 + 86.0), 48, 1.0, TiltPaint._fade(words, hook_a))
	for p in pieces:
		var a := _ramp(float(p["from"]) + 0.1, float(p["from"]) + 0.3) * (1.0 - _ramp(float(p["to"]), float(p["to"]) + 0.2))
		if a > 0.0:
			TiltPaint._big(ink, String(p["word"]), Vector2(x, LABEL_Y), 150, 1.0, TiltPaint._fade(gold, a), 1, 1.0)
	for s in saves:
		var d := float(s["d"])
		var out := float(s["out"]) if float(s["out"]) < INF else s0
		var a := _ramp(d + 0.08, d + 0.25) * (1.0 - _ramp(out, out + 0.15))
		if a > 0.0:
			TiltPaint._mid(ink, TiltPaint.face("face"), "%s  ·  %s" % [s["file"], s["date"]], Vector2(x, DATE_Y), 46, 1.0, TiltPaint._fade(words, a), room)
		var on := float(s["land"]) + (0.9 if bool(s["final"]) else 0.12)
		var na := _ramp(on, on + 0.2) * (1.0 - _ramp(out, out + 0.15))
		if String(s["note"]) != "" and na > 0.0:
			_plate(String(s["note"]), gold, gold, na)
	var outro: Dictionary = plan["outro"]
	var oa := _ramp(o0, o0 + 0.3) * (1.0 - _ramp(total - LOOP, total - 0.1))
	if oa > 0.0:
		TiltPaint._mid(ink, bold, String(outro["url"]), Vector2(x, 410.0), TiltPaint._size(bold, String(outro["url"]), 124, room), 1.0, TiltPaint._fade(gold, oa), room)
		TiltPaint._mid(ink, TiltPaint.face("face"), String(outro["line"]), Vector2(x, 484.0), 50, 1.0, TiltPaint._fade(words, oa), room)
		_plate(String(outro["plate"]), words, Broadcast.STYLE["dim"], oa)


func _plate(s: String, words: Color, edge: Color, a: float) -> void:
	var f := TiltPaint.face("face")
	var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, PLATE_FS).x + 64.0
	var r := Rect2(TiltPaint.CLEAR.get_center().x - w * 0.5, PLATE_Y, w, 72.0)
	ink.draw_rect(r, TiltPaint._fade(Color("100e16"), 0.92 * a))
	ink.draw_rect(r.grow(-1.5), TiltPaint._fade(edge, a), false, 3.0)
	TiltPaint._mid(ink, f, s, Vector2(r.get_center().x, r.get_center().y + float(PLATE_FS) * 0.36), PLATE_FS, 1.0, TiltPaint._fade(words, a))
