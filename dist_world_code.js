// =====================================================================
// Bloxd Baseball — World Code (自動生成ファイル。編集は src/ で行い node build.js)
// Built: 2026-12-13T01:06:36.848Z
// Files: 00_utils.js, 01_config.js, 02_field.js, 03_ball.js, 04_pitches.js, 05_pitching.js, 06_batting.js, 07_profile.js, 08_game.js, 09_ui.js, 10_main.js, 11_minigames.js
// 使い方: Bloxd.io のワールドで F8 → World Code に全文を貼り付けて保存
// =====================================================================

// ===== src/00_utils.js =====
// =====================================================================
// 00_utils.js — 共通ユーティリティ（数学・安全なAPI呼び出し・タイマー）
// Bloxd.io World Code には setTimeout が無いので、tick 駆動の独自タイマーを持つ。
// =====================================================================

const U = (function () {
	const warned = {}

	function clamp(v, a, b) {
		return v < a ? a : v > b ? b : v
	}
	function lerp(a, b, t) {
		return a + (b - a) * t
	}
	function rand(a, b) {
		return a + Math.random() * (b - a)
	}
	function randInt(a, b) {
		return Math.floor(rand(a, b + 1))
	}
	function pick(arr) {
		return arr[Math.floor(Math.random() * arr.length)]
	}
	function deg2rad(d) {
		return (d * Math.PI) / 180
	}
	function rad2deg(r) {
		return (r * 180) / Math.PI
	}
	function add(a, b) {
		return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
	}
	function sub(a, b) {
		return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
	}
	function mul(a, s) {
		return [a[0] * s, a[1] * s, a[2] * s]
	}
	function len(a) {
		return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
	}
	function dist(a, b) {
		return len(sub(a, b))
	}
	function round1(v) {
		return Math.round(v * 10) / 10
	}

	// api.now() は tick 開始時の Date.now()。テスト環境などで失敗したら Date.now()。
	function now() {
		try {
			return api.now()
		} catch (e) {
			return Date.now()
		}
	}

	// 同じ種類のエラーを何度もチャットに流さないための警告ログ
	function warn(tag, e) {
		const key = tag + ":" + (e && e.message ? e.message : String(e))
		if (warned[key]) return
		warned[key] = true
		try {
			api.log("[BloxdBaseball] " + tag + ": " + (e && e.message ? e.message : String(e)))
		} catch (e2) {
			// ログすら出せない環境では黙る
		}
	}

	function debug(msg) {
		if (typeof CFG !== "undefined" && CFG.DEBUG) {
			try {
				api.log("[BB] " + msg)
			} catch (e) {}
		}
	}

	// api[name](...args) を try/catch で包む。失敗時は fallback を返す。
	function call(name, args, fallback) {
		try {
			const fn = api[name]
			if (typeof fn !== "function") {
				warn("api." + name, "not available")
				return fallback
			}
			return fn.apply(api, args)
		} catch (e) {
			warn("api." + name, e)
			return fallback
		}
	}

	// ---------------- タイマー（tick 駆動） ----------------
	let timerSeq = 1
	let timers = []

	function after(ms, fn) {
		const id = timerSeq++
		timers.push({ id: id, at: now() + ms, fn: fn })
		return id
	}
	function cancel(id) {
		for (let i = 0; i < timers.length; i++) {
			if (timers[i].id === id) {
				timers.splice(i, 1)
				return
			}
		}
	}
	function runTimers(t) {
		if (timers.length === 0) return
		const due = []
		const rest = []
		for (let i = 0; i < timers.length; i++) {
			if (timers[i].at <= t) due.push(timers[i])
			else rest.push(timers[i])
		}
		timers = rest
		for (let i = 0; i < due.length; i++) {
			try {
				due[i].fn()
			} catch (e) {
				warn("timer", e)
			}
		}
	}

	// ---------------- 一時表示テキスト ----------------
	// queueMiddleText* は積み上がってテンポが悪くなるので、
	// クライアントオプションを直接書き換え、トークンで消去タイミングを管理する。
	const textTokens = {}
	function flash(playerId, option, text, ms) {
		const key = playerId + "|" + option
		const token = (textTokens[key] || 0) + 1
		textTokens[key] = token
		call("setClientOption", [playerId, option, text])
		after(ms, function () {
			if (textTokens[key] === token) {
				call("setClientOption", [playerId, option, ""])
			}
		})
	}
	function forgetPlayer(playerId) {
		for (const k in textTokens) {
			if (k.indexOf(playerId + "|") === 0) delete textTokens[k]
		}
	}

	function isPlayerOnline(pid) {
		const ids = call("getPlayerIds", [], [])
		return ids.indexOf(pid) !== -1
	}

	return {
		clamp: clamp,
		lerp: lerp,
		rand: rand,
		randInt: randInt,
		pick: pick,
		deg2rad: deg2rad,
		rad2deg: rad2deg,
		add: add,
		sub: sub,
		mul: mul,
		len: len,
		dist: dist,
		round1: round1,
		now: now,
		warn: warn,
		debug: debug,
		call: call,
		after: after,
		cancel: cancel,
		runTimers: runTimers,
		flash: flash,
		forgetPlayer: forgetPlayer,
		isPlayerOnline: isPlayerOnline,
	}
})()

// ---------------- 日本語 / English 切替 ----------------
// L(pid, "日本語", "English") … プレイヤーの言語設定（Profile.lang）で文言を選ぶ。
// pid が null のときは CFG.DEFAULT_LANG。
function BB_lang(pid) {
	try {
		if (pid !== null && pid !== undefined && typeof Profile !== "undefined") return Profile.get(pid).lang || CFG.DEFAULT_LANG
	} catch (e) {}
	return typeof CFG !== "undefined" ? CFG.DEFAULT_LANG : "ja"
}
function L(pid, ja, en) {
	return BB_lang(pid) === "en" ? en : ja
}
// 全員へ、それぞれの言語で
function L_each(fn) {
	const ids = U.call("getPlayerIds", [], []) || []
	for (let i = 0; i < ids.length; i++) {
		try {
			fn(ids[i])
		} catch (e) {
			U.warn("L_each", e)
		}
	}
}

// ===== src/01_config.js =====
// =====================================================================
// 01_config.js — 全設定値（ここを書き換えるだけで調整できるようにする）
// 座標系: ホーム→マウンド(センター)方向が +Z、上が +Y。
//         捕手から見て 左(三塁側/レフト) が +X、右(一塁側/ライト) が -X。
// 実寸スケール: 1ブロック = 1m（投手板18.44m・塁間27.43m・両翼100m・中堅122m）。
// =====================================================================

const CFG = {
	VERSION: "Step1 v1.0.0",
	DEBUG: false,

	// ---------------- 球場 ----------------
	FIELD: {
		// null: 最初に入ったプレイヤーの足元(参加3秒後)をホームベースにして自動生成。
		// [x, y, z] を入れるとその地面ブロックをホームベース位置として生成する。
		ORIGIN: null,
		AUTO_ORIGIN_DELAY_MS: 3000,
		DB_KEY_ORIGIN: "bb_field_origin_v1", // 生成位置をロビーDBに保存
		DB_KEY_BUILT: "bb_field_built_v1", // 生成済みフラグ（同じ位置なら再生成しない）

		MOUND_DIST: 18.44, // ホーム→投手板（公認野球規則 18.44m）
		MOUND_R: 2.7, // マウンド半径（直径5.48m）
		MOUND_HEIGHT: 0.5, // スラブ1段分（実物は25.4cm）
		BASE_DIST: 27.43, // 塁間 27.431m
		INFIELD_R: 29, // 投手板からの内野土の半径（95ft）
		HOME_CIRCLE_R: 4,
		BASE_PATH_W: 2.0,
		FENCE_LINE: 100, // 両翼 100m
		FENCE_CENTER: 122, // 中堅 122m
		FENCE_H: 4, // フェンス高さ（この上を越えたらホームラン）
		WARNING_TRACK: 4.5,
		POLE_H: 20,
		FOUL_W: 16, // ファウルグラウンドの幅
		BEHIND_HOME: 19, // ホーム後方の地面
		BACKSTOP_Z: -16, // バックネット（本塁から約18m）
		BACKSTOP_HALF_W: 15,
		BACKSTOP_H: 9,
		STANDS_ROWS: 10, // 内野観戦席の段数
		STANDS_LEN: 70, // 観戦席の長さ（ファウルライン沿い）
		CLEAR_HEIGHT: 7, // 地面の上を何段 Air で掃除するか（地形の木や丘を消す）
		BLOCKS_PER_TICK: 9000, // 1tick あたりに置くブロック数の目安
		SCOREBOARD_BACK: 9, // センターフェンスの何ブロック後ろにスコアボード
		SCOREBOARD_BOTTOM: 8,

		BLOCKS: {
			GRASS: "Grass Block",
			DIRT: "Dirt",
			TRACK: "Dirt",
			MOUND: "Dirt Slab",
			LINE: "White Concrete",
			BASE: "White Concrete",
			FENCE: "Green Concrete",
			FENCE_TOP: "Yellow Concrete",
			POLE: "Yellow Concrete",
			BACKSTOP: "Net",
			BOARD: "Black Concrete",
			BOARD_FRAME: "Yellow Concrete",
			BOARD_TEXT: "White Concrete",
			BOARD_POST: "Gray Concrete",
			LAMP_OFF: "Gray Concrete",
			LAMP_B: "Lime Concrete",
			LAMP_S: "Yellow Concrete",
			LAMP_O: "Red Concrete",
			STAND_SEAT: "Light Gray Concrete",
			STAND_SEAT2: "Blue Concrete",
			LOBBY_FLOOR: "Smooth Stone",
			PAD_RED: "Red Concrete",
			PAD_BLUE: "Blue Concrete",
			PAD_STANDS: "Yellow Concrete",
			PAD_PRACTICE: "Lime Concrete",
			AREA_FLOOR: "Grass Block",
			TARGET_FRAME: "Black Concrete",
		},
	},

	// ---------------- ストライクゾーン（ホームベース上の3D枠） ----------------
	ZONE: {
		WIDTH: 0.52, // ホームベース幅43.2cm + ボール分
		BOTTOM: 0.5, // 地面からの高さ（ひざ）
		TOP: 1.2, // 胸の高さ
		DEPTH: 0.43,
		BAR: 0.015, // 白枠の太さ
		GRID: true, // 9分割の補助線
		BALL_TOLERANCE: 0.04, // ボールがかすればストライク
	},

	// メッシュの位置補正（Bloxd のメッシュ原点が中心でない場合にここで調整）
	MESH_Y_OFFSET: 0,

	// ---------------- ボール ----------------
	BALL: {
		SIZE: 0.15, // 実物7.4cmより少し大きめ（見やすさ優先）
		COLOR: [255, 255, 255],
		EMISSIVE: [255, 255, 255],
		HIDE_DIST: 200,
		PHASE_MAX_MS: 5000, // 投球中/打球中それぞれ 5 秒経ったら強制消去
		HARD_MAX_MS: 9000, // 生成からの絶対上限
		MAX_ALIVE: 6, // 同時に存在できるボール数（超えたら古い順に消す）
		TRAIL: true,
		TRAIL_COUNT: 5,
		STARTUP_SWEEP: true, // 起動時に球場内の取り残しエンティティ(プレイヤー以外)を掃除
	},

	// ---------------- 投球 ----------------
	PITCH: {
		// 到達時間(秒) = TIME_K / 球速(km/h)。実物は約 66（150km/h→0.44秒）。
		// サーバー tick(50ms) と通信遅延を考えて少しだけ遅くしている（150km/h → 0.57秒）。
		TIME_K: 85,
		GRAVITY: 9.8, // 実際の重力（遅い球ほど山なりになる）
		BREAK_SCALE: 0.55, // 変化量の実寸換算（スライダー横約35cm・フォーク落差約55cm）
		RELEASE_HEIGHT: 1.75, // マウンド上面からのリリース高さ
		RELEASE_SIDE: 0.5, // 利き腕側へのずれ
		RELEASE_FORWARD: 1.6, // 投手板より前でリリース
		CATCH_BACK: 0.8, // ホームベース中心から捕手ミットまで
		WINDUP_MS: 550, // CPU の投球モーション
		HUMAN_WINDUP_MS: 350,
		NEXT_PITCH_MS: 1600, // 結果表示→次の投球（テンポ重視：1.5〜2秒）
		AFTER_HIT_MS: 1700, // 打球の結果確定→次の投球
		AFTER_HR_MS: 3000, // ホームランの余韻
		FIRST_PITCH_MS: 1200, // 打席に入ってから初球まで
		CPU_STRIKE_RATE: 0.64,
		CONTROL_SCATTER: 0.04, // 人間投手の制球ブレ（調子で増減）
		SPEED_JITTER: 2.5, // km/h のばらつき
	},

	// ---------------- 打撃 ----------------
	BAT: {
		// 打者はバッターボックスの中に立ち、カメラは打者の斜め後ろ上（パワプロ視点）に固定。
		// "fixed" = gameCamera 固定＋マウスで少し視点移動 / "firstPerson" = 1人称（カメラが動かない環境向け）
		CAMERA: "fixed",
		BOX_OFFSET_X: 0.95, // ホームベース中心から打者の立ち位置までの横距離
		CAM_BACK: 3.2, // カメラ: ホームベースの何m後ろ
		CAM_HEIGHT: 1.85, // カメラの高さ
		CAM_FOV: 48,
		CAM_LOOK_YAW: 14, // マウスで動かせる視点の範囲（度）
		CAM_LOOK_PITCH: 10,
		CURSOR_W: 0.22, // ミートカーソル（通常）
		CURSOR_H: 0.16,
		POWER_CURSOR_SCALE: 0.72, // 右クリック=強振時のカーソル縮小率
		POWER_BONUS: 1.07, // 強振の飛距離ボーナス
		CORE_R: 0.24, // 芯の半径（カーソル正規化座標）
		LATENCY_COMP_MS: 110, // 通信遅延補正（/timing で各自調整可）
		JUST_MS: 40, // ジャスト判定
		HIT_WINDOW_MS: 150, // これより大きくずれたら空振り
		EARLY_WHIFF_MS: 230, // これより早いスイングは空振り（早すぎ）
		SPRAY_MAX_DEG: 52, // タイミング最大ずれ時の打球角度（45°超はファウル）
		EXIT_MIN: 24, // 打球初速（m/秒）。芯でとらえて約48m/s(173km/h) → 約130m
		EXIT_RANGE: 21,
		CORE_BONUS: 1.07,
		GRAVITY: 9.8, // 打球の重力（実物）
		DRAG: 0.0042, // 空気抵抗係数 k（加速度 = -k|v|v、揚力込みの実効値）
		BOUNCE: 0.35, // 地面での跳ね返り
		ROLL_FRICTION: 0.72,
		HIT_CAMERA: true, // 打球を追う中継カメラ
		HIT_CAMERA_MIN_SPEED: 26,
	},

	// 表示用：1ブロック = 何m（実寸なので 1）
	METERS_PER_BLOCK: 1,

	// ---------------- 守備（簡易判定） ----------------
	FIELDERS: [
		// angle: センター方向0°、+ がレフト側。dist: ホームからの距離
		{ name: "投手", en: "pitcher", angle: 0, dist: 18, infield: true },
		{ name: "一塁手", en: "1B", angle: -38, dist: 30, infield: true },
		{ name: "二塁手", en: "2B", angle: -15, dist: 44, infield: true },
		{ name: "遊撃手", en: "SS", angle: 15, dist: 44, infield: true },
		{ name: "三塁手", en: "3B", angle: 38, dist: 30, infield: true },
		{ name: "左翼手", en: "LF", angle: 29, dist: 88, infield: false },
		{ name: "中堅手", en: "CF", angle: 0, dist: 100, infield: false },
		{ name: "右翼手", en: "RF", angle: -29, dist: 88, infield: false },
	],
	FIELDER_SPEED: 7.0, // 野手の走る速さ（m/秒）
	FIELDER_REACT: 0.5, // 反応時間（秒）
	FIELDER_REACH: 2.0,
	GROUNDER_REACH: [1.0, 85], // ゴロ: 守備範囲 = a + b / 打球初速
	// 判定距離（m）: これ未満の落下はポテンヒット / 以上で長打
	HIT_DIST: { BLOOP: 60, DOUBLE: 88, TRIPLE: 108, GAP: 12 },

	// ---------------- サウンド（Bloxd に実在する名前のみ） ----------------
	SOUNDS: {
		RELEASE: ["bigDrumSwish1", 0.5, 1.4],
		SWING: ["drumSwish1", 0.7, 1.3],
		HIT: ["hit1", 1, 1.15],
		HIT_RING: ["rpgMetalPot1", 0.55, 1.9],
		CATCH: ["rpgDropLeather", 0.9, 1.2],
		STRIKE: ["snare", 0.6, 1.0],
		STRIKEOUT: ["lowDrum1", 0.8, 1.0],
		CHEER: ["crowdCheer", 0.9, 1.0],
		FANFARE: ["trumpetFlare", 0.8, 1.0],
		LEVELUP: ["exp_levelup", 0.7, 1.0],
		FIREWORK: ["firecracker", 0.8, 1.0], // prefix → firecracker1〜4 のどれか
		UI: ["uiClick", 0.6, 1.0],
		FOUL: ["wood1", 0.6, 1.4],
	},

	// ---------------- 操作ボタン ----------------
	KEYS: {
		BAT: "KeyB",
		PITCH: "KeyM",
		LAB: "KeyL",
		LEAVE: "KeyX",
		HAND: "KeyH",
		SWING: "Space",
		PREV: "ArrowLeft",
		NEXT: "ArrowRight",
		CPU_MODE: "KeyC",
		MENU: "KeyN",
		LANG: "KeyJ",
	},

	// ---------------- ロビー・観戦・チーム ----------------
	LOBBY: {
		Z: -42, // ロビー中心（ホームから後方）
		HALF_W: 22,
		HALF_D: 11,
		PAD_HOLD_MS: 700, // パッドに乗ってから決定までの時間
		ON_DECK_AT: 1, // 打順があと何人で次打者サークルへ移動するか
	},

	// ---------------- 練習ミニゲーム ----------------
	// エリアはホーム後方（ロビーのさらに後ろ）に自動生成。座標はホーム基準の相対値。
	MINI: {
		ROW_Z: -70, // ミニゲームエリアの手前の z
		REWARD_COIN: 0.25, // スコア×係数 = コイン（ゲームごとの rw も掛かる）
		REWARD_XP: 0.4, // スコア×係数 = XP
		COMBO_STEP: 0.1, // 連続成功ごとの倍率上昇
		COMBO_MAX: 2.0,
	},

	// ---------------- 調子（1=絶不調 … 5=絶好調） ----------------
	CONDITION: {
		START: 3,
		NAMES_JA: ["", "絶不調", "不調", "普通", "好調", "絶好調"],
		NAMES_EN: ["", "Awful", "Cold", "Normal", "Hot", "On Fire"],
		REWARD_MULT: [0, 0.8, 0.9, 1.0, 1.2, 1.5], // 報酬倍率
		BAT_MULT: [0, 0.94, 0.97, 1.0, 1.03, 1.06], // 打球初速
		CONTROL_MULT: [0, 1.6, 1.25, 1.0, 0.8, 0.6], // 制球ブレ
		UP_STREAK: 3, // 連続成功でこの回数ごとに調子+1
	},
	DEFAULT_LANG: "ja", // "ja" | "en"

	CUSTOM_SLOTS: 5,
	DB_KEY_CUSTOM: "bb_custom_pitches_v1",
	DB_KEY_STATS: "bb_stats_v1",
	TELEPORT_ON_JOIN: true,
}

// ===== src/02_field.js =====
// =====================================================================
// 02_field.js — 球場の自動生成 ＆ 3Dストライクゾーン枠
//  - ブロック設置はチャンク(32^3)単位のキューに分割し、ロード済みチャンクから
//    tick ごとに少しずつ処理する（未ロードチャンクは後でリトライ）。
//  - 同じチャンク内の設置順は保証（地面→ライン→ベース…の上書き順が崩れない）。
// =====================================================================

