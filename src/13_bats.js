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
	function stanceAnim(side) {
		return {
			animationDurationMs: 300,
			loop: "hold-on-last-frame",
			nodeAnimations: {
				ArmRightMesh: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [-2.3, 0, 0.35 * side] }] },
				ArmLeftMesh: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [-2.1, 0, 0.55 * side] }] },
				TorsoNode: { timeline: [{ timeFraction: 0, rotation: [0, 0, 0] }, { timeFraction: 1, rotation: [0, 0.5 * side, 0] }] },
			},
		}
	}
	function swingAnim(side) {
		const s = side
		return {
			animationDurationMs: C.SWING_MS + 250,
			loop: false,
			nodeAnimations: {
				TorsoNode: { timeline: [{ timeFraction: 0, rotation: [0, 0.6 * s, 0] }, { timeFraction: 0.45, rotation: [0, -0.3 * s, 0] }, { timeFraction: 0.75, rotation: [0, -1.1 * s, 0] }, { timeFraction: 1, rotation: [0, -0.9 * s, 0] }] },
				ArmRightMesh: { timeline: [{ timeFraction: 0, rotation: [-2.3, 0, 0.35 * s] }, { timeFraction: 0.45, rotation: [-1.5, 0, -0.6 * s] }, { timeFraction: 0.75, rotation: [-1.9, 0, -1.3 * s] }, { timeFraction: 1, rotation: [-2.2, 0, -1.1 * s] }] },
				ArmLeftMesh: { timeline: [{ timeFraction: 0, rotation: [-2.1, 0, 0.55 * s] }, { timeFraction: 0.45, rotation: [-1.5, 0, -0.4 * s] }, { timeFraction: 0.75, rotation: [-1.8, 0, -1.2 * s] }, { timeFraction: 1, rotation: [-2.0, 0, -1.0 * s] }] },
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
		U.after(C.SWING_MS + 450, function () {
			if (pid in saved) animate(pid, stanceAnim(side || 1))
		})
	}

	// ---------------- NPC（Person メッシュ＋バットの Box メッシュ） ----------------
	// stand: 打者の足元（ホームベース横）、side: +1 = 右打者（+X側に立ってホーム(-X方向)を向く）
	function attachNpc(key, personId, stand, side) {
		detach(key)
		const s = side || 1
		const hand = [stand[0] - Field.LX() * 0.18 * s, stand[1] + 1.05, stand[2] - 0.12]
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
			U.after(C.SWING_MS + 600, function () {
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
				if (t - n.swingAt >= C.SWING_MS + 600) {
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
