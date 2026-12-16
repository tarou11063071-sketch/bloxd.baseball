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
