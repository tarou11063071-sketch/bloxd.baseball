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
