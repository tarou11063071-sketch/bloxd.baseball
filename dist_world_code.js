// =====================================================================
// Bloxd Baseball — World Code (自動生成ファイル。編集は src/ で行い node build.js)
// Built: 2026-12-16T04:11:22.935Z
// Files: 00_utils.js, 01_config.js, 02_field.js, 03_ball.js, 04_pitches.js, 05_pitching.js, 06_batting.js, 07_profile.js, 08_game.js, 09_ui.js, 10_main.js, 11_minigames.js, 12_match.js, 13_bats.js, 14_play.js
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
	// 引数の安全チェック：NaN/Infinity・極端に大きい数値・長すぎる文字列は送らない
	// （エンジン側で "Argument too large" になり tick ごと落ちるのを防ぐ）
	function badArg(v, depth) {
		if (typeof v === "number") return !isFinite(v) || Math.abs(v) > 3e7
		if (typeof v === "string") return v.length > 30000
		if (depth < 3 && v && typeof v === "object") {
			if (Array.isArray(v)) {
				if (v.length > 5000) return true
				for (let i = 0; i < v.length; i++) if (badArg(v[i], depth + 1)) return true
			} else {
				for (const k in v) if (badArg(v[k], depth + 1)) return true
			}
		}
		return false
	}
	// 削除済みのエンティティを二重に deleteEntity しない
	// 捕まえられないエラーで止まった api 呼び出しを次の tick で報告する
	let lastCall = ""
	function checkLastCall() {
		if (lastCall) {
			warn("tick stopped in api." + lastCall, "Argument too large?")
			lastCall = ""
		}
	}
	const deletedIds = {}
	let deletedN = 0
	function call(name, args, fallback) {
		try {
			if (name === "deleteEntity" || name === "deleteMeshEntity") {
				const id = args[0]
				if (id === null || id === undefined) return fallback
				if (deletedIds[id]) return fallback
				deletedIds[id] = true
				if (++deletedN > 4000) {
					for (const k in deletedIds) delete deletedIds[k]
					deletedN = 0
				}
			} else if (name !== "setLobbyDbValue" && name !== "setPlayerDbValue") {
				for (let i = 0; i < args.length; i++)
					if (badArg(args[i], 0)) {
						warn("api." + name, "skipped bad argument")
						return fallback
					}
			}
			lastCall = name
			const fn = api[name]
			if (typeof fn !== "function") {
				warn("api." + name, "not available")
				return fallback
			}
			const r = fn.apply(api, args)
			lastCall = ""
			if (name.indexOf("reate") !== -1 && (typeof r === "string" || typeof r === "number")) {
				created(r)
				// 人型メッシュは頭だけでなく体ごと向きを変える（走る向き・打者/投手の向き）
				if (name === "attemptCreateMeshEntity" && args[0] === "Person") {
					try {
						api.setTargetedPlayerSettingForEveryone(r, "lockHeadToBody", true, true)
					} catch (e) {}
				}
			}
			return r
		} catch (e) {
			lastCall = ""
			warn("api." + name, e)
			return fallback
		}
	}

	// 作り直したメッシュが同じ id を再利用しても消せるように
	function created(id) {
		if (id !== null && id !== undefined && deletedIds[id]) {
			delete deletedIds[id]
			deletedN--
		}
		return id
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
		checkLastCall: checkLastCall,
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
	VERSION: "Step2 v2.0.0",
	DEBUG: false,

	// ---------------- 球場 ----------------
	UI_MAX_SEGMENTS: 14, // HUD の色区切りの最大数
	FIELD: {
		// 捕手から見て左(三塁/レフト)が +X なら 1、-X なら -1。Bloxd は +Z を向くと +X が右なので -1
		LEFT_X: -1,
		CATCHER_BACK: 1.5, // 捕手メッシュ: ホームベースから後ろへの距離
		CATCHER_SIZE: 0.9,
		CATCHER_HIDE_FOR_BATTER: true, // 人間の打者が打席にいる間は捕手メッシュを隠す（視界のじゃま対策）
		// null: 最初に入ったプレイヤーの足元(参加3秒後)をホームベースにして自動生成。
		// [x, y, z] を入れるとその地面ブロックをホームベース位置として生成する。
		ORIGIN: null,
		AUTO_ORIGIN_DELAY_MS: 3000,
		DB_KEY_ORIGIN: "bb_field_origin_v1", // 生成位置をロビーDBに保存
		DB_KEY_BUILT: "bb_field_built_v2", // 生成済みフラグ（同じ位置なら再生成しない）。v2 = 狭くした球場
		DB_KEY_BUILT_OLD: ["bb_field_built_v1"], // 旧サイズの球場が建っていたら外側の古いフェンス等を片付ける
		DB_KEY_CHUNKS: "bb_field_chunks_v2", // 生成し終わったチャンク（途中で抜けても次回は続きから）
		PLAYER_KEY_ORIGIN: "bb_field_origin_hint", // ロビーDBが空のときの予備（プレイヤーDBに球場位置を覚えておく）
		DB_KEY_LOBBY: "bb_lobby_built_v6", // ロビーの生成済みフラグ（レイアウト変更時は v を上げると自動で作り直す）

		MOUND_DIST: 18.44, // ホーム→投手板（公認野球規則 18.44m）
		MOUND_R: 2.7, // マウンド半径（直径5.48m）
		MOUND_HEIGHT: 0.5, // スラブ1段分（実物は25.4cm）
		BASE_DIST: 27.43, // 塁間 27.431m
		INFIELD_R: 29, // 投手板からの内野土の半径（95ft）
		HOME_CIRCLE_R: 4,
		BASE_PATH_W: 2.0,
		FENCE_LINE: 84, // 両翼 84m（少し狭めの球場）
		FENCE_CENTER: 104, // 中堅 104m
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
		// ダグアウト（ファウルライン基準：along=ホームからライン沿いの距離, perp=ラインから外側への距離）
		DUGOUT: { ALONG: [10, 24], PERP: [9, 14] },
		// ブルペン（両翼のファウルゾーン、ライン沿いに2レーン）
		BULLPEN: { ALONG: 52, PERP: [3, 15] },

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
			LOBBY_WALL: "Stone Bricks", // 石造りのロビーの外壁・塔
			LOBBY_PILLAR: "Andesite Bricks", // 柱
			LOBBY_CAP: "Stone Bricks Slab", // 胸壁
			LOBBY_LAMP: "Lantern", // 柱の上の明かり
			DUGOUT_WALL: "Green Concrete",
			DUGOUT_ROOF: "Gray Concrete",
			DUGOUT_FLOOR: "Gray Concrete",
			BENCH: "Maple Slab", // ベンチ（木のハーフブロック）
			CODE_BLOCK: "Code Block", // ダグアウトのミニゲーム転送ブロック
			PAD_RED: "Red Concrete",
			PAD_BLUE: "Blue Concrete",
			PAD_RED_WOOL: "Red Wool", // 赤チームエリア
			PAD_BLUE_WOOL: "Blue Wool", // 青チームエリア
			PAD_BAT: "Orange Wool", // フリー打撃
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
	// バット（13_bats.js）
	BATS: { ITEM: "Wood Club", SLOT: 0, SWING_MS: 150, FOLLOW_MS: 150, LEN: 0.86, WIDTH: 0.07, COLOR: "#b07a3c", EMISSIVE: "#3a2410" },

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
		PITCH_TRAIL_COUNT: 9, // 投球の軌跡（変化球の曲がりが見えるように）
		PITCH_TRAIL_LIFE: 0.9, // 秒
		STARTUP_SWEEP: true, // 起動時に球場内の取り残しエンティティ(プレイヤー以外)を掃除
	},

	// ---------------- 投球 ----------------
	PITCH: {
		QUEUE_MS: 2500, // 投げられない間のクリックを予約しておく時間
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
		AIM_MODE: "cursor", // "cursor"=マウスカーソルにミートカーソルが付いてくる / "camera"=視点を動かして狙う
		AIM_WALL: true, // ゾーンの後ろに見えない壁を置き、マウスの指す点を確実に壁面に当てる（打席中だけ）
		AIM_WALL_MARGIN: 2.5, // 壁をゾーンの外へ広げる量(m)
		HINT: true, // 球の到達点をうっすら示す（軽いヒント）
		HINT_FROM: 0.4, // 球が飛んでいる時間の何割を過ぎたら出すか
		HINT_ERR: 0.22, // ヒントのずれ(m)。大きいほど「だいたいこの辺」
		HINT_SIZE: 0.34, // ヒント枠の大きさ(m)
		NUDGE_STEP: 0.06, // 矢印キー1回でカーソルが動く距離(m)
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
		DRAG: 0.0054, // 空気抵抗係数 k（加速度 = -k|v|v、揚力込みの実効値）
		BOUNCE: 0.35, // 地面での跳ね返り
		ROLL_FRICTION: 0.72,
		HIT_CAMERA: true, // 打球を追う中継カメラ
		HIT_CAMERA_MODE: "frame", // "frame" = 打球と本塁がいつも画面に入る / "fixed" = 本塁後方から打球を見る
		HIT_CAMERA_MIN_SPEED: 26,
	},

	// 表示用：1ブロック = 何m（実寸なので 1）
	METERS_PER_BLOCK: 1,

	// ---------------- 守備（簡易判定） ----------------
	FIELDERS: [
		// angle: センター方向0°、+ がレフト側。dist: ホームからの距離
		{ pos: "P", name: "投手", en: "pitcher", angle: 0, dist: 18, infield: true },
		{ pos: "1B", name: "一塁手", en: "1B", angle: -38, dist: 30, infield: true },
		{ pos: "2B", name: "二塁手", en: "2B", angle: -15, dist: 44, infield: true },
		{ pos: "SS", name: "遊撃手", en: "SS", angle: 15, dist: 44, infield: true },
		{ pos: "3B", name: "三塁手", en: "3B", angle: 38, dist: 30, infield: true },
		{ pos: "LF", name: "左翼手", en: "LF", angle: 29, dist: 72, infield: false },
		{ pos: "CF", name: "中堅手", en: "CF", angle: 0, dist: 84, infield: false },
		{ pos: "RF", name: "右翼手", en: "RF", angle: -29, dist: 72, infield: false },
	],
	FIELDER_SPEED: 7.0, // 野手の走る速さ（m/秒）
	FIELDER_REACT: 0.5, // 反応時間（秒）
	FIELDER_REACH: 2.0,
	GROUNDER_REACH: [1.0, 85], // ゴロ: 守備範囲 = a + b / 打球初速
	// 判定距離（m）: これ未満の落下はポテンヒット / 以上で長打
	HIT_DIST: { BLOOP: 50, DOUBLE: 74, TRIPLE: 90, GAP: 12 },

	// ---------------- 打った後のプレー（野手・走者が自律的に動く。src/14_play.js） ----------------
	PLAY: {
		ENABLED: true,
		SIM_DT: 0.05, // 打球軌道の計算刻み(秒)
		SIM_S: 12, // 何秒先まで計算するか
		ROLL_DECEL: 3.8, // 転がる打球の減速(m/秒²)
		ACCEL_S: 0.5, // 野手がトップスピードになるまで(秒)
		LONG_THROW_PENALTY: 0.025, // 40mを超える送球は1mごとにこれだけ余裕が要る（外野からの一塁送球は普通は間に合わない）
		REACT_S: 0.25, // 野手の反応時間
		REACH: 1.7, // 捕球できる水平距離(m)
		CATCH_H: 2.7, // 捕球できる高さ(地面から m)
		THROW_SPEED: 34, // 送球の速さ(m/秒)・肩力で上下
		RELEASE_S: 0.35, // 捕ってから投げるまで
		PICKUP_S: 0.25, // ゴロを捕る動作
		STEP_ON_R: 6, // この距離以内の塁は自分で踏みに行く
		SAFE_MARGIN: 0.1, // 送球がこれだけ早く着かないとアウトにしない（際どいのはセーフ寄り）
		MAX_THROWS: 4,
		RUN_START_S: 0.35, // 打者走者のスタート遅れ
		TURN_S: 0.3, // 塁を回るロス
		BASE_TIME_K: 1.0,
		AGGR: 0.95, // 走塁の積極性（小さいほど慎重）
		PREDECIDE: 0.3, // 塁の手前この割合で次の塁を狙うか決める
		MAX_MS: 22000, // プレーの最大時間
		END_DELAY_MS: 700, // プレー終了→ボール消去
		HUMAN_AUTO_THROW_MS: 2200, // 人間（守備モードB）が捕ってから自動送球まで
		HUMAN_GIVEUP_S: 2.5, // 人間が追いつけないときに自動で動かすまでの猶予
		GLOW: true, // 打球に光る目印
		GLOW_SIZE: 0.32,
		MIN_FIELD_S: 0.25, // 打った直後この時間は誰も捕れない
		// 守備のリアルさ
		RELAY_MIN: 62, // この距離より深い外野の打球は内野手が中継に入る
		RELAY_POS: 0.45, // 中継の位置（落下点→二塁の何割外野寄り）
		RELAY_THROW_MIN: 55, // この距離以上の送球は中継を使う
		RELAY_TRANSFER_S: 0.35, // 中継の持ち替え
		THROW_ERR: 0.018, // 悪送球の基本確率（距離・肩で増える）
		ERR_DELAY_S: 1.0, // 悪送球を拾うまでのロス
		DIVE_R: 1.3, // ダイビングで届く追加距離
		DIVE_P: 0.55, // ダイビングの成功率（守備力で上下）
		DIVE_DOWN_S: 0.7, // 飛びついた後に起き上がるまで
		BOBBLE: 0.035, // ゴロをファンブルする確率（守備力で上下）
		BOBBLE_S: 0.9, // ファンブルのロス
		RETURN_SPEED: 7.5, // プレー後に守備位置へ戻る速さ
		RETURN_MAX_MS: 3000,
		// 走塁のリアルさ
		LEAD: 0.1, // 塁上の走者のリード（塁間の割合）
		HALFWAY: 0.4, // 外野フライでハーフウェイまで出る
		HALFWAY_MIN_S: 2.2, // 捕球まで何秒以上あればハーフウェイ
		OVERRUN_1B: 0.15, // 一塁のかけ抜け
		ROUND_BASE: 0.18, // 外野へ抜けた打球で塁を回る
		RUN_ACC0: 0.45, // 止まった状態からのスタートの速さ（トップスピード比）
		RUN_ACCEL_S: 1.1, // トップスピードまでの時間
		TURN_RUNT: 0.55, // 塁を回るときの減速（加速の途中に戻す）
		// 守備位置ごとの補正（react: 反応の遅れ+秒, reach: 捕球範囲の倍率）
		FIELD_SPEED_K: 1.12, // 野手の走る速さの係数（走力50で約8.4m/秒）
		RUN_SPEED_K: 1.15, // 走者の速さの係数（走力50で約8.2m/秒・一塁到達 約4.2秒）
		ROLE: { P: { react: 0.25, reach: 0.7 }, C: { react: 0.15, reach: 0.8 }, LF: { react: 0.3, reach: 0.85, pickup: 0.35 }, CF: { react: 0.25, reach: 0.85, pickup: 0.35 }, RF: { react: 0.3, reach: 0.85, pickup: 0.35 }, "2B": { react: 0.15 }, SS: { react: 0.15 } },
		MARKER: true, // 落下点マーカー
		TRAIL_N: 6,
	},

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
	// [B] は「オプション（希望ポジション・守備モード・NPC難易度・言語）/ 能力 / 球種」専用。
	// 試合参加・ミニゲーム・観戦・フリー打撃はロビーのエリア/パッドから。
	KEYS: {
		OPTIONS: "KeyB",
		PITCH: "KeyM",
		LAB: "KeyL",
		LEAVE: "KeyX",
		HAND: "KeyH",
		SWING: "Space",
		PREV: "ArrowLeft",
		NEXT: "ArrowRight",
		AIM_UP: "ArrowUp", // 打者カーソル/投手の狙いの微調整
		AIM_DOWN: "ArrowDown",
		CPU_MODE: "KeyC",
		LANG: "KeyJ",
		SIGN_LEFT: "KeyZ", // 捕手のサイン: 左/右
		SIGN_RIGHT: "KeyN",
		STEAL: "KeyG", // 走者: 盗塁する
		NO_STEAL: "KeyV", // 走者: 盗塁しない
	},

	// ---------------- 本格試合（チーム戦） ----------------
	MATCH: {
		NPC_LEFTY_RATE: 0.3, // NPC 打者が左打ちになる確率
		COUNTDOWN_MS: 15000, // チームエリアに入ってから試合開始まで
		INNINGS: 5, // 5回固定
		SIGN_FOLLOW: 0.75, // CPU投手が捕手のサインに従う確率（残りは首を振る）
		COLD_FROM: 3, // 3回終了以降
		COLD_DIFF: 10, // 10点差でコールド
		LAST_INNING: 7, // 延長タイブレークは最大7回まで（以降は引き分け）
		MAX_HUMANS: 9, // 1チームの人間の上限（足りない枠はNPC）
		MIN_LINEUP: 4, // 打順の最低人数（プレイヤー＋補充NPC）
		PA_GAP_MS: 1300, // 打席終了→次の打者
		CHANGE_MS: 2600, // 攻守交代の間
		ON_DECK_WARN: 2, // 打順があと何人で「もうすぐ打順」連絡
		// 投手スタミナ
		STAMINA_PER_PITCH: 1.6, // 1球あたりの消費（球速が速いほど少し多い）
		STAMINA_LOW: 0.4, // この割合を下回ると能力が低下し始める
		STAMINA_SWAP: 0.25, // 人間の投手候補が他にいれば、この割合以下で自動交代
		NPC_RELIEF: 0.1, // NPC投手はこの割合以下でリリーフに交代
		TIRED_SPEED: -14, // スタミナ0での球速低下(km/h)
		TIRED_BREAK: 0.45, // スタミナ0での変化量 低下率
		TIRED_SCATTER: 3.0, // スタミナ0での制球ブレ 倍率
		// 守備
		FINE_WINDOW_MS: 1100, // 守備モードA: ファインプレーのクリック受付時間
		FINE_MARGIN_FLY: 7, // あと何mで届かなかった打球をファインプレー対象にするか
		FINE_MARGIN_GROUND: 4,
		PICKUP_R: 1.8, // 守備モードB: 打球に触れたら捕球
		PICKUP_H: 2.7,
		HOLD_MAX_MS: 3200, // 守備モードB: 人間の捕球を待つ最大時間
		AUTO_THROW_MS: 1500, // 捕球後この時間クリックが無ければ自動送球
		THROW_SPEED: 32, // 送球の速さ(m/秒)
		STEAL_BASE: 0.62, // 盗塁成功率の基本値（走力で上下）
		// 守備シフト（打者・状況ごと）
		SHIFT: { PULL_IF: 3, PULL_OF: 4, INFIELD_IN: 0.8, DP_IN: 2.5, DP_ANG: 2, OF_POWER: 2.5, OF_TWO_OUT: 2 },
		// 報酬 [XP, コイン]
		REWARD: {
			WIN: [220, 160],
			DRAW: [140, 100],
			LOSS: [80, 50],
			H: [12, 10],
			HR: [40, 30],
			RBI: [10, 8],
			R: [5, 4],
			K: [10, 8],
			SB: [15, 12],
			FINE: [25, 20],
			OUT: [2, 1], // 投手・野手として取ったアウト
		},
		AP: { WIN: 3, DRAW: 2, LOSS: 1 }, // 能力ポイント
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
	let catcherId = null // 常に見える捕手（しゃがみ＝sitting ポーズ）
	let catcherShown = true
	let lampCache = ""
	let originWaitStarted = false
	// 生成し終わったチャンクの記録（サーバーに入り直しても、終わった所は作り直さない）
	let planKind = "" // "full" | "lobby"
	let doneChunks = {}
	let touched = {}
	let chunksDirty = false
	let chunksSavedAt = 0
	let clearOld = false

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
	// 「捕手から見て左」を表すワールドX方向（+1 or -1）
	function LX() {
		return CFG.FIELD.LEFT_X === -1 ? -1 : 1
	}
	function releasePoint(hand) {
		const m = moundTop()
		return [m[0] + LX() * hand * CFG.PITCH.RELEASE_SIDE, m[1] + CFG.PITCH.RELEASE_HEIGHT, m[2] - CFG.PITCH.RELEASE_FORWARD]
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
		const dx = (pos[0] - hx()) * LX()
		const dz = pos[2] - hz()
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	// side: +1 = 右打席（捕手から見て左=+X側） / -1 = 左打席
	function batterStand(side) {
		return [hx() + LX() * (side || 1) * CFG.BAT.BOX_OFFSET_X, gt(), hz()]
	}
	// パワプロ視点カメラの位置（打者の少し後ろ・上）
	function batterCamera(side) {
		return [hx() + LX() * (side || 1) * 0.25, gt() + CFG.BAT.CAM_HEIGHT, hz() - CFG.BAT.CAM_BACK]
	}
	// ネクストバッターズサークル（三塁側=+1 / 一塁側=-1）
	function onDeck(side) {
		return [hx() + LX() * (side || 1) * 12, gt(), hz() - 6]
	}
	// 観戦席（三塁側=+1 / 一塁側=-1）の最上段中央
	function standsSpot(side) {
		const s = side || 1
		const along = 8 + F.STANDS_LEN / 2
		const perp = F.FOUL_W + F.STANDS_ROWS + 0.5
		const x = LX() * s * (along * Math.SQRT1_2 + perp * Math.SQRT1_2)
		const z = along * Math.SQRT1_2 - perp * Math.SQRT1_2
		return [origin[0] + Math.round(x) + 0.5, gt() + F.STANDS_ROWS, origin[2] + Math.round(z) + 0.5]
	}
	function pitcherStand() {
		const m = moundTop()
		return [m[0], m[1], m[2] + 0.3]
	}
	function lobbySpot() {
		return [hx(), gt(), hz() + CFG.LOBBY.Z + 2]
	}
	// 塁の位置（0=一塁 1=二塁 2=三塁）
	function basePos(i) {
		const D = Math.round(F.BASE_DIST / Math.SQRT2)
		const b = [
			[-D, D],
			[0, 2 * D],
			[D, D],
		][i]
		return [origin[0] + LX() * b[0] + 0.5, gt(), origin[2] + b[1] + 0.5]
	}
	// ファウルライン基準の座標（along=ホームからライン沿い, perp=ラインから外側）→ ホーム相対 dx,dz
	function lineXZ(side, along, perp) {
		const s = side || 1
		return [LX() * s * (along + perp) * Math.SQRT1_2, (along - perp) * Math.SQRT1_2]
	}
	// 攻撃中のベンチ＝ダグアウトの中（三塁側=+1 / 一塁側=-1）。床は1段掘り下げてある
	function bench(side) {
		const D = CFG.FIELD.DUGOUT
		const p = lineXZ(side, (D.ALONG[0] + D.ALONG[1]) / 2, D.PERP[0] + 2.5)
		return [origin[0] + Math.round(p[0]) + 0.5, gt() - 1, origin[2] + Math.round(p[1]) + 0.5]
	}
	// ダグアウト内のミニゲーム用 Code Block の位置（背面ベンチの奥の端）
	function codeBlockPos(side) {
		const D = CFG.FIELD.DUGOUT
		const p = lineXZ(side, D.ALONG[1] - 1.5, D.PERP[1] - 1)
		return [origin[0] + Math.round(p[0]), origin[1], origin[2] + Math.round(p[1])]
	}
	// 座標がダグアウトの中か（壁の内側・床の高さ付近）
	function inDugout(side, pos) {
		if (!origin || !pos) return false
		const D = CFG.FIELD.DUGOUT
		const dx = (pos[0] - origin[0] - 0.5) * LX(),
			dz = pos[2] - origin[2] - 0.5
		const a = (side * dx + dz) * Math.SQRT1_2
		const q = (side * dx - dz) * Math.SQRT1_2
		return a >= D.ALONG[0] + 0.3 && a <= D.ALONG[1] - 0.3 && q >= D.PERP[0] + 0.6 && q <= D.PERP[1] - 0.3 && pos[1] >= origin[1] - 1 && pos[1] <= origin[1] + 3
	}
	// 既存の球場にも Code Block を置く（未ロードなら次の機会に）
	function ensureCodeBlocks() {
		if (!origin || !meshesReady) return
		for (let s = -1; s <= 1; s += 2) {
			const c = codeBlockPos(s)
			if (!U.call("isBlockInLoadedChunk", [c[0], c[1], c[2]], false)) continue
			if (U.call("getBlock", [c[0], c[1], c[2]], "") !== B.CODE_BLOCK) U.call("setBlock", [c[0], c[1], c[2], B.CODE_BLOCK])
		}
	}
	// ロビーのエリア/パッド（ホーム基準の相対座標）。r = 半径（r=1 → 3x3、r=3 → 7x7）
	//  手前の列: 赤チームエリア(赤い羊毛) ・ 観戦席 ・ フリー打撃 ・ 言語 ・ 青チームエリア(青い羊毛)
	//  奥の列  : 7種の練習ミニゲーム
	const PADS = [
		{ id: "red", dx: -15, dz: -5, r: 3, block: "PAD_RED_WOOL" },
		{ id: "blue", dx: 15, dz: -5, r: 3, block: "PAD_BLUE_WOOL" },
		{ id: "stands", dx: -6, dz: -6, r: 1, block: "PAD_STANDS" },
		{ id: "bat", dx: 0, dz: -6, r: 1, block: "PAD_BAT" },
		{ id: "lang", dx: 6, dz: -6, r: 1, block: "BOARD_TEXT" },
	]
	function pads() {
		const out = []
		const mg = typeof Minigames !== "undefined" ? Minigames.list() : []
		for (let i = 0; i < PADS.length; i++) out.push(PADS[i])
		for (let j = 0; j < mg.length; j++) out.push({ id: "mg:" + mg[j].id, dx: -18 + j * 6, dz: 6, r: 1, block: "PAD_PRACTICE" })
		return out.map(function (p) {
			return { id: p.id, block: p.block, r: p.r, x: hx() + p.dx, z: hz() + CFG.LOBBY.Z + p.dz }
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
		if (doneChunks[k]) return // 前回までに生成済み
		touched[k] = true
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

		const ls = lobbySteps()
		for (let i = 0; i < ls.length; i++) steps.push(ls[i])
		// ※ ダグアウト・ブルペンも lobbySteps に含む（既存ワールドでも自動で追加される）

		// 7) スコアボード枠（センター後方）
		// 0) 旧サイズ（両翼100m・中堅122m）の球場が建っていたら、新しいフェンスより外側を片付ける
		if (clearOld) {
			for (let x0 = -100; x0 <= 100; x0 += 10) {
				steps.push(
					(function (xs) {
						return function () {
							for (let dx = xs; dx < xs + 10 && dx <= 100; dx++) {
								let z1 = null
								for (let dz = 0; dz <= 140; dz++) {
									const r = Math.sqrt(dx * dx + dz * dz)
									const th = U.rad2deg(Math.atan2(dx, dz))
									const old = Math.abs(th) <= 46.5 && r <= 136 && r > fenceDist(th) + 2.5
									if (old && z1 === null) z1 = dz
									if ((!old || dz === 140) && z1 !== null) {
										const z2 = old ? dz : dz - 1
										rect(o[0] + dx, o[1] + 1, o[2] + z1, o[0] + dx, o[1] + 34, o[2] + z2, "Air")
										rect(o[0] + dx, o[1], o[2] + z1, o[0] + dx, o[1], o[2] + z2, B.GRASS)
										z1 = null
									}
								}
							}
						}
					})(x0),
				)
			}
		}
		steps.push(function () {
			buildScoreboard()
		})

		return steps
	}

	// ロビー（チームエリア・パッド）と練習エリアだけの生成プラン。
	// 球場生成済みのワールドでもロビーのバージョンが古ければこれだけ自動で作り直す。
	function lobbySteps() {
		const o = origin
		const steps = []
		// 6b') 球場のダグアウト（一塁側・三塁側）とブルペン（両翼のファウルゾーン）
		for (let sd = -1; sd <= 1; sd += 2) {
			steps.push(
				(function (side) {
					return function () {
						buildDugout(o, side)
						buildBullpen(o, side)
					}
				})(sd),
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
				const r = ps[i].r
				rect(px - r, o[1], pz - r, px + r, o[1], pz + r, B[ps[i].block])
				if (r >= 3) {
					// チームエリア：白い縁取り＋奥に羊毛の看板（RED / BLUE の文字）
					const wool = B[ps[i].block]
					rect(px - r - 1, o[1], pz - r - 1, px + r + 1, o[1], pz - r - 1, B.LINE)
					rect(px - r - 1, o[1], pz + r + 1, px + r + 1, o[1], pz + r + 1, B.LINE)
					rect(px - r - 1, o[1], pz - r - 1, px - r - 1, o[1], pz + r + 1, B.LINE)
					rect(px + r + 1, o[1], pz - r - 1, px + r + 1, o[1], pz + r + 1, B.LINE)
					const wz = pz - r - 2
					const word = ps[i].id === "red" ? "RED" : "BLUE"
					const w = word.length * 4 - 1
					const hw = Math.max(r + 1, Math.ceil(w / 2) + 1)
					rect(px - hw, o[1] + 1, wz, px + hw, o[1] + 7, wz, wool)
					for (let c = 0; c < word.length; c++) {
						const g = FONT[word[c]]
						for (let rr = 0; rr < 5; rr++)
							for (let cc = 0; cc < 3; cc++) {
								// ロビー中心(+Z側)から -Z を向いて見ると右が +X
								if (g[rr][cc] === "1") block1(px - Math.floor(w / 2) + (c * 4 + cc), o[1] + 6 - rr, wz + 1, B.LINE)
							}
					}
				}
			}
		})

		// 6c') 石造りのロビー：石レンガの外壁・柱・ランタン・四隅の塔・「LOBBY」看板（屋根なしで上からも見える）
		steps.push(function () {
			buildLobbyHall(o)
		})

		// 6d) 練習ミニゲームの専用エリア
		steps.push(function () {
			if (typeof Minigames !== "undefined") Minigames.buildAreas({ rect: rect, block1: block1, origin: o })
		})
		return steps
	}

	// ---------------- ダグアウト・ブルペン ----------------
	// ライン基準の領域を走査して fn(x, z, along, perp) を呼ぶ（ワールド座標）
	function eachLine(o, side, a0, a1, p0, p1, fn) {
		const seen = {}
		for (let a = a0; a <= a1; a += 0.5) {
			for (let q = p0; q <= p1; q += 0.5) {
				const d = lineXZ(side, a, q)
				const x = o[0] + Math.round(d[0]),
					z = o[2] + Math.round(d[1])
				const k = x + "," + z
				if (seen[k]) continue
				seen[k] = true
				fn(x, z, a, q)
			}
		}
	}
	function lamp(x, y0, z, h) {
		rect(x, y0 + 1, z, x, y0 + h, z, B.LOBBY_PILLAR)
		block1(x, y0 + h + 1, z, B.LOBBY_LAMP)
	}
	// ダグアウト：1段掘り下げた床・背面と側面の壁・屋根・ベンチ・前面の手すり(ネット)・階段
	function buildDugout(o, side) {
		const D = F.DUGOUT
		const a0 = D.ALONG[0],
			a1 = D.ALONG[1],
			p0 = D.PERP[0],
			p1 = D.PERP[1]
		const y = o[1]
		eachLine(o, side, a0, a1, p0, p1, function (x, z, a, q) {
			const edgeA = a <= a0 + 0.4 || a >= a1 - 0.4
			const back = q >= p1 - 0.4
			const front = q <= p0 + 0.4
			rect(x, y + 1, z, x, y + 4, z, "Air")
			if (back || (edgeA && !front)) {
				// 壁（緑のコンクリート）＋ 屋根
				rect(x, y - 1, z, x, y + 3, z, B.DUGOUT_WALL)
				block1(x, y + 4, z, B.DUGOUT_ROOF)
				return
			}
			if (front) {
				// 前面：地面の高さのまま、手すり代わりのネット
				block1(x, y, z, B.DUGOUT_WALL)
				block1(x, y + 1, z, B.BACKSTOP)
				return
			}
			// 中：床を1段下げる
			block1(x, y - 1, z, B.DUGOUT_FLOOR)
			block1(x, y, z, "Air")
			block1(x, y + 4, z, B.DUGOUT_ROOF)
			if (q >= p1 - 1.4) block1(x, y, z, B.BENCH) // 背面沿いのベンチ（木のハーフブロック）
		})
		// 出入口の階段（ホーム寄りの端、前面に穴を開ける）
		eachLine(o, side, a0 + 1, a0 + 2.5, p0, p0 + 0.4, function (x, z) {
			block1(x, o[1], z, "Air")
			block1(x, o[1] + 1, z, "Air")
			block1(x, o[1] - 1, z, B.DUGOUT_FLOOR)
		})
		// ミニゲームへ飛べる Code Block（ベンチの奥）
		const cb = lineXZ(side, a1 - 1.5, p1 - 1)
		block1(o[0] + Math.round(cb[0]), y, o[2] + Math.round(cb[1]), B.CODE_BLOCK)
		// 屋根の上の照明
		const l1 = lineXZ(side, a0 + 1, p1),
			l2 = lineXZ(side, a1 - 1, p1)
		block1(o[0] + Math.round(l1[0]), y + 5, o[2] + Math.round(l1[1]), B.LOBBY_LAMP)
		block1(o[0] + Math.round(l2[0]), y + 5, o[2] + Math.round(l2[1]), B.LOBBY_LAMP)
	}
	// ブルペン：ライン沿いに2レーン（土・盛ったマウンド・投手板・ホームベース）、後ろにネット、控えのベンチ
	function buildBullpen(o, side) {
		const P = F.BULLPEN
		const a0 = P.ALONG
		const a1 = a0 + 18.44 + 4
		const y = o[1]
		const lanes = [P.PERP[0] + 2.5, P.PERP[0] + 6.5]
		// 土のエリア
		eachLine(o, side, a0 - 3, a1 + 1, P.PERP[0], P.PERP[1], function (x, z, a, q) {
			rect(x, y + 1, z, x, y + 3, z, "Air")
			block1(x, y, z, Math.abs(q - lanes[0]) <= 1.2 || Math.abs(q - lanes[1]) <= 1.2 ? B.DIRT : B.GRASS)
		})
		for (let i = 0; i < lanes.length; i++) {
			const q = lanes[i]
			// マウンド（半ブロック盛り）
			eachLine(o, side, a0 - 1.6, a0 + 1.6, q - 1.6, q + 1.6, function (x, z, a, qq) {
				if ((a - a0) * (a - a0) + (qq - q) * (qq - q) <= 2.9) block1(x, y + 1, z, B.MOUND)
			})
			// ホームベース
			const hp = lineXZ(side, a0 + 18.44, q)
			block1(o[0] + Math.round(hp[0]), y + 1, o[2] + Math.round(hp[1]), "White Concrete Slab")
		}
		// 捕手の後ろのネット
		eachLine(o, side, a1, a1 + 0.4, P.PERP[0], P.PERP[1], function (x, z) {
			rect(x, y + 1, z, x, y + 4, z, B.BACKSTOP)
		})
		// 控え投手のベンチ（外側）＋照明
		eachLine(o, side, a0 + 3, a0 + 14, P.PERP[1] - 0.4, P.PERP[1], function (x, z) {
			block1(x, y + 1, z, B.BENCH)
		})
		const lp = [lineXZ(side, a0 - 3, P.PERP[1]), lineXZ(side, a1 + 1, P.PERP[1])]
		for (let i = 0; i < lp.length; i++) lamp(o[0] + Math.round(lp[i][0]), y, o[2] + Math.round(lp[i][1]), 5)
	}

	// ---------------- 石造りのロビー ----------------
	function buildLobbyHall(o) {
		const LB = CFG.LOBBY
		const ST = B.LOBBY_WALL,
			PIL = B.LOBBY_PILLAR,
			CAP = B.LOBBY_CAP,
			LAMP = B.LOBBY_LAMP
		const y0 = o[1]
		const cz = o[2] + LB.Z
		const xa = o[0] - LB.HALF_W - 1,
			xb = o[0] + LB.HALF_W + 1
		const za = cz - LB.HALF_D - 1,
			zb = cz + LB.HALF_D + 1
		const H = 4 // 外壁の高さ
		// 上空を広めに掃除（塔や看板が地形に埋もれないように）
		rect(xa - 2, y0 + 1, za - 2, xb + 2, y0 + 14, zb + 2, "Air")
		// 床の縁取り（石レンガ）と外周の基礎
		rect(xa - 2, y0, za - 2, xb + 2, y0, zb + 2, ST)
		rect(xa + 1, y0, za + 1, xb - 1, y0, zb - 1, B.LOBBY_FLOOR)
		// 出入口：前(+Z)は球場への通路、後(-Z)は練習エリアへの通路、左右に1か所ずつ
		const gaps = {
			front: [[o[0] + F.BACKSTOP_HALF_W, o[0] + F.BACKSTOP_HALF_W + 4], [o[0] - 2, o[0] + 2]],
			back: [[o[0] - 8, o[0] + 8]],
			side: [[cz - 2, cz + 2]],
		}
		function inGap(list, v) {
			for (let i = 0; i < list.length; i++) if (v >= list[i][0] && v <= list[i][1]) return true
			return false
		}
		// 前後の壁
		for (let x = xa; x <= xb; x++) {
			if (!inGap(gaps.front, x)) rect(x, y0 + 1, zb, x, y0 + H, zb, ST)
			if (!inGap(gaps.back, x)) rect(x, y0 + 1, za, x, y0 + H, za, ST)
		}
		// 左右の壁
		for (let z = za; z <= zb; z++) {
			if (!inGap(gaps.side, z)) {
				rect(xa, y0 + 1, z, xa, y0 + H, z, ST)
				rect(xb, y0 + 1, z, xb, y0 + H, z, ST)
			}
		}
		// 壁の上に石レンガのハーフブロック（胸壁）
		for (let x = xa; x <= xb; x += 2) {
			if (!inGap(gaps.front, x)) block1(x, y0 + H + 1, zb, CAP)
			if (!inGap(gaps.back, x)) block1(x, y0 + H + 1, za, CAP)
		}
		for (let z = za; z <= zb; z += 2) {
			if (!inGap(gaps.side, z)) {
				block1(xa, y0 + H + 1, z, CAP)
				block1(xb, y0 + H + 1, z, CAP)
			}
		}
		// 柱（安山岩レンガ）＋ランタン：壁沿いに一定間隔、出入口の両脇
		function pillar(x, z, h) {
			rect(x, y0 + 1, z, x, y0 + h, z, PIL)
			block1(x, y0 + h + 1, z, LAMP)
		}
		for (let x = xa; x <= xb; x += 6) {
			if (!inGap(gaps.front, x)) pillar(x, zb, H + 2)
			if (!inGap(gaps.back, x)) pillar(x, za, H + 2)
		}
		for (let z = za; z <= zb; z += 6) {
			if (!inGap(gaps.side, z)) {
				pillar(xa, z, H + 2)
				pillar(xb, z, H + 2)
			}
		}
		const gl = gaps.front.concat(gaps.back)
		for (let i = 0; i < gl.length; i++) {
			const zz = i < gaps.front.length ? zb : za
			pillar(gl[i][0] - 1, zz, H + 3)
			pillar(gl[i][1] + 1, zz, H + 3)
		}
		// 四隅の塔（遠くからでも見える目印）
		const corners = [
			[xa, za],
			[xa, zb],
			[xb, za],
			[xb, zb],
		]
		for (let i = 0; i < corners.length; i++) {
			const c = corners[i]
			rect(c[0] - 1, y0 + 1, c[1] - 1, c[0] + 1, y0 + 10, c[1] + 1, ST)
			rect(c[0] - 1, y0 + 11, c[1] - 1, c[0] + 1, y0 + 11, c[1] + 1, CAP)
			block1(c[0], y0 + 11, c[1], PIL)
			block1(c[0], y0 + 12, c[1], LAMP)
		}
		// 正面(+Z、球場側)の「LOBBY」看板：中央の出入口の上にアーチ
		const word = "LOBBY"
		const w = word.length * 4 - 1
		const sx = o[0] - Math.floor(w / 2) - 2,
			ex = o[0] + Math.floor(w / 2) + 2
		rect(sx, y0 + H + 1, zb, ex, y0 + H + 8, zb, ST) // 看板の石板
		rect(sx, y0 + H + 9, zb, ex, y0 + H + 9, zb, CAP)
		rect(o[0] - 2, y0 + 1, zb, o[0] + 2, y0 + H, zb, "Air") // アーチの下は通れる
		for (let c = 0; c < word.length; c++) {
			const g = FONT[word[c]]
			for (let r = 0; r < 5; r++)
				for (let k = 0; k < 3; k++) {
					if (g[r][k] !== "1") continue
					const y = y0 + H + 7 - r
					// 外側（球場から -Z を向いて見る → 右が +X）
					block1(o[0] - Math.floor(w / 2) + c * 4 + k, y, zb + 1, B.LINE)
					// 内側（ロビーから +Z を向いて見る → 右が -X）
					block1(o[0] + Math.floor(w / 2) - (c * 4 + k), y, zb - 1, B.LINE)
				}
		}
		// ロビー内の目印：中央に石の噴水台風の台座＋ランタン
		rect(o[0] - 1, y0 + 1, cz - 1, o[0] + 1, y0 + 1, cz + 1, CAP)
		block1(o[0], y0 + 2, cz, PIL)
		block1(o[0], y0 + 3, cz, LAMP)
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
		R: ["110", "101", "110", "101", "101"],
		Y: ["101", "101", "010", "010", "010"],
		U: ["101", "101", "101", "101", "111"],
		I: ["111", "010", "010", "010", "111"],
		N: ["101", "111", "111", "111", "101"],
		T: ["111", "010", "010", "010", "010"],
		P: ["110", "101", "110", "100", "100"],
		0: ["111", "101", "101", "101", "111"],
		1: ["010", "110", "010", "010", "111"],
		2: ["111", "001", "111", "100", "111"],
		3: ["111", "001", "111", "001", "111"],
		4: ["101", "101", "111", "001", "001"],
		5: ["111", "100", "111", "001", "111"],
		6: ["111", "100", "111", "101", "111"],
		7: ["111", "001", "010", "010", "010"],
		8: ["111", "101", "111", "101", "111"],
		9: ["111", "101", "111", "001", "111"],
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
		return [origin[0] - LX() * (c - 32), boardTopY() - r]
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

	// スコア表示（RED nn / BLU nn / INN n + T/B）。変化した時だけ描き直す
	let scoreCache = ""
	function setScoreboard(red, blue, inning, top) {
		if (!origin || state !== "built") return
		const sig = red + "," + blue + "," + inning + "," + top
		if (sig === scoreCache) return
		const z = boardZ()
		const p = boardXY(39, 10)
		if (!U.call("isBlockInLoadedChunk", [p[0], p[1], z], false)) return
		scoreCache = sig
		const two = function (n) {
			n = Math.max(0, Math.min(99, n))
			return (n < 10 ? " " : "") + n
		}
		const rows = [
			["RED " + two(red), 10],
			["BLU " + two(blue), 17],
			["INN " + Math.min(9, inning) + (top ? "T" : "B"), 24],
		]
		const ops = []
		for (let i = 0; i < rows.length; i++) {
			const a = boardXY(39, rows[i][1]),
				b = boardXY(61, rows[i][1] + 4)
			U.call("setBlockRect", [[a[0], a[1], z], [b[0], b[1], z], B.BOARD])
			const text = rows[i][0]
			for (let k = 0; k < text.length; k++) {
				const g = FONT[text[k]] || FONT[" "]
				for (let r = 0; r < 5; r++)
					for (let c = 0; c < 3; c++) {
						if (g[r][c] !== "1") continue
						const q = boardXY(39 + k * 4 + c, rows[i][1] + r)
						ops.push([q[0], q[1], z])
					}
			}
		}
		for (let j = 0; j < ops.length; j++) U.call("setBlock", [ops[j][0], ops[j][1], ops[j][2], B.BOARD_TEXT])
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
		if (catcherId !== null) U.call("deleteEntity", [catcherId])
		catcherId = null
		const c = U.call("attemptCreateMeshEntity", ["Person", { size: CFG.FIELD.CATCHER_SIZE, pose: "sitting" }, "捕手 / C"], null)
		if (c !== null && c !== undefined) {
			catcherId = c
			showCatcher(catcherShown)
		}
	}
	// 捕手の定位置（ホームベースの真後ろ。打者視点のじゃまにならないよう低く・小さめ）
	function catcherSpot() {
		return [hx(), gt(), hz() - CFG.FIELD.CATCHER_BACK]
	}
	// プレー中は Play の動く捕手に任せるので隠す
	let catcherViewHide = false // 人間が打席にいる間は打者視点のじゃまになるので隠す
	function hideCatcherForView(on) {
		if (catcherViewHide === !!on) return
		catcherViewHide = !!on
		showCatcher(catcherShown)
	}
	function showCatcher(on) {
		catcherShown = on
		if (catcherId === null) return
		const p = catcherSpot()
		const vis = on && !(catcherViewHide && CFG.FIELD.CATCHER_HIDE_FOR_BATTER)
		U.call("setPosition", [catcherId, p[0], vis ? p[1] : p[1] - 6, p[2]])
		U.call("setEntityRotation", [catcherId, 0, 0, 0]) // 投手(+Z)を向く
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
		if (catcherId !== null) U.call("deleteEntity", [catcherId])
		catcherId = null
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
		const lobbyBuilt = U.call("getLobbyDbValue", [F.DB_KEY_LOBBY], null)
		touched = {}
		chunksDirty = false
		chunksSavedAt = 0
		if (!forceRebuild && built === originStr(origin) && lobbyBuilt === originStr(origin)) {
			state = "built"
			plan = []
			planIdx = 0
			planKind = ""
		} else if (!forceRebuild && built === originStr(origin)) {
			// 球場はそのまま、ロビーだけ新しいレイアウトで自動生成
			state = "building"
			loadDone("lobby", forceRebuild)
			plan = lobbySteps()
			plan.push(buildScoreboard) // 左右の向きを直したスコアボードを描き直す
			scoreCache = ""
			planIdx = 0
			U.call("broadcastMessage", ["⚾ ロビーを自動生成しています…（赤/青チームエリア・ミニゲームのパッド）", { color: "#ffd84a" }])
		} else {
			state = "building"
			const resumed = loadDone("full", forceRebuild)
			clearOld = false
			for (let i = 0; i < F.DB_KEY_BUILT_OLD.length; i++) if (U.call("getLobbyDbValue", [F.DB_KEY_BUILT_OLD[i]], null) === originStr(origin)) clearOld = true
			plan = buildPlan()
			planIdx = 0
			U.call("broadcastMessage", [resumed ? "⚾ 球場の生成を続きから再開します（生成済みの部分はそのまま）" : "⚾ 球場を生成しています… (ホームベース: " + originStr(origin) + ")", { color: "#ffd84a" }])
		}
	}
	// 生成済みチャンクの読み込み（同じ位置・同じ種類のプランのときだけ）
	function loadDone(kind, force) {
		planKind = kind
		doneChunks = {}
		if (force) {
			U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, ""])
			return false
		}
		const raw = U.call("getLobbyDbValue", [F.DB_KEY_CHUNKS], null)
		if (typeof raw !== "string" || raw.length === 0) return false
		try {
			const d = JSON.parse(raw)
			if (d.o !== originStr(origin) || d.p !== kind || !Array.isArray(d.k)) return false
			for (let i = 0; i < d.k.length; i++) doneChunks[d.k[i]] = true
			return d.k.length > 0
		} catch (e) {
			return false
		}
	}
	function saveDone(t) {
		if (!chunksDirty || t - chunksSavedAt < 3000) return
		chunksDirty = false
		chunksSavedAt = t
		U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, JSON.stringify({ o: originStr(origin), p: planKind, k: Object.keys(doneChunks) })])
	}
	function init() {
		const o = loadOrigin()
		if (o) setOrigin(o, false)
	}
	// ORIGIN 未設定時：最初のプレイヤーの足元を使う
	function onPlayerJoin(playerId) {
		if (origin) {
			if (state === "built") U.call("setPlayerDbValue", [playerId, F.PLAYER_KEY_ORIGIN, originStr(origin)])
			return
		}
		if (originWaitStarted) return
		// ロビーDBが空でも、このプレイヤーが前に球場の場所を覚えていればそこを使う（毎回別の場所に作らない）
		const hint = U.call("getPlayerDbValue", [playerId, F.PLAYER_KEY_ORIGIN], null)
		if (typeof hint === "string") {
			const hp = hint.split(",").map(Number)
			if (hp.length === 3 && hp.every(isFinite)) {
				setOrigin(hp, false)
				return
			}
		}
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
			// プランを積み終えたら、キューが空になったチャンクを「生成済み」として記録
			if (planIdx >= plan.length) {
				for (const tk in touched) {
					if (chunkQ[tk]) continue
					doneChunks[tk] = true
					delete touched[tk]
					chunksDirty = true
				}
				saveDone(t)
			}
			if (!remaining && planIdx >= plan.length) {
				state = "built"
				// 完成したら途中経過の記録は不要（次回は生成済みフラグで判断）
				chunksDirty = false
				doneChunks = {}
				U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, ""])
				const ids = U.call("getPlayerIds", [], []) || []
				for (let i = 0; i < ids.length; i++) U.call("setPlayerDbValue", [ids[i], F.PLAYER_KEY_ORIGIN, originStr(origin)])
				U.call("setLobbyDbValue", [F.DB_KEY_BUILT, originStr(origin)])
				U.call("setLobbyDbValue", [F.DB_KEY_LOBBY, originStr(origin)])
				U.call("broadcastMessage", ["⚾ 球場とロビーが完成しました！ ロビーの赤/青の羊毛エリアに入ると試合に参加 / パッドでミニゲーム・フリー打撃", { color: "#7cff6b" }])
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
		LX: LX,
		init: init,
		tick: tick,
		onPlayerJoin: onPlayerJoin,
		setOrigin: setOrigin,
		_doneCount: function () {
			return Object.keys(doneChunks).length
		},
		rebuildLobby: function () {
			if (!origin) return false
			U.call("setLobbyDbValue", [F.DB_KEY_LOBBY, ""])
			setOrigin(origin, false)
			return true
		},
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
		basePos: basePos,
		bench: bench,
		codeBlockPos: codeBlockPos,
		inDugout: inDugout,
		ensureCodeBlocks: ensureCodeBlocks,
		setScoreboard: setScoreboard,
		pitcherStand: pitcherStand,
		lobbySpot: lobbySpot,
		bbox: bbox,
		setLamps: setLamps,
		placeNpc: placeNpc,
		showCatcher: showCatcher,
		hideCatcherForView: hideCatcherForView,
		catcherSpot: catcherSpot,
		npcMesh: function () {
			return npcId
		},
		catcherMesh: function () {
			return catcherId
		},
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
		if (!(isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2])) || Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) > 3e7) return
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
				minSize: 0.08,
				maxSize: 0.14,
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
		const extra4 = typeof Play !== "undefined" ? Play.knownMeshIds() : []
		const extra5 = typeof Match !== "undefined" ? Match.knownMeshIds() : []
		const all = players.concat(known, extra, extra2, extra3, extra4, extra5, aliveIds())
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
			const isPlay = rec.phase === "play" // 打球後のプレー中（野手・走者が動いている間）は長め
			if (t - rec.phaseAt > (isPlay ? CFG.PLAY.MAX_MS + 3000 : CFG.BALL.PHASE_MAX_MS) || t - rec.bornAt > (isPlay ? CFG.PLAY.MAX_MS + 8000 : CFG.BALL.HARD_MAX_MS)) {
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

	// 能力・スタミナによる補正（球速 +km/h、変化量の倍率）。元の定義は書き換えない。
	function adjust(def, speedAdd, breakMult) {
		if (!speedAdd && (breakMult === undefined || breakMult === 1)) return def
		const m = breakMult === undefined ? 1 : breakMult
		const out = Object.assign({}, def)
		out.speed = Math.round(U.clamp(def.speed + (speedAdd || 0), 55, 170))
		out.h = def.h * m
		out.v = def.v > 0 ? def.v * m : def.v * m
		if (def.wob) out.wob = def.wob * m
		out.tired = m < 0.95
		return out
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
		const brk = [-h * hand * bs * (CFG.FIELD.LEFT_X === -1 ? -1 : 1), v * bs, 0]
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
		adjust: adjust,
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
		if (Game.matchActive()) return Match.cpuPitchDef()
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
		const def = Game.adjustPitch(w.def, w.pitcherId) // 能力(球速)・スタミナ切れ(球速/変化量↓)
		const traj = Pitches.buildTrajectory(def, { release: rp, target: w.target, hand: w.hand })
		const rec = Balls.spawn(rp, { trailColor: Pitches.color(w.def) })
		if (!rec) {
			scheduleNext(1000)
			return
		}
		const t = U.now()
		live = {
			rec: rec,
			traj: traj,
			def: def,
			releaseAt: t,
			arriveAt: t + traj.Tms,
			batterId: Game.batter(),
			paId: Game.paId(),
			match: Game.matchActive(),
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
		if (live.match) Match.onRelease(live)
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
		if (!live.caught) Balls.trail(rec, null, CFG.BALL.PITCH_TRAIL_COUNT, CFG.BALL.PITCH_TRAIL_LIFE) // 変化の軌道が見えるよう長めに残す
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
		queued = null
		aimRaw = null
		aimNudgeY = 0
		Field.placeNpc(false)
		if (aimId !== null) U.call("deleteEntity", [aimId])
		aimId = null
		aimPoint = null
		scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
	}
	function createAim(pid) {
		lastAimSig = ""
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
	let aimRaw = null // 視点から求めた狙い（向きが取れない間は最後の値を使う）
	let aimNudgeY = 0 // ↑↓キーでの高さ補正
	let queued = null // 投げられない間に押されたクリック（解禁されたら自動で投げる）
	let lastAimSig = ""
	function nudge(pid, dx, dy) {
		if (pid !== human) return
		aimNudgeY = U.clamp(aimNudgeY + dy * CFG.BAT.NUDGE_STEP, -0.6, 0.6)
		updateAim()
	}
	function updateAim() {
		if (human === null || !Field.isReady()) return
		const z = Field.zone()
		const f = U.call("getPlayerFacingInfo", [human], null)
		if (f && f.camPos && f.dir && f.dir[2] < -0.05) {
			const s = (z.z - f.camPos[2]) / f.dir[2]
			aimRaw = [f.camPos[0] + f.dir[0] * s, f.camPos[1] + f.dir[1] * s]
		}
		const base = aimRaw || [z.cx, z.cy] // ホームを向いていなくても狙いはゾーン中央から
		const x = U.clamp(base[0], z.left - z.halfW * 0.9, z.right + z.halfW * 0.9)
		const y = U.clamp(base[1] + aimNudgeY, z.bottom - z.halfH * 0.7, z.top + z.halfH * 0.7)
		aimPoint = [x, y, z.z]
		// 位置がほぼ同じなら送らない（通信量を抑えてカクつきを減らす）
		const sig = Math.round(x * 100) + "," + Math.round(y * 100)
		if (aimId !== null && sig !== lastAimSig) {
			lastAimSig = sig
			U.call("setPosition", [aimId, x, y + CFG.MESH_Y_OFFSET, z.z + 0.5])
		}
	}
	function humanThrow(pid) {
		if (pid !== human) return
		if (Game.matchActive() && !Game.atBat()) {
			U.flash(pid, "middleTextLower", L(pid, "打者を待っています…", "Waiting for the batter..."), 700)
			return
		}
		if (windup) return // 投球モーション中の連打は無視
		if (!isIdle() || U.now() < nextPitchAt) {
			// 先行入力：投げられるようになったら自動で投げる
			queued = { pid: pid, until: U.now() + CFG.PITCH.QUEUE_MS }
			U.flash(pid, "middleTextLower", L(pid, "次の投球を予約しました", "Next pitch queued"), 600)
			return
		}
		queued = null
		updateAim()
		if (!aimPoint) return
		const def = currentPitch(pid)
		const sc = CFG.PITCH.CONTROL_SCATTER * Profile.condMult(pid, "CONTROL_MULT") * Profile.abilEff(pid, "control") * (Game.matchActive() ? Match.pitchMods().scatter : 1)
		const target = [aimPoint[0] + U.rand(-sc, sc), aimPoint[1] + U.rand(-sc, sc), aimPoint[2]]
		startWindup(def, target, pid, hand(pid), CFG.PITCH.HUMAN_WINDUP_MS)
	}
	function enforcePitcherSpot() {
		if (human === null || Play.active()) return // プレー中は投手も守備で動く
		const p = U.call("getPosition", [human], null)
		const s = Field.pitcherStand()
		if (p && U.dist(p, s) > 1.2) U.call("setPosition", [human, s[0], s[1], s[2]])
	}

	// ---------------- tick ----------------
	function tick(t) {
		if (windup && t >= windup.releaseAt) release()
		updateAim()
		if (queued && (queued.pid !== human || t > queued.until)) queued = null
		if (queued && !windup && isIdle() && t >= nextPitchAt && (!Game.matchActive() || Game.atBat())) humanThrow(queued.pid)
		enforcePitcherSpot()
		if (human !== null && Game.matchActive() && Game.atBat() && isIdle()) Match.ensureSign() // 人間投手にも捕手のサインを見せる
		const b = Game.batter()
		if (human === null && Game.atBat() && Field.isReady() && isIdle() && t >= nextPitchAt) {
			const def = cpuChoose(b)
			const st = Game.matchActive() ? Match.signTarget(b) : null // 捕手のサインに従うときはそのコースへ
			startWindup(def, st || chooseTarget(def, Game.cpuStrikeRate(b)), null, 1, CFG.PITCH.WINDUP_MS)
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
		nudge: nudge,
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
		if (batter === pid) {
			setupView(pid)
			enforceStand()
			Bats.givePlayer(pid, side(pid)) // 構えも左右を入れ替える
		}
		return hands[pid]
	}

	// ---------------- カーソル ----------------
	function mk(w, h, d, col) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: col, meshOffset: [0, 0, 0], hideDist: 60 }, ""], null)
		return id === undefined ? null : id
	}
	// ミートカーソルの大きさ（能力「ミート」で変わる）
	function cdim(pid) {
		const m = pid ? Profile.abilEff(pid, "contact") : 1
		return { w: C.CURSOR_W * m, h: C.CURSOR_H * m }
	}
	function createCursor() {
		deleteCursor()
		const T = 0.025
		const cd = cdim(batter)
		const W = cd.w,
			H = cd.h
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
		const cd = cdim(batter)
		const W = cd.w / 2,
			H = cd.h / 2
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
				if (isFinite(x) && isFinite(y) && isFinite(z)) api.setPosition(cursorIds[i], x + off[i][0], y + off[i][1] + CFG.MESH_Y_OFFSET, z - 0.02)
			} catch (e) {
				U.warn("cursor", e)
			}
		}
	}
	// 矢印キーでの微調整（視点でカーソルが動かない環境の補助）
	let nudgeOff = [0, 0]
	let lastAim = null // 最後に視点から求めた位置
	function nudge(pid, dx, dy) {
		if (pid !== batter) return
		const st = C.NUDGE_STEP
		nudgeOff = [U.clamp(nudgeOff[0] + dx * st, -0.6, 0.6), U.clamp(nudgeOff[1] + dy * st, -0.6, 0.6)]
		updateCursor()
	}
	// ---------------- 到達点ヒント（だいたいこの辺に来る、の目安） ----------------
	let hintIds = []
	let hintFor = null
	let hintOff = [0, 0]
	function createHint() {
		deleteHint()
		const T = 0.02,
			S = C.HINT_SIZE,
			col = [120, 200, 255]
		hintIds = [mk(S, T, T, col), mk(S, T, T, col), mk(T, S, T, col), mk(T, S, T, col)]
		hideHint()
	}
	function deleteHint() {
		for (let i = 0; i < hintIds.length; i++) if (hintIds[i] !== null) U.call("deleteEntity", [hintIds[i]])
		hintIds = []
		hintFor = null
	}
	function hideHint() {
		for (let i = 0; i < hintIds.length; i++) if (hintIds[i] !== null) U.call("setPosition", [hintIds[i], 0, -200, 0])
	}
	function updateHint() {
		if (!C.HINT || !hintIds.length) return
		const live = Pitching.getLive()
		if (!live || live.batterId !== batter || live.swung || live.resolved) {
			if (hintFor) {
				hintFor = null
				hideHint()
			}
			return
		}
		const p = (U.now() - live.releaseAt) / Math.max(1, live.arriveAt - live.releaseAt)
		if (p < C.HINT_FROM) return
		if (hintFor !== live) {
			hintFor = live
			hintOff = [U.rand(-1, 1) * C.HINT_ERR, U.rand(-1, 1) * C.HINT_ERR] // 球ごとに一度だけずらす（毎tick揺らさない）
		}
		const a = live.traj.arrive
		const x = a[0] + hintOff[0],
			y = a[1] + hintOff[1],
			z = a[2] - 0.05,
			h = C.HINT_SIZE / 2
		const off = [[0, h], [0, -h], [-h, 0], [h, 0]]
		for (let i = 0; i < hintIds.length; i++) if (hintIds[i] !== null) U.call("setPosition", [hintIds[i], x + off[i][0], y + off[i][1] + CFG.MESH_Y_OFFSET, z])
	}
	// ---------------- 見えない壁（マウスの指す点を壁面に当てるため） ----------------
	let wallBlocks = [] // 置いたブロック座標
	let wallZ = null
	function buildAimWall() {
		removeAimWall()
		if (C.AIM_MODE !== "cursor" || C.CAMERA !== "fixed" || !C.AIM_WALL) return
		const z = Field.zone()
		const kz = Math.ceil(z.z + 0.01)
		const m = C.AIM_WALL_MARGIN
		const x0 = Math.floor(z.left - m),
			x1 = Math.floor(z.right + m),
			y0 = Math.floor(Field.groundTop()),
			y1 = Math.floor(z.top + m)
		for (let x = x0; x <= x1; x++)
			for (let y = y0; y <= y1; y++) {
				const cur = U.call("getBlock", [x, y, kz], null)
				if (cur !== "Air") continue // 何かあるところには置かない
				U.call("setBlock", [x, y, kz, "Invisible Solid"])
				wallBlocks.push([x, y, kz])
			}
		wallZ = kz
	}
	function removeAimWall() {
		for (let i = 0; i < wallBlocks.length; i++) U.call("setBlock", [wallBlocks[i][0], wallBlocks[i][1], wallBlocks[i][2], "Air"])
		wallBlocks = []
		wallZ = null
	}
	function updateCursor() {
		if (batter === null || !Field.isReady()) return
		if (wallZ === null && !Play.active() && Pitching.getLive()) buildAimWall() // 次の投球で壁を作り直す
		const z = Field.zone()
		const f = U.call("getPlayerFacingInfo", [batter], null)
		if (f && f.dir && C.CAMERA === "fixed" && C.AIM_MODE === "cursor") {
			// マウスカーソルの下の点を向く（playerFacing:"cursor"）。dir は「視点→マウスの下で当たった点」の方向。
			// ゾーンの後ろに見えない壁（aimWall）を置いてあるので、当たった点は必ず壁の面にある
			// → 視点＋dir で壁面の点 P が分かる → 固定カメラ→P の線がゾーン面と交わる所がカーソル
			const cam = Field.batterCamera(side(batter))
			let o = f.camPos
			if (!o) {
				const pp = U.call("getPosition", [batter], null)
				o = pp ? [pp[0], pp[1] + 1.6, pp[2]] : cam
			}
			const d = f.dir
			const wz = wallZ !== null ? wallZ : z.z
			if (d[2] > 0.02) {
				const sD = (wz - o[2]) / d[2]
				const P = [o[0] + d[0] * sD, o[1] + d[1] * sD, wz]
				const k = (z.z - cam[2]) / (P[2] - cam[2])
				lastAim = [cam[0] + (P[0] - cam[0]) * k, cam[1] + (P[1] - cam[1]) * k]
			}
		} else if (f && f.dir && f.dir[2] > 0.05) {
			// fixed カメラ中は camPos が頭の位置を返すことがあるので、視線の起点はカメラ位置にそろえる
			const o = C.CAMERA === "fixed" ? Field.batterCamera(side(batter)) : f.camPos
			if (o) {
				const s = (z.z - o[2]) / f.dir[2]
				lastAim = [o[0] + f.dir[0] * s, o[1] + f.dir[1] * s]
			}
		}
		const base = lastAim || [z.cx, z.cy] // 向きが取れなくてもカーソルは必ず出す
		const m = 0.35
		const x = U.clamp(base[0] + nudgeOff[0], z.left - m, z.right + m)
		const y = U.clamp(base[1] + nudgeOff[1], z.bottom - m, z.top + m)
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
			const camOpt = {
					mode: "fixed",
					position: Field.batterCamera(side(pid)),
					lookAt: [hm[0], hm[1] + 0.55, hm[2] + 5],
					fov: C.CAM_FOV,
					// cursor: 画面は動かさず、マウスカーソルの位置にミートカーソルが付いてくる
					playerLook: C.AIM_MODE === "cursor" ? undefined : { maxYaw: C.CAM_LOOK_YAW, maxPitch: C.CAM_LOOK_PITCH },
					playerFacing: C.AIM_MODE === "cursor" ? "cursor" : "camera",
					blendInMs: 300,
				}
			if (camOpt.playerLook === undefined) delete camOpt.playerLook
			U.call("setClientOption", [pid, "gameCamera", camOpt])
		} else {
			U.call("setCameraDirection", [pid, [0, z.cy - (s[1] + 1.6), z.z - s[2]]])
		}
	}
	function enter(pid) {
		batter = pid
		nudgeOff = [0, 0]
		lastAim = null
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false, crosshairText: "" }])
		setupView(pid)
		// 投手の方を向く
		const st = standPos(pid),
			mt = Field.moundTop()
		U.call("setCameraDirection", [pid, [mt[0] - st[0], 0, mt[2] - st[2]]])
		createCursor()
		buildAimWall()
		createHint()
		updateCursor()
		Bats.givePlayer(pid, side(pid))
		Field.hideCatcherForView(true)
	}
	function exit(pid) {
		if (batter !== pid) return
		batter = null
		Bats.takePlayer(pid)
		Field.hideCatcherForView(false)
		deleteCursor()
		deleteHint()
		removeAimWall()
		camFor = pid
		resetCamera(pid)
		U.call("setClientOptionToDefault", [pid, "speedMultiplier"])
		U.call("setClientOptionToDefault", [pid, "jumpAmount"])
		U.call("setClientOptionToDefault", [pid, "canChange"])
		U.call("setClientOption", [pid, "crosshairText", ""])
	}
	function enforceStand() {
		if (batter === null || Play.active()) return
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
		Bats.swingPlayer(pid, side(pid))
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
		const cd = cdim(pid)
		const hw = (cd.w / 2) * k + CFG.BALL.SIZE * 0.3
		const hh = (cd.h / 2) * k + CFG.BALL.SIZE * 0.3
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
	// NPC 打者のスイング（Match が投球の到達時刻に呼ぶ）。h=null は空振り
	function npcSwing(h) {
		const live = Pitching.getLive()
		if (!live || live.swung || live.resolved || live.batterId !== null) return
		live.swung = true
		Bats.swingNpc("match")
		if (h) launch(Pitching.takeLive(), h)
	}

	// ---------------- 打球 ----------------
	function launch(live, h) {
		if (!live) return
		const rec = live.rec
		const pid = live.batterId
		const def = live.def
		Balls.setPhase(rec, "batted")
		removeAimWall() // 走り出す打者のじゃまにならないよう壁は片付ける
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
		v *= pid ? Profile.abilEff(pid, "power") : h.vMult || 1 // 能力「パワー」
		let la = 20 + 40 * h.dyn + U.rand(-4, 4)
		if (h.core) la = U.rand(23, 33)
		la += pid ? Profile.abilEff(pid, "traj") : 0 // 能力「弾道」
		la = U.clamp(la, -20, 75)
		const sign = pid ? (hand(pid) === "R" ? 1 : -1) : h.side || 1 // 右打者の引っ張り = レフト(+X)。NPC は h.side
		let spray = sign * (-h.e / C.HIT_WINDOW_MS) * C.SPRAY_MAX_DEG + h.dxn * Field.LX() * -6 * sign + U.rand(-4, 4)
		if (pid && Profile.hasSkill(pid, "wide") && spray * sign < -5) v *= 1.07 // 特殊能力「広角打法」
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
		const vel = [Field.LX() * vh * Math.sin(sr), v * Math.sin(lr), vh * Math.cos(sr)]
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
			paId: live.paId,
			match: !!live.match,
			hold: false, // 人間の守備（ファインプレー/捕球待ち）で結果を保留中
		}
		Balls.move(rec, a)
		rec.update = battedUpdate
		rec.onDestroy.push(function () {
			if (active && active.rec === rec && active.play && !active.play.ended) Play.onBallLost(active)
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
		if (pid && h.core) U.call("shakePlayerCamera", [pid, 0.25, 180])
		if (pid) U.flash(pid, "middleTextLower", (h.core ? L(pid, "芯でとらえた！ ", "Sweet spot! ") : "") + L(pid, "打球速度 ", "Exit velo ") + Math.round(v * 3.6) + "km/h  " + h.timingText + (h.power ? L(pid, "（強振）", " (power)") : ""), 1400)
		if (tip) finish({ kind: "foul", label: L(pid, "ファウルチップ", "Foul tip") })
		// 野手・走者が自律的に動くプレー（ホームラン・ふつうのファウルは従来どおり）
		const live2 = !tip && Play.start(active)
		if (pid && C.HIT_CAMERA && (live2 || (v >= C.HIT_CAMERA_MIN_SPEED && la > 5 && !tip))) startCamera(pid, rec.id)
	}

	// 中継カメラ：打球と本塁がいつも画面に入る（"frame"）。古い固定カメラは HIT_CAMERA_MODE="fixed"
	function startCamera(pid, ballId) {
		const hm = Field.home()
		if (C.HIT_CAMERA_MODE === "frame") U.call("setClientOption", [pid, "gameCamera", { mode: "frame", targets: [ballId, hm], viewHeading: 0, viewElevation: 32, padding: 10, closestDistance: 18, furthestDistance: 150, blendInMs: 250 }])
		else U.call("setClientOption", [pid, "gameCamera", { mode: "fixed", position: [hm[0], hm[1] + 7, hm[2] - 8], lookAt: ballId, blendInMs: 200 }])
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
		if (s.play) return Play.ballTick(s, rec, t, dt)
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
		// 人間の野手（守備モードB）の捕球チェック
		if (s.match && !s.result && !s.passedFence) {
			const c = Match.flightCheck(s, p, t)
			if (c) finishFor(s, c)
		}
		// 地面
		if (p[1] <= gt + r && !s.passedFence) {
			p[1] = gt + r
			if (!s.landed) {
				s.landed = true
				s.landAt = t
				let res = judgeLanding(p, s, t)
				if (s.match && !s.result) res = Match.filterLanding(s, p, t, res) // null = 人間の守備待ち
				if (res) finish(res)
			}
			s.bounces++
			s.vel[1] = Math.abs(s.vel[1]) * C.BOUNCE
			s.vel[0] *= C.ROLL_FRICTION
			s.vel[2] *= C.ROLL_FRICTION
			if (s.bounces >= 3 || U.len(s.vel) < 2) {
				if (!s.killAt && !s.hold) s.killAt = t + 250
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
		if (s.result && !s.killAt && !s.hold) s.killAt = s.result.kind === "hr" ? t + 2200 : t + 1000
		if (s.killAt && t >= s.killAt) Balls.destroy(rec, s.result && s.result.kind === "hr" ? "homerun" : "landed")
	}

	// 着弾点から簡易守備判定
	function fielderPos(f) {
		const a = U.deg2rad(f.angle)
		return [Field.LX() * f.dist * Math.sin(a), f.dist * Math.cos(a)]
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
		// 試合中は守備側の野手の能力・人間の守備モードを反映（モードBの人間は自動判定しない）
		const mods = []
		for (let i = 0; i < fs.length; i++) mods.push(s.match ? Match.fielderMod(i) : { skip: false, mult: 1 })
		if (s.launch < 10) {
			// ゴロ：打球の進路に内野手がいればアウト
			if (v < 20 && Math.random() < 0.8) return { kind: "out", label: L(pid, "ボテボテのゴロ…アウト", "Weak grounder... out"), distM: distM }
			const reach0 = CFG.GROUNDER_REACH[0] + CFG.GROUNDER_REACH[1] / Math.max(10, v)
			let best = null
			let near = null
			for (let i = 0; i < fs.length; i++) {
				if (!fs[i].infield || mods[i].skip) continue
				const d = Math.abs(s.spray - fs[i].angle)
				if (d > 60) continue
				const lateral = fs[i].dist * Math.sin(U.deg2rad(d))
				const m = lateral - reach0 * mods[i].mult
				if (!near || m < near.m) near = { i: i, m: m }
				if (m <= 0 && (!best || lateral < best.l)) best = { f: fs[i], l: lateral, i: i }
			}
			if (best) return { kind: "out", label: L(pid, best.f.name + "ゴロ アウト", "Grounder to " + best.f.en + ", out"), distM: distM, fi: best.i, ground: true }
			const nf = near ? near.i : -1
			const nm = near ? near.m : 99
			if (v > 42 && Math.abs(s.spray) > 37) return { kind: "double", label: L(pid, "線際を破るツーベース！", "Down the line! Double!"), bases: 2, distM: distM, fi: nf, margin: nm, ground: true }
			return { kind: "single", label: L(pid, "ゴロで抜けた！ヒット！", "Ground ball through! Single!"), bases: 1, distM: distM, fi: nf, margin: nm, ground: true }
		}
		// フライ・ライナー：落下点に間に合う野手がいればアウト
		const hang = (t - s.launchAt) / 1000
		const lx = p[0] - Field.home()[0],
			lz = p[2] - Field.home()[2]
		let best = null
		for (let i = 0; i < fs.length; i++) {
			if (mods[i].skip) continue
			const fp = fielderPos(fs[i])
			const d = Math.sqrt((fp[0] - lx) * (fp[0] - lx) + (fp[1] - lz) * (fp[1] - lz))
			const margin = d - (CFG.FIELDER_REACH + CFG.FIELDER_SPEED * mods[i].mult * Math.max(0, hang - CFG.FIELDER_REACT))
			if (!best || margin < best.m) best = { f: fs[i], m: margin, i: i }
		}
		if (best && best.m <= 0) {
			const kj = s.launch > 50 ? "ポップフライ" : s.launch > 22 ? "フライ" : "ライナー"
			const ke = s.launch > 50 ? "Pop-up" : s.launch > 22 ? "Fly ball" : "Line drive"
			return { kind: "out", label: L(pid, best.f.name + "への" + kj + " アウト", ke + " to " + best.f.en + ", out"), distM: distM, fi: best.i, fly: true }
		}
		const fi = best ? best.i : -1
		const fm = best ? best.m : 99
		if (pol.r < HD.BLOOP) return { kind: "single", label: L(pid, "ポテンヒット！", "Bloop single!"), bases: 1, distM: distM, fi: fi, margin: fm }
		if (pol.r > HD.TRIPLE && Math.abs(pol.th) > 15) return { kind: "triple", label: L(pid, "スリーベースヒット！！", "Triple!!"), bases: 3, distM: distM, fi: fi, margin: fm }
		if (pol.r >= HD.DOUBLE || (best && best.m > HD.GAP)) return { kind: "double", label: L(pid, "ツーベースヒット！", "Double!"), bases: 2, distM: distM, fi: fi, margin: fm }
		return { kind: "single", label: L(pid, "クリーンヒット！", "Clean single!"), bases: 1, distM: distM, fi: fi, margin: fm }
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
		finishFor(active, res)
	}
	// 保留していた打球の結果を確定（ボールが消えた後でも呼べる）
	function finishFor(s, res) {
		if (!s || s.result || !res) return
		s.result = res
		s.hold = false
		Game.onBattedResult(s, res)
	}

	function tick() {
		if (batter === null) return
		enforceStand()
		updateCursor()
		updateHint()
	}

	return {
		tick: tick,
		enter: enter,
		exit: exit,
		swing: swing,
		npcSwing: npcSwing,
		nudge: nudge,
		stepPhysics: stepPhysics,
		cursorPos: function () {
			return cursor
		},
		finishFor: finishFor,
		activeBall: function () {
			return active
		},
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
	const POS_KEYS = ["auto", "P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]
	const ABIL_BASE = 50 // 初期値
	const ABIL_MAX_V = 100 // 上限
	const PITCH_KEYS = ["velo", "control", "stamina", "breaking"]
	const BAT_KEYS = ["traj", "contact", "power", "speed", "arm", "defense"]
	const ABIL_KEYS = PITCH_KEYS.concat(BAT_KEYS)
	const START_PTS = 30 // 初期の手持ちポイント
	const PTS_PER_AP = 5 // 1AP = 5ポイント
	const AP_COIN = 250 // コインで能力ポイント(5pt)を買うときの値段

	function avBlank() {
		const o = {}
		for (let i = 0; i < ABIL_KEYS.length; i++) o[ABIL_KEYS[i]] = ABIL_BASE
		return o
	}
	function blank() {
		const slots = []
		for (let i = 0; i < CFG.CUSTOM_SLOTS; i++) slots.push(null)
		return {
			xp: START.xp,
			coin: START.coin,
			owned: START.owned.slice(),
			loadout: START.owned.slice(),
			customs: slots,
			stats: { ab: 0, h: 0, hr: 0, bb: 0, k: 0, best: 0, pk: 0, pout: 0, rbi: 0, sb: 0, fine: 0, w: 0, l: 0, d: 0, games: 0 },
			// オプション（[B]キー）
			pos: "auto", // 希望ポジション auto | P | C | 1B | 2B | 3B | SS | LF | CF | RF
			fmode: "A", // 守備操作モード A=半自動+ファインプレークリック / B=自分で走って捕球&送球
			npcLv: 2, // NPC難易度（1人プレイ時）1初級 2中級 3上級 4最強
			// 能力（0=G … 7=S）と能力ポイント
			av: avBlank(),
			pts: START_PTS,
			sk: [], // 解放済み特殊能力
			skEq: [], // 装備中の特殊能力
			gear: ["bat_wood"], // 所持道具
			eq: { bat: "bat_wood" }, // 装備中の道具 bat/glove/spike
			inv: {}, // 消耗アイテム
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
				if (POS_KEYS.indexOf(d.pos) !== -1) p.pos = d.pos
				if (d.fmode === "A" || d.fmode === "B") p.fmode = d.fmode
				if (isFinite(d.npcLv)) p.npcLv = U.clamp(Math.round(d.npcLv), 1, 4)
				if (d.av && typeof d.av === "object") {
					for (const k3 in p.av) if (isFinite(d.av[k3])) p.av[k3] = U.clamp(Math.round(d.av[k3]), 0, ABIL_MAX_V)
					if (isFinite(d.pts)) p.pts = Math.max(0, Math.floor(d.pts))
				} else if (d.abil) {
					// 旧形式(G〜S 0〜7 + AP) → 使ったAPも含めて全額ポイントに変換（能力は50に）
					let ap = isFinite(d.ap) ? Math.max(0, d.ap) : 0
					for (const k4 in d.abil) for (let lv = 2; lv < d.abil[k4]; lv++) ap += lv + 1
					p.pts = START_PTS + Math.floor(ap) * PTS_PER_AP
				}
				if (Array.isArray(d.sk)) p.sk = d.sk.filter(function (k) {
					return skillDef(k) !== null
				})
				if (Array.isArray(d.skEq)) p.skEq = d.skEq.filter(function (k) {
					return p.sk.indexOf(k) !== -1
				}).slice(0, SKILL_SLOTS)
				if (Array.isArray(d.gear)) for (let i = 0; i < d.gear.length; i++) if (gearDef(d.gear[i]) && p.gear.indexOf(d.gear[i]) === -1) p.gear.push(d.gear[i])
				if (d.eq && typeof d.eq === "object") for (const s in d.eq) {
					const g = gearDef(d.eq[s])
					if (g && g.slot === s && p.gear.indexOf(g.key) !== -1) p.eq[s] = g.key
				}
				if (d.inv && typeof d.inv === "object") for (const k5 in d.inv) if (itemDef(k5) && isFinite(d.inv[k5])) p.inv[k5] = Math.max(0, Math.floor(d.inv[k5]))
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
		const d = { xp: p.xp, coin: p.coin, owned: p.owned, loadout: p.loadout, customs: p.customs, stats: p.stats, lang: p.lang, cond: p.cond, hs: p.hs, pos: p.pos, fmode: p.fmode, npcLv: p.npcLv, av: p.av, pts: p.pts, sk: p.sk, skEq: p.skEq, gear: p.gear, eq: p.eq, inv: p.inv }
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

	// ---------------- 能力（初期50・上限100・パワプロ配色 G〜S） ----------------
	//  値 v(0〜100) は内部で「旧ランク lv」= (v-30)/10 に換算（50 → 2 = 基準値1.0、100 → 7）。
	//  道具の補正は値に加算（最大 +10 で 110 まで）。NPC は Match 側で lv を直接使う。
	function lvOf(v) {
		return (v - 30) / 10
	}
	function eff(key, lv) {
		lv = U.clamp(lv === undefined ? 2 : lv, -3, 8)
		if (key === "contact") return 0.92 + 0.04 * lv // ミートカーソルの大きさ倍率（50=1.0 / 100=1.2）
		if (key === "power") return 0.96 + 0.02 * lv // 打球初速の倍率（飛距離）
		if (key === "speed") return 6.6 + 0.25 * lv // 走る速さ m/秒（盗塁・内野安打・守備範囲）
		if (key === "velo") return Math.round((lv - 2) * 2.4) // 球速 +km/h
		if (key === "control") return Math.max(0.4, 1.3 - 0.1 * lv) // 制球ブレ倍率
		if (key === "stamina") return Math.round(60 + 10 * lv) // スタミナ最大値
		if (key === "breaking") return 0.9 + 0.05 * lv // 変化量倍率
		if (key === "traj") return (lv - 2) * 2.5 // 打球角度 +度（弾道）
		if (key === "arm") return 0.95 + 0.025 * lv // 送球（守備範囲の補正に含める）
		if (key === "defense") return 0.9 + 0.05 * lv // 守備範囲倍率
		return 1
	}
	function val(pid, key) {
		const a = get(pid).av
		return a && isFinite(a[key]) ? a[key] : ABIL_BASE
	}
	// 道具・特殊能力を含めた実効値
	function totalVal(pid, key) {
		return val(pid, key) + gearBonus(pid, key)
	}
	function abil(pid, key) {
		return lvOf(totalVal(pid, key))
	}
	function abilEff(pid, key) {
		let e = eff(key, abil(pid, key))
		if (key === "contact") {
			if (hasSkill(pid, "avg")) e *= 1.08
			if (hasSkill(pid, "chance") && typeof Match !== "undefined" && Match.chance()) e *= 1.08
			if (typeof Match !== "undefined" && Match.intimidated(pid)) e *= 0.92
		} else if (key === "power") {
			if (hasSkill(pid, "power")) e *= 1.04
			if (hasSkill(pid, "chance") && typeof Match !== "undefined" && Match.chance()) e *= 1.03
		} else if (key === "traj" && hasSkill(pid, "power")) e += 3
		else if (key === "defense" && hasSkill(pid, "glovework")) e *= 1.1
		else if (key === "arm" && hasSkill(pid, "laser")) e *= 1.08
		else if (key === "breaking" && hasSkill(pid, "kire")) e *= 1.1
		else if (key === "velo" && hasSkill(pid, "nobi")) e += 3
		return e
	}
	function rankOf(v) {
		v = Math.round(v)
		return v >= 90 ? "S" : v >= 80 ? "A" : v >= 70 ? "B" : v >= 60 ? "C" : v >= 50 ? "D" : v >= 40 ? "E" : v >= 30 ? "F" : "G"
	}
	const RANK_COLOR = { S: "#ff6ec7", A: "#a64dff", B: "#ff3b3b", C: "#ff9a1f", D: "#ffe14d", E: "#9be04b", F: "#5fd8ff", G: "#9a9a9a" }
	const RANK_ICON = { S: "🩷", A: "🟣", B: "🔴", C: "🟠", D: "🟡", E: "🟢", F: "🩵", G: "🩶" }
	function rankColor(v) {
		return RANK_COLOR[rankOf(v)]
	}
	function rankIcon(v) {
		return RANK_ICON[rankOf(v)]
	}
	// 互換: 旧 lv → 文字（NPC 表示用）
	function abilLetter(lv) {
		return rankOf(lv * 10 + 30)
	}
	function abilName(key, pid) {
		const n = {
			contact: ["ミート", "Contact"],
			power: ["パワー", "Power"],
			speed: ["走力", "Speed"],
			traj: ["弾道", "Trajectory"],
			arm: ["肩力", "Arm"],
			defense: ["守備力", "Fielding"],
			velo: ["球速", "Velocity"],
			control: ["コントロール", "Control"],
			stamina: ["スタミナ", "Stamina"],
			breaking: ["変化球", "Breaking"],
		}[key]
		return n ? L(pid, n[0], n[1]) : key
	}
	// 値を直接指定（差分のポイントを消費/返却）。0〜100
	function setVal(pid, key, v) {
		const p = get(pid)
		if (ABIL_KEYS.indexOf(key) === -1) return { ok: false, msg: "?" }
		v = U.clamp(Math.round(Number(v)), 0, ABIL_MAX_V)
		if (!isFinite(v)) return { ok: false, msg: L(pid, "数値を入力してください", "Enter a number") }
		const cur = val(pid, key)
		const diff = v - cur
		if (diff === 0) return { ok: false, msg: abilName(key, pid) + L(pid, " は変わりません", " unchanged") }
		if (diff > p.pts) return { ok: false, msg: L(pid, "ポイントが足りません（必要 ", "Not enough points (need ") + diff + " / " + p.pts + ")" }
		p.pts -= diff
		p.av[key] = v
		save(pid)
		return { ok: true, msg: abilName(key, pid) + " " + cur + rankOf(cur) + " → " + v + rankOf(v) + L(pid, "（残り ", " (left ") + p.pts + "pt)" }
	}
	function raiseAbil(pid, key, n) {
		return setVal(pid, key, val(pid, key) + (n || 5))
	}
	// 振り直し（全能力を50に戻し、差分を全額返却）
	function resetAbil(pid) {
		const p = get(pid)
		for (let i = 0; i < ABIL_KEYS.length; i++) {
			const k = ABIL_KEYS[i]
			p.pts += val(pid, k) - ABIL_BASE
			p.av[k] = ABIL_BASE
		}
		p.pts = Math.max(0, p.pts)
		save(pid)
		return { ok: true, msg: L(pid, "能力を振り直しました（", "Abilities reset (") + p.pts + "pt)" }
	}
	function buyAp(pid) {
		const p = get(pid)
		if (p.coin < AP_COIN) return { ok: false, msg: L(pid, "コインが足りません（", "Not enough coins (") + AP_COIN + ")" }
		p.coin -= AP_COIN
		p.pts += PTS_PER_AP
		save(pid)
		return { ok: true, msg: "+" + PTS_PER_AP + "pt (" + p.pts + "pt)" }
	}
	// 試合報酬などの AP は 1AP = 5 ポイント
	function addAp(pid, n) {
		get(pid).pts += n * PTS_PER_AP
		save(pid)
	}

	// ---------------- 特殊能力 ----------------
	//  コインで解放、または実績(ach)達成で無料解放。装備は最大 SKILL_SLOTS 個
	const SKILLS = [
		{ key: "power", t: "B", ja: "パワーヒッター", en: "Power Hitter", dja: "弾道+3度・打球初速x1.04", den: "+3° launch, x1.04 exit velo", price: 1500, ach: ["hr", 20] },
		{ key: "avg", t: "B", ja: "アベレージヒッター", en: "Average Hitter", dja: "ミートカーソル x1.08", den: "Contact cursor x1.08", price: 1500, ach: ["h", 60] },
		{ key: "wide", t: "B", ja: "広角打法", en: "Spray Hitter", dja: "流し打ちでも飛距離が落ちない（逆方向 初速x1.07）", den: "Opposite-field hits fly far (x1.07)", price: 1200, ach: ["h", 40] },
		{ key: "chance", t: "B", ja: "チャンス◎", en: "Clutch ◎", dja: "得点圏でミートx1.08・パワーx1.03", den: "RISP: contact x1.08, power x1.03", price: 1200, ach: ["rbi", 30] },
		{ key: "steal", t: "B", ja: "盗塁◎", en: "Base Stealer ◎", dja: "盗塁成功率 +12%", den: "+12% steal success", price: 1000, ach: ["sb", 10] },
		{ key: "glovework", t: "B", ja: "守備職人", en: "Gold Glove", dja: "守備範囲 x1.1", den: "Fielding range x1.1", price: 1000, ach: ["fine", 10] },
		{ key: "laser", t: "B", ja: "レーザービーム", en: "Laser Arm", dja: "肩力 x1.08（守備範囲に反映）", den: "Arm x1.08 (affects range)", price: 900, ach: null },
		{ key: "nobi", t: "P", ja: "ノビ◎", en: "Rising Fastball ◎", dja: "全球種 球速+3km/h", den: "+3 km/h on all pitches", price: 1500, ach: ["pk", 40] },
		{ key: "kire", t: "P", ja: "キレ◎", en: "Sharp Break ◎", dja: "変化量 x1.1", den: "Break x1.1", price: 1500, ach: ["pk", 60] },
		{ key: "k", t: "P", ja: "奪三振", en: "Strikeout Artist", dja: "2ストライクから変化量 x1.12", den: "Break x1.12 with 2 strikes", price: 1300, ach: ["pk", 30] },
		{ key: "intim", t: "P", ja: "威圧感", en: "Intimidator", dja: "相手打者のミートカーソル x0.92", den: "Opposing batter's cursor x0.92", price: 2000, ach: ["w", 10] },
		{ key: "iron", t: "P", ja: "鉄腕", en: "Iron Arm", dja: "スタミナ消費 x0.8", den: "Stamina use x0.8", price: 1300, ach: ["games", 15] },
	]
	const SKILL_SLOTS = 5
	function skillDef(key) {
		for (let i = 0; i < SKILLS.length; i++) if (SKILLS[i].key === key) return SKILLS[i]
		return null
	}
	function skillName(s, pid) {
		return L(pid, s.ja, s.en)
	}
	function achMet(pid, s) {
		return !!(s.ach && (get(pid).stats[s.ach[0]] || 0) >= s.ach[1])
	}
	function achText(s, pid) {
		if (!s.ach) return ""
		const n = { hr: ["本塁打", "HR"], h: ["安打", "hits"], rbi: ["打点", "RBI"], sb: ["盗塁", "SB"], fine: ["ファインプレー", "fine plays"], pk: ["奪三振", "K"], w: ["勝利", "wins"], games: ["試合", "games"] }[s.ach[0]]
		return L(pid, "実績: 通算" + n[0] + s.ach[1] + "で無料", "Free at " + s.ach[1] + " career " + n[1])
	}
	function hasSkill(pid, key) {
		if (!pid) return false
		const p = P[pid]
		return !!(p && p.skEq.indexOf(key) !== -1)
	}
	function ownsSkill(pid, key) {
		return get(pid).sk.indexOf(key) !== -1
	}
	function unlockSkill(pid, key) {
		const p = get(pid)
		const s = skillDef(key)
		if (!s) return { ok: false, msg: "?" }
		if (ownsSkill(pid, key)) return toggleSkill(pid, key)
		const free = achMet(pid, s)
		if (!free && p.coin < s.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + s.price + " / " + p.coin + ")" }
		if (!free) p.coin -= s.price
		p.sk.push(key)
		if (p.skEq.length < SKILL_SLOTS) p.skEq.push(key)
		save(pid)
		return { ok: true, msg: "✨ " + skillName(s, pid) + L(pid, " を習得！", " learned!") + (free ? L(pid, "（実績達成）", " (achievement)") : " (-" + s.price + L(pid, "コイン)", " coins)")) }
	}
	function toggleSkill(pid, key) {
		const p = get(pid)
		const s = skillDef(key)
		const i = p.skEq.indexOf(key)
		if (i !== -1) {
			p.skEq.splice(i, 1)
			save(pid)
			return { ok: true, msg: skillName(s, pid) + L(pid, " を外しました", " unequipped") }
		}
		if (p.skEq.length >= SKILL_SLOTS) return { ok: false, msg: L(pid, "特殊能力は最大" + SKILL_SLOTS + "個まで装備できます", "Max " + SKILL_SLOTS + " skills equipped") }
		p.skEq.push(key)
		save(pid)
		return { ok: true, msg: skillName(s, pid) + L(pid, " を装備しました", " equipped") }
	}

	// ---------------- 専用道具（装備で能力補正＋見た目） ----------------
	//  item = 見た目に使う実在アイテム（バット=スロット0のクラブ / グラブ=スロット48 / スパイク=スロット50）
	const GEAR = [
		{ key: "bat_wood", slot: "bat", item: "Wood Club", ja: "木製バット", en: "Wooden Bat", price: 0, b: {} },
		{ key: "bat_metal", slot: "bat", item: "Iron Club", ja: "金属バット", en: "Metal Bat", price: 800, b: { power: 4, contact: 2 } },
		{ key: "bat_diamond", slot: "bat", item: "Diamond Club", ja: "ダイヤバット", en: "Diamond Bat", price: 2500, b: { power: 7, contact: 4, traj: 2 } },
		{ key: "bat_moon", slot: "bat", item: "Moonstone Club", ja: "ムーンストーンバット", en: "Moonstone Bat", price: 6000, b: { power: 10, contact: 6, traj: 4 } },
		{ key: "glove_iron", slot: "glove", item: "Iron Gauntlets", ja: "鉄のグラブ", en: "Iron Glove", price: 700, b: { defense: 4, arm: 2 } },
		{ key: "glove_gold", slot: "glove", item: "Gold Gauntlets", ja: "金のグラブ", en: "Gold Glove", price: 2000, b: { defense: 7, arm: 4 } },
		{ key: "glove_diamond", slot: "glove", item: "Diamond Gauntlets", ja: "ダイヤのグラブ", en: "Diamond Glove", price: 4500, b: { defense: 10, arm: 6, control: 3 } },
		{ key: "spike_basic", slot: "spike", item: "Iron Boots", ja: "スパイク", en: "Spikes", price: 700, b: { speed: 4 } },
		{ key: "spike_pro", slot: "spike", item: "Spiked Boots", ja: "プロ仕様スパイク", en: "Pro Spikes", price: 2500, b: { speed: 8, defense: 2 } },
		{ key: "spike_diamond", slot: "spike", item: "Diamond Boots", ja: "ダイヤスパイク", en: "Diamond Spikes", price: 5000, b: { speed: 10, defense: 3, stamina: 3 } },
	]
	const GEAR_SLOT_INV = { glove: 48, spike: 50 }
	function gearDef(key) {
		for (let i = 0; i < GEAR.length; i++) if (GEAR[i].key === key) return GEAR[i]
		return null
	}
	function gearName(g, pid) {
		return L(pid, g.ja, g.en)
	}
	function gearBonus(pid, key) {
		const p = P[pid]
		if (!p) return 0
		let n = 0
		for (const s in p.eq) {
			const g = gearDef(p.eq[s])
			if (g && g.b[key]) n += g.b[key]
		}
		return n
	}
	function gearBonusText(g, pid) {
		const out = []
		for (const k in g.b) out.push(abilName(k, pid) + "+" + g.b[k])
		return out.length ? out.join(" ") : L(pid, "補正なし", "no bonus")
	}
	function batItem(pid) {
		const g = gearDef(get(pid).eq.bat)
		return g ? g.item : "Wood Club"
	}
	function applyLook(pid) {
		const p = get(pid)
		for (const s in GEAR_SLOT_INV) {
			const g = gearDef(p.eq[s])
			U.call("setItemSlot", [pid, GEAR_SLOT_INV[s], g ? g.item : "Air", null, {}, true])
		}
	}
	function buyGear(pid, key) {
		const p = get(pid)
		const g = gearDef(key)
		if (!g) return { ok: false, msg: "?" }
		if (p.gear.indexOf(key) === -1) {
			if (p.coin < g.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + g.price + " / " + p.coin + ")" }
			p.coin -= g.price
			p.gear.push(key)
		} else if (p.eq[g.slot] === key) {
			if (g.slot === "bat") return { ok: false, msg: L(pid, "装備中です", "Already equipped") }
			delete p.eq[g.slot]
			save(pid)
			applyLook(pid)
			return { ok: true, msg: gearName(g, pid) + L(pid, " を外しました", " unequipped") }
		}
		p.eq[g.slot] = key
		save(pid)
		applyLook(pid)
		return { ok: true, msg: "🛠 " + gearName(g, pid) + L(pid, " を装備！ ", " equipped! ") + gearBonusText(g, pid) }
	}

	// ---------------- 消耗アイテム ----------------
	const ITEMS = [
		{ key: "drink", ja: "スタミナ回復ドリンク", en: "Stamina Drink", dja: "試合で登板中の投手スタミナを全回復", den: "Fully restores your stamina while pitching in a match", price: 300, image: "Snowball" },
		{ key: "fire", ja: "絶好調ドリンク", en: "On-Fire Tonic", dja: "調子を「絶好調」にする", den: "Sets your condition to On Fire", price: 600, image: "Firecracker" },
		{ key: "up", ja: "調子アップ飴", en: "Mood Candy", dja: "調子を1段階上げる", den: "Raises your condition one step", price: 200, image: "Diamond" },
	]
	function itemDef(key) {
		for (let i = 0; i < ITEMS.length; i++) if (ITEMS[i].key === key) return ITEMS[i]
		return null
	}
	function buyItem(pid, key) {
		const p = get(pid)
		const it = itemDef(key)
		if (!it) return { ok: false, msg: "?" }
		if (p.coin < it.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + it.price + " / " + p.coin + ")" }
		p.coin -= it.price
		p.inv[key] = (p.inv[key] || 0) + 1
		save(pid)
		return { ok: true, msg: L(pid, it.ja, it.en) + L(pid, " を購入（所持 ", " bought (have ") + p.inv[key] + ")" }
	}
	function useItem(pid, key) {
		const p = get(pid)
		const it = itemDef(key)
		if (!it || !(p.inv[key] > 0)) return { ok: false, msg: L(pid, "所持していません", "You don't have that") }
		if (key === "drink") {
			if (typeof Match === "undefined" || !Match.restoreStamina(pid)) return { ok: false, msg: L(pid, "試合で登板中のときだけ使えます", "Only usable while pitching in a match") }
		} else if (key === "fire") {
			if (p.cond >= 5) return { ok: false, msg: L(pid, "すでに絶好調です", "Already On Fire") }
			p.cond = 5
		} else if (key === "up") {
			if (p.cond >= 5) return { ok: false, msg: L(pid, "すでに絶好調です", "Already On Fire") }
			p.cond++
		}
		p.inv[key]--
		save(pid)
		return { ok: true, msg: L(pid, it.ja, it.en) + L(pid, " を使った！ 調子: ", " used! Condition: ") + condName(pid) }
	}

	function setOpt(pid, key, val) {
		const p = get(pid)
		if (key === "pos" && POS_KEYS.indexOf(val) !== -1) p.pos = val
		else if (key === "fmode" && (val === "A" || val === "B")) p.fmode = val
		else if (key === "npcLv" && isFinite(val)) p.npcLv = U.clamp(Math.round(val), 1, 4)
		save(pid)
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
		eff: eff,
		abil: abil,
		abilEff: abilEff,
		abilLetter: abilLetter,
		abilName: abilName,
		val: val,
		totalVal: totalVal,
		setVal: setVal,
		raiseAbil: raiseAbil,
		rankOf: rankOf,
		rankColor: rankColor,
		rankIcon: rankIcon,
		SKILLS: SKILLS,
		SKILL_SLOTS: SKILL_SLOTS,
		skillDef: skillDef,
		skillName: skillName,
		achMet: achMet,
		achText: achText,
		hasSkill: hasSkill,
		ownsSkill: ownsSkill,
		unlockSkill: unlockSkill,
		toggleSkill: toggleSkill,
		GEAR: GEAR,
		gearDef: gearDef,
		gearName: gearName,
		gearBonusText: gearBonusText,
		batItem: batItem,
		applyLook: applyLook,
		buyGear: buyGear,
		ITEMS: ITEMS,
		buyItem: buyItem,
		useItem: useItem,
		PITCH_KEYS: PITCH_KEYS,
		BAT_KEYS: BAT_KEYS,
		PTS_PER_AP: PTS_PER_AP,
		resetAbil: resetAbil,
		buyAp: buyAp,
		addAp: addAp,
		setOpt: setOpt,
		POS_KEYS: POS_KEYS,
		ABIL_KEYS: ABIL_KEYS,
		AP_COIN: AP_COIN,
		MAX_PER_DIR: MAX_PER_DIR,
		MAX_LOADOUT: MAX_LOADOUT,
	}
})()

// ===== src/08_game.js =====
// =====================================================================
// 08_game.js — スタジアムの使い分けと結果の振り分け
//  - フリー打撃（ロビーのパッド / /bat、順番待ちあり）と人間投手（/pitch）
//  - スタジアムを使う練習ミニゲーム（ホームラン競争・実践打撃）は field を占有する
//  - 本格試合（チーム戦）は 12_match.js の Match が担当。試合中は投球/打球の結果を Match へ渡す
// =====================================================================

const Game = (function () {
	let batterId = null
	let queue = [] // フリー打撃の順番待ち
	let count = { b: 0, s: 0, o: 0 }
	let freePa = 1 // フリー打撃の打席番号
	let practice = null // { pid, type } スタジアム練習中
	let onDeckPid = null
	const cpuModes = {}
	const strikeRates = {}

	function batter() {
		return Match.active() ? Match.batterPid() : batterId
	}
	// 打者（人間 or NPC）が打席にいて投球してよいか
	function atBat() {
		return Match.active() ? Match.atBat() : batterId !== null
	}
	function paId() {
		return Match.active() ? Match.paId() : freePa
	}
	function name(pid) {
		return U.call("getEntityName", [pid], "Player") || "Player"
	}
	function teamOf(pid) {
		return Match.teamOf(pid)
	}
	function teamName(team, pid) {
		return team === "red" ? L(pid, "赤チーム", "Red") : L(pid, "青チーム", "Blue")
	}
	function matchActive() {
		return Match.active()
	}
	function cpuMode(pid) {
		if (practice && practice.pid === pid && practice.cpuMode) return practice.cpuMode
		return cpuModes[pid] || "random"
	}
	function setCpuMode(pid, m) {
		cpuModes[pid] = m
	}
	function cpuStrikeRate(pid) {
		if (Match.active()) return Match.cpuStrikeRate()
		if (practice && practice.pid === pid && practice.strikeRate) return practice.strikeRate
		return strikeRates[pid] || CFG.PITCH.CPU_STRIKE_RATE
	}
	function setStrikeRate(pid, r) {
		strikeRates[pid] = r
	}
	function getCount() {
		if (Match.active()) return Match.getCount()
		return { b: count.b, s: count.s, o: count.o }
	}
	// 投球の補正：能力(球速)＋試合中はスタミナ
	function adjustPitch(def, pitcherId) {
		if (Match.active()) return Match.adjustPitch(def)
		return pitcherId ? Pitches.adjust(def, Profile.abilEff(pitcherId, "velo"), Profile.abilEff(pitcherId, "breaking")) : def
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
		if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, true)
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
		if (matchActive() || practice) {
			U.call("sendMessage", [pid, L(pid, "⚾ 試合/練習でスタジアム使用中です。チームエリアに入るか、ミニゲームで遊んでね", "⚾ The stadium is in use (match/practice). Join a team or play a minigame."), { color: "#ff9f9f" }])
			return
		}
		if (Match.memberOf(pid)) return
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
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
		freePa++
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
			UI.setRole(pid, Match.memberOf(pid) || Match.isWaiting(pid) ? "team" : "none")
			if (!practice) teleportLobby(pid)
		}
		updateBoard()
	}
	// 次の打者をネクストバッターズサークルへ（フリー打撃の順番待ち）
	function sendOnDeck() {
		const n = queue.length > 0 ? queue[0] : null
		if (!n || n === batterId || n === onDeckPid) return
		onDeckPid = n
		tp(n, Field.onDeck(1))
		U.flash(n, "middleTextUpper", L(n, "ネクストバッター！ サークルで準備", "On deck! Get ready in the circle"), 2000)
		U.call("sendMessage", [n, L(n, "🟡 次の打者です。ネクストバッターズサークルで待機中…", "🟡 You're on deck. Waiting in the on-deck circle..."), { color: "#ffd84a" }])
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
		if (matchActive() || Match.memberOf(pid)) {
			U.call("sendMessage", [pid, L(pid, "⚾ 試合中の投手は自動で決まります（[B]オプションで希望ポジション「投手」）", "⚾ In a match the pitcher is chosen automatically (set your position to Pitcher with [B])"), { color: "#ff9f9f" }])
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
		if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, true)
		if (practice && practice.pid === pid) Minigames.stop(pid, true)
		if (batterId === pid) endBatter()
		if (Pitching.human() === pid) {
			Pitching.abort()
			Pitching.clearHuman()
			restoreMove(pid)
		}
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
		if (matchActive() || Match.memberOf(pid) || (batterId && batterId !== pid) || (practice && practice.pid !== pid) || Pitching.human()) {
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
		const c = getCount()
		Field.setLamps(c.b, c.s, c.o)
		UI.refreshAllHud()
	}
	// 試合開始時：フリー打撃・順番待ち・スタジアム練習・フリーの人間投手を解散
	function clearForMatch() {
		if (practice) Minigames.stop(practice.pid, false)
		if (batterId !== null) endBatter()
		for (let i = 0; i < queue.length; i++) UI.setRole(queue[i], Match.memberOf(queue[i]) ? "team" : "none")
		queue = []
		onDeckPid = null
		count = { b: 0, s: 0, o: 0 }
		const h = Pitching.human()
		if (h !== null) {
			Pitching.abort()
			Pitching.clearHuman()
			restoreMove(h)
			UI.setRole(h, Match.memberOf(h) || Match.isWaiting(h) ? "team" : "none")
			teleportLobby(h)
		}
		Pitching.abort()
	}
	function tell(pids, option, fn, ms) {
		for (let i = 0; i < pids.length; i++) if (pids[i]) U.flash(pids[i], option, fn(pids[i]), ms)
	}
	function pitchInfo(def, kmh, pid) {
		return Pitches.nameOf(def, pid) + "  " + kmh + "km/h"
	}

	function onPitchResult(live, outcome, inZone) {
		if (live.match) {
			if (Match.active()) Match.onPitchResult(live, outcome, inZone)
			return
		}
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
		if (s.match) {
			if (Match.active()) Match.onBattedResult(s, res)
			return
		}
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
			} else {
				const R = { single: [15, 10, 1], double: [20, 14, 2], triple: [25, 18, 3] }[res.kind] || [15, 10, 1]
				const C = CFG.SOUNDS.CHEER
				U.call("playSound", [b, C[0], C[1] * 0.6, C[2]])
				tell(who, "middleTextUpper", function () {
					return res.label
				}, 1500)
				tell(who, "middleTextLower", info, 1600)
				Profile.reward(b, R[0], R[1])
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
		Profile.applyLook(pid) // 装備中のグラブ・スパイクを見た目に反映
		UI.setRole(pid, "none")
		if (CFG.TELEPORT_ON_JOIN && Field.state() === "built")
			U.after(500, function () {
				teleportLobby(pid)
			})
	}
	function onLeave(pid) {
		Match.onLeave(pid)
		leaveRole(pid, true)
		Profile.forget(pid)
	}

	return {
		isPractice: function (pid) {
			return !!(practice && (pid === undefined || practice.pid === pid))
		},
		batter: batter,
		atBat: atBat,
		paId: paId,
		adjustPitch: adjustPitch,
		clearForMatch: clearForMatch,
		tp: tp,
		freeBatter: function () {
			return batterId
		},
		cpuMode: cpuMode,
		setCpuMode: setCpuMode,
		cpuStrikeRate: cpuStrikeRate,
		setStrikeRate: setStrikeRate,
		getCount: getCount,
		queue: queueOf,
		requestBat: requestBat,
		requestPitch: requestPitch,
		leaveRole: leaveRole,
		joinTeam: function (pid, team) {
			Match.enterArea(pid, team)
		},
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
//   ※ [B] で開くのは「オプション・能力・球種」だけ。試合参加・ミニゲーム・観戦・フリー打撃は
//      ロビーのエリア/パッドから選ぶ（メニューには出さない）
//   [オプション]   希望ポジション・守備操作モード(A/B)・NPC難易度(1人プレイ時)・言語
//   [能力]         投手4・野手6 能力に手持ちポイントを割り振り（初期50・上限100、数値入力）
//   [特殊能力]     コイン/実績で解放・装備（最大5）
//   [ショップ]     専用道具（バット/グラブ/スパイク）と消耗アイテム
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue | team | fielder | runner | mini
	const drafts = {}
	const K = CFG.KEYS
	const CAT_OPT = "bb_opt",
		CAT_ABIL = "bb_abil",
		CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu",
		CAT_SKILL = "bb_skill",
		CAT_SHOP = "bb_shop",
		CAT_BENCH = "bb_bench"

	// ---------------- 役割とボタン ----------------
	function buttons(role, pid) {
		const menu = { id: "options", icon: "gear", keycode: K.OPTIONS, description: L(pid, "オプション・能力・球種（ポジション/守備モード/NPC難易度/言語）", "Options, abilities & pitches (position / fielding mode / NPC level / language)") }
		const inMatch = Match.active() && Match.memberOf(pid)
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: L(pid, "変化球ラボ / 球種解放 / 持ち球", "Pitch Lab / Unlock / Loadout") }
		const leave = function (ja, en) {
			return { id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: L(pid, ja, en) }
		}
		if (role === "batter") {
			const bb = [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: L(pid, "スイング（左クリックでもOK・右クリック=強振）", "Swing (left click, right click = power)") },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: L(pid, "右打席/左打席", "Bat right/left") },
				{ id: "aimUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "カーソルを上へ（視点で動かない時の補助）", "Cursor up (if the mouse doesn't move it)") },
				{ id: "aimDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "カーソルを下へ", "Cursor down") },
				{ id: "aimLeft", icon: "arrow-left", keycode: K.PREV, description: L(pid, "カーソルを左へ", "Cursor left") },
				{ id: "aimRight", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "カーソルを右へ", "Cursor right") },
			]
			if (!inMatch) bb.push({ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: L(pid, "CPUの球種を切替", "CPU pitch type") }, leave("打席を外す", "Leave the box"))
			bb.push(menu)
			return bb
		}
		if (role === "pitcher") {
			const pb = [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: L(pid, "右投げ/左投げ", "Throw right/left") },
				{ id: "aimUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "狙いを高めに", "Aim higher") },
				{ id: "aimDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "狙いを低めに", "Aim lower") },
			]
			if (!inMatch) pb.push(leave("マウンドを降りる", "Leave the mound"))
			pb.push(menu)
			return pb
		}
		if (role === "runner")
			return [
				{ id: "steal", icon: "person-running", keycode: K.STEAL, description: L(pid, "盗塁する（次の投球でスタート）", "Steal (go on the next pitch)") },
				{ id: "nosteal", icon: "hand", keycode: K.NO_STEAL, description: L(pid, "盗塁しない（走塁は自動）", "Don't steal (auto running)") },
				menu,
			]
		const throwBtns = [
			{ id: "throw1", icon: "1", keycode: "Digit1", description: L(pid, "一塁へ送球", "Throw to 1B") },
			{ id: "throw2", icon: "2", keycode: "Digit2", description: L(pid, "二塁へ送球", "Throw to 2B") },
			{ id: "throw3", icon: "3", keycode: "Digit3", description: L(pid, "三塁へ送球", "Throw to 3B") },
			{ id: "throw4", icon: "house", keycode: "Digit4", description: L(pid, "本塁へ送球", "Throw home") },
			{ id: "throw5", icon: "arrows-turn-to-dots", keycode: "Digit5", description: L(pid, "中継（カットマン）へ", "Throw to the cutoff man") },
		]
		if (role === "fielder" && Match.catcherHuman() === pid)
			return throwBtns.concat([
				{ id: "signPrev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "サイン: 前の球種", "Sign: previous pitch") },
				{ id: "signNext", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "サイン: 次の球種", "Sign: next pitch") },
				{ id: "signUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "サイン: 高めへ", "Sign: aim higher") },
				{ id: "signDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "サイン: 低めへ", "Sign: aim lower") },
				{ id: "signLeft", icon: "angles-left", keycode: K.SIGN_LEFT, description: L(pid, "サイン: 左へ（捕手から見て）", "Sign: aim left (catcher's view)") },
				{ id: "signRight", icon: "angles-right", keycode: K.SIGN_RIGHT, description: L(pid, "サイン: 右へ（捕手から見て）", "Sign: aim right (catcher's view)") },
				menu,
				leave("チームを抜ける（NPCが交代）", "Leave team (an NPC takes over)"),
			])
		if (role === "fielder") return throwBtns.concat([menu, leave("チームを抜ける（NPCが交代）", "Leave team (an NPC takes over)")])
		if (role === "mini")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				leave("ミニゲームをやめる", "Quit minigame"),
				menu,
			]
		if (role === "queue") return [leave("打席待ちをやめる", "Leave the line"), menu, lab]
		if (role === "team") return [menu, lab, leave("チームを抜ける（試合中はNPCが交代）", "Leave team (an NPC takes over)")]
		return [
			menu,
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "マウンドへ（フリー）", "Take the mound (free play)") },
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
	// 能力のランク（パワプロ配色で1つずつ色分け。例: ミート D55）
	function abilLine(lines, pid, head, keys) {
		// 1能力=1区切り（区切りが多すぎると "Argument too large" になるため）
		for (let i = 0; i < keys.length; i++) {
			const v = Profile.totalVal(pid, keys[i])
			lines.push({ str: (i === 0 ? head : "") + Profile.abilName(keys[i], pid) + Profile.rankOf(v) + v + (i < keys.length - 1 ? " " : "\n"), style: { color: Profile.rankColor(v), fontWeight: "bold" } })
		}
	}
	function refreshHud(pid) {
		const c = Game.getCount()
		const p = Profile.get(pid)
		const st = p.stats
		const r = role(pid)
		const b = Game.batter()
		const lines = []
		lines.push({ str: "⚾ Bloxd Baseball\n", style: { color: "#ffd84a", fontWeight: "bold" } })
		const ml = Match.hudLines(pid)
		for (let i = 0; i < ml.length; i++) lines.push(ml[i])
		if (Game.matchActive()) {
			lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "\n", style: { color: "#7cff6b" } })
		} else {
			lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "  O " + dots(c.o, 2) + "\n", style: { color: "#7cff6b" } })
			lines.push({ str: L(pid, "打者: ", "Batter: ") + (b ? Game.name(b) : "-") + L(pid, "  投手: ", "  Pitcher: ") + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		}
		lines.push({ str: L(pid, "打率 ", "AVG ") + avg(st) + "  " + st.h + L(pid, "安打 ", "H ") + st.hr + L(pid, "本塁打", "HR") + "\n", style: { color: "#ffffff" } })
		lines.push({ str: L(pid, "最長 ", "Longest ") + st.best + "m  " + L(pid, "奪三振 ", "K ") + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: L(pid, "調子: ", "Condition: ") + Profile.condName(pid) + L(pid, "  連続成功 ", "  streak ") + p.streak + "\n", style: { color: p.cond >= 4 ? "#ff9f4a" : p.cond <= 2 ? "#7bb8ff" : "#ffffff" } })
		lines.push({ str: "XP " + p.xp + L(pid, "  コイン ", "  Coins ") + p.coin + "  " + p.pts + "pt\n", style: { color: "#9fd3ff" } })
		abilLine(lines, pid, L(pid, "投 ", "P "), Profile.PITCH_KEYS)
		abilLine(lines, pid, L(pid, "野 ", "B "), Profile.BAT_KEYS)
		lines.push({ str: L(pid, "持ち球 ", "Loadout ") + p.loadout.length + "/" + Profile.MAX_LOADOUT + L(pid, "  次の解放 ", "  next unlock ") + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		if (r === "batter" && Game.matchActive()) {
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? L(pid, "右打席", "Bats R") : L(pid, "左打席", "Bats L")) + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: L(pid, "打席待ち ", "In line #") + (Game.queue().indexOf(pid) + 1), style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: L(pid, "ロビーの赤/青エリアで試合参加・パッドでミニゲーム\n[B]オプション/能力/球種 [L]ラボ [J]Lang", "Red/Blue area in the lobby = join a match, pads = minigames\n[B] Options/Abilities/Pitches [L] Lab [J] 言語"), style: { color: "#888888" } })
		}
		U.call("setClientOption", [pid, "RightInfoText", compact(lines)])
	}
	// 同じ色の連続区切りをまとめ、全体の区切り数と文字数を抑える
	function compact(lines) {
		const out = []
		for (let i = 0; i < lines.length; i++) {
			const a = lines[i]
			const prev = out.length ? out[out.length - 1] : null
			if (prev && JSON.stringify(prev.style || {}) === JSON.stringify(a.style || {})) prev.str += a.str
			else out.push({ str: String(a.str), style: a.style })
		}
		while (out.length > CFG.UI_MAX_SEGMENTS) {
			const b = out.pop()
			out[out.length - 1].str += b.str
		}
		for (let i = 0; i < out.length; i++) if (out[i].str.length > 400) out[i].str = out[i].str.slice(0, 400)
		return out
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

	// ===== オプション（[B]） =====
	const FMODE = ["A", "B"]
	function posOptions(pid) {
		return Profile.POS_KEYS.map(function (k) {
			return Match.posName(k, pid)
		})
	}
	function fmodeOptions(pid) {
		return [L(pid, "A: 半自動＋ファインプレーはクリック", "A: Semi-auto + click for fine plays"), L(pid, "B: 自分で走って捕球＆送球", "B: Run, catch & throw yourself")]
	}
	function npcOptions(pid) {
		return [L(pid, "初級", "Rookie"), L(pid, "中級", "Normal"), L(pid, "上級", "Pro"), L(pid, "最強", "Legend")]
	}
	function buildOptions(pid) {
		const p = Profile.get(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_OPT, { customTitle: L(pid, "オプション", "Options"), sortPriority: 60 }])
		const po = posOptions(pid)
		item(pid, CAT_OPT, "opt_pos", {
			image: "Compass",
			customTitle: L(pid, "希望ポジション: ", "Preferred position: ") + Match.posName(p.pos, pid),
			description: L(pid, "試合で守りたいポジション。空いていなければ自動で割り当て。「投手」希望が複数いると、イニングの区切りやスタミナ低下で自動交代します。", "Position you want in matches. If taken, one is assigned. With several pitcher-hopefuls, pitchers rotate automatically between innings or when tired."),
			userInput: { type: "dropdown", dropdownOptions: po, initialValue: po[Profile.POS_KEYS.indexOf(p.pos)], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 100,
		})
		const fo = fmodeOptions(pid)
		item(pid, CAT_OPT, "opt_fmode", {
			image: "Arrow",
			customTitle: L(pid, "守備操作モード: ", "Fielding mode: ") + p.fmode,
			description: L(pid, "A: 守備は自動。「ファインプレーチャンス」が出たらクリックでアウトに！\nB: 打球に走り寄ると捕球。ゴロはクリックで一塁へ送球。", "A: Automatic fielding. Click on 'Fine play chance' to make the out!\nB: Run to the ball to catch it. Click to throw grounders to first."),
			userInput: { type: "dropdown", dropdownOptions: fo, initialValue: fo[FMODE.indexOf(p.fmode)], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 99,
		})
		const no = npcOptions(pid)
		item(pid, CAT_OPT, "opt_npc", {
			image: "Iron Bar",
			customTitle: L(pid, "NPC難易度: ", "NPC level: ") + no[p.npcLv - 1],
			description: L(pid, "1人プレイ時のNPCの強さ。2人以上の試合では補充NPCの強さはランダムになります。", "NPC strength when you play alone. With 2+ players, fill-in NPCs get random strength."),
			userInput: { type: "dropdown", dropdownOptions: no, initialValue: no[p.npcLv - 1], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 98,
		})
		item(pid, CAT_OPT, "opt_lang", {
			image: "Name Tag",
			customTitle: L(pid, "言語: 日本語", "Language: English"),
			description: L(pid, "表示言語を切り替えます", "Switch the display language"),
			userInput: { type: "dropdown", dropdownOptions: ["日本語", "English"], initialValue: BB_lang(pid) === "en" ? "English" : "日本語", autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 97,
		})
		// ===== 能力（初期50・上限100。手持ちポイントを自由に割り振り） =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_ABIL, { customTitle: L(pid, "能力", "Abilities"), sortPriority: 55 }])
		const fx = function (k) {
			const e = Profile.abilEff(pid, k)
			return {
				velo: [L(pid, "全球種の球速", "Pitch velocity"), (e >= 0 ? "+" : "") + Math.round(e) + "km/h"],
				control: [L(pid, "狙ったコースに投げられる", "Hit your spots"), L(pid, "ブレ x", "scatter x") + e.toFixed(2)],
				stamina: [L(pid, "長いイニングを投げられる", "Pitch longer"), L(pid, "最大 ", "max ") + Math.round(e)],
				breaking: [L(pid, "変化球の変化量", "Pitch break"), "x" + e.toFixed(2)],
				traj: [L(pid, "打球の角度（高いほどフライ・HR性）", "Launch angle (higher = more fly balls)"), (e >= 0 ? "+" : "") + e.toFixed(1) + "°"],
				contact: [L(pid, "ミートカーソルの大きさ", "Contact cursor size"), Math.round(e * 100) + "%"],
				power: [L(pid, "打球初速・飛距離", "Exit velocity / distance"), "x" + e.toFixed(2)],
				speed: [L(pid, "盗塁成功率・内野安打・進塁・守備範囲", "Steals, infield hits, extra bases, range"), e.toFixed(1) + "m/s"],
				arm: [L(pid, "送球の強さ（守備範囲に反映）", "Throwing (adds to range)"), "x" + e.toFixed(2)],
				defense: [L(pid, "守備範囲", "Fielding range"), "x" + e.toFixed(2)],
			}[k]
		}
		const st = p.stats
		const ip = st.ab > 0 ? avg(st) : ".000"
		item(pid, CAT_ABIL, "ab_info", {
			image: "Book",
			customTitle: L(pid, "手持ちポイント: ", "Points: ") + p.pts + "pt",
			description:
				L(pid, "各能力に数値を入力して割り振り（初期50・上限100・下げると返却）。試合報酬 1AP = ", "Type a value for each ability (start 50, max 100; lowering refunds). Match reward 1 AP = ") +
				Profile.PTS_PER_AP +
				"pt\n" +
				L(pid, "ランク: S90 A80 B70 C60 D50 E40 F30 G0\n", "Rank: S90 A80 B70 C60 D50 E40 F30 G0\n") +
				L(pid, "通算: 打率 ", "Career: AVG ") + ip + " " + st.hr + L(pid, "本塁打 ", "HR ") + st.pk + L(pid, "奪三振 ", "K ") + st.w + L(pid, "勝", "W"),
			canBuy: false,
			buyButtonText: "Info",
			sortPriority: 100,
		})
		const ks = Profile.ABIL_KEYS
		for (let i = 0; i < ks.length; i++) {
			const k = ks[i]
			const v = Profile.val(pid, k)
			const tv = Profile.totalVal(pid, k)
			const f = fx(k)
			const pitch = Profile.PITCH_KEYS.indexOf(k) !== -1
			item(pid, CAT_ABIL, "ab_" + k, {
				image: pitch ? ["Snowball", "Compass", "Gold Bar", "Arrow"][i] : ["Arrow", "Stick", "Iron Bar", "Name Tag", "Diamond", "Book"][i - Profile.PITCH_KEYS.length],
				customTitle: (pitch ? L(pid, "【投】", "[P] ") : L(pid, "【野】", "[B] ") ) + Profile.abilName(k, pid) + "  " + Profile.rankIcon(tv) + Profile.rankOf(tv) + " " + tv + (tv !== v ? "（" + v + "+" + (tv - v) + "）" : ""),
				description: f[0] + "（" + f[1] + "）\n" + L(pid, "新しい値を入力（0〜100）。残り ", "Enter a new value (0-100). Left: ") + p.pts + "pt",
				userInput: { type: "number", initialValue: v },
				buyButtonText: L(pid, "決定", "Set"),
				sortPriority: 90 - i,
			})
		}
		item(pid, CAT_ABIL, "ab_buy", { image: "Gold Bar", customTitle: L(pid, "ポイントを買う", "Buy points"), description: Profile.AP_COIN + L(pid, "コインで", " coins for ") + Profile.PTS_PER_AP + "pt", canBuy: p.coin >= Profile.AP_COIN, buyButtonText: Profile.AP_COIN + L(pid, "コイン", " coins"), sortPriority: 20 })
		item(pid, CAT_ABIL, "ab_reset", { image: "Book", customTitle: L(pid, "振り直し", "Reset allocation"), description: L(pid, "全能力を50に戻し、ポイントを全額返却", "All abilities back to 50, full refund"), buyButtonText: L(pid, "リセット", "Reset"), sortPriority: 10 })

		// ===== 特殊能力 =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_SKILL, { customTitle: L(pid, "特殊能力", "Special Skills"), sortPriority: 52 }])
		const SK = Profile.SKILLS
		for (let i = 0; i < SK.length; i++) {
			const s = SK[i]
			const own = Profile.ownsSkill(pid, s.key)
			const eqd = Profile.hasSkill(pid, s.key)
			const free = Profile.achMet(pid, s)
			item(pid, CAT_SKILL, "sk_" + s.key, {
				image: s.t === "P" ? "Snowball" : "Stick",
				customTitle: (eqd ? "✅ " : own ? "◻ " : "🔒 ") + (s.t === "P" ? L(pid, "【投】", "[P] ") : L(pid, "【野】", "[B] ")) + Profile.skillName(s, pid),
				description: L(pid, s.dja, s.den) + (s.ach ? "\n" + Profile.achText(s, pid) : "") + "\n" + L(pid, "装備 ", "Equipped ") + p.skEq.length + "/" + Profile.SKILL_SLOTS,
				canBuy: own || free || p.coin >= s.price,
				buyButtonText: own ? (eqd ? L(pid, "外す", "Unequip") : L(pid, "装備", "Equip")) : free ? L(pid, "実績で解放", "Claim") : s.price + L(pid, "コイン", " coins"),
				sortPriority: 90 - i,
			})
		}

		// ===== ショップ（専用道具・消耗アイテム） =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_SHOP, { customTitle: L(pid, "ショップ", "Shop"), sortPriority: 50 }])
		const GR = Profile.GEAR
		const slotJa = { bat: ["バット", "Bat"], glove: ["グラブ", "Glove"], spike: ["スパイク", "Spikes"] }
		for (let i = 0; i < GR.length; i++) {
			const g = GR[i]
			const own = p.gear.indexOf(g.key) !== -1
			const eqd = p.eq[g.slot] === g.key
			item(pid, CAT_SHOP, "gear_" + g.key, {
				image: g.item,
				customTitle: (eqd ? "✅ " : "") + "[" + L(pid, slotJa[g.slot][0], slotJa[g.slot][1]) + "] " + Profile.gearName(g, pid),
				description: Profile.gearBonusText(g, pid) + L(pid, "\n装備すると見た目にも反映されます", "\nShown on your character when equipped"),
				canBuy: own ? !(eqd && g.slot === "bat") : p.coin >= g.price,
				buyButtonText: own ? (eqd ? (g.slot === "bat" ? L(pid, "装備中", "Equipped") : L(pid, "外す", "Unequip")) : L(pid, "装備", "Equip")) : g.price + L(pid, "コイン", " coins"),
				sortPriority: 90 - i,
			})
		}
		const IT = Profile.ITEMS
		for (let i = 0; i < IT.length; i++) {
			const it = IT[i]
			const n = p.inv[it.key] || 0
			item(pid, CAT_SHOP, "buy_" + it.key, { image: it.image, customTitle: L(pid, it.ja, it.en) + L(pid, "（所持 ", " (have ") + n + ")", description: L(pid, it.dja, it.den), canBuy: p.coin >= it.price, buyButtonText: it.price + L(pid, "コイン", " coins"), sortPriority: 60 - i * 2 })
			item(pid, CAT_SHOP, "use_" + it.key, { image: it.image, customTitle: L(pid, "使う: ", "Use: ") + L(pid, it.ja, it.en), description: L(pid, it.dja, it.den), canBuy: n > 0, buyButtonText: L(pid, "使う", "Use"), sortPriority: 59 - i * 2 })
		}
	}

	function buildShop(pid) {
		buildOptions(pid)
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

	// ベンチの Code Block：ミニゲーム選択（スタジアムを使うものは除く）
	function openBenchMenu(pid) {
		U.call("configureShopCategoryForPlayer", [pid, CAT_BENCH, { customTitle: L(pid, "ベンチ: ミニゲーム", "Dugout: Minigames"), sortPriority: 200 }])
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) {
			const g = gs[i]
			if (g.field) continue
			item(pid, CAT_BENCH, "bm_" + g.id, {
				image: ["Arrow", "Snowball", "Compass", "Diamond", "Gold Bar", "Iron Bar", "Book"][i % 7],
				customTitle: Minigames.title(g, pid),
				description: L(pid, g.descJa, g.descEn) + L(pid, "\n打順が近づくと自動でベンチ/ネクストに戻ります", "\nYou'll be sent back when your turn comes"),
				buyButtonText: L(pid, "プレイ", "Play"),
				sortPriority: 90 - i,
			})
		}
		U.call("openShop", [pid, false, CAT_BENCH])
	}
	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}
	// [B] オプション・能力・球種（試合参加やミニゲームはロビーで選ぶので出さない）
	function openMenu(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_OPT])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// ロビーのエリア/パッドの実行
	function menuAction(pid, key) {
		if (key === "red" || key === "blue") Match.enterArea(pid, key)
		else if (key === "stands") Game.goStands(pid)
		else if (key === "bat") Game.requestBat(pid)
		else if (key === "lang") toggleLang(pid)
		else if (key.indexOf("mg:") === 0) Minigames.start(pid, key.slice(3))
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
		if (cat === CAT_OPT) {
			if (key === "opt_pos") {
				const i = posOptions(pid).indexOf(val)
				if (i >= 0) {
					Profile.setOpt(pid, "pos", Profile.POS_KEYS[i])
					msg(pid, L(pid, "希望ポジション: ", "Preferred position: ") + val + (Match.memberOf(pid) ? L(pid, "（次の試合から反映）", " (applies from the next match)") : ""), "#9fd3ff")
				}
			} else if (key === "opt_fmode") {
				const i2 = fmodeOptions(pid).indexOf(val)
				if (i2 >= 0) {
					Profile.setOpt(pid, "fmode", FMODE[i2])
					msg(pid, L(pid, "守備操作モード: ", "Fielding mode: ") + val, "#9fd3ff")
				}
			} else if (key === "opt_npc") {
				const i3 = npcOptions(pid).indexOf(val)
				if (i3 >= 0) {
					Profile.setOpt(pid, "npcLv", i3 + 1)
					msg(pid, L(pid, "NPC難易度: ", "NPC level: ") + val + L(pid, "（1人プレイ時）", " (solo play)"), "#9fd3ff")
				}
			} else if (key === "opt_lang") {
				const want = val === "English" ? "en" : "ja"
				if (want !== BB_lang(pid)) toggleLang(pid)
			}
		} else if (cat === CAT_ABIL) {
			if (key === "ab_buy") result(pid, Profile.buyAp(pid))
			else if (key === "ab_reset") result(pid, Profile.resetAbil(pid))
			else if (key.indexOf("ab_") === 0) result(pid, Profile.setVal(pid, key.slice(3), num(val)))
		} else if (cat === CAT_BENCH && key.indexOf("bm_") === 0) {
			if (!Match.inBench(pid)) msg(pid, L(pid, "ベンチで待機中のときだけ使えます", "Only available while waiting in the dugout"), "#ff9f9f")
			else {
				Minigames.start(pid, key.slice(3))
			}
			return
		} else if (cat === CAT_SKILL && key.indexOf("sk_") === 0) {
			result(pid, Profile.unlockSkill(pid, key.slice(3)))
		} else if (cat === CAT_SHOP) {
			if (key.indexOf("gear_") === 0) result(pid, Profile.buyGear(pid, key.slice(5)))
			else if (key.indexOf("buy_") === 0) result(pid, Profile.buyItem(pid, key.slice(4)))
			else if (key.indexOf("use_") === 0) result(pid, Profile.useItem(pid, key.slice(4)))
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
				msg(pid, L(pid, "🧪 CPUが試作球「", "🧪 The CPU will throw your prototype \"") + d.name + L(pid, "」を投げます。ロビーのオレンジのパッドでフリー打撃へ！", "\". Step on the orange lobby pad for free batting!"), "#ffd84a")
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
		openBenchMenu: openBenchMenu,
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
		case "options":
		case "opt":
			UI.openMenu(pid)
			return true
		case "team":
			if (a[0] === "red" || a[0] === "赤") Match.enterArea(pid, "red")
			else if (a[0] === "blue" || a[0] === "青") Match.enterArea(pid, "blue")
			else UI.msg(pid, L(pid, "使い方: /team red または /team blue（ロビーの赤/青エリアに入るのと同じ）", "Usage: /team red or /team blue (same as stepping on the lobby area)"), "#ff9f9f")
			return true
		case "steal":
			Match.setSteal(pid, a[0] !== "off")
			return true
		case "stands":
		case "watch":
			Game.goStands(pid)
			return true
		case "lobby":
			if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
			if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, false)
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
			else if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, false)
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
				Match.leave(ids[i], true)
				Game.leaveRole(ids[i], true)
			}
			Balls.clearAll("rebuild")
			Field.setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], true)
			return true
		}
		case "buildlobby": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, L(pid, "ワールドのオーナーだけが実行できます", "Only the world owner can do this"), "#ff9f9f")
				return true
			}
			if (!Field.rebuildLobby()) UI.msg(pid, L(pid, "球場の位置が未設定です", "The stadium origin isn't set yet"), "#ff9f9f")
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

// ロビーのエリア/パッド（赤/青チームエリア・観戦席・フリー打撃・言語・7種ミニゲーム）に乗ると決定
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
		if (r !== "none" && r !== "queue" && r !== "team") continue
		const p = U.call("getPosition", [pid], null)
		if (!p || Math.abs(p[1] - gt) > 1.2) {
			delete BB_padState[pid]
			continue
		}
		let on = null
		for (let j = 0; j < pads.length; j++) {
			const rr = (pads[j].r || 1) + 0.6
			if (Math.abs(p[0] - pads[j].x) <= rr && Math.abs(p[2] - pads[j].z) <= rr) on = pads[j]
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
	if (id === "red") return L(pid, "🔴 赤チームエリア（試合に参加）", "🔴 Red team area (join the match)")
	if (id === "blue") return L(pid, "🔵 青チームエリア（試合に参加）", "🔵 Blue team area (join the match)")
	if (id === "stands") return L(pid, "🏟 観戦席へ", "🏟 Go to the stands")
	if (id === "bat") return L(pid, "🏏 フリー打撃（CPU投手）", "🏏 Free batting (CPU pitcher)")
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
	U.checkLastCall()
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
		Match.tick(t)
		Bats.tick(t)
	} catch (e) {
		U.warn("match", e)
	}
	try {
		Minigames.tick(t)
		Play.tick(t)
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
		UI.msg(playerId, L(playerId, "⚾ Bloxd Baseball へようこそ！ ロビーの赤/青の羊毛エリアに入ると試合に参加（自動で開始）。パッドで7種の練習ミニゲーム・観戦・フリー打撃。[B]でポジション・能力・球種  [J] English / /help", "⚾ Welcome to Bloxd Baseball! Step on the red/blue wool area in the lobby to join a match (auto start). Pads: 7 minigames, stands, free batting. [B] position/abilities/pitches  [J] 日本語 / /help"), "#ffd84a")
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
		else if (r === "pitcher" && !Play.humanThrow(playerId)) Pitching.humanThrow(playerId)
		else if (r === "mini") Minigames.onClick(playerId, !!wasAltClick)
		else if (r === "fielder") {
			if (!Play.humanThrow(playerId)) Match.onFielderClick(playerId)
		}
		else if (r === "team") Match.onBenchClick(playerId) // ベンチの Code Block
	} catch (e) {
		U.warn("click", e)
	}
}

onPlayerPressedButton = function (playerId, buttonId) {
	try {
		const r = UI.role(playerId)
		if (buttonId === "swing") Batting.swing(playerId, false)
		else if (/^throw[1-5]$/.test(buttonId)) Play.humanThrowTo(playerId, Number(buttonId.slice(5)))
		else if (/^sign(Prev|Next|Up|Down|Left|Right)$/.test(buttonId)) Match.signButton(playerId, buttonId.slice(4).toLowerCase())
		else if (buttonId === "steal") Match.setSteal(playerId, true)
		else if (buttonId === "nosteal") Match.setSteal(playerId, false)
		else if (buttonId === "options") UI.openMenu(playerId)
		else if (buttonId === "pitch") Game.requestPitch(playerId)
		else if (buttonId === "leave") BB_command(playerId, "leave")
		else if (buttonId === "lab") UI.openLab(playerId)
		else if (buttonId === "menu") UI.openMenu(playerId)
		else if (buttonId === "lang") UI.toggleLang(playerId)
		else if (buttonId === "cpumode") UI.cycleCpuMode(playerId)
		else if (buttonId === "prev") r === "mini" ? Minigames.cyclePitch(playerId, -1) : Pitching.cycle(playerId, -1)
		else if (buttonId === "next") r === "mini" ? Minigames.cyclePitch(playerId, 1) : Pitching.cycle(playerId, 1)
		else if (buttonId === "hand") BB_command(playerId, "hand")
		else if (buttonId === "aimUp") r === "pitcher" ? Pitching.nudge(playerId, 0, 1) : Batting.nudge(playerId, 0, 1)
		else if (buttonId === "aimDown") r === "pitcher" ? Pitching.nudge(playerId, 0, -1) : Batting.nudge(playerId, 0, -1)
		else if (buttonId === "aimLeft") Batting.nudge(playerId, 1, 0)
		else if (buttonId === "aimRight") Batting.nudge(playerId, -1, 0)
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

// 打席・マウンド・守備・走者・ミニゲーム中はブロックを壊せない
onPlayerAttemptChangeBlock = function (playerId) {
	const r = UI.role(playerId)
	if (r === "batter" || r === "pitcher" || r === "mini" || r === "fielder" || r === "runner") return "preventChange"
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
			// 本格的なブルペン：左右のネット、ホームベース、投手板、ベンチ、照明
			h.rect(o[0] + x - 6, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x - 6, o[1] + 3, o[2] + LANE_PLATE_Z + 22, "Net")
			h.rect(o[0] + x + 6, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x + 6, o[1] + 3, o[2] + LANE_PLATE_Z + 22, "Net")
			h.block1(o[0] + x, o[1] + 1, o[2] + Math.floor(LANE_PLATE_Z), "White Concrete Slab")
			h.block1(o[0] + x, o[1] + 2, o[2] + Math.floor(LANE_PLATE_Z + 18.44), "White Concrete Slab")
			h.rect(o[0] + x - 5, o[1] + 1, o[2] + LANE_PLATE_Z + 2, o[0] + x - 5, o[1] + 1, o[2] + LANE_PLATE_Z + 8, B.BENCH)
			for (let k = 0; k < 2; k++) {
				const lx = o[0] + x + (k ? 5 : -5), lz = o[2] + LANE_PLATE_Z + 22
				h.rect(lx, o[1] + 1, lz, lx, o[1] + 6, lz, B.LOBBY_PILLAR)
				h.block1(lx, o[1] + 7, lz, B.LOBBY_LAMP)
			}
		}
		// レーン → 通路 の石畳
		area(-97, LANE_PLATE_Z + 25, -63, RZ - 5, B.LOBBY_FLOOR)
		// ノック用グラウンド
		area(KNOCK_C[0] - 23, KNOCK_C[1] - 23, KNOCK_C[0] + 23, KNOCK_C[1] + 23, B.AREA_FLOOR)
		h.rect(o[0] + KNOCK_C[0] - 1, o[1] + 1, o[2] + KNOCK_C[1] + 22, o[0] + KNOCK_C[0] + 1, o[1] + 3, o[2] + KNOCK_C[1] + 22, B.PAD_RED) // 送球目標
		// ノック場：外周ネット（通路側に出入口）＋四隅の照明＋ベンチ
		for (let k = -23; k <= 23; k++) {
			if (Math.abs(k) > 3) h.rect(o[0] + KNOCK_C[0] + k, o[1] + 1, o[2] + KNOCK_C[1] + 23, o[0] + KNOCK_C[0] + k, o[1] + 3, o[2] + KNOCK_C[1] + 23, "Net")
			h.rect(o[0] + KNOCK_C[0] + k, o[1] + 1, o[2] + KNOCK_C[1] - 23, o[0] + KNOCK_C[0] + k, o[1] + 3, o[2] + KNOCK_C[1] - 23, "Net")
			h.rect(o[0] + KNOCK_C[0] - 23, o[1] + 1, o[2] + KNOCK_C[1] + k, o[0] + KNOCK_C[0] - 23, o[1] + 3, o[2] + KNOCK_C[1] + k, "Net")
			h.rect(o[0] + KNOCK_C[0] + 23, o[1] + 1, o[2] + KNOCK_C[1] + k, o[0] + KNOCK_C[0] + 23, o[1] + 3, o[2] + KNOCK_C[1] + k, "Net")
		}
		for (let cx = -1; cx <= 1; cx += 2)
			for (let cz = -1; cz <= 1; cz += 2) {
				const lx = o[0] + KNOCK_C[0] + cx * 22, lz = o[2] + KNOCK_C[1] + cz * 22
				h.rect(lx, o[1] + 1, lz, lx, o[1] + 7, lz, B.LOBBY_PILLAR)
				h.block1(lx, o[1] + 8, lz, B.LOBBY_LAMP)
			}
		h.rect(o[0] + KNOCK_C[0] + 8, o[1] + 1, o[2] + KNOCK_C[1] + 21, o[0] + KNOCK_C[0] + 16, o[1] + 1, o[2] + KNOCK_C[1] + 21, B.BENCH)
		// 盗塁用ダイヤモンド（一塁→二塁→三塁）
		area(5, RZ - 54, 44, RZ - 18, B.AREA_FLOOR)
		h.rect(o[0] + 37, o[1], o[2] + RZ - 50, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		h.rect(o[0] + 10, o[1], o[2] + RZ - 24, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		const bs = [STEAL.b1, STEAL.b2, STEAL.b3]
		for (let i = 0; i < bs.length; i++) h.block1(o[0] + Math.floor(bs[i][0]), o[1] + 1, o[2] + Math.floor(bs[i][1]), "White Concrete Slab")
		for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) h.block1(o[0] + Math.floor(STEAL.p[0]) + dx, o[1], o[2] + Math.floor(STEAL.p[1]) + dz, B.DIRT)
		// 盗塁場：照明とベンチ
		const sl = [[6, RZ - 53], [43, RZ - 53], [6, RZ - 19], [43, RZ - 19]]
		for (let i = 0; i < sl.length; i++) {
			h.rect(o[0] + sl[i][0], o[1] + 1, o[2] + sl[i][1], o[0] + sl[i][0], o[1] + 6, o[2] + sl[i][1], B.LOBBY_PILLAR)
			h.block1(o[0] + sl[i][0], o[1] + 7, o[2] + sl[i][1], B.LOBBY_LAMP)
		}
		h.rect(o[0] + 7, o[1] + 1, o[2] + RZ - 30, o[0] + 7, o[1] + 1, o[2] + RZ - 40, B.BENCH)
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
		// 試合のメンバーは「打順待ち（攻撃中で打席・塁上にいない）」かカウントダウン中だけ遊べる
		if (Match.memberOf(pid) || Match.isWaiting(pid)) {
			if (g.field) {
				UI.msg(pid, L(pid, "⚾ 試合中はスタジアムを使う練習はできません", "⚾ Stadium practice isn't available during a match"), "#ff9f9f")
				return
			}
			if (!Match.canMinigame(pid)) {
				UI.msg(pid, L(pid, "⚾ 今は試合の出番です（守備・打席・塁上）", "⚾ You're needed in the match right now"), "#ff9f9f")
				return
			}
		} else Game.leaveRole(pid, true)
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
		Bats.detach("pp" + pid)
		for (let i = sess.meshes.length - 1; i >= 0; i--) U.call("deleteEntity", [sess.meshes[i]])
		sess.meshes = []
		for (let j = 0; j < sess.balls.length; j++) if (Balls.get(sess.balls[j].id)) Balls.destroy(sess.balls[j], "minigame")
		sess.balls = []
		U.call("setClientOption", [pid, "middleTextTop", ""])
		if (sess.g.field) Game.endFieldPractice(pid)
		else {
			Game.restoreMove(pid)
			UI.setRole(pid, Match.memberOf(pid) || Match.isWaiting(pid) ? "team" : "none")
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
			Bats.attachNpc("pp" + sess.pid, id, [g.x + 0.95, g.gt, g.plateZ], 1)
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
			if (swing) Bats.swingNpc("pp" + pid)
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

// ===== src/12_match.js =====
// =====================================================================
// 12_match.js — 本格試合（赤 vs 青のチーム戦）
//  - ロビーの「赤チームエリア / 青チームエリア」(羊毛) に入る → 開始カウントダウン → 試合開始
//    （1チーム9人。人間が9人未満なら残りはNPC。試合中も空きがあれば途中参加OK）
//  - 切断・退出したプレイヤーのポジションと打順は NPC が引き継いで続行
//  - 5回固定 / 3回終了以降10点差でコールド / 5回同点なら6・7回のタイブレーク（無死一・二塁）/ 7回同点は引き分け
//  - 投手スタミナ：減ると球速・制球・変化量が低下。投手希望の人間が複数いれば自動で投手交代
//  - 打順は「プレイヤー → 補充NPC」で最低4人。打順待ちの間は自由（ミニゲームOK）、近づいたらネクストサークルへ
//  - 走者は「盗塁する / しない」だけ選ぶ。帰塁・進塁は自動
//  - 守備モード A: 半自動＋ファインプレーのクリック / B: 自分で走って捕球＆送球
//  - 試合後は勝敗と個人成績に応じてコイン・XP・能力ポイント
// =====================================================================

const Match = (function () {
	const MC = CFG.MATCH
	const POS = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]
	const POS_NAME = { P: ["投手", "P"], C: ["捕手", "C"], "1B": ["一塁手", "1B"], "2B": ["二塁手", "2B"], "3B": ["三塁手", "3B"], SS: ["遊撃手", "SS"], LF: ["左翼手", "LF"], CF: ["中堅手", "CF"], RF: ["右翼手", "RF"] }
	const AUTO_ORDER = ["SS", "CF", "2B", "3B", "1B", "LF", "RF", "C", "P"] // 「おまかせ」の割り当て順
	const NPC_LINEUP = ["CF", "SS", "2B", "3B", "1B", "LF", "RF", "C", "P"] // NPC の打順
	// prettier-ignore
	const NPC_NAMES = [["佐藤", "Sato"], ["鈴木", "Suzuki"], ["高橋", "Takahashi"], ["田中", "Tanaka"], ["伊藤", "Ito"], ["渡辺", "Watanabe"], ["山本", "Yamamoto"], ["中村", "Nakamura"], ["小林", "Kobayashi"], ["加藤", "Kato"], ["吉田", "Yoshida"], ["山田", "Yamada"], ["松本", "Matsumoto"], ["井上", "Inoue"], ["木村", "Kimura"], ["林", "Hayashi"], ["清水", "Shimizu"], ["森", "Mori"], ["池田", "Ikeda"], ["橋本", "Hashimoto"], ["石川", "Ishikawa"], ["前田", "Maeda"], ["岡田", "Okada"], ["長谷川", "Hasegawa"]]
	const SKILL_LV = [0, 1, 3, 5, 7] // NPC難易度 → 能力ランク
	const SKILL_NAME = [["", ""], ["初級", "Rookie"], ["中級", "Normal"], ["上級", "Pro"], ["最強", "Legend"]]

	let state = "idle" // idle | countdown | playing | ending
	let cdEnd = 0
	let cdLastSec = -1
	let waiting = { red: [], blue: [] }
	let teams = null
	let inning = 1
	let top = true // 表=赤の攻撃 / 裏=青の攻撃
	let outs = 0
	let balls = 0
	let strikes = 0
	let bases = [null, null, null] // { m: member }
	let score = { red: 0, blue: 0 }
	let line = { red: [], blue: [] }
	let cur = null // 打席の選手（member）
	let paSeq = 1
	let nextAt = 0
	let changing = false
	let pending = null // 人間の守備待ち
	let mstats = {} // pid -> 試合成績
	let part = {} // pid -> team（報酬対象）
	let stealIntent = {}
	let fielderMeshes = []
	let fielderMeshPos = {} // pos -> メッシュID（打った後のプレーで動かす）
	let runnerMeshes = [null, null, null]
	let batterMesh = null
	let runnerPids = {}
	let nameSeq = 0
	let hudAt = 0
	const helped = {}

	// ---------------- 基本 ----------------
	function active() {
		return state === "playing"
	}
	function now() {
		return U.now()
	}
	function bk() {
		return top ? "red" : "blue"
	}
	function fk() {
		return top ? "blue" : "red"
	}
	function sideOf(team) {
		return team === "red" ? 1 : -1
	}
	function msgAll(fn, color) {
		L_each(function (p) {
			U.call("sendMessage", [p, fn(p), { color: color || "#ffffff" }])
		})
	}
	function flashAll(option, fn, ms) {
		L_each(function (p) {
			U.flash(p, option, fn(p), ms)
		})
	}
	function tname(team, pid) {
		return team === "red" ? L(pid, "赤", "Red") : L(pid, "青", "Blue")
	}
	function posName(pos, pid) {
		const n = POS_NAME[pos]
		return n ? L(pid, n[0], n[1]) : L(pid, "おまかせ", "Auto")
	}
	function online(pid) {
		return pid !== null && pid !== undefined && U.isPlayerOnline(pid)
	}
	function mname(m, pid) {
		if (!m) return "-"
		return m.pid ? Game.name(m.pid) : L(pid, m.nja, m.nen)
	}
	function abilLv(m, key) {
		return m.pid ? Profile.abil(m.pid, key) : SKILL_LV[m.skill] || 3
	}
	function abilEffM(m, key) {
		return m.pid ? Profile.abilEff(m.pid, key) : Profile.eff(key, abilLv(m, key))
	}
	function stMax(m) {
		return abilEffM(m, "stamina")
	}
	function memberAt(T, pos) {
		for (let i = 0; i < T.members.length; i++) if (T.members[i].pos === pos) return T.members[i]
		return null
	}
	function humans(T) {
		return T.members.filter(function (m) {
			return m.pid !== null
		})
	}
	function humanCount() {
		if (!teams) return 0
		return humans(teams.red).length + humans(teams.blue).length
	}
	function memberOf(pid) {
		if (!teams || pid === null || pid === undefined) return null
		for (const k in teams) for (let i = 0; i < teams[k].members.length; i++) if (teams[k].members[i].pid === pid) return teams[k].members[i]
		return null
	}
	function teamOf(pid) {
		if (state === "countdown") return waiting.red.indexOf(pid) !== -1 ? "red" : waiting.blue.indexOf(pid) !== -1 ? "blue" : null
		const m = memberOf(pid)
		return m ? m.team : null
	}
	function isWaiting(pid) {
		return state === "countdown" && (waiting.red.indexOf(pid) !== -1 || waiting.blue.indexOf(pid) !== -1)
	}
	function stat(pid) {
		if (!mstats[pid]) mstats[pid] = { ab: 0, h: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0, fine: 0, outs: 0, pk: 0 }
		return mstats[pid]
	}
	function onBase(m) {
		for (let i = 0; i < 3; i++) if (bases[i] && bases[i].m === m) return i
		return -1
	}

	// ---------------- NPC ----------------
	function npcRep(skill) {
		const breaking = ["slider", "curve", "fork", "change", "cutter", "sinker", "shoot", "sff", "hslider", "kcurve", "twoseam", "cchange"]
		const rep = ["straight"]
		const n = 1 + skill
		for (let i = 0; i < n; i++) {
			const k = U.pick(breaking)
			if (rep.indexOf(k) === -1) rep.push(k)
		}
		return rep
	}
	function npcMember(team, pos, skill) {
		const nm = NPC_NAMES[nameSeq++ % NPC_NAMES.length]
		const m = { team: team, pos: pos, pid: null, nja: nm[0], nen: nm[1], skill: skill, rep: npcRep(skill), stamina: 0, ip: 0 }
		m.stamina = stMax(m)
		return m
	}
	function npcSkill(soloLv) {
		return soloLv || U.randInt(1, 4)
	}

	// ---------------- 参加・カウントダウン ----------------
	function notReady(pid) {
		U.call("sendMessage", [pid, L(pid, "⚾ 球場の準備中です（生成 ", "⚾ The stadium is still being built (") + Math.floor(Field.progress() * 100) + "%)", { color: "#ffd84a" }])
	}
	// ロビーのチームエリアに入った
	function enterArea(pid, team) {
		if (!Field.isReady()) return notReady(pid)
		if (state === "playing") return joinMid(pid, team)
		if (state === "ending") return
		if (Game.freeBatter() === pid || Pitching.human() === pid) Game.leaveRole(pid, true)
		const other = team === "red" ? "blue" : "red"
		const i = waiting[other].indexOf(pid)
		if (i !== -1) waiting[other].splice(i, 1)
		if (waiting[team].indexOf(pid) !== -1) return
		if (waiting[team].length >= MC.MAX_HUMANS) {
			U.call("sendMessage", [pid, L(pid, "⚾ このチームは満員です（9人）", "⚾ This team is full (9)"), { color: "#ff9f9f" }])
			return
		}
		waiting[team].push(pid)
		UI.setRole(pid, "team")
		if (state === "idle") {
			state = "countdown"
			cdEnd = now() + MC.COUNTDOWN_MS
			cdLastSec = -1
		}
		msgAll(function (p) {
			return "⚾ " + Game.name(pid) + L(p, " が" + tname(team, p) + "チームにエントリー！（赤 ", " joined " + tname(team, p) + " (Red ") + waiting.red.length + L(p, "人 / 青 ", " / Blue ") + waiting.blue.length + L(p, "人）", ")")
		}, team === "red" ? "#ff7b7b" : "#7bb8ff")
		U.call("sendMessage", [pid, L(pid, "⏱ まもなく試合開始！ 待っている間はミニゲームで遊べます。希望ポジション・守備モードは [B] で設定", "⏱ The match starts soon! Play minigames while you wait. Set your position / fielding mode with [B]"), { color: "#ffd84a" }])
		UI.refreshAllHud()
	}
	function tickCountdown(t) {
		for (const k in waiting) waiting[k] = waiting[k].filter(online)
		const n = waiting.red.length + waiting.blue.length
		if (n === 0) {
			state = "idle"
			UI.refreshAllHud()
			return
		}
		const sec = Math.max(0, Math.ceil((cdEnd - t) / 1000))
		if (sec !== cdLastSec) {
			cdLastSec = sec
			L_each(function (p) {
				const r = UI.role(p)
				if (isWaiting(p) || r === "none") U.flash(p, "middleTextUpper", L(p, "⚾ 試合開始まで ", "⚾ Match starts in ") + sec + L(p, " 秒（赤 ", "s (Red ") + waiting.red.length + L(p, "人 / 青 ", " / Blue ") + waiting.blue.length + L(p, "人）", ")"), 1100)
			})
			if (sec === 10 || sec === 5) msgAll(function (p) {
				return L(p, "⏱ 試合開始まで " + sec + " 秒！ ロビーの赤/青エリアで途中参加もOK", "⏱ " + sec + "s to the first pitch! Step on the red/blue area to join")
			}, "#ffd84a")
			UI.refreshAllHud()
		}
		if (t >= cdEnd) startMatch()
	}

	// ---------------- チーム編成 ----------------
	function makeTeam(key, pids, soloLv) {
		const T = { key: key, members: [], lineup: [], idx: 0, relief: 0, joinOrder: [] }
		for (let i = 0; i < POS.length; i++) T.members.push(npcMember(key, POS[i], npcSkill(soloLv)))
		for (let j = 0; j < pids.length; j++) assignHuman(T, pids[j])
		buildLineup(T)
		return T
	}
	function assignHuman(T, pid) {
		const pref = Profile.get(pid).pos
		let m = null
		if (pref !== "auto") {
			const pm = memberAt(T, pref)
			if (pm && pm.pid === null) m = pm
		}
		for (let i = 0; !m && i < AUTO_ORDER.length; i++) {
			const c = memberAt(T, AUTO_ORDER[i])
			if (c.pid === null && c !== cur && onBase(c) === -1) m = c
		}
		if (!m) return null
		m.pid = pid
		m.stamina = stMax(m)
		m.ip = 0
		T.joinOrder.push(m)
		part[pid] = T.key
		stat(pid)
		return m
	}
	// 打順：プレイヤー（参加順）→ 補充NPC で最低 MIN_LINEUP 人
	function buildLineup(T) {
		const lu = []
		for (let i = 0; i < T.joinOrder.length; i++) if (T.joinOrder[i].pid !== null) lu.push(T.joinOrder[i])
		for (let j = 0; j < NPC_LINEUP.length && lu.length < MC.MIN_LINEUP; j++) {
			const m = memberAt(T, NPC_LINEUP[j])
			if (lu.indexOf(m) === -1) lu.push(m)
		}
		T.lineup = lu
	}

	function startMatch() {
		const all = waiting.red.concat(waiting.blue)
		Game.clearForMatch()
		const soloLv = all.length === 1 ? Profile.get(all[0]).npcLv : 0
		mstats = {}
		part = {}
		stealIntent = {}
		nameSeq = U.randInt(0, NPC_NAMES.length - 1)
		teams = { red: makeTeam("red", waiting.red, soloLv), blue: makeTeam("blue", waiting.blue, soloLv) }
		waiting = { red: [], blue: [] }
		state = "playing"
		inning = 1
		top = true
		score = { red: 0, blue: 0 }
		line = { red: [], blue: [] }
		cur = null
		pending = null
		changing = false
		msgAll(function (p) {
			return L(p, "⚾ プレイボール！ 5回制（3回以降10点差コールド / 同点なら7回までタイブレーク）", "⚾ Play ball! 5 innings (10-run rule after 3 / tie-break up to the 7th)")
		}, "#ffd84a")
		if (soloLv)
			msgAll(function (p) {
				return L(p, "🤖 NPCの強さ: ", "🤖 NPC level: ") + L(p, SKILL_NAME[soloLv][0], SKILL_NAME[soloLv][1])
			}, "#bbbbbb")
		else
			msgAll(function (p) {
				return L(p, "🤖 補充NPCの強さはランダムです", "🤖 Fill-in NPCs have random strength")
			}, "#bbbbbb")
		for (const k in teams) announceLineup(teams[k])
		flashAll("middleTextUpper", function (p) {
			return L(p, "プレイボール！", "Play ball!")
		}, 1800)
		setupHalf()
		nextAt = now() + 1800
	}
	function announceLineup(T) {
		const ids = humans(T).map(function (m) {
			return m.pid
		})
		for (let i = 0; i < ids.length; i++) {
			const p = ids[i]
			const m = memberOf(p)
			U.call("sendMessage", [p, "📋 " + tname(T.key, p) + L(p, "チーム  あなたは ", " team - you play ") + posName(m.pos, p) + L(p, "（打順 ", " (batting #") + (T.lineup.indexOf(m) + 1) + L(p, "番）", ")"), { color: T.key === "red" ? "#ff7b7b" : "#7bb8ff" }])
			U.call("sendMessage", [p, L(p, "打順: ", "Order: ") + T.lineup.map(function (x, j) {
				return (j + 1) + "." + mname(x, p) + "(" + posName(x.pos, p) + ")"
			}).join(" "), { color: "#dddddd" }])
		}
	}

	// 試合中の途中参加
	function joinMid(pid, team) {
		const already = memberOf(pid)
		if (already) {
			if (already.team !== team) U.call("sendMessage", [pid, L(pid, "⚾ 試合中はチームを変えられません", "⚾ You can't switch teams during a match"), { color: "#ff9f9f" }])
			return
		}
		const T = teams[team]
		if (humans(T).length >= MC.MAX_HUMANS) {
			U.call("sendMessage", [pid, L(pid, "⚾ このチームは満員です（9人）", "⚾ This team is full (9)"), { color: "#ff9f9f" }])
			return
		}
		if (Game.freeBatter() === pid || Pitching.human() === pid) Game.leaveRole(pid, true)
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
		const m = assignHuman(T, pid)
		if (!m) return
		if (T.lineup.indexOf(m) === -1) {
			let j = -1
			for (let i = 0; i < T.lineup.length && j === -1; i++) {
				const x = T.lineup[i]
				if (x.pid === null && x !== cur && onBase(x) === -1) j = i
			}
			if (j !== -1) T.lineup[j] = m
			else T.lineup.push(m)
		}
		UI.setRole(pid, "team")
		msgAll(function (p) {
			return "⚾ " + Game.name(pid) + L(p, " が" + tname(team, p) + "チームに途中参加！（" + posName(m.pos, p) + "）", " joined " + tname(team, p) + " mid-game! (" + posName(m.pos, p) + ")")
		}, team === "red" ? "#ff7b7b" : "#7bb8ff")
		U.call("sendMessage", [pid, L(pid, "あなたの打順: ", "Your batting slot: #") + (T.lineup.indexOf(m) + 1) + L(pid, "番 / 守備: ", " / position: ") + posName(m.pos, pid), { color: "#ffd84a" }])
		if (team === fk() && !changing) {
			if (m.pos === "P") ensurePitcher()
			else placeHumanFielder(m)
			refreshFielderMeshes()
		} else Game.tp(pid, Field.bench(sideOf(team)))
		UI.refreshAllHud()
	}

	// 抜ける（[X] / ロビーへ / 観戦席）: 試合中ならNPCに引き継ぐ
	function leave(pid, silent) {
		if (isWaiting(pid)) {
			for (const k in waiting) {
				const i = waiting[k].indexOf(pid)
				if (i !== -1) waiting[k].splice(i, 1)
			}
			UI.setRole(pid, "none")
			U.call("sendMessage", [pid, L(pid, "エントリーを取り消しました", "Entry cancelled"), { color: "#bbbbbb" }])
			return
		}
		const m = memberOf(pid)
		if (!m) return
		delete part[pid]
		toNpc(m, pid)
		Game.restoreMove(pid)
		UI.setRole(pid, "none")
		if (!silent) Game.teleportLobby(pid)
	}
	function onLeave(pid) {
		if (isWaiting(pid)) {
			for (const k in waiting) {
				const i = waiting[k].indexOf(pid)
				if (i !== -1) waiting[k].splice(i, 1)
			}
			return
		}
		const m = memberOf(pid)
		if (!m) return
		delete part[pid]
		toNpc(m, pid)
	}
	// プレイヤーのポジション・打順を NPC が引き継ぐ
	function toNpc(m, pid) {
		const nm = Game.name(pid)
		m.pid = null
		m.nja = nm + "(NPC)"
		m.nen = nm + "(NPC)"
		m.skill = 2
		m.rep = npcRep(2)
		delete stealIntent[pid]
		delete runnerPids[pid]
		msgAll(function (p) {
			return "🤖 " + nm + L(p, " が抜けたので、" + posName(m.pos, p) + "と打順はNPCが引き継ぎます", " left - an NPC takes over " + posName(m.pos, p) + " and the batting slot")
		}, "#bbbbbb")
		if (Batting.batter() === pid) Batting.exit(pid)
		if (cur === m) showNpcBatter()
		if (Pitching.human() === pid) Pitching.clearHuman()
		if (pending && (pending.pid === pid || pending.throwBy === pid)) finishPending(pending.res)
		if (pending && pending.pids) pending.pids = pending.pids.filter(function (x) {
			return x !== pid
		})
		if (humanCount() === 0) {
			endGame("abandon")
			return
		}
		if (!changing) refreshFielderMeshes()
		refreshRunners()
		UI.refreshAllHud()
	}

	// ---------------- 守備位置・メッシュ ----------------
	// 守備位置。状況に合わせてシフトする（前進守備・ゲッツー態勢・引っ張り警戒・長打警戒）
	function fielderSpot(pos) {
		const hm = Field.home()
		if (pos === "C") return [hm[0] + 2.4, hm[1], hm[2] - 2.8]
		const fs = CFG.FIELDERS
		const D = MC.SHIFT
		for (let i = 0; i < fs.length; i++) {
			if (fs[i].pos !== pos) continue
			let ang = fs[i].angle
			let dist = fs[i].dist
			if (active() && bases && cur && pos !== "P") {
				const inf = fs[i].infield
				const pull = batterSide() // 右打者はレフト(+)側へ引っ張る
				ang += pull * (inf ? D.PULL_IF : D.PULL_OF)
				if (inf && bases[2] && outs < 2) dist *= D.INFIELD_IN // 三塁走者を還さない前進守備
				else if (inf && bases[0] && outs < 2 && (pos === "2B" || pos === "SS")) {
					dist -= D.DP_IN // ゲッツー態勢：二遊間は二塁寄り・浅め
					ang += pos === "2B" ? D.DP_ANG : -D.DP_ANG
				}
				if (!inf) {
					const lvP = abilLv(cur, "power")
					dist += (lvP - 2) * D.OF_POWER // 長打力のある打者には深め
					if (outs === 2) dist += D.OF_TWO_OUT
				}
			}
			const a = U.deg2rad(ang)
			return [hm[0] + Field.LX() * dist * Math.sin(a), hm[1], hm[2] + dist * Math.cos(a)]
		}
		return hm
	}
	// 打者ごとに NPC 野手を守備位置へ（メッシュを動かすだけ）
	function positionFielders() {
		Play.clearReturning()
		// 捕手が人間なら常設の捕手メッシュは隠す（二重に見えないように）
		let humanC = false
		if (active() && teams) {
			const ms = teams[fk()].members
			for (let i = 0; i < ms.length; i++) if (ms[i].pos === "C" && ms[i].pid !== null && online(ms[i].pid)) humanC = true
		}
		Field.showCatcher(!humanC)
		for (const pos in fielderMeshPos) {
			const p = fielderSpot(pos)
			U.call("setPosition", [fielderMeshPos[pos], p[0], p[1], p[2]])
		}
	}
	function placeHumanFielder(m) {
		if (!online(m.pid) || m.pos === "P") return
		if (Minigames.activeOf(m.pid)) Minigames.stop(m.pid, true)
		if (Batting.batter() === m.pid) Batting.exit(m.pid)
		Game.restoreMove(m.pid)
		Game.tp(m.pid, fielderSpot(m.pos))
		UI.setRole(m.pid, "fielder")
		if (!helped["f" + m.pid]) {
			helped["f" + m.pid] = true
			const B = Profile.get(m.pid).fmode === "B"
			U.call("sendMessage", [m.pid, B ? L(m.pid, "🧤 守備モードB: 打球に走り寄って捕球！ 捕ったらクリックで送球（一番アウトにしやすい塁へ自動で投げます）", "🧤 Fielding mode B: run to the ball and catch it! Click to throw (it picks the best base automatically)") : L(m.pid, "🧤 守備モードA: 打球が飛んだら自動で追いかけ、捕って送球します", "🧤 Fielding mode A: you'll automatically chase, field and throw"), { color: "#9fd3ff" }])
		}
	}
	function mkPerson(pos, name) {
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1], pos[2]])
		U.call("setEntityRotation", [id, 0, Math.PI, 0])
		return id
	}
	function delMesh(id) {
		if (id !== null && id !== undefined) U.call("deleteEntity", [id])
	}
	function refreshFielderMeshes() {
		Play.clearReturning()
		for (let i = 0; i < fielderMeshes.length; i++) delMesh(fielderMeshes[i])
		fielderMeshes = []
		fielderMeshPos = {}
		if (!active() || !teams) return
		const F = teams[fk()]
		for (let i = 0; i < F.members.length; i++) {
			const m = F.members[i]
			if (m.pid !== null || m.pos === "P" || m.pos === "C") continue // 投手はCPU投手メッシュ、捕手は打者視点のじゃまになるので出さない
			const id = mkPerson(fielderSpot(m.pos), m.nja + " (" + m.pos + ")")
			if (id !== null) {
				fielderMeshes.push(id)
				fielderMeshPos[m.pos] = id
			}
		}
	}
	function showNpcBatter() {
		hideNpcBatter()
		if (!cur || cur.pid !== null) return
		const sd = npcSide(cur)
		batterMesh = mkPerson(Field.batterStand(sd), cur.nja)
		if (batterMesh !== null) U.call("setEntityRotation", [batterMesh, 0, 0, 0]) // 投手(+Z)の方を向く
		if (batterMesh !== null) Bats.attachNpc("match", batterMesh, Field.batterStand(sd), sd)
	}
	function hideNpcBatter() {
		Bats.detach("match")
		delMesh(batterMesh)
		batterMesh = null
	}
	// 走者：人間は塁へテレポート（役割 runner）、NPC はメッシュ
	function refreshRunners() {
		const nowOn = {}
		for (let i = 0; i < 3; i++) {
			const r = bases[i]
			delMesh(runnerMeshes[i])
			runnerMeshes[i] = null
			if (!r || !active()) continue
			const bp = Field.basePos(i)
			if (r.m.pid !== null && online(r.m.pid)) {
				nowOn[r.m.pid] = true
				if (Minigames.activeOf(r.m.pid)) Minigames.stop(r.m.pid, true)
				Game.tp(r.m.pid, [bp[0], bp[1] + 0.6, bp[2]])
				if (UI.role(r.m.pid) !== "runner") {
					UI.setRole(r.m.pid, "runner")
					U.call("sendMessage", [r.m.pid, L(r.m.pid, "🏃 出塁！ [G]盗塁する / [V]盗塁しない を選ぶだけ。進塁・帰塁は自動です", "🏃 You're on base! Just choose [G] steal / [V] stay. Running is automatic."), { color: "#ffd84a" }])
				}
			} else runnerMeshes[i] = mkPerson([bp[0], bp[1] + 0.5, bp[2]], r.m.nja)
		}
		for (const pid in runnerPids) {
			if (nowOn[pid]) continue
			delete stealIntent[pid]
			if (online(pid) && UI.role(pid) === "runner") {
				UI.setRole(pid, "team")
				const m = memberOf(pid)
				if (m && cur !== m) Game.tp(pid, Field.bench(sideOf(m.team)))
			}
		}
		runnerPids = nowOn
	}
	function clearMeshes() {
		Play.clearReturning()
		for (let i = 0; i < fielderMeshes.length; i++) delMesh(fielderMeshes[i])
		fielderMeshes = []
		for (let j = 0; j < 3; j++) {
			delMesh(runnerMeshes[j])
			runnerMeshes[j] = null
		}
		hideNpcBatter()
	}

	// ---------------- 投手 ----------------
	function ensurePitcher() {
		if (!active() || !teams) return
		const pm = memberAt(teams[fk()], "P")
		const h = Pitching.human()
		if (pm.pid !== null && online(pm.pid)) {
			if (h === pm.pid) return
			if (h !== null) releaseHumanPitcher(h)
			if (Minigames.activeOf(pm.pid)) Minigames.stop(pm.pid, true)
			if (Batting.batter() === pm.pid) Batting.exit(pm.pid)
			Pitching.abort()
			Pitching.setHuman(pm.pid)
			Game.tp(pm.pid, Field.pitcherStand())
			U.call("setClientOptions", [pm.pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
			U.call("setCameraDirection", [pm.pid, [0, -0.08, -1]])
			UI.setRole(pm.pid, "pitcher")
			if (!helped["p" + pm.pid]) {
				helped["p" + pm.pid] = true
				UI.showPitcherHelp(pm.pid)
				U.call("sendMessage", [pm.pid, L(pm.pid, "💪 スタミナが減ると球速・コントロール・変化量が落ちます（HUDのゲージ）", "💪 As stamina drops, velocity, control and break get worse (see the HUD gauge)"), { color: "#ffb36b" }])
			}
		} else if (h !== null) releaseHumanPitcher(h)
	}
	function releaseHumanPitcher(h) {
		Pitching.abort()
		Pitching.clearHuman()
		Game.restoreMove(h)
		const m = memberOf(h)
		if (m && m.team === fk() && !changing) placeHumanFielder(m)
		else if (online(h)) UI.setRole(h, m ? "team" : "none")
	}
	// 投手交代：投手希望の人間が複数いれば、イニングの区切りやスタミナ低下で交代
	function autoPitcherChange(F, boundary) {
		const pm = memberAt(F, "P")
		const ratio = pm.stamina / stMax(pm)
		const cands = F.members.filter(function (m) {
			return m !== pm && m.pid !== null && online(m.pid) && Profile.get(m.pid).pos === "P"
		})
		if (cands.length > 0) {
			const need = ratio <= MC.STAMINA_SWAP || pm.pid === null || (boundary && (ratio < 0.6 || pm.ip >= 2))
			if (!need) return false
			let best = null
			for (let i = 0; i < cands.length; i++) {
				const r = cands[i].stamina / stMax(cands[i])
				if (!best || r > best.r) best = { m: cands[i], r: r }
			}
			if (pm.pid !== null && best.r < ratio + 0.1) return false
			const np = best.m
			const oldPos = np.pos
			np.pos = "P"
			pm.pos = oldPos
			np.ip = 0
			msgAll(function (p) {
				return "🔄 " + tname(F.key, p) + L(p, " 投手交代: ", " pitching change: ") + mname(pm, p) + " → " + mname(np, p) + L(p, "（スタミナ ", " (stamina ") + Math.round(best.r * 100) + "%)"
			}, "#ffd84a")
			if (F.key === fk() && !changing) {
				ensurePitcher()
				if (pm.pid !== null) placeHumanFielder(pm)
				refreshFielderMeshes()
			}
			return true
		}
		if (pm.pid === null && ratio <= MC.NPC_RELIEF) {
			const nm = NPC_NAMES[nameSeq++ % NPC_NAMES.length]
			const old = { ja: pm.nja, en: pm.nen }
			pm.nja = nm[0]
			pm.nen = nm[1]
			pm.rep = npcRep(pm.skill)
			pm.stamina = stMax(pm)
			pm.ip = 0
			F.relief++
			msgAll(function (p) {
				return "🔄 " + tname(F.key, p) + L(p, " 投手交代（リリーフ）: " + old.ja + " → " + pm.nja, " relief pitcher: " + old.en + " → " + pm.nen)
			}, "#ffd84a")
			return true
		}
		return false
	}
	// スタミナによる補正（0〜1 の疲労度 f）
	function tired() {
		if (!teams) return 0
		const pm = memberAt(teams[fk()], "P")
		const r = pm.stamina / stMax(pm)
		return r >= MC.STAMINA_LOW ? 0 : U.clamp((MC.STAMINA_LOW - r) / MC.STAMINA_LOW, 0, 1)
	}
	function pitchMods() {
		const f = tired()
		return { speed: MC.TIRED_SPEED * f, brk: 1 - MC.TIRED_BREAK * f, scatter: 1 + (MC.TIRED_SCATTER - 1) * f, strike: -0.25 * f, f: f }
	}
	function adjustPitch(def) {
		const pm = memberAt(teams[fk()], "P")
		const mo = pitchMods()
		let brk = mo.brk * abilEffM(pm, "breaking")
		if (pm.pid && Profile.hasSkill(pm.pid, "k") && strikes === 2) brk *= 1.12 // 奪三振
		return Pitches.adjust(def, abilEffM(pm, "velo") + mo.speed, brk)
	}
	// ---------------- 捕手のサイン（投手は必ず従うわけではない） ----------------
	let sign = null // { key, loc, human, used }
	let signFollow = false
	function locName(loc, pid) {
		const ja = { mid: "真ん中", in: "内角", out: "外角", high: "高め", low: "低め" }
		const en = { mid: "middle", in: "inside", out: "outside", high: "up", low: "down" }
		return L(pid, ja[loc], en[loc])
	}
	function catcherHuman() {
		if (!active() || !teams) return null
		const c = memberAt(teams[fk()], "C")
		return c && c.pid !== null && online(c.pid) ? c.pid : null
	}
	// 投手の持ち球（サインで選べる球種）
	function pitcherKeys() {
		const pm = memberAt(teams[fk()], "P")
		if (pm && pm.pid !== null && online(pm.pid)) {
			const ds = Profile.loadoutDefs(pm.pid) || []
			const ks = ds.map(function (d) {
				return d.key
			})
			if (ks.length) return ks
		}
		return (pm && pm.rep) || ["straight"]
	}
	// サインのコース: u=横(+は捕手から見て右)・w=縦、ゾーン半幅/半高さ単位（±1 がゾーンの縁、それ以上はボール球）
	const SIGN_MAX = 1.3
	const SIGN_STEP = 0.25
	function locUW(loc) {
		const t = { mid: [0, 0], in: [0.7, 0], out: [-0.7, 0], high: [0, 0.7], low: [0, -0.75] }[loc] || [0, 0]
		return t
	}
	function spotName(sg, pid) {
		const ax = Math.abs(sg.u) < 0.2 ? "" : sg.u * Field.LX() * -1 > 0 ? "R" : "L" // 捕手から見た左右
		const ay = Math.abs(sg.w) < 0.2 ? "" : sg.w > 0 ? "U" : "D"
		const ball = Math.abs(sg.u) > 1 || Math.abs(sg.w) > 1
		let ja = (ay === "U" ? "高め" : ay === "D" ? "低め" : "") + (ax === "R" ? "右" : ax === "L" ? "左" : "")
		let en = (ay === "U" ? "up " : ay === "D" ? "down " : "") + (ax === "R" ? "right" : ax === "L" ? "left" : "")
		if (!ja) {
			ja = "真ん中"
			en = "middle"
		}
		return L(pid, ja + (ball ? "（ボール球）" : ""), en.trim() + (ball ? " (ball)" : ""))
	}
	function signText(pid) {
		if (!sign) return ""
		const d = Pitches.get(sign.key)
		return "🤚 " + L(pid, "サイン: ", "Sign: ") + (d ? Pitches.nameOf(d, pid) : sign.key) + " / " + spotName(sign, pid)
	}
	// サインの狙い位置マーカー（捕手と人間投手にだけ見える）
	let signMarker = null
	function updateSignMarker() {
		const show = sign && active()
		if (!show) {
			if (signMarker !== null) U.call("setPosition", [signMarker, 0, -200, 0])
			return
		}
		if (signMarker === null) {
			signMarker = U.call("attemptCreateMeshEntity", ["Box", { width: 0.2, height: 0.2, depth: 0.02, diffuseColor: [80, 200, 255], emissiveColor: [80, 200, 255], meshOffset: [0, 0, 0], hideDist: 80 }, ""], null)
			if (signMarker === undefined) signMarker = null
			if (signMarker === null) return
			U.call("setTargetedPlayerSettingForEveryone", [signMarker, "canSee", false, true])
		}
		const z = Field.zone()
		U.call("setPosition", [signMarker, z.cx + sign.u * z.halfW, z.cy + sign.w * z.halfH + CFG.MESH_Y_OFFSET, z.z + 0.4])
		const pm = memberAt(teams[fk()], "P")
		const who = [catcherHuman(), pm && pm.pid !== null && online(pm.pid) ? pm.pid : null]
		for (let i = 0; i < who.length; i++) if (who[i]) U.call("setOtherEntitySetting", [who[i], signMarker, "canSee", true])
	}
	function showSign() {
		const pm = memberAt(teams[fk()], "P")
		if (pm && pm.pid !== null && online(pm.pid)) U.flash(pm.pid, "middleTextUpper", signText(pm.pid), 4000)
		const c = catcherHuman()
		if (c) U.flash(c, "middleTextUpper", signText(c) + L(c, "  [←→]球種 [↑↓]高さ [Z/N]左右", "  [←→] pitch [↑↓] height [Z/N] side"), 4000)
		updateSignMarker()
	}
	// 人間の捕手がボタンでサインを変える。what: "prev"|"next"（球種）, "up"|"down"|"left"|"right"（コース）
	function signButton(pid, what) {
		if (catcherHuman() !== pid) return false
		const ks = pitcherKeys()
		if (!sign || !sign.human) sign = { key: ks[0], u: 0, w: 0, human: true }
		const i = Math.max(0, ks.indexOf(sign.key))
		if (what === "next") sign.key = ks[(i + 1) % ks.length]
		else if (what === "prev") sign.key = ks[(i + ks.length - 1) % ks.length]
		else if (what === "up") sign.w = U.clamp(sign.w + SIGN_STEP, -SIGN_MAX, SIGN_MAX)
		else if (what === "down") sign.w = U.clamp(sign.w - SIGN_STEP, -SIGN_MAX, SIGN_MAX)
		else if (what === "right") sign.u = U.clamp(sign.u + SIGN_STEP * -Field.LX(), -SIGN_MAX, SIGN_MAX)
		else if (what === "left") sign.u = U.clamp(sign.u - SIGN_STEP * -Field.LX(), -SIGN_MAX, SIGN_MAX)
		showSign()
		return true
	}
	// CPU 捕手は投げるたびに状況でサインを出す
	function ensureSign() {
		if (sign && sign.human && catcherHuman()) return
		const ks = pitcherKeys()
		let loc = U.pick(["mid", "in", "out", "high", "low"])
		if (strikes === 2 && Math.random() < 0.5) loc = U.pick(["low", "out"]) // 追い込んだら低め・外の釣り球
		if (balls === 3) loc = "mid"
		const uw = locUW(loc)
		sign = { key: U.pick(ks), u: uw[0], w: uw[1], human: false }
		showSign()
	}
	function cpuPitchDef() {
		const pm = memberAt(teams[fk()], "P")
		ensureSign()
		const rep = pm.rep || ["straight"]
		signFollow = !!sign && rep.indexOf(sign.key) !== -1 && Math.random() < MC.SIGN_FOLLOW
		if (signFollow) return Pitches.get(sign.key) || Pitches.get("straight")
		if (sign && sign.human) {
			const c = catcherHuman()
			if (c) U.flash(c, "middleTextLower", L(c, "投手が首を振った…", "The pitcher shook you off..."), 1500)
		}
		return Pitches.get(U.pick(rep)) || Pitches.get("straight")
	}
	// サインに従うときの狙い（ゾーン基準。コントロールでばらつく）
	function signTarget(batterId) {
		if (!signFollow || !sign) return null
		const z = Field.zone()
		const side = batterId ? (Batting.hand(batterId) === "L" ? -1 : 1) : batterSide()
		// CPU 捕手のサインは打者基準（内角=打者側）、人間の捕手は自分で指定した絶対位置
		let u = sign.human ? sign.u : sign.u * Field.LX() * side
		let w = sign.w
		const pm = memberAt(teams[fk()], "P")
		const sc = U.clamp(0.45 - abilLv(pm, "control") * 0.04, 0.12, 0.6)
		u += U.rand(-sc, sc)
		w += U.rand(-sc, sc)
		signFollow = false
		return [z.cx + u * z.halfW, z.cy + w * z.halfH, z.z]
	}
	function cpuStrikeRate() {
		const pm = memberAt(teams[fk()], "P")
		const ctl = abilLv(pm, "control")
		return U.clamp(0.5 + ctl * 0.03 + pitchMods().strike + (balls === 3 ? 0.12 : 0), 0.25, 0.85)
	}

	// ---------------- イニング進行 ----------------
	function setupHalf() {
		outs = 0
		balls = 0
		strikes = 0
		bases = [null, null, null]
		cur = null
		pending = null
		const B = teams[bk()]
		const F = teams[fk()]
		line[bk()].push(0)
		// 延長タイブレーク：無死一・二塁から（直前の2人が走者）
		if (inning > MC.INNINGS) {
			const n = B.lineup.length
			bases[1] = { m: B.lineup[(B.idx - 2 + n * 2) % n] }
			bases[0] = { m: B.lineup[(B.idx - 1 + n * 2) % n] }
		}
		autoPitcherChange(F, true)
		// 攻撃側の人間はベンチへ（自由に行動＝ミニゲームOK）
		const hb = humans(B)
		for (let i = 0; i < hb.length; i++) {
			const p = hb[i].pid
			if (!online(p)) continue
			if (Pitching.human() === p) releaseHumanPitcher(p)
			if (Batting.batter() === p) Batting.exit(p)
			Game.restoreMove(p)
			if (onBase(hb[i]) !== -1) continue
			UI.setRole(p, "team")
			if (!Minigames.activeOf(p)) Game.tp(p, Field.bench(sideOf(B.key)))
			U.call("sendMessage", [p, L(p, "🏏 攻撃中！ 打順が来るまでミニゲームで遊べます（近づいたらネクストサークルへ移動）", "🏏 Your team is batting! Play minigames until your turn (you'll be moved to the on-deck circle)"), { color: "#9fd3ff" }])
		}
		// 守備側の人間は守備位置へ
		const hf = humans(F)
		for (let j = 0; j < hf.length; j++) placeHumanFielder(hf[j])
		ensurePitcher()
		refreshFielderMeshes()
		refreshRunners()
		const tb = inning > MC.INNINGS
		flashAll("middleTextUpper", function (p) {
			return inning + L(p, top ? "回表 " : "回裏 ", top ? " Top " : " Bottom ") + tname(bk(), p) + L(p, "の攻撃", " batting") + (tb ? L(p, "（タイブレーク 無死一・二塁）", " (tie-break: runners on 1st & 2nd)") : "")
		}, 2200)
		Field.setScoreboard(score.red, score.blue, inning, top)
		updateBoard()
	}
	function nextBatter() {
		if (!active() || cur || pending || changing) return
		const B = teams[bk()]
		const n = B.lineup.length
		const m = B.lineup[B.idx % n]
		// 打順の選手が塁上にいる（打順4人の時など）→ 代走NPCに交代
		const ob = onBase(m)
		if (ob !== -1) bases[ob] = { m: { team: B.key, pid: null, nja: L(null, "代走", "PR"), nen: "PR", skill: 2, pos: "PR" }, courtesy: true }
		cur = m
		paSeq++
		balls = 0
		strikes = 0
		refreshRunners()
		if (m.pid !== null && online(m.pid)) {
			hideNpcBatter()
			if (Minigames.activeOf(m.pid)) Minigames.stop(m.pid, true)
			Batting.enter(m.pid)
			UI.setRole(m.pid, "batter")
			if (!helped["b" + m.pid]) {
				helped["b" + m.pid] = true
				UI.showBatterHelp(m.pid)
			}
		} else showNpcBatter()
		ensurePitcher()
		positionFielders()
		Pitching.scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
		const no = (B.idx % n) + 1
		flashAll("middleTextUpper", function (p) {
			return no + L(p, "番 ", ". ") + mname(m, p) + "（" + tname(B.key, p) + " " + posName(m.pos, p) + "）"
		}, 1500)
		// ネクストバッター（打順が近づいたら案内）
		onDeckPid = null
		const nx = B.lineup[(B.idx + 1) % n]
		if (nx !== m && nx.pid !== null && online(nx.pid) && onBase(nx) === -1) {
			if (Minigames.activeOf(nx.pid)) Minigames.stop(nx.pid, true)
			Game.tp(nx.pid, Field.onDeck(sideOf(B.key)))
			onDeckPid = nx.pid
			UI.setRole(nx.pid, "team")
			U.flash(nx.pid, "middleTextLower", L(nx.pid, "ネクストバッター！ サークルで準備", "On deck! Get ready in the circle"), 2200)
		}
		const nx2 = B.lineup[(B.idx + MC.ON_DECK_WARN) % n]
		if (n > 2 && nx2 !== m && nx2 !== nx && nx2.pid !== null && online(nx2.pid)) U.call("sendMessage", [nx2.pid, L(nx2.pid, "⏳ もうすぐ打順です（あと2人）", "⏳ You're up soon (2 batters away)"), { color: "#ffd84a" }])
		updateBoard()
	}
	function endPA(delay, keepIdx) {
		const m = cur
		cur = null
		hideNpcBatter()
		const B = teams[bk()]
		if (!keepIdx) B.idx = (B.idx + 1) % B.lineup.length
		balls = 0
		strikes = 0
		if (m && m.pid !== null && Batting.batter() === m.pid) {
			Batting.exit(m.pid)
			if (onBase(m) === -1 && online(m.pid)) {
				UI.setRole(m.pid, "team")
				Game.tp(m.pid, Field.bench(sideOf(m.team)))
			}
		}
		refreshRunners()
		if (m && m.pid) Profile.save(m.pid)
		if (checkWalkOff()) return
		if (outs >= 3) {
			endHalf()
			return
		}
		autoPitcherChange(teams[fk()], false)
		nextAt = now() + delay
		updateBoard()
	}
	function endHalf() {
		const F = teams[fk()]
		memberAt(F, "P").ip++
		changing = true
		cur = null
		Field.setScoreboard(score.red, score.blue, inning, top)
		const over = checkEndAfterHalf()
		if (over) {
			U.after(1500, function () {
				if (state === "playing") endGame(over)
			})
			return
		}
		U.after(700, function () {
			flashAll("middleTextUpper", function (p) {
				return L(p, "スリーアウト！ チェンジ", "Three outs! Change sides")
			}, 1600)
		})
		U.after(MC.CHANGE_MS, function () {
			if (state !== "playing") return
			if (top) top = false
			else {
				inning++
				top = true
			}
			changing = false
			setupHalf()
			nextAt = now() + 900
		})
	}
	function checkEndAfterHalf() {
		const r = score.red,
			b = score.blue
		if (top) {
			if (inning >= MC.INNINGS && b > r) return "win" // 裏の攻撃は不要
			if (inning > MC.COLD_FROM && b - r >= MC.COLD_DIFF) return "cold"
		} else {
			if (inning >= MC.COLD_FROM && inning < MC.INNINGS && Math.abs(r - b) >= MC.COLD_DIFF) return "cold"
			if (inning >= MC.INNINGS) {
				if (r !== b) return "win"
				if (inning >= MC.LAST_INNING) return "draw"
			}
		}
		return null
	}
	function checkWalkOff() {
		if (!top && inning >= MC.INNINGS && score.blue > score.red) {
			changing = true
			U.after(1800, function () {
				if (state === "playing") endGame("walkoff")
			})
			return true
		}
		return false
	}

	// ---------------- 投球の瞬間 ----------------
	function onRelease(live) {
		if (!active() || live.paId !== paSeq || !cur) return
		if (sign && !sign.human) {
			sign = null // CPU 捕手は次の球でまた出す
			updateSignMarker()
		}
		else if (sign && sign.human) U.after(1800, showSign)
		const pm = memberAt(teams[fk()], "P")
		const iron = pm.pid && Profile.hasSkill(pm.pid, "iron") ? 0.8 : 1 // 鉄腕
		pm.stamina = Math.max(0, pm.stamina - MC.STAMINA_PER_PITCH * iron * (0.75 + (live.traj.kmh - 100) / 160))
		if (pm.pid && pm.stamina / stMax(pm) < MC.STAMINA_LOW && !pm.warned) {
			pm.warned = true
			U.call("sendMessage", [pm.pid, L(pm.pid, "😓 スタミナ低下！ 球速・コントロール・変化量が落ちています", "😓 You're getting tired! Velocity, control and break are dropping"), { color: "#ff9f4a" }])
		}
		if (pm.stamina / stMax(pm) >= MC.STAMINA_LOW) pm.warned = false
		// 盗塁（先の走者から）
		live.steals = []
		for (let i = 1; i >= 0; i--) {
			const r = bases[i]
			if (!r || r.m.pid === null || !stealIntent[r.m.pid]) continue
			const ahead = bases[i + 1]
			if (ahead && live.steals.indexOf(i + 1) === -1) continue
			live.steals.push(i)
			flashAll("middleTextLower", function (p) {
				return "🏃 " + mname(r.m, p) + L(p, " スタート！ 盗塁！", " is running! Steal attempt!")
			}, 1200)
		}
		if (cur.pid === null) planNpcSwing(live)
		if (now() - hudAt > 300) {
			hudAt = now()
			UI.refreshAllHud()
		}
	}
	// NPC 打者：コース・球種・能力からスイングとミートを決め、到達時刻に振る
	// NPC 打者の打席（+1 右 / -1 左）。選手ごとに一度だけ決める（約3割が左打ち）
	function npcSide(m) {
		if (!m) return 1
		if (m.bats === undefined) m.bats = Math.random() < CFG.MATCH.NPC_LEFTY_RATE ? -1 : 1
		return m.bats
	}
	function batterSide() {
		if (!cur) return 1
		return cur.pid ? (Batting.hand(cur.pid) === "L" ? -1 : 1) : npcSide(cur)
	}
	function planNpcSwing(live) {
		const m = cur
		const lvC = abilLv(m, "contact")
		const lvP = abilLv(m, "power")
		const a = live.traj.arrive
		const z = Field.zone()
		const tol = CFG.ZONE.BALL_TOLERANCE + CFG.BALL.SIZE / 2
		const inZone = a[0] >= z.left - tol && a[0] <= z.right + tol && a[1] >= z.bottom - tol && a[1] <= z.top + tol
		let pSwing = inZone ? 0.62 + 0.035 * lvC : 0.32 - 0.03 * lvC
		if (strikes === 2) pSwing += inZone ? 0.25 : 0.12
		if (balls === 3 && !inZone) pSwing -= 0.12
		if (Math.random() >= pSwing) return
		const def = live.def
		const diff = Math.max(0, (live.traj.kmh - 125) / 60) + (Math.abs(def.h) + Math.abs(def.v)) * 0.12 + (def.wob ? 0.2 : 0) + (inZone ? 0 : 0.35) + (def.tired ? -0.15 : 0)
		const contact = Math.random() < U.clamp(0.55 + 0.055 * lvC - diff * 0.35, 0.12, 0.93)
		const pa = paSeq
		U.after(Math.max(0, live.arriveAt - now()), function () {
			if (!active() || paSeq !== pa || Pitching.getLive() !== live) return
			if (!contact) return Batting.npcSwing(null)
			const sp = 1 - lvC * 0.07
			const e = U.rand(-1, 1) * CFG.BAT.HIT_WINDOW_MS * 0.75 * sp
			const dxn = U.rand(-0.85, 0.85) * sp
			const dyn = U.rand(-0.85, 0.85) * sp
			const r = Math.sqrt(dxn * dxn + dyn * dyn)
			Batting.npcSwing({ e: e, dxn: dxn, dyn: dyn, r: r, core: r <= CFG.BAT.CORE_R && Math.abs(e) <= CFG.BAT.JUST_MS * 1.5, power: Math.random() < 0.15 + 0.04 * lvP, timingText: "", vMult: Profile.eff("power", lvP), side: npcSide(m) })
		})
	}

	// ---------------- 結果 ----------------
	function tellAll(option, fn, ms) {
		flashAll(option, fn, ms)
	}
	function pitchLine(live, p) {
		const pm = memberAt(teams[fk()], "P")
		return Pitches.nameOf(live.def, p) + "  " + live.traj.kmh + "km/h" + (live.def.tired ? L(p, "（疲労）", " (tired)") : "") + "  " + mname(pm, p)
	}
	function resolveSteals(live, outcome) {
		const st = live.steals || []
		const F = teams[fk()]
		const c = memberAt(F, "C")
		for (let k = 0; k < st.length; k++) {
			const i = st[k]
			const r = bases[i]
			if (!r || bases[i + 1]) continue
			delete stealIntent[r.m.pid]
			let p = MC.STEAL_BASE + (abilLv(r.m, "speed") - 2) * 0.06 - (abilLv(c, "control") - 3) * 0.02 - (live.traj.kmh - 135) / 300 + (outcome === "ball" ? 0.04 : 0)
			if (i === 1) p -= 0.08
			if (r.m.pid && Profile.hasSkill(r.m.pid, "steal")) p += 0.12 // 盗塁◎
			p = U.clamp(p, 0.15, 0.92)
			bases[i] = null
			if (Math.random() < p) {
				bases[i + 1] = r
				if (r.m.pid) {
					stat(r.m.pid).sb++
					Profile.stats(r.m.pid).sb++
				}
				tellAll("middleTextLower", function (pp) {
					return "🏃 " + mname(r.m, pp) + L(pp, " 盗塁成功！", " steals " + (i === 0 ? "second!" : "third!"))
				}, 1500)
			} else {
				outs++
				if (c.pid) stat(c.pid).outs++
				tellAll("middleTextLower", function (pp) {
					return "❌ " + mname(r.m, pp) + L(pp, " 盗塁失敗… アウト", " caught stealing - out")
				}, 1500)
			}
		}
	}
	function onPitchResult(live, outcome) {
		if (!active() || live.paId !== paSeq || !cur) {
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return
		}
		const bm = cur
		const pp = live.pitcherId
		tellAll("middleTextLower", function (p) {
			return pitchLine(live, p)
		}, 1500)
		resolveSteals(live, outcome)
		if (outs >= 3) {
			refreshRunners()
			endPA(CFG.MATCH.PA_GAP_MS, true)
			return
		}
		let paOver = false
		if (outcome === "ball") {
			balls++
			if (balls >= 4) {
				const runs = forceAdvance(bm)
				if (bm.pid) {
					stat(bm.pid).bb++
					Profile.stats(bm.pid).bb++
					stat(bm.pid).rbi += runs
				}
				tellAll("middleTextUpper", function (p) {
					return L(p, "フォアボール", "Ball four - walk")
				}, 1400)
				addRuns(runs)
				paOver = true
			} else
				tellAll("middleTextUpper", function (p) {
					return L(p, "ボール", "Ball")
				}, 800)
		} else {
			strikes++
			const S = CFG.SOUNDS.STRIKE
			if (bm.pid) U.call("playSound", [bm.pid, S[0], S[1], S[2]])
			if (strikes >= 3) {
				outs++
				if (bm.pid) {
					stat(bm.pid).ab++
					stat(bm.pid).k++
					const ps = Profile.stats(bm.pid)
					ps.ab++
					ps.k++
					Profile.onAttempt(bm.pid, false)
				}
				if (pp) {
					stat(pp).pk++
					stat(pp).outs++
					Profile.stats(pp).pk++
					Profile.onAttempt(pp, true)
				}
				const K = CFG.SOUNDS.STRIKEOUT
				U.call("broadcastSound", [K[0], K[1], K[2], { playerIdOrPos: Field.home(), maxHearDist: 80, refDistance: 10 }])
				tellAll("middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り三振！", "Strikeout swinging!") : L(p, "見逃し三振！", "Called strike three!")
				}, 1400)
				paOver = true
			} else
				tellAll("middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り！ストライク", "Swinging strike") : L(p, "ストライク！", "Strike!")
				}, 800)
		}
		if (paOver) endPA(MC.PA_GAP_MS)
		else {
			refreshRunners()
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			updateBoard()
		}
	}
	// 四球：押し出しの分だけ進塁
	function forceAdvance(bm) {
		let runs = 0
		const r0 = { m: bm }
		if (bases[0]) {
			if (bases[1]) {
				if (bases[2]) {
					runs++
					scored(bases[2])
				}
				bases[2] = bases[1]
			}
			bases[1] = bases[0]
		}
		bases[0] = r0
		return runs
	}
	function scored(r) {
		if (r && r.m && r.m.pid) stat(r.m.pid).r++
	}
	function speedBonus(r) {
		return (abilLv(r.m, "speed") - 2) * 0.05
	}
	// 安打の自動走塁（足の速さで1つ余分に進むことも）
	function hitAdvance(n, bm) {
		let runs = 0
		const nb = [null, null, null]
		for (let i = 2; i >= 0; i--) {
			const r = bases[i]
			if (!r) continue
			let to = i + n
			if (n === 1 && i === 1 && Math.random() < 0.5 + speedBonus(r)) to++
			if (n === 2 && i === 0 && Math.random() < 0.4 + speedBonus(r)) to++
			while (to < 3 && nb[to]) to++
			if (to >= 3) {
				runs++
				scored(r)
			} else nb[to] = r
		}
		if (n >= 4) {
			runs++
			scored({ m: bm })
		} else nb[n - 1] = { m: bm }
		bases = nb
		return runs
	}
	function addRuns(n) {
		if (n <= 0) return
		score[bk()] += n
		const ln = line[bk()]
		ln[ln.length - 1] += n
		const C = CFG.SOUNDS.CHEER
		U.call("broadcastSound", [C[0], C[1] * 0.7, C[2]])
		tellAll("middleTextTop", function (p) {
			return "🎉 " + tname(bk(), p) + " " + n + L(p, "点！  赤 ", " run(s)!  Red ") + score.red + " - " + score.blue + L(p, " 青", " Blue")
		}, 2600)
		Field.setScoreboard(score.red, score.blue, inning, top)
	}
	function kindLabel(res, p) {
		const k = res.kind
		if (res.fine) return L(p, "ファインプレー！ アウト", "Fine play! Out")
		if (k === "out") return L(p, "アウト", "Out")
		if (k === "single") return L(p, "ヒット！", "Single!")
		if (k === "double") return L(p, "ツーベース！", "Double!")
		if (k === "triple") return L(p, "スリーベース！！", "Triple!!")
		if (k === "fc") return L(p, "フィルダースチョイス", "Fielder's choice")
		if (k === "hr") return L(p, "ホームラン！！", "HOME RUN!!")
		return L(p, "ファウル", "Foul")
	}
	function onBattedResult(s, res) {
		if (!active() || s.paId !== paSeq || !cur) return
		const bm = cur
		const pp = s.pitcherId
		const ms = res.kind === "hr" ? 2600 : 1500
		tellAll("middleTextUpper", function (p) {
			if (res.labelFn) return res.labelFn(p)
			return p === bm.pid ? res.label : kindLabel(res, p) + (res.distM ? "  " + res.distM + "m" : "")
		}, ms)
		tellAll("middleTextLower", function (p) {
			return mname(bm, p) + "  " + L(p, "打球 ", "EV ") + Math.round(s.v * 3.6) + "km/h" + (res.distM ? "  " + res.distM + "m" : "")
		}, ms)
		if (res.kind === "foul") {
			if (strikes < 2) strikes++
			const F = CFG.SOUNDS.FOUL
			U.call("broadcastSound", [F[0], F[1], F[2], { playerIdOrPos: Field.home(), maxHearDist: 60, refDistance: 8 }])
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			updateBoard()
			return
		}
		if (res.play) return applyPlay(s, res, bm, pp)
		const bst = bm.pid ? stat(bm.pid) : null
		const pst = bm.pid ? Profile.stats(bm.pid) : null
		if (bst) {
			bst.ab++
			pst.ab++
		}
		let delay = MC.PA_GAP_MS + 500
		if (res.kind === "out") {
			outs++
			if (pp) stat(pp).outs++
			if (res.by && res.by !== pp) stat(res.by).outs++
			if (bm.pid) Profile.onAttempt(bm.pid, false)
			let runs = 0
			if (outs < 3) {
				if (res.fly && bases[2] && (res.distM || 0) >= 55) {
					// 犠牲フライ
					runs++
					scored(bases[2])
					bases[2] = null
					if (bst) bst.ab-- // 犠飛は打数に数えない
					if (pst) pst.ab--
					tellAll("middleTextLower", function (p) {
						return L(p, "タッチアップ！ 犠牲フライ", "Tag up! Sacrifice fly")
					}, 1500)
				} else if (res.ground) {
					if (bases[0] && outs < 3 && Math.random() < 0.3) {
						outs++
						bases[0] = null
						tellAll("middleTextLower", function (p) {
							return L(p, "ゲッツー！", "Double play!")
						}, 1500)
					} else {
						if (bases[2] && outs < 3 && Math.random() < 0.5) {
							runs++
							scored(bases[2])
							bases[2] = null
						}
						if (bases[1] && !bases[2]) {
							bases[2] = bases[1]
							bases[1] = null
						}
						if (bases[0] && !bases[1]) {
							bases[1] = bases[0]
							bases[0] = null
						}
					}
				}
			}
			if (outs >= 3) runs = 0
			if (bst) bst.rbi += runs
			addRuns(runs)
		} else {
			if (bm.pid) {
				bst.h++
				pst.h++
				Profile.onAttempt(bm.pid, true)
				if (res.distM && res.distM > pst.best) pst.best = res.distM
			}
			let runs = 0
			if (res.kind === "hr") {
				if (bst) {
					bst.hr++
					pst.hr++
				}
				runs = hitAdvance(4, bm)
				delay = CFG.PITCH.AFTER_HR_MS
				msgAll(function (p) {
					return "🎆 " + mname(bm, p) + L(p, " のホームラン！ 飛距離 ", " homers! ") + res.distM + "m"
				}, "#ffd84a")
			} else {
				const n = res.kind === "double" ? 2 : res.kind === "triple" ? 3 : 1
				runs = hitAdvance(n, bm)
				const C = CFG.SOUNDS.CHEER
				if (bm.pid) U.call("playSound", [bm.pid, C[0], C[1] * 0.6, C[2]])
			}
			if (bst) {
				bst.rbi += runs
				pst.rbi += runs
			}
			addRuns(runs)
		}
		endPA(delay)
	}

	// ---------------- 打った後のプレー（Play）との連携 ----------------
	// 守備側9人・走者・打者走者の情報を渡す（一人一人が Play の中で自律的に動く）
	function playSetup(s) {
		if (!active() || s.paId !== paSeq || !cur || !teams) return null
		const F = teams[fk()]
		const fielders = []
		for (let i = 0; i < F.members.length; i++) {
			const m = F.members[i]
			const at = m.pos === "P" ? Field.pitcherStand() : m.pos === "C" ? Play.spotOf("C") : fielderSpot(m.pos)
			const hum = m.pid !== null && online(m.pid)
			const f = Play.npcFielder(m.pos, at, abilLv(m, "defense"), hum ? null : fielderMeshPos[m.pos] === undefined ? null : fielderMeshPos[m.pos])
			f.speed = abilEffM(m, "speed")
			f.reach = CFG.PLAY.REACH * abilEffM(m, "defense")
			f.arm = CFG.PLAY.THROW_SPEED * abilEffM(m, "arm")
			f.react *= hum ? 1 : 1.25 - 0.1 * m.skill
			f.name = m.nja
			if (hum) {
				f.pid = m.pid
				f.needMesh = false
				f.mode = m.pos !== "P" && Profile.get(m.pid).fmode === "B" ? "B" : "A"
				const q = U.call("getPosition", [m.pid], null)
				if (q && f.mode === "B") f.p = [q[0], q[1], q[2]]
			}
			fielders.push(f)
		}
		const runners = []
		for (let i = 0; i < 3; i++) {
			const r = bases[i]
			if (!r) continue
			delMesh(runnerMeshes[i]) // 塁上のNPCメッシュは Play の走るメッシュに置き換え
			runnerMeshes[i] = null
			const hp = r.m.pid !== null && online(r.m.pid) ? r.m.pid : null
			runners.push({ ref: r, m: r.m, pid: hp, speed: abilEffM(r.m, "speed"), base: i, steal: !!(r.m.pid && stealIntent[r.m.pid]), name: r.m.nja })
		}
		// ベンチで待っている人も中継カメラで見られる
		const cams = humans(teams[bk()])
			.filter(function (m) {
				return benchWaiting(m)
			})
			.map(function (m) {
				return m.pid
			})
		// 打った瞬間、打席の打者そのものが走る（人間は本人、NPC は打席のメッシュを消して走るメッシュ1体だけにする）
		hideNpcBatter()
		const bpid = cur.pid !== null && online(cur.pid) ? cur.pid : null
		return { fielders: fielders, runners: runners, batter: { ref: { m: cur }, m: cur, pid: bpid, speed: abilEffM(cur, "speed"), name: cur.nja }, outs: outs, cams: cams }
	}
	// プレーの結果を試合に反映（アウト・得点・塁・成績）
	function applyPlay(s, res, bm, pp) {
		const P = res.play
		const bst = bm.pid ? stat(bm.pid) : null
		const pst = bm.pid ? Profile.stats(bm.pid) : null
		const hit = ["single", "double", "triple", "hr"].indexOf(res.kind) !== -1
		if (bst && !P.sacFly) {
			bst.ab++
			pst.ab++
		}
		outs += P.outs
		if (pp && memberOf(pp)) stat(pp).outs += P.outs
		for (let i = 0; i < P.outBy.length; i++) {
			const o = P.outBy[i]
			if (!memberOf(o.pid)) continue
			if (o.pid !== pp) stat(o.pid).outs += o.outs
			if (o.fine) {
				stat(o.pid).fine++
				Profile.stats(o.pid).fine++
			}
		}
		if (bm.pid) Profile.onAttempt(bm.pid, hit)
		if (hit && bst) {
			bst.h++
			pst.h++
			if (res.kind === "hr") {
				bst.hr++
				pst.hr++
			}
			if (res.distM && res.distM > pst.best) pst.best = res.distM
		}
		bases = [P.bases[0] || null, P.bases[1] || null, P.bases[2] || null]
		for (let i = 0; i < P.scorers.length; i++) scored(P.scorers[i])
		const runs = P.runs
		if (bst && !P.dp) {
			bst.rbi += runs
			pst.rbi += runs
		}
		if (P.sacFly)
			tellAll("middleTextLower", function (p) {
				return L(p, "タッチアップ！ 犠牲フライ", "Tag up! Sacrifice fly")
			}, 1500)
		addRuns(runs)
		if (hit && bm.pid) {
			const C = CFG.SOUNDS.CHEER
			U.call("playSound", [bm.pid, C[0], C[1] * 0.6, C[2]])
		}
		endPA(MC.PA_GAP_MS)
	}

	// ---------------- 人間の守備 ----------------
	// Batting.judgeLanding 用：野手ごとの補正（モードBの人間は自動判定しない）
	function fielderMod(i) {
		if (!active() || !teams) return { skip: false, mult: 1 }
		const f = CFG.FIELDERS[i]
		const m = memberAt(teams[fk()], f.pos)
		if (!m) return { skip: false, mult: 1 }
		if (m.pid !== null && online(m.pid)) {
			// 走力 × 守備力 × 肩力（道具・特殊能力込み）
			const mult = (Profile.abilEff(m.pid, "speed") / 7.1) * Profile.abilEff(m.pid, "defense") * Profile.abilEff(m.pid, "arm")
			if (m.pos !== "P" && Profile.get(m.pid).fmode === "B") return { skip: true, mult: mult, pid: m.pid, mode: "B" }
			return { skip: false, mult: mult, pid: m.pid, mode: "A" }
		}
		return { skip: false, mult: 0.8 + 0.1 * m.skill }
	}
	// 得点圏に走者がいるか（チャンス◎）
	function chance() {
		return !!(active() && bases && (bases[1] || bases[2]))
	}
	// 打者 pid が「威圧感」持ちの投手と対戦中か
	function intimidated(pid) {
		if (!active() || !teams || !cur || cur.pid !== pid) return false
		const pm = memberAt(teams[fk()], "P")
		return !!(pm && pm.pid && Profile.hasSkill(pm.pid, "intim"))
	}
	// スタミナ回復ドリンク：登板中の投手なら全回復
	function restoreStamina(pid) {
		if (!active() || !teams) return false
		const pm = memberAt(teams[fk()], "P")
		if (!pm || pm.pid !== pid) return false
		pm.stamina = stMax(pm)
		pm.warned = false
		return true
	}
	function modeBFielders() {
		const F = teams[fk()]
		return humans(F)
			.filter(function (m) {
				return m.pos !== "P" && online(m.pid) && Profile.get(m.pid).fmode === "B"
			})
			.map(function (m) {
				return m.pid
			})
	}
	function playSoundTo(pid, s) {
		U.call("playSound", [pid, s[0], s[1], s[2]])
	}
	// 着地時：人間の守備が関わるなら結果を保留（null を返す）
	function filterLanding(s, p, t, r) {
		if (!active() || s.paId !== paSeq || !r) return r
		if (r.kind === "out") {
			const md = r.fi >= 0 ? fielderMod(r.fi) : null
			if (md && md.pid) r.by = md.pid
			return r
		}
		if (r.kind === "foul") return r
		// モードA：あと少しで届かなかった打球 → ファインプレーチャンス
		if (r.fi >= 0) {
			const md = fielderMod(r.fi)
			const lim = r.ground ? MC.FINE_MARGIN_GROUND : MC.FINE_MARGIN_FLY
			if (md.pid && md.mode === "A" && r.margin <= lim) {
				pending = { type: "fine", s: s, res: r, pid: md.pid, fi: r.fi, until: t + MC.FINE_WINDOW_MS }
				s.hold = true
				U.flash(md.pid, "middleTextUpper", L(md.pid, "🧤 ファインプレーチャンス！ 今すぐクリック！", "🧤 Fine play chance! CLICK NOW!"), MC.FINE_WINDOW_MS)
				playSoundTo(md.pid, CFG.SOUNDS.UI)
				return null
			}
		}
		// モードB：人間が自分で捕りに行く
		const bs = modeBFielders()
		if (bs.length > 0) {
			pending = { type: "chase", s: s, res: r, pids: bs, until: t + MC.HOLD_MAX_MS, landAt: t, fielded: null }
			s.hold = true
			return null
		}
		return r
	}
	function near(pid, p) {
		const q = U.call("getPosition", [pid], null)
		if (!q) return false
		const dx = q[0] - p[0],
			dz = q[2] - p[2]
		const dy = p[1] - q[1]
		return dx * dx + dz * dz <= MC.PICKUP_R * MC.PICKUP_R && dy >= -0.6 && dy <= MC.PICKUP_H
	}
	// 打球の毎tick：モードBの人間が捕ったか
	function flightCheck(s, p, t) {
		if (!active() || s.paId !== paSeq) return null
		if (!s.landed) {
			const bs = modeBFielders()
			for (let i = 0; i < bs.length; i++) {
				if (!near(bs[i], p)) continue
				const pid = bs[i]
				const pol = Field.polarOf(p)
				const st = U.call("getPosition", [pid], p)
				const m = memberOf(pid)
				const ran = U.dist(st, fielderSpot(m.pos)) > 12
				playSoundTo(pid, CFG.SOUNDS.CATCH)
				if (ran) {
					stat(pid).fine++
					Profile.stats(pid).fine++
				}
				return { kind: "out", label: ran ? L(s.pid, "ダイビングキャッチ！ アウト", "Diving catch! Out") : L(s.pid, "ナイスキャッチ！ アウト", "Nice catch! Out"), fly: true, by: pid, fine: ran, distM: Math.round(pol.r) }
			}
			return null
		}
		if (pending && pending.type === "chase" && pending.s === s && !pending.fielded) {
			for (let i = 0; i < pending.pids.length; i++) {
				const pid = pending.pids[i]
				if (!near(pid, p)) continue
				pending.fielded = { pid: pid, at: t }
				playSoundTo(pid, CFG.SOUNDS.CATCH)
				const pol = Field.polarOf(p)
				if (pending.res.ground && pol.r < 45) {
					pending.throwBy = pid
					pending.autoAt = t + MC.AUTO_THROW_MS
					U.flash(pid, "middleTextUpper", L(pid, "捕球！ クリックで一塁へ送球！", "Fielded! Click to throw to first!"), MC.AUTO_THROW_MS)
				} else {
					let res = pending.res
					if (t - pending.landAt < 1500 && (res.kind === "double" || res.kind === "triple")) res = { kind: "single", label: L(s.pid, "素早い返球！ シングルヒット止まり", "Quick return! Held to a single"), bases: 1, distM: res.distM }
					finishPending(res)
				}
				break
			}
		}
		return null
	}
	function finishPending(res) {
		const pd = pending
		if (!pd) return
		pending = null
		Batting.finishFor(pd.s, res)
	}
	function doThrow(pid) {
		const pd = pending
		if (!pd || pd.throwBy !== pid) return
		const q = U.call("getPosition", [pid], null) || fielderSpot("SS")
		const b1 = Field.basePos(0)
		const throwT = U.dist([q[0], 0, q[2]], [b1[0], 0, b1[2]]) / MC.THROW_SPEED + 0.25
		const elapsed = (now() - pd.s.launchAt) / 1000 + throwT
		const runner = cur ? CFG.FIELD.BASE_DIST / abilEffM(cur, "speed") + 0.7 : 4.5
		const S = CFG.SOUNDS.CATCH
		U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: b1, maxHearDist: 60, refDistance: 8 }])
		if (elapsed < runner) {
			const close = runner - elapsed < 0.35
			if (close) {
				stat(pid).fine++
				Profile.stats(pid).fine++
			}
			finishPending({ kind: "out", label: L(pd.s.pid, close ? "間一髪！ 送球アウト" : "ナイス送球！ アウト", close ? "Bang-bang play! Out" : "Nice throw! Out"), ground: true, by: pid, fine: close, distM: pd.res.distM })
		} else finishPending({ kind: "single", label: L(pd.s.pid, "内野安打！ セーフ", "Infield single! Safe"), bases: 1, distM: pd.res.distM })
	}
	function onFielderClick(pid) {
		const pd = pending
		if (!pd) return
		if (pd.type === "fine" && pd.pid === pid) {
			stat(pid).fine++
			Profile.stats(pid).fine++
			const f = CFG.FIELDERS[pd.fi]
			playSoundTo(pid, CFG.SOUNDS.CATCH)
			const C = CFG.SOUNDS.CHEER
			U.call("broadcastSound", [C[0], C[1], C[2]])
			finishPending({ kind: "out", fine: true, by: pid, fly: !pd.res.ground, ground: pd.res.ground, label: L(pd.s.pid, f.name + "のファインプレー！ アウト", "Fine play by the " + f.en + "! Out"), distM: pd.res.distM })
		} else if (pd.type === "chase" && pd.throwBy === pid) doThrow(pid)
	}

	// ---------------- 走者の操作 ----------------
	function setSteal(pid, on) {
		const i = (function () {
			for (let k = 0; k < 3; k++) if (bases[k] && bases[k].m.pid === pid) return k
			return -1
		})()
		if (i === -1) return
		if (on && (i === 2 || bases[i + 1])) {
			U.flash(pid, "middleTextLower", L(pid, "次の塁が空いていないので盗塁できません", "The next base is occupied"), 1300)
			return
		}
		stealIntent[pid] = !!on
		U.flash(pid, "middleTextLower", on ? L(pid, "🏃 次の投球で盗塁します！", "🏃 You'll steal on the next pitch!") : L(pid, "🛑 盗塁しません（自動で走塁）", "🛑 Staying put (auto running)"), 1500)
		UI.refreshHud(pid)
	}

	// ---------------- 試合終了・報酬 ----------------
	function endGame(reason) {
		if (state !== "playing") return
		state = "ending"
		const r = score.red,
			b = score.blue
		const win = r > b ? "red" : b > r ? "blue" : null
		const why = function (p) {
			if (reason === "abandon") return L(p, "（参加者がいなくなったため終了）", " (everyone left)")
			if (reason === "cold") return L(p, "（コールドゲーム）", " (mercy rule)")
			if (reason === "walkoff") return L(p, "（サヨナラ！）", " (walk-off!)")
			if (reason === "draw") return L(p, "（延長7回 引き分け）", " (tie after 7)")
			return ""
		}
		msgAll(function (p) {
			return "🏁 " + L(p, "試合終了！ 赤 ", "Game over! Red ") + r + " - " + b + L(p, " 青  ", " Blue  ") + (win ? tname(win, p) + L(p, "チームの勝利！", " wins!") : L(p, "引き分け", "Draw")) + why(p)
		}, "#ffd84a")
		msgAll(function (p) {
			return L(p, "スコア  赤: ", "Line  Red: ") + line.red.join(" ") + L(p, "  / 青: ", "  / Blue: ") + line.blue.join(" ")
		}, "#dddddd")
		flashAll("middleTextUpper", function (p) {
			return L(p, "試合終了 ", "Game over ") + r + " - " + b + (win ? "  " + tname(win, p) + L(p, "の勝ち", " wins") : L(p, "  引き分け", "  Draw"))
		}, 4000)
		if (reason !== "abandon") {
			for (const pid in part) {
				if (!online(pid) || !memberOf(pid)) continue
				giveReward(pid, part[pid], win)
			}
			const F = CFG.SOUNDS.FANFARE
			U.call("broadcastSound", [F[0], F[1], F[2]])
		}
		cleanup()
	}
	function giveReward(pid, team, win) {
		const R = MC.REWARD
		const res = win === null ? "DRAW" : win === team ? "WIN" : "LOSS"
		const st = stat(pid)
		let xp = R[res][0],
			coin = R[res][1]
		const add = function (n, k) {
			xp += n * R[k][0]
			coin += n * R[k][1]
		}
		add(st.h, "H")
		add(st.hr, "HR")
		add(st.rbi, "RBI")
		add(st.r, "R")
		add(st.pk, "K")
		add(st.sb, "SB")
		add(st.fine, "FINE")
		add(st.outs, "OUT")
		const mult = Profile.condMult(pid, "REWARD_MULT")
		xp = Math.round(xp * mult)
		coin = Math.round(coin * mult)
		const ap = MC.AP[res] + (st.hr >= 2 ? 1 : 0) + (st.fine >= 2 ? 1 : 0)
		const ps = Profile.stats(pid)
		ps.games++
		if (res === "WIN") ps.w++
		else if (res === "LOSS") ps.l++
		else ps.d++
		Profile.reward(pid, xp, coin)
		Profile.addAp(pid, ap)
		const head = res === "WIN" ? L(pid, "🏆 勝利！", "🏆 Victory!") : res === "LOSS" ? L(pid, "😢 敗戦…", "😢 Defeat...") : L(pid, "🤝 引き分け", "🤝 Draw")
		U.call("sendMessage", [pid, head + L(pid, "  あなたの成績: ", "  Your game: ") + st.h + "/" + st.ab + L(pid, "安打 ", " H ") + st.hr + L(pid, "本塁打 ", " HR ") + st.rbi + L(pid, "打点 ", " RBI ") + st.r + L(pid, "得点 ", " R ") + st.sb + L(pid, "盗塁 ", " SB ") + st.pk + L(pid, "奪三振 ", " K ") + st.fine + L(pid, "ファインプレー", " fine plays"), { color: "#ffffff" }])
		U.call("sendMessage", [pid, "💰 +" + coin + L(pid, "コイン  ", " coins  ") + "⭐ +" + xp + "XP  🔷 +" + ap + L(pid, "能力ポイント（[B]→能力で割り振り）", " ability points ([B] → Abilities)") + "  x" + U.round1(mult), { color: "#7cff6b" }])
	}
	function cleanup() {
		sign = null
		if (signMarker !== null) U.call("deleteEntity", [signMarker])
		signMarker = null
		Play.abortAll()
		Field.showCatcher(true)
		Pitching.abort()
		const h = Pitching.human()
		if (h !== null) {
			Pitching.clearHuman()
			Game.restoreMove(h)
		}
		const bp = Batting.batter()
		if (bp !== null) Batting.exit(bp)
		pending = null
		clearMeshes()
		const ids = []
		if (teams) for (const k in teams) humans(teams[k]).forEach(function (m) {
			ids.push(m.pid)
		})
		teams = null
		cur = null
		bases = [null, null, null]
		runnerPids = {}
		stealIntent = {}
		changing = false
		state = "idle"
		for (let i = 0; i < ids.length; i++) {
			if (!online(ids[i])) continue
			Game.restoreMove(ids[i])
			if (!Minigames.activeOf(ids[i])) {
				UI.setRole(ids[i], "none")
				Game.teleportLobby(ids[i])
			}
			Profile.save(ids[i])
		}
		Field.setLamps(0, 0, 0)
		UI.refreshAllHud()
	}

	// ---------------- tick ----------------
	// ---------------- ベンチ（攻撃中で出番待ちの人間はダグアウトから出られない） ----------------
	let onDeckPid = null
	let benchAt = 0
	let codeAt = 0
	const benchCd = {} // pid -> Code Block メニューを開いた時刻
	function benchWaiting(m) {
		return !!(m && m.pid !== null && online(m.pid) && m.team === bk() && cur !== m && onBase(m) === -1 && m.pid !== onDeckPid && !Minigames.activeOf(m.pid) && UI.role(m.pid) === "team")
	}
	function tickBench(t) {
		if (t - codeAt > 5000) {
			codeAt = t
			Field.ensureCodeBlocks()
		}
		const B = teams[bk()]
		const side = sideOf(B.key)
		const hb = humans(B)
		for (let i = 0; i < hb.length; i++) {
			const m = hb[i]
			if (!benchWaiting(m)) continue
			const pos = U.call("getPosition", [m.pid], null)
			if (!pos) continue
			if (!Field.inDugout(side, pos)) {
				Game.tp(m.pid, Field.bench(side))
				U.flash(m.pid, "middleTextLower", L(m.pid, "⚾ 攻撃中はベンチで待機！ ベンチ奥の Code Block でミニゲームへ", "⚾ Stay in the dugout while batting! Use the Code Block at the back for minigames"), 2000)
				continue
			}
			// Code Block のすぐ横に立ってもメニューを開く（クリックが拾えない環境の予備）
			const c = Field.codeBlockPos(side)
			if (U.dist(pos, [c[0] + 0.5, c[1], c[2] + 0.5]) < 1.3 && t - (benchCd[m.pid] || 0) > 6000) openBenchMenu(m.pid)
		}
	}
	// Code Block をクリック/接近 → ミニゲーム選択
	function openBenchMenu(pid) {
		benchCd[pid] = now()
		UI.openBenchMenu(pid)
	}
	function onBenchClick(pid) {
		const m = memberOf(pid)
		if (!active() || !benchWaiting(m)) return false
		const ti = U.call("getPlayerTargetInfo", [pid], null)
		const c = Field.codeBlockPos(sideOf(m.team))
		if (!ti || !ti.position || Math.abs(ti.position[0] - c[0]) > 0.5 || Math.abs(ti.position[1] - c[1]) > 0.5 || Math.abs(ti.position[2] - c[2]) > 0.5) return false
		openBenchMenu(pid)
		return true
	}
	function tick(t) {
		if (state === "countdown") tickCountdown(t)
		if (state !== "playing") return
		if (pending) {
			if (pending.type === "fine" && t > pending.until) finishPending(pending.res)
			else if (pending && pending.type === "chase") {
				if (pending.throwBy && t >= pending.autoAt) doThrow(pending.throwBy)
				else if (!pending.fielded && t > pending.until) finishPending(pending.res)
			}
		}
		if (!cur && !pending && !changing && t >= nextAt) nextBatter()
		if (t - benchAt > 400) {
			benchAt = t
			tickBench(t)
		}
		// 守備モードB の人間が勝手に場外へ行かないよう、マウンド上の人間投手は Pitching が固定
		if (t - hudAt > 2000) {
			hudAt = t
			UI.refreshAllHud()
		}
	}

	// ---------------- 表示 ----------------
	function getCount() {
		return { b: balls, s: strikes, o: outs, inning: inning, top: top, bases: bases.map(Boolean), score: { red: score.red, blue: score.blue }, battingTeam: bk() }
	}
	function updateBoard() {
		Game.updateBoard()
	}
	function gauge(r) {
		const n = Math.round(U.clamp(r, 0, 1) * 10)
		let s = ""
		for (let i = 0; i < 10; i++) s += i < n ? "█" : "░"
		return s
	}
	function abilStr(m, keys, pid) {
		return keys
			.map(function (k) {
				return Profile.abilName(k, pid) + Profile.rankOf(m.pid ? Profile.totalVal(m.pid, k) : abilLv(m, k) * 10 + 30)
			})
			.join(" ")
	}
	// HUD（RightInfoText）用の行
	function hudLines(pid) {
		const out = []
		if (state === "countdown") {
			const sec = Math.max(0, Math.ceil((cdEnd - now()) / 1000))
			out.push({ str: L(pid, "⏱ 試合開始まで ", "⏱ Match in ") + sec + L(pid, "秒  赤", "s  Red ") + waiting.red.length + L(pid, "人 / 青", " / Blue ") + waiting.blue.length + L(pid, "人", "") + "\n", style: { color: "#ffd84a", fontWeight: "bold" } })
			const tm = teamOf(pid)
			if (tm) out.push({ str: L(pid, "エントリー: ", "Entry: ") + tname(tm, pid) + L(pid, "  希望: ", "  Pos: ") + posName(Profile.get(pid).pos, pid) + "\n", style: { color: tm === "red" ? "#ff7b7b" : "#7bb8ff" } })
			return out
		}
		if (!active() && state !== "ending") return out
		if (!teams) return out
		const tb = inning > MC.INNINGS ? L(pid, " TB", " TB") : ""
		out.push({ str: inning + L(pid, top ? "回オモテ" : "回ウラ", top ? " TOP" : " BOT") + tb + "   " + L(pid, "赤 ", "RED ") + score.red + "  -  " + score.blue + L(pid, " 青", " BLU") + "\n", style: { color: "#ffffff", fontWeight: "bold" } })
		const bb = getCount().bases
		out.push({ str: "    " + (bb[1] ? "◆" : "◇") + "\n  " + (bb[2] ? "◆" : "◇") + "   " + (bb[0] ? "◆" : "◇") + "    O " + "●●".slice(0, Math.min(outs, 2)) + "○○".slice(0, 2 - Math.min(outs, 2)) + "\n", style: { color: "#ffe066" } })
		const pm = memberAt(teams[fk()], "P")
		const ratio = pm.stamina / stMax(pm)
		out.push({ str: "P " + mname(pm, pid) + "  " + L(pid, "スタミナ ", "STA ") + gauge(ratio) + " " + Math.round(ratio * 100) + "%\n", style: { color: ratio < MC.STAMINA_LOW ? "#ff7b5b" : "#9fe0ff" } })
		out.push({ str: "   " + abilStr(pm, ["velo", "control", "stamina"], pid) + "\n", style: { color: "#bbbbbb" } })
		if (cur) {
			const B = teams[bk()]
			out.push({ str: (B.lineup.indexOf(cur) + 1) + " " + mname(cur, pid) + " (" + posName(cur.pos, pid) + ")\n", style: { color: "#ffffff" } })
			out.push({ str: "   " + abilStr(cur, ["contact", "power", "speed"], pid) + "\n", style: { color: "#bbbbbb" } })
		}
		const m = memberOf(pid)
		if (m) {
			const T = teams[m.team]
			const st = stat(pid)
			const k = T.lineup.indexOf(m)
			const away = k === -1 ? -1 : (k - T.idx + T.lineup.length) % T.lineup.length
			out.push({ str: tname(m.team, pid) + " " + posName(m.pos, pid) + L(pid, "  打順", "  #") + (k + 1) + (m.team === bk() && away >= 0 ? (away === 0 ? L(pid, "（打席）", " (at bat)") : L(pid, "（あと", " (") + away + L(pid, "人）", " to go)")) : "") + "\n", style: { color: m.team === "red" ? "#ff7b7b" : "#7bb8ff" } })
			out.push({ str: st.h + "/" + st.ab + L(pid, "安打 ", " H ") + st.hr + "HR " + st.rbi + L(pid, "打点 ", " RBI ") + st.sb + L(pid, "盗塁 ", " SB ") + st.pk + "K " + st.fine + L(pid, "好守", " FP") + "\n", style: { color: "#dddddd" } })
			if (onBase(m) !== -1) out.push({ str: (stealIntent[pid] ? L(pid, "🏃 次の投球で盗塁", "🏃 Stealing next pitch") : L(pid, "[G]盗塁する [V]しない", "[G] steal  [V] stay")) + "\n", style: { color: "#ffd84a" } })
		}
		return out
	}

	return {
		active: active,
		state: function () {
			return state
		},
		enterArea: enterArea,
		leave: leave,
		onLeave: onLeave,
		memberOf: memberOf,
		teamOf: teamOf,
		isWaiting: isWaiting,
		batterPid: function () {
			return cur && cur.pid !== null && online(cur.pid) && Batting.batter() === cur.pid ? cur.pid : null
		},
		atBat: function () {
			return active() && cur !== null && !pending && !changing
		},
		paId: function () {
			return paSeq
		},
		getCount: getCount,
		pitchMods: pitchMods,
		adjustPitch: adjustPitch,
		cpuPitchDef: cpuPitchDef,
		signTarget: signTarget,
		signButton: signButton,
		catcherHuman: catcherHuman,
		ensureSign: function () {
			if (active() && !sign) ensureSign()
		},
		cpuStrikeRate: cpuStrikeRate,
		onRelease: onRelease,
		onPitchResult: onPitchResult,
		onBattedResult: onBattedResult,
		fielderMod: fielderMod,
		playSetup: playSetup,
		onBenchClick: onBenchClick,
		inBench: function (pid) {
			return active() && benchWaiting(memberOf(pid))
		},
		chance: chance,
		intimidated: intimidated,
		restoreStamina: restoreStamina,
		filterLanding: filterLanding,
		flightCheck: flightCheck,
		onFielderClick: onFielderClick,
		setSteal: setSteal,
		hudLines: hudLines,
		tick: tick,
		canMinigame: function (pid) {
			const m = memberOf(pid)
			if (!m) return true
			if (!active()) return true
			return m.team === bk() && cur !== m && onBase(m) === -1
		},
		knownMeshIds: function () {
			const out = fielderMeshes.slice()
			if (signMarker !== null) out.push(signMarker)
			for (let i = 0; i < 3; i++) if (runnerMeshes[i] !== null) out.push(runnerMeshes[i])
			if (batterMesh !== null) out.push(batterMesh)
			return out
		},
		// テスト・デバッグ用
		_debug: function () {
			return { teams: teams, inning: inning, top: top, outs: outs, bases: bases, score: score, cur: cur, pending: pending, mstats: mstats, line: line, changing: changing }
		},
		_set: function (o) {
			if ("inning" in o) inning = o.inning
			if ("top" in o) top = o.top
			if ("outs" in o) outs = o.outs
			if ("score" in o) score = o.score
			if ("bases" in o) bases = o.bases
		},
		_endHalf: function () {
			cur = null
			outs = 3
			endHalf()
		},
		POS: POS,
		posName: posName,
	}
})()