const Field = (function () {
	const F = CFG.FIELD
	const B = F.BLOCKS
	const CH = 32

	let origin = null // [ox, oy, oz] ホームベース位置の「地面ブロック」
	let state = "none" // none | building | built
	let plan = []
	let planIdx = 0
	let chunkQ = {} // "cx,cy,cz" -> ops[]
	let opsTotal = 0
	let opsDone = 0
	let lastAnnounce = 0
	let meshIds = []
	let meshesReady = false
	let npcId = null
	let lampCache = ""
	let originWaitStarted = false

	// ---------------- 幾何 ----------------
	function gt() {
		return origin[1] + 1 // 地面の上面 y
	}
	function hx() {
		return origin[0] + 0.5
	}
	function hz() {
		return origin[2] + 0.5
	}
	function home() {
		return [hx(), gt(), hz()]
	}
	function zone() {
		const Z = CFG.ZONE
		return {
			cx: hx(),
			z: hz(),
			halfW: Z.WIDTH / 2,
			left: hx() - Z.WIDTH / 2,
			right: hx() + Z.WIDTH / 2,
			bottom: gt() + Z.BOTTOM,
			top: gt() + Z.TOP,
			cy: gt() + (Z.BOTTOM + Z.TOP) / 2,
			halfH: (Z.TOP - Z.BOTTOM) / 2,
		}
	}
	function moundTop() {
		return [hx(), gt() + F.MOUND_HEIGHT, hz() + F.MOUND_DIST]
	}
	// hand: +1 = 右投げ, -1 = 左投げ。右投手は捕手から見て左(+X)側から投げる。
	function releasePoint(hand) {
		const m = moundTop()
		return [m[0] + hand * CFG.PITCH.RELEASE_SIDE, m[1] + CFG.PITCH.RELEASE_HEIGHT, m[2] - CFG.PITCH.RELEASE_FORWARD]
	}
	function fenceDist(thDeg) {
		const a = Math.abs(thDeg)
		if (a > 45) return F.FENCE_LINE
		return F.FENCE_LINE + (F.FENCE_CENTER - F.FENCE_LINE) * Math.cos(U.deg2rad(2 * thDeg))
	}
	function fenceTopY() {
		return gt() + F.FENCE_H
	}
	// ホーム中心からの水平距離と角度（センター=0°, レフト側が +）
	function polarOf(pos) {
		const dx = pos[0] - hx()
		const dz = pos[2] - hz()
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	// side: +1 = 右打席（捕手から見て左=+X側） / -1 = 左打席
	function batterStand(side) {
		return [hx() + (side || 1) * CFG.BAT.BOX_OFFSET_X, gt(), hz()]
	}
	// パワプロ視点カメラの位置（打者の少し後ろ・上）
	function batterCamera(side) {
		return [hx() + (side || 1) * 0.25, gt() + CFG.BAT.CAM_HEIGHT, hz() - CFG.BAT.CAM_BACK]
	}
	// ネクストバッターズサークル（三塁側=+1 / 一塁側=-1）
	function onDeck(side) {
		return [hx() + (side || 1) * 12, gt(), hz() - 6]
	}
	// 観戦席（三塁側=+1 / 一塁側=-1）の最上段中央
	function standsSpot(side) {
		const s = side || 1
		const along = 8 + F.STANDS_LEN / 2
		const perp = F.FOUL_W + F.STANDS_ROWS + 0.5
		const x = s * (along * Math.SQRT1_2 + perp * Math.SQRT1_2)
		const z = along * Math.SQRT1_2 - perp * Math.SQRT1_2
		return [origin[0] + Math.round(x) + 0.5, gt() + F.STANDS_ROWS, origin[2] + Math.round(z) + 0.5]
	}
	function pitcherStand() {
		const m = moundTop()
		return [m[0], m[1], m[2] + 0.3]
	}
	function lobbySpot() {
		return [hx(), gt(), hz() + CFG.LOBBY.Z]
	}
	// ロビーのパッド（ホーム基準の相対座標、3x3）
	const PADS = [
		{ id: "red", dx: -12, dz: -6, block: "PAD_RED" },
		{ id: "blue", dx: -6, dz: -6, block: "PAD_BLUE" },
		{ id: "stands", dx: 0, dz: -6, block: "PAD_STANDS" },
		{ id: "menu", dx: 6, dz: -6, block: "PAD_PRACTICE" },
		{ id: "lang", dx: 12, dz: -6, block: "BOARD_TEXT" },
	]
	function pads() {
		const out = []
		const mg = typeof Minigames !== "undefined" ? Minigames.list() : []
		for (let i = 0; i < PADS.length; i++) out.push(PADS[i])
		for (let j = 0; j < mg.length; j++) out.push({ id: "mg:" + mg[j].id, dx: -18 + j * 6, dz: 5, block: "PAD_PRACTICE" })
		return out.map(function (p) {
			return { id: p.id, block: p.block, x: hx() + p.dx, z: hz() + CFG.LOBBY.Z + p.dz }
		})
	}
	function bbox() {
		const o = origin
		return {
			min: [o[0] - 110, o[1] - 2, o[2] - 140],
			max: [o[0] + 110, o[1] + F.POLE_H + 30, o[2] + F.FENCE_CENTER + F.SCOREBOARD_BACK + 3],
		}
	}

	// ---------------- 敷地の分類 ----------------
	function polarXZ(dx, dz) {
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	function inGround(dx, dz) {
		if (dz >= -F.BEHIND_HOME && dz <= 2 && Math.abs(dx) <= F.BACKSTOP_HALF_W + 5) return true
		const p = polarXZ(dx, dz)
		const a = Math.abs(p.th)
		if (a <= 45) return p.r <= fenceDist(p.th) + 0.6
		if (a - 45 <= 90) {
			const d = U.deg2rad(a - 45)
			const along = p.r * Math.cos(d)
			const perp = p.r * Math.sin(d)
			if (along >= -2 && along <= F.FENCE_LINE + 1 && perp <= F.FOUL_W) return true
		}
		return false
	}
	function infieldDirt(dx, dz) {
		const rm = Math.sqrt(dx * dx + (dz - F.MOUND_DIST) * (dz - F.MOUND_DIST))
		if (rm <= F.MOUND_R + 0.6) return true
		const p = polarXZ(dx, dz)
		if (p.r <= F.HOME_CIRCLE_R) return true
		const a = Math.abs(p.th)
		// 本塁→一塁/三塁のベースライン
		const d = U.deg2rad(a - 45)
		const along = p.r * Math.cos(d)
		const perp = Math.abs(p.r * Math.sin(d))
		if (along >= 0 && along <= F.BASE_DIST + 2.5 && perp <= F.BASE_PATH_W * 0.6) return true
		if (a > 47) return false
		if (rm > F.INFIELD_R) return false
		const D = F.BASE_DIST / Math.SQRT2
		if (Math.abs(dx) + Math.abs(dz - D) <= D - F.BASE_PATH_W) return false // 内野の芝
		return true
	}
	function groundBlock(dx, dz) {
		if (!inGround(dx, dz)) return null
		if (infieldDirt(dx, dz)) return B.DIRT
		const p = polarXZ(dx, dz)
		if (Math.abs(p.th) <= 45 && p.r >= fenceDist(p.th) - F.WARNING_TRACK) return B.TRACK
		return B.GRASS
	}

	// ---------------- 設置キュー ----------------
	function key(cx, cy, cz) {
		return cx + "," + cy + "," + cz
	}
	function pushOp(op) {
		const k = key(Math.floor(op.a[0] / CH), Math.floor(op.a[1] / CH), Math.floor(op.a[2] / CH))
		if (!chunkQ[k]) chunkQ[k] = []
		chunkQ[k].push(op)
		opsTotal++
	}
	// ワールド座標の直方体（両端含む）をチャンク境界で分割して積む
	function rect(x1, y1, z1, x2, y2, z2, block) {
		const ax = Math.min(x1, x2),
			bx = Math.max(x1, x2)
		const ay = Math.min(y1, y2),
			by = Math.max(y1, y2)
		const az = Math.min(z1, z2),
			bz = Math.max(z1, z2)
		for (let cx = Math.floor(ax / CH); cx <= Math.floor(bx / CH); cx++) {
			const sx = Math.max(ax, cx * CH),
				ex = Math.min(bx, cx * CH + CH - 1)
			for (let cy = Math.floor(ay / CH); cy <= Math.floor(by / CH); cy++) {
				const sy = Math.max(ay, cy * CH),
					ey = Math.min(by, cy * CH + CH - 1)
				for (let cz = Math.floor(az / CH); cz <= Math.floor(bz / CH); cz++) {
					const sz = Math.max(az, cz * CH),
						ez = Math.min(bz, cz * CH + CH - 1)
					pushOp({ a: [sx, sy, sz], b: [ex, ey, ez], block: block })
				}
			}
		}
	}
	function block1(x, y, z, block) {
		rect(x, y, z, x, y, z, block)
	}

	// ---------------- 生成プラン（重い計算も tick に分割） ----------------
	function buildPlan() {
		const o = origin
		const steps = []
		const XMAX = 90
		const ZMIN = -F.BEHIND_HOME
		const ZMAX = Math.ceil(F.FENCE_CENTER + 2)

		// 1) 地面 + 上空の掃除（列ごとにランレングスで矩形化）
		for (let x0 = -XMAX; x0 <= XMAX; x0 += 10) {
			steps.push(
				(function (xs) {
					return function () {
						for (let dx = xs; dx < xs + 10 && dx <= XMAX; dx++) {
							let runStart = null
							let runBlock = null
							let clearStart = null
							for (let dz = ZMIN; dz <= ZMAX + 1; dz++) {
								const b = dz <= ZMAX ? groundBlock(dx, dz) : null
								if (b !== null && clearStart === null) clearStart = dz
								if (b === null && clearStart !== null) {
									rect(o[0] + dx, o[1] + 1, o[2] + clearStart, o[0] + dx, o[1] + F.CLEAR_HEIGHT, o[2] + dz - 1, "Air")
									clearStart = null
								}
								if (b !== runBlock) {
									if (runBlock !== null) rect(o[0] + dx, o[1], o[2] + runStart, o[0] + dx, o[1], o[2] + dz - 1, runBlock)
									runBlock = b
									runStart = dz
								}
							}
						}
					}
				})(x0),
			)
		}

		// 2) ファウルライン（ホーム→ポール）
		steps.push(function () {
			const seen = {}
			const L = fenceDist(45) + 0.5
			for (let s = -1; s <= 1; s += 2) {
				for (let t = 0.8; t <= L; t += 0.5) {
					const dx = Math.round(s * t * Math.SQRT1_2)
					const dz = Math.round(t * Math.SQRT1_2)
					const k = dx + "," + dz
					if (seen[k]) continue
					seen[k] = true
					block1(o[0] + dx, o[1], o[2] + dz, B.LINE)
				}
			}
		})

		// 3) ベース、バッターボックス、ネクストバッターズサークル
		steps.push(function () {
			const D = Math.round(F.BASE_DIST / Math.SQRT2)
			const bases = [
				[-D, D],
				[0, 2 * D],
				[D, D],
			]
			for (let i = 0; i < bases.length; i++) {
				block1(o[0] + bases[i][0], o[1], o[2] + bases[i][1], B.BASE)
				block1(o[0] + bases[i][0], o[1] + 1, o[2] + bases[i][1], "White Concrete Slab")
			}
			// バッターボックスの白線は実寸（1.22m x 1.83m）のメッシュで描く（setupMeshes）
			// ネクストバッターズサークル（一塁側・三塁側）
			for (let s = -1; s <= 1; s += 2) {
				const cx = s * 12,
					cz = -5
				for (let dx = -3; dx <= 3; dx++) {
					for (let dz = -3; dz <= 3; dz++) {
						const r = Math.sqrt(dx * dx + dz * dz)
						if (r <= 2.6) block1(o[0] + cx + dx, o[1], o[2] + cz + dz, r >= 1.8 ? B.LINE : B.DIRT)
					}
				}
			}
		})

		// 4) マウンド（半ブロック盛り）
		steps.push(function () {
			const R = F.MOUND_R
			for (let dx = -R; dx <= R; dx++) {
				for (let dz = -R; dz <= R; dz++) {
					if (Math.sqrt(dx * dx + dz * dz) <= R + 0.2) block1(o[0] + dx, o[1] + 1, o[2] + Math.floor(F.MOUND_DIST + 0.5) + dz, B.MOUND)
				}
			}
		})

		// 5) 外野フェンス（上端の黄色がホームランライン）＋ポール
		steps.push(function () {
			const seen = {}
			let prev = null
			function col(dx, dz) {
				const k = dx + "," + dz
				if (seen[k]) return
				seen[k] = true
				rect(o[0] + dx, o[1] + 1, o[2] + dz, o[0] + dx, o[1] + F.FENCE_H - 1, o[2] + dz, B.FENCE)
				block1(o[0] + dx, o[1] + F.FENCE_H, o[2] + dz, B.FENCE_TOP)
			}
			for (let th = -45; th <= 45.001; th += 0.25) {
				const d = fenceDist(th)
				const dx = Math.round(d * Math.sin(U.deg2rad(th)))
				const dz = Math.round(d * Math.cos(U.deg2rad(th)))
				if (prev && prev[0] !== dx && prev[1] !== dz) col(prev[0], dz) // 斜めの隙間を埋める
				col(dx, dz)
				prev = [dx, dz]
			}
			for (let s = -1; s <= 1; s += 2) {
				const dx = Math.round(s * F.FENCE_LINE * Math.SQRT1_2)
				const dz = Math.round(F.FENCE_LINE * Math.SQRT1_2)
				rect(o[0] + dx, o[1] + 1, o[2] + dz, o[0] + dx, o[1] + F.POLE_H, o[2] + dz, B.POLE)
			}
		})

		// 6) バックネット
		steps.push(function () {
			const z = o[2] + F.BACKSTOP_Z
			rect(o[0] - F.BACKSTOP_HALF_W, o[1] + 1, z, o[0] + F.BACKSTOP_HALF_W, o[1] + F.BACKSTOP_H, z, B.BACKSTOP)
		})

		// 6b) 内野観戦席（一塁側・三塁側、ファウルグラウンドの外に階段状）
		for (let side = -1; side <= 1; side += 2) {
			steps.push(
				(function (s) {
					return function () {
						const ux = s * Math.SQRT1_2,
							uz = Math.SQRT1_2
						const nx = s * Math.SQRT1_2,
							nz = -Math.SQRT1_2
						const p0 = F.FOUL_W + 1
						for (let dx = s > 0 ? 0 : -95; dx <= (s > 0 ? 95 : 0); dx++) {
							for (let dz = -40; dz <= 80; dz++) {
								const along = dx * ux + dz * uz
								const perp = dx * nx + dz * nz
								if (along < 8 || along > 8 + F.STANDS_LEN || perp < p0 || perp >= p0 + F.STANDS_ROWS) continue
								const row = Math.floor(perp - p0)
								rect(o[0] + dx, o[1], o[2] + dz, o[0] + dx, o[1] + row + 1, o[2] + dz, row % 2 === 0 ? B.STAND_SEAT : B.STAND_SEAT2)
								rect(o[0] + dx, o[1] + row + 2, o[2] + dz, o[0] + dx, o[1] + row + 4, o[2] + dz, "Air")
							}
						}
					}
				})(side),
			)
		}

		// 6c) ロビー（バックネット裏）
		steps.push(function () {
			const LB = CFG.LOBBY
			const z1 = o[2] + LB.Z - LB.HALF_D,
				z2 = o[2] + LB.Z + LB.HALF_D
			rect(o[0] - LB.HALF_W, o[1] + 1, z1, o[0] + LB.HALF_W, o[1] + F.CLEAR_HEIGHT, z2, "Air")
			rect(o[0] - LB.HALF_W, o[1], z1, o[0] + LB.HALF_W, o[1], z2, B.LOBBY_FLOOR)
			// ロビー → 球場への通路（バックネット横）
			rect(o[0] + F.BACKSTOP_HALF_W + 1, o[1], z2, o[0] + F.BACKSTOP_HALF_W + 3, o[1], o[2] - F.BEHIND_HOME, B.LOBBY_FLOOR)
			rect(o[0] + F.BACKSTOP_HALF_W + 1, o[1] + 1, z2, o[0] + F.BACKSTOP_HALF_W + 3, o[1] + F.CLEAR_HEIGHT, o[2] - F.BEHIND_HOME, "Air")
			const ps = pads()
			for (let i = 0; i < ps.length; i++) {
				const px = Math.floor(ps[i].x),
					pz = Math.floor(ps[i].z)
				rect(px - 1, o[1], pz - 1, px + 1, o[1], pz + 1, B[ps[i].block])
			}
		})

		// 6d) 練習ミニゲームの専用エリア
		steps.push(function () {
			if (typeof Minigames !== "undefined") Minigames.buildAreas({ rect: rect, block1: block1, origin: o })
		})

		// 7) スコアボード枠（センター後方）
		steps.push(function () {
			buildScoreboard()
		})

		return steps
	}

	// ---------------- スコアボード ----------------
	const FONT = {
		B: ["110", "101", "110", "101", "110"],
		L: ["100", "100", "100", "100", "111"],
		O: ["111", "101", "101", "101", "111"],
		X: ["101", "101", "010", "101", "101"],
		D: ["110", "101", "101", "101", "110"],
		A: ["010", "101", "111", "101", "101"],
		S: ["111", "100", "111", "001", "111"],
		E: ["111", "100", "110", "100", "111"],
		" ": ["000", "000", "000", "000", "000"],
	}
	const BOARD_W = 65
	const BOARD_H = 31
	function boardZ() {
		return origin[2] + Math.round(F.FENCE_CENTER + F.SCOREBOARD_BACK)
	}
	function boardTopY() {
		return origin[1] + F.SCOREBOARD_BOTTOM + BOARD_H - 1
	}
	// 視点(ホーム)から見た 列c・行r → ワールド座標（ホームから見て左が +X）
	function boardXY(c, r) {
		return [origin[0] + 32 - c, boardTopY() - r]
	}
	function boardRect(c1, r1, c2, r2, block) {
		const p1 = boardXY(c1, r1)
		const p2 = boardXY(c2, r2)
		const z = boardZ()
		rect(p1[0], p1[1], z, p2[0], p2[1], z, block)
	}
	function drawText(text, c0, r0, block) {
		for (let i = 0; i < text.length; i++) {
			const g = FONT[text[i]] || FONT[" "]
			for (let r = 0; r < 5; r++) {
				for (let c = 0; c < 3; c++) {
					if (g[r][c] === "1") boardRect(c0 + i * 4 + c, r0 + r, c0 + i * 4 + c, r0 + r, block)
				}
			}
		}
	}
	const LAMPS = { B: { row: 10, n: 3 }, S: { row: 17, n: 2 }, O: { row: 24, n: 2 } }
	function buildScoreboard() {
		const z = boardZ()
		// 支柱
		for (let s = -1; s <= 1; s += 2) {
			const x = origin[0] + s * 20
			rect(x, origin[1] - 2, z + 1, x + s, origin[1] + F.SCOREBOARD_BOTTOM - 1, z + 2, B.BOARD_POST)
		}
		boardRect(0, 0, BOARD_W - 1, BOARD_H - 1, B.BOARD_FRAME)
		boardRect(1, 1, BOARD_W - 2, BOARD_H - 2, B.BOARD)
		const title = "BLOXD BASEBALL"
		drawText(title, Math.floor((BOARD_W - (title.length * 4 - 1)) / 2), 2, B.BOARD_TEXT)
		const keys = ["B", "S", "O"]
		for (let i = 0; i < keys.length; i++) {
			const L = LAMPS[keys[i]]
			drawText(keys[i], 12, L.row, B.BOARD_TEXT)
			for (let j = 0; j < L.n; j++) boardRect(18 + j * 5, L.row + 1, 20 + j * 5, L.row + 3, B.LAMP_OFF)
		}
	}
	// B/S/O ランプの点灯（カウント変化時のみ）
	function setLamps(b, s, o) {
		if (!origin || state !== "built") return
		const sig = b + "," + s + "," + o
		if (sig === lampCache) return
		const z = boardZ()
		const p = boardXY(18, LAMPS.B.row)
		if (!U.call("isBlockInLoadedChunk", [p[0], p[1], z], false)) return
		lampCache = sig
		const vals = { B: [b, B.LAMP_B], S: [s, B.LAMP_S], O: [o, B.LAMP_O] }
		for (const k in LAMPS) {
			const L = LAMPS[k]
			for (let j = 0; j < L.n; j++) {
				const p1 = boardXY(18 + j * 5, L.row + 1)
				const p2 = boardXY(20 + j * 5, L.row + 3)
				U.call("setBlockRect", [[p1[0], p1[1], z], [p2[0], p2[1], z], j < vals[k][0] ? vals[k][1] : B.LAMP_OFF])
			}
		}
	}

	// ---------------- メッシュ（ゾーン枠・ホームベース・投手板・CPU投手） ----------------
	function mkBox(w, h, d, center, diffuse, emissive, name) {
		const opts = { width: w, height: h, depth: d, diffuseColor: diffuse, meshOffset: [0, 0, 0], hideDist: 160 }
		if (emissive) opts.emissiveColor = emissive
		const id = U.call("attemptCreateMeshEntity", ["Box", opts, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, center[0], center[1] + CFG.MESH_Y_OFFSET, center[2]])
		meshIds.push(id)
		return id
	}
	// 軸に沿った細い棒（a→b）
	function bar(a, b, t, diffuse, emissive, flat) {
		const w = Math.max(Math.abs(b[0] - a[0]), t)
		const h = flat ? 0.01 : Math.max(Math.abs(b[1] - a[1]), t)
		const d = Math.max(Math.abs(b[2] - a[2]), t)
		return mkBox(w, h, d, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], diffuse, emissive)
	}
	function setupMeshes() {
		deleteMeshes()
		const z = zone()
		const D = CFG.ZONE.DEPTH / 2
		const T = CFG.ZONE.BAR
		const W = [255, 255, 255]
		const xs = [z.left, z.right]
		const ys = [z.bottom, z.top]
		const zs = [z.z - D, z.z + D]
		// 12本の辺
		for (let i = 0; i < 2; i++) {
			for (let j = 0; j < 2; j++) {
				bar([z.left, ys[i], zs[j]], [z.right, ys[i], zs[j]], T, W, W)
				bar([xs[i], z.bottom, zs[j]], [xs[i], z.top, zs[j]], T, W, W)
				bar([xs[i], ys[j], zs[0]], [xs[i], ys[j], zs[1]], T, W, W)
			}
		}
		if (CFG.ZONE.GRID) {
			const g = [150, 150, 150]
			const ge = [70, 70, 70]
			const w3 = CFG.ZONE.WIDTH / 3
			const h3 = (z.top - z.bottom) / 3
			for (let k = 1; k <= 2; k++) {
				bar([z.left + w3 * k, z.bottom, zs[1]], [z.left + w3 * k, z.top, zs[1]], T * 0.6, g, ge)
				bar([z.left, z.bottom + h3 * k, zs[1]], [z.right, z.bottom + h3 * k, zs[1]], T * 0.6, g, ge)
			}
		}
		// ホームベース（実寸 43.2cm。五角形 ≒ 長方形 + 45°回転した正方形）
		const g0 = gt()
		mkBox(0.432, 0.04, 0.216, [hx(), g0 + 0.02, hz() + 0.108], [245, 245, 245], [120, 120, 120])
		const tip = mkBox(0.305, 0.039, 0.305, [hx(), g0 + 0.02, hz()], [245, 245, 245], [120, 120, 120])
		// バッターボックス（実寸 1.22m x 1.83m、ホームベースから15cm）の白線
		for (let s = -1; s <= 1; s += 2) {
			const xa = hx() + s * 0.366,
				xb = hx() + s * 1.586
			const za = hz() - 0.915,
				zb = hz() + 0.915
			const LW = [235, 235, 235]
			bar([xa, g0 + 0.02, za], [xb, g0 + 0.02, za], 0.06, LW, LW, true)
			bar([xa, g0 + 0.02, zb], [xb, g0 + 0.02, zb], 0.06, LW, LW, true)
			bar([xa, g0 + 0.02, za], [xa, g0 + 0.02, zb], 0.06, LW, LW, true)
			bar([xb, g0 + 0.02, za], [xb, g0 + 0.02, zb], 0.06, LW, LW, true)
		}
		if (tip !== null) U.call("setEntityRotation", [tip, 0, Math.PI / 4, 0])
		// 投手板
		const m = moundTop()
		mkBox(0.8, 0.06, 0.2, [m[0], m[1] + 0.03, m[2]], [245, 245, 245], [120, 120, 120])
		// CPU 投手
		createNpc()
		meshesReady = true
	}
	function createNpc() {
		if (npcId !== null) {
			U.call("deleteEntity", [npcId])
			npcId = null
		}
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, "CPU投手"], null)
		if (id === null || id === undefined) return
		npcId = id
		placeNpc(false)
		U.call("setTargetedPlayerSettingForEveryone", [id, "lockHeadToBody", true, true])
	}
	// aside=true で人間投手のじゃまにならない場所へよける
	function placeNpc(aside) {
		if (npcId === null) return
		const m = moundTop()
		const p = aside ? [m[0] + 6, gt(), m[2] + 2] : [m[0], m[1], m[2] + 0.4]
		U.call("setPosition", [npcId, p[0], p[1], p[2]])
		U.call("setEntityRotation", [npcId, 0, Math.PI, 0]) // ホーム(-Z)を向く
	}
	function deleteMeshes() {
		for (let i = 0; i < meshIds.length; i++) U.call("deleteEntity", [meshIds[i]])
		meshIds = []
		if (npcId !== null) U.call("deleteEntity", [npcId])
		npcId = null
		meshesReady = false
	}

	// ---------------- 原点・保存 ----------------
	function originStr(o) {
		return o[0] + "," + o[1] + "," + o[2]
	}
	function loadOrigin() {
		if (CFG.FIELD.ORIGIN) return CFG.FIELD.ORIGIN.slice()
		const v = U.call("getLobbyDbValue", [F.DB_KEY_ORIGIN], null)
		if (typeof v === "string") {
			const p = v.split(",").map(Number)
			if (p.length === 3 && p.every(isFinite)) return p
		}
		return null
	}
	function setOrigin(o, forceRebuild) {
		const changed = !origin || originStr(o) !== originStr(origin)
		if (changed && meshesReady) deleteMeshes()
		origin = [Math.floor(o[0]), Math.floor(o[1]), Math.floor(o[2])]
		U.call("setLobbyDbValue", [F.DB_KEY_ORIGIN, originStr(origin)])
		const built = U.call("getLobbyDbValue", [F.DB_KEY_BUILT], null)
		chunkQ = {}
		opsTotal = 0
		opsDone = 0
		lampCache = ""
		if (!forceRebuild && built === originStr(origin)) {
			state = "built"
			plan = []
			planIdx = 0
		} else {
			state = "building"
			plan = buildPlan()
			planIdx = 0
			U.call("broadcastMessage", ["⚾ 球場を生成しています… (ホームベース: " + originStr(origin) + ")", { color: "#ffd84a" }])
		}
	}
	function init() {
		const o = loadOrigin()
		if (o) setOrigin(o, false)
	}
	// ORIGIN 未設定時：最初のプレイヤーの足元を使う
	function onPlayerJoin(playerId) {
		if (origin || originWaitStarted) return
		originWaitStarted = true
		U.after(F.AUTO_ORIGIN_DELAY_MS, function () {
			originWaitStarted = false
			if (origin) return
			const p = U.call("getPosition", [playerId], null)
			if (!p) return
			setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], false)
		})
	}

	// ---------------- tick ----------------
	function tick(t) {
		if (!origin) return
		let budget = F.BLOCKS_PER_TICK
		// プラン（重い計算）を少しずつ
		while (planIdx < plan.length && budget > 0) {
			plan[planIdx++]()
			budget -= 2500
			if (U.call("isNearInterrupt", [], false)) return
		}
		// 設置キュー
		if (state === "building") {
			for (const k in chunkQ) {
				const q = chunkQ[k]
				if (q.length === 0) {
					delete chunkQ[k]
					continue
				}
				if (!U.call("isBlockInLoadedChunk", [q[0].a[0], q[0].a[1], q[0].a[2]], false)) continue
				while (q.length > 0 && budget > 0) {
					const op = q.shift()
					const n = (op.b[0] - op.a[0] + 1) * (op.b[1] - op.a[1] + 1) * (op.b[2] - op.a[2] + 1)
					if (n === 1) U.call("setBlock", [op.a[0], op.a[1], op.a[2], op.block])
					else U.call("setBlockRect", [op.a, op.b, op.block])
					budget -= n
					opsDone++
				}
				if (q.length === 0) delete chunkQ[k]
				if (budget <= 0 || U.call("isNearInterrupt", [], false)) break
			}
			let remaining = false
			for (const k2 in chunkQ) {
				remaining = true
				break
			}
			if (!remaining && planIdx >= plan.length) {
				state = "built"
				U.call("setLobbyDbValue", [F.DB_KEY_BUILT, originStr(origin)])
				U.call("broadcastMessage", ["⚾ 球場が完成しました！ [B]キーで打席へ / [M]キーでマウンドへ", { color: "#7cff6b" }])
			} else if (t - lastAnnounce > 4000) {
				lastAnnounce = t
				const pct = opsTotal > 0 ? Math.floor((opsDone / opsTotal) * 100) : 0
				U.call("broadcastMessage", ["⚾ 球場生成中… " + pct + "%（遠くのチャンクはプレイヤーが近づくと生成されます）", { color: "#bbbbbb" }])
			}
		}
		// メッシュ（ホーム付近のチャンクがロードされたら）
		if (!meshesReady && U.call("isBlockInLoadedChunk", [origin[0], origin[1], origin[2]], false)) {
			if (CFG.BALL.STARTUP_SWEEP) Balls.sweepArea(bbox().min, bbox().max)
			setupMeshes()
		}
	}

	function progress() {
		if (state === "built") return 1
		return opsTotal > 0 ? opsDone / opsTotal : 0
	}

	return {
		init: init,
		tick: tick,
		onPlayerJoin: onPlayerJoin,
		setOrigin: setOrigin,
		getOrigin: function () {
			return origin
		},
		isReady: function () {
			return origin !== null && meshesReady
		},
		state: function () {
			return state
		},
		progress: progress,
		groundTop: gt,
		home: home,
		zone: zone,
		moundTop: moundTop,
		releasePoint: releasePoint,
		fenceDist: fenceDist,
		fenceTopY: fenceTopY,
		polarOf: polarOf,
		batterStand: batterStand,
		batterCamera: batterCamera,
		onDeck: onDeck,
		standsSpot: standsSpot,
		pads: pads,
		pitcherStand: pitcherStand,
		lobbySpot: lobbySpot,
		bbox: bbox,
		setLamps: setLamps,
		placeNpc: placeNpc,
		knownMeshIds: function () {
			return npcId !== null ? meshIds.concat([npcId]) : meshIds.slice()
		},
		resetMeshes: function () {
			deleteMeshes()
		},
	}
})()

// ===== src/03_ball.js =====
// =====================================================================
// 03_ball.js — ボール管理（生成・移動・軌跡・確実な消去）
//  - 生成した全ボールIDを registry で一元管理
//  - 捕球・着弾・ファウル・フェーズ5秒経過・生成から9秒 で必ず api.deleteEntity
//  - deleteEntity が失敗しても deleteMeshEntity → 次tickリトライ で取りこぼさない
//  - /clearballs で緊急全消去、起動時/全消去時に球場内の取り残しも掃除
// =====================================================================

const Balls = (function () {
	const reg = {} // id -> rec
	let retry = [] // 削除に失敗したID [{id, tries}]
	let created = 0
	let deleted = 0

	function aliveIds() {
		return Object.keys(reg)
	}
	function count() {
		return aliveIds().length
	}

	// 白く光る小さな Box メッシュを生成
	function spawn(pos, info) {
		// 上限を超えていたら古いものから消す
		const ids = aliveIds()
		if (ids.length >= CFG.BALL.MAX_ALIVE) {
			let oldest = null
			for (let i = 0; i < ids.length; i++) {
				if (!oldest || reg[ids[i]].bornAt < oldest.bornAt) oldest = reg[ids[i]]
			}
			if (oldest) destroy(oldest, "limit")
		}
		const s = CFG.BALL.SIZE
		const id = U.call(
			"attemptCreateMeshEntity",
			[
				"Box",
				{
					width: s,
					height: s,
					depth: s,
					diffuseColor: CFG.BALL.COLOR,
					emissiveColor: CFG.BALL.EMISSIVE,
					meshOffset: [0, 0, 0],
					hideDist: CFG.BALL.HIDE_DIST,
				},
				"",
			],
			null,
		)
		if (id === null || id === undefined) {
			U.warn("ball", "メッシュ生成に失敗（上限到達の可能性）")
			return null
		}
		const t = U.now()
		const rec = {
			id: id,
			bornAt: t,
			phase: "pitch",
			phaseAt: t,
			pos: pos.slice(),
			prev: pos.slice(),
			trailColor: (info && info.trailColor) || [255, 255, 255],
			update: null, // function(rec, now, dt)
			onDestroy: [],
			data: info || {},
		}
		reg[id] = rec
		created++
		move(rec, pos)
		return rec
	}

	function move(rec, p) {
		rec.prev = rec.pos
		rec.pos = p
		try {
			api.setPosition(rec.id, p[0], p[1] + CFG.MESH_Y_OFFSET, p[2])
		} catch (e) {
			U.warn("ball.setPosition", e)
		}
	}

	// 前tick位置→現在位置の細長い範囲にパーティクルを撒いて軌跡にする
	function trail(rec, color, count, life) {
		if (!CFG.BALL.TRAIL) return
		const a = rec.prev,
			b = rec.pos
		const c = color || rec.trailColor
		U.call("playParticleEffect", [
			{
				texture: "square_particle",
				minLifeTime: life || 0.22,
				maxLifeTime: (life || 0.22) * 1.4,
				minEmitPower: 0,
				maxEmitPower: 0.05,
				minSize: 0.07,
				maxSize: 0.12,
				manualEmitCount: count || CFG.BALL.TRAIL_COUNT,
				gravity: [0, 0, 0],
				colorGradients: [
					{ timeFraction: 0, minColor: [c[0], c[1], c[2], 1], maxColor: [c[0], c[1], c[2], 1] },
					{ timeFraction: 1, minColor: [c[0], c[1], c[2], 0], maxColor: [c[0], c[1], c[2], 0] },
				],
				velocityGradients: [{ timeFraction: 0, factor: 1, factor2: 1 }],
				blendMode: 1,
				dir1: [0, 0, 0],
				dir2: [0, 0, 0],
				pos1: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])],
				pos2: [Math.max(a[0], b[0]) + 0.01, Math.max(a[1], b[1]) + 0.01, Math.max(a[2], b[2]) + 0.01],
				hideDist: 120,
			},
		])
	}

	function setPhase(rec, phase) {
		rec.phase = phase
		rec.phaseAt = U.now()
	}

	function rawDelete(id) {
		let ok = false
		try {
			api.deleteEntity(id)
			ok = true
		} catch (e) {
			U.warn("deleteEntity", e)
		}
		if (!ok) {
			try {
				api.deleteMeshEntity(id)
				ok = true
			} catch (e2) {
				U.warn("deleteMeshEntity", e2)
			}
		}
		return ok
	}

	function destroy(recOrId, reason) {
		const rec = typeof recOrId === "object" ? recOrId : reg[recOrId]
		const id = rec ? rec.id : recOrId
		if (rec) {
			delete reg[id]
			for (let i = 0; i < rec.onDestroy.length; i++) {
				try {
					rec.onDestroy[i](rec, reason)
				} catch (e) {
					U.warn("ball.onDestroy", e)
				}
			}
			rec.onDestroy = []
			rec.phase = "dead"
		}
		if (!rawDelete(id)) retry.push({ id: id, tries: 0 })
		deleted++
		U.debug("ball " + id + " deleted (" + reason + ")")
	}

	function clearAll(reason) {
		const ids = aliveIds()
		for (let i = 0; i < ids.length; i++) destroy(reg[ids[i]], reason || "clearAll")
		return ids.length
	}

	// プレイヤー以外の取り残しエンティティを掃除（球場の既知メッシュは除外）
	function sweepArea(min, max) {
		const found = U.call("getEntitiesInRect", [min, max], []) || []
		const players = U.call("getPlayerIds", [], []) || []
		const keep = {}
		const known = typeof Field !== "undefined" ? Field.knownMeshIds() : []
		const extra = typeof Batting !== "undefined" ? Batting.knownMeshIds() : []
		const extra2 = typeof Pitching !== "undefined" ? Pitching.knownMeshIds() : []
		const extra3 = typeof Minigames !== "undefined" ? Minigames.knownMeshIds() : []
		const all = players.concat(known, extra, extra2, extra3, aliveIds())
		for (let i = 0; i < all.length; i++) keep[all[i]] = true
		let n = 0
		for (let i = 0; i < found.length; i++) {
			const id = found[i]
			if (keep[id]) continue
			const type = U.call("getEntityType", [id], "")
			if (type === "Player") continue
			if (rawDelete(id)) n++
		}
		return n
	}

	// 外部要因で消えたとき（onEntityDeleted）
	function forget(id) {
		const rec = reg[id]
		if (!rec) return
		delete reg[id]
		for (let i = 0; i < rec.onDestroy.length; i++) {
			try {
				rec.onDestroy[i](rec, "external")
			} catch (e) {}
		}
		rec.phase = "dead"
	}

	function tick(t, dt) {
		const ids = aliveIds()
		for (let i = 0; i < ids.length; i++) {
			const rec = reg[ids[i]]
			if (!rec) continue
			// 寿命チェック（フェーズ5秒・絶対9秒）
			if (t - rec.phaseAt > CFG.BALL.PHASE_MAX_MS || t - rec.bornAt > CFG.BALL.HARD_MAX_MS) {
				destroy(rec, "timeout")
				continue
			}
			if (rec.update) {
				try {
					rec.update(rec, t, dt)
				} catch (e) {
					U.warn("ball.update", e)
					destroy(rec, "error")
				}
			}
		}
		// 削除リトライ
		if (retry.length > 0) {
			const r = retry
			retry = []
			for (let i = 0; i < r.length; i++) {
				if (!rawDelete(r[i].id) && r[i].tries < 5) retry.push({ id: r[i].id, tries: r[i].tries + 1 })
			}
		}
	}

	function stats() {
		return { alive: count(), created: created, deleted: deleted, retry: retry.length }
	}

	return {
		spawn: spawn,
		move: move,
		trail: trail,
		setPhase: setPhase,
		destroy: destroy,
		clearAll: clearAll,
		sweepArea: sweepArea,
		forget: forget,
		tick: tick,
		count: count,
		stats: stats,
		get: function (id) {
			return reg[id] || null
		},
	}
})()

