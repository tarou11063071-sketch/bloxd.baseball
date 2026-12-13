// =====================================================================
// Bloxd Baseball — World Code (自動生成ファイル。編集は src/ で行い node build.js)
// Built: 2026-12-13T00:44:17.682Z
// Files: 00_utils.js, 01_config.js, 02_field.js, 03_ball.js, 04_pitches.js, 05_pitching.js, 06_batting.js, 07_profile.js, 08_game.js, 09_ui.js, 10_main.js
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

// ===== src/01_config.js =====
// =====================================================================
// 01_config.js — 全設定値（ここを書き換えるだけで調整できるようにする）
// 座標系: ホーム→マウンド(センター)方向が +Z、上が +Y。
//         捕手から見て 左(三塁側/レフト) が +X、右(一塁側/ライト) が -X。
// 長さの単位は 1ブロック。表示用の「m」は METERS_PER_BLOCK で換算。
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

		MOUND_DIST: 18, // ホーム→投手板
		MOUND_R: 3, // マウンド半径
		MOUND_HEIGHT: 0.5, // スラブ1段分
		BASE_DIST: 26, // 塁間
		INFIELD_R: 28, // マウンド中心からの内野土の半径
		HOME_CIRCLE_R: 4.5,
		BASE_PATH_W: 2.2,
		FENCE_LINE: 76, // 両翼フェンス距離
		FENCE_CENTER: 95, // センターフェンス距離
		FENCE_H: 4, // フェンス高さ（この上を越えたらホームラン）
		WARNING_TRACK: 3.5,
		POLE_H: 16,
		FOUL_W: 14, // ファウルグラウンドの幅
		BEHIND_HOME: 14, // ホーム後方の地面
		BACKSTOP_Z: -11, // バックネット
		BACKSTOP_HALF_W: 13,
		BACKSTOP_H: 8,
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
			BATTER_STAND: "Invisible Solid",
		},
	},

	// ---------------- ストライクゾーン（ホームベース上の3D枠） ----------------
	ZONE: {
		WIDTH: 1.4,
		BOTTOM: 0.75, // 地面からの高さ
		TOP: 2.35,
		DEPTH: 0.9,
		BAR: 0.03, // 白枠の太さ
		GRID: true, // 9分割の補助線
		BALL_TOLERANCE: 0.1, // ボールがかすればストライク
	},

	// メッシュの位置補正（Bloxd のメッシュ原点が中心でない場合にここで調整）
	MESH_Y_OFFSET: 0,

	// ---------------- ボール ----------------
	BALL: {
		SIZE: 0.2, // 0.18〜0.22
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
		TIME_K: 120, // 到達時間(秒) = TIME_K / 球速(km/h)  例: 150km/h → 0.8 秒
		GRAVITY: 2.4, // 見た目用の重力（遅い球ほど山なりになる）
		RELEASE_HEIGHT: 1.9, // マウンド上面からのリリース高さ
		RELEASE_SIDE: 0.45, // 利き腕側へのずれ
		RELEASE_FORWARD: 1.2, // 投手板より前でリリース
		CATCH_BACK: 1.0, // ホームベース中心から捕手ミットまで
		WINDUP_MS: 550, // CPU の投球モーション
		HUMAN_WINDUP_MS: 350,
		NEXT_PITCH_MS: 1600, // 結果表示→次の投球（テンポ重視：1.5〜2秒）
		AFTER_HIT_MS: 1700, // 打球の結果確定→次の投球
		AFTER_HR_MS: 3000, // ホームランの余韻
		FIRST_PITCH_MS: 1200, // 打席に入ってから初球まで
		CPU_STRIKE_RATE: 0.64,
		CONTROL_SCATTER: 0.06, // 人間投手の制球ブレ
		SPEED_JITTER: 2.5, // km/h のばらつき
	},

	// ---------------- 打撃 ----------------
	BAT: {
		EYE_BACK: 4.6, // ホームベース中心から何ブロック後ろに立つか（パワプロ視点）
		STAND_ON_BLOCK: true, // 1段高い透明ブロックに立って見下ろす視点にする
		CURSOR_W: 0.56, // ミートカーソル（通常）
		CURSOR_H: 0.4,
		POWER_CURSOR_SCALE: 0.72, // 右クリック=強振時のカーソル縮小率
		POWER_BONUS: 1.07, // 強振の飛距離ボーナス
		CORE_R: 0.24, // 芯の半径（カーソル正規化座標）
		LATENCY_COMP_MS: 110, // 通信遅延補正（/timing で各自調整可）
		JUST_MS: 40, // ジャスト判定
		HIT_WINDOW_MS: 150, // これより大きくずれたら空振り
		EARLY_WHIFF_MS: 230, // これより早いスイングは空振り（早すぎ）
		SPRAY_MAX_DEG: 52, // タイミング最大ずれ時の打球角度（45°超はファウル）
		EXIT_MIN: 22, // 打球初速（ブロック/秒）。芯で約45 → 約130m
		EXIT_RANGE: 20,
		CORE_BONUS: 1.08,
		GRAVITY: 16, // 打球の重力
		HIT_CAMERA: true, // 打球を追う中継カメラ
		HIT_CAMERA_MIN_SPEED: 26,
	},

	// 表示用：1ブロック = 何m（フェンス95ブロック → 約122m）
	METERS_PER_BLOCK: 1.28,

	// ---------------- 守備（簡易判定） ----------------
	FIELDERS: [
		// angle: センター方向0°、+ がレフト側。dist: ホームからの距離
		{ name: "投手", angle: 0, dist: 17, infield: true },
		{ name: "一塁手", angle: -36, dist: 26, infield: true },
		{ name: "二塁手", angle: -14, dist: 35, infield: true },
		{ name: "遊撃手", angle: 14, dist: 35, infield: true },
		{ name: "三塁手", angle: 36, dist: 26, infield: true },
		{ name: "左翼手", angle: 28, dist: 70, infield: false },
		{ name: "中堅手", angle: 0, dist: 78, infield: false },
		{ name: "右翼手", angle: -28, dist: 70, infield: false },
	],
	FIELDER_SPEED: 6.2, // 野手の走る速さ（ブロック/秒）
	FIELDER_REACT: 0.6, // 反応時間（秒）
	FIELDER_REACH: 2.0,
	GROUNDER_REACH: [0.8, 70], // ゴロ: 守備範囲 = a + b / 打球初速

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
	},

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
	function batterStand() {
		const back = Math.round(CFG.BAT.EYE_BACK)
		const y = CFG.BAT.STAND_ON_BLOCK ? gt() + 1 : gt()
		return [hx(), y, hz() - back]
	}
	function pitcherStand() {
		const m = moundTop()
		return [m[0], m[1], m[2] + 0.3]
	}
	function lobbySpot() {
		return [hx() + 7, gt(), hz() - 7]
	}
	function bbox() {
		const o = origin
		return {
			min: [o[0] - 72, o[1] - 2, o[2] - F.BEHIND_HOME - 2],
			max: [o[0] + 72, o[1] + F.POLE_H + 30, o[2] + F.FENCE_CENTER + F.SCOREBOARD_BACK + 3],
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
		const XMAX = 70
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
			// バッターボックス（右打席=+X側, 左打席=-X側）の白線
			const boxes = [
				[2, 4],
				[-4, -2],
			]
			for (let i = 0; i < boxes.length; i++) {
				const x1 = o[0] + boxes[i][0],
					x2 = o[0] + boxes[i][1]
				rect(x1, o[1], o[2] - 2, x2, o[1], o[2] - 2, B.LINE)
				rect(x1, o[1], o[2] + 2, x2, o[1], o[2] + 2, B.LINE)
				rect(x1, o[1], o[2] - 2, x1, o[1], o[2] + 2, B.LINE)
				rect(x2, o[1], o[2] - 2, x2, o[1], o[2] + 2, B.LINE)
			}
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
					if (Math.sqrt(dx * dx + dz * dz) <= R + 0.2) block1(o[0] + dx, o[1] + 1, o[2] + F.MOUND_DIST + dz, B.MOUND)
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

		// 6) バックネット、打者の立ち位置（透明ブロック）
		steps.push(function () {
			const z = o[2] + F.BACKSTOP_Z
			rect(o[0] - F.BACKSTOP_HALF_W, o[1] + 1, z, o[0] + F.BACKSTOP_HALF_W, o[1] + F.BACKSTOP_H, z, B.BACKSTOP)
			if (CFG.BAT.STAND_ON_BLOCK) {
				block1(o[0], o[1] + 1, o[2] - Math.round(CFG.BAT.EYE_BACK), B.BATTER_STAND)
			}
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
	function bar(a, b, t, diffuse, emissive) {
		const w = Math.max(Math.abs(b[0] - a[0]), t)
		const h = Math.max(Math.abs(b[1] - a[1]), t)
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
		// ホームベース（五角形 ≒ 長方形 + 45°回転した正方形）
		const g0 = gt()
		mkBox(CFG.ZONE.WIDTH, 0.05, 0.7, [hx(), g0 + 0.03, hz() + 0.25], [245, 245, 245], [120, 120, 120])
		const tip = mkBox(0.99, 0.049, 0.99, [hx(), g0 + 0.03, hz() - 0.1], [245, 245, 245], [120, 120, 120])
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
		const all = players.concat(known, extra, extra2, aliveIds())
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
		{ key: "fast", name: "速球" },
		{ key: "slide", name: "スライダー方向" },
		{ key: "curve", name: "カーブ方向" },
		{ key: "fall", name: "フォーク方向" },
		{ key: "sink", name: "シンカー方向" },
		{ key: "shoot", name: "シュート方向" },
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
	function dirName(key) {
		for (let i = 0; i < DIRS.length; i++) if (DIRS[i].key === key) return DIRS[i].name
		return key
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
	function describeCustom(c) {
		const s = sanitizeCustom(c)
		return "元:" + get(s.base).name + " " + s.speed + "km/h 変化量Lv" + s.lv + " キレ" + s.kire + " 重さ" + s.weight + " 揺れ" + s.wobble
	}

	// ---------------- 軌道 ----------------
	// opts: { release:[x,y,z], target:[x,y,z], hand:+1/-1 }
	function buildTrajectory(def, opts) {
		const hand = opts.hand || 1
		const kmh = Math.round(def.speed + U.rand(-1, 1) * CFG.PITCH.SPEED_JITTER)
		const T = Math.max(0.35, CFG.PITCH.TIME_K / kmh) // 秒
		let h = def.h,
			v = def.v
		if (def.moving) {
			h = U.rand(-0.2, 0.2)
			v = U.rand(-0.16, 0.04)
		}
		// 右投手のスライダー方向(グラブ側)は捕手から見て右 = -X
		const brk = [-h * hand, v, 0]
		const P0 = opts.release.slice()
		const P1 = opts.target.slice()
		const Q1 = U.sub(P1, brk)
		// ナックル系の揺れ（毎球ランダム）
		const wob = def.wob || 0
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
		if (b) U.flash(b, "middleTextLower", pitcherId ? "投手 投球モーション…" : "CPU 投球モーション…", ms)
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
			U.flash(pid, "middleTextLower", "まだ投げられません（前の投球の判定中）", 700)
			return
		}
		if (!aimPoint) updateAim()
		if (!aimPoint) {
			U.flash(pid, "middleTextLower", "ホームベースの方を向いて狙いを定めてください", 1200)
			return
		}
		const def = currentPitch(pid)
		const sc = CFG.PITCH.CONTROL_SCATTER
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
//  - 打席に入るとホームベース後方・少し高い位置からの打者視点に固定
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
	function enter(pid) {
		batter = pid
		const s = Field.batterStand()
		U.call("setPosition", [pid, s[0], s[1], s[2]])
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false, crosshairText: "" }])
		// ゾーン中央を見下ろす向き
		const z = Field.zone()
		U.call("setCameraDirection", [pid, [0, z.cy - (s[1] + 1.6), z.z - s[2]]])
		createCursor()
		updateCursor()
	}
	function exit(pid) {
		if (batter !== pid) return
		batter = null
		deleteCursor()
		resetCamera(pid)
		U.call("setClientOptionToDefault", [pid, "speedMultiplier"])
		U.call("setClientOptionToDefault", [pid, "jumpAmount"])
		U.call("setClientOptionToDefault", [pid, "canChange"])
		U.call("setClientOption", [pid, "crosshairText", ""])
	}
	function enforceStand() {
		if (batter === null) return
		const p = U.call("getPosition", [batter], null)
		const s = Field.batterStand()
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
		const timingText = e < -C.JUST_MS ? (e < -C.HIT_WINDOW_MS ? "早すぎ！" : "早い") : e > C.JUST_MS ? (e > C.HIT_WINDOW_MS ? "遅すぎ！" : "遅い") : "ジャスト！"
		if (e < -C.EARLY_WHIFF_MS || Math.abs(e) > C.HIT_WINDOW_MS || !cursor) {
			U.flash(pid, "middleTextUpper", "空振り！", 900)
			U.flash(pid, "middleTextLower", "タイミング: " + timingText, 1100)
			return
		}
		const a = live.traj.arrive
		const k = power ? C.POWER_CURSOR_SCALE : 1
		const hw = (C.CURSOR_W / 2) * k + CFG.BALL.SIZE * 0.3
		const hh = (C.CURSOR_H / 2) * k + CFG.BALL.SIZE * 0.3
		const dxn = (a[0] - cursor.x) / hw
		const dyn = (a[1] - cursor.y) / hh // + = ボールがカーソルより上（カーソルが下）→ フライ
		if (Math.abs(dxn) > 1 || Math.abs(dyn) > 1) {
			U.flash(pid, "middleTextUpper", "空振り！", 900)
			U.flash(pid, "middleTextLower", "カーソルがボールから外れています（" + timingText + "）", 1100)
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
		U.flash(pid, "middleTextLower", (h.core ? "芯でとらえた！ " : "") + "タイミング: " + h.timingText + (h.power ? "（強振）" : ""), 1400)
		if (C.HIT_CAMERA && v >= C.HIT_CAMERA_MIN_SPEED && la > 5 && !tip) startCamera(pid, rec.id)
		if (tip) finish({ kind: "foul", label: "ファウルチップ" })
	}

	function startCamera(pid, ballId) {
		const hm = Field.home()
		U.call("setClientOption", [pid, "gameCamera", { mode: "fixed", position: [hm[0], hm[1] + 7, hm[2] - 8], lookAt: ballId, blendInMs: 200 }])
		camFor = pid
	}
	function resetCamera(pid) {
		if (camFor !== pid) return
		camFor = null
		U.call("setClientOption", [pid, "gameCamera", { mode: "default", blendInMs: 250 }])
	}

	function battedUpdate(rec, t, dt) {
		const s = active
		if (!s || s.rec !== rec) return
		const sec = Math.min(dt, 100) / 1000
		const g = C.GRAVITY
		s.vel[1] -= g * sec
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
					finish({ kind: "double", label: "フェンス直撃！ツーベース！", bases: 2, distM: Math.round(pol.r * CFG.METERS_PER_BLOCK) })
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
			s.vel[1] = Math.abs(s.vel[1]) * 0.4
			s.vel[0] *= 0.7
			s.vel[2] *= 0.7
			if (s.bounces >= 3 || U.len(s.vel) < 2) {
				if (!s.killAt) s.killAt = t + 250
			}
		}
		// バックネットより後ろ / 場外へ落下
		if (p[2] < Field.home()[2] + CFG.FIELD.BACKSTOP_Z || p[1] < gt - 6) {
			if (!s.result) finish({ kind: "foul", label: "ファウル" })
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
	function judgeLanding(p, s, t) {
		const pol = Field.polarOf(p)
		const distM = Math.round(pol.r * CFG.METERS_PER_BLOCK)
		if (Math.abs(pol.th) > 45) return { kind: "foul", label: "ファウル", distM: distM }
		const v = s.v
		const fs = CFG.FIELDERS
		if (s.launch < 10) {
			// ゴロ：打球の進路に内野手がいればアウト
			if (v < 17 && Math.random() < 0.8) return { kind: "out", label: "ボテボテのゴロ…アウト", distM: distM }
			const reach = CFG.GROUNDER_REACH[0] + CFG.GROUNDER_REACH[1] / Math.max(10, v)
			let best = null
			for (let i = 0; i < fs.length; i++) {
				if (!fs[i].infield) continue
				const d = Math.abs(s.spray - fs[i].angle)
				if (d > 60) continue
				const lateral = fs[i].dist * Math.sin(U.deg2rad(d))
				if (lateral <= reach && (!best || lateral < best.l)) best = { f: fs[i], l: lateral }
			}
			if (best) return { kind: "out", label: best.f.name + "ゴロ アウト", distM: distM }
			if (v > 40 && Math.abs(s.spray) > 37) return { kind: "double", label: "線際を破るツーベース！", bases: 2, distM: distM }
			return { kind: "single", label: "ゴロで抜けた！ヒット！", bases: 1, distM: distM }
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
			const kind = s.launch > 50 ? "ポップフライ" : s.launch > 22 ? "フライ" : "ライナー"
			return { kind: "out", label: best.f.name + "への" + kind + " アウト", distM: distM }
		}
		if (pol.r < 45) return { kind: "single", label: "ポテンヒット！", bases: 1, distM: distM }
		if (pol.r > 82 && Math.abs(pol.th) > 15) return { kind: "triple", label: "スリーベースヒット！！", bases: 3, distM: distM }
		if (pol.r >= 68 || (best && best.m > 9)) return { kind: "double", label: "ツーベースヒット！", bases: 2, distM: distM }
		return { kind: "single", label: "クリーンヒット！", bases: 1, distM: distM }
	}

	function homeRun(p, s) {
		// 着地点を放物線から予測して飛距離を出す
		const g = C.GRAVITY
		const gt = Field.groundTop()
		const vy = s.vel[1],
			dy = p[1] - gt
		const tt = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, dy))) / g
		const vh = Math.sqrt(s.vel[0] * s.vel[0] + s.vel[2] * s.vel[2])
		const total = Field.polarOf(p).r + vh * tt
		const distM = Math.round(total * CFG.METERS_PER_BLOCK)
		const nearPole = Math.abs(Field.polarOf(p).th) > 43
		finish({ kind: "hr", label: nearPole ? "ポール際！ホームラン！！" : "ホームラン！！", bases: 4, distM: distM })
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
		U.call("sendFlyingMiddleMessage", [pid, "飛距離 " + distM + "m", 30, 2200])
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
		const d = { xp: p.xp, coin: p.coin, owned: p.owned, loadout: p.loadout, customs: p.customs, stats: p.stats }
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
		if (!d) return { ok: false, msg: "その球種はありません" }
		if (isOwned(pid, key)) return { ok: false, msg: d.name + " は解放済みです" }
		const cost = unlockCost(pid)
		if (p.xp < cost) return { ok: false, msg: "XPが足りません（必要 " + cost + " / 所持 " + p.xp + "）" }
		p.xp -= cost
		p.owned.push(key)
		// 空きがあれば自動で持ち球に入れる
		if (canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: d.name + " を解放！（-" + cost + "XP）次の解放は " + unlockCost(pid) + "XP" }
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
		if (!d) return { ok: false, msg: "未所持の球種です" }
		if (p.loadout.indexOf(key) !== -1) return { ok: false, msg: "装備済みです" }
		if (p.loadout.length >= MAX_LOADOUT) return { ok: false, msg: "持ち球は最大" + MAX_LOADOUT + "球種です" }
		if (dirCount(pid, d.dir) >= MAX_PER_DIR) return { ok: false, msg: Pitches.dirName(d.dir) + "はすでに" + MAX_PER_DIR + "球種です（1方向最大" + MAX_PER_DIR + "）" }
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
			if (p.loadout.length <= 1) return { ok: false, msg: "持ち球を0にはできません" }
			p.loadout.splice(i, 1)
			save(pid)
			return { ok: true, msg: defOf(pid, key).name + " を外しました" }
		}
		const c = canEquip(pid, key)
		if (!c.ok) return c
		p.loadout.push(key)
		save(pid)
		return { ok: true, msg: defOf(pid, key).name + " を持ち球に入れました（" + p.loadout.length + "/" + MAX_LOADOUT + "）" }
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
		if (!(slot >= 0 && slot < CFG.CUSTOM_SLOTS)) return { ok: false, msg: "スロット番号が不正です" }
		const c = Pitches.sanitizeCustom(params)
		if (!isOwned(pid, c.base)) return { ok: false, msg: "元にする球種（" + Pitches.get(c.base).name + "）が未解放です" }
		const isNew = !p.customs[slot]
		const cost = priceFor(pid, slot, c)
		if (p.coin < cost) return { ok: false, msg: "コインが足りません（必要 " + cost + " / 所持 " + p.coin + "）" }
		p.coin -= cost
		p.customs[slot] = c
		const key = "custom" + slot
		// 方向が変わった改造で枠超過しないよう持ち球を整理
		p.loadout = validLoadout(pid, p.loadout)
		if (isNew && canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: "「" + c.name + "」を" + (isNew ? "作成" : "改造") + "しました！（-" + cost + "コイン）" }
	}
	function deleteCustom(pid, slot) {
		const p = get(pid)
		if (!p.customs[slot]) return { ok: false, msg: "そのスロットは空です" }
		const name = p.customs[slot].name
		p.customs[slot] = null
		p.loadout = validLoadout(pid, p.loadout)
		save(pid)
		return { ok: true, msg: "「" + name + "」を削除しました" }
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
		if (coin) parts.push("+" + coin + " コイン")
		U.call("sendFlyingMiddleMessage", [pid, parts.join("  "), 60, 1300])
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
		stats: stats,
		MAX_PER_DIR: MAX_PER_DIR,
		MAX_LOADOUT: MAX_LOADOUT,
	}
})()