// ===== src/13_bats.js =====
// =====================================================================
// 13_bats.js — バットを持って実際に振る
//  - プレイヤー打者: 打席に入るとホットバーに木のバット（"Wood Club"）を持たせ、
//    クリックで体と腕をひねるスイングアニメーション（animateEntity）。打席を出ると元のアイテムに戻す
//  - NPC打者（試合のNPC・実践投球練習のCPU打者）: Person メッシュの手元にバット（Box メッシュ）を持たせ、
//    スイング時はバットが弧を描いて回る＋腕のアニメーション
// =====================================================================

const Bats = (function () {
	const C = CFG.BATS
	const npcs = {} // key -> { bat, person, hand:[x,y,z], side, swingAt, until }
	const saved = {} // pid -> 打席に入る前のスロットのアイテム

	// ---------------- 腕・体のアニメーション ----------------
	// side: +1 右打ち / -1 左打ち
	// 右打者は「体の正面がホームベース側」になるよう胴を大きくひねり、
	// 両手を後ろ肩（捕手側）の高さにそろえてバットを立てて構える。
	// 回転 y は +で右回り（+Z→+X）。tw = 胴のひねり方向（右打者で +）
	function tw(side) {
		return -Field.LX() * side
	}
	function stanceAnim(side) {
		const s = tw(side)
		return {
			animationDurationMs: 300,
			loop: "hold-on-last-frame",
			nodeAnimations: {
				TorsoNode: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [0, 1.15 * s, 0] }] },
				ArmRightMesh: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [-1.35, 0.5 * s, 0.25 * s] }] },
				ArmLeftMesh: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [-1.45, 0.9 * s, 0.75 * s] }] },
			},
		}
	}
	// テイクバック → 腰が回って振り出し → ミート（体の正面が投手側）→ フォロースルー（左肩の上へ）
	function swingAnim(side) {
		const s = tw(side)
		return {
			animationDurationMs: C.SWING_MS + C.FOLLOW_MS, // 前半(SWING_MS)でミートまで振り切る
			loop: false,
			nodeAnimations: {
				TorsoNode: { timeline: [{ timeFraction: 0, rotation: [0, 1.3 * s, 0] }, { timeFraction: 0.3, rotation: [0, 0.2 * s, 0] }, { timeFraction: 0.5, rotation: [0, -0.9 * s, 0] }, { timeFraction: 1, rotation: [0, -1.1 * s, 0] }] },
				ArmRightMesh: { timeline: [{ timeFraction: 0, rotation: [-1.35, 0.5 * s, 0.25 * s] }, { timeFraction: 0.3, rotation: [-1.5, 0, 0] }, { timeFraction: 0.5, rotation: [-1.7, -0.5 * s, -0.6 * s] }, { timeFraction: 1, rotation: [-2.4, -0.6 * s, -0.8 * s] }] },
				ArmLeftMesh: { timeline: [{ timeFraction: 0, rotation: [-1.45, 0.9 * s, 0.75 * s] }, { timeFraction: 0.3, rotation: [-1.5, 0.2 * s, 0.1 * s] }, { timeFraction: 0.5, rotation: [-1.6, -0.4 * s, -0.4 * s] }, { timeFraction: 1, rotation: [-2.3, -0.5 * s, -0.6 * s] }] },
			},
		}
	}
	function animate(eId, anim) {
		U.call("animateEntity", [eId, anim, 0, 1])
	}

	// ---------------- プレイヤー ----------------
	function givePlayer(pid, side) {
		if (!(pid in saved)) saved[pid] = U.call("getItemSlot", [pid, C.SLOT], null)
		U.call("setItemSlot", [pid, C.SLOT, Profile.batItem(pid), null, {}, true]) // 装備中の専用バット
		U.call("setSelectedInventorySlotI", [pid, C.SLOT])
		animate(pid, stanceAnim(side || 1))
	}
	function takePlayer(pid) {
		if (!(pid in saved)) return
		const it = saved[pid]
		delete saved[pid]
		if (it && it.name) U.call("setItemSlot", [pid, C.SLOT, it.name, it.amount === undefined ? null : it.amount, it.attributes || {}, true])
		else U.call("setItemSlot", [pid, C.SLOT, "Air", null, {}, true])
		animate(pid, null)
	}
	function swingPlayer(pid, side) {
		animate(pid, swingAnim(side || 1))
		U.after(C.SWING_MS + C.FOLLOW_MS + 200, function () {
			if (pid in saved) animate(pid, stanceAnim(side || 1))
		})
	}

	// ---------------- NPC（Person メッシュ＋バットの Box メッシュ） ----------------
	// stand: 打者の足元（ホームベース横）、side: +1 = 右打者（+X側に立ってホーム(-X方向)を向く）
	function attachNpc(key, personId, stand, side) {
		detach(key)
		const s = side || 1
		const hand = [stand[0] - Field.LX() * 0.08 * s, stand[1] + 1.3, stand[2] - 0.28] // 後ろ肩（捕手側）の手元
		const bat = U.call(
			"attemptCreateMeshEntity",
			["Box", { width: C.WIDTH, height: C.WIDTH, depth: C.LEN, diffuseColor: C.COLOR, emissiveColor: C.EMISSIVE, meshOffset: [0, 0, 0], hideDist: 90 }, ""],
			null,
		)
		const n = { bat: bat === undefined ? null : bat, person: personId, hand: hand, side: s, swingAt: 0, until: 0 }
		npcs[key] = n
		if (personId !== null && personId !== undefined) animate(personId, stanceAnim(s))
		pose(n, 0)
	}
	function detach(key) {
		const n = npcs[key]
		if (!n) return
		delete npcs[key]
		if (n.bat !== null) U.call("deleteEntity", [n.bat])
	}
	// 構え(f=0) → 振り出し → ミート(f≈0.55, バットが前を向く) → フォロースルー(f=1)
	function batDir(f, side) {
		// yaw: π(捕手側) → 3π/2(ホームベース側) → 2π(投手側) → 5π/2(三塁側)
		const yaw = Math.PI + 0.25 + f * (1.5 * Math.PI)
		let tilt
		if (f <= 0) tilt = 0.95
		else if (f < 0.55) tilt = 0.95 - (f / 0.55) * 0.9
		else tilt = 0.05 + ((f - 0.55) / 0.45) * 0.75
		const ct = Math.cos(tilt)
		return [Field.LX() * side * ct * Math.sin(yaw), Math.sin(tilt), ct * Math.cos(yaw)]
	}
	function pose(n, f) {
		if (n.bat === null) return
		const d = batDir(f, n.side)
		const h = C.LEN / 2 + 0.05
		const c = [n.hand[0] + d[0] * h, n.hand[1] + d[1] * h + CFG.MESH_Y_OFFSET, n.hand[2] + d[2] * h]
		U.call("setPosition", [n.bat, c[0], c[1], c[2]])
		U.call("setEntityRotation", [n.bat, -Math.asin(U.clamp(d[1], -1, 1)), Math.atan2(d[0], d[2]), 0])
	}
	function swingNpc(key) {
		const n = npcs[key]
		if (!n) return
		const t = U.now()
		n.swingAt = t
		n.until = t + C.SWING_MS
		if (n.person !== null && n.person !== undefined) {
			animate(n.person, swingAnim(n.side))
			U.after(C.SWING_MS + C.FOLLOW_MS + 300, function () {
				if (npcs[key] === n) animate(n.person, stanceAnim(n.side))
			})
		}
	}

	function tick(t) {
		for (const k in npcs) {
			const n = npcs[k]
			if (!n.swingAt) continue
			const f = (t - n.swingAt) / C.SWING_MS
			if (f >= 1) {
				pose(n, 1)
				// フォロースルーで少し止めてから構えに戻る
				if (t - n.swingAt >= C.SWING_MS + C.FOLLOW_MS + 300) {
					n.swingAt = 0
					pose(n, 0)
				}
			} else pose(n, U.clamp(f, 0, 1))
		}
	}

	return {
		givePlayer: givePlayer,
		takePlayer: takePlayer,
		swingPlayer: swingPlayer,
		attachNpc: attachNpc,
		detach: detach,
		swingNpc: swingNpc,
		tick: tick,
		knownMeshIds: function () {
			const out = []
			for (const k in npcs) if (npcs[k].bat !== null) out.push(npcs[k].bat)
			return out
		},
	}
})()

