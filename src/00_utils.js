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