// ===== src/08_game.js =====
// =====================================================================
// 08_game.js — 試合進行（打者/投手/順番待ち・カウント・結果・報酬）
// =====================================================================

const Game = (function () {
	let batterId = null
	let queue = []
	let count = { b: 0, s: 0, o: 0 }
	let inning = 1
	const cpuModes = {} // pid -> "random" | "p:<key>" | "c:<slot>" | "draft"
	const strikeRates = {}

	function batter() {
		return batterId
	}
	function cpuMode(pid) {
		return cpuModes[pid] || "random"
	}
	function setCpuMode(pid, m) {
		cpuModes[pid] = m
	}
	function cpuStrikeRate(pid) {
		return strikeRates[pid] || CFG.PITCH.CPU_STRIKE_RATE
	}
	function setStrikeRate(pid, r) {
		strikeRates[pid] = r
	}
	function getCount() {
		return { b: count.b, s: count.s, o: count.o, inning: inning }
	}
	function queueOf() {
		return queue.slice()
	}
	function name(pid) {
		return U.call("getEntityName", [pid], "プレイヤー") || "プレイヤー"
	}

	// ---------------- 役割 ----------------
	function requestBat(pid) {
		if (!Field.isReady()) {
			U.call("sendMessage", [pid, "⚾ 球場の準備中です。少し待ってね（生成 " + Math.floor(Field.progress() * 100) + "%）", { color: "#ffd84a" }])
			return
		}
		if (batterId === pid) return
		if (Pitching.human() === pid) leaveRole(pid, true)
		if (batterId === null) {
			startBatter(pid)
		} else if (queue.indexOf(pid) === -1) {
			queue.push(pid)
			UI.setRole(pid, "queue")
			U.call("sendMessage", [pid, "⚾ 打席待ちに並びました（" + queue.length + "番目）", { color: "#9fd3ff" }])
		}
	}
	function startBatter(pid) {
		batterId = pid
		resetCount(true)
		Batting.enter(pid)
		UI.setRole(pid, "batter")
		Pitching.scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
		UI.flashAll("middleTextUpper", name(pid) + " が打席に入りました", 1500)
		UI.showBatterHelp(pid)
		updateBoard()
	}
	function endBatter() {
		const pid = batterId
		if (pid === null) return
		batterId = null
		Pitching.abort()
		Batting.exit(pid)
		if (U.isPlayerOnline(pid)) {
			UI.setRole(pid, "none")
			teleportLobby(pid)
		}
		if (queue.length > 0) {
			const next = queue.shift()
			U.after(600, function () {
				if (U.isPlayerOnline(next) && batterId === null) startBatter(next)
			})
		}
		updateBoard()
	}
	function requestPitch(pid) {
		if (!Field.isReady()) {
			U.call("sendMessage", [pid, "⚾ 球場の準備中です", { color: "#ffd84a" }])
			return
		}
		const h = Pitching.human()
		if (h !== null && h !== pid) {
			U.call("sendMessage", [pid, "⚾ マウンドには " + name(h) + " がいます", { color: "#ff9f9f" }])
			return
		}
		if (h === pid) return
		if (batterId === pid) endBatter()
		removeFromQueue(pid)
		Pitching.setHuman(pid)
		const s = Field.pitcherStand()
		U.call("setPosition", [pid, s[0], s[1], s[2]])
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
		U.call("setCameraDirection", [pid, [0, -0.08, -1]])
		UI.setRole(pid, "pitcher")
		UI.showPitcherHelp(pid)
		UI.flashAll("middleTextUpper", name(pid) + " がマウンドへ！", 1500)
	}
	function removeFromQueue(pid) {
		const i = queue.indexOf(pid)
		if (i !== -1) queue.splice(i, 1)
	}
	function leaveRole(pid, silent) {
		if (batterId === pid) {
			endBatter()
		} else if (Pitching.human() === pid) {
			Pitching.abort()
			Pitching.clearHuman()
			U.call("setClientOptionToDefault", [pid, "speedMultiplier"])
			U.call("setClientOptionToDefault", [pid, "jumpAmount"])
			U.call("setClientOptionToDefault", [pid, "canChange"])
			U.call("setClientOption", [pid, "crosshairText", ""])
			UI.setRole(pid, "none")
			if (!silent) teleportLobby(pid)
		} else if (queue.indexOf(pid) !== -1) {
			removeFromQueue(pid)
			UI.setRole(pid, "none")
		}
	}
	function teleportLobby(pid) {
		if (!Field.getOrigin()) return
		const l = Field.lobbySpot()
		U.call("setPosition", [pid, l[0], l[1], l[2]])
	}

	// ---------------- カウント ----------------
	function resetCount(includeOuts) {
		count.b = 0
		count.s = 0
		if (includeOuts) {
			count.o = 0
			inning = 1
		}
	}
	function updateBoard() {
		Field.setLamps(count.b, count.s, count.o)
		UI.refreshAllHud()
	}
	function tell(pids, option, text, ms) {
		for (let i = 0; i < pids.length; i++) if (pids[i]) U.flash(pids[i], option, text, ms)
	}
	function pitchInfo(live) {
		return live.def.name + "  " + live.traj.kmh + "km/h"
	}

	// 打者が打たなかった投球の結果
	function onPitchResult(live, outcome, inZone) {
		const b = live.batterId
		const pp = live.pitcherId
		const who = [b, pp]
		tell(who, "middleTextLower", pitchInfo(live), 1500)
		// 打者不在（投球練習）
		if (b === null || b !== batterId) {
			tell([pp], "middleTextUpper", inZone ? "ストライク！" : "ボール", 1000)
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS - 400)
			return
		}
		let next = CFG.PITCH.NEXT_PITCH_MS
		if (outcome === "ball") {
			count.b++
			if (count.b >= 4) {
				tell(who, "middleTextUpper", "フォアボール", 1400)
				Profile.stats(b).bb++
				Profile.reward(b, 5, 3)
				endPA()
			} else tell(who, "middleTextUpper", "ボール", 900)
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
				if (pp) {
					Profile.stats(pp).pk++
					Profile.reward(pp, 20, 12)
				}
				const K = CFG.SOUNDS.STRIKEOUT
				U.call("playSound", [b, K[0], K[1], K[2]])
				tell(who, "middleTextUpper", outcome === "swinging" ? "空振り三振！" : "見逃し三振！", 1400)
				endPA()
				next += 300
			} else {
				tell(who, "middleTextUpper", outcome === "swinging" ? "空振り！ストライク" : "ストライク！", 900)
			}
		}
		updateBoard()
		Pitching.scheduleNext(next)
	}

	// 打球の結果
	function onBattedResult(s, res) {
		const b = s.pid
		const pp = s.pitcherId
		const who = [b, pp]
		const info = s.def.name + " " + s.kmh + "km/h"
		const distTxt = res.distM ? "（" + res.distM + "m）" : ""
		let next = CFG.PITCH.AFTER_HIT_MS
		if (b !== batterId) {
			Pitching.scheduleNext(next)
			return
		}
		const st = Profile.stats(b)
		if (res.kind === "foul") {
			if (count.s < 2) count.s++
			const F = CFG.SOUNDS.FOUL
			U.call("playSound", [b, F[0], F[1], F[2]])
			tell(who, "middleTextUpper", res.label, 900)
			tell(who, "middleTextLower", info, 1300)
			next = CFG.PITCH.NEXT_PITCH_MS
		} else if (res.kind === "out") {
			count.o++
			st.ab++
			tell(who, "middleTextUpper", res.label, 1400)
			tell(who, "middleTextLower", info + distTxt, 1500)
			Profile.reward(b, 3, 2)
			if (pp) {
				Profile.stats(pp).pout++
				Profile.reward(pp, 10, 6)
			}
			endPA()
		} else {
			st.ab++
			st.h++
			if (res.distM && res.distM > st.best) st.best = res.distM
			if (res.kind === "hr") {
				st.hr++
				next = CFG.PITCH.AFTER_HR_MS
				tell(who, "middleTextUpper", res.label, 2600)
				tell(who, "middleTextLower", "飛距離 " + res.distM + "m  ／ " + info, 2800)
				U.call("broadcastMessage", ["🎆 " + name(b) + " のホームラン！ 飛距離 " + res.distM + "m（" + s.def.name + "）", { color: "#ffd84a" }])
				Profile.reward(b, 40, 30)
			} else {
				const R = { single: [15, 10], double: [20, 14], triple: [25, 18] }[res.kind] || [15, 10]
				const C = CFG.SOUNDS.CHEER
				U.call("playSound", [b, C[0], C[1] * 0.6, C[2]])
				tell(who, "middleTextUpper", res.label, 1500)
				tell(who, "middleTextLower", info + distTxt, 1600)
				Profile.reward(b, R[0], R[1])
			}
			endPA()
		}
		updateBoard()
		Pitching.scheduleNext(next)
	}

	// 打席終了
	function endPA() {
		count.b = 0
		count.s = 0
		if (count.o >= 3) {
			count.o = 0
			inning++
			U.after(900, function () {
				UI.flashAll("middleTextUpper", "スリーアウト！チェンジ", 1300)
			})
		}
		if (batterId) Profile.save(batterId)
		// 順番待ちがいれば交代
		if (queue.length > 0 && batterId !== null) {
			U.after(1200, function () {
				if (batterId !== null && queue.length > 0) endBatter()
			})
		}
	}

	// ---------------- 参加/退出 ----------------
	function onJoin(pid) {
		Profile.load(pid)
		UI.setRole(pid, "none")
		if (CFG.TELEPORT_ON_JOIN && Field.state() === "built") U.after(500, function () {
			teleportLobby(pid)
		})
	}
	function onLeave(pid) {
		leaveRole(pid, true)
		removeFromQueue(pid)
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
		onPitchResult: onPitchResult,
		onBattedResult: onBattedResult,
		onJoin: onJoin,
		onLeave: onLeave,
		name: name,
		updateBoard: updateBoard,
	}
})()