// ===== src/14_play.js =====
// =====================================================================
// 14_play.js — 打った後のプレーを本物の野球のように動かす（野球盤方式ではない）
//  - 打球の軌道（重力・空気抵抗・バウンド・転がり・フェンス跳ね返り）を最初に数値計算して path に持つ
//  - 野手は一人一人が自律的に動く:
//      追う野手 = 打球に最も早く追いつける野手（落下点/捕球点へ走る）
//      他の野手 = ベースカバー（一塁/二塁/三塁/本塁）・外野はバックアップ
//    捕球したら、アウトにできる走者（先の塁を優先）へ送球。間に合わなければ次の塁へ返球して止める
//  - 走者も一人一人が自律的に走る: 打者走者は一塁へ、押し出される走者は次の塁へ、
//    塁に着くたびに「守備がボールを次の塁へ送るのにかかる時間」と自分の足を比べて次の塁を狙う
//    フライが捕られたら帰塁（タッチアップ）→ 間に合いそうなら進塁（犠牲フライ）
//  - 結果は Batting.finishFor(s, res) → Game/Match へ。res.play に アウト数・得点・塁の状況
//  ※ ホームラン・ファウルは従来どおり Batting が処理（Play は始まらない）
// =====================================================================

const Play = (function () {
	const PC = CFG.PLAY
	let cur = null // 進行中のプレー
	let tmpMeshes = [] // このプレーのために作った一時メッシュ

	// ---------------- 座標 ----------------
	// 塁の位置（0=本塁 1=一塁 2=二塁 3=三塁 4=本塁）
	function basePt(k) {
		k = Math.round(k)
		if (k <= 0 || k >= 4) return Field.home()
		return Field.basePos(k - 1)
	}
	function dist2(a, b) {
		const dx = a[0] - b[0],
			dz = a[2] - b[2]
		return Math.sqrt(dx * dx + dz * dz)
	}
	function runnerPos(prog) {
		const k = Math.max(0, Math.min(3, Math.floor(prog)))
		const f = U.clamp(prog - k, 0, 1)
		const a = basePt(k),
			b = basePt(k + 1)
		return [a[0] + (b[0] - a[0]) * f, Field.groundTop(), a[2] + (b[2] - a[2]) * f]
	}

	// ---------------- 打球の軌道を先に計算 ----------------
	function simulate(p0, v0) {
		const C = CFG.BAT
		const dt = PC.SIM_DT
		const gt = Field.groundTop()
		const r = CFG.BALL.SIZE / 2
		const p = p0.slice(),
			v = v0.slice()
		const out = []
		let air = true
		let firstLand = -1
		let foul = false
		let hr = false
		let dead = false
		let passed = false
		const n = Math.round(PC.SIM_S / dt)
		for (let i = 0; i < n; i++) {
			out.push({ p: p.slice(), air: air })
			if (dead) continue
			Batting.stepPhysics(v, dt)
			p[0] += v[0] * dt
			p[1] += v[1] * dt
			p[2] += v[2] * dt
			const pol = Field.polarOf(p)
			// フェンス
			if (!passed && Math.abs(pol.th) <= 45.4 && pol.r >= Field.fenceDist(pol.th) - 0.3) {
				if (p[1] > Field.fenceTopY() + 0.1) {
					if (air) hr = true
					passed = true
				} else {
					v[0] *= -0.3
					v[2] *= -0.3
					const back = out[out.length - 1].p
					p[0] = back[0]
					p[2] = back[2]
				}
			}
			if (hr) break
			// バックネットより後ろ・場外
			if (p[2] < Field.home()[2] + CFG.FIELD.BACKSTOP_Z || p[1] < gt - 6) {
				dead = true
				if (firstLand === -1) foul = true
				continue
			}
			// 地面
			if (p[1] <= gt + r) {
				p[1] = gt + r
				if (air) {
					air = false
					firstLand = out.length
					if (Math.abs(pol.th) > 45) {
						foul = true
						dead = true
					}
				}
				if (Math.abs(v[1]) > 1.2) {
					v[1] = Math.abs(v[1]) * C.BOUNCE
					v[0] *= C.ROLL_FRICTION
					v[2] *= C.ROLL_FRICTION
				} else {
					// 転がり（芝の摩擦で減速）
					v[1] = 0
					const sp = Math.sqrt(v[0] * v[0] + v[2] * v[2])
					const ns = Math.max(0, sp - PC.ROLL_DECEL * dt)
					if (sp > 0) {
						v[0] *= ns / sp
						v[2] *= ns / sp
					}
				}
			}
		}
		return { pts: out, firstLand: firstLand, foul: foul, hr: hr }
	}
	function ballAt(pl, t) {
		const pts = pl.path.pts
		const i = Math.min(pts.length - 1, Math.max(0, Math.floor((t - pl.t0) / 1000 / PC.SIM_DT)))
		return { i: i, p: pts[i].p, air: pts[i].air }
	}

	// ---------------- 開始 ----------------
	// s = Batting の打球状態。始めないときは false（ホームラン・ふつうのファウル・練習中）
	function start(s) {
		if (!PC.ENABLED || cur) return false
		if (!s.match && !Game.batter()) return false
		if (!s.match && Game.isPractice(s.pid)) return false
		const path = simulate(s.rec.pos, s.vel)
		if (path.hr) return false
		const setup = s.match ? Match.playSetup(s) : freeSetup(s)
		if (!setup) return false
		const pl = {
			s: s,
			t0: U.now(),
			path: path,
			fielders: setup.fielders,
			runners: [],
			outsBefore: setup.outs,
			outs: 0,
			outList: [], // {r, t, force}
			scorers: [], // {r, t}
			ball: { state: "loose", holder: null, thr: null, touched: false },
			caught: false, // フライを直接捕った
			firstBy: null, // 最初に触った野手
			throws: 0,
			ended: false,
			endAt: 0,
			killAt: 0,
			lastPlan: 0,
			cams: setup.cams || [],
			distM: 0,
		}
		// 実際の野球の速さに：走力(m/秒)にプロの全力疾走の係数を掛ける（50で約8.2m/秒）
		for (let i = 0; i < pl.fielders.length; i++) pl.fielders[i].speed *= PC.FIELD_SPEED_K
		// 一塁線/三塁線の外に落ちるファウル：捕れるフライだけプレー（ファウルフライ）
		if (path.foul) {
			const ic = bestIntercept(pl, 0, path.firstLand === -1 ? path.pts.length : path.firstLand)
			if (!ic || !path.pts[ic.i].air) return false
			pl.foulPop = true
		}
		// 走者（打者走者 + 塁上の走者）
		pl.runners.push(mkRunner(pl, setup.batter, 0, true))
		for (let i = 0; i < setup.runners.length; i++) pl.runners.push(mkRunner(pl, setup.runners[i], setup.runners[i].base + 1, false))
		markForces(pl)
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.steal) r.prog = r.start + 0.25 // 盗塁でスタートを切っていた
			else if (!r.batter && r.start < 3) {
				r.prog = r.start + PC.LEAD // リードを取っている
				if (r.target === r.start) r.target = r.prog // 打球を見てから判断（すぐ帰塁しない）
			}
		}
		cur = pl
		s.play = pl
		Balls.setPhase(s.rec, "play")
		// 見やすく：光る打球と落下点マーカー
		if (PC.GLOW) pl.glow = mkBox(PC.GLOW_SIZE, PC.GLOW_SIZE, PC.GLOW_SIZE, [255, 230, 60], s.rec.pos)
		if (PC.MARKER && path.firstLand > 0 && path.pts[path.firstLand].air === false) {
			const lp = path.pts[path.firstLand].p
			pl.marker = mkBox(1.4, 0.06, 1.4, [255, 120, 30], [lp[0], Field.groundTop() + 0.04, lp[2]])
		}
		const fl = path.firstLand > 0 ? path.pts[path.firstLand].p : path.pts[path.pts.length - 1].p
		pl.distM = Math.round(Field.polarOf(fl).r * CFG.METERS_PER_BLOCK)
		plan(pl, U.now())
		for (let i = 0; i < pl.cams.length; i++) watchCam(pl.cams[i], s.rec.id)
		return true
	}
	function mkBox(w, h, d, col, pos) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: col, meshOffset: [0, 0, 0], hideDist: 200 }, ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1] + CFG.MESH_Y_OFFSET, pos[2]])
		tmpMeshes.push(id)
		return id
	}
	function mkPerson(pos, name) {
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1], pos[2]])
		tmpMeshes.push(id)
		return id
	}
	// 中継カメラ：打球と本塁が常に画面に入る
	function watchCam(pid, ballId) {
		U.call("setClientOption", [pid, "gameCamera", { mode: "frame", targets: [ballId, Field.home()], viewHeading: 0, viewElevation: 32, padding: 10, closestDistance: 18, furthestDistance: 150, blendInMs: 250 }])
	}
	// フリー打撃：守備は一時的な NPC（中級）
	function freeSetup(s) {
		const fs = CFG.FIELDERS
		const out = []
		const hp = Pitching.human()
		for (let i = 0; i < fs.length; i++) {
			const F = npcFielder(fs[i].pos, spotOf(fs[i].pos), 2, null)
			if (fs[i].pos === "P" && hp) {
				F.pid = hp
				F.mode = "A"
				F.needMesh = false
			}
			out.push(F)
		}
		out.push(npcFielder("C", spotOf("C"), 2, null))
		return {
			fielders: out,
			runners: [],
			batter: { m: null, pid: s && s.pid ? s.pid : null, speed: s && s.pid ? Profile.abilEff(s.pid, "speed") : Profile.eff("speed", 2), name: "" },
			outs: 0,
			cams: [],
		}
	}
	function spotOf(pos) {
		const hm = Field.home()
		if (pos === "C") return [hm[0], hm[1], hm[2] - 1.6]
		if (pos === "P") return Field.pitcherStand()
		const fs = CFG.FIELDERS
		for (let i = 0; i < fs.length; i++) {
			if (fs[i].pos !== pos) continue
			const a = U.deg2rad(fs[i].angle)
			return [hm[0] + Field.LX() * fs[i].dist * Math.sin(a), hm[1], hm[2] + fs[i].dist * Math.cos(a)]
		}
		return hm
	}
	// lv: 旧ランク(0〜7) / mesh: 既存メッシュ（null なら作る）
	function npcFielder(pos, at, lv, mesh) {
		const F = { pos: pos, p: at.slice(), home: at.slice(), speed: Profile.eff("speed", lv), reach: PC.REACH * Profile.eff("defense", lv), arm: PC.THROW_SPEED * Profile.eff("arm", lv), react: PC.REACT_S, pid: null, mode: "npc", mesh: mesh, needMesh: mesh === null || mesh === undefined, name: "" }
		tuneRole(F)
		return F
	}
	// 守備位置ごとのクセ：投手は投げ終わりで反応が遅い・外野は打球判断に時間がかかる
	function tuneRole(F) {
		const R = PC.ROLE[F.pos]
		if (!R) return
		F.react += R.react || 0
		F.reach *= R.reach || 1
	}
	function mkRunner(pl, info, start, isBatter) {
		const r = { aggr: U.rand(0.88, 1.12), runT: 0, m: info.m, ref: info.ref || null, pid: info.pid || null, speed: info.speed * PC.RUN_SPEED_K, start: start, prog: start, target: start, state: "run", batter: isBatter, forced: false, steal: !!info.steal, mesh: null, tagged: false, mustReturn: false, delay: isBatter ? PC.RUN_START_S : 0, name: info.name || "" }
		// 人間の打者走者・NPC走者はメッシュで走らせる（人間の塁上走者は本人を動かす）
		if (!r.pid) r.mesh = mkPerson(runnerPos(start), r.name)
		if (!isBatter && !r.pid && info.mesh) {
			U.call("deleteEntity", [info.mesh]) // 塁上に立っていた NPC 走者メッシュは走るメッシュに置き換え
		}
		return r
	}
	function markForces(pl) {
		const occ = {}
		for (let i = 0; i < pl.runners.length; i++) if (!pl.runners[i].batter) occ[pl.runners[i].start] = pl.runners[i]
		let chain = true
		for (let k = 1; k <= 3; k++) {
			const r = occ[k]
			if (!r) chain = false
			else r.forced = chain
		}
		pl.runners[0].forced = true
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			r.target = r.forced ? r.start + 1 : r.start
		}
	}

	// ---------------- 守備の判断 ----------------
	// 打球に最も早く追いつける野手（from〜to のサンプル）
	function bestIntercept(pl, from, to) {
		const pts = pl.path.pts
		const gt = Field.groundTop()
		const now = (U.now() - pl.t0) / 1000
		let best = null
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			for (let i = from; i < to; i++) {
				const b = pts[i]
				if (b.p[1] - gt > PC.CATCH_H) continue
				const t = i * PC.SIM_DT - now
				if (t < 0 || i * PC.SIM_DT < PC.MIN_FIELD_S) continue
				const d = dist2(F.p, b.p) - F.reach
				if (d <= coverable(F, t)) {
					if (!best || i < best.i) best = { f: F, i: i }
					break
				}
			}
		}
		return best
	}
	// 野手が今から t 秒で走れる距離（反応時間＋加速を考える）
	function coverable(F, t) {
		const A = PC.ACCEL_S
		const run0 = F.started ? F.runT || 0 : 0
		const tau = t - (F.started ? 0 : F.react)
		if (tau <= 0) return 0
		const full = function (x) {
			return x <= A ? (F.speed * x * x) / (2 * A) : F.speed * (x - A / 2)
		}
		return full(run0 + tau) - full(run0)
	}
	// 野手の役割（追う / カバー / バックアップ）を決め直す
	function plan(pl, t) {
		pl.lastPlan = t
		const now = ballAt(pl, t)
		let ic = bestIntercept(pl, now.i, pl.path.pts.length)
		if (!ic) {
			// 誰も途中で追いつけない → 止まった位置に一番近い野手
			const last = pl.path.pts[pl.path.pts.length - 1].p
			let bf = null
			for (let f = 0; f < pl.fielders.length; f++) if (!bf || dist2(pl.fielders[f].p, last) < dist2(bf.p, last)) bf = pl.fielders[f]
			ic = { f: bf, i: pl.path.pts.length - 1 }
		}
		pl.chaser = ic.f
		pl.icIndex = ic.i
		const tp = pl.path.pts[ic.i].p
		const by = {}
		for (let f = 0; f < pl.fielders.length; f++) by[pl.fielders[f].pos] = pl.fielders[f]
		const spray = Field.polarOf(tp).th // + = レフト側
		const cover = {}
		const take = function (k, list) {
			for (let i = 0; i < list.length; i++) {
				const F = by[list[i]]
				if (F && F !== pl.chaser && !F.cover) {
					F.cover = k
					cover[k] = F
					return
				}
			}
		}
		for (let f = 0; f < pl.fielders.length; f++) {
			pl.fielders[f].cover = 0
			pl.fielders[f].relay = false
		}
		// 外野の深い打球：中継に入る内野手（レフト側=遊撃手 / ライト側=二塁手）
		pl.relayBy = null
		const OF = pl.chaser && (pl.chaser.pos === "LF" || pl.chaser.pos === "CF" || pl.chaser.pos === "RF")
		if (OF && Field.polarOf(tp).r > PC.RELAY_MIN) {
			const rl = by[spray >= 0 ? "SS" : "2B"] || by["SS"]
			if (rl && rl !== pl.chaser) {
				rl.relay = true
				rl.cover = -1
				pl.relayBy = rl
			}
		}
		take(4, ["C", "P"])
		take(1, ["1B", "P", "2B"])
		take(2, spray >= 0 ? ["2B", "SS"] : ["SS", "2B"])
		take(3, ["3B", "SS", "P"])
		pl.coverBy = cover
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F === pl.chaser) F.goal = [tp[0], tp[2]]
			else if (F.relay) {
				// 落下点と二塁(三塁寄りなら三塁)を結ぶ線上、外野寄り 45% の位置
				const b2 = basePt(2)
				F.goal = [tp[0] + (b2[0] - tp[0]) * PC.RELAY_POS, tp[2] + (b2[2] - tp[2]) * PC.RELAY_POS]
			} else if (F.cover > 0) {
				const b = basePt(F.cover)
				F.goal = [b[0], b[2]]
			} else if (F.pos === "LF" || F.pos === "CF" || F.pos === "RF") {
				// 外野はバックアップ：落下点の少し後ろへ
				const d = dist2(F.p, tp)
				if (d < 40) {
					const k = Math.max(0, d - 6) / d
					F.goal = [F.p[0] + (tp[0] - F.p[0]) * k, F.p[2] + (tp[2] - F.p[2]) * k]
				} else F.goal = [F.p[0], F.p[2]]
			} else F.goal = [F.p[0], F.p[2]]
		}
	}

	// ---------------- 走者の判断 ----------------
	// 守備がボールを塁 k へ届けるまでの見込み時間
	function defenseTime(pl, k, t) {
		const b = basePt(k)
		const B = pl.ball
		if (B.state === "held") return dist2(B.holder.p, b) / B.holder.arm + PC.RELEASE_S
		if (B.state === "thrown") return Math.max(0, (B.thr.t1 - t) / 1000) + dist2(B.thr.to, b) / PC.THROW_SPEED + PC.RELEASE_S
		const c = pl.chaser
		const tp = pl.path.pts[pl.icIndex].p
		const tBall = Math.max(pl.icIndex * PC.SIM_DT - (t - pl.t0) / 1000, dist2(c.p, tp) / c.speed)
		const pick = pl.path.pts[pl.icIndex].air ? 0 : PC.PICKUP_S + ((PC.ROLE[c.pos] && PC.ROLE[c.pos].pickup) || 0)
		return tBall + pick + dist2(tp, b) / c.arm + PC.RELEASE_S
	}
	function occupiedAhead(pl, r, k) {
		for (let i = 0; i < pl.runners.length; i++) {
			const o = pl.runners[i]
			if (o === r || o.state === "out" || o.state === "scored") continue
			if (o.prog > r.prog && o.target <= k && k < 4) return true
		}
		return false
	}
	// 塁に着いた（または開始時）：次の塁を狙うか
	function decide(pl, r, t) {
		const k = Math.round(r.prog)
		if (r.mustReturn) return
		// 捕られそうなフライの間は塁で待つ（2アウトなら走る）
		if (pl.ball.state === "loose" && pl.path.pts[pl.icIndex].air && !r.batter && pl.outsBefore < 2 && !pl.caught && k === r.start) {
			// 捕られるまで時間がある外野フライ：一・二塁の走者はハーフウェイまで出て様子を見る（三塁走者はタッチアップに備えて塁で待つ）
			const left = pl.icIndex * PC.SIM_DT - (t - pl.t0) / 1000
			r.target = r.start < 3 && left > PC.HALFWAY_MIN_S ? r.start + PC.HALFWAY : k
			r.state = "wait"
			return
		}
		if (r.forced && k < r.start + 1) {
			r.target = r.start + 1
			r.state = "run"
			return
		}
		if (k >= 4) return
		const nk = k + 1
		if (!occupiedAhead(pl, r, nk)) {
			const tRun = PC.BASE_TIME_K * (CFG.FIELD.BASE_DIST / r.speed) + PC.TURN_S
			const tDef = defenseTime(pl, nk, t)
			// 走者ごとの性格（積極的/慎重）・2アウトは積極的・本塁突入は少し慎重
			const aggr = PC.AGGR * (r.aggr || 1) * (pl.outsBefore + pl.outs >= 2 ? 1.12 : 1) * (nk === 4 ? 0.95 : 1)
			if (tRun < tDef * aggr) {
				r.target = nk
				r.state = "run"
				return
			}
		}
		r.target = k
		r.state = "safe"
		// 止まるときはオーバーラン/ベースを回ってから戻る（一塁はかけ抜け・外野へ抜けた打球は大きく回る）
		if (k >= 1 && k <= 3 && r.prog >= k - 0.001 && r.lastRun) {
			const ofBall = pl.ball.state === "loose" || (pl.ball.holder && Field.polarOf(pl.ball.holder.p).r > 45)
			if (r.batter && k === 1) r.overrun = k + PC.OVERRUN_1B
			else if (ofBall) r.overrun = k + PC.ROUND_BASE
			if (r.overrun) r.target = r.overrun
		}
	}

	// ---------------- 送球 ----------------
	// k = 塁（toF があれば中継の野手へ）
	function throwTo(pl, F, k, t, toF) {
		const b = toF ? [toF.goal ? toF.goal[0] : toF.p[0], 0, toF.goal ? toF.goal[1] : toF.p[2]] : basePt(k)
		const from = [F.p[0], Field.groundTop() + 1.5, F.p[2]]
		let to = [b[0], Field.groundTop() + 1.2, b[2]]
		const d = dist2(from, to)
		// 悪送球：遠いほど・肩が弱いほど起きやすい
		const err = !toF && Math.random() < PC.THROW_ERR * (1 + d / 40) * (PC.THROW_SPEED / F.arm)
		if (err) to = [to[0] + U.rand(-1, 1) * 2.5, to[1] + U.rand(0.3, 1.2), to[2] + U.rand(-1, 1) * 2.5]
		let t0 = t + PC.RELEASE_S * 1000
		let t1 = t0 + (d / F.arm) * 1000
		// 受ける野手がまだ塁に着いていなければ、着くのに合わせて投げる
		const cv = !toF && pl.coverBy && pl.coverBy[k]
		if (cv && cv !== F) {
			const tc = t + (dist2(cv.p, b) / cv.speed) * 1000
			if (tc > t1) {
				t0 += tc - t1
				t1 = tc
			}
		}
		if (err) t1 += PC.ERR_DELAY_S * 1000
		pl.ball = { state: "thrown", holder: null, thr: { from: from, to: to, k: k, toF: toF || null, err: err, t0: t0, t1: t1, h: Math.min(4, d * 0.06), by: F }, touched: true }
		pl.throws++
		F.goal = [F.p[0], F.p[2]]
	}
	// 捕球者 F がどこへ投げるか（アウトにできる一番先の走者）。投げないなら false
	function chooseThrow(pl, F, t) {
		let best = null
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored" || r.state === "safe" || r.state === "wait") continue
			const k = r.target
			if (k !== Math.round(k) || Math.abs(r.prog - k) < 0.001) continue // リード・ハーフウェイ・オーバーラン中は塁に向かっていない
			const tRun = (Math.abs(k - r.prog) * CFG.FIELD.BASE_DIST) / r.speed + (r.delay || 0)
			const b = basePt(k)
			const dSelf = dist2(F.p, b)
			const self = dSelf < PC.STEP_ON_R
			const tDef = self ? dSelf / F.speed : PC.RELEASE_S + dSelf / F.arm
			// 受ける野手がまだ塁に向かっている途中ならその分も
			const cv = pl.coverBy && pl.coverBy[k]
			const tCover = cv && cv !== F ? dist2(cv.p, b) / cv.speed : 0
			const tOut = Math.max(tDef, tCover)
			const margin = PC.SAFE_MARGIN + (self ? 0 : Math.max(0, dSelf - 40) * PC.LONG_THROW_PENALTY)
			if (tOut + margin < tRun) {
				const score = k * 10 + (r.forced ? 1 : 0)
				if (!best || score > best.score) best = { r: r, k: k, self: self, score: score }
			}
		}
		if (best) {
			const rl = pl.relayBy
			if (!best.self && rl && rl !== F && dist2(F.p, basePt(best.k)) > PC.RELAY_THROW_MIN && rl.goal && dist2(rl.p, [rl.goal[0], 0, rl.goal[1]]) < 6) {
				throwTo(pl, F, best.k, t, rl) // 中継へ
				return true
			}
			if (best.self) {
				// 自分でベースを踏む / タッチ
				F.goal = [basePt(best.k)[0], basePt(best.k)[2]]
				pl.ball.stepTo = best.k
			} else throwTo(pl, F, best.k, t)
			return true
		}
		// アウトにできない：先頭の走っている走者の次の塁へ返球して止める
		let lead = null
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "run" && (!lead || r.target > lead.target)) lead = r
		}
		if (lead && pl.throws < PC.MAX_THROWS && lead.target <= 4) {
			const k = Math.min(4, Math.ceil(lead.target - 0.001))
			const b = basePt(k)
			if (dist2(F.p, b) > 8) {
				const rl = pl.relayBy
				if (rl && rl !== F && dist2(F.p, b) > PC.RELAY_THROW_MIN && rl.goal) throwTo(pl, F, k, t, rl)
				else throwTo(pl, F, k, t)
				return true
			}
		}
		// 誰も走っていない：外野からは内野へ返球
		if (!lead && Field.polarOf(F.p).r > 50 && pl.throws < PC.MAX_THROWS) {
			const rl = pl.relayBy
			if (rl && rl !== F) throwTo(pl, F, 2, t, rl)
			else throwTo(pl, F, 2, t)
			return true
		}
		return false
	}
	function recordOut(pl, r, t, how) {
		if (r.state === "out") return
		r.state = "out"
		const force = r.forced && !pl.caught && r.target === r.start + 1 && r.prog < r.target
		pl.outs++
		pl.outList.push({ r: r, t: t, force: force || (r.batter && r.target === 1), how: how })
		if (r.mesh !== null) {
			U.call("deleteEntity", [r.mesh])
			r.mesh = null
		}
		if (how !== "fly")
			flashAll(function (p) {
				return "❌ " + (r.name || L(p, "走者", "Runner")) + L(p, " アウト！", " is out!")
			})
		// 後ろの走者がアウトになったら、前の走者の「押し出し」は消える
		for (let i = 0; i < pl.runners.length; i++) if (pl.runners[i] !== r && pl.runners[i].prog > r.prog) pl.runners[i].forced = false
	}
	function flashAll(fn) {
		L_each(function (p) {
			U.flash(p, "middleTextLower", fn(p), 1200)
		})
	}

	// ---------------- 毎tick（打球の rec.update から） ----------------
	function ballTick(s, rec, t, dt) {
		const pl = s.play
		if (!pl) return
		if (pl.ended) {
			if (t >= pl.killAt) Balls.destroy(rec, "landed")
			return
		}
		if (pl !== cur) return
		const sec = Math.min(dt || 50, 100) / 1000
		const gt = Field.groundTop()
		// --- ボール ---
		let bp
		const B = pl.ball
		if (B.state === "loose") {
			const a = ballAt(pl, t)
			bp = a.p.slice()
			if (pl.marker !== undefined && pl.marker !== null && !a.air) {
				U.call("deleteEntity", [pl.marker])
				pl.marker = null
			}
			// ファウルフライを落とした → ファウル
			if (pl.foulPop && !a.air) return endFoul(pl)
		} else if (B.state === "held") {
			bp = [B.holder.p[0], gt + 1.1, B.holder.p[2]]
		} else {
			const th = B.thr
			if (t < th.t0) bp = th.from.slice()
			else {
				const f = U.clamp((t - th.t0) / Math.max(0.05, th.t1 - th.t0), 0, 1)
				bp = [th.from[0] + (th.to[0] - th.from[0]) * f, th.from[1] + (th.to[1] - th.from[1]) * f + Math.sin(Math.PI * f) * th.h, th.from[2] + (th.to[2] - th.from[2]) * f]
				if (f >= 1) receive(pl, t)
			}
		}
		if (pl.ended) return
		Balls.move(rec, bp)
		pl.ballPos = bp
		if (B.state !== "held") Balls.trail(rec, B.state === "thrown" ? [140, 220, 255] : [255, 230, 60], PC.TRAIL_N, 0.5)
		if (pl.glow !== undefined && pl.glow !== null) U.call("setPosition", [pl.glow, bp[0], bp[1] + CFG.MESH_Y_OFFSET, bp[2]])

		// --- 野手 ---
		if (B.state === "loose" && t - pl.lastPlan > 500) plan(pl, t)
		for (let f = 0; f < pl.fielders.length; f++) moveFielder(pl, pl.fielders[f], t, sec)
		// 捕球
		if (pl.ball.state === "loose") tryField(pl, bp, t)
		// 自分でベースを踏みに行く
		if (pl.ball.state === "held" && pl.ball.stepTo !== undefined) {
			const F = pl.ball.holder
			const b = basePt(pl.ball.stepTo)
			if (dist2(F.p, b) < 0.8) {
				const k = pl.ball.stepTo
				delete pl.ball.stepTo
				tagBase(pl, k, t)
				afterCatch(pl, F, t)
			}
		}
		// 持っている野手は走者の動きを見て送球し直す
		if (pl.ball.state === "held" && pl.ball.stepTo === undefined && !pl.ball.waitHuman && pl.throws < PC.MAX_THROWS && t - (pl.ball.evalAt || 0) > 400) {
			pl.ball.evalAt = t
			chooseThrow(pl, pl.ball.holder, t)
		}
		// 人間の守備（モードB）が捕球したら：クリック or 一定時間で自動送球
		if (pl.ball.state === "held" && pl.ball.waitHuman && t >= pl.ball.waitHuman) {
			pl.ball.waitHuman = 0
			pl.ball.humanGo = true
			afterCatch(pl, pl.ball.holder, t)
		}

		// --- 走者 ---
		for (let i = 0; i < pl.runners.length; i++) moveRunner(pl, pl.runners[i], t, sec)

		// --- 終了判定 ---
		if (pl.outsBefore + pl.outs >= 3) return end(pl, t)
		let busy = false
		for (let i = 0; i < pl.runners.length; i++) {
			const st = pl.runners[i].state
			if (st === "run" || st === "wait") busy = true
		}
		const settledBall = pl.ball.state === "held" && pl.ball.stepTo === undefined && !pl.ball.waitHuman && !(pl.ball.busyUntil && t < pl.ball.busyUntil)
		if (!busy && settledBall && t - pl.t0 > 600) return end(pl, t)
		if (t - pl.t0 > PC.MAX_MS) return end(pl, t)
	}

	function moveFielder(pl, F, t, sec) {
		if (F.mode === "B" && F.pid) {
			// 人間（モードB）は本人が走る
			const q = U.call("getPosition", [F.pid], null)
			if (q) F.p = [q[0], q[1], q[2]]
			// 追う役なのにいつまでも捕れない → 自動で動かす
			if (pl.chaser === F && pl.ball.state === "loose" && (t - pl.t0) / 1000 > pl.icIndex * PC.SIM_DT + PC.HUMAN_GIVEUP_S) F.mode = "A"
			return
		}
		if (!F.started && (t - pl.t0) / 1000 < F.react) return
		F.started = true
		if (F.downUntil && t < F.downUntil) return
		if (!F.goal) {
			setRun(F.mesh, false)
			return
		}
		const dx = F.goal[0] - F.p[0],
			dz = F.goal[1] - F.p[2]
		const d = Math.sqrt(dx * dx + dz * dz)
		if (d < 0.05) {
			F.runT = 0
			setRun(F.mesh, false)
			// 止まっている野手はボールの方を向く
			if (F.mesh !== null && F.mesh !== undefined && t - (F.rotAt || 0) > 300 && pl.ballPos) {
				F.rotAt = t
				U.call("setEntityRotation", [F.mesh, 0, Math.atan2(pl.ballPos[0] - F.p[0], pl.ballPos[2] - F.p[2]), 0])
			}
			return
		}
		F.runT = (F.runT || 0) + sec
		const step = Math.min(d, F.speed * Math.min(1, F.runT / PC.ACCEL_S) * sec)
		F.p = [F.p[0] + (dx / d) * step, Field.groundTop(), F.p[2] + (dz / d) * step]
		if (F.mesh !== null && F.mesh !== undefined) {
			U.call("setPosition", [F.mesh, F.p[0], F.p[1], F.p[2]])
			setRun(F.mesh, step > 0.02)
			if (t - (F.rotAt || 0) > 250) {
				F.rotAt = t
				U.call("setEntityRotation", [F.mesh, 0, Math.atan2(dx, dz), 0])
			}
		} else if (F.pid) U.call("setPosition", [F.pid, F.p[0], F.p[1], F.p[2]])
	}

	// ---------------- 走るアニメーション（脚と腕を振る） ----------------
	const animOn = {}
	const RUN_ANIM = {
		animationDurationMs: 420,
		loop: true,
		nodeAnimations: {
			LegRightMesh: { timeline: [{ timeFraction: 0, rotation: [0.9, 0, 0] }, { timeFraction: 0.5, rotation: [-0.9, 0, 0] }, { timeFraction: 1, rotation: [0.9, 0, 0] }] },
			LegLeftMesh: { timeline: [{ timeFraction: 0, rotation: [-0.9, 0, 0] }, { timeFraction: 0.5, rotation: [0.9, 0, 0] }, { timeFraction: 1, rotation: [-0.9, 0, 0] }] },
			ArmRightMesh: { timeline: [{ timeFraction: 0, rotation: [-0.8, 0, 0] }, { timeFraction: 0.5, rotation: [0.8, 0, 0] }, { timeFraction: 1, rotation: [-0.8, 0, 0] }] },
			ArmLeftMesh: { timeline: [{ timeFraction: 0, rotation: [0.8, 0, 0] }, { timeFraction: 0.5, rotation: [-0.8, 0, 0] }, { timeFraction: 1, rotation: [0.8, 0, 0] }] },
			TorsoNode: { timeline: [{ timeFraction: 0, rotation: [0.15, 0, 0] }, { timeFraction: 1, rotation: [0.15, 0, 0] }] },
		},
	}
	function setRun(id, on) {
		if (id === null || id === undefined) return
		if (!!animOn[id] === on) return
		if (on) animOn[id] = true
		else delete animOn[id]
		U.call("animateEntity", [id, on ? RUN_ANIM : null, 0, 1])
	}
	function stopAllRun() {
		for (const id in animOn) U.call("animateEntity", [id, null, 0, 1])
		for (const k in animOn) delete animOn[k]
	}

	function tryField(pl, bp, t) {
		const gt = Field.groundTop()
		if (bp[1] - gt > PC.CATCH_H) return
		if ((t - pl.t0) / 1000 < PC.MIN_FIELD_S) return // バットに当たった直後は誰も触れない
		const a = ballAt(pl, t)
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			const reach = F.mode === "B" ? CFG.MATCH.PICKUP_R : F.reach
			if (F.mode !== "B" && F !== pl.chaser && dist2(F.p, bp) > reach * 0.7) continue
			const dd = dist2(F.p, bp)
			let dive = false
			if (dd > reach) {
				// あと少し届かない：ダイビング（1回だけ・守備力が高いほど成功）
				if (F.mode === "B" || F !== pl.chaser || F.dived || dd > reach + PC.DIVE_R || bp[1] - gt > 1.6) continue
				F.dived = true
				if (Math.random() > PC.DIVE_P * (F.reach / PC.REACH)) {
					F.downUntil = t + PC.DIVE_DOWN_S * 1000 // 飛びついたが届かず、起き上がるまで動けない
					continue
				}
				dive = true
			}
			// ゴロのファンブル（守備力が低いほど多い）
			let bobble = false
			if (!a.air && F.mode !== "B" && Math.random() < PC.BOBBLE * (PC.REACH / F.reach)) bobble = true
			// 捕球！
			pl.ball = { state: "held", holder: F, thr: null, touched: true }
			if (!pl.firstBy) pl.firstBy = F
			const S = CFG.SOUNDS.CATCH
			U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: bp, maxHearDist: 60, refDistance: 8 }])
			if (pl.glow !== undefined && pl.glow !== null) {
				U.call("deleteEntity", [pl.glow])
				pl.glow = null
			}
			if (a.air) {
				// ノーバウンドで捕球 → 打者アウト・走者は帰塁
				pl.caught = true
				const br = pl.runners[0]
				recordOut(pl, br, t, "fly")
				if (F.pid && dist2(F.p, F.home) > 12) {
					F.fine = true
				}
				flashAll(function (p) {
					return "🧤 " + (F.pid ? Game.name(F.pid) : posName(F.pos, p)) + (dive ? L(p, " ダイビングキャッチ！", " with a diving catch!") : L(p, " ナイスキャッチ！", " makes the catch!"))
				})
				for (let i = 1; i < pl.runners.length; i++) {
					const r = pl.runners[i]
					r.forced = false
					if (r.state === "out" || r.state === "scored") continue
					if (r.prog > r.start + 0.001 || r.state === "run") {
						r.mustReturn = true
						r.target = r.start
						r.state = "run"
					} else {
						r.tagged = true
						decide(pl, r, t) // タッチアップ
					}
				}
				if (pl.foulPop) pl.caughtFoul = true
			}
			if (F.pid) {
				askHumanThrow(pl, F, t)
			} else {
				pl.ball.waitHuman = 0
				pl.ball.pickAt = t
				let extra = (a.air ? 0 : (PC.ROLE[F.pos] && PC.ROLE[F.pos].pickup) || 0) + (dive ? PC.DIVE_DOWN_S : 0)
				if (bobble) {
					extra += PC.BOBBLE_S
					flashAll(function (p) {
						return "⚠ " + posName(F.pos, p) + L(p, " ファンブル！", " bobbles it!")
					})
				} else if (dive && !a.air)
					flashAll(function (p) {
						return "🧤 " + posName(F.pos, p) + L(p, " 飛びついて止めた！", " dives to stop it!")
					})
				pl.ball.busyUntil = t + (PC.PICKUP_S + extra) * 1000
				afterCatch(pl, F, t + (PC.PICKUP_S + extra) * 1000)
			}
			return
		}
	}
	function posName(pos, p) {
		const f = CFG.FIELDERS.find(function (x) {
			return x.pos === pos
		})
		if (pos === "C") return L(p, "捕手", "catcher")
		return f ? L(p, f.name, f.en) : pos
	}
	// 人間の野手：投げる先を自分で選べる（[1]〜[4]塁 / [5]中継 / クリック=自動）。時間切れで自動
	function askHumanThrow(pl, F, t) {
		pl.ball.state = "held"
		pl.ball.waitHuman = t + PC.HUMAN_AUTO_THROW_MS
		U.flash(F.pid, "middleTextUpper", L(F.pid, "捕球！ [1]一塁 [2]二塁 [3]三塁 [4]本塁 [5]中継 / クリック=おまかせ", "Got it! [1]1B [2]2B [3]3B [4]Home [5]Cutoff / Click = auto"), PC.HUMAN_AUTO_THROW_MS)
	}
	function humanThrowTo(pid, n) {
		const pl = cur
		if (!pl || pl.ended || pl.ball.state !== "held" || !pl.ball.holder || pl.ball.holder.pid !== pid) return false
		const F = pl.ball.holder
		const t = U.now()
		pl.ball.waitHuman = 0
		delete pl.ball.stepTo
		if (n >= 1 && n <= 4) {
			const b = basePt(n)
			if (dist2(F.p, b) < PC.STEP_ON_R) {
				F.goal = [b[0], b[2]] // 近ければ自分で踏みに行く
				pl.ball.stepTo = n
			} else throwTo(pl, F, n, t)
			return true
		}
		// 中継：決まった中継役、いなければ一番近い内野手へ
		let R = pl.relayBy && pl.relayBy !== F ? pl.relayBy : null
		if (!R) {
			let bd = 1e9
			for (let i = 0; i < pl.fielders.length; i++) {
				const G = pl.fielders[i]
				if (G === F || G.pos === "C" || ["1B", "2B", "SS", "3B", "P"].indexOf(G.pos) === -1) continue
				const d = dist2(G.p, F.p)
				if (d < bd) {
					bd = d
					R = G
				}
			}
		}
		if (!R) return false
		R.goal = [R.p[0], R.p[2]]
		throwTo(pl, F, 2, t, R)
		return true
	}
	function afterCatch(pl, F, t) {
		// 人間が中継で受けたときも、投げる先を選ばせる
		if (F.pid && !pl.ball.humanGo) {
			askHumanThrow(pl, F, t)
			return
		}
		pl.ball.humanGo = false
		// 走者が塁に着いていて止まっているなら判断し直す
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "wait") decide(pl, r, t)
		}
		// その場で踏める塁（フォース）
		if (!chooseThrow(pl, F, t)) pl.ball.state = "held"
	}
	// 送球が塁に届いた
	function receive(pl, t) {
		const th = pl.ball.thr
		const k = th.k
		if (th.toF) {
			// 中継が受けて、すぐ持ち替えて次へ
			const R = th.toF
			pl.ball = { state: "held", holder: R, thr: null, touched: true }
			R.goal = [R.p[0], R.p[2]]
			const S0 = CFG.SOUNDS.CATCH
			U.call("broadcastSound", [S0[0], S0[1], S0[2], { playerIdOrPos: R.p, maxHearDist: 50, refDistance: 6 }])
			afterCatch(pl, R, t + PC.RELAY_TRANSFER_S * 1000)
			return
		}
		if (th.err)
			flashAll(function (p) {
				return "⚠ " + L(p, "悪送球！", "Wild throw!")
			})
		let F = pl.coverBy && pl.coverBy[k]
		if (!F) {
			// 一番近い野手が受ける
			let best = null
			const b = basePt(k)
			for (let f = 0; f < pl.fielders.length; f++) if (!best || dist2(pl.fielders[f].p, b) < dist2(best.p, b)) best = pl.fielders[f]
			F = best
		}
		const b = basePt(k)
		const atBase = dist2(F.p, b) < 3
		if (atBase) F.p = [b[0], Field.groundTop(), b[2]]
		else F.p = [th.to[0], Field.groundTop(), th.to[2]] // 塁に間に合わなかった：ボールの所で受ける
		if (F.mesh !== null && F.mesh !== undefined) U.call("setPosition", [F.mesh, F.p[0], F.p[1], F.p[2]])
		pl.ball = { state: "held", holder: F, thr: null, touched: true }
		if (!atBase) {
			// 塁から離れて捕った → 走者はセーフ。持った野手が判断し直す
			if (pl.throws < PC.MAX_THROWS) chooseThrow(pl, F, t + 300)
			return
		}
		const S = CFG.SOUNDS.CATCH
		U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: b, maxHearDist: 60, refDistance: 8 }])
		tagBase(pl, k, t)
		if (pl.outsBefore + pl.outs >= 3) return
		if (pl.throws >= PC.MAX_THROWS || !chooseThrow(pl, F, t)) pl.ball.state = "held"
	}
	// 塁 k で、まだ着いていない走者をアウトに
	function tagBase(pl, k, t) {
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored") continue
			if (r.target !== k) continue
			if (Math.abs(r.prog - k) < 0.001) continue // セーフ
			recordOut(pl, r, t, "throw")
			if (pl.ball.holder) pl.ball.holder.outs = (pl.ball.holder.outs || 0) + 1
		}
	}

	function moveRunner(pl, r, t, sec) {
		if (r.state === "out" || r.state === "scored") return
		if (r.delay > 0) {
			r.delay -= sec
			return
		}
		if (Math.abs(r.prog - r.target) < 0.0005) {
			if (r.overrun) {
				// オーバーラン/ベースを回った → 塁へ戻る
				r.target = Math.floor(r.overrun)
				r.overrun = 0
				r.lastRun = false
				placeRunner(r)
				return
			}
			if (r.mustReturn && pl.caught) {
				// 帰塁できた → タッチアップで進めるか判断
				r.mustReturn = false
				r.tagged = true
				r.state = "safe"
				decide(pl, r, t)
			} else if (r.state === "run" || r.state === "wait") {
				r.lastRun = r.state === "run"
				const was = r.target
				decide(pl, r, t)
				if (r.state === "run" && r.target > was) r.runT = Math.min(r.runT, PC.TURN_RUNT) // 塁を回るときは少し減速
				else if (r.state !== "run") r.runT = 0
			}
			if (r.prog >= 4 - 0.0005) {
				score(pl, r, t)
				return
			}
			if (Math.abs(r.prog - r.target) < 0.0005) {
				placeRunner(r)
				return
			}
		}
		const dir = r.target > r.prog ? 1 : -1
		r.runT += sec
		const acc = Math.min(1, PC.RUN_ACC0 + r.runT / PC.RUN_ACCEL_S) // 止まった所からの加速
		const step = (r.speed * acc * sec) / CFG.FIELD.BASE_DIST
		const before = r.prog
		r.prog = dir > 0 ? Math.min(r.target, r.prog + step) : Math.max(r.target, r.prog - step)
		// 塁の手前で打球を見て「回るか」を先に決める（外野へ抜けた打球）
		if (dir > 0 && !r.overrun && !r.preDecided && r.target === Math.round(r.target) && r.target < 4 && r.target - r.prog < PC.PREDECIDE && r.target - r.prog > 0 && pl.ball.state !== "held") {
			r.preDecided = true
			const k = r.target
			const nk = k + 1
			if (!occupiedAhead(pl, r, nk)) {
				const tRun = ((k - r.prog) * CFG.FIELD.BASE_DIST) / r.speed + (CFG.FIELD.BASE_DIST / r.speed) + PC.TURN_S
				const aggr = PC.AGGR * (r.aggr || 1) * (pl.outsBefore + pl.outs >= 2 ? 1.12 : 1) * (nk === 4 ? 0.95 : 1)
				if (tRun < defenseTime(pl, nk, t) * aggr) {
					r.forced = false
					r.target = nk // 減速せずに回る
					r.preDecided = false
				}
			}
		}
		if (Math.abs(r.prog - Math.round(r.prog)) < 0.001) r.preDecided = false
		// 途中で「この先は間に合わない」なら引き返す（押し出しのない走者だけ・半分まで）
		if (dir > 0 && !r.forced && !r.batter && !r.overrun && r.target === Math.round(r.target) && r.prog - Math.floor(before) < 0.5 && pl.ball.state !== "loose") {
			const k = r.target
			const tRun = ((k - r.prog) * CFG.FIELD.BASE_DIST) / r.speed
			if (defenseTime(pl, k, t) + 0.3 < tRun) {
				r.target = Math.floor(before)
			}
		}
		placeRunner(r)
	}
	function placeRunner(r) {
		const p = runnerPos(r.prog)
		if (r.mesh !== null) {
			const moved = r.lastP ? Math.abs(r.lastP[0] - p[0]) + Math.abs(r.lastP[2] - p[2]) > 0.02 : false
			r.lastP = p
			setRun(r.mesh, moved)
			// 進む方向を向く
			if (moved && U.now() - (r.rotAt || 0) > 250) {
				r.rotAt = U.now()
				const q = runnerPos(r.target)
				if (Math.abs(q[0] - p[0]) + Math.abs(q[2] - p[2]) > 0.1) U.call("setEntityRotation", [r.mesh, 0, Math.atan2(q[0] - p[0], q[2] - p[2]), 0])
			}
			U.call("setPosition", [r.mesh, p[0], p[1], p[2]])
		}
		else if (r.pid) U.call("setPosition", [r.pid, p[0], p[1] + 0.1, p[2]])
	}
	function score(pl, r, t) {
		r.state = "scored"
		r.prog = 4
		pl.scorers.push({ r: r, t: t })
		if (r.mesh !== null) {
			U.call("deleteEntity", [r.mesh])
			r.mesh = null
		}
		const C = CFG.SOUNDS.CHEER
		U.call("broadcastSound", [C[0], C[1] * 0.5, C[2]])
		flashAll(function (p) {
			return "🏃 " + (r.name || L(p, "走者", "Runner")) + L(p, " ホームイン！", " scores!")
		})
	}

	// 人間の野手（モードB）がクリック → すぐ送球
	function humanThrow(pid) {
		const pl = cur
		if (!pl || pl.ended || pl.ball.state !== "held" || !pl.ball.holder || pl.ball.holder.pid !== pid || !pl.ball.waitHuman) return false
		pl.ball.waitHuman = 0
		pl.ball.humanGo = true
		afterCatch(pl, pl.ball.holder, U.now())
		return true
	}

	// ---------------- 終了 ----------------
	function endFoul(pl) {
		finishPlay(pl, U.now(), { kind: "foul", label: L(pl.s.pid, "ファウル", "Foul ball") })
	}
	function end(pl, t) {
		const outsTotal = pl.outsBefore + pl.outs
		// 3アウト目がフォースアウト（打者走者含む）なら、その間の得点は無効
		let runs = 0
		const last = pl.outList[pl.outList.length - 1]
		const scorers = []
		for (let i = 0; i < pl.scorers.length; i++) {
			const sc = pl.scorers[i]
			if (outsTotal >= 3 && last && (last.force || sc.t > last.t)) continue
			scorers.push(sc.r)
			runs++
		}
		// 塁の状況（止まっていない走者は近い方の塁へ）
		const bases = [null, null, null]
		let batterBase = 0
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored") continue
			let k = Math.round(r.prog)
			if (r.batter && k < 1) k = 1
			k = U.clamp(k, 1, 3)
			while (k <= 3 && bases[k - 1]) k++
			if (k > 3) {
				k = 3
				while (k >= 1 && bases[k - 1]) k--
			}
			if (k >= 1) bases[k - 1] = r
			if (r.batter) batterBase = k
		}
		const br = pl.runners[0]
		const s = pl.s
		const outBy = []
		for (let f = 0; f < pl.fielders.length; f++) if (pl.fielders[f].pid && (pl.fielders[f].outs || pl.fielders[f] === pl.firstBy)) outBy.push({ pid: pl.fielders[f].pid, outs: pl.fielders[f].outs || 0, fine: !!pl.fielders[f].fine })
		const fb = pl.firstBy
		const fname = function (p) {
			return fb ? (fb.pid ? Game.name(fb.pid) : posName(fb.pos, p)) : ""
		}
		let kind, label
		if (br.state === "out") {
			kind = "out"
			const la = s.launch
			label = function (p) {
				if (pl.caught) return fname(p) + L(p, la > 50 ? "へのポップフライ" : la > 22 ? "へのフライ" : "へのライナー", la > 50 ? ": pop-up" : la > 22 ? ": fly out" : ": line out") + (pl.outs >= 2 ? L(p, "（ダブルプレー！）", " (double play!)") : "")
				return fname(p) + L(p, "ゴロ", " grounder") + (pl.outs >= 2 ? L(p, " ゲッツー！", ", double play!") : L(p, " アウト", ", out"))
			}
		} else if (pl.outs > 0) {
			kind = "fc"
			label = function (p) {
				return L(p, "フィルダースチョイス（打者は" + batterBase + "塁へ）", "Fielder's choice (batter to " + batterBase + "B)")
			}
		} else {
			const reached = br.state === "scored" ? 4 : batterBase
			kind = reached >= 4 ? "hr" : reached === 3 ? "triple" : reached === 2 ? "double" : "single"
			label = function (p) {
				if (reached >= 4) return L(p, "ランニングホームラン！！", "Inside-the-park HOME RUN!!")
				if (reached === 3) return L(p, "スリーベースヒット！！", "Triple!!")
				if (reached === 2) return L(p, "ツーベースヒット！", "Double!")
				return pl.distM < 40 ? L(p, "内野安打！", "Infield single!") : L(p, "ヒット！", "Single!")
			}
		}
		if (pl.caughtFoul) {
			kind = "out"
		}
		const res = {
			kind: kind,
			label: label(s.pid),
			labelFn: label,
			distM: pl.distM,
			bases: kind === "single" ? 1 : kind === "double" ? 2 : kind === "triple" ? 3 : kind === "hr" ? 4 : 0,
			fly: pl.caught,
			ground: !pl.caught && s.launch < 10,
			play: {
				outs: pl.outs,
				runs: runs,
				scorers: scorers.map(function (r) {
					return r.ref
				}),
				bases: bases.map(function (r) {
					return r ? r.ref : null
				}),
				batterBase: batterBase,
				sacFly: pl.caught && runs > 0 && outsTotal < 3,
				dp: pl.outs >= 2,
				outBy: outBy,
			},
		}
		finishPlay(pl, t, res)
	}
	function finishPlay(pl, t, res) {
		if (pl.ended) return
		pl.ended = true
		pl.killAt = t + PC.END_DELAY_MS
		cleanupMeshes(pl)
		cur = null
		for (let i = 0; i < pl.cams.length; i++) U.call("setClientOption", [pl.cams[i], "gameCamera", { mode: "default", blendInMs: 300 }])
		Batting.finishFor(pl.s, res)
	}
	let returning = [] // プレー後に守備位置へ歩いて戻る野手 {mesh, p, home, until}
	function cleanupMeshes(pl) {
		for (let i = 0; i < tmpMeshes.length; i++) delete animOn[tmpMeshes[i]]
		for (let i = 0; i < tmpMeshes.length; i++) U.call("deleteEntity", [tmpMeshes[i]])
		tmpMeshes = []
		// 試合の野手メッシュは定位置へ走って戻る
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F.mesh !== null && F.mesh !== undefined && !F.needMesh) {
				if (dist2(F.p, F.home) > 0.3) returning.push({ mesh: F.mesh, p: F.p.slice(), home: F.home.slice(), until: U.now() + PC.RETURN_MAX_MS })
			} else if (F.pid && F.mode === "A") U.call("setPosition", [F.pid, F.home[0], F.home[1], F.home[2]]) // 自動で動かした人間は守備位置へ戻す
		}
		if (pl.restoreNpc) Field.placeNpc(false)
		if (pl.restoreCatcher) Field.showCatcher(true)
	}
	// 打球が外部要因で消えた
	function onBallLost(s) {
		const pl = s.play
		if (!pl || pl.ended) return
		end(pl, U.now())
	}
	// 一時メッシュを作る（Match / free から呼ぶ）
	function ensureMeshes(pl) {
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F.needMesh && !F.pid) F.mesh = mkPerson(F.p, F.name || F.pos)
		}
	}
	function tick(t) {
		if (returning.length === 0) return
		const sec = 0.05
		const keep = []
		for (let i = 0; i < returning.length; i++) {
			const R = returning[i]
			const dx = R.home[0] - R.p[0],
				dz = R.home[2] - R.p[2]
			const d = Math.sqrt(dx * dx + dz * dz)
			const done = d < 0.2 || t >= R.until || Pitching.getLive() !== null
			setRun(R.mesh, !done)
			if (done) {
				U.call("setPosition", [R.mesh, R.home[0], R.home[1], R.home[2]])
				U.call("setEntityRotation", [R.mesh, 0, Math.PI, 0])
				continue
			}
			const st = Math.min(d, PC.RETURN_SPEED * sec)
			R.p = [R.p[0] + (dx / d) * st, R.home[1], R.p[2] + (dz / d) * st]
			U.call("setPosition", [R.mesh, R.p[0], R.p[1], R.p[2]])
			if (!R.rot) {
				R.rot = true
				U.call("setEntityRotation", [R.mesh, 0, Math.atan2(dx, dz), 0])
			}
			keep.push(R)
		}
		returning = keep
	}
	function abortAll() {
		returning = []
		if (cur) {
			cleanupMeshes(cur)
			cur.ended = true
			cur = null
		}
	}

	return {
		start: function (s) {
			const ok = start(s)
			if (ok) {
				// マウンドの CPU 投手メッシュそのものを投手(P)として動かす（脇へよけて別メッシュを出さない）
				const npc = Field.npcMesh()
				if (Pitching.human() === null && npc !== null) {
					for (let f = 0; f < s.play.fielders.length; f++) {
						const F = s.play.fielders[f]
						if (F.pos === "P" && !F.pid && (F.mesh === null || F.mesh === undefined)) {
							F.mesh = npc
							F.needMesh = false
						}
					}
				}
				// 常設の捕手はプレー中だけ隠し、立って動く捕手に入れ替える
				Field.showCatcher(false)
				s.play.restoreCatcher = true
				ensureMeshes(s.play)
			}
			return ok
		},
		ballTick: ballTick,
		tick: tick,
		clearReturning: function () {
			for (let i = 0; i < returning.length; i++) setRun(returning[i].mesh, false)
			returning = []
		},
		humanThrow: humanThrow,
		humanThrowTo: humanThrowTo,
		onBallLost: onBallLost,
		abortAll: abortAll,
		active: function () {
			return cur
		},
		npcFielder: npcFielder,
		spotOf: spotOf,
		simulate: simulate,
		knownMeshIds: function () {
			return tmpMeshes.slice()
		},
	}
})()
