// =====================================================================
// 12_match.js — 本格試合（赤 vs 青のチーム戦）
//  - ロビーの「赤チームエリア / 青チームエリア」(羊毛) に入る → 開始カウントダウン → 試合開始
//    （1チーム9人。人間が9人未満なら残りはNPC。試合中も空きがあれば途中参加OK）
//  - 切断・退出したプレイヤーのポジションと打順は NPC が引き継いで続行
//  - 5回固定 / 3回終了以降10点差でコールド / 5回同点なら6・7回のタイブレーク（無死一・二塁）/ 7回同点は引き分け
//  - 投手スタミナ：減ると球速・制球・変化量が低下。投手希望の人間が複数いれば自動で投手交代
//  - 打順は「プレイヤー → 補充NPC」で最低4人。打順待ちの間は自由（ミニゲームOK）、近づいたらネクストサークルへ
//  - 走者は「盗塁する / しない」だけ選ぶ。帰塁・進塁は自動
//  - 守備モード A: 半自動＋ファインプレーのクリック / B: 自分で走って捕球＆送球
//  - 試合後は勝敗と個人成績に応じてコイン・XP・能力ポイント
// =====================================================================

const Match = (function () {
	const MC = CFG.MATCH
	const POS = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]
	const POS_NAME = { P: ["投手", "P"], C: ["捕手", "C"], "1B": ["一塁手", "1B"], "2B": ["二塁手", "2B"], "3B": ["三塁手", "3B"], SS: ["遊撃手", "SS"], LF: ["左翼手", "LF"], CF: ["中堅手", "CF"], RF: ["右翼手", "RF"] }
	const AUTO_ORDER = ["SS", "CF", "2B", "3B", "1B", "LF", "RF", "C", "P"] // 「おまかせ」の割り当て順
	const NPC_LINEUP = ["CF", "SS", "2B", "3B", "1B", "LF", "RF", "C", "P"] // NPC の打順
	// prettier-ignore
	const NPC_NAMES = [["佐藤", "Sato"], ["鈴木", "Suzuki"], ["高橋", "Takahashi"], ["田中", "Tanaka"], ["伊藤", "Ito"], ["渡辺", "Watanabe"], ["山本", "Yamamoto"], ["中村", "Nakamura"], ["小林", "Kobayashi"], ["加藤", "Kato"], ["吉田", "Yoshida"], ["山田", "Yamada"], ["松本", "Matsumoto"], ["井上", "Inoue"], ["木村", "Kimura"], ["林", "Hayashi"], ["清水", "Shimizu"], ["森", "Mori"], ["池田", "Ikeda"], ["橋本", "Hashimoto"], ["石川", "Ishikawa"], ["前田", "Maeda"], ["岡田", "Okada"], ["長谷川", "Hasegawa"]]
	const SKILL_LV = [0, 1, 3, 5, 7] // NPC難易度 → 能力ランク
	const SKILL_NAME = [["", ""], ["初級", "Rookie"], ["中級", "Normal"], ["上級", "Pro"], ["最強", "Legend"]]

	let state = "idle" // idle | countdown | playing | ending
	let cdEnd = 0
	let cdLastSec = -1
	let waiting = { red: [], blue: [] }
	let teams = null
	let inning = 1
	let top = true // 表=赤の攻撃 / 裏=青の攻撃
	let outs = 0
	let balls = 0
	let strikes = 0
	let bases = [null, null, null] // { m: member }
	let score = { red: 0, blue: 0 }
	let line = { red: [], blue: [] }
	let cur = null // 打席の選手（member）
	let paSeq = 1
	let nextAt = 0
	let changing = false
	let pending = null // 人間の守備待ち
	let mstats = {} // pid -> 試合成績
	let part = {} // pid -> team（報酬対象）
	let stealIntent = {}
	let fielderMeshes = []
	let fielderMeshPos = {} // pos -> メッシュID（打った後のプレーで動かす）
	let runnerMeshes = [null, null, null]
	let batterMesh = null
	let runnerPids = {}
	let nameSeq = 0
	let hudAt = 0
	const helped = {}

	// ---------------- 基本 ----------------
	function active() {
		return state === "playing"
	}
	function now() {
		return U.now()
	}
	function bk() {
		return top ? "red" : "blue"
	}
	function fk() {
		return top ? "blue" : "red"
	}
	function sideOf(team) {
		return team === "red" ? 1 : -1
	}
	function msgAll(fn, color) {
		L_each(function (p) {
			U.call("sendMessage", [p, fn(p), { color: color || "#ffffff" }])
		})
	}
	function flashAll(option, fn, ms) {
		L_each(function (p) {
			U.flash(p, option, fn(p), ms)
		})
	}
	function tname(team, pid) {
		return team === "red" ? L(pid, "赤", "Red") : L(pid, "青", "Blue")
	}
	function posName(pos, pid) {
		const n = POS_NAME[pos]
		return n ? L(pid, n[0], n[1]) : L(pid, "おまかせ", "Auto")
	}
	function online(pid) {
		return pid !== null && pid !== undefined && U.isPlayerOnline(pid)
	}
	function mname(m, pid) {
		if (!m) return "-"
		return m.pid ? Game.name(m.pid) : L(pid, m.nja, m.nen)
	}
	function abilLv(m, key) {
		return m.pid ? Profile.abil(m.pid, key) : SKILL_LV[m.skill] || 3
	}
	function abilEffM(m, key) {
		return m.pid ? Profile.abilEff(m.pid, key) : Profile.eff(key, abilLv(m, key))
	}
	function stMax(m) {
		return abilEffM(m, "stamina")
	}
	function memberAt(T, pos) {
		for (let i = 0; i < T.members.length; i++) if (T.members[i].pos === pos) return T.members[i]
		return null
	}
	function humans(T) {
		return T.members.filter(function (m) {
			return m.pid !== null
		})
	}
	function humanCount() {
		if (!teams) return 0
		return humans(teams.red).length + humans(teams.blue).length
	}
	function memberOf(pid) {
		if (!teams || pid === null || pid === undefined) return null
		for (const k in teams) for (let i = 0; i < teams[k].members.length; i++) if (teams[k].members[i].pid === pid) return teams[k].members[i]
		return null
	}
	function teamOf(pid) {
		if (state === "countdown") return waiting.red.indexOf(pid) !== -1 ? "red" : waiting.blue.indexOf(pid) !== -1 ? "blue" : null
		const m = memberOf(pid)
		return m ? m.team : null
	}
	function isWaiting(pid) {
		return state === "countdown" && (waiting.red.indexOf(pid) !== -1 || waiting.blue.indexOf(pid) !== -1)
	}
	function stat(pid) {
		if (!mstats[pid]) mstats[pid] = { ab: 0, h: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0, fine: 0, outs: 0, pk: 0 }
		return mstats[pid]
	}
	function onBase(m) {
		for (let i = 0; i < 3; i++) if (bases[i] && bases[i].m === m) return i
		return -1
	}

	// ---------------- NPC ----------------
	function npcRep(skill) {
		const breaking = ["slider", "curve", "fork", "change", "cutter", "sinker", "shoot", "sff", "hslider", "kcurve", "twoseam", "cchange"]
		const rep = ["straight"]
		const n = 1 + skill
		for (let i = 0; i < n; i++) {
			const k = U.pick(breaking)
			if (rep.indexOf(k) === -1) rep.push(k)
		}
		return rep
	}
	function npcMember(team, pos, skill) {
		const nm = NPC_NAMES[nameSeq++ % NPC_NAMES.length]
		const m = { team: team, pos: pos, pid: null, nja: nm[0], nen: nm[1], skill: skill, rep: npcRep(skill), stamina: 0, ip: 0 }
		m.stamina = stMax(m)
		return m
	}
	function npcSkill(soloLv) {
		return soloLv || U.randInt(1, 4)
	}

	// ---------------- 参加・カウントダウン ----------------
	function notReady(pid) {
		U.call("sendMessage", [pid, L(pid, "⚾ 球場の準備中です（生成 ", "⚾ The stadium is still being built (") + Math.floor(Field.progress() * 100) + "%)", { color: "#ffd84a" }])
	}
	// ロビーのチームエリアに入った
	function enterArea(pid, team) {
		if (!Field.isReady()) return notReady(pid)
		if (state === "playing") return joinMid(pid, team)
		if (state === "ending") return
		if (Game.freeBatter() === pid || Pitching.human() === pid) Game.leaveRole(pid, true)
		const other = team === "red" ? "blue" : "red"
		const i = waiting[other].indexOf(pid)
		if (i !== -1) waiting[other].splice(i, 1)
		if (waiting[team].indexOf(pid) !== -1) return
		if (waiting[team].length >= MC.MAX_HUMANS) {
			U.call("sendMessage", [pid, L(pid, "⚾ このチームは満員です（9人）", "⚾ This team is full (9)"), { color: "#ff9f9f" }])
			return
		}
		waiting[team].push(pid)
		UI.setRole(pid, "team")
		if (state === "idle") {
			state = "countdown"
			cdEnd = now() + MC.COUNTDOWN_MS
			cdLastSec = -1
		}
		msgAll(function (p) {
			return "⚾ " + Game.name(pid) + L(p, " が" + tname(team, p) + "チームにエントリー！（赤 ", " joined " + tname(team, p) + " (Red ") + waiting.red.length + L(p, "人 / 青 ", " / Blue ") + waiting.blue.length + L(p, "人）", ")")
		}, team === "red" ? "#ff7b7b" : "#7bb8ff")
		U.call("sendMessage", [pid, L(pid, "⏱ まもなく試合開始！ 待っている間はミニゲームで遊べます。希望ポジション・守備モードは [B] で設定", "⏱ The match starts soon! Play minigames while you wait. Set your position / fielding mode with [B]"), { color: "#ffd84a" }])
		UI.refreshAllHud()
	}
	function tickCountdown(t) {
		for (const k in waiting) waiting[k] = waiting[k].filter(online)
		const n = waiting.red.length + waiting.blue.length
		if (n === 0) {
			state = "idle"
			UI.refreshAllHud()
			return
		}
		const sec = Math.max(0, Math.ceil((cdEnd - t) / 1000))
		if (sec !== cdLastSec) {
			cdLastSec = sec
			L_each(function (p) {
				const r = UI.role(p)
				if (isWaiting(p) || r === "none") U.flash(p, "middleTextUpper", L(p, "⚾ 試合開始まで ", "⚾ Match starts in ") + sec + L(p, " 秒（赤 ", "s (Red ") + waiting.red.length + L(p, "人 / 青 ", " / Blue ") + waiting.blue.length + L(p, "人）", ")"), 1100)
			})
			if (sec === 10 || sec === 5) msgAll(function (p) {
				return L(p, "⏱ 試合開始まで " + sec + " 秒！ ロビーの赤/青エリアで途中参加もOK", "⏱ " + sec + "s to the first pitch! Step on the red/blue area to join")
			}, "#ffd84a")
			UI.refreshAllHud()
		}
		if (t >= cdEnd) startMatch()
	}

	// ---------------- チーム編成 ----------------
	function makeTeam(key, pids, soloLv) {
		const T = { key: key, members: [], lineup: [], idx: 0, relief: 0, joinOrder: [] }
		for (let i = 0; i < POS.length; i++) T.members.push(npcMember(key, POS[i], npcSkill(soloLv)))
		for (let j = 0; j < pids.length; j++) assignHuman(T, pids[j])
		buildLineup(T)
		return T
	}
	function assignHuman(T, pid) {
		const pref = Profile.get(pid).pos
		let m = null
		if (pref !== "auto") {
			const pm = memberAt(T, pref)
			if (pm && pm.pid === null) m = pm
		}
		for (let i = 0; !m && i < AUTO_ORDER.length; i++) {
			const c = memberAt(T, AUTO_ORDER[i])
			if (c.pid === null && c !== cur && onBase(c) === -1) m = c
		}
		if (!m) return null
		m.pid = pid
		m.stamina = stMax(m)
		m.ip = 0
		T.joinOrder.push(m)
		part[pid] = T.key
		stat(pid)
		return m
	}
	// 打順：プレイヤー（参加順）→ 補充NPC で最低 MIN_LINEUP 人
	function buildLineup(T) {
		const lu = []
		for (let i = 0; i < T.joinOrder.length; i++) if (T.joinOrder[i].pid !== null) lu.push(T.joinOrder[i])
		for (let j = 0; j < NPC_LINEUP.length && lu.length < MC.MIN_LINEUP; j++) {
			const m = memberAt(T, NPC_LINEUP[j])
			if (lu.indexOf(m) === -1) lu.push(m)
		}
		T.lineup = lu
	}

	function startMatch() {
		const all = waiting.red.concat(waiting.blue)
		Game.clearForMatch()
		const soloLv = all.length === 1 ? Profile.get(all[0]).npcLv : 0
		mstats = {}
		part = {}
		stealIntent = {}
		nameSeq = U.randInt(0, NPC_NAMES.length - 1)
		teams = { red: makeTeam("red", waiting.red, soloLv), blue: makeTeam("blue", waiting.blue, soloLv) }
		waiting = { red: [], blue: [] }
		state = "playing"
		inning = 1
		top = true
		score = { red: 0, blue: 0 }
		line = { red: [], blue: [] }
		cur = null
		pending = null
		changing = false
		msgAll(function (p) {
			return L(p, "⚾ プレイボール！ 5回制（3回以降10点差コールド / 同点なら7回までタイブレーク）", "⚾ Play ball! 5 innings (10-run rule after 3 / tie-break up to the 7th)")
		}, "#ffd84a")
		if (soloLv)
			msgAll(function (p) {
				return L(p, "🤖 NPCの強さ: ", "🤖 NPC level: ") + L(p, SKILL_NAME[soloLv][0], SKILL_NAME[soloLv][1])
			}, "#bbbbbb")
		else
			msgAll(function (p) {
				return L(p, "🤖 補充NPCの強さはランダムです", "🤖 Fill-in NPCs have random strength")
			}, "#bbbbbb")
		for (const k in teams) announceLineup(teams[k])
		flashAll("middleTextUpper", function (p) {
			return L(p, "プレイボール！", "Play ball!")
		}, 1800)
		setupHalf()
		nextAt = now() + 1800
	}
	function announceLineup(T) {
		const ids = humans(T).map(function (m) {
			return m.pid
		})
		for (let i = 0; i < ids.length; i++) {
			const p = ids[i]
			const m = memberOf(p)
			U.call("sendMessage", [p, "📋 " + tname(T.key, p) + L(p, "チーム  あなたは ", " team - you play ") + posName(m.pos, p) + L(p, "（打順 ", " (batting #") + (T.lineup.indexOf(m) + 1) + L(p, "番）", ")"), { color: T.key === "red" ? "#ff7b7b" : "#7bb8ff" }])
			U.call("sendMessage", [p, L(p, "打順: ", "Order: ") + T.lineup.map(function (x, j) {
				return (j + 1) + "." + mname(x, p) + "(" + posName(x.pos, p) + ")"
			}).join(" "), { color: "#dddddd" }])
		}
	}

	// 試合中の途中参加
	function joinMid(pid, team) {
		const already = memberOf(pid)
		if (already) {
			if (already.team !== team) U.call("sendMessage", [pid, L(pid, "⚾ 試合中はチームを変えられません", "⚾ You can't switch teams during a match"), { color: "#ff9f9f" }])
			return
		}
		const T = teams[team]
		if (humans(T).length >= MC.MAX_HUMANS) {
			U.call("sendMessage", [pid, L(pid, "⚾ このチームは満員です（9人）", "⚾ This team is full (9)"), { color: "#ff9f9f" }])
			return
		}
		if (Game.freeBatter() === pid || Pitching.human() === pid) Game.leaveRole(pid, true)
		if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
		const m = assignHuman(T, pid)
		if (!m) return
		if (T.lineup.indexOf(m) === -1) {
			let j = -1
			for (let i = 0; i < T.lineup.length && j === -1; i++) {
				const x = T.lineup[i]
				if (x.pid === null && x !== cur && onBase(x) === -1) j = i
			}
			if (j !== -1) T.lineup[j] = m
			else T.lineup.push(m)
		}
		UI.setRole(pid, "team")
		msgAll(function (p) {
			return "⚾ " + Game.name(pid) + L(p, " が" + tname(team, p) + "チームに途中参加！（" + posName(m.pos, p) + "）", " joined " + tname(team, p) + " mid-game! (" + posName(m.pos, p) + ")")
		}, team === "red" ? "#ff7b7b" : "#7bb8ff")
		U.call("sendMessage", [pid, L(pid, "あなたの打順: ", "Your batting slot: #") + (T.lineup.indexOf(m) + 1) + L(pid, "番 / 守備: ", " / position: ") + posName(m.pos, pid), { color: "#ffd84a" }])
		if (team === fk() && !changing) {
			if (m.pos === "P") ensurePitcher()
			else placeHumanFielder(m)
			refreshFielderMeshes()
		} else Game.tp(pid, Field.bench(sideOf(team)))
		UI.refreshAllHud()
	}

	// 抜ける（[X] / ロビーへ / 観戦席）: 試合中ならNPCに引き継ぐ
	function leave(pid, silent) {
		if (isWaiting(pid)) {
			for (const k in waiting) {
				const i = waiting[k].indexOf(pid)
				if (i !== -1) waiting[k].splice(i, 1)
			}
			UI.setRole(pid, "none")
			U.call("sendMessage", [pid, L(pid, "エントリーを取り消しました", "Entry cancelled"), { color: "#bbbbbb" }])
			return
		}
		const m = memberOf(pid)
		if (!m) return
		delete part[pid]
		toNpc(m, pid)
		Game.restoreMove(pid)
		UI.setRole(pid, "none")
		if (!silent) Game.teleportLobby(pid)
	}
	function onLeave(pid) {
		if (isWaiting(pid)) {
			for (const k in waiting) {
				const i = waiting[k].indexOf(pid)
				if (i !== -1) waiting[k].splice(i, 1)
			}
			return
		}
		const m = memberOf(pid)
		if (!m) return
		delete part[pid]
		toNpc(m, pid)
	}
	// プレイヤーのポジション・打順を NPC が引き継ぐ
	function toNpc(m, pid) {
		const nm = Game.name(pid)
		m.pid = null
		m.nja = nm + "(NPC)"
		m.nen = nm + "(NPC)"
		m.skill = 2
		m.rep = npcRep(2)
		delete stealIntent[pid]
		delete runnerPids[pid]
		msgAll(function (p) {
			return "🤖 " + nm + L(p, " が抜けたので、" + posName(m.pos, p) + "と打順はNPCが引き継ぎます", " left - an NPC takes over " + posName(m.pos, p) + " and the batting slot")
		}, "#bbbbbb")
		if (Batting.batter() === pid) Batting.exit(pid)
		if (cur === m) showNpcBatter()
		if (Pitching.human() === pid) Pitching.clearHuman()
		if (pending && (pending.pid === pid || pending.throwBy === pid)) finishPending(pending.res)
		if (pending && pending.pids) pending.pids = pending.pids.filter(function (x) {
			return x !== pid
		})
		if (humanCount() === 0) {
			endGame("abandon")
			return
		}
		if (!changing) refreshFielderMeshes()
		refreshRunners()
		UI.refreshAllHud()
	}

	// ---------------- 守備位置・メッシュ ----------------
	// 守備位置。状況に合わせてシフトする（前進守備・ゲッツー態勢・引っ張り警戒・長打警戒）
	function fielderSpot(pos) {
		const hm = Field.home()
		if (pos === "C") return [hm[0] + 2.4, hm[1], hm[2] - 2.8]
		const fs = CFG.FIELDERS
		const D = MC.SHIFT
		for (let i = 0; i < fs.length; i++) {
			if (fs[i].pos !== pos) continue
			let ang = fs[i].angle
			let dist = fs[i].dist
			if (active() && bases && cur && pos !== "P") {
				const inf = fs[i].infield
				const pull = batterSide() // 右打者はレフト(+)側へ引っ張る
				ang += pull * (inf ? D.PULL_IF : D.PULL_OF)
				if (inf && bases[2] && outs < 2) dist *= D.INFIELD_IN // 三塁走者を還さない前進守備
				else if (inf && bases[0] && outs < 2 && (pos === "2B" || pos === "SS")) {
					dist -= D.DP_IN // ゲッツー態勢：二遊間は二塁寄り・浅め
					ang += pos === "2B" ? D.DP_ANG : -D.DP_ANG
				}
				if (!inf) {
					const lvP = abilLv(cur, "power")
					dist += (lvP - 2) * D.OF_POWER // 長打力のある打者には深め
					if (outs === 2) dist += D.OF_TWO_OUT
				}
			}
			const a = U.deg2rad(ang)
			return [hm[0] + Field.LX() * dist * Math.sin(a), hm[1], hm[2] + dist * Math.cos(a)]
		}
		return hm
	}
	// 打者ごとに NPC 野手を守備位置へ（メッシュを動かすだけ）
	function positionFielders() {
		Play.clearReturning()
		// 捕手が人間なら常設の捕手メッシュは隠す（二重に見えないように）
		let humanC = false
		if (active() && teams) {
			const ms = teams[fk()].members
			for (let i = 0; i < ms.length; i++) if (ms[i].pos === "C" && ms[i].pid !== null && online(ms[i].pid)) humanC = true
		}
		Field.showCatcher(!humanC)
		for (const pos in fielderMeshPos) {
			const p = fielderSpot(pos)
			U.call("setPosition", [fielderMeshPos[pos], p[0], p[1], p[2]])
		}
	}
	function placeHumanFielder(m) {
		if (!online(m.pid) || m.pos === "P") return
		if (Minigames.activeOf(m.pid)) Minigames.stop(m.pid, true)
		if (Batting.batter() === m.pid) Batting.exit(m.pid)
		Game.restoreMove(m.pid)
		Game.tp(m.pid, fielderSpot(m.pos))
		UI.setRole(m.pid, "fielder")
		if (!helped["f" + m.pid]) {
			helped["f" + m.pid] = true
			const B = Profile.get(m.pid).fmode === "B"
			U.call("sendMessage", [m.pid, B ? L(m.pid, "🧤 守備モードB: 打球に走り寄って捕球！ 捕ったらクリックで送球（一番アウトにしやすい塁へ自動で投げます）", "🧤 Fielding mode B: run to the ball and catch it! Click to throw (it picks the best base automatically)") : L(m.pid, "🧤 守備モードA: 打球が飛んだら自動で追いかけ、捕って送球します", "🧤 Fielding mode A: you'll automatically chase, field and throw"), { color: "#9fd3ff" }])
		}
	}
	function mkPerson(pos, name) {
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, pos[0], pos[1], pos[2]])
		U.call("setEntityRotation", [id, 0, Math.PI, 0])
		return id
	}
	function delMesh(id) {
		if (id !== null && id !== undefined) U.call("deleteEntity", [id])
	}
	function refreshFielderMeshes() {
		Play.clearReturning()
		for (let i = 0; i < fielderMeshes.length; i++) delMesh(fielderMeshes[i])
		fielderMeshes = []
		fielderMeshPos = {}
		if (!active() || !teams) return
		const F = teams[fk()]
		for (let i = 0; i < F.members.length; i++) {
			const m = F.members[i]
			if (m.pid !== null || m.pos === "P" || m.pos === "C") continue // 投手はCPU投手メッシュ、捕手は打者視点のじゃまになるので出さない
			const id = mkPerson(fielderSpot(m.pos), m.nja + " (" + m.pos + ")")
			if (id !== null) {
				fielderMeshes.push(id)
				fielderMeshPos[m.pos] = id
			}
		}
	}
	function showNpcBatter() {
		hideNpcBatter()
		if (!cur || cur.pid !== null) return
		const sd = npcSide(cur)
		batterMesh = mkPerson(Field.batterStand(sd), cur.nja)
		if (batterMesh !== null) U.call("setEntityRotation", [batterMesh, 0, 0, 0]) // 投手(+Z)の方を向く
		if (batterMesh !== null) Bats.attachNpc("match", batterMesh, Field.batterStand(sd), sd)
	}
	function hideNpcBatter() {
		Bats.detach("match")
		delMesh(batterMesh)
		batterMesh = null
	}
	// 走者：人間は塁へテレポート（役割 runner）、NPC はメッシュ
	function refreshRunners() {
		const nowOn = {}
		for (let i = 0; i < 3; i++) {
			const r = bases[i]
			delMesh(runnerMeshes[i])
			runnerMeshes[i] = null
			if (!r || !active()) continue
			const bp = Field.basePos(i)
			if (r.m.pid !== null && online(r.m.pid)) {
				nowOn[r.m.pid] = true
				if (Minigames.activeOf(r.m.pid)) Minigames.stop(r.m.pid, true)
				Game.tp(r.m.pid, [bp[0], bp[1] + 0.6, bp[2]])
				if (UI.role(r.m.pid) !== "runner") {
					UI.setRole(r.m.pid, "runner")
					U.call("sendMessage", [r.m.pid, L(r.m.pid, "🏃 出塁！ [G]盗塁する / [V]盗塁しない を選ぶだけ。進塁・帰塁は自動です", "🏃 You're on base! Just choose [G] steal / [V] stay. Running is automatic."), { color: "#ffd84a" }])
				}
			} else runnerMeshes[i] = mkPerson([bp[0], bp[1] + 0.5, bp[2]], r.m.nja)
		}
		for (const pid in runnerPids) {
			if (nowOn[pid]) continue
			delete stealIntent[pid]
			if (online(pid) && UI.role(pid) === "runner") {
				UI.setRole(pid, "team")
				const m = memberOf(pid)
				if (m && cur !== m) Game.tp(pid, Field.bench(sideOf(m.team)))
			}
		}
		runnerPids = nowOn
	}
	function clearMeshes() {
		Play.clearReturning()
		for (let i = 0; i < fielderMeshes.length; i++) delMesh(fielderMeshes[i])
		fielderMeshes = []
		for (let j = 0; j < 3; j++) {
			delMesh(runnerMeshes[j])
			runnerMeshes[j] = null
		}
		hideNpcBatter()
	}

	// ---------------- 投手 ----------------
	function ensurePitcher() {
		if (!active() || !teams) return
		const pm = memberAt(teams[fk()], "P")
		const h = Pitching.human()
		if (pm.pid !== null && online(pm.pid)) {
			if (h === pm.pid) return
			if (h !== null) releaseHumanPitcher(h)
			if (Minigames.activeOf(pm.pid)) Minigames.stop(pm.pid, true)
			if (Batting.batter() === pm.pid) Batting.exit(pm.pid)
			Pitching.abort()
			Pitching.setHuman(pm.pid)
			Game.tp(pm.pid, Field.pitcherStand())
			U.call("setClientOptions", [pm.pid, { speedMultiplier: 0, jumpAmount: 0, canChange: false }])
			U.call("setCameraDirection", [pm.pid, [0, -0.08, -1]])
			UI.setRole(pm.pid, "pitcher")
			if (!helped["p" + pm.pid]) {
				helped["p" + pm.pid] = true
				UI.showPitcherHelp(pm.pid)
				U.call("sendMessage", [pm.pid, L(pm.pid, "💪 スタミナが減ると球速・コントロール・変化量が落ちます（HUDのゲージ）", "💪 As stamina drops, velocity, control and break get worse (see the HUD gauge)"), { color: "#ffb36b" }])
			}
		} else if (h !== null) releaseHumanPitcher(h)
	}
	function releaseHumanPitcher(h) {
		Pitching.abort()
		Pitching.clearHuman()
		Game.restoreMove(h)
		const m = memberOf(h)
		if (m && m.team === fk() && !changing) placeHumanFielder(m)
		else if (online(h)) UI.setRole(h, m ? "team" : "none")
	}
	// 投手交代：投手希望の人間が複数いれば、イニングの区切りやスタミナ低下で交代
	function autoPitcherChange(F, boundary) {
		const pm = memberAt(F, "P")
		const ratio = pm.stamina / stMax(pm)
		const cands = F.members.filter(function (m) {
			return m !== pm && m.pid !== null && online(m.pid) && Profile.get(m.pid).pos === "P"
		})
		if (cands.length > 0) {
			const need = ratio <= MC.STAMINA_SWAP || pm.pid === null || (boundary && (ratio < 0.6 || pm.ip >= 2))
			if (!need) return false
			let best = null
			for (let i = 0; i < cands.length; i++) {
				const r = cands[i].stamina / stMax(cands[i])
				if (!best || r > best.r) best = { m: cands[i], r: r }
			}
			if (pm.pid !== null && best.r < ratio + 0.1) return false
			const np = best.m
			const oldPos = np.pos
			np.pos = "P"
			pm.pos = oldPos
			np.ip = 0
			msgAll(function (p) {
				return "🔄 " + tname(F.key, p) + L(p, " 投手交代: ", " pitching change: ") + mname(pm, p) + " → " + mname(np, p) + L(p, "（スタミナ ", " (stamina ") + Math.round(best.r * 100) + "%)"
			}, "#ffd84a")
			if (F.key === fk() && !changing) {
				ensurePitcher()
				if (pm.pid !== null) placeHumanFielder(pm)
				refreshFielderMeshes()
			}
			return true
		}
		if (pm.pid === null && ratio <= MC.NPC_RELIEF) {
			const nm = NPC_NAMES[nameSeq++ % NPC_NAMES.length]
			const old = { ja: pm.nja, en: pm.nen }
			pm.nja = nm[0]
			pm.nen = nm[1]
			pm.rep = npcRep(pm.skill)
			pm.stamina = stMax(pm)
			pm.ip = 0
			F.relief++
			msgAll(function (p) {
				return "🔄 " + tname(F.key, p) + L(p, " 投手交代（リリーフ）: " + old.ja + " → " + pm.nja, " relief pitcher: " + old.en + " → " + pm.nen)
			}, "#ffd84a")
			return true
		}
		return false
	}
	// スタミナによる補正（0〜1 の疲労度 f）
	function tired() {
		if (!teams) return 0
		const pm = memberAt(teams[fk()], "P")
		const r = pm.stamina / stMax(pm)
		return r >= MC.STAMINA_LOW ? 0 : U.clamp((MC.STAMINA_LOW - r) / MC.STAMINA_LOW, 0, 1)
	}
	function pitchMods() {
		const f = tired()
		return { speed: MC.TIRED_SPEED * f, brk: 1 - MC.TIRED_BREAK * f, scatter: 1 + (MC.TIRED_SCATTER - 1) * f, strike: -0.25 * f, f: f }
	}
	function adjustPitch(def) {
		const pm = memberAt(teams[fk()], "P")
		const mo = pitchMods()
		let brk = mo.brk * abilEffM(pm, "breaking")
		if (pm.pid && Profile.hasSkill(pm.pid, "k") && strikes === 2) brk *= 1.12 // 奪三振
		return Pitches.adjust(def, abilEffM(pm, "velo") + mo.speed, brk)
	}
	// ---------------- 捕手のサイン（投手は必ず従うわけではない） ----------------
	let sign = null // { key, loc, human, used }
	let signFollow = false
	function locName(loc, pid) {
		const ja = { mid: "真ん中", in: "内角", out: "外角", high: "高め", low: "低め" }
		const en = { mid: "middle", in: "inside", out: "outside", high: "up", low: "down" }
		return L(pid, ja[loc], en[loc])
	}
	function catcherHuman() {
		if (!active() || !teams) return null
		const c = memberAt(teams[fk()], "C")
		return c && c.pid !== null && online(c.pid) ? c.pid : null
	}
	// 投手の持ち球（サインで選べる球種）
	function pitcherKeys() {
		const pm = memberAt(teams[fk()], "P")
		if (pm && pm.pid !== null && online(pm.pid)) {
			const ds = Profile.loadoutDefs(pm.pid) || []
			const ks = ds.map(function (d) {
				return d.key
			})
			if (ks.length) return ks
		}
		return (pm && pm.rep) || ["straight"]
	}
	// サインのコース: u=横(+は捕手から見て右)・w=縦、ゾーン半幅/半高さ単位（±1 がゾーンの縁、それ以上はボール球）
	const SIGN_MAX = 1.3
	const SIGN_STEP = 0.25
	function locUW(loc) {
		const t = { mid: [0, 0], in: [0.7, 0], out: [-0.7, 0], high: [0, 0.7], low: [0, -0.75] }[loc] || [0, 0]
		return t
	}
	function spotName(sg, pid) {
		const ax = Math.abs(sg.u) < 0.2 ? "" : sg.u * Field.LX() * -1 > 0 ? "R" : "L" // 捕手から見た左右
		const ay = Math.abs(sg.w) < 0.2 ? "" : sg.w > 0 ? "U" : "D"
		const ball = Math.abs(sg.u) > 1 || Math.abs(sg.w) > 1
		let ja = (ay === "U" ? "高め" : ay === "D" ? "低め" : "") + (ax === "R" ? "右" : ax === "L" ? "左" : "")
		let en = (ay === "U" ? "up " : ay === "D" ? "down " : "") + (ax === "R" ? "right" : ax === "L" ? "left" : "")
		if (!ja) {
			ja = "真ん中"
			en = "middle"
		}
		return L(pid, ja + (ball ? "（ボール球）" : ""), en.trim() + (ball ? " (ball)" : ""))
	}
	function signText(pid) {
		if (!sign) return ""
		const d = Pitches.get(sign.key)
		return "🤚 " + L(pid, "サイン: ", "Sign: ") + (d ? Pitches.nameOf(d, pid) : sign.key) + " / " + spotName(sign, pid)
	}
	// サインの狙い位置マーカー（捕手と人間投手にだけ見える）
	let signMarker = null
	function updateSignMarker() {
		const show = sign && active()
		if (!show) {
			if (signMarker !== null) U.call("setPosition", [signMarker, 0, -200, 0])
			return
		}
		if (signMarker === null) {
			signMarker = U.call("attemptCreateMeshEntity", ["Box", { width: 0.2, height: 0.2, depth: 0.02, diffuseColor: [80, 200, 255], emissiveColor: [80, 200, 255], meshOffset: [0, 0, 0], hideDist: 80 }, ""], null)
			if (signMarker === undefined) signMarker = null
			if (signMarker === null) return
			U.call("setTargetedPlayerSettingForEveryone", [signMarker, "canSee", false, true])
		}
		const z = Field.zone()
		U.call("setPosition", [signMarker, z.cx + sign.u * z.halfW, z.cy + sign.w * z.halfH + CFG.MESH_Y_OFFSET, z.z + 0.4])
		const pm = memberAt(teams[fk()], "P")
		const who = [catcherHuman(), pm && pm.pid !== null && online(pm.pid) ? pm.pid : null]
		for (let i = 0; i < who.length; i++) if (who[i]) U.call("setOtherEntitySetting", [who[i], signMarker, "canSee", true])
	}
	function showSign() {
		const pm = memberAt(teams[fk()], "P")
		if (pm && pm.pid !== null && online(pm.pid)) U.flash(pm.pid, "middleTextUpper", signText(pm.pid), 4000)
		const c = catcherHuman()
		if (c) U.flash(c, "middleTextUpper", signText(c) + L(c, "  [←→]球種 [↑↓]高さ [Z/N]左右", "  [←→] pitch [↑↓] height [Z/N] side"), 4000)
		updateSignMarker()
	}
	// 人間の捕手がボタンでサインを変える。what: "prev"|"next"（球種）, "up"|"down"|"left"|"right"（コース）
	function signButton(pid, what) {
		if (catcherHuman() !== pid) return false
		const ks = pitcherKeys()
		if (!sign || !sign.human) sign = { key: ks[0], u: 0, w: 0, human: true }
		const i = Math.max(0, ks.indexOf(sign.key))
		if (what === "next") sign.key = ks[(i + 1) % ks.length]
		else if (what === "prev") sign.key = ks[(i + ks.length - 1) % ks.length]
		else if (what === "up") sign.w = U.clamp(sign.w + SIGN_STEP, -SIGN_MAX, SIGN_MAX)
		else if (what === "down") sign.w = U.clamp(sign.w - SIGN_STEP, -SIGN_MAX, SIGN_MAX)
		else if (what === "right") sign.u = U.clamp(sign.u + SIGN_STEP * -Field.LX(), -SIGN_MAX, SIGN_MAX)
		else if (what === "left") sign.u = U.clamp(sign.u - SIGN_STEP * -Field.LX(), -SIGN_MAX, SIGN_MAX)
		showSign()
		return true
	}
	// CPU 捕手は投げるたびに状況でサインを出す
	function ensureSign() {
		if (sign && sign.human && catcherHuman()) return
		const ks = pitcherKeys()
		let loc = U.pick(["mid", "in", "out", "high", "low"])
		if (strikes === 2 && Math.random() < 0.5) loc = U.pick(["low", "out"]) // 追い込んだら低め・外の釣り球
		if (balls === 3) loc = "mid"
		const uw = locUW(loc)
		sign = { key: U.pick(ks), u: uw[0], w: uw[1], human: false }
		showSign()
	}
	function cpuPitchDef() {
		const pm = memberAt(teams[fk()], "P")
		ensureSign()
		const rep = pm.rep || ["straight"]
		signFollow = !!sign && rep.indexOf(sign.key) !== -1 && Math.random() < MC.SIGN_FOLLOW
		if (signFollow) return Pitches.get(sign.key) || Pitches.get("straight")
		if (sign && sign.human) {
			const c = catcherHuman()
			if (c) U.flash(c, "middleTextLower", L(c, "投手が首を振った…", "The pitcher shook you off..."), 1500)
		}
		return Pitches.get(U.pick(rep)) || Pitches.get("straight")
	}
	// サインに従うときの狙い（ゾーン基準。コントロールでばらつく）
	function signTarget(batterId) {
		if (!signFollow || !sign) return null
		const z = Field.zone()
		const side = batterId ? (Batting.hand(batterId) === "L" ? -1 : 1) : batterSide()
		// CPU 捕手のサインは打者基準（内角=打者側）、人間の捕手は自分で指定した絶対位置
		let u = sign.human ? sign.u : sign.u * Field.LX() * side
		let w = sign.w
		const pm = memberAt(teams[fk()], "P")
		const sc = U.clamp(0.45 - abilLv(pm, "control") * 0.04, 0.12, 0.6)
		u += U.rand(-sc, sc)
		w += U.rand(-sc, sc)
		signFollow = false
		return [z.cx + u * z.halfW, z.cy + w * z.halfH, z.z]
	}
	function cpuStrikeRate() {
		const pm = memberAt(teams[fk()], "P")
		const ctl = abilLv(pm, "control")
		return U.clamp(0.5 + ctl * 0.03 + pitchMods().strike + (balls === 3 ? 0.12 : 0), 0.25, 0.85)
	}

	// ---------------- イニング進行 ----------------
	function setupHalf() {
		outs = 0
		balls = 0
		strikes = 0
		bases = [null, null, null]
		cur = null
		pending = null
		const B = teams[bk()]
		const F = teams[fk()]
		line[bk()].push(0)
		// 延長タイブレーク：無死一・二塁から（直前の2人が走者）
		if (inning > MC.INNINGS) {
			const n = B.lineup.length
			bases[1] = { m: B.lineup[(B.idx - 2 + n * 2) % n] }
			bases[0] = { m: B.lineup[(B.idx - 1 + n * 2) % n] }
		}
		autoPitcherChange(F, true)
		// 攻撃側の人間はベンチへ（自由に行動＝ミニゲームOK）
		const hb = humans(B)
		for (let i = 0; i < hb.length; i++) {
			const p = hb[i].pid
			if (!online(p)) continue
			if (Pitching.human() === p) releaseHumanPitcher(p)
			if (Batting.batter() === p) Batting.exit(p)
			Game.restoreMove(p)
			if (onBase(hb[i]) !== -1) continue
			UI.setRole(p, "team")
			if (!Minigames.activeOf(p)) Game.tp(p, Field.bench(sideOf(B.key)))
			U.call("sendMessage", [p, L(p, "🏏 攻撃中！ 打順が来るまでミニゲームで遊べます（近づいたらネクストサークルへ移動）", "🏏 Your team is batting! Play minigames until your turn (you'll be moved to the on-deck circle)"), { color: "#9fd3ff" }])
		}
		// 守備側の人間は守備位置へ
		const hf = humans(F)
		for (let j = 0; j < hf.length; j++) placeHumanFielder(hf[j])
		ensurePitcher()
		refreshFielderMeshes()
		refreshRunners()
		const tb = inning > MC.INNINGS
		flashAll("middleTextUpper", function (p) {
			return inning + L(p, top ? "回表 " : "回裏 ", top ? " Top " : " Bottom ") + tname(bk(), p) + L(p, "の攻撃", " batting") + (tb ? L(p, "（タイブレーク 無死一・二塁）", " (tie-break: runners on 1st & 2nd)") : "")
		}, 2200)
		Field.setScoreboard(score.red, score.blue, inning, top)
		updateBoard()
	}
	function nextBatter() {
		if (!active() || cur || pending || changing) return
		const B = teams[bk()]
		const n = B.lineup.length
		const m = B.lineup[B.idx % n]
		// 打順の選手が塁上にいる（打順4人の時など）→ 代走NPCに交代
		const ob = onBase(m)
		if (ob !== -1) bases[ob] = { m: { team: B.key, pid: null, nja: L(null, "代走", "PR"), nen: "PR", skill: 2, pos: "PR" }, courtesy: true }
		cur = m
		paSeq++
		balls = 0
		strikes = 0
		refreshRunners()
		if (m.pid !== null && online(m.pid)) {
			hideNpcBatter()
			if (Minigames.activeOf(m.pid)) Minigames.stop(m.pid, true)
			Batting.enter(m.pid)
			UI.setRole(m.pid, "batter")
			if (!helped["b" + m.pid]) {
				helped["b" + m.pid] = true
				UI.showBatterHelp(m.pid)
			}
		} else showNpcBatter()
		ensurePitcher()
		positionFielders()
		Pitching.scheduleNext(CFG.PITCH.FIRST_PITCH_MS)
		const no = (B.idx % n) + 1
		flashAll("middleTextUpper", function (p) {
			return no + L(p, "番 ", ". ") + mname(m, p) + "（" + tname(B.key, p) + " " + posName(m.pos, p) + "）"
		}, 1500)
		// ネクストバッター（打順が近づいたら案内）
		onDeckPid = null
		const nx = B.lineup[(B.idx + 1) % n]
		if (nx !== m && nx.pid !== null && online(nx.pid) && onBase(nx) === -1) {
			if (Minigames.activeOf(nx.pid)) Minigames.stop(nx.pid, true)
			Game.tp(nx.pid, Field.onDeck(sideOf(B.key)))
			onDeckPid = nx.pid
			UI.setRole(nx.pid, "team")
			U.flash(nx.pid, "middleTextLower", L(nx.pid, "ネクストバッター！ サークルで準備", "On deck! Get ready in the circle"), 2200)
		}
		const nx2 = B.lineup[(B.idx + MC.ON_DECK_WARN) % n]
		if (n > 2 && nx2 !== m && nx2 !== nx && nx2.pid !== null && online(nx2.pid)) U.call("sendMessage", [nx2.pid, L(nx2.pid, "⏳ もうすぐ打順です（あと2人）", "⏳ You're up soon (2 batters away)"), { color: "#ffd84a" }])
		updateBoard()
	}
	function endPA(delay, keepIdx) {
		const m = cur
		cur = null
		hideNpcBatter()
		const B = teams[bk()]
		if (!keepIdx) B.idx = (B.idx + 1) % B.lineup.length
		balls = 0
		strikes = 0
		if (m && m.pid !== null && Batting.batter() === m.pid) {
			Batting.exit(m.pid)
			if (onBase(m) === -1 && online(m.pid)) {
				UI.setRole(m.pid, "team")
				Game.tp(m.pid, Field.bench(sideOf(m.team)))
			}
		}
		refreshRunners()
		if (m && m.pid) Profile.save(m.pid)
		if (checkWalkOff()) return
		if (outs >= 3) {
			endHalf()
			return
		}
		autoPitcherChange(teams[fk()], false)
		nextAt = now() + delay
		updateBoard()
	}
	function endHalf() {
		const F = teams[fk()]
		memberAt(F, "P").ip++
		changing = true
		cur = null
		Field.setScoreboard(score.red, score.blue, inning, top)
		const over = checkEndAfterHalf()
		if (over) {
			U.after(1500, function () {
				if (state === "playing") endGame(over)
			})
			return
		}
		U.after(700, function () {
			flashAll("middleTextUpper", function (p) {
				return L(p, "スリーアウト！ チェンジ", "Three outs! Change sides")
			}, 1600)
		})
		U.after(MC.CHANGE_MS, function () {
			if (state !== "playing") return
			if (top) top = false
			else {
				inning++
				top = true
			}
			changing = false
			setupHalf()
			nextAt = now() + 900
		})
	}
	function checkEndAfterHalf() {
		const r = score.red,
			b = score.blue
		if (top) {
			if (inning >= MC.INNINGS && b > r) return "win" // 裏の攻撃は不要
			if (inning > MC.COLD_FROM && b - r >= MC.COLD_DIFF) return "cold"
		} else {
			if (inning >= MC.COLD_FROM && inning < MC.INNINGS && Math.abs(r - b) >= MC.COLD_DIFF) return "cold"
			if (inning >= MC.INNINGS) {
				if (r !== b) return "win"
				if (inning >= MC.LAST_INNING) return "draw"
			}
		}
		return null
	}
	function checkWalkOff() {
		if (!top && inning >= MC.INNINGS && score.blue > score.red) {
			changing = true
			U.after(1800, function () {
				if (state === "playing") endGame("walkoff")
			})
			return true
		}
		return false
	}

	// ---------------- 投球の瞬間 ----------------
	function onRelease(live) {
		if (!active() || live.paId !== paSeq || !cur) return
		if (sign && !sign.human) {
			sign = null // CPU 捕手は次の球でまた出す
			updateSignMarker()
		}
		else if (sign && sign.human) U.after(1800, showSign)
		const pm = memberAt(teams[fk()], "P")
		const iron = pm.pid && Profile.hasSkill(pm.pid, "iron") ? 0.8 : 1 // 鉄腕
		pm.stamina = Math.max(0, pm.stamina - MC.STAMINA_PER_PITCH * iron * (0.75 + (live.traj.kmh - 100) / 160))
		if (pm.pid && pm.stamina / stMax(pm) < MC.STAMINA_LOW && !pm.warned) {
			pm.warned = true
			U.call("sendMessage", [pm.pid, L(pm.pid, "😓 スタミナ低下！ 球速・コントロール・変化量が落ちています", "😓 You're getting tired! Velocity, control and break are dropping"), { color: "#ff9f4a" }])
		}
		if (pm.stamina / stMax(pm) >= MC.STAMINA_LOW) pm.warned = false
		// 盗塁（先の走者から）
		live.steals = []
		for (let i = 1; i >= 0; i--) {
			const r = bases[i]
			if (!r || r.m.pid === null || !stealIntent[r.m.pid]) continue
			const ahead = bases[i + 1]
			if (ahead && live.steals.indexOf(i + 1) === -1) continue
			live.steals.push(i)
			flashAll("middleTextLower", function (p) {
				return "🏃 " + mname(r.m, p) + L(p, " スタート！ 盗塁！", " is running! Steal attempt!")
			}, 1200)
		}
		if (cur.pid === null) planNpcSwing(live)
		if (now() - hudAt > 300) {
			hudAt = now()
			UI.refreshAllHud()
		}
	}
	// NPC 打者：コース・球種・能力からスイングとミートを決め、到達時刻に振る
	// NPC 打者の打席（+1 右 / -1 左）。選手ごとに一度だけ決める（約3割が左打ち）
	function npcSide(m) {
		if (!m) return 1
		if (m.bats === undefined) m.bats = Math.random() < CFG.MATCH.NPC_LEFTY_RATE ? -1 : 1
		return m.bats
	}
	function batterSide() {
		if (!cur) return 1
		return cur.pid ? (Batting.hand(cur.pid) === "L" ? -1 : 1) : npcSide(cur)
	}
	function planNpcSwing(live) {
		const m = cur
		const lvC = abilLv(m, "contact")
		const lvP = abilLv(m, "power")
		const a = live.traj.arrive
		const z = Field.zone()
		const tol = CFG.ZONE.BALL_TOLERANCE + CFG.BALL.SIZE / 2
		const inZone = a[0] >= z.left - tol && a[0] <= z.right + tol && a[1] >= z.bottom - tol && a[1] <= z.top + tol
		let pSwing = inZone ? 0.62 + 0.035 * lvC : 0.32 - 0.03 * lvC
		if (strikes === 2) pSwing += inZone ? 0.25 : 0.12
		if (balls === 3 && !inZone) pSwing -= 0.12
		if (Math.random() >= pSwing) return
		const def = live.def
		const diff = Math.max(0, (live.traj.kmh - 125) / 60) + (Math.abs(def.h) + Math.abs(def.v)) * 0.12 + (def.wob ? 0.2 : 0) + (inZone ? 0 : 0.35) + (def.tired ? -0.15 : 0)
		const contact = Math.random() < U.clamp(0.55 + 0.055 * lvC - diff * 0.35, 0.12, 0.93)
		const pa = paSeq
		U.after(Math.max(0, live.arriveAt - now()), function () {
			if (!active() || paSeq !== pa || Pitching.getLive() !== live) return
			if (!contact) return Batting.npcSwing(null)
			const sp = 1 - lvC * 0.07
			const e = U.rand(-1, 1) * CFG.BAT.HIT_WINDOW_MS * 0.75 * sp
			const dxn = U.rand(-0.85, 0.85) * sp
			const dyn = U.rand(-0.85, 0.85) * sp
			const r = Math.sqrt(dxn * dxn + dyn * dyn)
			Batting.npcSwing({ e: e, dxn: dxn, dyn: dyn, r: r, core: r <= CFG.BAT.CORE_R && Math.abs(e) <= CFG.BAT.JUST_MS * 1.5, power: Math.random() < 0.15 + 0.04 * lvP, timingText: "", vMult: Profile.eff("power", lvP), side: npcSide(m) })
		})
	}

	// ---------------- 結果 ----------------
	function tellAll(option, fn, ms) {
		flashAll(option, fn, ms)
	}
	function pitchLine(live, p) {
		const pm = memberAt(teams[fk()], "P")
		return Pitches.nameOf(live.def, p) + "  " + live.traj.kmh + "km/h" + (live.def.tired ? L(p, "（疲労）", " (tired)") : "") + "  " + mname(pm, p)
	}
	function resolveSteals(live, outcome) {
		const st = live.steals || []
		const F = teams[fk()]
		const c = memberAt(F, "C")
		for (let k = 0; k < st.length; k++) {
			const i = st[k]
			const r = bases[i]
			if (!r || bases[i + 1]) continue
			delete stealIntent[r.m.pid]
			let p = MC.STEAL_BASE + (abilLv(r.m, "speed") - 2) * 0.06 - (abilLv(c, "control") - 3) * 0.02 - (live.traj.kmh - 135) / 300 + (outcome === "ball" ? 0.04 : 0)
			if (i === 1) p -= 0.08
			if (r.m.pid && Profile.hasSkill(r.m.pid, "steal")) p += 0.12 // 盗塁◎
			p = U.clamp(p, 0.15, 0.92)
			bases[i] = null
			if (Math.random() < p) {
				bases[i + 1] = r
				if (r.m.pid) {
					stat(r.m.pid).sb++
					Profile.stats(r.m.pid).sb++
				}
				tellAll("middleTextLower", function (pp) {
					return "🏃 " + mname(r.m, pp) + L(pp, " 盗塁成功！", " steals " + (i === 0 ? "second!" : "third!"))
				}, 1500)
			} else {
				outs++
				if (c.pid) stat(c.pid).outs++
				tellAll("middleTextLower", function (pp) {
					return "❌ " + mname(r.m, pp) + L(pp, " 盗塁失敗… アウト", " caught stealing - out")
				}, 1500)
			}
		}
	}
	function onPitchResult(live, outcome) {
		if (!active() || live.paId !== paSeq || !cur) {
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return
		}
		const bm = cur
		const pp = live.pitcherId
		tellAll("middleTextLower", function (p) {
			return pitchLine(live, p)
		}, 1500)
		resolveSteals(live, outcome)
		if (outs >= 3) {
			refreshRunners()
			endPA(CFG.MATCH.PA_GAP_MS, true)
			return
		}
		let paOver = false
		if (outcome === "ball") {
			balls++
			if (balls >= 4) {
				const runs = forceAdvance(bm)
				if (bm.pid) {
					stat(bm.pid).bb++
					Profile.stats(bm.pid).bb++
					stat(bm.pid).rbi += runs
				}
				tellAll("middleTextUpper", function (p) {
					return L(p, "フォアボール", "Ball four - walk")
				}, 1400)
				addRuns(runs)
				paOver = true
			} else
				tellAll("middleTextUpper", function (p) {
					return L(p, "ボール", "Ball")
				}, 800)
		} else {
			strikes++
			const S = CFG.SOUNDS.STRIKE
			if (bm.pid) U.call("playSound", [bm.pid, S[0], S[1], S[2]])
			if (strikes >= 3) {
				outs++
				if (bm.pid) {
					stat(bm.pid).ab++
					stat(bm.pid).k++
					const ps = Profile.stats(bm.pid)
					ps.ab++
					ps.k++
					Profile.onAttempt(bm.pid, false)
				}
				if (pp) {
					stat(pp).pk++
					stat(pp).outs++
					Profile.stats(pp).pk++
					Profile.onAttempt(pp, true)
				}
				const K = CFG.SOUNDS.STRIKEOUT
				U.call("broadcastSound", [K[0], K[1], K[2], { playerIdOrPos: Field.home(), maxHearDist: 80, refDistance: 10 }])
				tellAll("middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り三振！", "Strikeout swinging!") : L(p, "見逃し三振！", "Called strike three!")
				}, 1400)
				paOver = true
			} else
				tellAll("middleTextUpper", function (p) {
					return outcome === "swinging" ? L(p, "空振り！ストライク", "Swinging strike") : L(p, "ストライク！", "Strike!")
				}, 800)
		}
		if (paOver) endPA(MC.PA_GAP_MS)
		else {
			refreshRunners()
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			updateBoard()
		}
	}
	// 四球：押し出しの分だけ進塁
	function forceAdvance(bm) {
		let runs = 0
		const r0 = { m: bm }
		if (bases[0]) {
			if (bases[1]) {
				if (bases[2]) {
					runs++
					scored(bases[2])
				}
				bases[2] = bases[1]
			}
			bases[1] = bases[0]
		}
		bases[0] = r0
		return runs
	}
	function scored(r) {
		if (r && r.m && r.m.pid) stat(r.m.pid).r++
	}
	function speedBonus(r) {
		return (abilLv(r.m, "speed") - 2) * 0.05
	}
	// 安打の自動走塁（足の速さで1つ余分に進むことも）
	function hitAdvance(n, bm) {
		let runs = 0
		const nb = [null, null, null]
		for (let i = 2; i >= 0; i--) {
			const r = bases[i]
			if (!r) continue
			let to = i + n
			if (n === 1 && i === 1 && Math.random() < 0.5 + speedBonus(r)) to++
			if (n === 2 && i === 0 && Math.random() < 0.4 + speedBonus(r)) to++
			while (to < 3 && nb[to]) to++
			if (to >= 3) {
				runs++
				scored(r)
			} else nb[to] = r
		}
		if (n >= 4) {
			runs++
			scored({ m: bm })
		} else nb[n - 1] = { m: bm }
		bases = nb
		return runs
	}
	function addRuns(n) {
		if (n <= 0) return
		score[bk()] += n
		const ln = line[bk()]
		ln[ln.length - 1] += n
		const C = CFG.SOUNDS.CHEER
		U.call("broadcastSound", [C[0], C[1] * 0.7, C[2]])
		tellAll("middleTextTop", function (p) {
			return "🎉 " + tname(bk(), p) + " " + n + L(p, "点！  赤 ", " run(s)!  Red ") + score.red + " - " + score.blue + L(p, " 青", " Blue")
		}, 2600)
		Field.setScoreboard(score.red, score.blue, inning, top)
	}
	function kindLabel(res, p) {
		const k = res.kind
		if (res.fine) return L(p, "ファインプレー！ アウト", "Fine play! Out")
		if (k === "out") return L(p, "アウト", "Out")
		if (k === "single") return L(p, "ヒット！", "Single!")
		if (k === "double") return L(p, "ツーベース！", "Double!")
		if (k === "triple") return L(p, "スリーベース！！", "Triple!!")
		if (k === "fc") return L(p, "フィルダースチョイス", "Fielder's choice")
		if (k === "hr") return L(p, "ホームラン！！", "HOME RUN!!")
		return L(p, "ファウル", "Foul")
	}
	function onBattedResult(s, res) {
		if (!active() || s.paId !== paSeq || !cur) return
		const bm = cur
		const pp = s.pitcherId
		const ms = res.kind === "hr" ? 2600 : 1500
		tellAll("middleTextUpper", function (p) {
			if (res.labelFn) return res.labelFn(p)
			return p === bm.pid ? res.label : kindLabel(res, p) + (res.distM ? "  " + res.distM + "m" : "")
		}, ms)
		tellAll("middleTextLower", function (p) {
			return mname(bm, p) + "  " + L(p, "打球 ", "EV ") + Math.round(s.v * 3.6) + "km/h" + (res.distM ? "  " + res.distM + "m" : "")
		}, ms)
		if (res.kind === "foul") {
			if (strikes < 2) strikes++
			const F = CFG.SOUNDS.FOUL
			U.call("broadcastSound", [F[0], F[1], F[2], { playerIdOrPos: Field.home(), maxHearDist: 60, refDistance: 8 }])
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			updateBoard()
			return
		}
		if (res.play) return applyPlay(s, res, bm, pp)
		const bst = bm.pid ? stat(bm.pid) : null
		const pst = bm.pid ? Profile.stats(bm.pid) : null
		if (bst) {
			bst.ab++
			pst.ab++
		}
		let delay = MC.PA_GAP_MS + 500
		if (res.kind === "out") {
			outs++
			if (pp) stat(pp).outs++
			if (res.by && res.by !== pp) stat(res.by).outs++
			if (bm.pid) Profile.onAttempt(bm.pid, false)
			let runs = 0
			if (outs < 3) {
				if (res.fly && bases[2] && (res.distM || 0) >= 55) {
					// 犠牲フライ
					runs++
					scored(bases[2])
					bases[2] = null
					if (bst) bst.ab-- // 犠飛は打数に数えない
					if (pst) pst.ab--
					tellAll("middleTextLower", function (p) {
						return L(p, "タッチアップ！ 犠牲フライ", "Tag up! Sacrifice fly")
					}, 1500)
				} else if (res.ground) {
					if (bases[0] && outs < 3 && Math.random() < 0.3) {
						outs++
						bases[0] = null
						tellAll("middleTextLower", function (p) {
							return L(p, "ゲッツー！", "Double play!")
						}, 1500)
					} else {
						if (bases[2] && outs < 3 && Math.random() < 0.5) {
							runs++
							scored(bases[2])
							bases[2] = null
						}
						if (bases[1] && !bases[2]) {
							bases[2] = bases[1]
							bases[1] = null
						}
						if (bases[0] && !bases[1]) {
							bases[1] = bases[0]
							bases[0] = null
						}
					}
				}
			}
			if (outs >= 3) runs = 0
			if (bst) bst.rbi += runs
			addRuns(runs)
		} else {
			if (bm.pid) {
				bst.h++
				pst.h++
				Profile.onAttempt(bm.pid, true)
				if (res.distM && res.distM > pst.best) pst.best = res.distM
			}
			let runs = 0
			if (res.kind === "hr") {
				if (bst) {
					bst.hr++
					pst.hr++
				}
				runs = hitAdvance(4, bm)
				delay = CFG.PITCH.AFTER_HR_MS
				msgAll(function (p) {
					return "🎆 " + mname(bm, p) + L(p, " のホームラン！ 飛距離 ", " homers! ") + res.distM + "m"
				}, "#ffd84a")
			} else {
				const n = res.kind === "double" ? 2 : res.kind === "triple" ? 3 : 1
				runs = hitAdvance(n, bm)
				const C = CFG.SOUNDS.CHEER
				if (bm.pid) U.call("playSound", [bm.pid, C[0], C[1] * 0.6, C[2]])
			}
			if (bst) {
				bst.rbi += runs
				pst.rbi += runs
			}
			addRuns(runs)
		}
		endPA(delay)
	}

	// ---------------- 打った後のプレー（Play）との連携 ----------------
	// 守備側9人・走者・打者走者の情報を渡す（一人一人が Play の中で自律的に動く）
	function playSetup(s) {
		if (!active() || s.paId !== paSeq || !cur || !teams) return null
		const F = teams[fk()]
		const fielders = []
		for (let i = 0; i < F.members.length; i++) {
			const m = F.members[i]
			const at = m.pos === "P" ? Field.pitcherStand() : m.pos === "C" ? Play.spotOf("C") : fielderSpot(m.pos)
			const hum = m.pid !== null && online(m.pid)
			const f = Play.npcFielder(m.pos, at, abilLv(m, "defense"), hum ? null : fielderMeshPos[m.pos] === undefined ? null : fielderMeshPos[m.pos])
			f.speed = abilEffM(m, "speed")
			f.reach = CFG.PLAY.REACH * abilEffM(m, "defense")
			f.arm = CFG.PLAY.THROW_SPEED * abilEffM(m, "arm")
			f.react *= hum ? 1 : 1.25 - 0.1 * m.skill
			f.name = m.nja
			if (hum) {
				f.pid = m.pid
				f.needMesh = false
				f.mode = m.pos !== "P" && Profile.get(m.pid).fmode === "B" ? "B" : "A"
				const q = U.call("getPosition", [m.pid], null)
				if (q && f.mode === "B") f.p = [q[0], q[1], q[2]]
			}
			fielders.push(f)
		}
		const runners = []
		for (let i = 0; i < 3; i++) {
			const r = bases[i]
			if (!r) continue
			delMesh(runnerMeshes[i]) // 塁上のNPCメッシュは Play の走るメッシュに置き換え
			runnerMeshes[i] = null
			const hp = r.m.pid !== null && online(r.m.pid) ? r.m.pid : null
			runners.push({ ref: r, m: r.m, pid: hp, speed: abilEffM(r.m, "speed"), base: i, steal: !!(r.m.pid && stealIntent[r.m.pid]), name: r.m.nja })
		}
		// ベンチで待っている人も中継カメラで見られる
		const cams = humans(teams[bk()])
			.filter(function (m) {
				return benchWaiting(m)
			})
			.map(function (m) {
				return m.pid
			})
		// 打った瞬間、打席の打者そのものが走る（人間は本人、NPC は打席のメッシュを消して走るメッシュ1体だけにする）
		hideNpcBatter()
		const bpid = cur.pid !== null && online(cur.pid) ? cur.pid : null
		return { fielders: fielders, runners: runners, batter: { ref: { m: cur }, m: cur, pid: bpid, speed: abilEffM(cur, "speed"), name: cur.nja }, outs: outs, cams: cams }
	}
	// プレーの結果を試合に反映（アウト・得点・塁・成績）
	function applyPlay(s, res, bm, pp) {
		const P = res.play
		const bst = bm.pid ? stat(bm.pid) : null
		const pst = bm.pid ? Profile.stats(bm.pid) : null
		const hit = ["single", "double", "triple", "hr"].indexOf(res.kind) !== -1
		if (bst && !P.sacFly) {
			bst.ab++
			pst.ab++
		}
		outs += P.outs
		if (pp && memberOf(pp)) stat(pp).outs += P.outs
		for (let i = 0; i < P.outBy.length; i++) {
			const o = P.outBy[i]
			if (!memberOf(o.pid)) continue
			if (o.pid !== pp) stat(o.pid).outs += o.outs
			if (o.fine) {
				stat(o.pid).fine++
				Profile.stats(o.pid).fine++
			}
		}
		if (bm.pid) Profile.onAttempt(bm.pid, hit)
		if (hit && bst) {
			bst.h++
			pst.h++
			if (res.kind === "hr") {
				bst.hr++
				pst.hr++
			}
			if (res.distM && res.distM > pst.best) pst.best = res.distM
		}
		bases = [P.bases[0] || null, P.bases[1] || null, P.bases[2] || null]
		for (let i = 0; i < P.scorers.length; i++) scored(P.scorers[i])
		const runs = P.runs
		if (bst && !P.dp) {
			bst.rbi += runs
			pst.rbi += runs
		}
		if (P.sacFly)
			tellAll("middleTextLower", function (p) {
				return L(p, "タッチアップ！ 犠牲フライ", "Tag up! Sacrifice fly")
			}, 1500)
		addRuns(runs)
		if (hit && bm.pid) {
			const C = CFG.SOUNDS.CHEER
			U.call("playSound", [bm.pid, C[0], C[1] * 0.6, C[2]])
		}
		endPA(MC.PA_GAP_MS)
	}

	// ---------------- 人間の守備 ----------------
	// Batting.judgeLanding 用：野手ごとの補正（モードBの人間は自動判定しない）
	function fielderMod(i) {
		if (!active() || !teams) return { skip: false, mult: 1 }
		const f = CFG.FIELDERS[i]
		const m = memberAt(teams[fk()], f.pos)
		if (!m) return { skip: false, mult: 1 }
		if (m.pid !== null && online(m.pid)) {
			// 走力 × 守備力 × 肩力（道具・特殊能力込み）
			const mult = (Profile.abilEff(m.pid, "speed") / 7.1) * Profile.abilEff(m.pid, "defense") * Profile.abilEff(m.pid, "arm")
			if (m.pos !== "P" && Profile.get(m.pid).fmode === "B") return { skip: true, mult: mult, pid: m.pid, mode: "B" }
			return { skip: false, mult: mult, pid: m.pid, mode: "A" }
		}
		return { skip: false, mult: 0.8 + 0.1 * m.skill }
	}
	// 得点圏に走者がいるか（チャンス◎）
	function chance() {
		return !!(active() && bases && (bases[1] || bases[2]))
	}
	// 打者 pid が「威圧感」持ちの投手と対戦中か
	function intimidated(pid) {
		if (!active() || !teams || !cur || cur.pid !== pid) return false
		const pm = memberAt(teams[fk()], "P")
		return !!(pm && pm.pid && Profile.hasSkill(pm.pid, "intim"))
	}
	// スタミナ回復ドリンク：登板中の投手なら全回復
	function restoreStamina(pid) {
		if (!active() || !teams) return false
		const pm = memberAt(teams[fk()], "P")
		if (!pm || pm.pid !== pid) return false
		pm.stamina = stMax(pm)
		pm.warned = false
		return true
	}
	function modeBFielders() {
		const F = teams[fk()]
		return humans(F)
			.filter(function (m) {
				return m.pos !== "P" && online(m.pid) && Profile.get(m.pid).fmode === "B"
			})
			.map(function (m) {
				return m.pid
			})
	}
	function playSoundTo(pid, s) {
		U.call("playSound", [pid, s[0], s[1], s[2]])
	}
	// 着地時：人間の守備が関わるなら結果を保留（null を返す）
	function filterLanding(s, p, t, r) {
		if (!active() || s.paId !== paSeq || !r) return r
		if (r.kind === "out") {
			const md = r.fi >= 0 ? fielderMod(r.fi) : null
			if (md && md.pid) r.by = md.pid
			return r
		}
		if (r.kind === "foul") return r
		// モードA：あと少しで届かなかった打球 → ファインプレーチャンス
		if (r.fi >= 0) {
			const md = fielderMod(r.fi)
			const lim = r.ground ? MC.FINE_MARGIN_GROUND : MC.FINE_MARGIN_FLY
			if (md.pid && md.mode === "A" && r.margin <= lim) {
				pending = { type: "fine", s: s, res: r, pid: md.pid, fi: r.fi, until: t + MC.FINE_WINDOW_MS }
				s.hold = true
				U.flash(md.pid, "middleTextUpper", L(md.pid, "🧤 ファインプレーチャンス！ 今すぐクリック！", "🧤 Fine play chance! CLICK NOW!"), MC.FINE_WINDOW_MS)
				playSoundTo(md.pid, CFG.SOUNDS.UI)
				return null
			}
		}
		// モードB：人間が自分で捕りに行く
		const bs = modeBFielders()
		if (bs.length > 0) {
			pending = { type: "chase", s: s, res: r, pids: bs, until: t + MC.HOLD_MAX_MS, landAt: t, fielded: null }
			s.hold = true
			return null
		}
		return r
	}
	function near(pid, p) {
		const q = U.call("getPosition", [pid], null)
		if (!q) return false
		const dx = q[0] - p[0],
			dz = q[2] - p[2]
		const dy = p[1] - q[1]
		return dx * dx + dz * dz <= MC.PICKUP_R * MC.PICKUP_R && dy >= -0.6 && dy <= MC.PICKUP_H
	}
	// 打球の毎tick：モードBの人間が捕ったか
	function flightCheck(s, p, t) {
		if (!active() || s.paId !== paSeq) return null
		if (!s.landed) {
			const bs = modeBFielders()
			for (let i = 0; i < bs.length; i++) {
				if (!near(bs[i], p)) continue
				const pid = bs[i]
				const pol = Field.polarOf(p)
				const st = U.call("getPosition", [pid], p)
				const m = memberOf(pid)
				const ran = U.dist(st, fielderSpot(m.pos)) > 12
				playSoundTo(pid, CFG.SOUNDS.CATCH)
				if (ran) {
					stat(pid).fine++
					Profile.stats(pid).fine++
				}
				return { kind: "out", label: ran ? L(s.pid, "ダイビングキャッチ！ アウト", "Diving catch! Out") : L(s.pid, "ナイスキャッチ！ アウト", "Nice catch! Out"), fly: true, by: pid, fine: ran, distM: Math.round(pol.r) }
			}
			return null
		}
		if (pending && pending.type === "chase" && pending.s === s && !pending.fielded) {
			for (let i = 0; i < pending.pids.length; i++) {
				const pid = pending.pids[i]
				if (!near(pid, p)) continue
				pending.fielded = { pid: pid, at: t }
				playSoundTo(pid, CFG.SOUNDS.CATCH)
				const pol = Field.polarOf(p)
				if (pending.res.ground && pol.r < 45) {
					pending.throwBy = pid
					pending.autoAt = t + MC.AUTO_THROW_MS
					U.flash(pid, "middleTextUpper", L(pid, "捕球！ クリックで一塁へ送球！", "Fielded! Click to throw to first!"), MC.AUTO_THROW_MS)
				} else {
					let res = pending.res
					if (t - pending.landAt < 1500 && (res.kind === "double" || res.kind === "triple")) res = { kind: "single", label: L(s.pid, "素早い返球！ シングルヒット止まり", "Quick return! Held to a single"), bases: 1, distM: res.distM }
					finishPending(res)
				}
				break
			}
		}
		return null
	}
	function finishPending(res) {
		const pd = pending
		if (!pd) return
		pending = null
		Batting.finishFor(pd.s, res)
	}
	function doThrow(pid) {
		const pd = pending
		if (!pd || pd.throwBy !== pid) return
		const q = U.call("getPosition", [pid], null) || fielderSpot("SS")
		const b1 = Field.basePos(0)
		const throwT = U.dist([q[0], 0, q[2]], [b1[0], 0, b1[2]]) / MC.THROW_SPEED + 0.25
		const elapsed = (now() - pd.s.launchAt) / 1000 + throwT
		const runner = cur ? CFG.FIELD.BASE_DIST / abilEffM(cur, "speed") + 0.7 : 4.5
		const S = CFG.SOUNDS.CATCH
		U.call("broadcastSound", [S[0], S[1], S[2], { playerIdOrPos: b1, maxHearDist: 60, refDistance: 8 }])
		if (elapsed < runner) {
			const close = runner - elapsed < 0.35
			if (close) {
				stat(pid).fine++
				Profile.stats(pid).fine++
			}
			finishPending({ kind: "out", label: L(pd.s.pid, close ? "間一髪！ 送球アウト" : "ナイス送球！ アウト", close ? "Bang-bang play! Out" : "Nice throw! Out"), ground: true, by: pid, fine: close, distM: pd.res.distM })
		} else finishPending({ kind: "single", label: L(pd.s.pid, "内野安打！ セーフ", "Infield single! Safe"), bases: 1, distM: pd.res.distM })
	}
	function onFielderClick(pid) {
		const pd = pending
		if (!pd) return
		if (pd.type === "fine" && pd.pid === pid) {
			stat(pid).fine++
			Profile.stats(pid).fine++
			const f = CFG.FIELDERS[pd.fi]
			playSoundTo(pid, CFG.SOUNDS.CATCH)
			const C = CFG.SOUNDS.CHEER
			U.call("broadcastSound", [C[0], C[1], C[2]])
			finishPending({ kind: "out", fine: true, by: pid, fly: !pd.res.ground, ground: pd.res.ground, label: L(pd.s.pid, f.name + "のファインプレー！ アウト", "Fine play by the " + f.en + "! Out"), distM: pd.res.distM })
		} else if (pd.type === "chase" && pd.throwBy === pid) doThrow(pid)
	}

	// ---------------- 走者の操作 ----------------
	function setSteal(pid, on) {
		const i = (function () {
			for (let k = 0; k < 3; k++) if (bases[k] && bases[k].m.pid === pid) return k
			return -1
		})()
		if (i === -1) return
		if (on && (i === 2 || bases[i + 1])) {
			U.flash(pid, "middleTextLower", L(pid, "次の塁が空いていないので盗塁できません", "The next base is occupied"), 1300)
			return
		}
		stealIntent[pid] = !!on
		U.flash(pid, "middleTextLower", on ? L(pid, "🏃 次の投球で盗塁します！", "🏃 You'll steal on the next pitch!") : L(pid, "🛑 盗塁しません（自動で走塁）", "🛑 Staying put (auto running)"), 1500)
		UI.refreshHud(pid)
	}

	// ---------------- 試合終了・報酬 ----------------
	function endGame(reason) {
		if (state !== "playing") return
		state = "ending"
		const r = score.red,
			b = score.blue
		const win = r > b ? "red" : b > r ? "blue" : null
		const why = function (p) {
			if (reason === "abandon") return L(p, "（参加者がいなくなったため終了）", " (everyone left)")
			if (reason === "cold") return L(p, "（コールドゲーム）", " (mercy rule)")
			if (reason === "walkoff") return L(p, "（サヨナラ！）", " (walk-off!)")
			if (reason === "draw") return L(p, "（延長7回 引き分け）", " (tie after 7)")
			return ""
		}
		msgAll(function (p) {
			return "🏁 " + L(p, "試合終了！ 赤 ", "Game over! Red ") + r + " - " + b + L(p, " 青  ", " Blue  ") + (win ? tname(win, p) + L(p, "チームの勝利！", " wins!") : L(p, "引き分け", "Draw")) + why(p)
		}, "#ffd84a")
		msgAll(function (p) {
			return L(p, "スコア  赤: ", "Line  Red: ") + line.red.join(" ") + L(p, "  / 青: ", "  / Blue: ") + line.blue.join(" ")
		}, "#dddddd")
		flashAll("middleTextUpper", function (p) {
			return L(p, "試合終了 ", "Game over ") + r + " - " + b + (win ? "  " + tname(win, p) + L(p, "の勝ち", " wins") : L(p, "  引き分け", "  Draw"))
		}, 4000)
		if (reason !== "abandon") {
			for (const pid in part) {
				if (!online(pid) || !memberOf(pid)) continue
				giveReward(pid, part[pid], win)
			}
			const F = CFG.SOUNDS.FANFARE
			U.call("broadcastSound", [F[0], F[1], F[2]])
		}
		cleanup()
	}
	function giveReward(pid, team, win) {
		const R = MC.REWARD
		const res = win === null ? "DRAW" : win === team ? "WIN" : "LOSS"
		const st = stat(pid)
		let xp = R[res][0],
			coin = R[res][1]
		const add = function (n, k) {
			xp += n * R[k][0]
			coin += n * R[k][1]
		}
		add(st.h, "H")
		add(st.hr, "HR")
		add(st.rbi, "RBI")
		add(st.r, "R")
		add(st.pk, "K")
		add(st.sb, "SB")
		add(st.fine, "FINE")
		add(st.outs, "OUT")
		const mult = Profile.condMult(pid, "REWARD_MULT")
		xp = Math.round(xp * mult)
		coin = Math.round(coin * mult)
		const ap = MC.AP[res] + (st.hr >= 2 ? 1 : 0) + (st.fine >= 2 ? 1 : 0)
		const ps = Profile.stats(pid)
		ps.games++
		if (res === "WIN") ps.w++
		else if (res === "LOSS") ps.l++
		else ps.d++
		Profile.reward(pid, xp, coin)
		Profile.addAp(pid, ap)
		const head = res === "WIN" ? L(pid, "🏆 勝利！", "🏆 Victory!") : res === "LOSS" ? L(pid, "😢 敗戦…", "😢 Defeat...") : L(pid, "🤝 引き分け", "🤝 Draw")
		U.call("sendMessage", [pid, head + L(pid, "  あなたの成績: ", "  Your game: ") + st.h + "/" + st.ab + L(pid, "安打 ", " H ") + st.hr + L(pid, "本塁打 ", " HR ") + st.rbi + L(pid, "打点 ", " RBI ") + st.r + L(pid, "得点 ", " R ") + st.sb + L(pid, "盗塁 ", " SB ") + st.pk + L(pid, "奪三振 ", " K ") + st.fine + L(pid, "ファインプレー", " fine plays"), { color: "#ffffff" }])
		U.call("sendMessage", [pid, "💰 +" + coin + L(pid, "コイン  ", " coins  ") + "⭐ +" + xp + "XP  🔷 +" + ap + L(pid, "能力ポイント（[B]→能力で割り振り）", " ability points ([B] → Abilities)") + "  x" + U.round1(mult), { color: "#7cff6b" }])
	}
	function cleanup() {
		sign = null
		if (signMarker !== null) U.call("deleteEntity", [signMarker])
		signMarker = null
		Play.abortAll()
		Field.showCatcher(true)
		Pitching.abort()
		const h = Pitching.human()
		if (h !== null) {
			Pitching.clearHuman()
			Game.restoreMove(h)
		}
		const bp = Batting.batter()
		if (bp !== null) Batting.exit(bp)
		pending = null
		clearMeshes()
		const ids = []
		if (teams) for (const k in teams) humans(teams[k]).forEach(function (m) {
			ids.push(m.pid)
		})
		teams = null
		cur = null
		bases = [null, null, null]
		runnerPids = {}
		stealIntent = {}
		changing = false
		state = "idle"
		for (let i = 0; i < ids.length; i++) {
			if (!online(ids[i])) continue
			Game.restoreMove(ids[i])
			if (!Minigames.activeOf(ids[i])) {
				UI.setRole(ids[i], "none")
				Game.teleportLobby(ids[i])
			}
			Profile.save(ids[i])
		}
		Field.setLamps(0, 0, 0)
		UI.refreshAllHud()
	}

	// ---------------- tick ----------------
	// ---------------- ベンチ（攻撃中で出番待ちの人間はダグアウトから出られない） ----------------
	let onDeckPid = null
	let benchAt = 0
	let codeAt = 0
	const benchCd = {} // pid -> Code Block メニューを開いた時刻
	function benchWaiting(m) {
		return !!(m && m.pid !== null && online(m.pid) && m.team === bk() && cur !== m && onBase(m) === -1 && m.pid !== onDeckPid && !Minigames.activeOf(m.pid) && UI.role(m.pid) === "team")
	}
	function tickBench(t) {
		if (t - codeAt > 5000) {
			codeAt = t
			Field.ensureCodeBlocks()
		}
		const B = teams[bk()]
		const side = sideOf(B.key)
		const hb = humans(B)
		for (let i = 0; i < hb.length; i++) {
			const m = hb[i]
			if (!benchWaiting(m)) continue
			const pos = U.call("getPosition", [m.pid], null)
			if (!pos) continue
			if (!Field.inDugout(side, pos)) {
				Game.tp(m.pid, Field.bench(side))
				U.flash(m.pid, "middleTextLower", L(m.pid, "⚾ 攻撃中はベンチで待機！ ベンチ奥の Code Block でミニゲームへ", "⚾ Stay in the dugout while batting! Use the Code Block at the back for minigames"), 2000)
				continue
			}
			// Code Block のすぐ横に立ってもメニューを開く（クリックが拾えない環境の予備）
			const c = Field.codeBlockPos(side)
			if (U.dist(pos, [c[0] + 0.5, c[1], c[2] + 0.5]) < 1.3 && t - (benchCd[m.pid] || 0) > 6000) openBenchMenu(m.pid)
		}
	}
	// Code Block をクリック/接近 → ミニゲーム選択
	function openBenchMenu(pid) {
		benchCd[pid] = now()
		UI.openBenchMenu(pid)
	}
	function onBenchClick(pid) {
		const m = memberOf(pid)
		if (!active() || !benchWaiting(m)) return false
		const ti = U.call("getPlayerTargetInfo", [pid], null)
		const c = Field.codeBlockPos(sideOf(m.team))
		if (!ti || !ti.position || Math.abs(ti.position[0] - c[0]) > 0.5 || Math.abs(ti.position[1] - c[1]) > 0.5 || Math.abs(ti.position[2] - c[2]) > 0.5) return false
		openBenchMenu(pid)
		return true
	}
	function tick(t) {
		if (state === "countdown") tickCountdown(t)
		if (state !== "playing") return
		if (pending) {
			if (pending.type === "fine" && t > pending.until) finishPending(pending.res)
			else if (pending && pending.type === "chase") {
				if (pending.throwBy && t >= pending.autoAt) doThrow(pending.throwBy)
				else if (!pending.fielded && t > pending.until) finishPending(pending.res)
			}
		}
		if (!cur && !pending && !changing && t >= nextAt) nextBatter()
		if (t - benchAt > 400) {
			benchAt = t
			tickBench(t)
		}
		// 守備モードB の人間が勝手に場外へ行かないよう、マウンド上の人間投手は Pitching が固定
		if (t - hudAt > 2000) {
			hudAt = t
			UI.refreshAllHud()
		}
	}

	// ---------------- 表示 ----------------
	function getCount() {
		return { b: balls, s: strikes, o: outs, inning: inning, top: top, bases: bases.map(Boolean), score: { red: score.red, blue: score.blue }, battingTeam: bk() }
	}
	function updateBoard() {
		Game.updateBoard()
	}
	function gauge(r) {
		const n = Math.round(U.clamp(r, 0, 1) * 10)
		let s = ""
		for (let i = 0; i < 10; i++) s += i < n ? "█" : "░"
		return s
	}
	function abilStr(m, keys, pid) {
		return keys
			.map(function (k) {
				return Profile.abilName(k, pid) + Profile.rankOf(m.pid ? Profile.totalVal(m.pid, k) : abilLv(m, k) * 10 + 30)
			})
			.join(" ")
	}
	// HUD（RightInfoText）用の行
	function hudLines(pid) {
		const out = []
		if (state === "countdown") {
			const sec = Math.max(0, Math.ceil((cdEnd - now()) / 1000))
			out.push({ str: L(pid, "⏱ 試合開始まで ", "⏱ Match in ") + sec + L(pid, "秒  赤", "s  Red ") + waiting.red.length + L(pid, "人 / 青", " / Blue ") + waiting.blue.length + L(pid, "人", "") + "\n", style: { color: "#ffd84a", fontWeight: "bold" } })
			const tm = teamOf(pid)
			if (tm) out.push({ str: L(pid, "エントリー: ", "Entry: ") + tname(tm, pid) + L(pid, "  希望: ", "  Pos: ") + posName(Profile.get(pid).pos, pid) + "\n", style: { color: tm === "red" ? "#ff7b7b" : "#7bb8ff" } })
			return out
		}
		if (!active() && state !== "ending") return out
		if (!teams) return out
		const tb = inning > MC.INNINGS ? L(pid, " TB", " TB") : ""
		out.push({ str: inning + L(pid, top ? "回オモテ" : "回ウラ", top ? " TOP" : " BOT") + tb + "   " + L(pid, "赤 ", "RED ") + score.red + "  -  " + score.blue + L(pid, " 青", " BLU") + "\n", style: { color: "#ffffff", fontWeight: "bold" } })
		const bb = getCount().bases
		out.push({ str: "    " + (bb[1] ? "◆" : "◇") + "\n  " + (bb[2] ? "◆" : "◇") + "   " + (bb[0] ? "◆" : "◇") + "    O " + "●●".slice(0, Math.min(outs, 2)) + "○○".slice(0, 2 - Math.min(outs, 2)) + "\n", style: { color: "#ffe066" } })
		const pm = memberAt(teams[fk()], "P")
		const ratio = pm.stamina / stMax(pm)
		out.push({ str: "P " + mname(pm, pid) + "  " + L(pid, "スタミナ ", "STA ") + gauge(ratio) + " " + Math.round(ratio * 100) + "%\n", style: { color: ratio < MC.STAMINA_LOW ? "#ff7b5b" : "#9fe0ff" } })
		out.push({ str: "   " + abilStr(pm, ["velo", "control", "stamina"], pid) + "\n", style: { color: "#bbbbbb" } })
		if (cur) {
			const B = teams[bk()]
			out.push({ str: (B.lineup.indexOf(cur) + 1) + " " + mname(cur, pid) + " (" + posName(cur.pos, pid) + ")\n", style: { color: "#ffffff" } })
			out.push({ str: "   " + abilStr(cur, ["contact", "power", "speed"], pid) + "\n", style: { color: "#bbbbbb" } })
		}
		const m = memberOf(pid)
		if (m) {
			const T = teams[m.team]
			const st = stat(pid)
			const k = T.lineup.indexOf(m)
			const away = k === -1 ? -1 : (k - T.idx + T.lineup.length) % T.lineup.length
			out.push({ str: tname(m.team, pid) + " " + posName(m.pos, pid) + L(pid, "  打順", "  #") + (k + 1) + (m.team === bk() && away >= 0 ? (away === 0 ? L(pid, "（打席）", " (at bat)") : L(pid, "（あと", " (") + away + L(pid, "人）", " to go)")) : "") + "\n", style: { color: m.team === "red" ? "#ff7b7b" : "#7bb8ff" } })
			out.push({ str: st.h + "/" + st.ab + L(pid, "安打 ", " H ") + st.hr + "HR " + st.rbi + L(pid, "打点 ", " RBI ") + st.sb + L(pid, "盗塁 ", " SB ") + st.pk + "K " + st.fine + L(pid, "好守", " FP") + "\n", style: { color: "#dddddd" } })
			if (onBase(m) !== -1) out.push({ str: (stealIntent[pid] ? L(pid, "🏃 次の投球で盗塁", "🏃 Stealing next pitch") : L(pid, "[G]盗塁する [V]しない", "[G] steal  [V] stay")) + "\n", style: { color: "#ffd84a" } })
		}
		return out
	}

	return {
		active: active,
		state: function () {
			return state
		},
		enterArea: enterArea,
		leave: leave,
		onLeave: onLeave,
		memberOf: memberOf,
		teamOf: teamOf,
		isWaiting: isWaiting,
		batterPid: function () {
			return cur && cur.pid !== null && online(cur.pid) && Batting.batter() === cur.pid ? cur.pid : null
		},
		atBat: function () {
			return active() && cur !== null && !pending && !changing
		},
		paId: function () {
			return paSeq
		},
		getCount: getCount,
		pitchMods: pitchMods,
		adjustPitch: adjustPitch,
		cpuPitchDef: cpuPitchDef,
		signTarget: signTarget,
		signButton: signButton,
		catcherHuman: catcherHuman,
		ensureSign: function () {
			if (active() && !sign) ensureSign()
		},
		cpuStrikeRate: cpuStrikeRate,
		onRelease: onRelease,
		onPitchResult: onPitchResult,
		onBattedResult: onBattedResult,
		fielderMod: fielderMod,
		playSetup: playSetup,
		onBenchClick: onBenchClick,
		inBench: function (pid) {
			return active() && benchWaiting(memberOf(pid))
		},
		chance: chance,
		intimidated: intimidated,
		restoreStamina: restoreStamina,
		filterLanding: filterLanding,
		flightCheck: flightCheck,
		onFielderClick: onFielderClick,
		setSteal: setSteal,
		hudLines: hudLines,
		tick: tick,
		canMinigame: function (pid) {
			const m = memberOf(pid)
			if (!m) return true
			if (!active()) return true
			return m.team === bk() && cur !== m && onBase(m) === -1
		},
		knownMeshIds: function () {
			const out = fielderMeshes.slice()
			if (signMarker !== null) out.push(signMarker)
			for (let i = 0; i < 3; i++) if (runnerMeshes[i] !== null) out.push(runnerMeshes[i])
			if (batterMesh !== null) out.push(batterMesh)
			return out
		},
		// テスト・デバッグ用
		_debug: function () {
			return { teams: teams, inning: inning, top: top, outs: outs, bases: bases, score: score, cur: cur, pending: pending, mstats: mstats, line: line, changing: changing }
		},
		_set: function (o) {
			if ("inning" in o) inning = o.inning
			if ("top" in o) top = o.top
			if ("outs" in o) outs = o.outs
			if ("score" in o) score = o.score
			if ("bases" in o) bases = o.bases
		},
		_endHalf: function () {
			cur = null
			outs = 3
			endHalf()
		},
		POS: POS,
		posName: posName,
	}
})()