// ===== src/04_pitches.js =====
// =====================================================================
// 04_pitches.js — 20種類(+1)の変化球 ＆ オリジナル変化球 ＆ 軌道計算
//
// 軌道モデル（tau = 経過時間 / 到達時間 T、p = 進行度）:
//   p(tau)  = tau + decel * tau * (1 - tau)        … 減速(+)/ノビ(-) の時間ゆがみ
//   pos(p)  = Q0 + (Q1 - Q0) p                     … 直線（Q1 = 目標 - 変化量）
//           + Break * f(p)                          … 変化（キレ = 変化開始の遅さ）
//           + up * (g T^2 / 2) p (1 - p)            … 重力による山なり
//           + Wobble(p)                             … ナックルの不規則揺れ
//   f(p)    = 0 (p < s) / ((p - s)/(1 - s))^pow     … s = 変化開始タイミング
// p = 1 で必ず「目標 + 揺れ」に到達するので、ゾーンへ正確に届く。
//
// 持ち球は「方向」ごとに最大2球種（6方向 → 最大12球種）。オリジナルは元球種の方向を継ぐ。
// h: 横変化(ブロック)。+ = 利き腕と逆方向(スライダー方向)、- = 利き腕方向(シュート方向)
// v: 縦変化(ブロック)。+ = ホップ、- = 落ちる
// =====================================================================

const Pitches = (function () {
	const CAT = {
		fast: { label: "速球系", color: [170, 220, 255] },
		breaking: { label: "変化球", color: [255, 170, 60] },
		offspeed: { label: "緩急系", color: [120, 255, 140] },
		knuckle: { label: "魔球系", color: [210, 130, 255] },
		custom: { label: "オリジナル", color: [255, 110, 200] },
	}

	// prettier-ignore
	const LIST = [
		{ key: "straight", name: "ストレート",       speed: 148, h: 0.0,  v: 0.18,  s: 0.05, pow: 1.4, decel: 0.10,  cat: "fast" },
		{ key: "moving",   name: "ムービングファスト", speed: 145, h: 0.0,  v: -0.05, s: 0.70, pow: 2.0, decel: 0.10,  cat: "fast", moving: true },
		{ key: "twoseam",  name: "ツーシーム",       speed: 144, h: -0.32, v: -0.18, s: 0.55, pow: 2.0, decel: 0.10,  cat: "fast" },
		{ key: "cutter",   name: "カットボール",     speed: 140, h: 0.30,  v: -0.06, s: 0.72, pow: 2.2, decel: 0.10,  cat: "fast" },
		{ key: "slider",   name: "スライダー",       speed: 131, h: 0.78,  v: -0.25, s: 0.45, pow: 2.0, decel: 0.12,  cat: "breaking" },
		{ key: "hslider",  name: "高速スライダー",   speed: 139, h: 0.52,  v: -0.15, s: 0.66, pow: 2.2, decel: 0.10,  cat: "breaking" },
		{ key: "slurve",   name: "スラーブ",         speed: 122, h: 0.75,  v: -0.62, s: 0.40, pow: 1.9, decel: 0.13,  cat: "breaking" },
		{ key: "curve",    name: "カーブ",           speed: 112, h: 0.45,  v: -0.92, s: 0.30, pow: 1.8, decel: 0.14,  cat: "breaking" },
		{ key: "scurve",   name: "スローカーブ",     speed: 95,  h: 0.40,  v: -1.05, s: 0.22, pow: 1.7, decel: 0.15,  cat: "breaking" },
		{ key: "dcurve",   name: "ドロップカーブ",   speed: 108, h: 0.10,  v: -1.25, s: 0.35, pow: 1.9, decel: 0.14,  cat: "breaking" },
		{ key: "kcurve",   name: "ナックルカーブ",   speed: 125, h: 0.30,  v: -1.00, s: 0.55, pow: 2.2, decel: 0.12,  cat: "breaking" },
		{ key: "fork",     name: "フォーク",         speed: 132, h: 0.0,   v: -1.05, s: 0.60, pow: 2.3, decel: 0.14,  cat: "offspeed" },
		{ key: "sff",      name: "スプリット(SFF)",  speed: 140, h: -0.10, v: -0.70, s: 0.70, pow: 2.4, decel: 0.11,  cat: "offspeed" },
		{ key: "change",   name: "チェンジアップ",   speed: 120, h: -0.25, v: -0.45, s: 0.50, pow: 2.0, decel: 0.25,  cat: "offspeed" },
		{ key: "cchange",  name: "サークルチェンジ", speed: 118, h: -0.50, v: -0.55, s: 0.50, pow: 2.0, decel: 0.25,  cat: "offspeed" },
		{ key: "palm",     name: "パーム",           speed: 110, h: -0.05, v: -0.75, s: 0.45, pow: 1.9, decel: 0.30,  cat: "offspeed" },
		{ key: "knuckle",  name: "ナックル",         speed: 105, h: 0.0,   v: -0.30, s: 0.20, pow: 1.5, decel: 0.15,  cat: "knuckle", wob: 0.22 },
		{ key: "sinker",   name: "シンカー",         speed: 130, h: -0.65, v: -0.70, s: 0.50, pow: 2.0, decel: 0.12,  cat: "offspeed" },
		{ key: "shoot",    name: "シュート",         speed: 138, h: -0.58, v: -0.12, s: 0.55, pow: 2.0, decel: 0.10,  cat: "fast" },
		{ key: "gyro",     name: "ジャイロボール",   speed: 146, h: 0.05,  v: 0.06,  s: 0.80, pow: 2.0, decel: -0.08, cat: "knuckle" },
		{ key: "eephus",   name: "超スローボール",   speed: 70,  h: 0.0,   v: -0.30, s: 0.30, pow: 1.6, decel: 0.05,  cat: "knuckle", bonus: true },
	]
	// prettier-ignore
	const EN = {"straight": "Four-seam Fastball", "moving": "Moving Fastball", "twoseam": "Two-seam", "cutter": "Cutter", "slider": "Slider", "hslider": "Hard Slider", "slurve": "Slurve", "curve": "Curveball", "scurve": "Slow Curve", "dcurve": "Drop Curve", "kcurve": "Knuckle Curve", "fork": "Forkball", "sff": "Splitter (SFF)", "change": "Changeup", "cchange": "Circle Change", "palm": "Palmball", "knuckle": "Knuckleball", "sinker": "Sinker", "shoot": "Shuuto", "gyro": "Gyroball", "eephus": "Eephus (Super Slow)"}
	for (let i = 0; i < LIST.length; i++) LIST[i].en = EN[LIST[i].key] || LIST[i].name
	const BY_KEY = {}
	for (let i = 0; i < LIST.length; i++) BY_KEY[LIST[i].key] = LIST[i]

	function get(key) {
		return BY_KEY[key] || null
	}
	function presets() {
		return LIST
	}
	function color(def) {
		return (CAT[def.cat] || CAT.custom).color
	}
	function catLabel(def) {
		return (CAT[def.cat] || CAT.custom).label
	}

	// ---------------- 変化の方向（持ち球は 1方向あたり最大2球種 × 6方向 = 最大12球種） ----------------
	const DIRS = [
		{ key: "fast", name: "速球", en: "Fastball" },
		{ key: "slide", name: "スライダー方向", en: "Slider dir." },
		{ key: "curve", name: "カーブ方向", en: "Curve dir." },
		{ key: "fall", name: "フォーク方向", en: "Fork dir." },
		{ key: "sink", name: "シンカー方向", en: "Sinker dir." },
		{ key: "shoot", name: "シュート方向", en: "Shuuto dir." },
	]
	// prettier-ignore
	const DIR_OF = {
		straight: "fast", moving: "fast", gyro: "fast", eephus: "fast",
		cutter: "slide", slider: "slide", hslider: "slide",
		slurve: "curve", curve: "curve", scurve: "curve", dcurve: "curve", kcurve: "curve",
		fork: "fall", sff: "fall", change: "fall", palm: "fall", knuckle: "fall",
		cchange: "sink", sinker: "sink",
		twoseam: "shoot", shoot: "shoot",
	}
	for (let i = 0; i < LIST.length; i++) LIST[i].dir = DIR_OF[LIST[i].key] || "fast"
	function dirs() {
		return DIRS
	}
	function dirName(key, pid) {
		for (let i = 0; i < DIRS.length; i++) if (DIRS[i].key === key) return L(pid, DIRS[i].name, DIRS[i].en)
		return key
	}
	// 球種名（オリジナルは付けた名前のまま）
	function nameOf(def, pid) {
		if (!def) return "-"
		return def.cat === "custom" || !def.en ? def.name : L(pid, def.name, def.en)
	}

	// ---------------- オリジナル変化球 ----------------
	// 「元にする球種」をベースに 変化量Lv(1-7, 4=元と同じ) / キレ(1-10, 5=元と同じ) /
	// 重さ(0-10) / 揺れ(0-10) / 球速(60-165km/h) / 球種名 をカスタムする。
	const LV_MULT = [0, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.65]
	function sanitizeCustom(c) {
		c = c || {}
		const base = get(c.base) || LIST[0]
		const n = String(c.name ? c.name : base.name + "改").replace(/[\r\n]/g, " ").slice(0, 16)
		function num(v, d) {
			const x = Number(v)
			return isFinite(x) && v !== "" && v !== null && v !== undefined ? x : d
		}
		return {
			base: base.key,
			name: n.length > 0 ? n : base.name + "改",
			speed: Math.round(U.clamp(num(c.speed, base.speed), 60, 165)),
			lv: Math.round(U.clamp(num(c.lv, 4), 1, 7)),
			kire: Math.round(U.clamp(num(c.kire, 5), 1, 10)),
			weight: Math.round(U.clamp(num(c.weight, 0), 0, 10)),
			wobble: Math.round(U.clamp(num(c.wobble, 0), 0, 10)),
		}
	}
	function fromCustom(c, slot) {
		const s = sanitizeCustom(c)
		const b = get(s.base)
		const m = LV_MULT[s.lv]
		return {
			key: "custom" + (slot === undefined ? "" : slot),
			name: s.name,
			speed: s.speed,
			h: b.h * m,
			v: b.v * m - s.weight * 0.012,
			s: U.clamp(b.s + (s.kire - 5) * 0.05, 0, 0.85),
			pow: U.clamp((b.pow || 2) + (s.kire - 5) * 0.08, 1.1, 3),
			decel: b.decel,
			wob: Math.max(b.wob || 0, s.wobble * 0.03),
			moving: !!b.moving,
			weight: s.weight,
			cat: "custom",
			dir: b.dir,
			base: b.key,
			custom: s,
		}
	}
	// 作成コスト（コイン）：数値を盛るほど二次関数的に高くなる
	function customPrice(c) {
		const s = sanitizeCustom(c)
		const b = get(s.base)
		const over = Math.max(0, s.speed - b.speed)
		return Math.round(40 + over * 6 + Math.max(0, s.speed - 120) * 1 + Math.pow(Math.max(0, s.lv - 1), 2) * 15 + Math.pow(s.kire - 1, 2) * 5 + s.weight * s.weight * 6 + s.wobble * s.wobble * 5)
	}
	// 改造コスト：上乗せ分 + 手数料
	function modifyPrice(oldC, newC) {
		return Math.max(20, customPrice(newC) - customPrice(oldC) + 20)
	}
	function customFromPreset(def) {
		return sanitizeCustom({ base: def.key, name: def.name + "改", speed: def.speed })
	}
	function describeCustom(c, pid) {
		const s = sanitizeCustom(c)
		return L(pid, "元:", "Base: ") + nameOf(get(s.base), pid) + " " + s.speed + "km/h " + L(pid, "変化量Lv", "Break Lv") + s.lv + L(pid, " キレ", " Bite ") + s.kire + L(pid, " 重さ", " Weight ") + s.weight + L(pid, " 揺れ", " Wobble ") + s.wobble
	}

	// ---------------- 軌道 ----------------
	// opts: { release:[x,y,z], target:[x,y,z], hand:+1/-1 }
	function buildTrajectory(def, opts) {
		const hand = opts.hand || 1
		const kmh = Math.round(def.speed + U.rand(-1, 1) * CFG.PITCH.SPEED_JITTER)
		const T = Math.max(0.3, CFG.PITCH.TIME_K / kmh) // 秒
		let h = def.h,
			v = def.v
		if (def.moving) {
			h = U.rand(-0.28, 0.28)
			v = U.rand(-0.22, 0.06)
		}
		// 右投手のスライダー方向(グラブ側)は捕手から見て右 = -X
		const bs = CFG.PITCH.BREAK_SCALE
		const brk = [-h * hand * bs, v * bs, 0]
		const P0 = opts.release.slice()
		const P1 = opts.target.slice()
		const Q1 = U.sub(P1, brk)
		// ナックル系の揺れ（毎球ランダム）
		const wob = (def.wob || 0) * CFG.PITCH.BREAK_SCALE
		const w = wob > 0 ? { a: wob, f1: U.rand(1.1, 1.7), f2: U.rand(2.4, 3.4), p1: U.rand(0, 6.28), p2: U.rand(0, 6.28), p3: U.rand(0, 6.28), p4: U.rand(0, 6.28) } : null
		const traj = {
			def: def,
			kmh: kmh,
			T: T,
			Tms: T * 1000,
			P0: P0,
			Q1: Q1,
			brk: brk,
			s: U.clamp(def.s, 0, 0.92),
			pow: def.pow || 2,
			decel: U.clamp(def.decel || 0, -0.5, 0.5),
			arc: (CFG.PITCH.GRAVITY * T * T) / 2,
			w: w,
			hand: hand,
		}
		traj.dist = Math.abs(P0[2] - P1[2])
		traj.pEnd = 1 + CFG.PITCH.CATCH_BACK / Math.max(1, traj.dist)
		traj.arrive = pointAt(traj, 1)
		return traj
	}

	function breakF(traj, p) {
		if (p <= traj.s) return 0
		const u = (p - traj.s) / (1 - traj.s)
		return Math.pow(Math.min(u, 1), traj.pow)
	}
	function rawPoint(traj, p) {
		const P0 = traj.P0,
			Q1 = traj.Q1
		const f = breakF(traj, p)
		const arc = traj.arc * p * (1 - p)
		const out = [P0[0] + (Q1[0] - P0[0]) * p + traj.brk[0] * f, P0[1] + (Q1[1] - P0[1]) * p + traj.brk[1] * f + arc, P0[2] + (Q1[2] - P0[2]) * p]
		if (traj.w) {
			const w = traj.w
			const env = Math.min(1, p * 1.2)
			out[0] += w.a * env * (0.6 * Math.sin(6.283 * w.f1 * p + w.p1) + 0.4 * Math.sin(6.283 * w.f2 * p + w.p2))
			out[1] += w.a * 0.8 * env * (0.6 * Math.sin(6.283 * w.f1 * p + w.p3) + 0.4 * Math.sin(6.283 * w.f2 * p + w.p4))
		}
		return out
	}
	// p > 1（ホームベース通過後）は最後の向きのまま捕手まで直進
	function pointAt(traj, p) {
		if (p <= 1) return rawPoint(traj, p)
		const a = rawPoint(traj, 1)
		const b = rawPoint(traj, 0.99)
		const d = U.mul(U.sub(a, b), 100)
		return U.add(a, U.mul(d, p - 1))
	}
	// 経過時間(ms) → 進行度 p
	function progressAt(traj, elapsedMs) {
		const tau = elapsedMs / traj.Tms
		const d = traj.decel
		if (tau <= 1) return tau + d * tau * (1 - tau)
		return 1 + (tau - 1) * (1 - d)
	}
	// 進行度 p に到達する経過時間(ms)（p>1 用の逆算）
	function timeForProgress(traj, p) {
		if (p <= 1) return p * traj.Tms // 近似（p=1 で厳密）
		return traj.Tms * (1 + (p - 1) / (1 - traj.decel))
	}
	// その瞬間の速度ベクトル（ブロック/秒）
	function velocityAt(traj, elapsedMs) {
		const p1 = progressAt(traj, elapsedMs)
		const p2 = progressAt(traj, elapsedMs + 20)
		return U.mul(U.sub(pointAt(traj, p2), pointAt(traj, p1)), 50)
	}

	return {
		get: get,
		presets: presets,
		color: color,
		catLabel: catLabel,
		dirs: dirs,
		dirName: dirName,
		nameOf: nameOf,
		sanitizeCustom: sanitizeCustom,
		customPrice: customPrice,
		modifyPrice: modifyPrice,
		fromCustom: fromCustom,
		customFromPreset: customFromPreset,
		describeCustom: describeCustom,
		buildTrajectory: buildTrajectory,
		pointAt: pointAt,
		progressAt: progressAt,
		timeForProgress: timeForProgress,
		velocityAt: velocityAt,
	}
})()

// ===== src/05_pitching.js =====
// =====================================================================
// 05_pitching.js — 投球システム（CPU投手 / 人間投手）
//  - CPU投手: 打者がいて人間投手がいなければ、テンポよく自動で投げる
//  - 人間投手: マウンドで視点を動かすと狙い(赤マーカー・本人にだけ見える)が動き、
//              クリックで投球。← → で持ち球（最大12球種）から球種変更
//  - 投球中のボールは Pitching が動かし、打たれたら Batting に引き渡す
// =====================================================================

const Pitching = (function () {
	let live = null // 投球中のボール
	let windup = null // 投球モーション中
	let nextPitchAt = 0
	let human = null // 人間投手の playerId
	let aimId = null
	let aimPoint = null
	const sel = {} // pid -> レパートリー内の index
	const hands = {} // pid -> 1(右投げ) / -1(左投げ)

	function isIdle() {
		return live === null && windup === null && !Batting.hasActiveBall()
	}
	function scheduleNext(ms) {
		nextPitchAt = U.now() + ms
	}
	function getLive() {
		return live
	}
	// 打撃でボールを引き取る
	function takeLive() {
		const l = live
		live = null
		return l
	}

	// ---------------- 球種の選択 ----------------
	// 人間投手が投げられるのは「試合用の持ち球（ロードアウト）」だけ
	function repertoire(pid) {
		const list = Profile.loadoutDefs(pid)
		return list.length > 0 ? list : [Pitches.get("straight")]
	}
	function currentPitch(pid) {
		const rep = repertoire(pid)
		const i = ((sel[pid] || 0) % rep.length + rep.length) % rep.length
		return rep[i]
	}
	function cycle(pid, dir) {
		const rep = repertoire(pid)
		sel[pid] = (((sel[pid] || 0) + dir) % rep.length + rep.length) % rep.length
		U.call("playSound", [pid, CFG.SOUNDS.UI[0], CFG.SOUNDS.UI[1], CFG.SOUNDS.UI[2]])
		UI.refreshPitcherHud(pid)
	}
	function selectByKey(pid, key) {
		const rep = repertoire(pid)
		for (let i = 0; i < rep.length; i++) {
			if (rep[i].key === key) {
				sel[pid] = i
				UI.refreshPitcherHud(pid)
				return true
			}
		}
		return false
	}
	function hand(pid) {
		return hands[pid] || 1
	}
	function toggleHand(pid) {
		hands[pid] = -hand(pid)
		return hands[pid]
	}

	function cpuChoose(batterId) {
		const mode = Game.cpuMode(batterId)
		if (mode.indexOf("p:") === 0) {
			const d = Pitches.get(mode.slice(2))
			if (d) return d
		}
		if (mode === "hrderby") return Pitches.get(Math.random() < 0.7 ? "straight" : U.pick(["twoseam", "change", "slider"])) // ホームラン競争は打ちごろ
		if (mode === "draft") return UI.draftDef(batterId) // ラボの試作球（保存前に試せる）
		if (mode.indexOf("c:") === 0) {
			const d2 = Profile.customDef(batterId, Number(mode.slice(2)))
			if (d2) return d2
		}
		return U.pick(Pitches.presets())
	}

	// 狙うコース（ゾーン正規化座標 → ワールド）
	function chooseTarget(def, strikeRate) {
		const z = Field.zone()
		let u, w
		if (Math.random() < strikeRate) {
			u = U.rand(-0.85, 0.85)
			w = def.v < -0.5 ? U.rand(-0.95, 0.3) : U.rand(-0.85, 0.85)
		} else if (Math.random() < 0.5) {
			u = (Math.random() < 0.5 ? -1 : 1) * U.rand(1.15, 1.7)
			w = U.rand(-1, 1)
		} else {
			u = U.rand(-1, 1)
			w = (def.v < -0.5 ? -1 : Math.random() < 0.5 ? -1 : 1) * U.rand(1.12, 1.5)
		}
		return [z.cx + u * z.halfW, z.cy + w * z.halfH, z.z]
	}

	// ---------------- 投球 ----------------
	function startWindup(def, target, pitcherId, h, ms) {
		const t = U.now()
		windup = { def: def, target: target, pitcherId: pitcherId, hand: h, releaseAt: t + ms }
		const b = Game.batter()
		if (b) U.flash(b, "middleTextLower", pitcherId ? L(b, "投手 投球モーション…", "Pitcher winding up...") : L(b, "CPU 投球モーション…", "CPU winding up..."), ms)
	}

	function release() {
		const w = windup
		windup = null
		if (!Field.isReady()) return
		const rp = Field.releasePoint(w.hand)
		const traj = Pitches.buildTrajectory(w.def, { release: rp, target: w.target, hand: w.hand })
		const rec = Balls.spawn(rp, { trailColor: Pitches.color(w.def) })
		if (!rec) {
			scheduleNext(1000)
			return
		}
		const t = U.now()
		live = {
			rec: rec,
			traj: traj,
			def: w.def,
			releaseAt: t,
			arriveAt: t + traj.Tms,
			batterId: Game.batter(),
			pitcherId: w.pitcherId,
			swung: false,
			whiffText: null,
			resolved: false,
			caught: false,
		}
		rec.update = updateLive
		rec.onDestroy.push(onBallDestroyed)
		const S = CFG.SOUNDS.RELEASE
		U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: rp, maxHearDist: 60, refDistance: 8 }])
	}

	function lateGrace(batterId) {
		return Batting.latencyComp(batterId) + CFG.BAT.HIT_WINDOW_MS + 30
	}

	function updateLive(rec, t) {
		if (!live || live.rec !== rec || rec.phase !== "pitch") return
		const traj = live.traj
		let p = Pitches.progressAt(traj, t - live.releaseAt)
		if (p >= traj.pEnd) {
			p = traj.pEnd
			if (!live.caught) {
				live.caught = true
				const S = CFG.SOUNDS.CATCH
				U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: Field.home(), maxHearDist: 40, refDistance: 6 }])
			}
		}
		Balls.move(rec, Pitches.pointAt(traj, p))
		if (!live.caught) Balls.trail(rec)
		if (!live.resolved && t >= live.arriveAt + lateGrace(live.batterId)) resolveNoContact()
	}

	// バットに当たらなかった投球の判定（見逃し/ボール/空振り）
	function resolveNoContact() {
		const l = live
		l.resolved = true
		live = null
		const a = l.traj.arrive
		const z = Field.zone()
		const tol = CFG.ZONE.BALL_TOLERANCE + CFG.BALL.SIZE / 2
		const inZone = a[0] >= z.left - tol && a[0] <= z.right + tol && a[1] >= z.bottom - tol && a[1] <= z.top + tol
		const outcome = l.swung ? "swinging" : inZone ? "called" : "ball"
		const rec = l.rec
		U.after(120, function () {
			if (Balls.get(rec.id)) Balls.destroy(rec, "caught")
		})
		Game.onPitchResult(l, outcome, inZone)
	}

	function onBallDestroyed(rec, reason) {
		// 判定前に消された（/clearballs やタイムアウト）→ 投球を無効にして次へ
		if (live && live.rec === rec && !live.resolved) {
			live = null
			scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			U.debug("pitch cancelled: " + reason)
		}
	}

	// ---------------- 人間投手 ----------------
	function setHuman(pid) {
		human = pid
		if (sel[pid] === undefined) sel[pid] = 0
		Field.placeNpc(true)
		createAim(pid)
		scheduleNext(800)
	}
	function clearHuman() {
		human = null
		Field.placeNpc(false)
		if (aimId !== null) U.call("deleteEntity", [aimId])
		aimId = null
		aimPoint = null
		scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
	}
	function createAim(pid) {
		if (aimId !== null) U.call("deleteEntity", [aimId])
		aimId = U.call(
			"attemptCreateMeshEntity",
			["Box", { width: 0.16, height: 0.16, depth: 0.02, diffuseColor: [255, 40, 40], emissiveColor: [255, 40, 40], meshOffset: [0, 0, 0], hideDist: 80 }, ""],
			null,
		)
		if (aimId === null || aimId === undefined) {
			aimId = null
			return
		}
		// 狙いは投手本人にだけ見せる
		U.call("setTargetedPlayerSettingForEveryone", [aimId, "canSee", false, true])
		U.call("setOtherEntitySetting", [pid, aimId, "canSee", true])
	}
	function updateAim() {
		if (human === null || !Field.isReady()) return
		const f = U.call("getPlayerFacingInfo", [human], null)
		if (!f || !f.camPos || !f.dir) return
		const z = Field.zone()
		if (f.dir[2] > -0.05) return // ホームの方を向いていない
		const s = (z.z - f.camPos[2]) / f.dir[2]
		const x = U.clamp(f.camPos[0] + f.dir[0] * s, z.left - z.halfW * 0.9, z.right + z.halfW * 0.9)
		const y = U.clamp(f.camPos[1] + f.dir[1] * s, z.bottom - z.halfH * 0.7, z.top + z.halfH * 0.7)
		aimPoint = [x, y, z.z]
		if (aimId !== null) U.call("setPosition", [aimId, x, y + CFG.MESH_Y_OFFSET, z.z + 0.5])
	}
	function humanThrow(pid) {
		if (pid !== human) return
		if (!isIdle() || U.now() < nextPitchAt) {
			U.flash(pid, "middleTextLower", L(pid, "まだ投げられません（前の投球の判定中）", "Not yet - previous pitch in play"), 700)
			return
		}
		if (!aimPoint) updateAim()
		if (!aimPoint) {
			U.flash(pid, "middleTextLower", L(pid, "ホームベースの方を向いて狙いを定めてください", "Face home plate to aim"), 1200)
			return
		}
		const def = currentPitch(pid)
		const sc = CFG.PITCH.CONTROL_SCATTER * Profile.condMult(pid, "CONTROL_MULT")
		const target = [aimPoint[0] + U.rand(-sc, sc), aimPoint[1] + U.rand(-sc, sc), aimPoint[2]]
		startWindup(def, target, pid, hand(pid), CFG.PITCH.HUMAN_WINDUP_MS)
	}
	function enforcePitcherSpot() {
		if (human === null) return
		const p = U.call("getPosition", [human], null)
		const s = Field.pitcherStand()
		if (p && U.dist(p, s) > 1.2) U.call("setPosition", [human, s[0], s[1], s[2]])
	}

	// ---------------- tick ----------------
	function tick(t) {
		if (windup && t >= windup.releaseAt) release()
		updateAim()
		enforcePitcherSpot()
		const b = Game.batter()
		if (human === null && b !== null && Field.isReady() && isIdle() && t >= nextPitchAt) {
			const def = cpuChoose(b)
			startWindup(def, chooseTarget(def, Game.cpuStrikeRate(b)), null, 1, CFG.PITCH.WINDUP_MS)
		}
	}

	// 打者が抜けた等で投球を打ち切る
	function abort() {
		windup = null
		if (live) {
			const rec = live.rec
			live = null
			if (Balls.get(rec.id)) Balls.destroy(rec, "abort")
		}
	}

	return {
		tick: tick,
		getLive: getLive,
		takeLive: takeLive,
		isIdle: isIdle,
		scheduleNext: scheduleNext,
		repertoire: repertoire,
		currentPitch: currentPitch,
		cycle: cycle,
		selectByKey: selectByKey,
		hand: hand,
		toggleHand: toggleHand,
		setHuman: setHuman,
		clearHuman: clearHuman,
		human: function () {
			return human
		},
		humanThrow: humanThrow,
		abort: abort,
		knownMeshIds: function () {
			return aimId !== null ? [aimId] : []
		},
	}
})()

// ===== src/06_batting.js =====
// =====================================================================
// 06_batting.js — 打撃システム（パワプロ風視点・3Dミートカーソル）
//  - 打者はバッターボックスの中に立ち、カメラは打者の斜め後ろ上に固定（パワプロ視点）
//  - 打球は実際の重力 9.8m/s² ＋ 空気抵抗で飛ぶ（実寸の球場で 120m 級のホームラン）
//  - 視点(マウス)を動かすと、ゾーン面上の 3D ミートカーソルが追従
//  - 左クリック=ミート打ち / 右クリック=強振(カーソル小・飛距離UP) / Space=スイング
//  - タイミング: 早い=引っ張り / ジャスト=センター / 遅い=流し
//  - カーソル位置: 芯=ホームラン級, カーソルがボールより上=ゴロ, 下=フライ
// =====================================================================

