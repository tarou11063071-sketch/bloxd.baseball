// =====================================================================
// 10_main.js — Bloxd.io コールバックの登録とコマンド
//  ※ World Code のコールバックは「tick = function () {}」の代入形式で登録する
//    （公式ドキュメント推奨。モジュール/スクリプトどちらの実行形式でも動く）
// =====================================================================

let BB_inited = false
function BB_init() {
	if (BB_inited) return
	BB_inited = true
	Field.init()
}

function BB_findPitch(pid, q) {
	if (!q) return null
	const s = String(q).toLowerCase()
	const ps = Pitches.presets()
	for (let i = 0; i < ps.length; i++) if (ps[i].key === s || ps[i].name.toLowerCase() === s) return ps[i]
	for (let i = 0; i < ps.length; i++) if (ps[i].name.toLowerCase().indexOf(s) !== -1) return ps[i]
	if (pid) {
		const cs = Profile.customDefs(pid)
		for (let i = 0; i < cs.length; i++) if (cs[i].name.toLowerCase().indexOf(s) !== -1 || cs[i].key === s) return cs[i]
	}
	return null
}

function BB_isOwner(pid) {
	try {
		if (api.ownerDbId === null || api.ownerDbId === undefined) return true
		return api.getPlayerDbId(pid) === api.ownerDbId
	} catch (e) {
		return false
	}
}

