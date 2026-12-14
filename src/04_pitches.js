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
