extends SceneTree
## THE LINE-UP (his 12-02, #2): his six pieces in rows on the video's own board, under the video's camera at rest, one
## picture per set of pieces. tests/wc-lineup.js runs this in a COPY of the board with lineup/lineup.json beside it.
## Rows: black on ranks 8 and 6, white on 3 and 1, the second row of each one file over, so every piece stands once on a
## light square and once on a dark one.

const ORDER := "KQBNRP"
const ROWS := [["b8", false], ["c6", false], ["b3", true], ["c1", true]]


func _initialize() -> void:
	var plan: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://lineup/lineup.json"))
	root.content_scale_size = Vector2i(1080, 1920)
	var layer := CanvasLayer.new()
	root.add_child(layer)
	var n := 0
	for p in plan["panels"]:
		var panel: Dictionary = p
		var board := TiltBoard.new()
		board.plate_font = TiltPaint.face("bold")
		root.add_child(board)
		await process_frame
		board.place(TiltPaint.BOARD, Vector2(1080.0, 1920.0))
		var scenes: Dictionary = panel.get("pieces", {})
		for letter in scenes:
			board._scenes[letter] = load(String(scenes[letter]))
		var men := []
		for row in ROWS:
			var file: int = "abcdefgh".find(String(row[0]).substr(0, 1))
			for i in ORDER.length():
				var code := ORDER[i] if bool(row[1]) else ORDER[i].to_lower()
				men.append({ "piece": code, "sq": "abcdefgh"[file + i] + String(row[0]).substr(1) })
		board.set_start(men)
		var words := Label.new()
		words.text = String(panel.get("title", "")) + "\n" + String(panel.get("sub", ""))
		words.add_theme_font_override("font", TiltPaint.face("bold"))
		words.add_theme_font_size_override("font_size", 30)
		words.add_theme_color_override("font_color", Color("f4efe4"))
		words.position = Vector2(40.0, 548.0)
		layer.add_child(words)
		for i in 4:
			await process_frame
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(String(plan["out"]) + "/panel-%d.png" % n)
		n += 1
		board.queue_free()
		words.queue_free()
		await process_frame
	print("LINEUP ", n, " pictures")
	quit(0)