// 戻り値 true = 処理した
function BB_command(pid, raw) {
	const parts = String(raw).trim().replace(/^[\/!]/, "").split(/\s+/)
	const cmd = (parts[0] || "").toLowerCase()
	const a = parts.slice(1)
	switch (cmd) {
		case "bat":
		case "batting":
			Game.requestBat(pid)
			return true
		case "menu":
		case "options":
		case "opt":
			UI.openMenu(pid)
			return true
		case "team":
			if (a[0] === "red" || a[0] === "赤") Match.enterArea(pid, "red")
			else if (a[0] === "blue" || a[0] === "青") Match.enterArea(pid, "blue")
			else UI.msg(pid, L(pid, "使い方: /team red または /team blue（ロビーの赤/青エリアに入るのと同じ）", "Usage: /team red or /team blue (same as stepping on the lobby area)"), "#ff9f9f")
			return true
		case "steal":
			Match.setSteal(pid, a[0] !== "off")
			return true
		case "stands":
		case "watch":
			Game.goStands(pid)
			return true
		case "lobby":
			if (Minigames.activeOf(pid)) Minigames.stop(pid, true)
			if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, false)
			Game.leaveRole(pid, false)
			return true
		case "lang":
		case "language":
			UI.toggleLang(pid)
			return true
		case "mini":
		case "practice": {
			const ids = Minigames.list().map(function (g) {
				return g.id
			})
			const n = Number(a[0])
			const id = isFinite(n) && n >= 1 && n <= ids.length ? ids[n - 1] : a[0]
			if (ids.indexOf(id) !== -1) Minigames.start(pid, id)
			else UI.msg(pid, "/mini " + ids.join("|") + "  (1-" + ids.length + ")", "#ff9f9f")
			return true
		}
		case "pitch":
		case "mound":
			Game.requestPitch(pid)
			return true
		case "leave":
			if (Minigames.activeOf(pid)) Minigames.stop(pid, false)
			else if (Match.memberOf(pid) || Match.isWaiting(pid)) Match.leave(pid, false)
			else Game.leaveRole(pid, false)
			return true
		case "lab":
		case "shop":
			UI.openLab(pid)
			return true
		case "hand":
			if (UI.role(pid) === "pitcher") {
				Pitching.toggleHand(pid)
				UI.refreshPitcherHud(pid)
			} else UI.msg(pid, Batting.toggleHand(pid) === "R" ? L(pid, "右打席", "Batting right") : L(pid, "左打席", "Batting left"), "#9fd3ff")
			UI.refreshHud(pid)
			return true
		case "cpu": {
			if (!a[0] || a[0] === "random") {
				Game.setCpuMode(pid, "random")
				UI.msg(pid, L(pid, "CPUの球種: ランダム", "CPU pitch: random"), "#9fd3ff")
			} else {
				const d = BB_findPitch(pid, a.join(" "))
				if (!d) UI.msg(pid, L(pid, "球種が見つかりません: ", "Pitch not found: ") + a.join(" "), "#ff9f9f")
				else {
					Game.setCpuMode(pid, d.cat === "custom" ? "c:" + d.key.slice(6) : "p:" + d.key)
					UI.msg(pid, L(pid, "CPUの球種: ", "CPU pitch: ") + Pitches.nameOf(d, pid), "#9fd3ff")
				}
			}
			UI.refreshHud(pid)
			return true
		}
		case "timing": {
			const v = Number(a[0])
			if (isFinite(v) && a[0] !== undefined) UI.msg(pid, L(pid, "タイミング補正: ", "Timing offset: ") + Batting.adjustTiming(pid, v) + "ms", "#9fd3ff")
			else UI.msg(pid, L(pid, "使い方: /timing +20 または /timing -20（現在 ", "Usage: /timing +20 or /timing -20 (now ") + Batting.latencyComp(pid) + "ms)", "#9fd3ff")
			UI.refreshHud(pid)
			return true
		}
		case "unlock": {
			const d = BB_findPitch(null, a.join(" "))
			UI.result(pid, d ? Profile.unlock(pid, d.key) : { ok: false, msg: L(pid, "球種が見つかりません", "Pitch not found") })
			UI.refreshHud(pid)
			return true
		}
		case "equip": {
			const d = BB_findPitch(pid, a.join(" "))
			UI.result(pid, d ? Profile.toggleLoadout(pid, d.key) : { ok: false, msg: L(pid, "球種が見つかりません", "Pitch not found") })
			UI.refreshPitcherHud(pid)
			UI.refreshHud(pid)
			return true
		}
		case "mypitch": {
			// /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]
			const base = BB_findPitch(null, a[0])
			if (!base || a.length < 6) {
				UI.msg(pid, L(pid, "使い方: /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "Usage: /mypitch <base> <name> <speed> <break1-7> <bite1-10> <weight0-10> [wobble0-10] [slot1-5]"), "#ff9f9f")
				UI.msg(pid, L(pid, "例: /mypitch スライダー 魔球ハリケーン 138 6 8 2 0 1", "e.g. /mypitch slider Hurricane 138 6 8 2 0 1"), "#bbbbbb")
				return true
			}
			const slot = a[7] ? U.clamp(Number(a[7]) - 1, 0, CFG.CUSTOM_SLOTS - 1) : 0
			const params = { base: base.key, name: a[1], speed: a[2], lv: a[3], kire: a[4], weight: a[5], wobble: a[6] || 0 }
			UI.msg(pid, L(pid, "費用: ", "Cost: ") + Profile.priceFor(pid, slot, params) + L(pid, "コイン", " coins"), "#bbbbbb")
			const r = Profile.saveCustom(pid, slot, params)
			UI.result(pid, r)
			if (r.ok) Game.setCpuMode(pid, "c:" + slot)
			UI.refreshHud(pid)
			return true
		}
		case "status": {
			const s = Balls.stats()
			const p = Profile.get(pid)
			UI.msg(pid, "球場: " + Field.state() + " " + Math.floor(Field.progress() * 100) + "%  原点: " + (Field.getOrigin() || "未設定"), "#bbbbbb")
			UI.msg(pid, "ボール: 存在" + s.alive + " / 生成" + s.created + " / 消去" + s.deleted + " / 再試行" + s.retry, "#bbbbbb")
			UI.msg(pid, "XP " + p.xp + " / コイン " + p.coin + " / 所持球種 " + Profile.ownedCount(pid) + " / 次の解放 " + Profile.unlockCost(pid) + "XP", "#bbbbbb")
			UI.msg(pid, "持ち球: " + Profile.loadoutDefs(pid).map(function (d) {
				return d.name
			}).join("・"), "#bbbbbb")
			return true
		}
		case "clearballs": {
			Pitching.abort()
			const n = Balls.clearAll("command")
			let m = 0
			if (a[0] === "all" && Field.getOrigin()) m = Balls.sweepArea(Field.bbox().min, Field.bbox().max)
			UI.msg(pid, L(pid, "🧹 ボールを " + n + " 個消去しました", "🧹 Cleared " + n + " balls") + (a[0] === "all" ? " (+" + m + ")" : ""), "#7cff6b")
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return true
		}
		case "buildfield": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, L(pid, "ワールドのオーナーだけが実行できます", "Only the world owner can do this"), "#ff9f9f")
				return true
			}
			const p = api.getPosition(pid)
			const ids = api.getPlayerIds()
			for (let i = 0; i < ids.length; i++) {
				if (Minigames.activeOf(ids[i])) Minigames.stop(ids[i], true)
				Match.leave(ids[i], true)
				Game.leaveRole(ids[i], true)
			}
			Balls.clearAll("rebuild")
			Field.setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], true)
			return true
		}
		case "buildlobby": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, L(pid, "ワールドのオーナーだけが実行できます", "Only the world owner can do this"), "#ff9f9f")
				return true
			}
			if (!Field.rebuildLobby()) UI.msg(pid, L(pid, "球場の位置が未設定です", "The stadium origin isn't set yet"), "#ff9f9f")
			return true
		}
		case "bbgive": {
			if (!BB_isOwner(pid)) return true
			const pr = Profile.get(pid)
			pr.xp += Number(a[0]) || 0
			pr.coin += Number(a[1]) || 0
			Profile.save(pid)
			UI.refreshHud(pid)
			UI.msg(pid, "XP " + pr.xp + " / コイン " + pr.coin, "#7cff6b")
			return true
		}
		case "bbhelp":
		case "help":
			UI.showHelp(pid)
			return true
	}
	return false
}