const Batting = (function () {
	const C = CFG.BAT
	let batter = null
	let cursorIds = [] // [outer x4, inner x4, core]
	let cursor = null // {x, y, z}
	let lastCursorSig = ""
	let lastSwingAt = 0
	let active = null // 打球
	let camFor = null // 中継カメラを使っているプレイヤー
	const hands = {} // pid -> "R" | "L"
	const timingOffset = {} // pid -> ms

	function hasActiveBall() {
		return active !== null
	}
	function latencyComp(pid) {
		return C.LATENCY_COMP_MS + (pid && timingOffset[pid] ? timingOffset[pid] : 0)
	}
	function adjustTiming(pid, delta) {
		timingOffset[pid] = U.clamp((timingOffset[pid] || 0) + delta, -200, 300)
		return latencyComp(pid)
	}
	function hand(pid) {
		return hands[pid] || "R"
	}
	function toggleHand(pid) {
		hands[pid] = hand(pid) === "R" ? "L" : "R"
		if (batter === pid) setupView(pid)
		return hands[pid]
	}

	// ---------------- カーソル ----------------
	function mk(w, h, d, col) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: col, meshOffset: [0, 0, 0], hideDist: 60 }, ""], null)
		return id === undefined ? null : id
	}
	function createCursor() {
		deleteCursor()
		const T = 0.025
		const W = C.CURSOR_W,
			H = C.CURSOR_H
		const k = C.POWER_CURSOR_SCALE
		const Y = [255, 225, 40],
			O = [255, 120, 30]
		cursorIds = [mk(W, T, T, Y), mk(W, T, T, Y), mk(T, H, T, Y), mk(T, H, T, Y), mk(W * k, T * 0.7, T, O), mk(W * k, T * 0.7, T, O), mk(T * 0.7, H * k, T, O), mk(T * 0.7, H * k, T, O), mk(0.07, 0.07, 0.03, [255, 60, 60])]
		lastCursorSig = ""
	}
	function deleteCursor() {
		for (let i = 0; i < cursorIds.length; i++) if (cursorIds[i] !== null) U.call("deleteEntity", [cursorIds[i]])
		cursorIds = []
		cursor = null
	}
	function placeCursor(x, y, z) {
		cursor = { x: x, y: y, z: z }
		const sig = Math.round(x * 200) + "," + Math.round(y * 200)
		if (sig === lastCursorSig) return
		lastCursorSig = sig
		const W = C.CURSOR_W / 2,
			H = C.CURSOR_H / 2
		const k = C.POWER_CURSOR_SCALE
		const off = [
			[0, H],
			[0, -H],
			[-W, 0],
			[W, 0],
			[0, H * k],
			[0, -H * k],
			[-W * k, 0],
			[W * k, 0],
			[0, 0],
		]
		for (let i = 0; i < cursorIds.length; i++) {
			if (cursorIds[i] === null) continue
			try {
				api.setPosition(cursorIds[i], x + off[i][0], y + off[i][1] + CFG.MESH_Y_OFFSET, z - 0.02)
			} catch (e) {
				U.warn("cursor", e)
			}
		}
	}
	function updateCursor() {
		if (batter === null || !Field.isReady()) return
		const f = U.call("getPlayerFacingInfo", [batter], null)
		if (!f || !f.camPos || !f.dir) return
		const z = Field.zone()
		if (f.dir[2] < 0.05) return // 投手の方を向いていない
		const s = (z.z - f.camPos[2]) / f.dir[2]
		const m = 0.35
		const x = U.clamp(f.camPos[0] + f.dir[0] * s, z.left - m, z.right + m)
		const y = U.clamp(f.camPos[1] + f.dir[1] * s, z.bottom - m, z.top + m)
		placeCursor(x, y, z.z)
	}

	// ---------------- 打席の出入り ----------------
	function side(pid) {
		return hand(pid) === "R" ? 1 : -1
	}
	function standPos(pid) {
		if (C.CAMERA === "firstPerson") return [Field.home()[0], Field.groundTop(), Field.home()[2] - C.CAM_BACK - 0.5]
		return Field.batterStand(side(pid))
	}
	function setupView(pid) {
		const s = standPos(pid)
		U.call("setPosition", [pid, s[0], s[1], s[2]])
		const z = Field.zone()
		if (C.CAMERA === "fixed") {
			const hm = Field.home()
			U.call("setClientOption", [
				pid,
				"gameCamera",
				{
					mode: "fixed",
					position: Field.batterCamera(side(pid)),
					lookAt: [hm[0], hm[1] + 0.55, hm[2] + 5],
					fov: C.CAM_FOV,
					playerLook: { maxYaw: C.CAM_LOOK_YAW, maxPitch: C.CAM_LOOK_PITCH },
					playerFacing: "camera",
					blendInMs: 300,
				},
			])
		} else {
			U.call("setCameraDirection", [pid, [0, z.cy - (s[1] + 1.6), z.z - s[2]]])
		}
	}
	function enter(pid) {
		batter = pid
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false, crosshairText: "" }])
		setupView(pid)
		createCursor()
		updateCursor()
	}
	function exit(pid) {
		if (batter !== pid) return
		batter = null
		deleteCursor()
		camFor = pid
		resetCamera(pid)
		U.call("setClientOptionToDefault", [pid, "speedMultiplier"])
		U.call("setClientOptionToDefault", [pid, "jumpAmount"])
		U.call("setClientOptionToDefault", [pid, "canChange"])
		U.call("setClientOption", [pid, "crosshairText", ""])
	}
	function enforceStand() {
		if (batter === null) return
		const p = U.call("getPosition", [batter], null)
		const s = standPos(batter)
		if (p && U.dist(p, s) > 0.6) U.call("setPosition", [batter, s[0], s[1], s[2]])
	}

	// ---------------- スイング ----------------
	function swing(pid, power) {
		if (pid !== batter) return
		const t = U.now()
		if (t - lastSwingAt < 350) return
		lastSwingAt = t
		const S = CFG.SOUNDS.SWING
		U.call("playSound", [pid, S[0], S[1], power ? S[2] * 0.85 : S[2]])
		const live = Pitching.getLive()
		if (!live || live.swung || live.resolved || live.batterId !== pid) return
		live.swung = true
		if (!cursor) updateCursor()
		const e = t - latencyComp(pid) - live.arriveAt // + 遅い / - 早い
		const timingText = e < -C.JUST_MS ? (e < -C.HIT_WINDOW_MS ? L(pid, "早すぎ！", "Way early!") : L(pid, "早い", "Early")) : e > C.JUST_MS ? (e > C.HIT_WINDOW_MS ? L(pid, "遅すぎ！", "Way late!") : L(pid, "遅い", "Late")) : L(pid, "ジャスト！", "Perfect!")
		if (e < -C.EARLY_WHIFF_MS || Math.abs(e) > C.HIT_WINDOW_MS || !cursor) {
			U.flash(pid, "middleTextUpper", L(pid, "空振り！", "Swing and a miss!"), 900)
			U.flash(pid, "middleTextLower", L(pid, "タイミング: ", "Timing: ") + timingText, 1100)
			return
		}
		const a = live.traj.arrive
		const k = power ? C.POWER_CURSOR_SCALE : 1
		const hw = (C.CURSOR_W / 2) * k + CFG.BALL.SIZE * 0.3
		const hh = (C.CURSOR_H / 2) * k + CFG.BALL.SIZE * 0.3
		const dxn = (a[0] - cursor.x) / hw
		const dyn = (a[1] - cursor.y) / hh // + = ボールがカーソルより上（カーソルが下）→ フライ
		if (Math.abs(dxn) > 1 || Math.abs(dyn) > 1) {
			U.flash(pid, "middleTextUpper", L(pid, "空振り！", "Swing and a miss!"), 900)
			U.flash(pid, "middleTextLower", L(pid, "カーソルがボールから外れています（", "Cursor missed the ball (") + timingText + L(pid, "）", ")"), 1100)
			return
		}
		const r = Math.sqrt(dxn * dxn + dyn * dyn)
		const core = r <= C.CORE_R && Math.abs(e) <= C.JUST_MS * 1.5
		launch(Pitching.takeLive(), { e: e, dxn: dxn, dyn: dyn, r: r, core: core, power: power, timingText: timingText })
	}

	// ---------------- 打球 ----------------
	function launch(live, h) {
		if (!live) return
		const rec = live.rec
		const pid = live.batterId
		const def = live.def
		Balls.setPhase(rec, "batted")
		// 当たった位置（早いほど前でとらえる）
		const a = live.traj.arrive.slice()
		const ballSpeed = live.traj.dist / live.traj.T
		if (h.e < 0) a[2] += Math.min(1.2, (-h.e / 1000) * ballSpeed)
		const q = 1 - Math.pow(U.clamp(h.r / 1.3, 0, 1), 1.5) // 芯からのズレ → 当たりの質
		const timingQ = 1 - U.clamp((Math.abs(h.e) - C.JUST_MS) / (C.HIT_WINDOW_MS - C.JUST_MS), 0, 1)
		let v = (C.EXIT_MIN + C.EXIT_RANGE * q) * (0.8 + 0.2 * timingQ)
		v *= 0.9 + 0.1 * (live.traj.kmh / 145)
		if (h.power) v *= C.POWER_BONUS
		if (h.core) v *= C.CORE_BONUS
		if (def.weight) v *= 1 - def.weight * 0.025 // 重い球は飛ばない
		v *= Profile.condMult(pid, "BAT_MULT") // 調子
		let la = 20 + 40 * h.dyn + U.rand(-4, 4)
		if (h.core) la = U.rand(23, 33)
		la = U.clamp(la, -20, 75)
		const sign = hand(pid) === "R" ? 1 : -1 // 右打者の引っ張り = レフト(+X)
		let spray = sign * (-h.e / C.HIT_WINDOW_MS) * C.SPRAY_MAX_DEG + h.dxn * -6 * sign + U.rand(-4, 4)
		let tip = false
		if (q < 0.12 && Math.random() < 0.5) tip = true // ファウルチップ
		if (tip) {
			spray = 180 + U.rand(-25, 25)
			la = U.rand(5, 40)
			v *= 0.5
		}
		const lr = U.deg2rad(la),
			sr = U.deg2rad(spray)
		const vh = v * Math.cos(lr)
		const vel = [vh * Math.sin(sr), v * Math.sin(lr), vh * Math.cos(sr)]
		active = {
			rec: rec,
			pid: pid,
			pitcherId: live.pitcherId,
			def: def,
			kmh: live.traj.kmh,
			vel: vel,
			v: v,
			launch: la,
			spray: spray,
			core: h.core,
			launchAt: U.now(),
			landed: false,
			passedFence: false,
			result: null,
			bounces: 0,
			killAt: 0,
		}
		Balls.move(rec, a)
		rec.update = battedUpdate
		rec.onDestroy.push(function () {
			if (active && active.rec === rec) {
				const pidCam = camFor
				active = null
				if (pidCam) resetCamera(pidCam)
			}
		})
		// 打球音（カキーン）
		const HS = CFG.SOUNDS.HIT,
			HR = CFG.SOUNDS.HIT_RING
		const pos = { playerIdOrPos: a, maxHearDist: 80, refDistance: 12 }
		U.call("broadcastSound", [HS[0], HS[1], HS[2] * (h.core ? 1.1 : 1), pos])
		if (q > 0.45) U.call("broadcastSound", [HR[0], HR[1] * q, HR[2], pos])
		if (h.core) U.call("shakePlayerCamera", [pid, 0.25, 180])
		U.flash(pid, "middleTextLower", (h.core ? L(pid, "芯でとらえた！ ", "Sweet spot! ") : "") + L(pid, "打球速度 ", "Exit velo ") + Math.round(v * 3.6) + "km/h  " + h.timingText + (h.power ? L(pid, "（強振）", " (power)") : ""), 1400)
		if (C.HIT_CAMERA && v >= C.HIT_CAMERA_MIN_SPEED && la > 5 && !tip) startCamera(pid, rec.id)
		if (tip) finish({ kind: "foul", label: L(pid, "ファウルチップ", "Foul tip") })
	}

	function startCamera(pid, ballId) {
		const hm = Field.home()
		U.call("setClientOption", [pid, "gameCamera", { mode: "fixed", position: [hm[0], hm[1] + 7, hm[2] - 8], lookAt: ballId, blendInMs: 200 }])
		camFor = pid
	}
	function resetCamera(pid) {
		if (camFor !== pid) return
		camFor = null
		if (batter === pid && C.CAMERA === "fixed") setupView(pid) // 打者視点に戻す
		else U.call("setClientOption", [pid, "gameCamera", { mode: "default", blendInMs: 250 }])
	}

	function battedUpdate(rec, t, dt) {
		const s = active
		if (!s || s.rec !== rec) return
		const sec = Math.min(dt, 100) / 1000
		stepPhysics(s.vel, sec)
		const p = U.add(rec.pos, U.mul(s.vel, sec))
		const gt = Field.groundTop()
		const r = CFG.BALL.SIZE / 2
		const pol = Field.polarOf(p)
		// フェンス
		if (!s.passedFence && Math.abs(pol.th) <= 45.4 && pol.r >= Field.fenceDist(pol.th) - 0.3) {
			if (p[1] > Field.fenceTopY() + 0.1) {
				s.passedFence = true
				if (!s.result) homeRun(p, s)
			} else {
				if (!s.landed) {
					s.landed = true
					finish({ kind: "double", label: L(s.pid, "フェンス直撃！ツーベース！", "Off the wall! Double!"), bases: 2, distM: Math.round(pol.r * CFG.METERS_PER_BLOCK) })
				}
				// フェンスで跳ね返る
				s.vel[0] *= -0.3
				s.vel[2] *= -0.3
				p[0] = rec.pos[0]
				p[2] = rec.pos[2]
			}
		}
		// 地面
		if (p[1] <= gt + r && !s.passedFence) {
			p[1] = gt + r
			if (!s.landed) {
				s.landed = true
				finish(judgeLanding(p, s, t))
			}
			s.bounces++
			s.vel[1] = Math.abs(s.vel[1]) * C.BOUNCE
			s.vel[0] *= C.ROLL_FRICTION
			s.vel[2] *= C.ROLL_FRICTION
			if (s.bounces >= 3 || U.len(s.vel) < 2) {
				if (!s.killAt) s.killAt = t + 250
			}
		}
		// バックネットより後ろ / 場外へ落下
		if (p[2] < Field.home()[2] + CFG.FIELD.BACKSTOP_Z || p[1] < gt - 6) {
			if (!s.result) finish({ kind: "foul", label: L(s.pid, "ファウル", "Foul ball") })
			Balls.destroy(rec, "out")
			return
		}
		Balls.move(rec, p)
		Balls.trail(rec, s.passedFence ? [255, 215, 0] : [255, 255, 255], 4, 0.35)
		// 結果が出たらテンポよく片付ける
		if (s.result && !s.killAt) s.killAt = s.result.kind === "hr" ? t + 2200 : t + 1000
		if (s.killAt && t >= s.killAt) Balls.destroy(rec, s.result && s.result.kind === "hr" ? "homerun" : "landed")
	}

	// 着弾点から簡易守備判定
	function fielderPos(f) {
		const a = U.deg2rad(f.angle)
		return [f.dist * Math.sin(a), f.dist * Math.cos(a)]
	}
	function fname(f, pid) {
		return L(pid, f.name, f.en)
	}
	function judgeLanding(p, s, t) {
		const pid = s.pid
		const HD = CFG.HIT_DIST
		const pol = Field.polarOf(p)
		const distM = Math.round(pol.r * CFG.METERS_PER_BLOCK)
		if (Math.abs(pol.th) > 45) return { kind: "foul", label: L(pid, "ファウル", "Foul ball"), distM: distM }
		const v = s.v
		const fs = CFG.FIELDERS
		if (s.launch < 10) {
			// ゴロ：打球の進路に内野手がいればアウト
			if (v < 20 && Math.random() < 0.8) return { kind: "out", label: L(pid, "ボテボテのゴロ…アウト", "Weak grounder... out"), distM: distM }
			const reach = CFG.GROUNDER_REACH[0] + CFG.GROUNDER_REACH[1] / Math.max(10, v)
			let best = null
			for (let i = 0; i < fs.length; i++) {
				if (!fs[i].infield) continue
				const d = Math.abs(s.spray - fs[i].angle)
				if (d > 60) continue
				const lateral = fs[i].dist * Math.sin(U.deg2rad(d))
				if (lateral <= reach && (!best || lateral < best.l)) best = { f: fs[i], l: lateral }
			}
			if (best) return { kind: "out", label: L(pid, best.f.name + "ゴロ アウト", "Grounder to " + best.f.en + ", out"), distM: distM }
			if (v > 42 && Math.abs(s.spray) > 37) return { kind: "double", label: L(pid, "線際を破るツーベース！", "Down the line! Double!"), bases: 2, distM: distM }
			return { kind: "single", label: L(pid, "ゴロで抜けた！ヒット！", "Ground ball through! Single!"), bases: 1, distM: distM }
		}
		// フライ・ライナー：落下点に間に合う野手がいればアウト
		const hang = (t - s.launchAt) / 1000
		const lx = p[0] - Field.home()[0],
			lz = p[2] - Field.home()[2]
		let best = null
		for (let i = 0; i < fs.length; i++) {
			const fp = fielderPos(fs[i])
			const d = Math.sqrt((fp[0] - lx) * (fp[0] - lx) + (fp[1] - lz) * (fp[1] - lz))
			const margin = d - (CFG.FIELDER_REACH + CFG.FIELDER_SPEED * Math.max(0, hang - CFG.FIELDER_REACT))
			if (!best || margin < best.m) best = { f: fs[i], m: margin }
		}
		if (best && best.m <= 0) {
			const kj = s.launch > 50 ? "ポップフライ" : s.launch > 22 ? "フライ" : "ライナー"
			const ke = s.launch > 50 ? "Pop-up" : s.launch > 22 ? "Fly ball" : "Line drive"
			return { kind: "out", label: L(pid, best.f.name + "への" + kj + " アウト", ke + " to " + best.f.en + ", out"), distM: distM }
		}
		if (pol.r < HD.BLOOP) return { kind: "single", label: L(pid, "ポテンヒット！", "Bloop single!"), bases: 1, distM: distM }
		if (pol.r > HD.TRIPLE && Math.abs(pol.th) > 15) return { kind: "triple", label: L(pid, "スリーベースヒット！！", "Triple!!"), bases: 3, distM: distM }
		if (pol.r >= HD.DOUBLE || (best && best.m > HD.GAP)) return { kind: "double", label: L(pid, "ツーベースヒット！", "Double!"), bases: 2, distM: distM }
		return { kind: "single", label: L(pid, "クリーンヒット！", "Clean single!"), bases: 1, distM: distM }
	}

	// 重力 + 空気抵抗（加速度 = -k|v|v）
	function stepPhysics(vel, sec) {
		const sp = U.len(vel)
		const k = C.DRAG * sp
		vel[0] -= vel[0] * k * sec
		vel[1] -= (vel[1] * k + C.GRAVITY) * sec
		vel[2] -= vel[2] * k * sec
	}
	// 着地点（地面の高さ）まで数値シミュレーションして飛距離を出す
	function projectLanding(p, vel) {
		const q = p.slice(),
			v = vel.slice()
		const gt = Field.groundTop()
		for (let i = 0; i < 600 && q[1] > gt; i++) {
			stepPhysics(v, 0.02)
			q[0] += v[0] * 0.02
			q[1] += v[1] * 0.02
			q[2] += v[2] * 0.02
		}
		return q
	}
	function homeRun(p, s) {
		const land = projectLanding(p, s.vel)
		const distM = Math.round(Field.polarOf(land).r * CFG.METERS_PER_BLOCK)
		const nearPole = Math.abs(Field.polarOf(p).th) > 43
		finish({ kind: "hr", label: nearPole ? L(s.pid, "ポール際！ホームラン！！", "Off the foul pole! HOME RUN!!") : L(s.pid, "ホームラン！！", "HOME RUN!!"), bases: 4, distM: distM, exitKmh: Math.round(s.v * 3.6) })
		celebrate(p, s.pid, distM)
	}

	// 花火＋飛距離表示＋爽快SE
	function celebrate(p, pid, distM) {
		const colors = ["red", "yellow", "lightBlue", "lime", "magenta", "orange", "white", "pink"]
		const hm = Field.home()
		const fz = Field.fenceDist(0)
		function burst(pos) {
			const c = U.pick(colors)
			U.call("playParticleEffect", [{ presetId: c + "FirecrackerLarge", pos1: pos, pos2: [pos[0] + 1, pos[1] + 1, pos[2] + 1] }])
		}
		const spots = [p, [hm[0] - 30, hm[1] + 22, hm[2] + fz * 0.7], [hm[0] + 30, hm[1] + 22, hm[2] + fz * 0.7], [hm[0], hm[1] + 28, hm[2] + fz * 0.9], [hm[0] - 12, hm[1] + 16, hm[2] + 25], [hm[0] + 12, hm[1] + 16, hm[2] + 25]]
		for (let i = 0; i < 9; i++) {
			const sp = spots[i % spots.length]
			U.after(i * 180, function () {
				burst([sp[0] + U.rand(-4, 4), sp[1] + U.rand(0, 6), sp[2] + U.rand(-4, 4)])
				const FW = CFG.SOUNDS.FIREWORK
				U.call("broadcastSound", [FW[0], FW[1], U.rand(0.9, 1.2), { playerIdOrPos: hm, maxHearDist: 150, refDistance: 40 }])
			})
		}
		const S = CFG.SOUNDS
		U.call("broadcastSound", [S.CHEER[0], S.CHEER[1], S.CHEER[2]])
		U.call("broadcastSound", [S.FANFARE[0], S.FANFARE[1], S.FANFARE[2]])
		U.call("playSound", [pid, S.LEVELUP[0], S.LEVELUP[1], S.LEVELUP[2]])
		U.call("shakePlayerCamera", [pid, 0.35, 400])
		U.call("sendFlyingMiddleMessage", [pid, L(pid, "飛距離 ", "Distance ") + distM + "m", 30, 2200])
	}

	function finish(res) {
		const s = active
		if (!s || s.result) return
		s.result = res
		Game.onBattedResult(s, res)
	}

	function tick() {
		if (batter === null) return
		enforceStand()
		updateCursor()
	}

	return {
		tick: tick,
		enter: enter,
		exit: exit,
		swing: swing,
		hasActiveBall: hasActiveBall,
		stepPhysics: stepPhysics,
		projectLanding: projectLanding,
		latencyComp: latencyComp,
		adjustTiming: adjustTiming,
		hand: hand,
		toggleHand: toggleHand,
		batter: function () {
			return batter
		},
		knownMeshIds: function () {
			return cursorIds.filter(function (x) {
				return x !== null
			})
		},
	}
})()

// ===== src/07_profile.js =====
// =====================================================================
// 07_profile.js — 成長要素（XP・コイン・球種の解放・持ち球・オリジナル変化球）
//  - 球種の解放には XP が必要。所持球種が増えるほど必要XPが増える:
//        必要XP = 50 + 30n + 6n^2   （n = 現在の所持球種数。オリジナル含む）
//  - 試合用の持ち球（ロードアウト）は 1方向あたり最大2球種・合計最大12球種
//  - オリジナル変化球は コインで作成/改造（数値を盛るほど高い → Pitches.customPrice）
//  - プレイヤーDBに JSON で保存（打撃成績も一緒に保存）
// =====================================================================

