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