// ロビーのエリア/パッド（赤/青チームエリア・観戦席・フリー打撃・言語・7種ミニゲーム）に乗ると決定
const BB_padState = {}
let BB_padTickN = 0
function BB_padTick(t) {
	if (++BB_padTickN % 4 !== 0 || !Field.isReady()) return
	const pads = Field.pads()
	const gt = Field.groundTop()
	const ids = api.getPlayerIds()
	for (let i = 0; i < ids.length; i++) {
		const pid = ids[i]
		const r = UI.role(pid)
		if (r !== "none" && r !== "queue" && r !== "team") continue
		const p = U.call("getPosition", [pid], null)
		if (!p || Math.abs(p[1] - gt) > 1.2) {
			delete BB_padState[pid]
			continue
		}
		let on = null
		for (let j = 0; j < pads.length; j++) {
			const rr = (pads[j].r || 1) + 0.6
			if (Math.abs(p[0] - pads[j].x) <= rr && Math.abs(p[2] - pads[j].z) <= rr) on = pads[j]
		}
		const st = BB_padState[pid]
		if (!on) {
			delete BB_padState[pid]
			continue
		}
		if (!st || st.id !== on.id) {
			BB_padState[pid] = { id: on.id, at: t, done: false }
			U.flash(pid, "middleTextLower", BB_padLabel(pid, on.id) + L(pid, "  …そのまま待つと決定", "  ...stay to select"), 1200)
		} else if (!st.done && t - st.at >= CFG.LOBBY.PAD_HOLD_MS) {
			st.done = true
			UI.menuAction(pid, on.id)
		}
	}
}
function BB_padLabel(pid, id) {
	if (id === "red") return L(pid, "🔴 赤チームエリア（試合に参加）", "🔴 Red team area (join the match)")
	if (id === "blue") return L(pid, "🔵 青チームエリア（試合に参加）", "🔵 Blue team area (join the match)")
	if (id === "stands") return L(pid, "🏟 観戦席へ", "🏟 Go to the stands")
	if (id === "bat") return L(pid, "🏏 フリー打撃（CPU投手）", "🏏 Free batting (CPU pitcher)")
	if (id === "lang") return "🌐 日本語 / English"
	if (id.indexOf("mg:") === 0) {
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) if (gs[i].id === id.slice(3)) return Minigames.title(gs[i], pid)
	}
	return id
}

// ======================= コールバック =======================

tick = function (ms) {
	BB_init()
	U.checkLastCall()
	const t = U.now()
	try {
		U.runTimers(t)
	} catch (e) {
		U.warn("timers", e)
	}
	try {
		Field.tick(t)
	} catch (e) {
		U.warn("field", e)
	}
	try {
		Pitching.tick(t)
	} catch (e) {
		U.warn("pitching", e)
	}
	try {
		Batting.tick(t)
	} catch (e) {
		U.warn("batting", e)
	}
	try {
		Match.tick(t)
		Bats.tick(t)
	} catch (e) {
		U.warn("match", e)
	}
	try {
		Minigames.tick(t)
		Play.tick(t)
		BB_padTick(t)
	} catch (e) {
		U.warn("minigames", e)
	}
	try {
		Balls.tick(t, ms || 50)
	} catch (e) {
		U.warn("balls", e)
	}
}

onPlayerJoin = function (playerId) {
	BB_init()
	try {
		Field.onPlayerJoin(playerId)
		Game.onJoin(playerId)
		UI.msg(playerId, L(playerId, "⚾ Bloxd Baseball へようこそ！ ロビーの赤/青の羊毛エリアに入ると試合に参加（自動で開始）。パッドで7種の練習ミニゲーム・観戦・フリー打撃。[B]でポジション・能力・球種  [J] English / /help", "⚾ Welcome to Bloxd Baseball! Step on the red/blue wool area in the lobby to join a match (auto start). Pads: 7 minigames, stands, free batting. [B] position/abilities/pitches  [J] 日本語 / /help"), "#ffd84a")
	} catch (e) {
		U.warn("join", e)
	}
}