const Profile = (function () {
	const KEY = "bb_profile_v1"
	const MAX_PER_DIR = 2
	const MAX_LOADOUT = 12
	const START = { xp: 100, coin: 300, owned: ["straight", "slider", "fork"] }
	const P = {}

	function blank() {
		const slots = []
		for (let i = 0; i < CFG.CUSTOM_SLOTS; i++) slots.push(null)
		return {
			xp: START.xp,
			coin: START.coin,
			owned: START.owned.slice(),
			loadout: START.owned.slice(),
			customs: slots,
			stats: { ab: 0, h: 0, hr: 0, bb: 0, k: 0, best: 0, pk: 0, pout: 0 },
			lang: CFG.DEFAULT_LANG,
			cond: CFG.CONDITION.START, // 調子 1〜5
			streak: 0, // 連続成功
			hs: {}, // ミニゲームのハイスコア
		}
	}

	function load(pid) {
		const p = blank()
		const raw = U.call("getPlayerDbValue", [pid, KEY], null)
		if (typeof raw === "string" && raw.length > 0) {
			try {
				const d = JSON.parse(raw)
				if (isFinite(d.xp)) p.xp = Math.max(0, Math.floor(d.xp))
				if (isFinite(d.coin)) p.coin = Math.max(0, Math.floor(d.coin))
				if (Array.isArray(d.owned)) p.owned = d.owned.filter(function (k) {
					return Pitches.get(k) !== null
				})
				if (p.owned.indexOf("straight") === -1) p.owned.unshift("straight")
				if (Array.isArray(d.customs)) {
					for (let i = 0; i < CFG.CUSTOM_SLOTS; i++) p.customs[i] = d.customs[i] ? Pitches.sanitizeCustom(d.customs[i]) : null
				}
				if (Array.isArray(d.loadout)) p.loadout = d.loadout
				if (d.stats) for (const k in p.stats) if (isFinite(d.stats[k])) p.stats[k] = d.stats[k]
				if (d.lang === "ja" || d.lang === "en") p.lang = d.lang
				if (isFinite(d.cond)) p.cond = U.clamp(Math.round(d.cond), 1, 5)
				if (d.hs && typeof d.hs === "object") for (const k2 in d.hs) if (isFinite(d.hs[k2])) p.hs[k2] = d.hs[k2]
			} catch (e) {
				U.warn("profile.load", e)
			}
		}
		P[pid] = p
		p.loadout = validLoadout(pid, p.loadout)
		return p
	}
	function save(pid) {
		const p = P[pid]
		if (!p) return
		const d = { xp: p.xp, coin: p.coin, owned: p.owned, loadout: p.loadout, customs: p.customs, stats: p.stats, lang: p.lang, cond: p.cond, hs: p.hs }
		U.call("setPlayerDbValue", [pid, KEY, JSON.stringify(d)])
	}
	function get(pid) {
		return P[pid] || load(pid)
	}
	function forget(pid) {
		save(pid)
		delete P[pid]
	}

	// ---------------- 球種 ----------------
	function customDef(pid, slot) {
		const c = get(pid).customs[slot]
		return c ? Pitches.fromCustom(c, slot) : null
	}
	function customDefs(pid) {
		const out = []
		const cs = get(pid).customs
		for (let i = 0; i < cs.length; i++) if (cs[i]) out.push(Pitches.fromCustom(cs[i], i))
		return out
	}
	function defOf(pid, key) {
		if (key.indexOf("custom") === 0) return customDef(pid, Number(key.slice(6)))
		return Pitches.get(key)
	}
	function isOwned(pid, key) {
		if (key.indexOf("custom") === 0) return customDef(pid, Number(key.slice(6))) !== null
		return get(pid).owned.indexOf(key) !== -1
	}
	function ownedCount(pid) {
		const p = get(pid)
		let n = p.owned.length
		for (let i = 0; i < p.customs.length; i++) if (p.customs[i]) n++
		return n
	}
	function unlockCost(pid) {
		const n = ownedCount(pid)
		return 50 + 30 * n + 6 * n * n
	}
	function unlock(pid, key) {
		const p = get(pid)
		const d = Pitches.get(key)
		if (!d) return { ok: false, msg: L(pid, "その球種はありません", "No such pitch") }
		if (isOwned(pid, key)) return { ok: false, msg: Pitches.nameOf(d, pid) + L(pid, " は解放済みです", " is already unlocked") }
		const cost = unlockCost(pid)
		if (p.xp < cost) return { ok: false, msg: L(pid, "XPが足りません（必要 ", "Not enough XP (need ") + cost + " / " + p.xp + ")" }
		p.xp -= cost
		p.owned.push(key)
		// 空きがあれば自動で持ち球に入れる
		if (canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: Pitches.nameOf(d, pid) + L(pid, " を解放！（-", " unlocked! (-") + cost + L(pid, "XP）次の解放は ", "XP) Next unlock: ") + unlockCost(pid) + "XP" }
	}

	// ---------------- 持ち球（1方向2球種・合計12球種） ----------------
	function dirCount(pid, dir, loadout) {
		const lo = loadout || get(pid).loadout
		let n = 0
		for (let i = 0; i < lo.length; i++) {
			const d = defOf(pid, lo[i])
			if (d && d.dir === dir) n++
		}
		return n
	}
	function canEquip(pid, key) {
		const p = get(pid)
		const d = defOf(pid, key)
		if (!d) return { ok: false, msg: L(pid, "未所持の球種です", "You don't own that pitch") }
		if (p.loadout.indexOf(key) !== -1) return { ok: false, msg: L(pid, "装備済みです", "Already equipped") }
		if (p.loadout.length >= MAX_LOADOUT) return { ok: false, msg: L(pid, "持ち球は最大" + MAX_LOADOUT + "球種です", "Max " + MAX_LOADOUT + " pitches") }
		if (dirCount(pid, d.dir) >= MAX_PER_DIR) return { ok: false, msg: Pitches.dirName(d.dir, pid) + L(pid, "はすでに" + MAX_PER_DIR + "球種です（1方向最大" + MAX_PER_DIR + "）", " is full (max " + MAX_PER_DIR + " per direction)") }
		return { ok: true, msg: "" }
	}
	function validLoadout(pid, lo) {
		const out = []
		const per = {}
		for (let i = 0; i < lo.length && out.length < MAX_LOADOUT; i++) {
			const k = lo[i]
			if (typeof k !== "string" || out.indexOf(k) !== -1 || !isOwned(pid, k)) continue
			const d = defOf(pid, k)
			per[d.dir] = (per[d.dir] || 0) + 1
			if (per[d.dir] > MAX_PER_DIR) continue
			out.push(k)
		}
		return out
	}
	function toggleLoadout(pid, key) {
		const p = get(pid)
		const i = p.loadout.indexOf(key)
		if (i !== -1) {
			if (p.loadout.length <= 1) return { ok: false, msg: L(pid, "持ち球を0にはできません", "You need at least one pitch") }
			p.loadout.splice(i, 1)
			save(pid)
			return { ok: true, msg: Pitches.nameOf(defOf(pid, key), pid) + L(pid, " を外しました", " removed") }
		}
		const c = canEquip(pid, key)
		if (!c.ok) return c
		p.loadout.push(key)
		save(pid)
		return { ok: true, msg: Pitches.nameOf(defOf(pid, key), pid) + L(pid, " を持ち球に入れました（", " equipped (") + p.loadout.length + "/" + MAX_LOADOUT + L(pid, "）", ")") }
	}
	function loadoutDefs(pid) {
		const p = get(pid)
		const out = []
		for (let i = 0; i < p.loadout.length; i++) {
			const d = defOf(pid, p.loadout[i])
			if (d) out.push(d)
		}
		return out
	}

	// ---------------- オリジナル変化球（コイン） ----------------
	function priceFor(pid, slot, params) {
		const old = get(pid).customs[slot]
		return old ? Pitches.modifyPrice(old, params) : Pitches.customPrice(params)
	}
	function saveCustom(pid, slot, params) {
		const p = get(pid)
		if (!(slot >= 0 && slot < CFG.CUSTOM_SLOTS)) return { ok: false, msg: L(pid, "スロット番号が不正です", "Invalid slot") }
		const c = Pitches.sanitizeCustom(params)
		if (!isOwned(pid, c.base)) return { ok: false, msg: L(pid, "元にする球種（", "Base pitch (") + Pitches.nameOf(Pitches.get(c.base), pid) + L(pid, "）が未解放です", ") is locked") }
		const isNew = !p.customs[slot]
		const cost = priceFor(pid, slot, c)
		if (p.coin < cost) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + cost + " / " + p.coin + ")" }
		p.coin -= cost
		p.customs[slot] = c
		const key = "custom" + slot
		// 方向が変わった改造で枠超過しないよう持ち球を整理
		p.loadout = validLoadout(pid, p.loadout)
		if (isNew && canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: "「" + c.name + "」" + L(pid, isNew ? "を作成しました！" : "を改造しました！", isNew ? " created!" : " upgraded!") + " (-" + cost + L(pid, "コイン)", " coins)") }
	}
	function deleteCustom(pid, slot) {
		const p = get(pid)
		if (!p.customs[slot]) return { ok: false, msg: L(pid, "そのスロットは空です", "That slot is empty") }
		const name = p.customs[slot].name
		p.customs[slot] = null
		p.loadout = validLoadout(pid, p.loadout)
		save(pid)
		return { ok: true, msg: "「" + name + "」" + L(pid, "を削除しました", " deleted") }
	}

	// ---------------- 報酬 ----------------
	function reward(pid, xp, coin) {
		if (!pid || (!xp && !coin)) return
		const p = get(pid)
		p.xp += xp
		p.coin += coin
		save(pid)
		const parts = []
		if (xp) parts.push("+" + xp + " XP")
		if (coin) parts.push("+" + coin + L(pid, " コイン", " coins"))
		U.call("sendFlyingMiddleMessage", [pid, parts.join("  "), 60, 1300])
	}

	// ---------------- 調子（1〜5） ----------------
	function condMult(pid, table) {
		if (!pid) return 1
		const c = get(pid).cond || 3
		return CFG.CONDITION[table][c] || 1
	}
	function condName(pid) {
		const c = get(pid).cond || 3
		return L(pid, CFG.CONDITION.NAMES_JA[c], CFG.CONDITION.NAMES_EN[c])
	}
	// 成功/失敗で連続記録と調子を更新
	function onAttempt(pid, success) {
		const p = get(pid)
		if (success) {
			p.streak++
			if (p.streak % CFG.CONDITION.UP_STREAK === 0 && p.cond < 5) {
				p.cond++
				U.call("sendFlyingMiddleMessage", [pid, L(pid, "調子UP！ ", "Condition UP! ") + condName(pid), 40, 1500])
			}
		} else {
			if (p.streak >= CFG.CONDITION.UP_STREAK * 2 && p.cond > 1) p.cond--
			p.streak = 0
		}
		return p.streak
	}
	// ミニゲーム終了時の報酬：スコア × 係数 × 調子倍率。ハイスコア更新ボーナス付き
	function miniReward(pid, gameId, score, bonusMult) {
		const p = get(pid)
		const m = condMult(pid, "REWARD_MULT") * (bonusMult || 1)
		let coin = Math.round(score * CFG.MINI.REWARD_COIN * m)
		let xp = Math.round(score * CFG.MINI.REWARD_XP * m)
		const prev = p.hs[gameId] || 0
		const best = score > prev
		if (best) {
			p.hs[gameId] = score
			coin += 20
			xp += 30
		}
		p.coin += coin
		p.xp += xp
		save(pid)
		return { coin: coin, xp: xp, best: best, prev: prev, mult: m }
	}
	function stats(pid) {
		return get(pid).stats
	}

	return {
		get: get,
		load: load,
		save: save,
		forget: forget,
		customDef: customDef,
		customDefs: customDefs,
		defOf: defOf,
		isOwned: isOwned,
		ownedCount: ownedCount,
		unlockCost: unlockCost,
		unlock: unlock,
		dirCount: dirCount,
		canEquip: canEquip,
		toggleLoadout: toggleLoadout,
		loadoutDefs: loadoutDefs,
		priceFor: priceFor,
		saveCustom: saveCustom,
		deleteCustom: deleteCustom,
		reward: reward,
		condMult: condMult,
		condName: condName,
		onAttempt: onAttempt,
		miniReward: miniReward,
		setLang: function (pid, lang) {
			get(pid).lang = lang
			save(pid)
		},
		stats: stats,
		MAX_PER_DIR: MAX_PER_DIR,
		MAX_LOADOUT: MAX_LOADOUT,
	}
})()

// ===== src/08_game.js =====
// =====================================================================
// 08_game.js — 試合進行
//  - フリー打撃（/bat, 順番待ちあり）
//  - チーム戦（ロビーの赤/青パッドで参加）：打順・ネクストバッターズサークル・
//    走者と得点・3アウトで攻守交代（守備側の誰かが /pitch すれば人間投手）
//  - スタジアムを使う練習ミニゲーム（ホームラン競争・実践打撃）は field を占有する
// =====================================================================

const Game = (function () {
	let batterId = null
	let queue = [] // フリー打撃の順番待ち
	let count = { b: 0, s: 0, o: 0 }
	let inning = 1
	let top = true // 表(赤の攻撃) / 裏(青の攻撃)
	const teams = { red: [], blue: [] }
	const orderIdx = { red: 0, blue: 0 }
	const score = { red: 0, blue: 0 }
	let battingTeam = "red"
	let bases = [false, false, false]
	let practice = null // { pid, type } スタジアム練習中
	let onDeckPid = null
	const cpuModes = {}
	const strikeRates = {}

	function batter() {
		return batterId
	}
	function name(pid) {
		return U.call("getEntityName", [pid], "Player") || "Player"
	}
	function teamOf(pid) {
		if (teams.red.indexOf(pid) !== -1) return "red"
		if (teams.blue.indexOf(pid) !== -1) return "blue"
		return null
	}
	function teamName(team, pid) {
		return team === "red" ? L(pid, "赤チーム", "Red") : L(pid, "青チーム", "Blue")
	}
	function matchActive() {
		return teams.red.length + teams.blue.length > 0
	}
	function cpuMode(pid) {
		if (practice && practice.pid === pid && practice.cpuMode) return practice.cpuMode
		return cpuModes[pid] || "random"
	}
	function setCpuMode(pid, m) {
		cpuModes[pid] = m
	}
	function cpuStrikeRate(pid) {
		if (practice && practice.pid === pid && practice.strikeRate) return practice.strikeRate
		return strikeRates[pid] || CFG.PITCH.CPU_STRIKE_RATE
	}
	function setStrikeRate(pid, r) {
		strikeRates[pid] = r
	}
	function getCount() {
		return { b: count.b, s: count.s, o: count.o, inning: inning, top: top, bases: bases.slice(), score: { red: score.red, blue: score.blue }, battingTeam: battingTeam }
	}
	function queueOf() {
		return queue.slice()
	}
	function flashEach(option, ja, en, ms) {
		L_each(function (pid) {
			U.flash(pid, option, L(pid, ja, en), ms)
		})
	}
	function msgEach(ja, en, color) {
		L_each(function (pid) {
			U.call("sendMessage", [pid, L(pid, ja, en), { color: color || "#ffffff" }])
		})
	}
	function notReady(pid) {
		U.call("sendMessage", [pid, L(pid, "⚾ 球場の準備中です（生成 ", "⚾ The stadium is still being built (") + Math.floor(Field.progress() * 100) + "%)", { color: "#ffd84a" }])
	}

	// ---------------- 移動 ----------------
	function tp(pid, p) {
		if (p) U.call("setPosition", [pid, p[0], p[1], p[2]])
	}
	function teleportLobby(pid) {
		if (Field.getOrigin()) tp(pid, Field.lobbySpot())
	}
	function goStands(pid) {
		if (!Field.getOrigin()) return
		leaveRole(pid, true)
		tp(pid, Field.standsSpot(Math.random() < 0.5 ? 1 : -1))
		UI.setRole(pid, "none")
		U.call("sendMessage", [pid, L(pid, "🏟 観戦席へ移動しました。[N]メニューでロビーへ戻れます", "🏟 Moved to the stands. Press [N] for the menu."), { color: "#9fd3ff" }])
	}

	// ---------------- フリー打撃 ----------------
	function fieldFreeFor(pid) {
		if (practice && practice.pid !== pid) return false
		return true
	}
	function requestBat(pid) {
		if (!Field.isReady()) return notReady(pid)
		if (batterId === pid) return
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
		if (matchActive() || practice) {
			U.call("sendMessage", [pid, L(pid, "⚾ 試合/練習でスタジアム使用中です。チームに入るか、ミニゲームで遊んでね", "⚾ The stadium is in use (match/practice). Join a team or play a minigame."), { color: "#ff9f9f" }])
			return
		}
		if (Pitching.human() === pid) leaveRole(pid, true)
		if (batterId === null) startBatter(pid)
		else if (queue.indexOf(pid) === -1) {
			queue.push(pid)
			UI.setRole(pid, "queue")
			sendOnDeck()
			U.call("sendMessage", [pid, L(pid, "⚾ 打席待ちに並びました（", "⚾ You are in line (#") + queue.length + L(pid, "番目）", ")"), { color: "#9fd3ff" }])
		}
	}
	function startBatter(pid) {
		batterId = pid
		if (onDeckPid === pid) onDeckPid = null
		count.b = 0
		count.s = 0
		Batting.enter(pid)
		UI.setRole(pid, "batter")
		Pitching.scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
		L_each(function (p) {
			U.flash(p, "middleTextUpper", name(pid) + L(p, " が打席に入りました", " steps up to the plate"), 1500)
		})
		UI.showBatterHelp(pid)
		sendOnDeck()
		updateBoard()
	}
	function endBatter() {
		const pid = batterId
		if (pid === null) return
		batterId = null
		Pitching.abort()
		Batting.exit(pid)
		if (U.isPlayerOnline(pid)) {
			UI.setRole(pid, teamOf(pid) ? "team" : "none")
			if (teamOf(pid)) tp(pid, Field.onDeck(teamOf(pid) === "red" ? 1 : -1))
			else if (!practice) teleportLobby(pid)
		}
		updateBoard()
	}
	// 次の打者をネクストバッターズサークルへ
	function nextBatterCandidate() {
		if (matchActive()) {
			const list = teams[battingTeam]
			if (list.length === 0) return null
			return list[(orderIdx[battingTeam] + (batterId ? 1 : 0)) % list.length]
		}
		return queue.length > 0 ? queue[0] : null
	}
	function sendOnDeck() {
		const n = nextBatterCandidate()
		if (!n || n === batterId || n === onDeckPid) return
		onDeckPid = n
		const sideT = teamOf(n) === "blue" ? -1 : 1
		tp(n, Field.onDeck(sideT))
		U.flash(n, "middleTextUpper", L(n, "ネクストバッター！ サークルで準備", "On deck! Get ready in the circle"), 2000)
		U.call("sendMessage", [n, L(n, "🟡 次の打者です。ネクストバッターズサークルで待機中…", "🟡 You're on deck. Waiting in the on-deck circle..."), { color: "#ffd84a" }])
	}

	// ---------------- チーム戦 ----------------
	function joinTeam(pid, team) {
		if (!Field.isReady()) return notReady(pid)
		if (teamOf(pid) === team) return
		leaveRole(pid, true)
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
		const wasActive = matchActive()
		teams[team].push(pid)
		UI.setRole(pid, "team")
		msgEach("⚾ " + name(pid) + " が" + teamName(team, null) + "に参加！（赤" + teams.red.length + " vs 青" + teams.blue.length + "）", "⚾ " + name(pid) + " joined " + (team === "red" ? "Red" : "Blue") + " (Red " + teams.red.length + " vs Blue " + teams.blue.length + ")", team === "red" ? "#ff7b7b" : "#7bb8ff")
		if (!wasActive) {
			// 試合開始：フリー打撃・順番待ちを解散
			if (batterId && !teamOf(batterId)) endBatter()
			for (let i = 0; i < queue.length; i++) UI.setRole(queue[i], "none")
			queue = []
			resetMatch()
			flashEach("middleTextUpper", "プレイボール！", "Play ball!", 1800)
		}
		tp(pid, Field.onDeck(team === "red" ? 1 : -1))
		U.after(800, nextMatchBatter)
	}
	function resetMatch() {
		count = { b: 0, s: 0, o: 0 }
		inning = 1
		top = true
		score.red = 0
		score.blue = 0
		bases = [false, false, false]
		battingTeam = teams.red.length > 0 ? "red" : "blue"
		orderIdx.red = 0
		orderIdx.blue = 0
	}
	function nextMatchBatter() {
		if (!matchActive() || batterId !== null || practice) return
		if (teams[battingTeam].length === 0) battingTeam = battingTeam === "red" ? "blue" : "red"
		const list = teams[battingTeam]
		if (list.length === 0) return
		const pid = list[orderIdx[battingTeam] % list.length]
		if (Pitching.human() === pid) leaveRole(pid, true)
		startBatter(pid)
	}
	function leaveTeam(pid) {
		const t = teamOf(pid)
		if (!t) return
		teams[t].splice(teams[t].indexOf(pid), 1)
		if (!matchActive()) {
			msgEach("⚾ 試合終了！ 赤 " + score.red + " - " + score.blue + " 青", "⚾ Game over! Red " + score.red + " - " + score.blue + " Blue", "#ffd84a")
			resetMatch()
		}
	}
	function advance(n, batterToo) {
		let runs = 0
		const nb = [false, false, false]
		for (let i = 2; i >= 0; i--) {
			if (!bases[i]) continue
			const to = i + n
			if (to >= 3) runs++
			else nb[to] = true
		}
		if (batterToo) {
			if (n >= 4) runs++
			else nb[n - 1] = true
		}
		bases = nb
		return runs
	}
	function walk() {
		let runs = 0
		if (bases[0]) {
			if (bases[1]) {
				if (bases[2]) runs = 1
				bases[2] = true
			}
			bases[1] = true
		}
		bases[0] = true
		return runs
	}
	function addRuns(n) {
		if (!matchActive() || n <= 0) return
		score[battingTeam] += n
		flashEach("middleTextTop", n + "点！ 赤 " + score.red + " - " + score.blue + " 青", n + " run(s)! Red " + score.red + " - " + score.blue + " Blue", 2500)
	}
	function switchSides() {
		count.o = 0
		bases = [false, false, false]
		const other = battingTeam === "red" ? "blue" : "red"
		if (teams[other].length > 0) battingTeam = other
		if (battingTeam === "red") inning++
		top = battingTeam === "red"
		U.after(900, function () {
			flashEach("middleTextUpper", "スリーアウト！チェンジ（" + inning + "回" + (top ? "表" : "裏") + "）", "Three outs! Change (inning " + inning + (top ? " top" : " bottom") + ")", 1600)
		})
	}

	// ---------------- 投手 ----------------
	function requestPitch(pid) {
		if (!Field.isReady()) return notReady(pid)
		const h = Pitching.human()
		if (h !== null && h !== pid) {
			U.call("sendMessage", [pid, L(pid, "⚾ マウンドには ", "⚾ ") + name(h) + L(pid, " がいます", " is already on the mound"), { color: "#ff9f9f" }])
			return
		}
		if (h === pid) return
		if (practice) {
			U.call("sendMessage", [pid, L(pid, "⚾ スタジアムは練習で使用中です", "⚾ The stadium is in use for practice"), { color: "#ff9f9f" }])
			return
		}
		if (matchActive() && teamOf(pid) === battingTeam) {
			U.call("sendMessage", [pid, L(pid, "⚾ 攻撃中のチームは投げられません", "⚾ Your team is batting"), { color: "#ff9f9f" }])
			return
		}
		if (batterId === pid) endBatter()
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
		removeFromQueue(pid)
		Pitching.setHuman(pid)
		const s = Field.pitcherStand()
		tp(pid, s)
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
		U.call("setCameraDirection", [pid, [0, -0.08, -1]])
		UI.setRole(pid, "pitcher")
		UI.showPitcherHelp(pid)
		L_each(function (p) {
			U.flash(p, "middleTextUpper", name(pid) + L(p, " がマウンドへ！", " takes the mound!"), 1500)
		})
	}
	function removeFromQueue(pid) {
		const i = queue.indexOf(pid)
		if (i !== -1) queue.splice(i, 1)
		if (onDeckPid === pid) onDeckPid = null
	}
	function restoreMove(pid) {
		U.call("setClientOptionToDefault", [pid, "speedMultiplier"])
		U.call("setClientOptionToDefault", [pid, "jumpAmount"])
		U.call("setClientOptionToDefault", [pid, "canChange"])
		U.call("setClientOption", [pid, "crosshairText", ""])
	}
	function leaveRole(pid, silent) {
		if (practice && practice.pid === pid) Minigames.stop(pid, true)
		if (batterId === pid) endBatter()
		if (Pitching.human() === pid) {
			Pitching.abort()
			Pitching.clearHuman()
			restoreMove(pid)
		}
		if (teamOf(pid)) leaveTeam(pid)
		removeFromQueue(pid)
		UI.setRole(pid, "none")
		if (!silent) teleportLobby(pid)
		updateBoard()
	}

	// ---------------- スタジアム練習（ミニゲーム用） ----------------
	function startFieldPractice(pid, opts) {
		if (!Field.isReady()) {
			notReady(pid)
			return false
		}
		if (matchActive() || (batterId && batterId !== pid) || (practice && practice.pid !== pid) || Pitching.human()) {
			U.call("sendMessage", [pid, L(pid, "⚾ スタジアムが使用中です。少し待ってね", "⚾ The stadium is busy. Try again soon."), { color: "#ff9f9f" }])
			return false
		}
		removeFromQueue(pid)
		practice = { pid: pid, type: opts.type, cpuMode: opts.cpuMode, strikeRate: opts.strikeRate }
		startBatter(pid)
		return true
	}
	function endFieldPractice(pid) {
		if (!practice || practice.pid !== pid) return
		practice = null
		if (batterId === pid) endBatter()
		teleportLobby(pid)
	}

	// ---------------- カウント・結果 ----------------
	function updateBoard() {
		Field.setLamps(count.b, count.s, count.o)
		UI.refreshAllHud()
	}
	function tell(pids, option, fn, ms) {
		for (let i = 0; i < pids.length; i++) if (pids[i]) U.flash(pids[i], option, fn(pids[i]), ms)
	}
	function pitchInfo(def, kmh, pid) {
		return Pitches.nameOf(def, pid) + "  " + kmh + "km/h"
	}

	function onPitchResult(live, outcome, inZone) {
		const b = live.batterId
		const pp = live.pitcherId
		const who = [b, pp]
		tell(who, "middleTextLower", function (p) {
			return pitchInfo(live.def, live.traj.kmh, p)
		}, 1500)
		if (b === null || b !== batterId) {
			tell([pp], "middleTextUpper", function (p) {
				return inZone ? L(p, "ストライク！", "Strike!") : L(p, "ボール", "Ball")
			}, 1000)
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS - 400)
			return
		}
		if (practice && practice.pid === b) {
			Minigames.onFieldResult(b, { kind: outcome === "ball" ? "ball" : "strike", swung: outcome === "swinging" })
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS - 300)
			return
		}
		let next = CFG.PITCH.NEXT_PITCH_MS
		let paOver = false
		if (outcome === "ball") {
			count.b++
			if (count.b >= 4) {
				tell(who, "middleTextUpper", function (p) {
					return L(p, "フォアボール", "Ball four - walk")
				}, 1400)
				Profile.stats(b).bb++
				Profile.reward(b, 5, 3)
				addRuns(walk())
				paOver = true
			} else
				tell(who, "middleTextUpper", function (p) {
					return L(p, "ボール", "Ball")
				}, 900)
		} else {
			count.s++
			const S = CFG.SOUNDS.STRIKE
			U.call("playSound", [b, S[0], S[1], S[2]])
			if (count.s >= 3) {
				count.o++
				const st = Profile.stats(b)
				st.k++
				st.ab++
				Profile.reward(b, 2, 1)
				Profile.onAttempt(b, false)
				if (pp) {
					Profile.stats(pp).pk++
					Profile.reward(pp, 20, 12)
					Profile.onAttempt(pp, true)
				}
				const K = CFG.SOUNDS.STRIKEOUT
				U.call("playSound", [b, K[0], K[1], K[2]])
				tell(who, "middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り三振！", "Strikeout swinging!") : L(p, "見逃し三振！", "Called strike three!")
				}, 1400)
				paOver = true
				next += 300
			} else {
				tell(who, "middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り！ストライク", "Swinging strike") : L(p, "ストライク！", "Strike!")
				}, 900)
			}
		}
		if (paOver) endPA()
		updateBoard()
		Pitching.scheduleNext(next)
	}

	function onBattedResult(s, res) {
		const b = s.pid
		const pp = s.pitcherId
		const who = [b, pp]
		let next = CFG.PITCH.AFTER_HIT_MS
		if (b !== batterId) {
			Pitching.scheduleNext(next)
			return
		}
		const info = function (p) {
			return pitchInfo(s.def, s.kmh, p) + (res.distM ? "  " + res.distM + "m" : "") + "  " + L(p, "打球", "EV") + " " + Math.round(s.v * 3.6) + "km/h"
		}
		if (practice && practice.pid === b) {
			tell([b], "middleTextUpper", function () {
				return res.label
			}, res.kind === "hr" ? 2200 : 1300)
			tell([b], "middleTextLower", info, 1500)
			Minigames.onFieldResult(b, res)
			Pitching.scheduleNext(res.kind === "hr" ? 2400 : CFG.PITCH.AFTER_HIT_MS - 300)
			return
		}
		const st = Profile.stats(b)
		let paOver = true
		if (res.kind === "foul") {
			paOver = false
			if (count.s < 2) count.s++
			const F = CFG.SOUNDS.FOUL
			U.call("playSound", [b, F[0], F[1], F[2]])
			tell(who, "middleTextUpper", function () {
				return res.label
			}, 900)
			tell(who, "middleTextLower", info, 1300)
			next = CFG.PITCH.NEXT_PITCH_MS
		} else if (res.kind === "out") {
			count.o++
			st.ab++
			tell(who, "middleTextUpper", function () {
				return res.label
			}, 1400)
			tell(who, "middleTextLower", info, 1500)
			Profile.reward(b, 3, 2)
			Profile.onAttempt(b, false)
			if (pp) {
				Profile.stats(pp).pout++
				Profile.reward(pp, 10, 6)
			}
		} else {
			st.ab++
			st.h++
			Profile.onAttempt(b, true)
			if (res.distM && res.distM > st.best) st.best = res.distM
			if (res.kind === "hr") {
				st.hr++
				next = CFG.PITCH.AFTER_HR_MS
				tell(who, "middleTextUpper", function () {
					return res.label
				}, 2600)
				tell(who, "middleTextLower", info, 2800)
				msgEach("🎆 " + name(b) + " のホームラン！ 飛距離 " + res.distM + "m", "🎆 " + name(b) + " homers! " + res.distM + "m", "#ffd84a")
				Profile.reward(b, 40, 30)
				addRuns(advance(4, true))
			} else {
				const R = { single: [15, 10, 1], double: [20, 14, 2], triple: [25, 18, 3] }[res.kind] || [15, 10, 1]
				const C = CFG.SOUNDS.CHEER
				U.call("playSound", [b, C[0], C[1] * 0.6, C[2]])
				tell(who, "middleTextUpper", function () {
					return res.label
				}, 1500)
				tell(who, "middleTextLower", info, 1600)
				Profile.reward(b, R[0], R[1])
				addRuns(advance(R[2], true))
			}
		}
		if (paOver) endPA()
		updateBoard()
		Pitching.scheduleNext(next)
	}

	// 打席終了 → 次の打者
	function endPA() {
		count.b = 0
		count.s = 0
		if (batterId) Profile.save(batterId)
		if (matchActive()) {
			const t = teamOf(batterId) || battingTeam
			orderIdx[t] = (orderIdx[t] + 1) % Math.max(1, teams[t].length)
			const threeOuts = count.o >= 3
			if (threeOuts) switchSides()
			U.after(1300, function () {
				if (batterId !== null) endBatter()
				onDeckPid = null
				nextMatchBatter()
			})
			return
		}
		if (count.o >= 3) {
			count.o = 0
			U.after(900, function () {
				flashEach("middleTextUpper", "スリーアウト！チェンジ", "Three outs! Change", 1300)
			})
		}
		if (queue.length > 0 && batterId !== null) {
			U.after(1200, function () {
				if (batterId !== null && queue.length > 0) {
					endBatter()
					const next = queue.shift()
					U.after(400, function () {
						if (U.isPlayerOnline(next) && batterId === null) startBatter(next)
					})
				}
			})
		}
	}

	// ---------------- 参加/退出 ----------------
	function onJoin(pid) {
		Profile.load(pid)
		UI.setRole(pid, "none")
		if (CFG.TELEPORT_ON_JOIN && Field.state() === "built")
			U.after(500, function () {
				teleportLobby(pid)
			})
	}
	function onLeave(pid) {
		leaveRole(pid, true)
		Profile.forget(pid)
	}

	return {
		batter: batter,
		cpuMode: cpuMode,
		setCpuMode: setCpuMode,
		cpuStrikeRate: cpuStrikeRate,
		setStrikeRate: setStrikeRate,
		getCount: getCount,
		queue: queueOf,
		requestBat: requestBat,
		requestPitch: requestPitch,
		leaveRole: leaveRole,
		joinTeam: joinTeam,
		teamOf: teamOf,
		teamName: teamName,
		goStands: goStands,
		teleportLobby: teleportLobby,
		startFieldPractice: startFieldPractice,
		endFieldPractice: endFieldPractice,
		practice: function () {
			return practice
		},
		matchActive: matchActive,
		onPitchResult: onPitchResult,
		onBattedResult: onBattedResult,
		onJoin: onJoin,
		onLeave: onLeave,
		name: name,
		updateBoard: updateBoard,
		restoreMove: restoreMove,
	}
})()

