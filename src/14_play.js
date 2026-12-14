// =====================================================================
// 14_play.js — 打った後のプレーを本物の野球のように動かす（野球盤方式ではない）
//  - 打球の軌道（重力・空気抵抗・バウンド・転がり・フェンス跳ね返り）を最初に数値計算して path に持つ
//  - 野手は一人一人が自律的に動く:
//      追う野手 = 打球に最も早く追いつける野手（落下点/捕球点へ走る）
//      他の野手 = ベースカバー（一塁/二塁/三塁/本塁）・外野はバックアップ
//    捕球したら、アウトにできる走者（先の塁を優先）へ送球。間に合わなければ次の塁へ返球して止める
//  - 走者も一人一人が自律的に走る: 打者走者は一塁へ、押し出される走者は次の塁へ、
//    塁に着くたびに「守備がボールを次の塁へ送るのにかかる時間」と自分の足を比べて次の塁を狙う
//    フライが捕られたら帰塁（タッチアップ）→ 間に合いそうなら進塁（犠牲フライ）
//  - 結果は Batting.finishFor(s, res) → Game/Match へ。res.play に アウト数・得点・塁の状況
//  ※ ホームラン・ファウルは従来どおり Batting が処理（Play は始まらない）
// =====================================================================

const Play = (function () {
	const PC = CFG.PLAY
	let cur = null // 進行中のプレー
	let tmpMeshes = [] // このプレーのために作った一時メッシュ

	// ---------------- 座標 ----------------
	// 塁の位置（0=本塁 1=一塁 2=二塁 3=三塁 4=本塁）
	function basePt(k) {
		if (k <= 0 || k >= 4) return Field.home()
		return Field.basePos(k - 1)
	}
	function dist2(a, b) {
		const dx = a[0] - b[0],
			dz = a[2] - b[2]
		return Math.sqrt(dx * dx + dz * dz)
	}
	function runnerPos(prog) {
		const k = Math.max(0, Math.min(3, Math.floor(prog)))
		const f = U.clamp(prog - k, 0, 1)
		const a = basePt(k),
			b = basePt(k + 1)
		return [a[0] + (b[0] - a[0]) * f, Field.groundTop(), a[2] + (b[2] - a[2]) * f]
	}

	// ---------------- 打球の軌道を先に計算 ----------------
	function simulate(p0, v0) {
		const C = CFG.BAT
		const dt = PC.SIM_DT
		const gt = Field.groundTop()
		const r = CFG.BALL.SIZE / 2
		const p = p0.slice(),
			v = v0.slice()
		const out = []
		let air = true
		let firstLand = -1
		let foul = false
		let hr = false
		let dead = false
		let passed = false
		const n = Math.round(PC.SIM_S / dt)
		for (let i = 0; i < n; i++) {
			out.push({ p: p.slice(), air: air })
			if (dead) continue
			Batting.stepPhysics(v, dt)
			p[0] += v[0] * dt
			p[1] += v[1] * dt
			p[2] += v[2] * dt
			const pol = Field.polarOf(p)
			// フェンス
			if (!passed && Math.abs(pol.th) <= 45.4 && pol.r >= Field.fenceDist(pol.th) - 0.3) {
				if (p[1] > Field.fenceTopY() + 0.1) {
					if (air) hr = true
					passed = true
				} else {
					v[0] *= -0.3
					v[2] *= -0.3
					const back = out[out.length - 1].p
					p[0] = back[0]
					p[2] = back[2]
				}
			}
			if (hr) break
			// バックネットより後ろ・場外
			if (p[2] < Field.home()[2] + CFG.FIELD.BACKSTOP_Z || p[1] < gt - 6) {
				dead = true
				if (firstLand === -1) foul = true
				continue
			}
			// 地面
			if (p[1] <= gt + r) {
				p[1] = gt + r
				if (air) {
					air = false
					firstLand = out.length
					if (Math.abs(pol.th) > 45) {
						foul = true
						dead = true
					}
				}
				if (Math.abs(v[1]) > 1.2) {
					v[1] = Math.abs(v[1]) * C.BOUNCE
					v[0] *= C.ROLL_FRICTION
					v[2] *= C.ROLL_FRICTION
				} else {
					// 転がり（芝の摩擦で減速）
					v[1] = 0
					const sp = Math.sqrt(v[0] * v[0] + v[2] * v[2])
					const ns = Math.max(0, sp - PC.ROLL_DECEL * dt)
					if (sp > 0) {
						v[0] *= ns / sp
						v[2] *= ns / sp
					}
				}
			}
		}
		return { pts: out, firstLand: firstLand, foul: foul, hr: hr }
	}
	function ballAt(pl, t) {
		const pts = pl.path.pts
		const i = Math.min(pts.length - 1, Math.max(0, Math.floor((t - pl.t0) / 1000 / PC.SIM_DT)))
		return { i: i, p: pts[i].p, air: pts[i].air }
	}

	// ---------------- 開始 ----------------
	// s = Batting の打球状態。始めないときは false（ホームラン・ふつうのファウル・練習中）
	function start(s) {
		if (!PC.ENABLED || cur) return false
		if (!s.match && !Game.batter()) return false
		if (!s.match && Game.isPractice(s.pid)) return false
		const path = simulate(s.rec.pos, s.vel)
		if (path.hr) return false
		const setup = s.match ? Match.playSetup(s) : freeSetup(s)
		if (!setup) return false
		const pl = {
			s: s,
			t0: U.now(),
			path: path,
			fielders: setup.fielders,
			runners: [],
			outsBefore: setup.outs,
			outs: 0,
			outList: [], // {r, t, force}
			scorers: [], // {r, t}
			ball: { state: "loose", holder: null, thr: null, touched: false },
			caught: false, // フライを直接捕った
			firstBy: null, // 最初に触った野手
			throws: 0,
			ended: false,
			endAt: 0,
			killAt: 0,
			lastPlan: 0,
			cams: setup.cams || [],
			distM: 0,
		}
		// 一塁線/三塁線の外に落ちるファウル：捕れるフライだけプレー（ファウルフライ）
		if (path.foul) {
			const ic = bestIntercept(pl, 0, path.firstLand === -1 ? path.pts.length : path.firstLand)
			if (!ic || !path.pts[ic.i].air) return false
			pl.foulPop = true
		}
		// 走者（打者走者 + 塁上の走者）
		pl.runners.push(mkRunner(pl, setup.batter, 0, true))
		for (let i = 0; i < setup.runners.length; i++) pl.runners.push(mkRunner(pl, setup.runners[i], setup.runners[i].base + 1, false))
		markForces(pl)
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.steal) r.prog = r.start + 0.25 // 盗塁でスタートを切っていた
		}
		cur = pl
		s.play = pl
		Balls.setPhase(s.rec, "play")
		// 見やすく：光る打球と落下点マーカー
		if (PC.GLOW) pl.glow = mkBox(PC.GLOW_SIZE, PC.GLOW_SIZE, PC.GLOW_SIZE, [255, 230, 60], s.rec.pos)
		if (PC.MARKER && path.firstLand > 0 && path.pts[path.firstLand].air === false) {
			const lp = path.pts[path.firstLand].p
			pl.marker = mkBox(1.4, 0.06, 1.4, [255, 120, 30], [lp[0], Field.groundTop() + 0.04, lp[2]])
		}
		const fl = path.firstLand > 0 ? path.pts[path.firstLand].p : path.pts[path.pts.length - 1].p
		pl.distM = Math.round(Field.polarOf(fl).r * CFG.METERS_PER_BLOCK)
		plan(pl, U.now())
		for (let i = 0; i < pl.cams.length; i++) watchCam(pl.cams[i], s.rec.id)
		return true
	}
	function mkBox(w, h, d, col, pos) {
		const id = U.call("attemptCreateMeshEntity", ["Box", { width: w, height: h, depth: d, diffuseColor: col, emissiveColor: col, meshOffset: [0, 0, 0], hideDist: 200 }, ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1] + CFG.MESH_Y_OFFSET, pos[2]])
		tmpMeshes.push(id)
		return id
	}
	function mkPerson(pos, name) {
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1], pos[2]])
		tmpMeshes.push(id)
		return id
	}
	// 中継カメラ：打球と本塁が常に画面に入る
	function watchCam(pid, ballId) {
		U.call("setClientOption", [pid, "gameCamera", { mode: "frame", targets: [ballId, Field.home()], viewHeading: 0, viewElevation: 32, padding: 10, closestDistance: 18, furthestDistance: 150, blendInMs: 250 }])
	}
	// フリー打撃：守備は一時的な NPC（中級）
	function freeSetup(s) {
		const fs = CFG.FIELDERS
		const out = []
		const hp = Pitching.human()
		for (let i = 0; i < fs.length; i++) {
			const F = npcFielder(fs[i].pos, spotOf(fs[i].pos), 2, null)
			if (fs[i].pos === "P" && hp) {
				F.pid = hp
				F.mode = "A"
				F.needMesh = false
			}
			out.push(F)
		}
		out.push(npcFielder("C", spotOf("C"), 2, null))
		return {
			fielders: out,
			runners: [],
			batter: { m: null, pid: null, speed: Profile.eff("speed", 2), name: "" },
			outs: 0,
			cams: [],
		}
	}
	function spotOf(pos) {
		const hm = Field.home()
		if (pos === "C") return [hm[0], hm[1], hm[2] - 1.6]
		if (pos === "P") return Field.pitcherStand()
		const fs = CFG.FIELDERS
		for (let i = 0; i < fs.length; i++) {
			if (fs[i].pos !== pos) continue
			const a = U.deg2rad(fs[i].angle)
			return [hm[0] + fs[i].dist * Math.sin(a), hm[1], hm[2] + fs[i].dist * Math.cos(a)]
		}
		return hm
	}
	// lv: 旧ランク(0〜7) / mesh: 既存メッシュ（null なら作る）
	function npcFielder(pos, at, lv, mesh) {
		const F = { pos: pos, p: at.slice(), home: at.slice(), speed: Profile.eff("speed", lv), reach: PC.REACH * Profile.eff("defense", lv), arm: PC.THROW_SPEED * Profile.eff("arm", lv), react: PC.REACT_S, pid: null, mode: "npc", mesh: mesh, needMesh: mesh === null || mesh === undefined, name: "" }
		tuneRole(F)
		return F
	}
	// 守備位置ごとのクセ：投手は投げ終わりで反応が遅い・外野は打球判断に時間がかかる
	function tuneRole(F) {
		const R = PC.ROLE[F.pos]
		if (!R) return
		F.react += R.react || 0
		F.reach *= R.reach || 1
	}
	function mkRunner(pl, info, start, isBatter) {
		const r = { m: info.m, ref: info.ref || null, pid: info.pid || null, speed: info.speed, start: start, prog: start, target: start, state: "run", batter: isBatter, forced: false, steal: !!info.steal, mesh: null, tagged: false, mustReturn: false, delay: isBatter ? PC.RUN_START_S : 0, name: info.name || "" }
		// 人間の打者走者・NPC走者はメッシュで走らせる（人間の塁上走者は本人を動かす）
		if (isBatter || !r.pid) r.mesh = mkPerson(runnerPos(start), r.name)
		if (!isBatter && !r.pid && info.mesh) {
			U.call("deleteEntity", [info.mesh]) // 塁上に立っていた NPC 走者メッシュは走るメッシュに置き換え
		}
		return r
	}
	function markForces(pl) {
		const occ = {}
		for (let i = 0; i < pl.runners.length; i++) if (!pl.runners[i].batter) occ[pl.runners[i].start] = pl.runners[i]
		let chain = true
		for (let k = 1; k <= 3; k++) {
			const r = occ[k]
			if (!r) chain = false
			else r.forced = chain
		}
		pl.runners[0].forced = true
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			r.target = r.forced ? r.start + 1 : r.start
		}
	}

	// ---------------- 守備の判断 ----------------
	// 打球に最も早く追いつける野手（from〜to のサンプル）
	function bestIntercept(pl, from, to) {
		const pts = pl.path.pts
		const gt = Field.groundTop()
		const now = (U.now() - pl.t0) / 1000
		let best = null
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			for (let i = from; i < to; i++) {
				const b = pts[i]
				if (b.p[1] - gt > PC.CATCH_H) continue
				const t = i * PC.SIM_DT - now
				if (t < 0 || i * PC.SIM_DT < PC.MIN_FIELD_S) continue
				const d = dist2(F.p, b.p) - F.reach
				if (d <= coverable(F, t)) {
					if (!best || i < best.i) best = { f: F, i: i }
					break
				}
			}
		}
		return best
	}
	// 野手が今から t 秒で走れる距離（反応時間＋加速を考える）
	function coverable(F, t) {
		const A = PC.ACCEL_S
		const run0 = F.started ? F.runT || 0 : 0
		const tau = t - (F.started ? 0 : F.react)
		if (tau <= 0) return 0
		const full = function (x) {
			return x <= A ? (F.speed * x * x) / (2 * A) : F.speed * (x - A / 2)
		}
		return full(run0 + tau) - full(run0)
	}
	// 野手の役割（追う / カバー / バックアップ）を決め直す
	function plan(pl, t) {
		pl.lastPlan = t
		const now = ballAt(pl, t)
		let ic = bestIntercept(pl, now.i, pl.path.pts.length)
		if (!ic) {
			// 誰も途中で追いつけない → 止まった位置に一番近い野手
			const last = pl.path.pts[pl.path.pts.length - 1].p
			let bf = null
			for (let f = 0; f < pl.fielders.length; f++) if (!bf || dist2(pl.fielders[f].p, last) < dist2(bf.p, last)) bf = pl.fielders[f]
			ic = { f: bf, i: pl.path.pts.length - 1 }
		}
		pl.chaser = ic.f
		pl.icIndex = ic.i
		const tp = pl.path.pts[ic.i].p
		const by = {}
		for (let f = 0; f < pl.fielders.length; f++) by[pl.fielders[f].pos] = pl.fielders[f]
		const spray = Field.polarOf(tp).th // + = レフト側
		const cover = {}
		const take = function (k, list) {
			for (let i = 0; i < list.length; i++) {
				const F = by[list[i]]
				if (F && F !== pl.chaser && !F.cover) {
					F.cover = k
					cover[k] = F
					return
				}
			}
		}
		for (let f = 0; f < pl.fielders.length; f++) pl.fielders[f].cover = 0
		take(4, ["C", "P"])
		take(1, ["1B", "P", "2B"])
		take(2, spray >= 0 ? ["2B", "SS"] : ["SS", "2B"])
		take(3, ["3B", "SS", "P"])
		pl.coverBy = cover
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F === pl.chaser) F.goal = [tp[0], tp[2]]
			else if (F.cover) {
				const b = basePt(F.cover)
				F.goal = [b[0], b[2]]
			} else if (F.pos === "LF" || F.pos === "CF" || F.pos === "RF") {
				// 外野はバックアップ：落下点の少し後ろへ
				const d = dist2(F.p, tp)
				if (d < 40) {
					const k = Math.max(0, d - 6) / d
					F.goal = [F.p[0] + (tp[0] - F.p[0]) * k, F.p[2] + (tp[2] - F.p[2]) * k]
				} else F.goal = [F.p[0], F.p[2]]
			} else F.goal = [F.p[0], F.p[2]]
		}
	}

	// ---------------- 走者の判断 ----------------
	// 守備がボールを塁 k へ届けるまでの見込み時間
	function defenseTime(pl, k, t) {
		const b = basePt(k)
		const B = pl.ball
		if (B.state === "held") return dist2(B.holder.p, b) / B.holder.arm + PC.RELEASE_S
		if (B.state === "thrown") return Math.max(0, (B.thr.t1 - t) / 1000) + dist2(B.thr.to, b) / PC.THROW_SPEED + PC.RELEASE_S
		const c = pl.chaser
		const tp = pl.path.pts[pl.icIndex].p
		const tBall = Math.max(pl.icIndex * PC.SIM_DT - (t - pl.t0) / 1000, dist2(c.p, tp) / c.speed)
		return tBall + PC.PICKUP_S + dist2(tp, b) / c.arm + PC.RELEASE_S
	}
	function occupiedAhead(pl, r, k) {
		for (let i = 0; i < pl.runners.length; i++) {
			const o = pl.runners[i]
			if (o === r || o.state === "out" || o.state === "scored") continue
			if (o.prog > r.prog && o.target <= k && k < 4) return true
		}
		return false
	}
	// 塁に着いた（または開始時）：次の塁を狙うか
	function decide(pl, r, t) {
		const k = Math.round(r.prog)
		if (r.mustReturn) return
		// 捕られそうなフライの間は塁で待つ（2アウトなら走る）
		if (pl.ball.state === "loose" && pl.path.pts[pl.icIndex].air && !r.batter && pl.outsBefore < 2 && !pl.caught && k === r.start) {
			r.target = k
			r.state = "wait"
			return
		}
		if (r.forced && k < r.start + 1) {
			r.target = r.start + 1
			r.state = "run"
			return
		}
		if (k >= 4) return
		const nk = k + 1
		if (!occupiedAhead(pl, r, nk)) {
			const tRun = PC.BASE_TIME_K * (CFG.FIELD.BASE_DIST / r.speed) + PC.TURN_S
			const tDef = defenseTime(pl, nk, t)
			const aggr = PC.AGGR * (pl.outsBefore + pl.outs >= 2 ? 1.12 : 1)
			if (tRun < tDef * aggr) {
				r.target = nk
				r.state = "run"
				return
			}
		}
		r.target = k
		r.state = "safe"
	}

	// ---------------- 送球 ----------------
	function throwTo(pl, F, k, t) {
		const b = basePt(k)
		const from = [F.p[0], Field.groundTop() + 1.5, F.p[2]]
		const to = [b[0], Field.groundTop() + 1.2, b[2]]
		const d = dist2(from, to)
		const t0 = t + PC.RELEASE_S * 1000
		pl.ball = { state: "thrown", holder: null, thr: { from: from, to: to, k: k, t0: t0, t1: t0 + (d / F.arm) * 1000, h: Math.min(4, d * 0.06), by: F }, touched: true }
		pl.throws++
	}
	// 捕球者 F がどこへ投げるか（アウトにできる一番先の走者）。投げないなら false
	function chooseThrow(pl, F, t) {
		let best = null
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored" || r.state === "safe" || r.state === "wait") continue
			const k = r.target
			if (Math.abs(r.prog - k) < 0.001) continue
			const tRun = (Math.abs(k - r.prog) * CFG.FIELD.BASE_DIST) / r.speed + (r.delay || 0)
			const b = basePt(k)
			const dSelf = dist2(F.p, b)
			const self = dSelf < PC.STEP_ON_R
			const tDef = self ? dSelf / F.speed : PC.RELEASE_S + dSelf / F.arm
			// 受ける野手がまだ塁に向かっている途中ならその分も
			const cv = pl.coverBy && pl.coverBy[k]
			const tCover = cv && cv !== F ? dist2(cv.p, b) / cv.speed : 0
			const tOut = Math.max(tDef, tCover)
			const margin = PC.SAFE_MARGIN + (self ? 0 : Math.max(0, dSelf - 40) * PC.LONG_THROW_PENALTY)
			if (tOut + margin < tRun) {
				const score = k * 10 + (r.forced ? 1 : 0)
				if (!best || score > best.score) best = { r: r, k: k, self: self, score: score }
			}
		}
		if (best) {
			if (best.self) {
				// 自分でベースを踏む / タッチ
				F.goal = [basePt(best.k)[0], basePt(best.k)[2]]
				pl.ball.stepTo = best.k
			} else throwTo(pl, F, best.k, t)
			return true
		}
		// アウトにできない：先頭の走っている走者の次の塁へ返球して止める
		let lead = null
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "run" && (!lead || r.target > lead.target)) lead = r
		}
		if (lead && pl.throws < PC.MAX_THROWS && lead.target <= 4) {
			const k = Math.min(4, lead.target)
			const b = basePt(k)
			if (dist2(F.p, b) > 8) {
				throwTo(pl, F, k, t)
				return true
			}
		}
		return false
	}
	function recordOut(pl, r, t, how) {
		if (r.state === "out") return
		r.state = "out"
		const force = r.forced && !pl.caught && r.target === r.start + 1 && r.prog < r.target
		pl.outs++
		pl.outList.push({ r: r, t: t, force: force || (r.batter && r.target === 1), how: how })
		if (r.mesh !== null) {
			U.call("deleteEntity", [r.mesh])
			r.mesh = null
		}
		if (how !== "fly")
			flashAll(function (p) {
				return "❌ " + (r.name || L(p, "走者", "Runner")) + L(p, " アウト！", " is out!")
			})
		// 後ろの走者がアウトになったら、前の走者の「押し出し」は消える
		for (let i = 0; i < pl.runners.length; i++) if (pl.runners[i] !== r && pl.runners[i].prog > r.prog) pl.runners[i].forced = false
	}
	function flashAll(fn) {
		L_each(function (p) {
			U.flash(p, "middleTextLower", fn(p), 1200)
		})
	}

	// ---------------- 毎tick（打球の rec.update から） ----------------
	function ballTick(s, rec, t, dt) {
		const pl = s.play
		if (!pl) return
		if (pl.ended) {
			if (t >= pl.killAt) Balls.destroy(rec, "landed")
			return
		}
		if (pl !== cur) return
		const sec = Math.min(dt || 50, 100) / 1000
		const gt = Field.groundTop()
		// --- ボール ---
		let bp
		const B = pl.ball
		if (B.state === "loose") {
			const a = ballAt(pl, t)
			bp = a.p.slice()
			if (pl.marker !== undefined && pl.marker !== null && !a.air) {
				U.call("deleteEntity", [pl.marker])
				pl.marker = null
			}
			// ファウルフライを落とした → ファウル
			if (pl.foulPop && !a.air) return endFoul(pl)
		} else if (B.state === "held") {
			bp = [B.holder.p[0], gt + 1.1, B.holder.p[2]]
		} else {
			const th = B.thr
			if (t < th.t0) bp = th.from.slice()
			else {
				const f = U.clamp((t - th.t0) / (th.t1 - th.t0), 0, 1)
				bp = [th.from[0] + (th.to[0] - th.from[0]) * f, th.from[1] + (th.to[1] - th.from[1]) * f + Math.sin(Math.PI * f) * th.h, th.from[2] + (th.to[2] - th.from[2]) * f]
				if (f >= 1) receive(pl, t)
			}
		}
		if (pl.ended) return
		Balls.move(rec, bp)
		if (B.state !== "held") Balls.trail(rec, B.state === "thrown" ? [140, 220, 255] : [255, 230, 60], PC.TRAIL_N, 0.5)
		if (pl.glow !== undefined && pl.glow !== null) U.call("setPosition", [pl.glow, bp[0], bp[1] + CFG.MESH_Y_OFFSET, bp[2]])

		// --- 野手 ---
		if (B.state === "loose" && t - pl.lastPlan > 500) plan(pl, t)
		for (let f = 0; f < pl.fielders.length; f++) moveFielder(pl, pl.fielders[f], t, sec)
		// 捕球
		if (pl.ball.state === "loose") tryField(pl, bp, t)
		// 自分でベースを踏みに行く
		if (pl.ball.state === "held" && pl.ball.stepTo !== undefined) {
			const F = pl.ball.holder
			const b = basePt(pl.ball.stepTo)
			if (dist2(F.p, b) < 0.8) {
				const k = pl.ball.stepTo
				delete pl.ball.stepTo
				tagBase(pl, k, t)
				afterCatch(pl, F, t)
			}
		}
		// 持っている野手は走者の動きを見て送球し直す
		if (pl.ball.state === "held" && pl.ball.stepTo === undefined && !pl.ball.waitHuman && pl.throws < PC.MAX_THROWS && t - (pl.ball.evalAt || 0) > 400) {
			pl.ball.evalAt = t
			chooseThrow(pl, pl.ball.holder, t)
		}
		// 人間の守備（モードB）が捕球したら：クリック or 一定時間で自動送球
		if (pl.ball.state === "held" && pl.ball.waitHuman && t >= pl.ball.waitHuman) {
			pl.ball.waitHuman = 0
			afterCatch(pl, pl.ball.holder, t)
		}

		// --- 走者 ---
		for (let i = 0; i < pl.runners.length; i++) moveRunner(pl, pl.runners[i], t, sec)

		// --- 終了判定 ---
		if (pl.outsBefore + pl.outs >= 3) return end(pl, t)
		let busy = false
		for (let i = 0; i < pl.runners.length; i++) {
			const st = pl.runners[i].state
			if (st === "run" || st === "wait") busy = true
		}
		const settledBall = pl.ball.state === "held" && pl.ball.stepTo === undefined && !pl.ball.waitHuman
		if (!busy && settledBall && t - pl.t0 > 600) return end(pl, t)
		if (t - pl.t0 > PC.MAX_MS) return end(pl, t)
	}

	function moveFielder(pl, F, t, sec) {
		if (F.mode === "B" && F.pid) {
			// 人間（モードB）は本人が走る
			const q = U.call("getPosition", [F.pid], null)
			if (q) F.p = [q[0], q[1], q[2]]
			// 追う役なのにいつまでも捕れない → 自動で動かす
			if (pl.chaser === F && pl.ball.state === "loose" && (t - pl.t0) / 1000 > pl.icIndex * PC.SIM_DT + PC.HUMAN_GIVEUP_S) F.mode = "A"
			return
		}
		if (!F.started && (t - pl.t0) / 1000 < F.react) return
		F.started = true
		if (!F.goal) return
		const dx = F.goal[0] - F.p[0],
			dz = F.goal[1] - F.p[2]
		const d = Math.sqrt(dx * dx + dz * dz)
		if (d < 0.05) return
		F.runT = (F.runT || 0) + sec
		const step = Math.min(d, F.speed * Math.min(1, F.runT / PC.ACCEL_S) * sec)
		F.p = [F.p[0] + (dx / d) * step, Field.groundTop(), F.p[2] + (dz / d) * step]
		if (F.mesh !== null && F.mesh !== undefined) {
			U.call("setPosition", [F.mesh, F.p[0], F.p[1], F.p[2]])
			if (t - (F.rotAt || 0) > 250) {
				F.rotAt = t
				U.call("setEntityRotation", [F.mesh, 0, Math.atan2(dx, dz), 0])
			}
		} else if (F.pid) U.call("setPosition", [F.pid, F.p[0], F.p[1], F.p[2]])
	}

	function tryField(pl, bp, t) {
		const gt = Field.groundTop()
		if (bp[1] - gt > PC.CATCH_H) return
		if ((t - pl.t0) / 1000 < PC.MIN_FIELD_S) return // バットに当たった直後は誰も触れない
		const a = ballAt(pl, t)
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			const reach = F.mode === "B" ? CFG.MATCH.PICKUP_R : F.reach
			if (F.mode !== "B" && F !== pl.chaser && dist2(F.p, bp) > reach * 0.7) continue
			if (dist2(F.p, bp) > reach) continue
			// 捕球！
			pl.ball = { state: "held", holder: F, thr: null, touched: true }
			if (!pl.firstBy) pl.firstBy = F
			const S = CFG.SOUNDS.CATCH
			U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: bp, maxHearDist: 60, refDistance: 8 }])
			if (pl.glow !== undefined && pl.glow !== null) {
				U.call("deleteEntity", [pl.glow])
				pl.glow = null
			}
			if (a.air) {
				// ノーバウンドで捕球 → 打者アウト・走者は帰塁
				pl.caught = true
				const br = pl.runners[0]
				recordOut(pl, br, t, "fly")
				if (F.pid && dist2(F.p, F.home) > 12) {
					F.fine = true
				}
				flashAll(function (p) {
					return "🧤 " + (F.pid ? Game.name(F.pid) : posName(F.pos, p)) + L(p, " ナイスキャッチ！", " makes the catch!")
				})
				for (let i = 1; i < pl.runners.length; i++) {
					const r = pl.runners[i]
					r.forced = false
					if (r.state === "out" || r.state === "scored") continue
					if (r.prog > r.start + 0.001 || r.state === "run") {
						r.mustReturn = true
						r.target = r.start
						r.state = "run"
					} else {
						r.tagged = true
						decide(pl, r, t) // タッチアップ
					}
				}
				if (pl.foulPop) pl.caughtFoul = true
			}
			if (F.mode === "B" && F.pid) {
				pl.ball.waitHuman = t + PC.HUMAN_AUTO_THROW_MS
				U.flash(F.pid, "middleTextUpper", L(F.pid, "捕球！ クリックで送球（自動で一番いい塁へ）", "Got it! Click to throw (auto picks the best base)"), PC.HUMAN_AUTO_THROW_MS)
			} else {
				pl.ball.waitHuman = 0
				pl.ball.pickAt = t
				afterCatch(pl, F, t + (PC.PICKUP_S + (a.air ? 0 : (PC.ROLE[F.pos] && PC.ROLE[F.pos].pickup) || 0)) * 1000)
			}
			return
		}
	}
	function posName(pos, p) {
		const f = CFG.FIELDERS.find(function (x) {
			return x.pos === pos
		})
		if (pos === "C") return L(p, "捕手", "catcher")
		return f ? L(p, f.name, f.en) : pos
	}
	function afterCatch(pl, F, t) {
		// 走者が塁に着いていて止まっているなら判断し直す
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "wait") decide(pl, r, t)
		}
		// その場で踏める塁（フォース）
		if (!chooseThrow(pl, F, t)) pl.ball.state = "held"
	}
	// 送球が塁に届いた
	function receive(pl, t) {
		const th = pl.ball.thr
		const k = th.k
		let F = pl.coverBy && pl.coverBy[k]
		if (!F) {
			// 一番近い野手が受ける
			let best = null
			const b = basePt(k)
			for (let f = 0; f < pl.fielders.length; f++) if (!best || dist2(pl.fielders[f].p, b) < dist2(best.p, b)) best = pl.fielders[f]
			F = best
		}
		const b = basePt(k)
		F.p = [b[0], Field.groundTop(), b[2]]
		if (F.mesh !== null && F.mesh !== undefined) U.call("setPosition", [F.mesh, F.p[0], F.p[1], F.p[2]])
		pl.ball = { state: "held", holder: F, thr: null, touched: true }
		const S = CFG.SOUNDS.CATCH
		U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: b, maxHearDist: 60, refDistance: 8 }])
		tagBase(pl, k, t)
		if (pl.outsBefore + pl.outs >= 3) return
		if (pl.throws >= PC.MAX_THROWS || !chooseThrow(pl, F, t)) pl.ball.state = "held"
	}
	// 塁 k で、まだ着いていない走者をアウトに
	function tagBase(pl, k, t) {
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored") continue
			if (r.target !== k) continue
			if (Math.abs(r.prog - k) < 0.001) continue // セーフ
			recordOut(pl, r, t, "throw")
			if (pl.ball.holder) pl.ball.holder.outs = (pl.ball.holder.outs || 0) + 1
		}
	}

	function moveRunner(pl, r, t, sec) {
		if (r.state === "out" || r.state === "scored") return
		if (r.delay > 0) {
			r.delay -= sec
			return
		}
		if (Math.abs(r.prog - r.target) < 0.0005) {
			if (r.mustReturn && pl.caught) {
				// 帰塁できた → タッチアップで進めるか判断
				r.mustReturn = false
				r.tagged = true
				r.state = "safe"
				decide(pl, r, t)
			} else if (r.state === "run" || r.state === "wait") decide(pl, r, t)
			if (r.prog >= 4 - 0.0005) {
				score(pl, r, t)
				return
			}
			if (Math.abs(r.prog - r.target) < 0.0005) {
				placeRunner(r)
				return
			}
		}
		const dir = r.target > r.prog ? 1 : -1
		const step = (r.speed * sec) / CFG.FIELD.BASE_DIST
		const before = r.prog
		r.prog = dir > 0 ? Math.min(r.target, r.prog + step) : Math.max(r.target, r.prog - step)
		// 途中で「この先は間に合わない」なら引き返す（押し出しのない走者だけ・半分まで）
		if (dir > 0 && !r.forced && !r.batter && r.prog - Math.floor(before) < 0.5 && pl.ball.state !== "loose") {
			const k = r.target
			const tRun = ((k - r.prog) * CFG.FIELD.BASE_DIST) / r.speed
			if (defenseTime(pl, k, t) + 0.3 < tRun) {
				r.target = Math.floor(before)
			}
		}
		placeRunner(r)
	}
	function placeRunner(r) {
		const p = runnerPos(r.prog)
		if (r.mesh !== null) U.call("setPosition", [r.mesh, p[0], p[1], p[2]])
		else if (r.pid) U.call("setPosition", [r.pid, p[0], p[1] + 0.1, p[2]])
	}
	function score(pl, r, t) {
		r.state = "scored"
		r.prog = 4
		pl.scorers.push({ r: r, t: t })
		if (r.mesh !== null) {
			U.call("deleteEntity", [r.mesh])
			r.mesh = null
		}
		const C = CFG.SOUNDS.CHEER
		U.call("broadcastSound", [C[0], C[1] * 0.5, C[2]])
		flashAll(function (p) {
			return "🏃 " + (r.name || L(p, "走者", "Runner")) + L(p, " ホームイン！", " scores!")
		})
	}

	// 人間の野手（モードB）がクリック → すぐ送球
	function humanThrow(pid) {
		const pl = cur
		if (!pl || pl.ended || pl.ball.state !== "held" || !pl.ball.holder || pl.ball.holder.pid !== pid || !pl.ball.waitHuman) return false
		pl.ball.waitHuman = 0
		afterCatch(pl, pl.ball.holder, U.now())
		return true
	}

	// ---------------- 終了 ----------------
	function endFoul(pl) {
		finishPlay(pl, U.now(), { kind: "foul", label: L(pl.s.pid, "ファウル", "Foul ball") })
	}
	function end(pl, t) {
		const outsTotal = pl.outsBefore + pl.outs
		// 3アウト目がフォースアウト（打者走者含む）なら、その間の得点は無効
		let runs = 0
		const last = pl.outList[pl.outList.length - 1]
		const scorers = []
		for (let i = 0; i < pl.scorers.length; i++) {
			const sc = pl.scorers[i]
			if (outsTotal >= 3 && last && (last.force || sc.t > last.t)) continue
			scorers.push(sc.r)
			runs++
		}
		// 塁の状況（止まっていない走者は近い方の塁へ）
		const bases = [null, null, null]
		let batterBase = 0
		for (let i = 0; i < pl.runners.length; i++) {
			const r = pl.runners[i]
			if (r.state === "out" || r.state === "scored") continue
			let k = Math.round(r.prog)
			if (r.batter && k < 1) k = 1
			k = U.clamp(k, 1, 3)
			while (k <= 3 && bases[k - 1]) k++
			if (k > 3) {
				k = 3
				while (k >= 1 && bases[k - 1]) k--
			}
			if (k >= 1) bases[k - 1] = r
			if (r.batter) batterBase = k
		}
		const br = pl.runners[0]
		const s = pl.s
		const outBy = []
		for (let f = 0; f < pl.fielders.length; f++) if (pl.fielders[f].pid && (pl.fielders[f].outs || pl.fielders[f] === pl.firstBy)) outBy.push({ pid: pl.fielders[f].pid, outs: pl.fielders[f].outs || 0, fine: !!pl.fielders[f].fine })
		const fb = pl.firstBy
		const fname = function (p) {
			return fb ? (fb.pid ? Game.name(fb.pid) : posName(fb.pos, p)) : ""
		}
		let kind, label
		if (br.state === "out") {
			kind = "out"
			const la = s.launch
			label = function (p) {
				if (pl.caught) return fname(p) + L(p, la > 50 ? "へのポップフライ" : la > 22 ? "へのフライ" : "へのライナー", la > 50 ? ": pop-up" : la > 22 ? ": fly out" : ": line out") + (pl.outs >= 2 ? L(p, "（ダブルプレー！）", " (double play!)") : "")
				return fname(p) + L(p, "ゴロ", " grounder") + (pl.outs >= 2 ? L(p, " ゲッツー！", ", double play!") : L(p, " アウト", ", out"))
			}
		} else if (pl.outs > 0) {
			kind = "fc"
			label = function (p) {
				return L(p, "フィルダースチョイス（打者は" + batterBase + "塁へ）", "Fielder's choice (batter to " + batterBase + "B)")
			}
		} else {
			const reached = br.state === "scored" ? 4 : batterBase
			kind = reached >= 4 ? "hr" : reached === 3 ? "triple" : reached === 2 ? "double" : "single"
			label = function (p) {
				if (reached >= 4) return L(p, "ランニングホームラン！！", "Inside-the-park HOME RUN!!")
				if (reached === 3) return L(p, "スリーベースヒット！！", "Triple!!")
				if (reached === 2) return L(p, "ツーベースヒット！", "Double!")
				return pl.distM < 40 ? L(p, "内野安打！", "Infield single!") : L(p, "ヒット！", "Single!")
			}
		}
		if (pl.caughtFoul) {
			kind = "out"
		}
		const res = {
			kind: kind,
			label: label(s.pid),
			labelFn: label,
			distM: pl.distM,
			bases: kind === "single" ? 1 : kind === "double" ? 2 : kind === "triple" ? 3 : kind === "hr" ? 4 : 0,
			fly: pl.caught,
			ground: !pl.caught && s.launch < 10,
			play: {
				outs: pl.outs,
				runs: runs,
				scorers: scorers.map(function (r) {
					return r.ref
				}),
				bases: bases.map(function (r) {
					return r ? r.ref : null
				}),
				batterBase: batterBase,
				sacFly: pl.caught && runs > 0 && outsTotal < 3,
				dp: pl.outs >= 2,
				outBy: outBy,
			},
		}
		finishPlay(pl, t, res)
	}
	function finishPlay(pl, t, res) {
		if (pl.ended) return
		pl.ended = true
		pl.killAt = t + PC.END_DELAY_MS
		cleanupMeshes(pl)
		cur = null
		for (let i = 0; i < pl.cams.length; i++) U.call("setClientOption", [pl.cams[i], "gameCamera", { mode: "default", blendInMs: 300 }])
		Batting.finishFor(pl.s, res)
	}
	function cleanupMeshes(pl) {
		for (let i = 0; i < tmpMeshes.length; i++) U.call("deleteEntity", [tmpMeshes[i]])
		tmpMeshes = []
		// 試合の野手メッシュは定位置へ戻す
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F.mesh !== null && F.mesh !== undefined && !F.needMesh) {
				U.call("setPosition", [F.mesh, F.home[0], F.home[1], F.home[2]])
				U.call("setEntityRotation", [F.mesh, 0, Math.PI, 0])
			} else if (F.pid && F.mode === "A") U.call("setPosition", [F.pid, F.home[0], F.home[1], F.home[2]]) // 自動で動かした人間は守備位置へ戻す
		}
		if (pl.restoreNpc) Field.placeNpc(false)
	}
	// 打球が外部要因で消えた
	function onBallLost(s) {
		const pl = s.play
		if (!pl || pl.ended) return
		end(pl, U.now())
	}
	// 一時メッシュを作る（Match / free から呼ぶ）
	function ensureMeshes(pl) {
		for (let f = 0; f < pl.fielders.length; f++) {
			const F = pl.fielders[f]
			if (F.needMesh && !F.pid) F.mesh = mkPerson(F.p, F.name || F.pos)
		}
	}
	function abortAll() {
		if (cur) {
			cleanupMeshes(cur)
			cur.ended = true
			cur = null
		}
	}

	return {
		start: function (s) {
			const ok = start(s)
			if (ok) {
				ensureMeshes(s.play)
				if (Pitching.human() === null) {
					Field.placeNpc(true) // CPU投手メッシュは動かせないので脇へ（P は一時メッシュで動く）
					s.play.restoreNpc = true
				}
			}
			return ok
		},
		ballTick: ballTick,
		humanThrow: humanThrow,
		onBallLost: onBallLost,
		abortAll: abortAll,
		active: function () {
			return cur
		},
		npcFielder: npcFielder,
		spotOf: spotOf,
		simulate: simulate,
		knownMeshIds: function () {
			return tmpMeshes.slice()
		},
	}
})()
