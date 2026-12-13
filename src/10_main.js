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
		case "pitch":
		case "mound":
			Game.requestPitch(pid)
			return true
		case "leave":
			Game.leaveRole(pid, false)
			return true
		case "lab":
		case "shop":
			UI.openLab(pid)
			return true
		case "hand":
			if (UI.role(pid) === "pitcher") {
				Pitching.toggleHand(pid)
				UI.refreshPitcherHud(pid)
			} else UI.msg(pid, "打席: " + (Batting.toggleHand(pid) === "R" ? "右打席" : "左打席"), "#9fd3ff")
			UI.refreshHud(pid)
			return true
		case "cpu": {
			if (!a[0] || a[0] === "random") {
				Game.setCpuMode(pid, "random")
				UI.msg(pid, "CPUの球種: ランダム", "#9fd3ff")
			} else {
				const d = BB_findPitch(pid, a.join(" "))
				if (!d) UI.msg(pid, "球種が見つかりません: " + a.join(" "), "#ff9f9f")
				else {
					Game.setCpuMode(pid, d.cat === "custom" ? "c:" + d.key.slice(6) : "p:" + d.key)
					UI.msg(pid, "CPUの球種: " + d.name, "#9fd3ff")
				}
			}
			UI.refreshHud(pid)
			return true
		}
		case "timing": {
			const v = Number(a[0])
			if (isFinite(v) && a[0] !== undefined) UI.msg(pid, "タイミング補正: " + Batting.adjustTiming(pid, v) + "ms（大きいほど遅めのスイングがジャストになる）", "#9fd3ff")
			else UI.msg(pid, "使い方: /timing +20 または /timing -20（現在 " + Batting.latencyComp(pid) + "ms）", "#9fd3ff")
			UI.refreshHud(pid)
			return true
		}
		case "unlock": {
			const d = BB_findPitch(null, a.join(" "))
			UI.result(pid, d ? Profile.unlock(pid, d.key) : { ok: false, msg: "球種が見つかりません" })
			UI.refreshHud(pid)
			return true
		}
		case "equip": {
			const d = BB_findPitch(pid, a.join(" "))
			UI.result(pid, d ? Profile.toggleLoadout(pid, d.key) : { ok: false, msg: "球種が見つかりません" })
			UI.refreshPitcherHud(pid)
			UI.refreshHud(pid)
			return true
		}
		case "mypitch": {
			// /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]
			const base = BB_findPitch(null, a[0])
			if (!base || a.length < 6) {
				UI.msg(pid, "使い方: /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "#ff9f9f")
				UI.msg(pid, "例: /mypitch スライダー 魔球ハリケーン 138 6 8 2 0 1", "#bbbbbb")
				return true
			}
			const slot = a[7] ? U.clamp(Number(a[7]) - 1, 0, CFG.CUSTOM_SLOTS - 1) : 0
			const params = { base: base.key, name: a[1], speed: a[2], lv: a[3], kire: a[4], weight: a[5], wobble: a[6] || 0 }
			UI.msg(pid, "費用: " + Profile.priceFor(pid, slot, params) + "コイン", "#bbbbbb")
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
			UI.msg(pid, "🧹 ボールを " + n + " 個消去しました" + (a[0] === "all" ? "（取り残し " + m + " 個も掃除）" : ""), "#7cff6b")
			Pitching.scheduleNext(CFG.PITCH.NEXT_PITCH_MS)
			return true
		}
		case "buildfield": {
			if (!BB_isOwner(pid)) {
				UI.msg(pid, "ワールドのオーナーだけが実行できます", "#ff9f9f")
				return true
			}
			const p = api.getPosition(pid)
			const ids = api.getPlayerIds()
			for (let i = 0; i < ids.length; i++) Game.leaveRole(ids[i], true)
			Balls.clearAll("rebuild")
			Field.setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], true)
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

// ======================= コールバック =======================

tick = function (ms) {
	BB_init()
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
		UI.msg(playerId, "⚾ Bloxd Baseball へようこそ！ [B]で打席、[M]でマウンド、[L]で変化球ラボ。/help でコマンド一覧", "#ffd84a")
	} catch (e) {
		U.warn("join", e)
	}
}

onPlayerLeave = function (playerId) {
	try {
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
		else if (r === "pitcher") Pitching.humanThrow(playerId)
	} catch (e) {
		U.warn("click", e)
	}
}

onPlayerPressedButton = function (playerId, buttonId) {
	try {
		const r = UI.role(playerId)
		if (buttonId === "swing") Batting.swing(playerId, false)
		else if (buttonId === "bat") Game.requestBat(playerId)
		else if (buttonId === "pitch") Game.requestPitch(playerId)
		else if (buttonId === "leave") Game.leaveRole(playerId, false)
		else if (buttonId === "lab") UI.openLab(playerId)
		else if (buttonId === "cpumode") UI.cycleCpuMode(playerId)
		else if (buttonId === "prev") Pitching.cycle(playerId, -1)
		else if (buttonId === "next") Pitching.cycle(playerId, 1)
		else if (buttonId === "hand") BB_command(playerId, "hand")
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

// 打席・マウンドにいる間はブロックを壊せない
onPlayerAttemptChangeBlock = function (playerId) {
	const r = UI.role(playerId)
	if (r === "batter" || r === "pitcher") return "preventChange"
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