// ===== src/09_ui.js =====
// =====================================================================
// 09_ui.js — HUD・操作ボタン・専用UI（ショップ画面を利用） ／ 日本語・English 切替
//   [メニュー]     試合参加(赤/青)・観戦席・フリー打撃・マウンド・7種ミニゲーム・言語
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue | team | mini
	const drafts = {}
	const K = CFG.KEYS
	const CAT_MENU = "bb_menu",
		CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu"

	// ---------------- 役割とボタン ----------------
	function buttons(role, pid) {
		const menu = { id: "menu", icon: "bars", keycode: K.MENU, description: L(pid, "メニュー（試合・観戦・ミニゲーム・言語）", "Menu (match, stands, minigames, language)") }
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: L(pid, "変化球ラボ / 球種解放 / 持ち球", "Pitch Lab / Unlock / Loadout") }
		const leave = function (ja, en) {
			return { id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: L(pid, ja, en) }
		}
		if (role === "batter")
			return [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: L(pid, "スイング（左クリックでもOK・右クリック=強振）", "Swing (left click, right click = power)") },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: L(pid, "右打席/左打席", "Bat right/left") },
				{ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: L(pid, "CPUの球種を切替", "CPU pitch type") },
				leave("打席を外す", "Leave the box"),
				menu,
			]
		if (role === "pitcher")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: L(pid, "右投げ/左投げ", "Throw right/left") },
				leave("マウンドを降りる", "Leave the mound"),
				menu,
			]
		if (role === "mini")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				leave("ミニゲームをやめる", "Quit minigame"),
				menu,
			]
		if (role === "queue") return [leave("打席待ちをやめる", "Leave the line"), menu, lab]
		if (role === "team") return [{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "守備中ならマウンドへ", "Take the mound (when fielding)") }, leave("チームを抜ける", "Leave team"), menu, lab]
		return [
			{ id: "bat", icon: "baseball-bat-ball", keycode: K.BAT, description: L(pid, "フリー打撃（CPU投手）", "Free batting (CPU pitcher)") },
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "マウンドへ", "Take the mound") },
			menu,
			lab,
			{ id: "lang", icon: "language", keycode: K.LANG, description: "日本語 / English" },
		]
	}
	function setRole(pid, role) {
		roles[pid] = role
		U.call("setClientOption", [pid, "customButtons", buttons(role, pid)])
		if (role !== "pitcher" && role !== "mini") U.call("setClientOption", [pid, "crosshairText", ""])
		if (role === "pitcher") refreshPitcherHud(pid)
		refreshHud(pid)
	}
	function role(pid) {
		return roles[pid] || "none"
	}
	function toggleLang(pid) {
		Profile.setLang(pid, BB_lang(pid) === "ja" ? "en" : "ja")
		setRole(pid, role(pid))
		msg(pid, L(pid, "🌐 言語: 日本語", "🌐 Language: English"), "#9fd3ff")
	}

	// ---------------- HUD ----------------
	function dots(n, max) {
		let s = ""
		for (let i = 0; i < max; i++) s += i < n ? "●" : "○"
		return s
	}
	function avg(st) {
		if (!st.ab) return ".000"
		const v = Math.round((st.h / st.ab) * 1000)
		return v >= 1000 ? "1.000" : "." + ("00" + v).slice(-3)
	}
	function refreshHud(pid) {
		const c = Game.getCount()
		const p = Profile.get(pid)
		const st = p.stats
		const r = role(pid)
		const b = Game.batter()
		const lines = []
		lines.push({ str: "⚾ Bloxd Baseball\n", style: { color: "#ffd84a", fontWeight: "bold" } })
		if (Game.matchActive()) {
			lines.push({ str: L(pid, "赤 ", "Red ") + c.score.red + " - " + c.score.blue + L(pid, " 青", " Blue") + "  " + c.inning + L(pid, c.top ? "回表" : "回裏", c.top ? " Top" : " Bot") + "\n", style: { color: "#ffffff", fontWeight: "bold" } })
			lines.push({ str: L(pid, "塁 ", "Bases ") + (c.bases[2] ? "◆" : "◇") + (c.bases[1] ? "◆" : "◇") + (c.bases[0] ? "◆" : "◇") + L(pid, "（三二一）", " (3B 2B 1B)") + "\n", style: { color: "#dddddd" } })
		}
		lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "  O " + dots(c.o, 2) + "\n", style: { color: "#7cff6b" } })
		lines.push({ str: L(pid, "打者: ", "Batter: ") + (b ? Game.name(b) : "-") + L(pid, "  投手: ", "  Pitcher: ") + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		lines.push({ str: L(pid, "打率 ", "AVG ") + avg(st) + "  " + st.h + L(pid, "安打 ", "H ") + st.hr + L(pid, "本塁打", "HR") + "\n", style: { color: "#ffffff" } })
		lines.push({ str: L(pid, "最長 ", "Longest ") + st.best + "m  " + L(pid, "奪三振 ", "K ") + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: L(pid, "調子: ", "Condition: ") + Profile.condName(pid) + L(pid, "  連続成功 ", "  streak ") + p.streak + "\n", style: { color: p.cond >= 4 ? "#ff9f4a" : p.cond <= 2 ? "#7bb8ff" : "#ffffff" } })
		lines.push({ str: "XP " + p.xp + L(pid, "  コイン ", "  Coins ") + p.coin + "\n", style: { color: "#9fd3ff" } })
		lines.push({ str: L(pid, "持ち球 ", "Loadout ") + p.loadout.length + "/" + Profile.MAX_LOADOUT + L(pid, "  次の解放 ", "  next unlock ") + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		const team = Game.teamOf(pid)
		if (team) lines.push({ str: Game.teamName(team, pid) + "\n", style: { color: team === "red" ? "#ff7b7b" : "#7bb8ff" } })
		if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? L(pid, "右打席", "Bats R") : L(pid, "左打席", "Bats L")) + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: L(pid, "打席待ち ", "In line #") + (Game.queue().indexOf(pid) + 1), style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: L(pid, "[N]メニュー [B]打撃 [M]マウンド [L]ラボ [J]Lang", "[N]Menu [B]Bat [M]Mound [L]Lab [J]言語"), style: { color: "#888888" } })
		}
		U.call("setClientOption", [pid, "RightInfoText", lines])
	}
	function refreshAllHud() {
		const ids = U.call("getPlayerIds", [], []) || []
		for (let i = 0; i < ids.length; i++) refreshHud(ids[i])
	}
	function refreshPitcherHud(pid) {
		if (role(pid) !== "pitcher") return
		const d = Pitching.currentPitch(pid)
		const rep = Pitching.repertoire(pid)
		let idx = 0
		for (let i = 0; i < rep.length; i++) if (rep[i].key === d.key) idx = i
		U.call("setClientOption", [
			pid,
			"crosshairText",
			[
				{ str: "▶ " + Pitches.nameOf(d, pid), style: { color: "#ffd84a", fontWeight: "bold" } },
				{ str: "  " + d.speed + "km/h [" + Pitches.dirName(d.dir, pid) + "] " + (idx + 1) + "/" + rep.length + (Pitching.hand(pid) === 1 ? L(pid, " 右投", " RHP") : L(pid, " 左投", " LHP")), style: { color: "#ffffff" } },
			],
		])
	}
	function flashAll(option, text, ms) {
		const ids = U.call("getPlayerIds", [], []) || []
		for (let i = 0; i < ids.length; i++) U.flash(ids[i], option, text, ms)
	}
	function msg(pid, text, color) {
		U.call("sendMessage", [pid, text, { color: color || "#ffffff" }])
	}

	function showBatterHelp(pid) {
		msg(pid, L(pid, "⚾ 打席に入りました！ 視点を動かすと黄色いミートカーソルが動きます。", "⚾ You're up! Move your view to move the yellow contact cursor."), "#ffd84a")
		msg(pid, L(pid, "・左クリック/Space=ミート打ち  右クリック=強振（オレンジ枠内で当てると飛ぶ）", "・Left click/Space = contact swing, right click = power swing (hit inside the orange box)"), "#ffffff")
		msg(pid, L(pid, "・早く振る=引っ張り / 遅く振る=流し。カーソルがボールより上=ゴロ、下=フライ、芯=ホームラン！", "・Early = pull, late = opposite field. Cursor above the ball = grounder, below = fly, sweet spot = homer!"), "#ffffff")
		msg(pid, L(pid, "・[H]左右打席 [C]CPU球種 [X]打席を外す。ズレる時は /timing +20 などで補正。", "・[H] switch sides, [C] CPU pitch, [X] leave. Use /timing +20 etc. if your swings feel off."), "#bbbbbb")
	}
	function showPitcherHelp(pid) {
		msg(pid, L(pid, "⚾ マウンドに上がりました！ 視点で赤い狙いマーカー（自分だけ見える）を動かし、クリックで投球。", "⚾ On the mound! Aim with the red marker (only you see it) and click to pitch."), "#ffd84a")
		msg(pid, L(pid, "・← → で持ち球を切替（1方向2球種・最大12球種）、[H]右投げ/左投げ、[X]降板。", "・← → switch pitch (max 2 per direction, 12 total), [H] throw R/L, [X] leave."), "#ffffff")
	}
	function showHelp(pid) {
		msg(pid, "⚾ Bloxd Baseball " + CFG.VERSION, "#ffd84a")
		msg(pid, L(pid, "/menu メニュー  /bat フリー打撃  /pitch マウンド  /team red|blue 試合参加  /stands 観戦席  /lobby ロビー", "/menu  /bat free batting  /pitch mound  /team red|blue join match  /stands  /lobby"), "#ffffff")
		msg(pid, L(pid, "/mini <target|hrderby|pitchprac|batprac|bullpen|knock|steal> 練習ミニゲーム  /lang 言語切替", "/mini <target|hrderby|pitchprac|batprac|bullpen|knock|steal> minigames  /lang language"), "#ffffff")
		msg(pid, L(pid, "/lab ラボ  /hand 左右  /cpu <球種|random>  /timing ±ms  /unlock <球種>  /equip <球種>  /status  /clearballs [all]", "/lab  /hand  /cpu <pitch|random>  /timing ±ms  /unlock <pitch>  /equip <pitch>  /status  /clearballs [all]"), "#ffffff")
		msg(pid, L(pid, "/mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "/mypitch <base> <name> <speed> <break1-7> <bite1-10> <weight0-10> [wobble0-10] [slot1-5]"), "#bbbbbb")
	}

	// ---------------- CPU モード ----------------
	function cpuModeOptions(pid) {
		const opts = [{ label: L(pid, "ランダム（全20種+α）", "Random (all 20+)"), mode: "random" }]
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) opts.push({ label: Pitches.nameOf(ps[i], pid), mode: "p:" + ps[i].key })
		const cs = Profile.get(pid).customs
		for (let j = 0; j < cs.length; j++) if (cs[j]) opts.push({ label: "★" + cs[j].name, mode: "c:" + j })
		opts.push({ label: L(pid, "ラボの試作球", "Lab prototype"), mode: "draft" })
		return opts
	}
	function cpuModeLabel(pid) {
		const m = Game.cpuMode(pid)
		const o = cpuModeOptions(pid)
		for (let i = 0; i < o.length; i++) if (o[i].mode === m) return o[i].label
		return L(pid, "ランダム", "Random")
	}
	function cycleCpuMode(pid) {
		const o = cpuModeOptions(pid)
		let i = 0
		for (let k = 0; k < o.length; k++) if (o[k].mode === Game.cpuMode(pid)) i = k
		const n = o[(i + 1) % o.length]
		Game.setCpuMode(pid, n.mode)
		U.flash(pid, "middleTextLower", L(pid, "CPUの球種: ", "CPU pitch: ") + n.label, 1200)
		refreshHud(pid)
	}

	// ---------------- 変化球ラボ（下書き） ----------------
	function draft(pid) {
		if (!drafts[pid]) {
			const d = Pitches.customFromPreset(Pitches.get("straight"))
			d.slot = 0
			drafts[pid] = d
		}
		return drafts[pid]
	}
	function draftDef(pid) {
		return Pitches.fromCustom(draft(pid), 9)
	}
	function setDraft(pid, changes) {
		const d = draft(pid)
		const slot = d.slot
		const merged = Pitches.sanitizeCustom(Object.assign({}, d, changes))
		merged.slot = slot
		drafts[pid] = merged
	}

	// ---------------- ショップ画面の構築 ----------------
	function item(pid, cat, key, it) {
		U.call("createShopItemForPlayer", [pid, cat, key, it])
	}
	function ownedPresetOptions(pid) {
		const ps = Pitches.presets()
		const out = []
		for (let i = 0; i < ps.length; i++) if (Profile.isOwned(pid, ps[i].key)) out.push({ label: Pitches.nameOf(ps[i], pid) + " [" + Pitches.dirName(ps[i].dir, pid) + "]", key: ps[i].key })
		return out
	}
	function slotOptions(pid) {
		const cs = Profile.get(pid).customs
		const out = []
		for (let i = 0; i < cs.length; i++) out.push(L(pid, "スロット", "Slot ") + (i + 1) + (cs[i] ? "：" + cs[i].name : L(pid, "（空き）", " (empty)")))
		return out
	}
	function range(prefix, a, b) {
		const out = []
		for (let i = a; i <= b; i++) out.push(prefix + i)
		return out
	}
	function num(v) {
		return parseInt(String(v).replace(/[^0-9-]/g, ""), 10)
	}
	function pitchDesc(def, pid) {
		const h = def.h === 0 ? L(pid, "横0", "H 0") : def.h > 0 ? L(pid, "スライダー方向", "glove side ") + U.round1(def.h * 10) : L(pid, "シュート方向", "arm side ") + U.round1(-def.h * 10)
		const v = def.v === 0 ? L(pid, "縦0", "V 0") : def.v > 0 ? L(pid, "ホップ", "rise ") + U.round1(def.v * 10) : L(pid, "落差", "drop ") + U.round1(-def.v * 10)
		return def.speed + "km/h  " + h + " / " + v + "  [" + Pitches.dirName(def.dir, pid) + "]"
	}

	function buildMenu(pid) {
		U.call("configureShopCategoryForPlayer", [pid, CAT_MENU, { customTitle: L(pid, "メニュー", "Menu"), sortPriority: 50 }])
		let sp = 100
		const mi = function (key, image, ja, en, dja, den, btnJa, btnEn) {
			item(pid, CAT_MENU, key, { image: image, customTitle: L(pid, ja, en), description: L(pid, dja, den), buyButtonText: L(pid, btnJa || "選ぶ", btnEn || "Go"), sortPriority: sp-- })
		}
		const c = Game.getCount()
		mi("m_red", "Red Wool", "🔴 赤チームで試合参加", "🔴 Join Red team", "チーム戦に参加（打順が近づくとネクストバッターズサークルへ）。いま 赤" + c.score.red + "-" + c.score.blue + "青", "Join the team match (you'll move to the on-deck circle when your turn is near). Score " + c.score.red + "-" + c.score.blue, "参加", "Join")
		mi("m_blue", "Blue Wool", "🔵 青チームで試合参加", "🔵 Join Blue team", "チーム戦に参加。守備側ならマウンドにも上がれます", "Join the team match. When fielding you can take the mound.", "参加", "Join")
		mi("m_stands", "Yellow Wool", "🏟 観戦席へ移動", "🏟 Go to the stands", "内野スタンドから試合を観戦", "Watch from the infield stands")
		mi("m_lobby", "Compass", "🏠 ロビーへ戻る", "🏠 Back to lobby", "ロビーに戻ります（試合・練習から抜けます）", "Return to the lobby (leaves match/practice)")
		mi("m_bat", "Stick", "🏏 フリー打撃", "🏏 Free batting", "CPU投手相手に自由に打つ（試合がない時）", "Hit freely against the CPU pitcher (when no match)")
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) {
			const g = gs[i]
			const mine = Profile.get(pid).hs[g.id] || 0
			const hs = Minigames.hiscore(g.id)
			item(pid, CAT_MENU, "mg_" + g.id, {
				image: ["Diamond", "Firecracker", "Snowball", "Stick", "Gold Bar", "Book", "Arrow"][i],
				customTitle: (i + 1) + ". " + Minigames.title(g, pid),
				description: L(pid, g.descJa, g.descEn) + "\n" + L(pid, "自己ベスト ", "Your best ") + mine + (hs ? L(pid, " / 記録 ", " / record ") + hs.score + " (" + hs.name + ")" : "") + L(pid, "\nスコア・連続成功でコイン＆XP＆調子UP", "\nScore & streaks earn coins, XP and condition"),
				buyButtonText: L(pid, "練習する", "Play"),
				sortPriority: sp--,
			})
		}
		mi("m_lang", "Name Tag", "🌐 Language: English", "🌐 言語: 日本語", "表示言語を切り替えます", "Switch the display language", "切替", "Switch")
	}

	function buildShop(pid) {
		buildMenu(pid)
		const p = Profile.get(pid)
		const d = draft(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_LAB, { customTitle: L(pid, "変化球ラボ", "Pitch Lab"), sortPriority: 40 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_UNLOCK, { customTitle: L(pid, "球種解放(XP)", "Unlock (XP)"), sortPriority: 30 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_LOADOUT, { customTitle: L(pid, "持ち球(最大12)", "Loadout (max 12)"), sortPriority: 20 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_CPU, { customTitle: L(pid, "CPU設定", "CPU settings"), sortPriority: 10 }])

		// ===== 変化球ラボ =====
		const isMod = !!p.customs[d.slot]
		const price = Profile.priceFor(pid, d.slot, d)
		const base = Pitches.get(d.base)
		const opts = ownedPresetOptions(pid)
		let sp = 100
		const li = function (key, it) {
			it.sortPriority = sp--
			item(pid, CAT_LAB, key, it)
		}
		li("lab_info", { image: "Book", customTitle: p.coin + L(pid, "コイン / ", " coins / ") + p.xp + "XP", description: L(pid, "元にする球種を選び、数値をカスタムして自分だけの変化球を作ろう。数値を盛るほど費用が上がります。作る前に「試投」で確認できます。", "Pick a base pitch and customize it. Bigger numbers cost more. Try it free with 'Test' first."), canBuy: false, buyButtonText: "Info" })
		li("lab_slot", { image: "Gold Bar", customTitle: L(pid, "保存先: スロット", "Save to: slot ") + (d.slot + 1) + (isMod ? L(pid, "（改造）", " (upgrade)") : L(pid, "（新規作成）", " (new)")), description: L(pid, "作成済みスロットを選ぶとその球を読み込んで改造できます。", "Choose a filled slot to load and upgrade it."), userInput: { type: "dropdown", dropdownOptions: slotOptions(pid), initialValue: slotOptions(pid)[d.slot], autoSubmit: true }, buyButtonText: L(pid, "選択", "Select") })
		li("lab_base", {
			image: "Snowball",
			customTitle: L(pid, "元にする球種: ", "Base pitch: ") + Pitches.nameOf(base, pid),
			description: pitchDesc(base, pid) + L(pid, "（解放済みの球種から。方向は元の球種を引き継ぎます）", " (from unlocked pitches; keeps its direction)"),
			userInput: {
				type: "dropdown",
				dropdownOptions: opts.map(function (o) {
					return o.label
				}),
				autoSubmit: true,
			},
			buyButtonText: L(pid, "選択", "Select"),
		})
		li("lab_name", { image: "Name Tag", customTitle: L(pid, "球種名: ", "Name: ") + d.name, description: L(pid, "16文字まで", "Up to 16 characters"), userInput: { type: "text", placeholderText: L(pid, "例: 魔球ハリケーン", "e.g. Hurricane Ball"), initialValue: d.name }, buyButtonText: "OK" })
		li("lab_speed", { image: "Arrow", customTitle: L(pid, "球速: ", "Speed: ") + d.speed + "km/h", description: L(pid, "60〜165km/h。元の球種(", "60-165 km/h. Faster than the base (") + base.speed + L(pid, "km/h)より速いほど高額。", " km/h) costs more."), userInput: { type: "number", placeholderText: "60-165", initialValue: String(d.speed) }, buyButtonText: "OK" })
		li("lab_lv", { image: "Compass", customTitle: L(pid, "変化量: Lv", "Break: Lv") + d.lv, description: L(pid, "Lv4 = 元の球種と同じ。Lv7 で約1.65倍。", "Lv4 = same as base. Lv7 ≈ 1.65x."), userInput: { type: "dropdown", dropdownOptions: range("Lv", 1, 7), initialValue: "Lv" + d.lv, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_kire", { image: "Diamond", customTitle: L(pid, "キレ: ", "Bite: ") + d.kire, description: L(pid, "大きいほど手元で鋭く曲がる。5 = 元の球種と同じ。", "Higher = breaks later and sharper. 5 = same as base."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "キレ", "Bite "), 1, 10), initialValue: L(pid, "キレ", "Bite ") + d.kire, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_weight", { image: "Iron Bar", customTitle: L(pid, "重さ: ", "Weight: ") + d.weight, description: L(pid, "重い球ほど打たれても飛ばない。", "Heavier = batted balls don't carry."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "重さ", "Weight "), 0, 10), initialValue: L(pid, "重さ", "Weight ") + d.weight, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_wobble", { image: "Firecracker", customTitle: L(pid, "揺れ(ナックル度): ", "Wobble: ") + d.wobble, description: L(pid, "不規則に揺れる。0 で揺れなし。", "Erratic movement. 0 = none."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "揺れ", "Wobble "), 0, 10), initialValue: L(pid, "揺れ", "Wobble ") + d.wobble, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_test", { image: "Stick", customTitle: L(pid, "試投（無料）", "Test (free)"), description: L(pid, "打席でCPUにこの試作球を投げさせます。", "The CPU throws this prototype to you. ") + Pitches.describeCustom(d, pid), buyButtonText: L(pid, "試す", "Test") })
		li("lab_save", { image: "Gold Bar", customTitle: (isMod ? L(pid, "改造して保存", "Upgrade & save") : L(pid, "作成して保存", "Create & save")) + "：" + price + L(pid, "コイン", " coins"), description: Pitches.describeCustom(d, pid) + " (" + p.coin + L(pid, "コイン所持)", " coins)"), canBuy: p.coin >= price, buyButtonText: p.coin >= price ? (isMod ? L(pid, "改造", "Upgrade") : L(pid, "作成", "Create")) : L(pid, "コイン不足", "Not enough") })
		li("lab_delete", { image: "Book", customTitle: L(pid, "オリジナル球を削除", "Delete custom pitch"), description: L(pid, "選んだスロットを削除（返金なし）。", "Deletes the chosen slot (no refund)."), userInput: { type: "dropdown", dropdownOptions: slotOptions(pid) }, buyButtonText: L(pid, "削除", "Delete") })

		// ===== 球種解放（XP） =====
		const cost = Profile.unlockCost(pid)
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) {
			const owned = Profile.isOwned(pid, ps[i].key)
			item(pid, CAT_UNLOCK, "un_" + ps[i].key, {
				image: "Snowball",
				customTitle: (owned ? "✅ " : "🔒 ") + Pitches.nameOf(ps[i], pid),
				description: pitchDesc(ps[i], pid) + (owned ? "" : L(pid, "\n必要XP: ", "\nXP needed: ") + cost + " (" + p.xp + ")" + L(pid, " ※所持球種が増えるほど必要XPが増えます", " - grows with pitches owned")),
				canBuy: !owned && p.xp >= cost,
				buyButtonText: owned ? L(pid, "解放済み", "Unlocked") : p.xp >= cost ? L(pid, "解放 ", "Unlock ") + cost + "XP" : L(pid, "XP不足", "Need XP") + "(" + cost + ")",
				sortPriority: 100 - i,
			})
		}

		// ===== 持ち球（1方向2・合計12） =====
		const keys = ps.map(function (x) {
			return x.key
		})
		for (let s = 0; s < CFG.CUSTOM_SLOTS; s++) keys.push("custom" + s)
		for (let i = 0; i < keys.length; i++) {
			const k = keys[i]
			const def = Profile.defOf(pid, k)
			const owned = def !== null && Profile.isOwned(pid, k)
			const eq = owned && p.loadout.indexOf(k) !== -1
			item(pid, CAT_LOADOUT, "lo_" + k, {
				image: k.indexOf("custom") === 0 ? "Firecracker" : "Snowball",
				customTitle: owned ? (eq ? "✅ " : "　") + Pitches.nameOf(def, pid) : "-",
				description: owned ? pitchDesc(def, pid) + "\n" + Pitches.dirName(def.dir, pid) + ": " + Profile.dirCount(pid, def.dir) + "/" + Profile.MAX_PER_DIR + L(pid, "  合計 ", "  total ") + p.loadout.length + "/" + Profile.MAX_LOADOUT : "",
				canBuy: owned,
				buyButtonText: eq ? L(pid, "外す", "Remove") : L(pid, "装備", "Equip"),
				sortPriority: (eq ? 200 : 100) - i,
				hidden: !owned,
			})
		}

		// ===== CPU設定 =====
		const co = cpuModeOptions(pid)
		item(pid, CAT_CPU, "cpu_mode", {
			image: "Snowball",
			customTitle: L(pid, "CPUの球種: ", "CPU pitch: ") + cpuModeLabel(pid),
			description: L(pid, "フリー打撃でCPU投手が投げる球種", "Pitch type the CPU throws in free batting"),
			userInput: {
				type: "dropdown",
				dropdownOptions: co.map(function (o) {
					return o.label
				}),
				initialValue: cpuModeLabel(pid),
				autoSubmit: true,
			},
			buyButtonText: "OK",
			sortPriority: 10,
		})
		item(pid, CAT_CPU, "cpu_rate", {
			image: "Compass",
			customTitle: L(pid, "ストライク率: ", "Strike rate: ") + Math.round(Game.cpuStrikeRate(pid) * 100) + "%",
			description: L(pid, "CPU投手のストライク率", "CPU pitcher's strike rate"),
			userInput: { type: "dropdown", dropdownOptions: ["80%", "64%", "45%"], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 9,
		})
	}

	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}
	function openMenu(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_MENU])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// メニュー項目の実行（パッドからも呼ばれる）
	function menuAction(pid, key) {
		if (key === "m_red" || key === "red") Game.joinTeam(pid, "red")
		else if (key === "m_blue" || key === "blue") Game.joinTeam(pid, "blue")
		else if (key === "m_stands" || key === "stands") Game.goStands(pid)
		else if (key === "m_lobby" || key === "lobby") Game.leaveRole(pid, false)
		else if (key === "m_bat") Game.requestBat(pid)
		else if (key === "m_lang" || key === "lang") toggleLang(pid)
		else if (key === "menu") openMenu(pid)
		else if (key.indexOf("mg_") === 0) Minigames.start(pid, key.slice(3))
		else if (key.indexOf("mg:") === 0) Minigames.start(pid, key.slice(3))
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
		if (cat === CAT_MENU) {
			menuAction(pid, key)
			return
		}
		if (cat === CAT_LAB) {
			if (key === "lab_slot") {
				const i = slotOptions(pid).indexOf(val)
				if (i >= 0) {
					const c = Profile.get(pid).customs[i]
					if (c) drafts[pid] = Object.assign({}, c, { slot: i })
					else d.slot = i
				}
			} else if (key === "lab_base") {
				const o = ownedPresetOptions(pid)
				for (let i = 0; i < o.length; i++) {
					if (o[i].label === val) {
						const b0 = Pitches.get(d.base)
						const keepName = d.name && d.name !== b0.name + "改"
						const nb = Pitches.get(o[i].key)
						setDraft(pid, { base: nb.key, speed: nb.speed, name: keepName ? d.name : nb.name + "改" })
					}
				}
			} else if (key === "lab_name") setDraft(pid, { name: val })
			else if (key === "lab_speed") setDraft(pid, { speed: val })
			else if (key === "lab_lv") setDraft(pid, { lv: num(val) })
			else if (key === "lab_kire") setDraft(pid, { kire: num(val) })
			else if (key === "lab_weight") setDraft(pid, { weight: num(val) })
			else if (key === "lab_wobble") setDraft(pid, { wobble: num(val) })
			else if (key === "lab_test") {
				Game.setCpuMode(pid, "draft")
				msg(pid, L(pid, "🧪 CPUが試作球「", "🧪 The CPU will throw your prototype \"") + d.name + L(pid, "」を投げます。[B]でフリー打撃へ！", "\". Press [B] for free batting!"), "#ffd84a")
			} else if (key === "lab_save") {
				const r = Profile.saveCustom(pid, d.slot, d)
				result(pid, r)
				if (r.ok) Game.setCpuMode(pid, "c:" + d.slot)
			} else if (key === "lab_delete") {
				const i = slotOptions(pid).indexOf(val)
				if (i >= 0) result(pid, Profile.deleteCustom(pid, i))
			}
		} else if (cat === CAT_UNLOCK && key.indexOf("un_") === 0) {
			result(pid, Profile.unlock(pid, key.slice(3)))
		} else if (cat === CAT_LOADOUT && key.indexOf("lo_") === 0) {
			result(pid, Profile.toggleLoadout(pid, key.slice(3)))
			refreshPitcherHud(pid)
		} else if (cat === CAT_CPU) {
			if (key === "cpu_mode") {
				const co = cpuModeOptions(pid)
				for (let i = 0; i < co.length; i++) if (co[i].label === val) Game.setCpuMode(pid, co[i].mode)
			} else if (key === "cpu_rate") {
				Game.setStrikeRate(pid, num(val) / 100 || 0.64)
			}
		}
		buildShop(pid)
		refreshHud(pid)
	}

	function forget(pid) {
		delete roles[pid]
		delete drafts[pid]
	}

	return {
		setRole: setRole,
		role: role,
		toggleLang: toggleLang,
		refreshHud: refreshHud,
		refreshAllHud: refreshAllHud,
		refreshPitcherHud: refreshPitcherHud,
		flashAll: flashAll,
		msg: msg,
		showBatterHelp: showBatterHelp,
		showPitcherHelp: showPitcherHelp,
		showHelp: showHelp,
		cycleCpuMode: cycleCpuMode,
		draft: draft,
		draftDef: draftDef,
		setDraft: setDraft,
		buildShop: buildShop,
		openLab: openLab,
		openMenu: openMenu,
		menuAction: menuAction,
		onShop: onShop,
		result: result,
		forget: forget,
	}
})()

// ===== src/10_main.js =====
// =====================================================================
// 10_main.js — Bloxd.io コールバックの登録とコマンド
//  ※ World Code のコールバックは「tick = function () {}」の代入形式で登録する
//    （公式ドキュメント推奨。モジュール/スクリプトどちらの実行形式でも動く）
// =====================================================================

let BB_inited = false
function BB_init() {
	if (BB_inited) return
	BB_inited = true
	Field.init()
}

