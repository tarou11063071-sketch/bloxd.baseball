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
