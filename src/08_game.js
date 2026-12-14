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