function BB_findPitch(pid, q) {
	if (!q) return null
	const s = String(q).toLowerCase()
	const ps = Pitches.presets()
	for (let i = 0; i < ps.length; i++) if (ps[i].key === s || ps[i].name.toLowerCase() === s) return ps[i]
	for (let i = 0; i < ps.length; i++) if (ps[i].name.toLowerCase().indexOf(s) !== -1) return ps[i]
	if (pid) {
		const cs = Profile.customDefs(pid)
		for (let i = 0; i < cs.length; i++) if (cs[i].name.toLowerCase().indexOf(s) !== -1 || cs[i].key === s) return cs[i]
	}
	return null
}

function BB_isOwner(pid) {
	try {
		if (api.ownerDbId === null || api.ownerDbId === undefined) return true
		return api.getPlayerDbId(pid) === api.ownerDbId
	} catch (e) {
		return false
	}
}

// 戻り値 true = 処理した
function BB_command(pid, raw) {
	const parts = String(raw).trim().replace(/^[\/!]/, "").split(/\s+/)
	const cmd = (parts[0] || "").toLowerCase()
	const a = parts.slice(1)
	switch (cmd) {
		case "bat":
		case "batting":
			Game.requestBat(pid)
			return true
		case "menu":
			UI.openMenu(pid)
			return true
		case "team":
			if (a[0] === "red" || a[0] === "赤") Game.joinTeam(pid, "red")
			else if (a[0] === "blue" || a[0] === "青") Game.joinTeam(pid, "blue")
			else UI.msg(pid, L(pid, "使い方: /team red または /team blue", "Usage: /team red or /team blue"), "#ff9f9f")
			return true
		case "stands":
		case "watch":
			Game.goStands(pid)
			return true
		case "lobby":
			Game.leaveRole(pid, false)
			return true
		case "lang":
		case "language":
			UI.toggleLang(pid)
			return true
		case "mini":
		case "practice": {
			const ids = Minigames.list().map(function (g) {
				return g.id
			})
			const n = Number(a[0])
			const id = isFinite(n) && n >= 1 && n <= ids.length ? ids[n - 1] : a[0]
			if (ids.indexOf(id) !== -1) Minigames.start(pid, id)
			else UI.msg(pid, "/mini " + ids.join("|") + "  (1-" + ids.length + ")", "#ff9f9f")
			return true
		}
		case "pitch":
		case "mound":
			Game.requestPitch(pid)
			return true
		case "leave":
			if (Minigames.activeOf(pid)) Minigames.stop(pid, false)
			else Game.leaveRole(pid, false)
			return true
		case "lab":
		case "shop":
			UI.openLab(pid)
			return true
		case "hand":
			if (UI.role(pid) === "pitcher") {
				Pitching.toggleHand(pid)
				UI.refreshPitcherHud(pid)
			} else UI.msg(pid, Batting.toggleHand(pid) === "R" ? L(pid, "右打席", "Batting right") : L(pid, "左打席", "Batting left"), "#9fd3ff")
			UI.refreshHud(pid)
			return true
		case "cpu": {
			if (!a[0] || a[0] === "random") {
				Game.setCpuMode(pid, "random")
				UI.msg(pid, L(pid, "CPUの球種: ランダム", "CPU pitch: random"), "#9fd3ff")
			} else {
				const d = BB_findPitch(pid, a.join(" "))
				if (!d) UI.msg(pid, L(pid, "球種が見つかりません: ", "Pitch not found: ") + a.join(" "), "#ff9f9f")
				else {
					Game.setCpuMode(pid, d.cat === "custom" ? "c:" + d.key.slice(6) : "p:" + d.key)
					UI.msg(pid, L(pid, "CPUの球種: ", "CPU pitch: ") + Pitches.nameOf(d, pid), "#9fd3ff")
				}
			}
			UI.refreshHud(pid)
			return true
		}
		case "timing": {
			const v = Number(a[0])
			if (isFinite(v) && a[0] !== undefined) UI.msg(pid, L(pid, "タイミング補正: ", "Timing offset: ") + Batting.adjustTiming(pid, v) + "ms", "#9fd3ff")
			else UI.msg(pid, L(pid, "使い方: /timing +20 または /timing -20（現在 ", "Usage: /timing +20 or /timing -20 (now ") + Batting.latencyComp(pid) + "ms)", "#9fd3ff")
			UI.refreshHud(pid)
			return true
		}
		case "unlock": {
			const d = BB_findPitch(null, a.join(" "))
			UI.result(pid, d ? Profile.unlock(pid, d.key) : { ok: false, msg: L(pid, "球種が見つかりません", "Pitch not found") })
			UI.refreshHud(pid)
			return true
		}
		case "equip": {
			const d = BB_findPitch(pid, a.join(" "))
			UI.result(pid, d ? Profile.toggleLoadout(pid, d.key) : { ok: false, msg: L(pid, "球種が見つかりません", "Pitch not found") })
			UI.refreshPitcherHud(pid)
			UI.refreshHud(pid)
			return true
		}
		case "mypitch": {
			// /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]
			const base = BB_findPitch(null, a[0])
			if (!base || a.length < 6) {
				UI.msg(pid, L(pid, "使い方: /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "Usage: /mypitch <base> <name> <speed> <break1-7> <bite1-10> <weight0-10> [wobble0-10] [slot1-5]"), "#ff9f9f")
				UI.msg(pid, L(pid, "例: /mypitch スライダー 魔球ハリケーン 138 6 8 2 0 1", "e.g. /mypitch slider Hurricane 138 6 8 2 0 1"), "#bbbbbb")
				return true
			}
			const slot = a[7] ? U.clamp(Number(a[7]) - 1, 0, CFG.CUSTOM_SLOTS - 1) : 0
			const params = { base: base.key, name: a[1], speed: a[2], lv: a[3], kire: a[4], weight: a[5], wobble: a[6] || 0 }
			UI.msg(pid, L(pid, "費用: ", "Cost: ") + Profile.priceFor(pid, slot, params) + L(pid, "コイン", " coins"), "#bbbbbb")
			const r = Profile.saveCustom(pid, slot, params)
			UI.result(pid, r)
			if (r.ok) Game.setCpuMode(pid, "c:" + slot)
			UI.refreshHud(pid)
			return true
		}
		case "status": {
			const s = Balls.stats()
			const p = Profile.get(pid)
			UI.msg(pid, "球場: " + Field.state() + " " + Math.floor(Field.progress() * 100) + "%  原点: " + (Field.getOrigin() || "未設定"), "#bbbbbb")
			UI.msg(pid, "ボール: 存在" + s.alive + " / 生成" + s.created + " / 消去" + s.deleted + " / 再試行" + s.retry, "#bbbbbb")
			UI.msg(pid, "XP " + p.xp + " / コイン " + p.coin + " / 所持球種 " + Profile.ownedCount(pid) + " / 次の解放 " + Profile.unlockCost(pid) + "XP", "#bbbbbb")
			UI.msg(pid, "持ち球: " + Profile.loadoutDefs(pid).map(function (d) {
				return d.name
			}).join("・"), "#bbbbbb")
			return true
		}
		case "clearballs": {
			Pitching.abort()
			const n = Balls.clearAll("command")
			let m = 0
			if (a[0] === "all" && Field.getOrigin()) m = Balls.sweepArea(Field.bbox().min, Field.bbox().max)
			UI.msg(pid, L(pid, "🧹 ボールを " + n + " 個消去しました", "🧹 Cleared " + n + " balls") + (a[0] === "all" ? " (+" + m + ")" : ""), "#7cff6b")
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return true
		}
		case "buildfield": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, L(pid, "ワールドのオーナーだけが実行できます", "Only the world owner can do this"), "#ff9f9f")
				return true
			}
			const p = api.getPosition(pid)
			const ids = api.getPlayerIds()
			for (let i = 0; i < ids.length; i++) {
				if (Minigames.activeOf(ids[i])) Minigames.stop(ids[i], true)
				Game.leaveRole(ids[i], true)
			}
			Balls.clearAll("rebuild")
			Field.setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], true)
			return true
		}
		case "bbgive": {
			if (!BB_isOwner(pid)) return true
			const pr = Profile.get(pid)
			pr.xp += Number(a[0]) || 0
			pr.coin += Number(a[1]) || 0
			Profile.save(pid)
			UI.refreshHud(pid)
			UI.msg(pid, "XP " + pr.xp + " / コイン " + pr.coin, "#7cff6b")
			return true
		}
		case "bbhelp":
		case "help":
			UI.showHelp(pid)
			return true
	}
	return false
}

// ロビーのパッド（赤/青チーム・観戦席・メニュー・言語・7種ミニゲーム）に乗ると決定
const BB_padState = {}
let BB_padTickN = 0
function BB_padTick(t) {
	if (++BB_padTickN % 4 !== 0 || !Field.isReady()) return
	const pads = Field.pads()
	const gt = Field.groundTop()
	const ids = api.getPlayerIds()
	for (let i = 0; i < ids.length; i++) {
		const pid = ids[i]
		const r = UI.role(pid)
		if (r !== "none" && r !== "queue") continue
		const p = U.call("getPosition", [pid], null)
		if (!p || Math.abs(p[1] - gt) > 1.2) {
			delete BB_padState[pid]
			continue
		}
		let on = null
		for (let j = 0; j < pads.length; j++) {
			if (Math.abs(p[0] - pads[j].x) <= 1.6 && Math.abs(p[2] - pads[j].z) <= 1.6) on = pads[j]
		}
		const st = BB_padState[pid]
		if (!on) {
			delete BB_padState[pid]
			continue
		}
		if (!st || st.id !== on.id) {
			BB_padState[pid] = { id: on.id, at: t, done: false }
			U.flash(pid, "middleTextLower", BB_padLabel(pid, on.id) + L(pid, "  …そのまま待つと決定", "  ...stay to select"), 1200)
		} else if (!st.done && t - st.at >= CFG.LOBBY.PAD_HOLD_MS) {
			st.done = true
			UI.menuAction(pid, on.id)
		}
	}
}
function BB_padLabel(pid, id) {
	if (id === "red") return L(pid, "🔴 赤チームで試合参加", "🔴 Join Red team")
	if (id === "blue") return L(pid, "🔵 青チームで試合参加", "🔵 Join Blue team")
	if (id === "stands") return L(pid, "🏟 観戦席へ", "🏟 Go to the stands")
	if (id === "menu") return L(pid, "📋 メニュー", "📋 Menu")
	if (id === "lang") return "🌐 日本語 / English"
	if (id.indexOf("mg:") === 0) {
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) if (gs[i].id === id.slice(3)) return Minigames.title(gs[i], pid)
	}
	return id
}

// ======================= コールバック =======================

tick = function (ms) {
	BB_init()
	const t = U.now()
	try {
		U.runTimers(t)
	} catch (e) {
		U.warn("timers", e)
	}
	try {
		Field.tick(t)
	} catch (e) {
		U.warn("field", e)
	}
	try {
		Pitching.tick(t)
	} catch (e) {
		U.warn("pitching", e)
	}
	try {
		Batting.tick(t)
	} catch (e) {
		U.warn("batting", e)
	}
	try {
		Minigames.tick(t)
		BB_padTick(t)
	} catch (e) {
		U.warn("minigames", e)
	}
	try {
		Balls.tick(t, ms || 50)
	} catch (e) {
		U.warn("balls", e)
	}
}

onPlayerJoin = function (playerId) {
	BB_init()
	try {
		Field.onPlayerJoin(playerId)
		Game.onJoin(playerId)
		UI.msg(playerId, L(playerId, "⚾ Bloxd Baseball へようこそ！ ロビーのパッド or [N]メニューで「試合参加・観戦・7種の練習ミニゲーム」を選べます。[J] English / /help", "⚾ Welcome to Bloxd Baseball! Use the lobby pads or [N] menu: join a match, watch, or play 7 minigames. [J] 日本語 / /help"), "#ffd84a")
	} catch (e) {
		U.warn("join", e)
	}
}

onPlayerLeave = function (playerId) {
	try {
		if (Minigames.activeOf(playerId)) Minigames.stop(playerId, true)
		Game.onLeave(playerId)
		UI.forget(playerId)
		U.forgetPlayer(playerId)
	} catch (e) {
		U.warn("leave", e)
	}
}

// 左クリック=ミート打ち / 右クリック=強振（タッチ端末はタップ=ミート打ち）
onPlayerClick = function (playerId, wasAltClick) {
	try {
		const r = UI.role(playerId)
		if (r === "batter") Batting.swing(playerId, !!wasAltClick)
		else if (r === "pitcher") Pitching.humanThrow(playerId)
		else if (r === "mini") Minigames.onClick(playerId, !!wasAltClick)
	} catch (e) {
		U.warn("click", e)
	}
}

onPlayerPressedButton = function (playerId, buttonId) {
	try {
		const r = UI.role(playerId)
		if (buttonId === "swing") Batting.swing(playerId, false)
		else if (buttonId === "bat") Game.requestBat(playerId)
		else if (buttonId === "pitch") Game.requestPitch(playerId)
		else if (buttonId === "leave") BB_command(playerId, "leave")
		else if (buttonId === "lab") UI.openLab(playerId)
		else if (buttonId === "menu") UI.openMenu(playerId)
		else if (buttonId === "lang") UI.toggleLang(playerId)
		else if (buttonId === "cpumode") UI.cycleCpuMode(playerId)
		else if (buttonId === "prev") r === "mini" ? Minigames.cyclePitch(playerId, -1) : Pitching.cycle(playerId, -1)
		else if (buttonId === "next") r === "mini" ? Minigames.cyclePitch(playerId, 1) : Pitching.cycle(playerId, 1)
		else if (buttonId === "hand") BB_command(playerId, "hand")
		if (r !== UI.role(playerId)) UI.refreshHud(playerId)
	} catch (e) {
		U.warn("button", e)
	}
}

onPlayerBoughtShopItem = function (playerId, categoryKey, itemKey, item, userInput) {
	try {
		UI.onShop(playerId, categoryKey, itemKey, userInput)
	} catch (e) {
		U.warn("shop", e)
	}
}

playerCommand = function (playerId, command) {
	try {
		if (BB_command(playerId, command)) return true
	} catch (e) {
		U.warn("command", e)
		return true
	}
	// 何も返さない → ゲーム本来のコマンドが動く
}

// コマンドが使えない環境向け: チャットで「!bat」なども受け付ける
onPlayerChat = function (playerId, chatMessage) {
	try {
		if (typeof chatMessage === "string" && chatMessage.charAt(0) === "!") {
			if (BB_command(playerId, chatMessage)) return false
		}
	} catch (e) {
		U.warn("chat", e)
	}
}

// 打席・マウンド・ミニゲーム中はブロックを壊せない
onPlayerAttemptChangeBlock = function (playerId) {
	const r = UI.role(playerId)
	if (r === "batter" || r === "pitcher" || r === "mini") return "preventChange"
}

onEntityDeleted = function (eId) {
	try {
		Balls.forget(eId)
	} catch (e) {}
}

doPeriodicSave = function () {
	try {
		const ids = api.getPlayerIds()
		for (let i = 0; i < ids.length; i++) Profile.save(ids[i])
	} catch (e) {}
}

// ===== src/11_minigames.js =====
// =====================================================================
// 11_minigames.js — 待ち時間・ロビーで遊べる 7種類の練習ミニゲーム
//   1 🎯 的あて（ストラックアウト）  … 専用レーン：9枚パネルを好きな球種で抜く（2枚抜き・パーフェクト）
//   2 💥 ホームラン競争              … スタジアム：10球勝負、連続HRコンボ＆最長飛距離
//   3 ⚾ 実践投球練習                … 専用レーン：CPU打者から3アウトを取る
//   4 🏏 実践打撃練習                … スタジアム：20種ランダムの CPU 投手から打ち続ける（3アウトまで）
//   5 🔥 投げ込み（ブルペン）        … 専用レーン：指定コースのミットへビタッと決める＋球速ボーナス
//   6 🧤 ノック（守備練習）          … 専用グラウンド：打球を追って捕球 → 目標へ送球
//   7 🏃 盗塁・走塁練習              … 専用ダイヤモンド：牽制とモーションを見極めて盗塁
// どのゲームも スコア × 連続成功コンボ × 調子 でコイン＆XP、ハイスコア更新ボーナスあり。
// =====================================================================

