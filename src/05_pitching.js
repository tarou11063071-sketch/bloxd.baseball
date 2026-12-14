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