// ===== src/09_ui.js =====
// =====================================================================
// 09_ui.js — HUD・操作ボタン・専用UI（ショップ画面を利用）
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue
	const drafts = {} // pid -> ラボの編集中データ
	const K = CFG.KEYS
	const CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu"

	// ---------------- 役割とボタン ----------------
	function buttons(role) {
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: "変化球ラボ / 球種解放 / 持ち球" }
		if (role === "batter")
			return [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: "スイング（左クリックでもOK・右クリック=強振）" },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: "右打ち/左打ち 切替" },
				{ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: "CPUの球種を切替" },
				{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "打席を外す" },
				lab,
			]
		if (role === "pitcher")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: "前の球種" },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: "次の球種" },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: "右投げ/左投げ 切替" },
				{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "マウンドを降りる" },
				lab,
			]
		if (role === "queue") return [{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "打席待ちをやめる" }, lab]
		return [
			{ id: "bat", icon: "baseball-bat-ball", keycode: K.BAT, description: "打席に入る（CPU投手が投げてくれる）" },
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: "マウンドへ（投手になる）" },
			lab,
		]
	}
	function setRole(pid, role) {
		roles[pid] = role
		U.call("setClientOption", [pid, "customButtons", buttons(role)])
		if (role !== "pitcher") U.call("setClientOption", [pid, "crosshairText", ""])
		else refreshPitcherHud(pid)
		refreshHud(pid)
	}
	function role(pid) {
		return roles[pid] || "none"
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
		lines.push({ str: "B " + dots(c.b, 3) + "\n", style: { color: "#7cff6b" } })
		lines.push({ str: "S " + dots(c.s, 2) + "\n", style: { color: "#ffe14a" } })
		lines.push({ str: "O " + dots(c.o, 2) + "\n", style: { color: "#ff6b6b" } })
		lines.push({ str: "打者: " + (b ? Game.name(b) : "-") + "  投手: " + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		lines.push({ str: "打率 " + avg(st) + "  " + st.h + "安打 " + st.hr + "本塁打\n", style: { color: "#ffffff" } })
		lines.push({ str: "最長 " + st.best + "m  三振 " + st.k + "  奪三振 " + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: "XP " + p.xp + "  コイン " + p.coin + "\n", style: { color: "#9fd3ff" } })
		lines.push({ str: "持ち球 " + p.loadout.length + "/" + Profile.MAX_LOADOUT + "  次の解放 " + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? "右打席" : "左打席") + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: "タイミング補正 " + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: "打席待ち " + (Game.queue().indexOf(pid) + 1) + "番目", style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: "[B]打席  [M]マウンド  [L]ラボ", style: { color: "#888888" } })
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
				{ str: "▶ " + d.name, style: { color: "#ffd84a", fontWeight: "bold" } },
				{ str: "  " + d.speed + "km/h [" + Pitches.dirName(d.dir) + "] " + (idx + 1) + "/" + rep.length + (Pitching.hand(pid) === 1 ? " 右投" : " 左投"), style: { color: "#ffffff" } },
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
		msg(pid, "⚾ 打席に入りました！ 視点を動かすと黄色いミートカーソルが動きます。", "#ffd84a")
		msg(pid, "・左クリック/Space=ミート打ち  右クリック=強振（オレンジ枠内で当てると飛ぶ）", "#ffffff")
		msg(pid, "・早く振る=引っ張り / 遅く振る=流し。カーソルがボールより上=ゴロ、下=フライ、芯=ホームラン！", "#ffffff")
		msg(pid, "・[C]でCPUの球種切替、[H]で左右打席、[X]で打席を外す。ズレる時は /timing +20 などで補正。", "#bbbbbb")
	}
	function showPitcherHelp(pid) {
		msg(pid, "⚾ マウンドに上がりました！ 視点で赤い狙いマーカー（自分だけ見える）を動かし、クリックで投球。", "#ffd84a")
		msg(pid, "・← → で持ち球を切替（[L]→持ち球 で編成。1方向2球種・最大12球種）、[H]で右投げ/左投げ、[X]で降板。", "#ffffff")
	}
	function showHelp(pid) {
		msg(pid, "⚾ Bloxd Baseball " + CFG.VERSION + " コマンド一覧", "#ffd84a")
		msg(pid, "/bat 打席へ  /pitch マウンドへ  /leave 降りる  /lab 変化球ラボ  /hand 左右切替", "#ffffff")
		msg(pid, "/cpu <球種名|random>  /timing <+ms|-ms>  /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "#ffffff")
		msg(pid, "/unlock <球種名>  /equip <球種名>  /status  /clearballs [all]  /buildfield（今いる場所に球場を作り直す）", "#ffffff")
	}

	// ---------------- CPU モード ----------------
	function cpuModeOptions(pid) {
		const opts = [{ label: "ランダム（全20種+α）", mode: "random" }]
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) opts.push({ label: ps[i].name, mode: "p:" + ps[i].key })
		const cs = Profile.get(pid).customs
		for (let j = 0; j < cs.length; j++) if (cs[j]) opts.push({ label: "★" + cs[j].name, mode: "c:" + j })
		opts.push({ label: "ラボの試作球", mode: "draft" })
		return opts
	}
	function cpuModeLabel(pid) {
		const m = Game.cpuMode(pid)
		const o = cpuModeOptions(pid)
		for (let i = 0; i < o.length; i++) if (o[i].mode === m) return o[i].label
		return "ランダム"
	}
	function cycleCpuMode(pid) {
		const o = cpuModeOptions(pid)
		let i = 0
		for (let k = 0; k < o.length; k++) if (o[k].mode === Game.cpuMode(pid)) i = k
		const n = o[(i + 1) % o.length]
		Game.setCpuMode(pid, n.mode)
		U.flash(pid, "middleTextLower", "CPUの球種: " + n.label, 1200)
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
		for (let i = 0; i < ps.length; i++) if (Profile.isOwned(pid, ps[i].key)) out.push({ label: ps[i].name + " [" + Pitches.dirName(ps[i].dir) + "]", key: ps[i].key })
		return out
	}
	function slotOptions(pid) {
		const cs = Profile.get(pid).customs
		const out = []
		for (let i = 0; i < cs.length; i++) out.push("スロット" + (i + 1) + (cs[i] ? "：" + cs[i].name : "（空き）"))
		return out
	}
	function range(prefix, a, b) {
		const out = []
		for (let i = a; i <= b; i++) out.push(prefix + i)
		return out
	}
	function pitchDesc(def) {
		const h = def.h === 0 ? "横0" : def.h > 0 ? "スライダー方向" + U.round1(def.h * 10) : "シュート方向" + U.round1(-def.h * 10)
		const v = def.v === 0 ? "縦0" : def.v > 0 ? "ホップ" + U.round1(def.v * 10) : "落差" + U.round1(-def.v * 10)
		return def.speed + "km/h  " + h + " / " + v + "  [" + Pitches.dirName(def.dir) + "]"
	}

	function buildShop(pid) {
		const p = Profile.get(pid)
		const d = draft(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_LAB, { customTitle: "変化球ラボ", sortPriority: 40 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_UNLOCK, { customTitle: "球種解放(XP)", sortPriority: 30 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_LOADOUT, { customTitle: "持ち球(最大12)", sortPriority: 20 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_CPU, { customTitle: "CPU設定", sortPriority: 10 }])

		// ===== 変化球ラボ =====
		const isMod = !!p.customs[d.slot]
		const price = Profile.priceFor(pid, d.slot, d)
		const base = Pitches.get(d.base)
		const opts = ownedPresetOptions(pid)
		let sp = 100
		item(pid, CAT_LAB, "lab_info", {
			image: "Book",
			customTitle: "所持: " + p.coin + "コイン / " + p.xp + "XP",
			description: "元にする球種を選び、数値をカスタムして自分だけの変化球を作ろう。数値を盛るほど費用が上がります。作る前に「試投」で確認できます。",
			canBuy: false,
			buyButtonText: "情報",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_slot", {
			image: "Gold Bar",
			customTitle: "保存先: スロット" + (d.slot + 1) + (isMod ? "（改造）" : "（新規作成）"),
			description: "保存先スロットを選ぶ。作成済みスロットを選ぶとその球を読み込んで改造できます。",
			userInput: { type: "dropdown", dropdownOptions: slotOptions(pid), initialValue: slotOptions(pid)[d.slot], autoSubmit: true },
			buyButtonText: "選択",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_base", {
			image: "Snowball",
			customTitle: "元にする球種: " + base.name,
			description: pitchDesc(base) + "（解放済みの球種から選べます。方向は元の球種を引き継ぎます）",
			userInput: { type: "dropdown", dropdownOptions: opts.map(function (o) {
				return o.label
			}), autoSubmit: true },
			buyButtonText: "選択",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_name", {
			image: "Name Tag",
			customTitle: "球種名: " + d.name,
			description: "16文字まで",
			userInput: { type: "text", placeholderText: "例: 魔球ハリケーン", initialValue: d.name },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_speed", {
			image: "Arrow",
			customTitle: "球速: " + d.speed + "km/h",
			description: "60〜165km/h。元の球種(" + base.speed + "km/h)より速くするほど高額。",
			userInput: { type: "number", placeholderText: "60-165", initialValue: String(d.speed) },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_lv", {
			image: "Compass",
			customTitle: "変化量: Lv" + d.lv,
			description: "Lv4 = 元の球種と同じ変化量。Lv7 で約1.65倍。",
			userInput: { type: "dropdown", dropdownOptions: range("Lv", 1, 7), initialValue: "Lv" + d.lv, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_kire", {
			image: "Diamond",
			customTitle: "キレ: " + d.kire,
			description: "大きいほど打者の手元で鋭く曲がる（変化開始が遅い）。5 = 元の球種と同じ。",
			userInput: { type: "dropdown", dropdownOptions: range("キレ", 1, 10), initialValue: "キレ" + d.kire, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_weight", {
			image: "Iron Bar",
			customTitle: "重さ: " + d.weight,
			description: "重い球ほど打たれても飛ばない（打球初速ダウン＋わずかに沈む）。",
			userInput: { type: "dropdown", dropdownOptions: range("重さ", 0, 10), initialValue: "重さ" + d.weight, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_wobble", {
			image: "Firecracker",
			customTitle: "揺れ(ナックル度): " + d.wobble,
			description: "不規則に揺れる。0 で揺れなし。",
			userInput: { type: "dropdown", dropdownOptions: range("揺れ", 0, 10), initialValue: "揺れ" + d.wobble, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_test", {
			image: "Stick",
			customTitle: "試投（無料）",
			description: "打席でCPUにこの試作球を投げさせます。" + Pitches.describeCustom(d),
			buyButtonText: "試す",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_save", {
			image: "Gold Bar",
			customTitle: (isMod ? "改造して保存" : "作成して保存") + "：" + price + "コイン",
			description: Pitches.describeCustom(d) + "（所持 " + p.coin + "コイン）",
			canBuy: p.coin >= price,
			buyButtonText: p.coin >= price ? (isMod ? "改造" : "作成") : "コイン不足",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_delete", {
			image: "Book",
			customTitle: "オリジナル球を削除",
			description: "選んだスロットのオリジナル球を削除します（返金なし）。",
			userInput: { type: "dropdown", dropdownOptions: slotOptions(pid) },
			buyButtonText: "削除",
			sortPriority: sp--,
		})

		// ===== 球種解放（XP） =====
		const cost = Profile.unlockCost(pid)
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) {
			const owned = Profile.isOwned(pid, ps[i].key)
			item(pid, CAT_UNLOCK, "un_" + ps[i].key, {
				image: "Snowball",
				customTitle: (owned ? "✅ " : "🔒 ") + ps[i].name,
				description: pitchDesc(ps[i]) + (owned ? "" : "\n必要XP: " + cost + "（所持 " + p.xp + "）※所持球種が増えるほど必要XPが増えます"),
				canBuy: !owned && p.xp >= cost,
				buyButtonText: owned ? "解放済み" : p.xp >= cost ? "解放 " + cost + "XP" : "XP不足(" + cost + ")",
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
			const dn = def ? Pitches.dirName(def.dir) : ""
			const it = {
				image: k.indexOf("custom") === 0 ? "Firecracker" : "Snowball",
				customTitle: owned ? (eq ? "✅ " : "　") + def.name : "（未所持）",
				description: owned ? pitchDesc(def) + "\n" + dn + ": " + Profile.dirCount(pid, def.dir) + "/" + Profile.MAX_PER_DIR + "  合計 " + p.loadout.length + "/" + Profile.MAX_LOADOUT : "",
				canBuy: owned,
				buyButtonText: eq ? "外す" : "装備",
				sortPriority: (eq ? 200 : 100) - i,
				hidden: !owned,
			}
			item(pid, CAT_LOADOUT, "lo_" + k, it)
		}

		// ===== CPU設定 =====
		const co = cpuModeOptions(pid)
		item(pid, CAT_CPU, "cpu_mode", {
			image: "Snowball",
			customTitle: "CPUの球種: " + cpuModeLabel(pid),
			description: "打撃練習でCPU投手が投げる球種",
			userInput: { type: "dropdown", dropdownOptions: co.map(function (o) {
				return o.label
			}), initialValue: cpuModeLabel(pid), autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: 10,
		})
		item(pid, CAT_CPU, "cpu_rate", {
			image: "Compass",
			customTitle: "ストライク率: " + Math.round(Game.cpuStrikeRate(pid) * 100) + "%",
			description: "CPU投手のストライク率",
			userInput: { type: "dropdown", dropdownOptions: ["ストライク多め(80%)", "普通(64%)", "ボール多め(45%)"], autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: 9,
		})
	}

	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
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
						const keepName = d.name && d.name !== Pitches.get(d.base).name + "改"
						setDraft(pid, { base: o[i].key, speed: Pitches.get(o[i].key).speed, name: keepName ? d.name : Pitches.get(o[i].key).name + "改" })
					}
				}
			} else if (key === "lab_name") setDraft(pid, { name: val })
			else if (key === "lab_speed") setDraft(pid, { speed: val })
			else if (key === "lab_lv") setDraft(pid, { lv: val.replace("Lv", "") })
			else if (key === "lab_kire") setDraft(pid, { kire: val.replace("キレ", "") })
			else if (key === "lab_weight") setDraft(pid, { weight: val.replace("重さ", "") })
			else if (key === "lab_wobble") setDraft(pid, { wobble: val.replace("揺れ", "") })
			else if (key === "lab_test") {
				Game.setCpuMode(pid, "draft")
				msg(pid, "🧪 CPUが試作球「" + d.name + "」を投げます。[B]で打席へ！", "#ffd84a")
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
				Game.setStrikeRate(pid, val.indexOf("80") !== -1 ? 0.8 : val.indexOf("45") !== -1 ? 0.45 : 0.64)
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
		case "pitch":
		case "mound":
			Game.requestPitch(pid)
			return true
		case "leave":
			Game.leaveRole(pid, false)
			return true
		case "lab":
		case "shop":
			UI.openLab(pid)
			return true
		case "hand":
			if (UI.role(pid) === "pitcher") {
				Pitching.toggleHand(pid)
				UI.refreshPitcherHud(pid)
			} else UI.msg(pid, "打席: " + (Batting.toggleHand(pid) === "R" ? "右打席" : "左打席"), "#9fd3ff")
			UI.refreshHud(pid)
			return true
		case "cpu": {
			if (!a[0] || a[0] === "random") {
				Game.setCpuMode(pid, "random")
				UI.msg(pid, "CPUの球種: ランダム", "#9fd3ff")
			} else {
				const d = BB_findPitch(pid, a.join(" "))
				if (!d) UI.msg(pid, "球種が見つかりません: " + a.join(" "), "#ff9f9f")
				else {
					Game.setCpuMode(pid, d.cat === "custom" ? "c:" + d.key.slice(6) : "p:" + d.key)
					UI.msg(pid, "CPUの球種: " + d.name, "#9fd3ff")
				}
			}
			UI.refreshHud(pid)
			return true
		}
		case "timing": {
			const v = Number(a[0])
			if (isFinite(v) && a[0] !== undefined) UI.msg(pid, "タイミング補正: " + Batting.adjustTiming(pid, v) + "ms（大きいほど遅めのスイングがジャストになる）", "#9fd3ff")
			else UI.msg(pid, "使い方: /timing +20 または /timing -20（現在 " + Batting.latencyComp(pid) + "ms）", "#9fd3ff")
			UI.refreshHud(pid)
			return true
		}
		case "unlock": {
			const d = BB_findPitch(null, a.join(" "))
			UI.result(pid, d ? Profile.unlock(pid, d.key) : { ok: false, msg: "球種が見つかりません" })
			UI.refreshHud(pid)
			return true
		}
		case "equip": {
			const d = BB_findPitch(pid, a.join(" "))
			UI.result(pid, d ? Profile.toggleLoadout(pid, d.key) : { ok: false, msg: "球種が見つかりません" })
			UI.refreshPitcherHud(pid)
			UI.refreshHud(pid)
			return true
		}
		case "mypitch": {
			// /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]
			const base = BB_findPitch(null, a[0])
			if (!base || a.length < 6) {
				UI.msg(pid, "使い方: /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "#ff9f9f")
				UI.msg(pid, "例: /mypitch スライダー 魔球ハリケーン 138 6 8 2 0 1", "#bbbbbb")
				return true
			}
			const slot = a[7] ? U.clamp(Number(a[7]) - 1, 0, CFG.CUSTOM_SLOTS - 1) : 0
			const params = { base: base.key, name: a[1], speed: a[2], lv: a[3], kire: a[4], weight: a[5], wobble: a[6] || 0 }
			UI.msg(pid, "費用: " + Profile.priceFor(pid, slot, params) + "コイン", "#bbbbbb")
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
			UI.msg(pid, "🧹 ボールを " + n + " 個消去しました" + (a[0] === "all" ? "（取り残し " + m + " 個も掃除）" : ""), "#7cff6b")
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return true
		}
		case "buildfield": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, "ワールドのオーナーだけが実行できます", "#ff9f9f")
				return true
			}
			const p = api.getPosition(pid)
			const ids = api.getPlayerIds()
			for (let i = 0; i < ids.length; i++) Game.leaveRole(ids[i], true)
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
		UI.msg(playerId, "⚾ Bloxd Baseball へようこそ！ [B]で打席、[M]でマウンド、[L]で変化球ラボ。/help でコマンド一覧", "#ffd84a")
	} catch (e) {
		U.warn("join", e)
	}
}

onPlayerLeave = function (playerId) {
	try {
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
		else if (buttonId === "leave") Game.leaveRole(playerId, false)
		else if (buttonId === "lab") UI.openLab(playerId)
		else if (buttonId === "cpumode") UI.cycleCpuMode(playerId)
		else if (buttonId === "prev") Pitching.cycle(playerId, -1)
		else if (buttonId === "next") Pitching.cycle(playerId, 1)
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

// 打席・マウンドにいる間はブロックを壊せない
onPlayerAttemptChangeBlock = function (playerId) {
	const r = UI.role(playerId)
	if (r === "batter" || r === "pitcher") return "preventChange"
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
