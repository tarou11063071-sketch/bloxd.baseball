// =====================================================================
// 03_ball.js — ボール管理（生成・移動・軌跡・確実な消去）
//  - 生成した全ボールIDを registry で一元管理
//  - 捕球・着弾・ファウル・フェーズ5秒経過・生成から9秒 で必ず api.deleteEntity
//  - deleteEntity が失敗しても deleteMeshEntity → 次tickリトライ で取りこぼさない
//  - /clearballs で緊急全消去、起動時/全消去時に球場内の取り残しも掃除
// =====================================================================

const Balls = (function () {
	const reg = {} // id -> rec
	let retry = [] // 削除に失敗したID [{id, tries}]
	let created = 0
	let deleted = 0

	function aliveIds() {
		return Object.keys(reg)
	}
	function count() {
		return aliveIds().length
	}

	// 白く光る小さな Box メッシュを生成
	function spawn(pos, info) {
		// 上限を超えていたら古いものから消す
		const ids = aliveIds()
		if (ids.length >= CFG.BALL.MAX_ALIVE) {
			let oldest = null
			for (let i = 0; i < ids.length; i++) {
				if (!oldest || reg[ids[i]].bornAt < oldest.bornAt) oldest = reg[ids[i]]
			}
			if (oldest) destroy(oldest, "limit")
		}
		const s = CFG.BALL.SIZE
		const id = U.call(
			"attemptCreateMeshEntity",
			[
				"Box",
				{
					width: s,
					height: s,
					depth: s,
					diffuseColor: CFG.BALL.COLOR,
					emissiveColor: CFG.BALL.EMISSIVE,
					meshOffset: [0, 0, 0],
					hideDist: CFG.BALL.HIDE_DIST,
				},
				"",
			],
			null,
		)
		if (id === null || id === undefined) {
			U.warn("ball", "メッシュ生成に失敗（上限到達の可能性）")
			return null
		}
		const t = U.now()
		const rec = {
			id: id,
			bornAt: t,
			phase: "pitch",
			phaseAt: t,
			pos: pos.slice(),
			prev: pos.slice(),
			trailColor: (info && info.trailColor) || [255, 255, 255],
			update: null, // function(rec, now, dt)
			onDestroy: [],
			data: info || {},
		}
		reg[id] = rec
		created++
		move(rec, pos)
		return rec
	}

	function move(rec, p) {
		if (!(isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2])) || Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) > 3e7) return
		rec.prev = rec.pos
		rec.pos = p
		try {
			api.setPosition(rec.id, p[0], p[1] + CFG.MESH_Y_OFFSET, p[2])
		} catch (e) {
			U.warn("ball.setPosition", e)
		}
	}

	// 前tick位置→現在位置の細長い範囲にパーティクルを撒いて軌跡にする
	function trail(rec, color, count, life) {
		if (!CFG.BALL.TRAIL) return
		const a = rec.prev,
			b = rec.pos
		const c = color || rec.trailColor
		U.call("playParticleEffect", [
			{
				texture: "square_particle",
				minLifeTime: life || 0.22,
				maxLifeTime: (life || 0.22) * 1.4,
				minEmitPower: 0,
				maxEmitPower: 0.05,
				minSize: 0.08,
				maxSize: 0.14,
				manualEmitCount: count || CFG.BALL.TRAIL_COUNT,
				gravity: [0, 0, 0],
				colorGradients: [
					{ timeFraction: 0, minColor: [c[0], c[1], c[2], 1], maxColor: [c[0], c[1], c[2], 1] },
					{ timeFraction: 1, minColor: [c[0], c[1], c[2], 0], maxColor: [c[0], c[1], c[2], 0] },
				],
				velocityGradients: [{ timeFraction: 0, factor: 1, factor2: 1 }],
				blendMode: 1,
				dir1: [0, 0, 0],
				dir2: [0, 0, 0],
				pos1: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])],
				pos2: [Math.max(a[0], b[0]) + 0.01, Math.max(a[1], b[1]) + 0.01, Math.max(a[2], b[2]) + 0.01],
				hideDist: 120,
			},
		])
	}

	function setPhase(rec, phase) {
		rec.phase = phase
		rec.phaseAt = U.now()
	}

	function rawDelete(id) {
		let ok = false
		try {
			api.deleteEntity(id)
			ok = true
		} catch (e) {
			U.warn("deleteEntity", e)
		}
		if (!ok) {
			try {
				api.deleteMeshEntity(id)
				ok = true
			} catch (e2) {
				U.warn("deleteMeshEntity", e2)
			}
		}
		return ok
	}

	function destroy(recOrId, reason) {
		const rec = typeof recOrId === "object" ? recOrId : reg[recOrId]
		const id = rec ? rec.id : recOrId
		if (rec) {
			delete reg[id]
			for (let i = 0; i < rec.onDestroy.length; i++) {
				try {
					rec.onDestroy[i](rec, reason)
				} catch (e) {
					U.warn("ball.onDestroy", e)
				}
			}
			rec.onDestroy = []
			rec.phase = "dead"
		}
		if (!rawDelete(id)) retry.push({ id: id, tries: 0 })
		deleted++
		U.debug("ball " + id + " deleted (" + reason + ")")
	}

	function clearAll(reason) {
		const ids = aliveIds()
		for (let i = 0; i < ids.length; i++) destroy(reg[ids[i]], reason || "clearAll")
		return ids.length
	}

	// プレイヤー以外の取り残しエンティティを掃除（球場の既知メッシュは除外）
	function sweepArea(min, max) {
		const found = U.call("getEntitiesInRect", [min, max], []) || []
		const players = U.call("getPlayerIds", [], []) || []
		const keep = {}
		const known = typeof Field !== "undefined" ? Field.knownMeshIds() : []
		const extra = typeof Batting !== "undefined" ? Batting.knownMeshIds() : []
		const extra2 = typeof Pitching !== "undefined" ? Pitching.knownMeshIds() : []
		const extra3 = typeof Minigames !== "undefined" ? Minigames.knownMeshIds() : []
		const extra4 = typeof Play !== "undefined" ? Play.knownMeshIds() : []
		const extra5 = typeof Match !== "undefined" ? Match.knownMeshIds() : []
		const all = players.concat(known, extra, extra2, extra3, extra4, extra5, aliveIds())
		for (let i = 0; i < all.length; i++) keep[all[i]] = true
		let n = 0
		for (let i = 0; i < found.length; i++) {
			const id = found[i]
			if (keep[id]) continue
			const type = U.call("getEntityType", [id], "")
			if (type === "Player") continue
			if (rawDelete(id)) n++
		}
		return n
	}

	// 外部要因で消えたとき（onEntityDeleted）
	function forget(id) {
		const rec = reg[id]
		if (!rec) return
		delete reg[id]
		for (let i = 0; i < rec.onDestroy.length; i++) {
			try {
				rec.onDestroy[i](rec, "external")
			} catch (e) {}
		}
		rec.phase = "dead"
	}

	function tick(t, dt) {
		const ids = aliveIds()
		for (let i = 0; i < ids.length; i++) {
			const rec = reg[ids[i]]
			if (!rec) continue
			// 寿命チェック（フェーズ5秒・絶対9秒）
			const isPlay = rec.phase === "play" // 打球後のプレー中（野手・走者が動いている間）は長め
			if (t - rec.phaseAt > (isPlay ? CFG.PLAY.MAX_MS + 3000 : CFG.BALL.PHASE_MAX_MS) || t - rec.bornAt > (isPlay ? CFG.PLAY.MAX_MS + 8000 : CFG.BALL.HARD_MAX_MS)) {
				destroy(rec, "timeout")
				continue
			}
			if (rec.update) {
				try {
					rec.update(rec, t, dt)
				} catch (e) {
					U.warn("ball.update", e)
					destroy(rec, "error")
				}
			}
		}
		// 削除リトライ
		if (retry.length > 0) {
			const r = retry
			retry = []
			for (let i = 0; i < r.length; i++) {
				if (!rawDelete(r[i].id) && r[i].tries < 5) retry.push({ id: r[i].id, tries: r[i].tries + 1 })
			}
		}
	}

	function stats() {
		return { alive: count(), created: created, deleted: deleted, retry: retry.length }
	}

	return {
		spawn: spawn,
		move: move,
		trail: trail,
		setPhase: setPhase,
		destroy: destroy,
		clearAll: clearAll,
		sweepArea: sweepArea,
		forget: forget,
		tick: tick,
		count: count,
		stats: stats,
		get: function (id) {
			return reg[id] || null
		},
	}
})()
