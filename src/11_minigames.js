// =====================================================================
// 11_minigames.js — 待ち時間・ロビーで遊べる 7種類の練習ミニゲーム
//   1 🎯 的あて（ストラックアウト）  … 専用レーン：9枚パネルを好きな球種で抜く（2枚抜き・パーフェクト）
//   2 💥 ホームラン競争              … スタジアム：10球勝負、連続HRコンボ＆最長飛距離
//   3 ⚾ 実践投球練習                … 専用レーン：CPU打者から3アウトを取る
//   4 🏏 実践打撃練習                … スタジアム：20種ランダムの CPU 投手から打ち続ける（3アウトまで）
//   5 🔥 投げ込み（ブルペン）        … 専用レーン：指定コースのミットへビタッと決める＋球速ボーナス
//   6 🧤 ノック（守備練習）          … 専用グラウンド：打球を追って捕球 → 目標へ送球
//   7 🏃 盗塁・走塁練習              … 専用ダイヤモンド：牽制とモーションを見極めて盗塁
// どのゲームも スコア × 連続成功コンボ × 調子 でコイン＆XP、ハイスコア更新ボーナスあり。
// =====================================================================

const Minigames = (function () {
	const M = CFG.MINI
	const RZ = M.ROW_Z
	// 専用エリア（ホーム基準の相対座標）
	const LANE_X = [-95, -80, -65]
	const LANE_PLATE_Z = RZ - 35
	const KNOCK_C = [-30, RZ - 25]
	const STEAL = { b1: [38, RZ - 50], b2: [38, RZ - 22.57], b3: [10.57, RZ - 22.57], p: [24.3, RZ - 36.3] }

	const GAMES = [
		{ id: "target", ja: "🎯 的あて", en: "🎯 Target Panels", lane: 0, descJa: "9枚の的を好きな球種で撃ち抜け！12球勝負", descEn: "Knock out 9 panels with any pitch. 12 balls." },
		{ id: "hrderby", ja: "💥 ホームラン競争", en: "💥 Home Run Derby", field: true, rw: 0.3, descJa: "10球勝負でフェンス越えを狙え！", descEn: "10 pitches - hit it over the fence!" },
		{ id: "pitchprac", ja: "⚾ 実践投球練習", en: "⚾ Live Pitching", lane: 2, descJa: "CPU打者から3アウトを取れ！", descEn: "Get 3 outs against a CPU batter." },
		{ id: "batprac", ja: "🏏 実践打撃練習", en: "🏏 Live Batting", field: true, rw: 0.3, descJa: "20種の変化球を打ち続けろ！3アウトで終了", descEn: "Hit 20 random pitch types until 3 outs." },
		{ id: "bullpen", ja: "🔥 投げ込み(ブルペン)", en: "🔥 Bullpen", lane: 1, descJa: "ミットへビタッと決めろ！10球", descEn: "Hit the catcher's mitt. 10 pitches." },
		{ id: "knock", ja: "🧤 ノック(守備)", en: "🧤 Fielding Drill", descJa: "打球を追って捕球→目標へ送球！10本", descEn: "Chase, catch and throw to the target. 10 balls." },
		{ id: "steal", ja: "🏃 盗塁・走塁", en: "🏃 Base Stealing", descJa: "牽制を見極めてスタート！5回挑戦", descEn: "Read the pitcher and steal! 5 tries." },
	]
	const BY_ID = {}
	for (let i = 0; i < GAMES.length; i++) BY_ID[GAMES[i].id] = GAMES[i]

	const sessions = {} // pid -> session
	const areaUser = {} // gameId -> pid（専用エリアは1人ずつ）

	function list() {
		return GAMES
	}
	function title(g, pid) {
		return L(pid, g.ja, g.en)
	}
	function activeOf(pid) {
		return sessions[pid] || null
	}
	function A(dx, dz, dy) {
		const hm = Field.home()
		return [hm[0] + dx, hm[1] + (dy || 0), hm[2] + dz]
	}
	function flash(pid, opt, ja, en, ms) {
		U.flash(pid, opt, L(pid, ja, en), ms)
	}
	function sound(pid, s, rateMul) {
		U.call("playSound", [pid, s[0], s[1], s[2] * (rateMul || 1)])
	}
	function mesh(sess, w, h, d, pos, col, emi) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: emi || col, meshOffset: [0, 0, 0], hideDist: 90 }, ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1] + CFG.MESH_Y_OFFSET, pos[2]])
		sess.meshes.push(id)
		return id
	}
	function delMesh(sess, id) {
		if (id === null || id === undefined) return
		U.call("deleteEntity", [id])
		const i = sess.meshes.indexOf(id)
		if (i !== -1) sess.meshes.splice(i, 1)
	}

	// ---------------- エリア生成（Field のプランから呼ばれる） ----------------
	function buildAreas(h) {
		const o = h.origin
		const B = CFG.FIELD.BLOCKS
		const CL = CFG.FIELD.CLEAR_HEIGHT
		function area(x1, z1, x2, z2, floor) {
			h.rect(o[0] + x1, o[1] + 1, o[2] + z1, o[0] + x2, o[1] + CL, o[2] + z2, "Air")
			h.rect(o[0] + x1, o[1], o[2] + z1, o[0] + x2, o[1], o[2] + z2, floor)
		}
		// ロビー → 練習エリアへの通路
		area(-8, RZ - 2, 8, CFG.LOBBY.Z - CFG.LOBBY.HALF_D, B.LOBBY_FLOOR)
		area(-100, RZ - 4, 46, RZ - 1, B.LOBBY_FLOOR)
		// 投球レーン x3（マウンド〜ホーム 18.44m）
		for (let i = 0; i < LANE_X.length; i++) {
			const x = LANE_X[i]
			area(x - 6, LANE_PLATE_Z - 6, x + 6, LANE_PLATE_Z + 24, B.AREA_FLOOR)
			h.rect(o[0] + x - 1, o[1], o[2] + LANE_PLATE_Z - 2, o[0] + x + 1, o[1], o[2] + LANE_PLATE_Z + 21, B.DIRT)
			for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) h.block1(o[0] + x + dx, o[1] + 1, o[2] + Math.floor(LANE_PLATE_Z + 18.94) + dz, B.MOUND)
			h.rect(o[0] + x - 4, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x + 4, o[1] + 5, o[2] + LANE_PLATE_Z - 5, B.BACKSTOP)
			// 本格的なブルペン：左右のネット、ホームベース、投手板、ベンチ、照明
			h.rect(o[0] + x - 6, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x - 6, o[1] + 3, o[2] + LANE_PLATE_Z + 22, "Net")
			h.rect(o[0] + x + 6, o[1] + 1, o[2] + LANE_PLATE_Z - 5, o[0] + x + 6, o[1] + 3, o[2] + LANE_PLATE_Z + 22, "Net")
			h.block1(o[0] + x, o[1] + 1, o[2] + Math.floor(LANE_PLATE_Z), "White Concrete Slab")
			h.block1(o[0] + x, o[1] + 2, o[2] + Math.floor(LANE_PLATE_Z + 18.44), "White Concrete Slab")
			h.rect(o[0] + x - 5, o[1] + 1, o[2] + LANE_PLATE_Z + 2, o[0] + x - 5, o[1] + 1, o[2] + LANE_PLATE_Z + 8, B.BENCH)
			for (let k = 0; k < 2; k++) {
				const lx = o[0] + x + (k ? 5 : -5), lz = o[2] + LANE_PLATE_Z + 22
				h.rect(lx, o[1] + 1, lz, lx, o[1] + 6, lz, B.LOBBY_PILLAR)
				h.block1(lx, o[1] + 7, lz, B.LOBBY_LAMP)
			}
		}
		// レーン → 通路 の石畳
		area(-97, LANE_PLATE_Z + 25, -63, RZ - 5, B.LOBBY_FLOOR)
		// ノック用グラウンド
		area(KNOCK_C[0] - 23, KNOCK_C[1] - 23, KNOCK_C[0] + 23, KNOCK_C[1] + 23, B.AREA_FLOOR)
		h.rect(o[0] + KNOCK_C[0] - 1, o[1] + 1, o[2] + KNOCK_C[1] + 22, o[0] + KNOCK_C[0] + 1, o[1] + 3, o[2] + KNOCK_C[1] + 22, B.PAD_RED) // 送球目標
		// ノック場：外周ネット（通路側に出入口）＋四隅の照明＋ベンチ
		for (let k = -23; k <= 23; k++) {
			if (Math.abs(k) > 3) h.rect(o[0] + KNOCK_C[0] + k, o[1] + 1, o[2] + KNOCK_C[1] + 23, o[0] + KNOCK_C[0] + k, o[1] + 3, o[2] + KNOCK_C[1] + 23, "Net")
			h.rect(o[0] + KNOCK_C[0] + k, o[1] + 1, o[2] + KNOCK_C[1] - 23, o[0] + KNOCK_C[0] + k, o[1] + 3, o[2] + KNOCK_C[1] - 23, "Net")
			h.rect(o[0] + KNOCK_C[0] - 23, o[1] + 1, o[2] + KNOCK_C[1] + k, o[0] + KNOCK_C[0] - 23, o[1] + 3, o[2] + KNOCK_C[1] + k, "Net")
			h.rect(o[0] + KNOCK_C[0] + 23, o[1] + 1, o[2] + KNOCK_C[1] + k, o[0] + KNOCK_C[0] + 23, o[1] + 3, o[2] + KNOCK_C[1] + k, "Net")
		}
		for (let cx = -1; cx <= 1; cx += 2)
			for (let cz = -1; cz <= 1; cz += 2) {
				const lx = o[0] + KNOCK_C[0] + cx * 22, lz = o[2] + KNOCK_C[1] + cz * 22
				h.rect(lx, o[1] + 1, lz, lx, o[1] + 7, lz, B.LOBBY_PILLAR)
				h.block1(lx, o[1] + 8, lz, B.LOBBY_LAMP)
			}
		h.rect(o[0] + KNOCK_C[0] + 8, o[1] + 1, o[2] + KNOCK_C[1] + 21, o[0] + KNOCK_C[0] + 16, o[1] + 1, o[2] + KNOCK_C[1] + 21, B.BENCH)
		// 盗塁用ダイヤモンド（一塁→二塁→三塁）
		area(5, RZ - 54, 44, RZ - 18, B.AREA_FLOOR)
		h.rect(o[0] + 37, o[1], o[2] + RZ - 50, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		h.rect(o[0] + 10, o[1], o[2] + RZ - 24, o[0] + 39, o[1], o[2] + RZ - 22, B.DIRT)
		const bs = [STEAL.b1, STEAL.b2, STEAL.b3]
		for (let i = 0; i < bs.length; i++) h.block1(o[0] + Math.floor(bs[i][0]), o[1] + 1, o[2] + Math.floor(bs[i][1]), "White Concrete Slab")
		for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) h.block1(o[0] + Math.floor(STEAL.p[0]) + dx, o[1], o[2] + Math.floor(STEAL.p[1]) + dz, B.DIRT)
		// 盗塁場：照明とベンチ
		const sl = [[6, RZ - 53], [43, RZ - 53], [6, RZ - 19], [43, RZ - 19]]
		for (let i = 0; i < sl.length; i++) {
			h.rect(o[0] + sl[i][0], o[1] + 1, o[2] + sl[i][1], o[0] + sl[i][0], o[1] + 6, o[2] + sl[i][1], B.LOBBY_PILLAR)
			h.block1(o[0] + sl[i][0], o[1] + 7, o[2] + sl[i][1], B.LOBBY_LAMP)
		}
		h.rect(o[0] + 7, o[1] + 1, o[2] + RZ - 30, o[0] + 7, o[1] + 1, o[2] + RZ - 40, B.BENCH)
	}

	// ---------------- 共通：開始・終了・報酬 ----------------
	function start(pid, id) {
		const g = BY_ID[id]
		if (!g) return
		if (!Field.isReady()) {
			UI.msg(pid, L(pid, "⚾ 球場の準備中です", "⚾ The stadium is still being built"), "#ffd84a")
			return
		}
		if (sessions[pid]) stop(pid, true)
		if (!g.field && areaUser[id] && areaUser[id] !== pid) {
			UI.msg(pid, title(g, pid) + L(pid, " は使用中です（", " is in use by ") + Game.name(areaUser[id]) + L(pid, "）", ""), "#ff9f9f")
			return
		}
		// 試合のメンバーは「打順待ち（攻撃中で打席・塁上にいない）」かカウントダウン中だけ遊べる
		if (Match.memberOf(pid) || Match.isWaiting(pid)) {
			if (g.field) {
				UI.msg(pid, L(pid, "⚾ 試合中はスタジアムを使う練習はできません", "⚾ Stadium practice isn't available during a match"), "#ff9f9f")
				return
			}
			if (!Match.canMinigame(pid)) {
				UI.msg(pid, L(pid, "⚾ 今は試合の出番です（守備・打席・塁上）", "⚾ You're needed in the match right now"), "#ff9f9f")
				return
			}
		} else Game.leaveRole(pid, true)
		const sess = { pid: pid, g: g, score: 0, combo: 0, maxCombo: 0, meshes: [], balls: [], t0: U.now(), state: "init", data: {} }
		if (g.field) {
			const ok = Game.startFieldPractice(pid, g.id === "hrderby" ? { type: g.id, cpuMode: "hrderby", strikeRate: 0.97 } : { type: g.id, cpuMode: "random", strikeRate: 0.7 })
			if (!ok) return
			sessions[pid] = sess
			sess.data = g.id === "hrderby" ? { left: 10, homers: 0, best: 0 } : { outs: 0, strikes: 0, hits: 0, pitches: 0 }
		} else {
			sessions[pid] = sess
			areaUser[id] = pid
			UI.setRole(pid, "mini")
			INIT[g.id](sess)
		}
		UI.msg(pid, "▶ " + title(g, pid) + "  " + L(pid, g.descJa, g.descEn), "#ffd84a")
		flash(pid, "middleTextUpper", g.ja + " スタート！", g.en + " - Start!", 1500)
		refresh(sess)
	}
	function stop(pid, silent) {
		const sess = sessions[pid]
		if (!sess) return
		delete sessions[pid]
		if (areaUser[sess.g.id] === pid) delete areaUser[sess.g.id]
		Bats.detach("pp" + pid)
		for (let i = sess.meshes.length - 1; i >= 0; i--) U.call("deleteEntity", [sess.meshes[i]])
		sess.meshes = []
		for (let j = 0; j < sess.balls.length; j++) if (Balls.get(sess.balls[j].id)) Balls.destroy(sess.balls[j], "minigame")
		sess.balls = []
		U.call("setClientOption", [pid, "middleTextTop", ""])
		if (sess.g.field) Game.endFieldPractice(pid)
		else {
			Game.restoreMove(pid)
			UI.setRole(pid, Match.memberOf(pid) || Match.isWaiting(pid) ? "team" : "none")
			if (!silent) Game.teleportLobby(pid)
		}
	}
	// 終了して報酬
	function finish(sess, bonusMult, extraJa, extraEn) {
		const pid = sess.pid
		if (!sessions[pid]) return
		const r = Profile.miniReward(pid, sess.g.id, Math.max(0, Math.round(sess.score)), (bonusMult || 1) * (sess.g.rw || 1))
		const S = CFG.SOUNDS
		sound(pid, r.best ? S.LEVELUP : S.UI)
		flash(pid, "middleTextUpper", "終了！ スコア " + Math.round(sess.score), "Finished! Score " + Math.round(sess.score), 2500)
		UI.msg(pid, "🏁 " + title(sess.g, pid) + L(pid, " スコア ", " score ") + Math.round(sess.score) + (extraJa ? " / " + L(pid, extraJa, extraEn) : "") + L(pid, "  最大コンボ ", "  max combo ") + sess.maxCombo, "#ffd84a")
		UI.msg(pid, "💰 +" + r.coin + L(pid, "コイン  ", " coins  ") + "⭐ +" + r.xp + "XP  (" + L(pid, "調子 ", "condition ") + Profile.condName(pid) + " x" + U.round1(r.mult) + ")" + (r.best ? L(pid, "  🏆 自己ベスト更新！", "  🏆 New personal best!") : L(pid, "  自己ベスト ", "  best ") + r.prev), "#7cff6b")
		// ロビー全体のハイスコア
		const key = "bb_hs_" + sess.g.id
		const cur = String(U.call("getLobbyDbValue", [key], "") || "")
		const curScore = Number(cur.split("|")[0]) || 0
		if (sess.score > curScore) {
			U.call("setLobbyDbValue", [key, Math.round(sess.score) + "|" + Game.name(pid)])
			L_each(function (p) {
				U.call("sendMessage", [p, "🏆 " + Game.name(pid) + L(p, " が ", " set a new record in ") + title(sess.g, p) + L(p, " の新記録！ ", ": ") + Math.round(sess.score), { color: "#ffd84a" }])
			})
		}
		const id = sess.pid
		U.after(1500, function () {
			if (sessions[id] === sess) stop(id, false)
		})
		sess.state = "done"
	}
	function hiscore(id) {
		const cur = String(U.call("getLobbyDbValue", ["bb_hs_" + id], "") || "")
		if (!cur) return null
		const p = cur.split("|")
		return { score: Number(p[0]) || 0, name: p.slice(1).join("|") }
	}
	// 成功/失敗 → コンボと調子
	function hit(sess, points) {
		sess.combo++
		sess.maxCombo = Math.max(sess.maxCombo, sess.combo)
		Profile.onAttempt(sess.pid, true)
		const mult = Math.min(M.COMBO_MAX, 1 + (sess.combo - 1) * M.COMBO_STEP)
		const gain = Math.round(points * mult)
		sess.score += gain
		if (sess.combo >= 2) U.call("sendFlyingMiddleMessage", [sess.pid, sess.combo + L(sess.pid, " コンボ！ +", " combo! +") + gain, 40, 900])
		return gain
	}
	function miss(sess) {
		sess.combo = 0
		Profile.onAttempt(sess.pid, false)
	}
	function refresh(sess) {
		const pid = sess.pid
		const d = sess.data
		let info = title(sess.g, pid) + "  " + L(pid, "スコア ", "Score ") + Math.round(sess.score) + "  " + L(pid, "コンボ ", "Combo ") + sess.combo
		if (d.left !== undefined) info += "  " + L(pid, "残り ", "Left ") + d.left
		if (d.outs !== undefined) info += "  " + L(pid, "アウト ", "Outs ") + d.outs
		const hs = hiscore(sess.g.id)
		if (hs) info += "  🏆" + hs.score + "(" + hs.name + ")"
		U.call("setClientOption", [pid, "middleTextTop", info])
	}

	// ---------------- 投球レーン共通 ----------------
	function lane(sess) {
		const i = sess.g.lane
		const x = Field.home()[0] + LANE_X[i]
		const gt = Field.groundTop()
		const pz = Field.home()[2] + LANE_PLATE_Z
		return {
			x: x,
			plateZ: pz,
			gt: gt,
			stand: [x, gt + 0.5, pz + 18.44 + 0.3],
			release: function (hand) {
				return [x + hand * CFG.PITCH.RELEASE_SIDE, gt + 0.5 + CFG.PITCH.RELEASE_HEIGHT, pz + 18.44 - CFG.PITCH.RELEASE_FORWARD]
			},
			zone: { cx: x, cy: gt + (CFG.ZONE.BOTTOM + CFG.ZONE.TOP) / 2, halfW: CFG.ZONE.WIDTH / 2, halfH: (CFG.ZONE.TOP - CFG.ZONE.BOTTOM) / 2, bottom: gt + CFG.ZONE.BOTTOM, top: gt + CFG.ZONE.TOP },
		}
	}
	function setupLane(sess, zoneFrame) {
		const pid = sess.pid
		const g = lane(sess)
		sess.lane = g
		sess.sel = 0
		U.call("setPosition", [pid, g.stand[0], g.stand[1], g.stand[2]])
		U.call("setClientOptions", [pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
		U.call("setCameraDirection", [pid, [0, -0.08, -1]])
		sess.aimId = mesh(sess, 0.07, 0.07, 0.01, [g.x, g.zone.cy, g.plateZ + 0.3], [255, 40, 40])
		if (zoneFrame) {
			const z = g.zone
			const W = [255, 255, 255]
			const T = 0.015
			const zz = g.plateZ
			const bar = function (a, b) {
				mesh(sess, Math.max(Math.abs(b[0] - a[0]), T), Math.max(Math.abs(b[1] - a[1]), T), T, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zz], W)
			}
			bar([z.cx - z.halfW, z.bottom], [z.cx + z.halfW, z.bottom])
			bar([z.cx - z.halfW, z.top], [z.cx + z.halfW, z.top])
			bar([z.cx - z.halfW, z.bottom], [z.cx - z.halfW, z.top])
			bar([z.cx + z.halfW, z.bottom], [z.cx + z.halfW, z.top])
		}
		mesh(sess, 0.432, 0.04, 0.3, [g.x, g.gt + 0.02, g.plateZ], [245, 245, 245], [120, 120, 120])
		pitchHud(sess)
	}
	function currentDef(sess) {
		const rep = Pitching.repertoire(sess.pid)
		return rep[((sess.sel % rep.length) + rep.length) % rep.length]
	}
	function pitchHud(sess) {
		const d = currentDef(sess)
		U.call("setClientOption", [sess.pid, "crosshairText", [{ str: "▶ " + Pitches.nameOf(d, sess.pid) + "  " + d.speed + "km/h", style: { color: "#ffd84a", fontWeight: "bold" } }, { str: L(sess.pid, "  ←→で球種", "  ←→ pitch"), style: { color: "#cccccc" } }]])
	}
	function updateAim(sess) {
		const g = sess.lane
		const f = U.call("getPlayerFacingInfo", [sess.pid], null)
		if (!f || !f.camPos || !f.dir || f.dir[2] > -0.05) return
		const s = (g.plateZ - f.camPos[2]) / f.dir[2]
		const x = U.clamp(f.camPos[0] + f.dir[0] * s, g.x - 0.9, g.x + 0.9)
		const y = U.clamp(f.camPos[1] + f.dir[1] * s, g.gt + 0.1, g.gt + 1.9)
		sess.aim = [x, y, g.plateZ]
		if (sess.aimId !== null) U.call("setPosition", [sess.aimId, x, y + CFG.MESH_Y_OFFSET, g.plateZ + 0.3])
	}
	// レーンで1球投げる。到達時に onArrive(arrive, traj, def)
	function laneThrow(sess, onArrive) {
		const t = U.now()
		if (sess.inFlight || t < (sess.nextAt || 0)) return false
		if (!sess.aim) updateAim(sess)
		if (!sess.aim) return false
		const pid = sess.pid
		const def = currentDef(sess)
		const hand = Pitching.hand(pid)
		const sc = CFG.PITCH.CONTROL_SCATTER * Profile.condMult(pid, "CONTROL_MULT")
		const target = [sess.aim[0] + U.rand(-sc, sc), sess.aim[1] + U.rand(-sc, sc), sess.lane.plateZ]
		const rel = sess.lane.release(hand)
		const traj = Pitches.buildTrajectory(def, { release: rel, target: target, hand: hand })
		const rec = Balls.spawn(rel, { trailColor: Pitches.color(def) })
		if (!rec) return false
		sess.balls.push(rec)
		sess.inFlight = true
		let arrived = false
		const t0 = t
		rec.update = function (r, now) {
			const p = Pitches.progressAt(traj, now - t0)
			if (!arrived && p >= 1) {
				arrived = true
				try {
					onArrive(traj.arrive, traj, def)
				} catch (e) {
					U.warn("mini.arrive", e)
				}
			}
			if (p >= traj.pEnd) {
				Balls.destroy(r, "caught")
				return
			}
			Balls.move(r, Pitches.pointAt(traj, p))
			Balls.trail(r)
		}
		rec.onDestroy.push(function () {
			sess.inFlight = false
			sess.nextAt = U.now() + 450
			const i = sess.balls.indexOf(rec)
			if (i !== -1) sess.balls.splice(i, 1)
		})
		const S = CFG.SOUNDS.RELEASE
		U.call("playSound", [pid, S[0], S[1], S[2]])
		return true
	}

	// ---------------- 1. 的あて ----------------
	const INIT = {}
	const TICK = {}
	const CLICK = {}
	const CELL = 0.3
	INIT.target = function (sess) {
		setupLane(sess, false)
		const g = sess.lane
		sess.data = { left: 12, panels: [] }
		const cols = [[255, 80, 80], [255, 170, 60], [255, 240, 80], [120, 230, 90], [80, 200, 255], [120, 120, 255], [200, 110, 255], [255, 120, 200], [240, 240, 240]]
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) {
				const cx = g.x + (c - 1) * CELL
				const cy = g.zone.cy + (1 - r) * CELL
				const id = mesh(sess, CELL - 0.03, CELL - 0.03, 0.04, [cx, cy, g.plateZ], cols[r * 3 + c], cols[r * 3 + c])
				sess.data.panels.push({ r: r, c: c, cx: cx, cy: cy, id: id, alive: true })
			}
		}
		// 外枠
		mesh(sess, CELL * 3 + 0.1, 0.05, 0.05, [g.x, g.zone.cy + CELL * 1.5 + 0.03, g.plateZ - 0.03], [30, 30, 30])
		mesh(sess, CELL * 3 + 0.1, 0.05, 0.05, [g.x, g.zone.cy - CELL * 1.5 - 0.03, g.plateZ - 0.03], [30, 30, 30])
	}
	CLICK.target = function (sess) {
		if (sess.data.left <= 0) return
		const ok = laneThrow(sess, function (a) {
			const d = sess.data
			d.left--
			const hits = []
			for (let i = 0; i < d.panels.length; i++) {
				const p = d.panels[i]
				if (!p.alive) continue
				const ex = Math.abs(a[0] - p.cx) - CELL / 2,
					ey = Math.abs(a[1] - p.cy) - CELL / 2
				// ボール半径分の当たり判定 → 境目なら2枚抜き
				if (ex <= CFG.BALL.SIZE * 0.35 && ey <= CFG.BALL.SIZE * 0.35) hits.push(p)
			}
			if (hits.length === 0) {
				miss(sess)
				flash(sess.pid, "middleTextUpper", "はずれ…", "Miss...", 800)
			} else {
				for (let j = 0; j < hits.length; j++) {
					hits[j].alive = false
					delMesh(sess, hits[j].id)
				}
				sound(sess.pid, CFG.SOUNDS.HIT_RING, 1.2)
				if (hits.length >= 2) {
					hit(sess, 30 * hits.length)
					flash(sess.pid, "middleTextUpper", hits.length + "枚抜き！！", hits.length + " panels at once!!", 1200)
				} else {
					hit(sess, 10)
					flash(sess.pid, "middleTextUpper", "ヒット！", "Hit!", 700)
				}
			}
			const alive = d.panels.filter(function (p) {
				return p.alive
			}).length
			if (alive === 0) {
				sess.score += 100 + d.left * 15
				flash(sess.pid, "middleTextUpper", "パーフェクト！！！", "PERFECT!!!", 2200)
				U.call("playParticleEffect", [{ presetId: "yellowFirecrackerLarge", pos1: a, pos2: [a[0] + 1, a[1] + 1, a[2] + 1] }])
				finish(sess, 1.2, "パーフェクト", "Perfect")
			} else if (d.left <= 0) finish(sess, 1, "残り " + alive + " 枚", alive + " panels left")
			refresh(sess)
		})
		if (!ok) return
	}

	// ---------------- 5. ブルペン ----------------
	INIT.bullpen = function (sess) {
		setupLane(sess, true)
		sess.data = { left: 10 }
		newMitt(sess)
	}
	function newMitt(sess) {
		const g = sess.lane
		const u = U.pick([-1, 0, 1]),
			w = U.pick([-1, 0, 1])
		sess.data.target = [g.x + u * g.zone.halfW * 0.7, g.zone.cy + w * g.zone.halfH * 0.7, g.plateZ]
		if (sess.data.mittId) delMesh(sess, sess.data.mittId)
		sess.data.mittId = mesh(sess, 0.2, 0.2, 0.06, [sess.data.target[0], sess.data.target[1], g.plateZ - 0.25], [150, 90, 40], [90, 50, 20])
	}
	CLICK.bullpen = function (sess) {
		if (sess.data.left <= 0) return
		laneThrow(sess, function (a, traj) {
			const d = sess.data
			d.left--
			const dist = Math.hypot(a[0] - d.target[0], a[1] - d.target[1])
			const speedBonus = Math.max(0, traj.kmh - 130) * 0.5
			sound(sess.pid, CFG.SOUNDS.CATCH, dist < 0.08 ? 1.4 : 1)
			if (dist < 0.08) {
				hit(sess, 30 + speedBonus)
				flash(sess.pid, "middleTextUpper", "ビタッ！！ " + traj.kmh + "km/h", "Bullseye!! " + traj.kmh + "km/h", 1100)
			} else if (dist < 0.18) {
				hit(sess, 15 + speedBonus)
				flash(sess.pid, "middleTextUpper", "ナイスボール " + traj.kmh + "km/h", "Nice pitch " + traj.kmh + "km/h", 900)
			} else if (dist < 0.3) {
				sess.score += 5
				miss(sess)
				flash(sess.pid, "middleTextUpper", "おしい", "Close", 800)
			} else {
				miss(sess)
				flash(sess.pid, "middleTextUpper", "ミットが動いた…", "Missed the mitt...", 800)
			}
			if (d.left <= 0) finish(sess, 1)
			else newMitt(sess)
			refresh(sess)
		})
	}

	// ---------------- 3. 実践投球練習（CPU打者） ----------------
	INIT.pitchprac = function (sess) {
		setupLane(sess, true)
		const g = sess.lane
		sess.data = { outs: 0, b: 0, s: 0, k: 0, hits: 0, runners: 0 }
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, "CPU"], null)
		if (id !== null && id !== undefined) {
			sess.meshes.push(id)
			U.call("setPosition", [id, g.x + 0.95, g.gt, g.plateZ])
			U.call("setEntityRotation", [id, 0, -Math.PI / 2, 0])
			Bats.attachNpc("pp" + sess.pid, id, [g.x + 0.95, g.gt, g.plateZ], 1)
		}
	}
	CLICK.pitchprac = function (sess) {
		if (sess.data.outs >= 3) return
		laneThrow(sess, function (a, traj, def) {
			const d = sess.data
			const pid = sess.pid
			const z = sess.lane.zone
			const nx = (a[0] - z.cx) / z.halfW,
				ny = (a[1] - z.cy) / z.halfH
			const inZone = Math.abs(nx) <= 1.1 && Math.abs(ny) <= 1.1
			const edge = Math.min(1, Math.max(Math.abs(nx), Math.abs(ny)))
			const stuff = U.clamp((traj.kmh - 120) / 40 + (Math.abs(def.h) + Math.abs(def.v)) * 0.4 + (def.s || 0) * 0.4, 0, 1.5)
			const chase = Math.max(0.05, 0.35 - (Math.max(Math.abs(nx), Math.abs(ny)) - 1) * 0.5 + (def.v < -0.6 ? 0.15 : 0))
			const swing = Math.random() < (inZone ? 0.78 : chase)
			if (swing) Bats.swingNpc("pp" + pid)
			let msgJa = "",
				msgEn = ""
			if (!swing) {
				if (inZone) {
					d.s++
					msgJa = "見逃しストライク"
					msgEn = "Called strike"
				} else {
					d.b++
					msgJa = "ボール"
					msgEn = "Ball"
				}
			} else {
				const contact = U.clamp(0.82 - stuff * 0.3 - edge * 0.2 - (inZone ? 0 : 0.25), 0.15, 0.9)
				if (Math.random() > contact) {
					d.s++
					msgJa = "空振り！"
					msgEn = "Swing and miss!"
				} else if (Math.random() < 0.38) {
					if (d.s < 2) d.s++
					msgJa = "ファウル"
					msgEn = "Foul"
				} else {
					const hitP = U.clamp(0.36 - stuff * 0.12 + (1 - edge) * 0.12, 0.08, 0.5)
					if (Math.random() < hitP) {
						d.hits++
						d.runners++
						d.b = 0
						d.s = 0
						miss(sess)
						sess.score -= 10
						const hr = Math.random() < 0.12 * (1 - edge) + 0.02
						msgJa = hr ? "打たれた…ホームラン" : "ヒットを打たれた"
						msgEn = hr ? "Gave up a home run..." : "Gave up a hit"
						if (hr) sess.score -= 20
					} else {
						d.outs++
						d.b = 0
						d.s = 0
						hit(sess, 20)
						msgJa = U.pick(["ショートゴロ！アウト", "センターフライ！アウト", "セカンドゴロ！アウト", "サードライナー！アウト"])
						msgEn = U.pick(["Groundout to short!", "Flyout to center!", "Groundout to second!", "Lineout to third!"])
					}
				}
			}
			if (d.s >= 3) {
				d.outs++
				d.k++
				d.s = 0
				d.b = 0
				hit(sess, 35)
				msgJa = "三振！！"
				msgEn = "STRIKEOUT!!"
				sound(pid, CFG.SOUNDS.STRIKEOUT)
			} else if (d.b >= 4) {
				d.runners++
				d.b = 0
				d.s = 0
				miss(sess)
				sess.score -= 5
				msgJa = "フォアボール"
				msgEn = "Walk"
			}
			flash(pid, "middleTextUpper", msgJa, msgEn, 1000)
			flash(pid, "middleTextLower", "B" + d.b + " S" + d.s + " O" + d.outs + "  " + Pitches.nameOf(def, pid) + " " + traj.kmh + "km/h", 1400)
			if (d.outs >= 3) finish(sess, 1 + d.k * 0.05, d.k + "奪三振 / 被安打" + d.hits, d.k + " K / " + d.hits + " hits")
			else if (d.runners >= 5) finish(sess, 0.7, "KO…（走者5人）", "Knocked out (5 runners)")
			refresh(sess)
		})
	}

	// ---------------- 2・4. スタジアムの打撃系 ----------------
	function onFieldResult(pid, res) {
		const sess = sessions[pid]
		if (!sess || !sess.g.field || sess.state === "done") return
		const d = sess.data
		if (sess.g.id === "hrderby") {
			// ボール球は数えない（見逃せばOK）
			if (res.kind === "ball") return
			d.left--
			if (res.kind === "hr") {
				d.homers++
				d.best = Math.max(d.best, res.distM || 0)
				hit(sess, 100 + Math.max(0, (res.distM || 0) - 100))
				if (sess.combo >= 2) flash(pid, "middleTextLower", sess.combo + "連続ホームラン！！", sess.combo + " homers in a row!!", 1800)
			} else miss(sess)
			if (d.left <= 0) finish(sess, 1, d.homers + "本 / 最長 " + d.best + "m", d.homers + " HR / longest " + d.best + "m")
		} else {
			d.pitches++
			if (res.kind === "ball") {
				// 見逃しボールは何もしない
			} else if (res.kind === "strike" || res.kind === "foul") {
				if (res.kind === "strike" || d.strikes < 2) d.strikes++
				if (d.strikes >= 3) {
					d.outs++
					d.strikes = 0
					miss(sess)
					flash(pid, "middleTextUpper", "三振… " + d.outs + "アウト", "Strikeout... " + d.outs + " out", 1200)
				}
			} else if (res.kind === "out") {
				d.outs++
				d.strikes = 0
				miss(sess)
			} else {
				d.hits++
				d.strikes = 0
				hit(sess, { single: 10, double: 20, triple: 30, hr: 50 }[res.kind] || 10)
			}
			if (d.outs >= 3 || d.pitches >= 40) finish(sess, 1, d.hits + "安打", d.hits + " hits")
		}
		refresh(sess)
	}

	// ---------------- 6. ノック ----------------
	INIT.knock = function (sess) {
		const c = A(KNOCK_C[0], KNOCK_C[1])
		U.call("setPosition", [sess.pid, c[0], c[1], c[2]])
		U.call("setClientOptions", [sess.pid, { speedMultiplier: 1.2, canChange: false }])
		sess.data = { left: 10, phase: "wait", nextAt: U.now() + 1500 }
		U.call("setClientOption", [sess.pid, "crosshairText", ""])
	}
	function knockBall(sess) {
		const d = sess.data
		const home = A(KNOCK_C[0], KNOCK_C[1] - 21, 1)
		const tgt = A(KNOCK_C[0] + U.rand(-17, 17), KNOCK_C[1] + U.rand(-12, 14))
		const type = U.pick(["ground", "liner", "fly", "fly"])
		const la = type === "ground" ? U.rand(-4, 4) : type === "liner" ? U.rand(10, 16) : U.rand(38, 62)
		// 目標付近に落ちる初速を探す
		const dx = tgt[0] - home[0],
			dz = tgt[2] - home[2]
		const horiz = Math.sqrt(dx * dx + dz * dz)
		let v = type === "ground" ? 26 : Math.sqrt((horiz * 9.8) / Math.max(0.2, Math.sin(U.deg2rad(2 * la)))) * 1.08
		v = U.clamp(v, 12, 34)
		const lr = U.deg2rad(la)
		const vel = [(dx / horiz) * v * Math.cos(lr), v * Math.sin(lr), (dz / horiz) * v * Math.cos(lr)]
		const rec = Balls.spawn(home, { trailColor: [255, 255, 255] })
		if (!rec) return
		sess.balls.push(rec)
		d.phase = "ball"
		d.ballAt = U.now()
		d.landed = false
		d.rec = rec
		U.call("broadcastSound", [CFG.SOUNDS.HIT[0], 0.8, 1.1, { playerIdOrPos: home, maxHearDist: 60, refDistance: 10 }])
		flash(sess.pid, "middleTextUpper", type === "fly" ? "フライ！" : type === "liner" ? "ライナー！" : "ゴロ！", type === "fly" ? "Fly ball!" : type === "liner" ? "Line drive!" : "Grounder!", 900)
		rec.update = function (r, now, dt) {
			const sec = Math.min(dt, 100) / 1000
			Batting.stepPhysics(vel, sec)
			const p = U.add(r.pos, U.mul(vel, sec))
			const gt = Field.groundTop() + CFG.BALL.SIZE / 2
			if (p[1] <= gt) {
				p[1] = gt
				d.landed = true
				vel[1] = Math.abs(vel[1]) * 0.35
				vel[0] *= 0.75
				vel[2] *= 0.75
			}
			Balls.move(r, p)
			Balls.trail(r, [255, 255, 255], 3, 0.25)
			// 捕球判定：プレイヤーの近く & 低い位置
			const pp = U.call("getPosition", [sess.pid], null)
			if (pp && d.phase === "ball") {
				const hd = Math.hypot(pp[0] - p[0], pp[2] - p[2])
				if (hd < 1.7 && p[1] - pp[1] < 2.4) {
					const secs = (now - d.ballAt) / 1000
					d.phase = "throw"
					d.catchAt = now
					d.catchPts = (d.landed ? 10 : 25) + Math.max(0, 6 - secs) * 3
					sound(sess.pid, CFG.SOUNDS.CATCH)
					flash(sess.pid, "middleTextUpper", d.landed ? "捕球！ 赤い的へ向いてクリックで送球" : "ナイスキャッチ！！ 赤い的へ送球！", d.landed ? "Got it! Face the red target and click to throw" : "Great catch!! Throw to the red target!", 1500)
					Balls.destroy(r, "caught")
				}
			}
			if (now - d.ballAt > 7000 && d.phase === "ball") {
				d.phase = "wait"
				d.left--
				d.nextAt = now + 1000
				miss(sess)
				flash(sess.pid, "middleTextUpper", "取れなかった…", "Couldn't get it...", 900)
				Balls.destroy(r, "missed")
				if (d.left <= 0) finish(sess, 1)
				refresh(sess)
			}
		}
	}
	TICK.knock = function (sess, t) {
		const d = sess.data
		if (d.phase === "wait" && t >= d.nextAt && d.left > 0) knockBall(sess)
		if (d.phase === "throw" && t - d.catchAt > 6000) {
			d.phase = "wait"
			d.left--
			d.nextAt = t + 800
			miss(sess)
			flash(sess.pid, "middleTextUpper", "送球が遅い！", "Too slow to throw!", 900)
			if (d.left <= 0) finish(sess, 1)
			refresh(sess)
		}
	}
	CLICK.knock = function (sess) {
		const d = sess.data
		if (d.phase !== "throw") return
		const f = U.call("getPlayerFacingInfo", [sess.pid], null)
		const pp = U.call("getPosition", [sess.pid], null)
		if (!f || !pp) return
		const tgt = A(KNOCK_C[0], KNOCK_C[1] + 22, 2)
		const to = U.sub(tgt, [pp[0], pp[1] + 1.5, pp[2]])
		const ang = U.rad2deg(Math.acos(U.clamp((to[0] * f.dir[0] + to[1] * f.dir[1] + to[2] * f.dir[2]) / U.len(to), -1, 1)))
		const quick = Math.max(0, 3 - (U.now() - d.catchAt) / 1000) * 5
		d.left--
		d.phase = "wait"
		d.nextAt = U.now() + 1200
		// 送球の見た目（目標へ一直線）
		const rec = Balls.spawn([pp[0], pp[1] + 1.5, pp[2]], { trailColor: [255, 220, 120] })
		if (rec) {
			sess.balls.push(rec)
			const from = rec.pos.slice()
			const t0 = U.now()
			const dur = 500 + U.len(to) * 12
			const end = ang < 12 ? tgt : U.add(from, U.mul(U.sub([f.camPos[0] + f.dir[0] * 30, f.camPos[1] + f.dir[1] * 30, f.camPos[2] + f.dir[2] * 30], from), 1))
			rec.update = function (r, now) {
				const k = (now - t0) / dur
				if (k >= 1) return Balls.destroy(r, "thrown")
				const p = [from[0] + (end[0] - from[0]) * k, from[1] + (end[1] - from[1]) * k + Math.sin(Math.PI * k) * 1.2, from[2] + (end[2] - from[2]) * k]
				Balls.move(r, p)
				Balls.trail(r, [255, 220, 120], 3, 0.25)
			}
		}
		if (ang < 6) {
			hit(sess, d.catchPts + 20 + quick)
			flash(sess.pid, "middleTextUpper", "ストライク送球！！", "Perfect throw!!", 1100)
		} else if (ang < 12) {
			hit(sess, d.catchPts + 8 + quick)
			flash(sess.pid, "middleTextUpper", "ナイス送球！", "Nice throw!", 900)
		} else {
			sess.score += Math.round(d.catchPts / 2)
			miss(sess)
			flash(sess.pid, "middleTextUpper", "悪送球…", "Bad throw...", 900)
		}
		if (d.left <= 0) U.after(700, function () {
			finish(sess, 1)
		})
		refresh(sess)
	}

	// ---------------- 7. 盗塁 ----------------
	const LEAD_SAFE = 3.2 // これ以上リードしていると牽制でアウト
	INIT.steal = function (sess) {
		sess.data = { left: 5, base: 1, phase: "reset", outs: 0, safe: 0 }
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, L(sess.pid, "CPU投手", "CPU Pitcher")], null)
		if (id !== null && id !== undefined) {
			sess.meshes.push(id)
			const p = A(STEAL.p[0], STEAL.p[1])
			U.call("setPosition", [id, p[0], p[1], p[2]])
		}
		U.call("setClientOptions", [sess.pid, { speedMultiplier: 1.4, canChange: false }])
		U.call("setClientOption", [sess.pid, "crosshairText", ""])
		resetSteal(sess)
	}
	function basePos(n) {
		const b = n === 1 ? STEAL.b1 : n === 2 ? STEAL.b2 : STEAL.b3
		return A(b[0], b[1], 1)
	}
	function resetSteal(sess) {
		const d = sess.data
		const p = basePos(d.base)
		U.call("setPosition", [sess.pid, p[0], p[1], p[2]])
		d.phase = "lead"
		d.decideAt = U.now() + U.rand(1800, 4200)
		d.pickoffs = 0
		flash(sess.pid, "middleTextLower", "リードを取って、投球モーションでスタート！（離れすぎると牽制アウト）", "Take a lead, run on the pitch! (Too big a lead = picked off)", 2500)
	}
	function distToBase(sess, n) {
		const pp = U.call("getPosition", [sess.pid], null)
		if (!pp) return 0
		const b = basePos(n)
		return Math.hypot(pp[0] - b[0], pp[2] - b[2])
	}
	function stealResult(sess, safe, reaction) {
		const d = sess.data
		d.left--
		d.phase = "result"
		if (safe) {
			d.safe++
			const bonus = Math.max(0, (0.8 - reaction) * 40)
			hit(sess, 30 + bonus + (d.base === 2 ? 10 : 0))
			flash(sess.pid, "middleTextUpper", "セーフ！！（スタート " + U.round1(reaction) + "秒）", "SAFE!! (jump " + U.round1(reaction) + "s)", 1500)
			sound(sess.pid, CFG.SOUNDS.CHEER)
			d.base = d.base === 1 ? 2 : d.base === 2 ? 3 : 1
		} else {
			d.outs++
			miss(sess)
			sound(sess.pid, CFG.SOUNDS.STRIKEOUT)
			d.base = 1
		}
		refresh(sess)
		if (d.left <= 0) finish(sess, 1, d.safe + "回成功", d.safe + " steals")
		else
			U.after(1500, function () {
				if (sessions[sess.pid] === sess) resetSteal(sess)
			})
	}
	TICK.steal = function (sess, t) {
		const d = sess.data
		const lead = distToBase(sess, d.base)
		if (d.phase === "lead") {
			// モーション前に走り出したら牽制で刺される
			if (lead > 6) {
				flash(sess.pid, "middleTextUpper", "フライング！牽制でアウト", "Ran too early! Picked off", 1500)
				return stealResult(sess, false, 0)
			}
			if (t >= d.decideAt) {
				const pickoff = d.pickoffs < 2 && Math.random() < (lead > 2.5 ? 0.55 : 0.3)
				if (pickoff) {
					d.pickoffs++
					sound(sess.pid, CFG.SOUNDS.CATCH)
					if (lead > LEAD_SAFE) {
						flash(sess.pid, "middleTextUpper", "牽制！ アウト！", "Pickoff! OUT!", 1500)
						return stealResult(sess, false, 0)
					}
					flash(sess.pid, "middleTextUpper", "牽制！ セーフ（帰塁OK）", "Pickoff throw - safe!", 1000)
					d.decideAt = t + U.rand(1500, 3500)
				} else {
					d.phase = "run"
					d.motionAt = t
					d.leadAtMotion = lead
					d.startAt = 0
					// 捕手の送球が届くまで（塁間 27.43m を基準に、リードの分だけ短い）
					d.throwAt = t + 3400
					sound(sess.pid, CFG.SOUNDS.RELEASE)
					flash(sess.pid, "middleTextUpper", "投球モーション！ GO！", "Pitch! GO!", 900)
				}
			}
		} else if (d.phase === "run") {
			if (!d.startAt && lead > d.leadAtMotion + 0.8) d.startAt = t
			const nb = d.base === 3 ? 1 : d.base + 1
			if (d.base <= 2 && distToBase(sess, nb) < 1.4) return stealResult(sess, true, d.startAt ? (d.startAt - d.motionAt) / 1000 : 1)
			if (t >= d.throwAt) {
				flash(sess.pid, "middleTextUpper", d.startAt ? "タッチアウト！" : "スタートしなかった", d.startAt ? "Tagged out!" : "You didn't run", 1300)
				if (!d.startAt) {
					d.left--
					d.phase = "result"
					refresh(sess)
					if (d.left <= 0) finish(sess, 1, d.safe + "回成功", d.safe + " steals")
					else
						U.after(1200, function () {
							if (sessions[sess.pid] === sess) resetSteal(sess)
						})
					return
				}
				return stealResult(sess, false, 0)
			}
		}
	}

	// ---------------- 入力・tick ----------------
	function onClick(pid) {
		const sess = sessions[pid]
		if (!sess || sess.state === "done" || !CLICK[sess.g.id]) return
		CLICK[sess.g.id](sess)
	}
	function cyclePitch(pid, dir) {
		const sess = sessions[pid]
		if (!sess || !sess.lane) return
		sess.sel += dir
		pitchHud(sess)
		sound(pid, CFG.SOUNDS.UI)
	}
	function tick(t) {
		for (const pid in sessions) {
			const sess = sessions[pid]
			try {
				if (sess.lane) updateAim(sess)
				if (TICK[sess.g.id] && sess.state !== "done") TICK[sess.g.id](sess, t)
			} catch (e) {
				U.warn("mini." + sess.g.id, e)
			}
		}
	}

	return {
		list: list,
		title: title,
		start: start,
		stop: stop,
		activeOf: activeOf,
		hiscore: hiscore,
		onClick: onClick,
		cyclePitch: cyclePitch,
		onFieldResult: onFieldResult,
		buildAreas: buildAreas,
		tick: tick,
		knownMeshIds: function () {
			let out = []
			for (const pid in sessions) out = out.concat(sessions[pid].meshes)
			return out
		},
	}
})()