const Minigames = (function () {
	const M = CFG.MINI
	const RZ = M.ROW_Z
	// 専用エリア（ホーム基準の相対座標）
	const LANE_X = [-95, -80, -65]
	const LANE_PLATE_Z = RZ - 35
	const KNOCK_C = [-30, RZ - 25]
	const STEAL = { b1: [38, RZ - 50], b2: [38, RZ - 22.57], b3: [10.57, RZ - 22.57], p: [24.3, RZ - 36.3] }

	const GAMES = [
		{ id: "target", ja: "🎯 的あて", en: "🎯 Target Panels", lane: 0, descJa: "9枚の的を好きな球種で撃ち抜け！12球勝負", descEn: "Knock out 9 panels with any pitch. 12 balls." },
		{ id: "hrderby", ja: "💥 ホームラン競争", en: "💥 Home Run Derby", field: true, rw: 0.3, descJa: "10球勝負でフェンス越えを狙え！", descEn: "10 pitches - hit it over the fence!" },
		{ id: "pitchprac", ja: "⚾ 実践投球練習", en: "⚾ Live Pitching", lane: 2, descJa: "CPU打者から3アウトを取れ！", descEn: "Get 3 outs against a CPU batter." },
		{ id: "batprac", ja: "🏏 実践打撃練習", en: "🏏 Live Batting", field: true, rw: 0.3, descJa: "20種の変化球を打ち続けろ！3アウトで終了", descEn: "Hit 20 random pitch types until 3 outs." },
		{ id: "bullpen", ja: "🔥 投げ込み(ブルペン)", en: "🔥 Bullpen", lane: 1, descJa: "ミットへビタッと決めろ！10球", descEn: "Hit the catcher's mitt. 10 pitches." },
		{ id: "knock", ja: "🧤 ノック(守備)", en: "🧤 Fielding Drill", descJa: "打球を追って捕球→目標へ送球！10本", descEn: "Chase, catch and throw to the target. 10 balls." },
		{ id: "steal", ja: "🏃 盗塁・走塁", en: "🏃 Base Stealing", descJa: "牽制を見極めてスタート！5回挑戦", descEn: "Read the pitcher and steal! 5 tries." },
	]
	const BY_ID = {}
	for (let i = 0; i < GAMES.length; i++) BY_ID[GAMES[i].id] = GAMES[i]

	const sessions = {} // pid -> session
	const areaUser = {} // gameId -> pid（専用エリアは1人ずつ）

	function list() {
		return GAMES
	}
	function title(g, pid) {
		return L(pid, g.ja, g.en)
	}
	function activeOf(pid) {
		return sessions[pid] || null
	}
	function A(dx, dz, dy) {
		const hm = Field.home()
		return [hm[0] + dx, hm[1] + (dy || 0), hm[2] + dz]
	}
	function flash(pid, opt, ja, en, ms) {
		U.flash(pid, opt, L(pid, ja, en), ms)
	}
	function sound(pid, s, rateMul) {
		U.call("playSound", [pid, s[0], s[1], s[2] * (rateMul || 1)])
	}
	function mesh(sess, w, h, d, pos, col, emi) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: emi || col, meshOffset: [0, 0, 0], hideDist: 90 }, ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1] + CFG.MESH_Y_OFFSET, pos[2]])
		sess.meshes.push(id)
		return id
	}
	function delMesh(sess, id) {
		if (id === null || id === undefined) return
		U.call("deleteEntity", [id])
		const i = sess.meshes.indexOf(id)
		if (i !== -1) sess.meshes.splice(i, 1)
	}

	// ---------------- エリア生成（Field のプランから呼ばれる） ----------------
	function buildAreas(h) {
		const o = h.origin
		const B = CFG.FIELD.BLOCKS
		const CL = CFG.FIELD.CLEAR_HEIGHT
		function area(x1, z1, x2, z2, floor) {
			h.rect(o[0] + x1, o[1] + 1, o[2] + z1, o[0] + x2, o[1] + CL, o[2] + z2, "Air")
			h.rect(o[0] + x1, o[1], o[2] + z1, o[0] + x2, o[1], o[2] + z2, floor)
		}
		// ロビー → 練習エリアへの通路
		area(-8, RZ - 2, 8, CFG.LOBBY.Z - CFG.LOBBY.HALF_D, B.LOBBY_FLOOR)
		area(-100, RZ - 4, 46, RZ - 1, B.LOBBY_FLOOR)
		// 投球レーン x3（マウンド〜ホーム 18.44m）
		for (let i = 0; i < LANE_X.length; i++) {
			const x = LANE_X[i]
			area(x - 6, LANE_PLATE_Z - 6, x + 6, LANE_PLATE_Z + 24, B.AREA_FLOOR)
			h.rect(o[0] + x - 1, o[1], o[2] + LANE_PLATE_Z - 2, o[0] + x + 1, o[1], o[2] + LANE_PLATE_Z + 21, B.DIRT)
			for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) h.block1(o[0] + x + dx, o[1] + 1, o[2] + Math.floor(LANE_PLATE_Z + 18.94) + dz, B.MOUND)
			h.rect(o[0] + x - 4, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x + 4, o[1] + 5, o[2] + LANE_PLATE_Z - 5, B.BACKSTOP)
		}
		// ノック用グラウンド
		area(KNOCK_C[0] - 23, KNOCK_C[1] - 23, KNOCK_C[0] + 23, KNOCK_C[1] + 23, B.AREA_FLOOR)
		h.rect(o[0] + KNOCK_C[0] - 1, o[1] + 1, o[2] + KNOCK_C[1] + 22, o[0] + KNOCK_C[0] + 1, o[1] + 3, o[2] + KNOCK_C[1] + 22, B.PAD_RED) // 送球目標
		// 盗塁用ダイヤモンド（一塁→二塁→三塁）
		area(5, RZ - 54, 44, RZ - 18, B.AREA_FLOOR)
		h.rect(o[0] + 37, o[1], o[2] + RZ - 50, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		h.rect(o[0] + 10, o[1], o[2] + RZ - 24, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		const bs = [STEAL.b1, STEAL.b2, STEAL.b3]
		for (let i = 0; i < bs.length; i++) h.block1(o[0] + Math.floor(bs[i][0]), o[1] + 1, o[2] + Math.floor(bs[i][1]), "White Concrete Slab")
		for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) h.block1(o[0] + Math.floor(STEAL.p[0]) + dx, o[1], o[2] + Math.floor(STEAL.p[1]) + dz, B.DIRT)
	}

	// ---------------- 共通：開始・終了・報酬 ----------------
	function start(pid, id) {
		const g = BY_ID[id]
		if (!g) return
		if (!Field.isReady()) {
			UI.msg(pid, L(pid, "⚾ 球場の準備中です", "⚾ The stadium is still being built"), "#ffd84a")
			return
		}
		if (sessions[pid]) stop(pid, true)
		if (!g.field && areaUser[id] && areaUser[id] !== pid) {
			UI.msg(pid, title(g, pid) + L(pid, " は使用中です（", " is in use by ") + Game.name(areaUser[id]) + L(pid, "）", ""), "#ff9f9f")
			return
		}
		Game.leaveRole(pid, true)
		const sess = { pid: pid, g: g, score: 0, combo: 0, maxCombo: 0, meshes: [], balls: [], t0: U.now(), state: "init", data: {} }
		if (g.field) {
			const ok = Game.startFieldPractice(pid, g.id === "hrderby" ? { type: g.id, cpuMode: "hrderby", strikeRate: 0.97 } : { type: g.id, cpuMode: "random", strikeRate: 0.7 })
			if (!ok) return
			sessions[pid] = sess
			sess.data = g.id === "hrderby" ? { left: 10, homers: 0, best: 0 } : { outs: 0, strikes: 0, hits: 0, pitches: 0 }
		} else {
			sessions[pid] = sess
			areaUser[id] = pid
			UI.setRole(pid, "mini")
			INIT[g.id](sess)
		}
		UI.msg(pid, "▶ " + title(g, pid) + "  " + L(pid, g.descJa, g.descEn), "#ffd84a")
		flash(pid, "middleTextUpper", g.ja + " スタート！", g.en + " - Start!", 1500)
		refresh(sess)
	}
	function stop(pid, silent) {
		const sess = sessions[pid]
		if (!sess) return
		delete sessions[pid]
		if (areaUser[sess.g.id] === pid) delete areaUser[sess.g.id]
		for (let i = sess.meshes.length - 1; i >= 0; i--) U.call("deleteEntity", [sess.meshes[i]])
		sess.meshes = []
		for (let j = 0; j < sess.balls.length; j++) if (Balls.get(sess.balls[j].id)) Balls.destroy(sess.balls[j], "minigame")
		sess.balls = []
		U.call("setClientOption", [pid, "middleTextTop", ""])
		if (sess.g.field) Game.endFieldPractice(pid)
		else {
			Game.restoreMove(pid)
			UI.setRole(pid, "none")
			if (!silent) Game.teleportLobby(pid)
		}
	}
	// 終了して報酬
	function finish(sess, bonusMult, extraJa, extraEn) {
		const pid = sess.pid
		if (!sessions[pid]) return
		const r = Profile.miniReward(pid, sess.g.id, Math.max(0, Math.round(sess.score)), (bonusMult || 1) * (sess.g.rw || 1))
		const S = CFG.SOUNDS
		sound(pid, r.best ? S.LEVELUP : S.UI)
		flash(pid, "middleTextUpper", "終了！ スコア " + Math.round(sess.score), "Finished! Score " + Math.round(sess.score), 2500)
		UI.msg(pid, "🏁 " + title(sess.g, pid) + L(pid, " スコア ", " score ") + Math.round(sess.score) + (extraJa ? " / " + L(pid, extraJa, extraEn) : "") + L(pid, "  最大コンボ ", "  max combo ") + sess.maxCombo, "#ffd84a")
		UI.msg(pid, "💰 +" + r.coin + L(pid, "コイン  ", " coins  ") + "⭐ +" + r.xp + "XP  (" + L(pid, "調子 ", "condition ") + Profile.condName(pid) + " x" + U.round1(r.mult) + ")" + (r.best ? L(pid, "  🏆 自己ベスト更新！", "  🏆 New personal best!") : L(pid, "  自己ベスト ", "  best ") + r.prev), "#7cff6b")
		// ロビー全体のハイスコア
		const key = "bb_hs_" + sess.g.id
		const cur = String(U.call("getLobbyDbValue", [key], "") || "")
		const curScore = Number(cur.split("|")[0]) || 0
		if (sess.score > curScore) {
			U.call("setLobbyDbValue", [key, Math.round(sess.score) + "|" + Game.name(pid)])
			L_each(function (p) {
				U.call("sendMessage", [p, "🏆 " + Game.name(pid) + L(p, " が ", " set a new record in ") + title(sess.g, p) + L(p, " の新記録！ ", ": ") + Math.round(sess.score), { color: "#ffd84a" }])
			})
		}
		const id = sess.pid
		U.after(1500, function () {
			if (sessions[id] === sess) stop(id, false)
		})
		sess.state = "done"
	}
	function hiscore(id) {
		const cur = String(U.call("getLobbyDbValue", ["bb_hs_" + id], "") || "")
		if (!cur) return null
		const p = cur.split("|")
		return { score: Number(p[0]) || 0, name: p.slice(1).join("|") }
	}
	// 成功/失敗 → コンボと調子
	function hit(sess, points) {
		sess.combo++
		sess.maxCombo = Math.max(sess.maxCombo, sess.combo)
		Profile.onAttempt(sess.pid, true)
		const mult = Math.min(M.COMBO_MAX, 1 + (sess.combo - 1) * M.COMBO_STEP)
		const gain = Math.round(points * mult)
		sess.score += gain
		if (sess.combo >= 2) U.call("sendFlyingMiddleMessage", [sess.pid, sess.combo + L(sess.pid, " コンボ！ +", " combo! +") + gain, 40, 900])
		return gain
	}
	function miss(sess) {
		sess.combo = 0
		Profile.onAttempt(sess.pid, false)
	}
	function refresh(sess) {
		const pid = sess.pid
		const d = sess.data
		let info = title(sess.g, pid) + "  " + L(pid, "スコア ", "Score ") + Math.round(sess.score) + "  " + L(pid, "コンボ ", "Combo ") + sess.combo
		if (d.left !== undefined) info += "  " + L(pid, "残り ", "Left ") + d.left
		if (d.outs !== undefined) info += "  " + L(pid, "アウト ", "Outs ") + d.outs
		const hs = hiscore(sess.g.id)
		if (hs) info += "  🏆" + hs.score + "(" + hs.name + ")"
		U.call("setClientOption", [pid, "middleTextTop", info])
	}

	// ---------------- 投球レーン共通 ----------------
	function lane(sess) {
		const i = sess.g.lane
		const x = Field.home()[0] + LANE_X[i]
		const gt = Field.groundTop()
		const pz = Field.home()[2] + LANE_PLATE_Z
		return {
			x: x,
			plateZ: pz,
			gt: gt,
			stand: [x, gt + 0.5, pz + 18.44 + 0.3],
			release: function (hand) {
				return [x + hand * CFG.PITCH.RELEASE_SIDE, gt + 0.5 + CFG.PITCH.RELEASE_HEIGHT, pz + 18.44 - CFG.PITCH.RELEASE_FORWARD]
			},
			zone: { cx: x, cy: gt + (CFG.ZONE.BOTTOM + CFG.ZONE.TOP) / 2, halfW: CFG.ZONE.WIDTH / 2, halfH: (CFG.ZONE.TOP - CFG.ZONE.BOTTOM) / 2, bottom: gt + CFG.ZONE.BOTTOM, top: gt + CFG.ZONE.TOP },
		}
	}
	function setupLane(sess, zoneFrame) {
		const pid = sess.pid
		const g = lane(sess)
		sess.lane = g
		sess.sel = 0
		U.call("setPosition", [pid, g.stand[0], g.stand[1], g.stand[2]])
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
		U.call("setCameraDirection", [pid, [0, -0.08, -1]])
		sess.aimId = mesh(sess, 0.07, 0.07, 0.01, [g.x, g.zone.cy, g.plateZ + 0.3], [255, 40, 40])
		if (zoneFrame) {
			const z = g.zone
			const W = [255, 255, 255]
			const T = 0.015
			const zz = g.plateZ
			const bar = function (a, b) {
				mesh(sess, Math.max(Math.abs(b[0] - a[0]), T), Math.max(Math.abs(b[1] - a[1]), T), T, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zz], W)
			}
			bar([z.cx - z.halfW, z.bottom], [z.cx + z.halfW, z.bottom])
			bar([z.cx - z.halfW, z.top], [z.cx + z.halfW, z.top])
			bar([z.cx - z.halfW, z.bottom], [z.cx - z.halfW, z.top])
			bar([z.cx + z.halfW, z.bottom], [z.cx + z.halfW, z.top])
		}
		mesh(sess, 0.432, 0.04, 0.3, [g.x, g.gt + 0.02, g.plateZ], [245, 245, 245], [120, 120, 120])
		pitchHud(sess)
	}
	function currentDef(sess) {
		const rep = Pitching.repertoire(sess.pid)
		return rep[((sess.sel % rep.length) + rep.length) % rep.length]
	}
	function pitchHud(sess) {
		const d = currentDef(sess)
		U.call("setClientOption", [sess.pid, "crosshairText", [{ str: "▶ " + Pitches.nameOf(d, sess.pid) + "  " + d.speed + "km/h", style: { color: "#ffd84a", fontWeight: "bold" } }, { str: L(sess.pid, "  ←→で球種", "  ←→ pitch"), style: { color: "#cccccc" } }]])
	}
	function updateAim(sess) {
		const g = sess.lane
		const f = U.call("getPlayerFacingInfo", [sess.pid], null)
		if (!f || !f.camPos || !f.dir || f.dir[2] > -0.05) return
		const s = (g.plateZ - f.camPos[2]) / f.dir[2]
		const x = U.clamp(f.camPos[0] + f.dir[0] * s, g.x - 0.9, g.x + 0.9)
		const y = U.clamp(f.camPos[1] + f.dir[1] * s, g.gt + 0.1, g.gt + 1.9)
		sess.aim = [x, y, g.plateZ]
		if (sess.aimId !== null) U.call("setPosition", [sess.aimId, x, y + CFG.MESH_Y_OFFSET, g.plateZ + 0.3])
	}
	// レーンで1球投げる。到達時に onArrive(arrive, traj, def)
	function laneThrow(sess, onArrive) {
		const t = U.now()
		if (sess.inFlight || t < (sess.nextAt || 0)) return false
		if (!sess.aim) updateAim(sess)
		if (!sess.aim) return false
		const pid = sess.pid
		const def = currentDef(sess)
		const hand = Pitching.hand(pid)
		const sc = CFG.PITCH.CONTROL_SCATTER * Profile.condMult(pid, "CONTROL_MULT")
		const target = [sess.aim[0] + U.rand(-sc, sc), sess.aim[1] + U.rand(-sc, sc), sess.lane.plateZ]
		const rel = sess.lane.release(hand)
		const traj = Pitches.buildTrajectory(def, { release: rel, target: target, hand: hand })
		const rec = Balls.spawn(rel, { trailColor: Pitches.color(def) })
		if (!rec) return false
		sess.balls.push(rec)
		sess.inFlight = true
		let arrived = false
		const t0 = t
		rec.update = function (r, now) {
			const p = Pitches.progressAt(traj, now - t0)
			if (!arrived && p >= 1) {
				arrived = true
				try {
					onArrive(traj.arrive, traj, def)
				} catch (e) {
					U.warn("mini.arrive", e)
				}
			}
			if (p >= traj.pEnd) {
				Balls.destroy(r, "caught")
				return
			}
			Balls.move(r, Pitches.pointAt(traj, p))
			Balls.trail(r)
		}
		rec.onDestroy.push(function () {
			sess.inFlight = false
			sess.nextAt = U.now() + 450
			const i = sess.balls.indexOf(rec)
			if (i !== -1) sess.balls.splice(i, 1)
		})
		const S = CFG.SOUNDS.RELEASE
		U.call("playSound", [pid, S[0], S[1], S[2]])
		return true
	}

	// ---------------- 1. 的あて ----------------
	const INIT = {}
	const TICK = {}
	const CLICK = {}
	const CELL = 0.3
	INIT.target = function (sess) {
		setupLane(sess, false)
		const g = sess.lane
		sess.data = { left: 12, panels: [] }
		const cols = [[255, 80, 80], [255, 170, 60], [255, 240, 80], [120, 230, 90], [80, 200, 255], [120, 120, 255], [200, 110, 255], [255, 120, 200], [240, 240, 240]]
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) {
				const cx = g.x + (c - 1) * CELL
				const cy = g.zone.cy + (1 - r) * CELL
				const id = mesh(sess, CELL - 0.03, CELL - 0.03, 0.04, [cx, cy, g.plateZ], cols[r * 3 + c], cols[r * 3 + c])
				sess.data.panels.push({ r: r, c: c, cx: cx, cy: cy, id: id, alive: true })
			}
		}
		// 外枠
		mesh(sess, CELL * 3 + 0.1, 0.05, 0.05, [g.x, g.zone.cy + CELL * 1.5 + 0.03, g.plateZ - 0.03], [30, 30, 30])
		mesh(sess, CELL * 3 + 0.1, 0.05, 0.05, [g.x, g.zone.cy - CELL * 1.5 - 0.03, g.plateZ - 0.03], [30, 30, 30])
	}
	CLICK.target = function (sess) {
		if (sess.data.left <= 0) return
		const ok = laneThrow(sess, function (a) {
			const d = sess.data
			d.left--
			const hits = []
			for (let i = 0; i < d.panels.length; i++) {
				const p = d.panels[i]
				if (!p.alive) continue
				const ex = Math.abs(a[0] - p.cx) - CELL / 2,
					ey = Math.abs(a[1] - p.cy) - CELL / 2
				// ボール半径分の当たり判定 → 境目なら2枚抜き
				if (ex <= CFG.BALL.SIZE * 0.35 && ey <= CFG.BALL.SIZE * 0.35) hits.push(p)
			}
			if (hits.length === 0) {
				miss(sess)
				flash(sess.pid, "middleTextUpper", "はずれ…", "Miss...", 800)
			} else {
				for (let j = 0; j < hits.length; j++) {
					hits[j].alive = false
					delMesh(sess, hits[j].id)
				}
				sound(sess.pid, CFG.SOUNDS.HIT_RING, 1.2)
				if (hits.length >= 2) {
					hit(sess, 30 * hits.length)
					flash(sess.pid, "middleTextUpper", hits.length + "枚抜き！！", hits.length + " panels at once!!", 1200)
				} else {
					hit(sess, 10)
					flash(sess.pid, "middleTextUpper", "ヒット！", "Hit!", 700)
				}
			}
			const alive = d.panels.filter(function (p) {
				return p.alive
			}).length
			if (alive === 0) {
				sess.score += 100 + d.left * 15
				flash(sess.pid, "middleTextUpper", "パーフェクト！！！", "PERFECT!!!", 2200)
				U.call("playParticleEffect", [{ presetId: "yellowFirecrackerLarge", pos1: a, pos2: [a[0] + 1, a[1] + 1, a[2] + 1] }])
				finish(sess, 1.2, "パーフェクト", "Perfect")
			} else if (d.left <= 0) finish(sess, 1, "残り " + alive + " 枚", alive + " panels left")
			refresh(sess)
		})
		if (!ok) return
	}

	// ---------------- 5. ブルペン ----------------
	INIT.bullpen = function (sess) {
		setupLane(sess, true)
		sess.data = { left: 10 }
		newMitt(sess)
	}
	function newMitt(sess) {
		const g = sess.lane
		const u = U.pick([-1, 0, 1]),
			w = U.pick([-1, 0, 1])
		sess.data.target = [g.x + u * g.zone.halfW * 0.7, g.zone.cy + w * g.zone.halfH * 0.7, g.plateZ]
		if (sess.data.mittId) delMesh(sess, sess.data.mittId)
		sess.data.mittId = mesh(sess, 0.2, 0.2, 0.06, [sess.data.target[0], sess.data.target[1], g.plateZ - 0.25], [150, 90, 40], [90, 50, 20])
	}
	CLICK.bullpen = function (sess) {
		if (sess.data.left <= 0) return
		laneThrow(sess, function (a, traj) {
			const d = sess.data
			d.left--
			const dist = Math.hypot(a[0] - d.target[0], a[1] - d.target[1])
			const speedBonus = Math.max(0, traj.kmh - 130) * 0.5
			sound(sess.pid, CFG.SOUNDS.CATCH, dist < 0.08 ? 1.4 : 1)
			if (dist < 0.08) {
				hit(sess, 30 + speedBonus)
				flash(sess.pid, "middleTextUpper", "ビタッ！！ " + traj.kmh + "km/h", "Bullseye!! " + traj.kmh + "km/h", 1100)
			} else if (dist < 0.18) {
				hit(sess, 15 + speedBonus)
				flash(sess.pid, "middleTextUpper", "ナイスボール " + traj.kmh + "km/h", "Nice pitch " + traj.kmh + "km/h", 900)
			} else if (dist < 0.3) {
				sess.score += 5
				miss(sess)
				flash(sess.pid, "middleTextUpper", "おしい", "Close", 800)
			} else {
				miss(sess)
				flash(sess.pid, "middleTextUpper", "ミットが動いた…", "Missed the mitt...", 800)
			}
			if (d.left <= 0) finish(sess, 1)
			else newMitt(sess)
			refresh(sess)
		})
	}

	// ---------------- 3. 実践投球練習（CPU打者） ----------------
	INIT.pitchprac = function (sess) {
		setupLane(sess, true)
		const g = sess.lane
		sess.data = { outs: 0, b: 0, s: 0, k: 0, hits: 0, runners: 0 }
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, "CPU"], null)
		if (id !== null && id !== undefined) {
			sess.meshes.push(id)
			U.call("setPosition", [id, g.x + 0.95, g.gt, g.plateZ])
			U.call("setEntityRotation", [id, 0, -Math.PI / 2, 0])
		}
	}
	CLICK.pitchprac = function (sess) {
		if (sess.data.outs >= 3) return
		laneThrow(sess, function (a, traj, def) {
			const d = sess.data
			const pid = sess.pid
			const z = sess.lane.zone
			const nx = (a[0] - z.cx) / z.halfW,
				ny = (a[1] - z.cy) / z.halfH
			const inZone = Math.abs(nx) <= 1.1 && Math.abs(ny) <= 1.1
			const edge = Math.min(1, Math.max(Math.abs(nx), Math.abs(ny)))
			const stuff = U.clamp((traj.kmh - 120) / 40 + (Math.abs(def.h) + Math.abs(def.v)) * 0.4 + (def.s || 0) * 0.4, 0, 1.5)
			const chase = Math.max(0.05, 0.35 - (Math.max(Math.abs(nx), Math.abs(ny)) - 1) * 0.5 + (def.v < -0.6 ? 0.15 : 0))
			const swing = Math.random() < (inZone ? 0.78 : chase)
			let msgJa = "",
				msgEn = ""
			if (!swing) {
				if (inZone) {
					d.s++
					msgJa = "見逃しストライク"
					msgEn = "Called strike"
				} else {
					d.b++
					msgJa = "ボール"
					msgEn = "Ball"
				}
			} else {
				const contact = U.clamp(0.82 - stuff * 0.3 - edge * 0.2 - (inZone ? 0 : 0.25), 0.15, 0.9)
				if (Math.random() > contact) {
					d.s++
					msgJa = "空振り！"
					msgEn = "Swing and miss!"
				} else if (Math.random() < 0.38) {
					if (d.s < 2) d.s++
					msgJa = "ファウル"
					msgEn = "Foul"
				} else {
					const hitP = U.clamp(0.36 - stuff * 0.12 + (1 - edge) * 0.12, 0.08, 0.5)
					if (Math.random() < hitP) {
						d.hits++
						d.runners++
						d.b = 0
						d.s = 0
						miss(sess)
						sess.score -= 10
						const hr = Math.random() < 0.12 * (1 - edge) + 0.02
						msgJa = hr ? "打たれた…ホームラン" : "ヒットを打たれた"
						msgEn = hr ? "Gave up a home run..." : "Gave up a hit"
						if (hr) sess.score -= 20
					} else {
						d.outs++
						d.b = 0
						d.s = 0
						hit(sess, 20)
						msgJa = U.pick(["ショートゴロ！アウト", "センターフライ！アウト", "セカンドゴロ！アウト", "サードライナー！アウト"])
						msgEn = U.pick(["Groundout to short!", "Flyout to center!", "Groundout to second!", "Lineout to third!"])
					}
				}
			}
			if (d.s >= 3) {
				d.outs++
				d.k++
				d.s = 0
				d.b = 0
				hit(sess, 35)
				msgJa = "三振！！"
				msgEn = "STRIKEOUT!!"
				sound(pid, CFG.SOUNDS.STRIKEOUT)
			} else if (d.b >= 4) {
				d.runners++
				d.b = 0
				d.s = 0
				miss(sess)
				sess.score -= 5
				msgJa = "フォアボール"
				msgEn = "Walk"
			}
			flash(pid, "middleTextUpper", msgJa, msgEn, 1000)
			flash(pid, "middleTextLower", "B" + d.b + " S" + d.s + " O" + d.outs + "  " + Pitches.nameOf(def, pid) + " " + traj.kmh + "km/h", 1400)
			if (d.outs >= 3) finish(sess, 1 + d.k * 0.05, d.k + "奪三振 / 被安打" + d.hits, d.k + " K / " + d.hits + " hits")
			else if (d.runners >= 5) finish(sess, 0.7, "KO…（走者5人）", "Knocked out (5 runners)")
			refresh(sess)
		})
	}

	// ---------------- 2・4. スタジアムの打撃系 ----------------
	function onFieldResult(pid, res) {
		const sess = sessions[pid]
		if (!sess || !sess.g.field || sess.state === "done") return
		const d = sess.data
		if (sess.g.id === "hrderby") {
			// ボール球は数えない（見逃せばOK）
			if (res.kind === "ball") return
			d.left--
			if (res.kind === "hr") {
				d.homers++
				d.best = Math.max(d.best, res.distM || 0)
				hit(sess, 100 + Math.max(0, (res.distM || 0) - 100))
				if (sess.combo >= 2) flash(pid, "middleTextLower", sess.combo + "連続ホームラン！！", sess.combo + " homers in a row!!", 1800)
			} else miss(sess)
			if (d.left <= 0) finish(sess, 1, d.homers + "本 / 最長 " + d.best + "m", d.homers + " HR / longest " + d.best + "m")
		} else {
			d.pitches++
			if (res.kind === "ball") {
				// 見逃しボールは何もしない
			} else if (res.kind === "strike" || res.kind === "foul") {
				if (res.kind === "strike" || d.strikes < 2) d.strikes++
				if (d.strikes >= 3) {
					d.outs++
					d.strikes = 0
					miss(sess)
					flash(pid, "middleTextUpper", "三振… " + d.outs + "アウト", "Strikeout... " + d.outs + " out", 1200)
				}
			} else if (res.kind === "out") {
				d.outs++
				d.strikes = 0
				miss(sess)
			} else {
				d.hits++
				d.strikes = 0
				hit(sess, { single: 10, double: 20, triple: 30, hr: 50 }[res.kind] || 10)
			}
			if (d.outs >= 3 || d.pitches >= 40) finish(sess, 1, d.hits + "安打", d.hits + " hits")
		}
		refresh(sess)
	}

	// ---------------- 6. ノック ----------------
	INIT.knock = function (sess) {
		const c = A(KNOCK_C[0], KNOCK_C[1])
		U.call("setPosition", [sess.pid, c[0], c[1], c[2]])
		U.call("setClientOptions", [sess.pid, { speedMultiplier: 1.2, canChange: false }])
		sess.data = { left: 10, phase: "wait", nextAt: U.now() + 1500 }
		U.call("setClientOption", [sess.pid, "crosshairText", ""])
	}
	function knockBall(sess) {
		const d = sess.data
		const home = A(KNOCK_C[0], KNOCK_C[1] - 21, 1)
		const tgt = A(KNOCK_C[0] + U.rand(-17, 17), KNOCK_C[1] + U.rand(-12, 14))
		const type = U.pick(["ground", "liner", "fly", "fly"])
		const la = type === "ground" ? U.rand(-4, 4) : type === "liner" ? U.rand(10, 16) : U.rand(38, 62)
		// 目標付近に落ちる初速を探す
		const dx = tgt[0] - home[0],
			dz = tgt[2] - home[2]
		const horiz = Math.sqrt(dx * dx + dz * dz)
		let v = type === "ground" ? 26 : Math.sqrt((horiz * 9.8) / Math.max(0.2, Math.sin(U.deg2rad(2 * la)))) * 1.08
		v = U.clamp(v, 12, 34)
		const lr = U.deg2rad(la)
		const vel = [(dx / horiz) * v * Math.cos(lr), v * Math.sin(lr), (dz / horiz) * v * Math.cos(lr)]
		const rec = Balls.spawn(home, { trailColor: [255, 255, 255] })
		if (!rec) return
		sess.balls.push(rec)
		d.phase = "ball"
		d.ballAt = U.now()
		d.landed = false
		d.rec = rec
		U.call("broadcastSound", [CFG.SOUNDS.HIT[0], 0.8, 1.1, { playerIdOrPos: home, maxHearDist: 60, refDistance: 10 }])
		flash(sess.pid, "middleTextUpper", type === "fly" ? "フライ！" : type === "liner" ? "ライナー！" : "ゴロ！", type === "fly" ? "Fly ball!" : type === "liner" ? "Line drive!" : "Grounder!", 900)
		rec.update = function (r, now, dt) {
			const sec = Math.min(dt, 100) / 1000
			Batting.stepPhysics(vel, sec)
			const p = U.add(r.pos, U.mul(vel, sec))
			const gt = Field.groundTop() + CFG.BALL.SIZE / 2
			if (p[1] <= gt) {
				p[1] = gt
				d.landed = true
				vel[1] = Math.abs(vel[1]) * 0.35
				vel[0] *= 0.75
				vel[2] *= 0.75
			}
			Balls.move(r, p)
			Balls.trail(r, [255, 255, 255], 3, 0.25)
			// 捕球判定：プレイヤーの近く & 低い位置
			const pp = U.call("getPosition", [sess.pid], null)
			if (pp && d.phase === "ball") {
				const hd = Math.hypot(pp[0] - p[0], pp[2] - p[2])
				if (hd < 1.7 && p[1] - pp[1] < 2.4) {
					const secs = (now - d.ballAt) / 1000
					d.phase = "throw"
					d.catchAt = now
					d.catchPts = (d.landed ? 10 : 25) + Math.max(0, 6 - secs) * 3
					sound(sess.pid, CFG.SOUNDS.CATCH)
					flash(sess.pid, "middleTextUpper", d.landed ? "捕球！ 赤い的へ向いてクリックで送球" : "ナイスキャッチ！！ 赤い的へ送球！", d.landed ? "Got it! Face the red target and click to throw" : "Great catch!! Throw to the red target!", 1500)
					Balls.destroy(r, "caught")
				}
			}
			if (now - d.ballAt > 7000 && d.phase === "ball") {
				d.phase = "wait"
				d.left--
				d.nextAt = now + 1000
				miss(sess)
				flash(sess.pid, "middleTextUpper", "取れなかった…", "Couldn't get it...", 900)
				Balls.destroy(r, "missed")
				if (d.left <= 0) finish(sess, 1)
				refresh(sess)
			}
		}
	}
	TICK.knock = function (sess, t) {
		const d = sess.data
		if (d.phase === "wait" && t >= d.nextAt && d.left > 0) knockBall(sess)
		if (d.phase === "throw" && t - d.catchAt > 6000) {
			d.phase = "wait"
			d.left--
			d.nextAt = t + 800
			miss(sess)
			flash(sess.pid, "middleTextUpper", "送球が遅い！", "Too slow to throw!", 900)
			if (d.left <= 0) finish(sess, 1)
			refresh(sess)
		}
	}
	CLICK.knock = function (sess) {
		const d = sess.data
		if (d.phase !== "throw") return
		const f = U.call("getPlayerFacingInfo", [sess.pid], null)
		const pp = U.call("getPosition", [sess.pid], null)
		if (!f || !pp) return
		const tgt = A(KNOCK_C[0], KNOCK_C[1] + 22, 2)
		const to = U.sub(tgt, [pp[0], pp[1] + 1.5, pp[2]])
		const ang = U.rad2deg(Math.acos(U.clamp((to[0] * f.dir[0] + to[1] * f.dir[1] + to[2] * f.dir[2]) / U.len(to), -1, 1)))
		const quick = Math.max(0, 3 - (U.now() - d.catchAt) / 1000) * 5
		d.left--
		d.phase = "wait"
		d.nextAt = U.now() + 1200
		// 送球の見た目（目標へ一直線）
		const rec = Balls.spawn([pp[0], pp[1] + 1.5, pp[2]], { trailColor: [255, 220, 120] })
		if (rec) {
			sess.balls.push(rec)
			const from = rec.pos.slice()
			const t0 = U.now()
			const dur = 500 + U.len(to) * 12
			const end = ang < 12 ? tgt : U.add(from, U.mul(U.sub([f.camPos[0] + f.dir[0] * 30, f.camPos[1] + f.dir[1] * 30, f.camPos[2] + f.dir[2] * 30], from), 1))
			rec.update = function (r, now) {
				const k = (now - t0) / dur
				if (k >= 1) return Balls.destroy(r, "thrown")
				const p = [from[0] + (end[0] - from[0]) * k, from[1] + (end[1] - from[1]) * k + Math.sin(Math.PI * k) * 1.2, from[2] + (end[2] - from[2]) * k]
				Balls.move(r, p)
				Balls.trail(r, [255, 220, 120], 3, 0.25)
			}
		}
		if (ang < 6) {
			hit(sess, d.catchPts + 20 + quick)
			flash(sess.pid, "middleTextUpper", "ストライク送球！！", "Perfect throw!!", 1100)
		} else if (ang < 12) {
			hit(sess, d.catchPts + 8 + quick)
			flash(sess.pid, "middleTextUpper", "ナイス送球！", "Nice throw!", 900)
		} else {
			sess.score += Math.round(d.catchPts / 2)
			miss(sess)
			flash(sess.pid, "middleTextUpper", "悪送球…", "Bad throw...", 900)
		}
		if (d.left <= 0) U.after(700, function () {
			finish(sess, 1)
		})
		refresh(sess)
	}

	// ---------------- 7. 盗塁 ----------------
	const LEAD_SAFE = 3.2 // これ以上リードしていると牽制でアウト
	INIT.steal = function (sess) {
		sess.data = { left: 5, base: 1, phase: "reset", outs: 0, safe: 0 }
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, L(sess.pid, "CPU投手", "CPU Pitcher")], null)
		if (id !== null && id !== undefined) {
			sess.meshes.push(id)
			const p = A(STEAL.p[0], STEAL.p[1])
			U.call("setPosition", [id, p[0], p[1], p[2]])
		}
		U.call("setClientOptions", [sess.pid, { speedMultiplier: 1.4, canChange: false }])
		U.call("setClientOption", [sess.pid, "crosshairText", ""])
		resetSteal(sess)
	}
	function basePos(n) {
		const b = n === 1 ? STEAL.b1 : n === 2 ? STEAL.b2 : STEAL.b3
		return A(b[0], b[1], 1)
	}
	function resetSteal(sess) {
		const d = sess.data
		const p = basePos(d.base)
		U.call("setPosition", [sess.pid, p[0], p[1], p[2]])
		d.phase = "lead"
		d.decideAt = U.now() + U.rand(1800, 4200)
		d.pickoffs = 0
		flash(sess.pid, "middleTextLower", "リードを取って、投球モーションでスタート！（離れすぎると牽制アウト）", "Take a lead, run on the pitch! (Too big a lead = picked off)", 2500)
	}
	function distToBase(sess, n) {
		const pp = U.call("getPosition", [sess.pid], null)
		if (!pp) return 0
		const b = basePos(n)
		return Math.hypot(pp[0] - b[0], pp[2] - b[2])
	}
	function stealResult(sess, safe, reaction) {
		const d = sess.data
		d.left--
		d.phase = "result"
		if (safe) {
			d.safe++
			const bonus = Math.max(0, (0.8 - reaction) * 40)
			hit(sess, 30 + bonus + (d.base === 2 ? 10 : 0))
			flash(sess.pid, "middleTextUpper", "セーフ！！（スタート " + U.round1(reaction) + "秒）", "SAFE!! (jump " + U.round1(reaction) + "s)", 1500)
			sound(sess.pid, CFG.SOUNDS.CHEER)
			d.base = d.base === 1 ? 2 : d.base === 2 ? 3 : 1
		} else {
			d.outs++
			miss(sess)
			sound(sess.pid, CFG.SOUNDS.STRIKEOUT)
			d.base = 1
		}
		refresh(sess)
		if (d.left <= 0) finish(sess, 1, d.safe + "回成功", d.safe + " steals")
		else
			U.after(1500, function () {
				if (sessions[sess.pid] === sess) resetSteal(sess)
			})
	}
	TICK.steal = function (sess, t) {
		const d = sess.data
		const lead = distToBase(sess, d.base)
		if (d.phase === "lead") {
			// モーション前に走り出したら牽制で刺される
			if (lead > 6) {
				flash(sess.pid, "middleTextUpper", "フライング！牽制でアウト", "Ran too early! Picked off", 1500)
				return stealResult(sess, false, 0)
			}
			if (t >= d.decideAt) {
				const pickoff = d.pickoffs < 2 && Math.random() < (lead > 2.5 ? 0.55 : 0.3)
				if (pickoff) {
					d.pickoffs++
					sound(sess.pid, CFG.SOUNDS.CATCH)
					if (lead > LEAD_SAFE) {
						flash(sess.pid, "middleTextUpper", "牽制！ アウト！", "Pickoff! OUT!", 1500)
						return stealResult(sess, false, 0)
					}
					flash(sess.pid, "middleTextUpper", "牽制！ セーフ（帰塁OK）", "Pickoff throw - safe!", 1000)
					d.decideAt = t + U.rand(1500, 3500)
				} else {
					d.phase = "run"
					d.motionAt = t
					d.leadAtMotion = lead
					d.startAt = 0
					// 捕手の送球が届くまで（塁間 27.43m を基準に、リードの分だけ短い）
					d.throwAt = t + 3400
					sound(sess.pid, CFG.SOUNDS.RELEASE)
					flash(sess.pid, "middleTextUpper", "投球モーション！ GO！", "Pitch! GO!", 900)
				}
			}
		} else if (d.phase === "run") {
			if (!d.startAt && lead > d.leadAtMotion + 0.8) d.startAt = t
			const nb = d.base === 3 ? 1 : d.base + 1
			if (d.base <= 2 && distToBase(sess, nb) < 1.4) return stealResult(sess, true, d.startAt ? (d.startAt - d.motionAt) / 1000 : 1)
			if (t >= d.throwAt) {
				flash(sess.pid, "middleTextUpper", d.startAt ? "タッチアウト！" : "スタートしなかった", d.startAt ? "Tagged out!" : "You didn't run", 1300)
				if (!d.startAt) {
					d.left--
					d.phase = "result"
					refresh(sess)
					if (d.left <= 0) finish(sess, 1, d.safe + "回成功", d.safe + " steals")
					else
						U.after(1200, function () {
							if (sessions[sess.pid] === sess) resetSteal(sess)
						})
					return
				}
				return stealResult(sess, false, 0)
			}
		}
	}

	// ---------------- 入力・tick ----------------
	function onClick(pid) {
		const sess = sessions[pid]
		if (!sess || sess.state === "done" || !CLICK[sess.g.id]) return
		CLICK[sess.g.id](sess)
	}
	function cyclePitch(pid, dir) {
		const sess = sessions[pid]
		if (!sess || !sess.lane) return
		sess.sel += dir
		pitchHud(sess)
		sound(pid, CFG.SOUNDS.UI)
	}
	function tick(t) {
		for (const pid in sessions) {
			const sess = sessions[pid]
			try {
				if (sess.lane) updateAim(sess)
				if (TICK[sess.g.id] && sess.state !== "done") TICK[sess.g.id](sess, t)
			} catch (e) {
				U.warn("mini." + sess.g.id, e)
			}
		}
	}

	return {
		list: list,
		title: title,
		start: start,
		stop: stop,
		activeOf: activeOf,
		hiscore: hiscore,
		onClick: onClick,
		cyclePitch: cyclePitch,
		onFieldResult: onFieldResult,
		buildAreas: buildAreas,
		tick: tick,
		knownMeshIds: function () {
			let out = []
			for (const pid in sessions) out = out.concat(sessions[pid].meshes)
			return out
		},
	}
})()
