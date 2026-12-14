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