onPlayerLeave = function (playerId) {
	try {
		if (Minigames.activeOf(playerId)) Minigames.stop(playerId, true)
		Game.onLeave(playerId)
		UI.forget(playerId)
		U.forgetPlayer(playerId)
	} catch (e) {
		U.warn("leave", e)
	}
}

// 左クリック=ミート打ち / 右クリック=強振（タッチ端末はタップ=ミート打ち）
onPlayerClick = function (playerId, wasAltClick) {
	try {
		const r = UI.role(playerId)
		if (r === "batter") Batting.swing(playerId, !!wasAltClick)
		else if (r === "pitcher" && !Play.humanThrow(playerId)) Pitching.humanThrow(playerId)
		else if (r === "mini") Minigames.onClick(playerId, !!wasAltClick)
		else if (r === "fielder") {
			if (!Play.humanThrow(playerId)) Match.onFielderClick(playerId)
		}
		else if (r === "team") Match.onBenchClick(playerId) // ベンチの Code Block
	} catch (e) {
		U.warn("click", e)
	}
}

onPlayerPressedButton = function (playerId, buttonId) {
	try {
		const r = UI.role(playerId)
		if (buttonId === "swing") Batting.swing(playerId, false)
		else if (/^throw[1-5]$/.test(buttonId)) Play.humanThrowTo(playerId, Number(buttonId.slice(5)))
		else if (buttonId === "signPitch") Match.signButton(playerId, "pitch")
		else if (buttonId === "signLoc") Match.signButton(playerId, "loc")
		else if (buttonId === "steal") Match.setSteal(playerId, true)
		else if (buttonId === "nosteal") Match.setSteal(playerId, false)
		else if (buttonId === "options") UI.openMenu(playerId)
		else if (buttonId === "pitch") Game.requestPitch(playerId)
		else if (buttonId === "leave") BB_command(playerId, "leave")
		else if (buttonId === "lab") UI.openLab(playerId)
		else if (buttonId === "menu") UI.openMenu(playerId)
		else if (buttonId === "lang") UI.toggleLang(playerId)
		else if (buttonId === "cpumode") UI.cycleCpuMode(playerId)
		else if (buttonId === "prev") r === "mini" ? Minigames.cyclePitch(playerId, -1) : Pitching.cycle(playerId, -1)
		else if (buttonId === "next") r === "mini" ? Minigames.cyclePitch(playerId, 1) : Pitching.cycle(playerId, 1)
		else if (buttonId === "hand") BB_command(playerId, "hand")
		else if (buttonId === "aimUp") r === "pitcher" ? Pitching.nudge(playerId, 0, 1) : Batting.nudge(playerId, 0, 1)
		else if (buttonId === "aimDown") r === "pitcher" ? Pitching.nudge(playerId, 0, -1) : Batting.nudge(playerId, 0, -1)
		else if (buttonId === "aimLeft") Batting.nudge(playerId, 1, 0)
		else if (buttonId === "aimRight") Batting.nudge(playerId, -1, 0)
		if (r !== UI.role(playerId)) UI.refreshHud(playerId)
	} catch (e) {
		U.warn("button", e)
	}
}

onPlayerBoughtShopItem = function (playerId, categoryKey, itemKey, item, userInput) {
	try {
		UI.onShop(playerId, categoryKey, itemKey, userInput)
	} catch (e) {
		U.warn("shop", e)
	}
}

playerCommand = function (playerId, command) {
	try {
		if (BB_command(playerId, command)) return true
	} catch (e) {
		U.warn("command", e)
		return true
	}
	// 何も返さない → ゲーム本来のコマンドが動く
}

// コマンドが使えない環境向け: チャットで「!bat」なども受け付ける
onPlayerChat = function (playerId, chatMessage) {
	try {
		if (typeof chatMessage === "string" && chatMessage.charAt(0) === "!") {
			if (BB_command(playerId, chatMessage)) return false
		}
	} catch (e) {
		U.warn("chat", e)
	}
}

// 打席・マウンド・守備・走者・ミニゲーム中はブロックを壊せない
onPlayerAttemptChangeBlock = function (playerId) {
	const r = UI.role(playerId)
	if (r === "batter" || r === "pitcher" || r === "mini" || r === "fielder" || r === "runner") return "preventChange"
}

onEntityDeleted = function (eId) {
	try {
		Balls.forget(eId)
	} catch (e) {}
}

doPeriodicSave = function () {
	try {
		const ids = api.getPlayerIds()
		for (let i = 0; i < ids.length; i++) Profile.save(ids[i])
	} catch (e) {}
}
