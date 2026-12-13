// =====================================================================
// 09_ui.js — HUD・操作ボタン・専用UI（ショップ画面を利用） ／ 日本語・English 切替
//   [メニュー]     試合参加(赤/青)・観戦席・フリー打撃・マウンド・7種ミニゲーム・言語
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue | team | mini
	const drafts = {}
	const K = CFG.KEYS
	const CAT_MENU = "bb_menu",
		CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu"

	// ---------------- 役割とボタン ----------------
	function buttons(role, pid) {
		const menu = { id: "menu", icon: "bars", keycode: K.MENU, description: L(pid, "メニュー（試合・観戦・ミニゲーム・言語）", "Menu (match, stands, minigames, language)") }
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: L(pid, "変化球ラボ / 球種解放 / 持ち球", "Pitch Lab / Unlock / Loadout") }
		const leave = function (ja, en) {
			return { id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: L(pid, ja, en) }
		}
		if (role === "batter")
			return [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: L(pid, "スイング（左クリックでもOK・右クリック=強振）", "Swing (left click, right click = power)") },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: L(pid, "右打席/左打席", "Bat right/left") },
				{ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: L(pid, "CPUの球種を切替", "CPU pitch type") },
				leave("打席を外す", "Leave the box"),
				menu,
			]
		if (role === "pitcher")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: L(pid, "右投げ/左投げ", "Throw right/left") },
				leave("マウンドを降りる", "Leave the mound"),
				menu,
			]
		if (role === "mini")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				leave("ミニゲームをやめる", "Quit minigame"),
				menu,
			]
		if (role === "queue") return [leave("打席待ちをやめる", "Leave the line"), menu, lab]
		if (role === "team") return [{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "守備中ならマウンドへ", "Take the mound (when fielding)") }, leave("チームを抜ける", "Leave team"), menu, lab]
		return [
			{ id: "bat", icon: "baseball-bat-ball", keycode: K.BAT, description: L(pid, "フリー打撃（CPU投手）", "Free batting (CPU pitcher)") },
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "マウンドへ", "Take the mound") },
			menu,
			lab,
			{ id: "lang", icon: "language", keycode: K.LANG, description: "日本語 / English" },
		]
	}
	function setRole(pid, role) {
		roles[pid] = role
		U.call("setClientOption", [pid, "customButtons", buttons(role, pid)])
		if (role !== "pitcher" && role !== "mini") U.call("setClientOption", [pid, "crosshairText", ""])
		if (role === "pitcher") refreshPitcherHud(pid)
		refreshHud(pid)
	}
	function role(pid) {
		return roles[pid] || "none"
	}
	function toggleLang(pid) {
		Profile.setLang(pid, BB_lang(pid) === "ja" ? "en" : "ja")
		setRole(pid, role(pid))
		msg(pid, L(pid, "🌐 言語: 日本語", "🌐 Language: English"), "#9fd3ff")
	}

	// ---------------- HUD ----------------
	function dots(n, max) {
		let s = ""
		for (let i = 0; i < max; i++) s += i < n ? "●" : "○"
		return s
	}
	function avg(st) {
		if (!st.ab) return ".000"
		const v = Math.round((st.h / st.ab) * 1000)
		return v >= 1000 ? "1.000" : "." + ("00" + v).slice(-3)
	}
	function refreshHud(pid) {
		const c = Game.getCount()
		const p = Profile.get(pid)
		const st = p.stats
		const r = role(pid)
		const b = Game.batter()
		const lines = []
		lines.push({ str: "⚾ Bloxd Baseball\n", style: { color: "#ffd84a", fontWeight: "bold" } })
		if (Game.matchActive()) {
			lines.push({ str: L(pid, "赤 ", "Red ") + c.score.red + " - " + c.score.blue + L(pid, " 青", " Blue") + "  " + c.inning + L(pid, c.top ? "回表" : "回裏", c.top ? " Top" : " Bot") + "\n", style: { color: "#ffffff", fontWeight: "bold" } })
			lines.push({ str: L(pid, "塁 ", "Bases ") + (c.bases[2] ? "◆" : "◇") + (c.bases[1] ? "◆" : "◇") + (c.bases[0] ? "◆" : "◇") + L(pid, "（三二一）", " (3B 2B 1B)") + "\n", style: { color: "#dddddd" } })
		}
		lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "  O " + dots(c.o, 2) + "\n", style: { color: "#7cff6b" } })
		lines.push({ str: L(pid, "打者: ", "Batter: ") + (b ? Game.name(b) : "-") + L(pid, "  投手: ", "  Pitcher: ") + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		lines.push({ str: L(pid, "打率 ", "AVG ") + avg(st) + "  " + st.h + L(pid, "安打 ", "H ") + st.hr + L(pid, "本塁打", "HR") + "\n", style: { color: "#ffffff" } })
		lines.push({ str: L(pid, "最長 ", "Longest ") + st.best + "m  " + L(pid, "奪三振 ", "K ") + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: L(pid, "調子: ", "Condition: ") + Profile.condName(pid) + L(pid, "  連続成功 ", "  streak ") + p.streak + "\n", style: { color: p.cond >= 4 ? "#ff9f4a" : p.cond <= 2 ? "#7bb8ff" : "#ffffff" } })
		lines.push({ str: "XP " + p.xp + L(pid, "  コイン ", "  Coins ") + p.coin + "\n", style: { color: "#9fd3ff" } })
		lines.push({ str: L(pid, "持ち球 ", "Loadout ") + p.loadout.length + "/" + Profile.MAX_LOADOUT + L(pid, "  次の解放 ", "  next unlock ") + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		const team = Game.teamOf(pid)
		if (team) lines.push({ str: Game.teamName(team, pid) + "\n", style: { color: team === "red" ? "#ff7b7b" : "#7bb8ff" } })
		if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? L(pid, "右打席", "Bats R") : L(pid, "左打席", "Bats L")) + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: L(pid, "打席待ち ", "In line #") + (Game.queue().indexOf(pid) + 1), style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: L(pid, "[N]メニュー [B]打撃 [M]マウンド [L]ラボ [J]Lang", "[N]Menu [B]Bat [M]Mound [L]Lab [J]言語"), style: { color: "#888888" } })
		}
		U.call("setClientOption", [pid, "RightInfoText", lines])
	}
	function refreshAllHud() {
		const ids = U.call("getPlayerIds", [], []) || []
		for (let i = 0; i < ids.length; i++) refreshHud(ids[i])
	}
	function refreshPitcherHud(pid) {
		if (role(pid) !== "pitcher") return
		const d = Pitching.currentPitch(pid)
		const rep = Pitching.repertoire(pid)
		let idx = 0
		for (let i = 0; i < rep.length; i++) if (rep[i].key === d.key) idx = i
		U.call("setClientOption", [
			pid,
			"crosshairText",
			[
				{ str: "▶ " + Pitches.nameOf(d, pid), style: { color: "#ffd84a", fontWeight: "bold" } },
				{ str: "  " + d.speed + "km/h [" + Pitches.dirName(d.dir, pid) + "] " + (idx + 1) + "/" + rep.length + (Pitching.hand(pid) === 1 ? L(pid, " 右投", " RHP") : L(pid, " 左投", " LHP")), style: { color: "#ffffff" } },
			],
		])
	}
	function flashAll(option, text, ms) {
		const ids = U.call("getPlayerIds", [], []) || []
		for (let i = 0; i < ids.length; i++) U.flash(ids[i], option, text, ms)
	}
	function msg(pid, text, color) {
		U.call("sendMessage", [pid, text, { color: color || "#ffffff" }])
	}

	function showBatterHelp(pid) {
		msg(pid, L(pid, "⚾ 打席に入りました！ 視点を動かすと黄色いミートカーソルが動きます。", "⚾ You're up! Move your view to move the yellow contact cursor."), "#ffd84a")
		msg(pid, L(pid, "・左クリック/Space=ミート打ち  右クリック=強振（オレンジ枠内で当てると飛ぶ）", "・Left click/Space = contact swing, right click = power swing (hit inside the orange box)"), "#ffffff")
		msg(pid, L(pid, "・早く振る=引っ張り / 遅く振る=流し。カーソルがボールより上=ゴロ、下=フライ、芯=ホームラン！", "・Early = pull, late = opposite field. Cursor above the ball = grounder, below = fly, sweet spot = homer!"), "#ffffff")
		msg(pid, L(pid, "・[H]左右打席 [C]CPU球種 [X]打席を外す。ズレる時は /timing +20 などで補正。", "・[H] switch sides, [C] CPU pitch, [X] leave. Use /timing +20 etc. if your swings feel off."), "#bbbbbb")
	}
	function showPitcherHelp(pid) {
		msg(pid, L(pid, "⚾ マウンドに上がりました！ 視点で赤い狙いマーカー（自分だけ見える）を動かし、クリックで投球。", "⚾ On the mound! Aim with the red marker (only you see it) and click to pitch."), "#ffd84a")
		msg(pid, L(pid, "・← → で持ち球を切替（1方向2球種・最大12球種）、[H]右投げ/左投げ、[X]降板。", "・← → switch pitch (max 2 per direction, 12 total), [H] throw R/L, [X] leave."), "#ffffff")
	}
	function showHelp(pid) {
		msg(pid, "⚾ Bloxd Baseball " + CFG.VERSION, "#ffd84a")
		msg(pid, L(pid, "/menu メニュー  /bat フリー打撃  /pitch マウンド  /team red|blue 試合参加  /stands 観戦席  /lobby ロビー", "/menu  /bat free batting  /pitch mound  /team red|blue join match  /stands  /lobby"), "#ffffff")
		msg(pid, L(pid, "/mini <target|hrderby|pitchprac|batprac|bullpen|knock|steal> 練習ミニゲーム  /lang 言語切替", "/mini <target|hrderby|pitchprac|batprac|bullpen|knock|steal> minigames  /lang language"), "#ffffff")
		msg(pid, L(pid, "/lab ラボ  /hand 左右  /cpu <球種|random>  /timing ±ms  /unlock <球種>  /equip <球種>  /status  /clearballs [all]", "/lab  /hand  /cpu <pitch|random>  /timing ±ms  /unlock <pitch>  /equip <pitch>  /status  /clearballs [all]"), "#ffffff")
		msg(pid, L(pid, "/mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "/mypitch <base> <name> <speed> <break1-7> <bite1-10> <weight0-10> [wobble0-10] [slot1-5]"), "#bbbbbb")
	}

	// ---------------- CPU モード ----------------
	function cpuModeOptions(pid) {
		const opts = [{ label: L(pid, "ランダム（全20種+α）", "Random (all 20+)"), mode: "random" }]
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) opts.push({ label: Pitches.nameOf(ps[i], pid), mode: "p:" + ps[i].key })
		const cs = Profile.get(pid).customs
		for (let j = 0; j < cs.length; j++) if (cs[j]) opts.push({ label: "★" + cs[j].name, mode: "c:" + j })
		opts.push({ label: L(pid, "ラボの試作球", "Lab prototype"), mode: "draft" })
		return opts
	}
	function cpuModeLabel(pid) {
		const m = Game.cpuMode(pid)
		const o = cpuModeOptions(pid)
		for (let i = 0; i < o.length; i++) if (o[i].mode === m) return o[i].label
		return L(pid, "ランダム", "Random")
	}
	function cycleCpuMode(pid) {
		const o = cpuModeOptions(pid)
		let i = 0
		for (let k = 0; k < o.length; k++) if (o[k].mode === Game.cpuMode(pid)) i = k
		const n = o[(i + 1) % o.length]
		Game.setCpuMode(pid, n.mode)
		U.flash(pid, "middleTextLower", L(pid, "CPUの球種: ", "CPU pitch: ") + n.label, 1200)
		refreshHud(pid)
	}

	// ---------------- 変化球ラボ（下書き） ----------------
	function draft(pid) {
		if (!drafts[pid]) {
			const d = Pitches.customFromPreset(Pitches.get("straight"))
			d.slot = 0
			drafts[pid] = d
		}
		return drafts[pid]
	}
	function draftDef(pid) {
		return Pitches.fromCustom(draft(pid), 9)
	}
	function setDraft(pid, changes) {
		const d = draft(pid)
		const slot = d.slot
		const merged = Pitches.sanitizeCustom(Object.assign({}, d, changes))
		merged.slot = slot
		drafts[pid] = merged
	}

	// ---------------- ショップ画面の構築 ----------------
	function item(pid, cat, key, it) {
		U.call("createShopItemForPlayer", [pid, cat, key, it])
	}
	function ownedPresetOptions(pid) {
		const ps = Pitches.presets()
		const out = []
		for (let i = 0; i < ps.length; i++) if (Profile.isOwned(pid, ps[i].key)) out.push({ label: Pitches.nameOf(ps[i], pid) + " [" + Pitches.dirName(ps[i].dir, pid) + "]", key: ps[i].key })
		return out
	}
	function slotOptions(pid) {
		const cs = Profile.get(pid).customs
		const out = []
		for (let i = 0; i < cs.length; i++) out.push(L(pid, "スロット", "Slot ") + (i + 1) + (cs[i] ? "：" + cs[i].name : L(pid, "（空き）", " (empty)")))
		return out
	}
	function range(prefix, a, b) {
		const out = []
		for (let i = a; i <= b; i++) out.push(prefix + i)
		return out
	}
	function num(v) {
		return parseInt(String(v).replace(/[^0-9-]/g, ""), 10)
	}
	function pitchDesc(def, pid) {
		const h = def.h === 0 ? L(pid, "横0", "H 0") : def.h > 0 ? L(pid, "スライダー方向", "glove side ") + U.round1(def.h * 10) : L(pid, "シュート方向", "arm side ") + U.round1(-def.h * 10)
		const v = def.v === 0 ? L(pid, "縦0", "V 0") : def.v > 0 ? L(pid, "ホップ", "rise ") + U.round1(def.v * 10) : L(pid, "落差", "drop ") + U.round1(-def.v * 10)
		return def.speed + "km/h  " + h + " / " + v + "  [" + Pitches.dirName(def.dir, pid) + "]"
	}

	function buildMenu(pid) {
		U.call("configureShopCategoryForPlayer", [pid, CAT_MENU, { customTitle: L(pid, "メニュー", "Menu"), sortPriority: 50 }])
		let sp = 100
		const mi = function (key, image, ja, en, dja, den, btnJa, btnEn) {
			item(pid, CAT_MENU, key, { image: image, customTitle: L(pid, ja, en), description: L(pid, dja, den), buyButtonText: L(pid, btnJa || "選ぶ", btnEn || "Go"), sortPriority: sp-- })
		}
		const c = Game.getCount()
		mi("m_red", "Red Wool", "🔴 赤チームで試合参加", "🔴 Join Red team", "チーム戦に参加（打順が近づくとネクストバッターズサークルへ）。いま 赤" + c.score.red + "-" + c.score.blue + "青", "Join the team match (you'll move to the on-deck circle when your turn is near). Score " + c.score.red + "-" + c.score.blue, "参加", "Join")
		mi("m_blue", "Blue Wool", "🔵 青チームで試合参加", "🔵 Join Blue team", "チーム戦に参加。守備側ならマウンドにも上がれます", "Join the team match. When fielding you can take the mound.", "参加", "Join")
		mi("m_stands", "Yellow Wool", "🏟 観戦席へ移動", "🏟 Go to the stands", "内野スタンドから試合を観戦", "Watch from the infield stands")
		mi("m_lobby", "Compass", "🏠 ロビーへ戻る", "🏠 Back to lobby", "ロビーに戻ります（試合・練習から抜けます）", "Return to the lobby (leaves match/practice)")
		mi("m_bat", "Stick", "🏏 フリー打撃", "🏏 Free batting", "CPU投手相手に自由に打つ（試合がない時）", "Hit freely against the CPU pitcher (when no match)")
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) {
			const g = gs[i]
			const mine = Profile.get(pid).hs[g.id] || 0
			const hs = Minigames.hiscore(g.id)
			item(pid, CAT_MENU, "mg_" + g.id, {
				image: ["Diamond", "Firecracker", "Snowball", "Stick", "Gold Bar", "Book", "Arrow"][i],
				customTitle: (i + 1) + ". " + Minigames.title(g, pid),
				description: L(pid, g.descJa, g.descEn) + "\n" + L(pid, "自己ベスト ", "Your best ") + mine + (hs ? L(pid, " / 記録 ", " / record ") + hs.score + " (" + hs.name + ")" : "") + L(pid, "\nスコア・連続成功でコイン＆XP＆調子UP", "\nScore & streaks earn coins, XP and condition"),
				buyButtonText: L(pid, "練習する", "Play"),
				sortPriority: sp--,
			})
		}
		mi("m_lang", "Name Tag", "🌐 Language: English", "🌐 言語: 日本語", "表示言語を切り替えます", "Switch the display language", "切替", "Switch")
	}

	function buildShop(pid) {
		buildMenu(pid)
		const p = Profile.get(pid)
		const d = draft(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_LAB, { customTitle: L(pid, "変化球ラボ", "Pitch Lab"), sortPriority: 40 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_UNLOCK, { customTitle: L(pid, "球種解放(XP)", "Unlock (XP)"), sortPriority: 30 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_LOADOUT, { customTitle: L(pid, "持ち球(最大12)", "Loadout (max 12)"), sortPriority: 20 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_CPU, { customTitle: L(pid, "CPU設定", "CPU settings"), sortPriority: 10 }])

		// ===== 変化球ラボ =====
		const isMod = !!p.customs[d.slot]
		const price = Profile.priceFor(pid, d.slot, d)
		const base = Pitches.get(d.base)
		const opts = ownedPresetOptions(pid)
		let sp = 100
		const li = function (key, it) {
			it.sortPriority = sp--
			item(pid, CAT_LAB, key, it)
		}
		li("lab_info", { image: "Book", customTitle: p.coin + L(pid, "コイン / ", " coins / ") + p.xp + "XP", description: L(pid, "元にする球種を選び、数値をカスタムして自分だけの変化球を作ろう。数値を盛るほど費用が上がります。作る前に「試投」で確認できます。", "Pick a base pitch and customize it. Bigger numbers cost more. Try it free with 'Test' first."), canBuy: false, buyButtonText: "Info" })
		li("lab_slot", { image: "Gold Bar", customTitle: L(pid, "保存先: スロット", "Save to: slot ") + (d.slot + 1) + (isMod ? L(pid, "（改造）", " (upgrade)") : L(pid, "（新規作成）", " (new)")), description: L(pid, "作成済みスロットを選ぶとその球を読み込んで改造できます。", "Choose a filled slot to load and upgrade it."), userInput: { type: "dropdown", dropdownOptions: slotOptions(pid), initialValue: slotOptions(pid)[d.slot], autoSubmit: true }, buyButtonText: L(pid, "選択", "Select") })
		li("lab_base", {
			image: "Snowball",
			customTitle: L(pid, "元にする球種: ", "Base pitch: ") + Pitches.nameOf(base, pid),
			description: pitchDesc(base, pid) + L(pid, "（解放済みの球種から。方向は元の球種を引き継ぎます）", " (from unlocked pitches; keeps its direction)"),
			userInput: {
				type: "dropdown",
				dropdownOptions: opts.map(function (o) {
					return o.label
				}),
				autoSubmit: true,
			},
			buyButtonText: L(pid, "選択", "Select"),
		})
		li("lab_name", { image: "Name Tag", customTitle: L(pid, "球種名: ", "Name: ") + d.name, description: L(pid, "16文字まで", "Up to 16 characters"), userInput: { type: "text", placeholderText: L(pid, "例: 魔球ハリケーン", "e.g. Hurricane Ball"), initialValue: d.name }, buyButtonText: "OK" })
		li("lab_speed", { image: "Arrow", customTitle: L(pid, "球速: ", "Speed: ") + d.speed + "km/h", description: L(pid, "60〜165km/h。元の球種(", "60-165 km/h. Faster than the base (") + base.speed + L(pid, "km/h)より速いほど高額。", " km/h) costs more."), userInput: { type: "number", placeholderText: "60-165", initialValue: String(d.speed) }, buyButtonText: "OK" })
		li("lab_lv", { image: "Compass", customTitle: L(pid, "変化量: Lv", "Break: Lv") + d.lv, description: L(pid, "Lv4 = 元の球種と同じ。Lv7 で約1.65倍。", "Lv4 = same as base. Lv7 ≈ 1.65x."), userInput: { type: "dropdown", dropdownOptions: range("Lv", 1, 7), initialValue: "Lv" + d.lv, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_kire", { image: "Diamond", customTitle: L(pid, "キレ: ", "Bite: ") + d.kire, description: L(pid, "大きいほど手元で鋭く曲がる。5 = 元の球種と同じ。", "Higher = breaks later and sharper. 5 = same as base."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "キレ", "Bite "), 1, 10), initialValue: L(pid, "キレ", "Bite ") + d.kire, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_weight", { image: "Iron Bar", customTitle: L(pid, "重さ: ", "Weight: ") + d.weight, description: L(pid, "重い球ほど打たれても飛ばない。", "Heavier = batted balls don't carry."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "重さ", "Weight "), 0, 10), initialValue: L(pid, "重さ", "Weight ") + d.weight, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_wobble", { image: "Firecracker", customTitle: L(pid, "揺れ(ナックル度): ", "Wobble: ") + d.wobble, description: L(pid, "不規則に揺れる。0 で揺れなし。", "Erratic movement. 0 = none."), userInput: { type: "dropdown", dropdownOptions: range(L(pid, "揺れ", "Wobble "), 0, 10), initialValue: L(pid, "揺れ", "Wobble ") + d.wobble, autoSubmit: true }, buyButtonText: "OK" })
		li("lab_test", { image: "Stick", customTitle: L(pid, "試投（無料）", "Test (free)"), description: L(pid, "打席でCPUにこの試作球を投げさせます。", "The CPU throws this prototype to you. ") + Pitches.describeCustom(d, pid), buyButtonText: L(pid, "試す", "Test") })
		li("lab_save", { image: "Gold Bar", customTitle: (isMod ? L(pid, "改造して保存", "Upgrade & save") : L(pid, "作成して保存", "Create & save")) + "：" + price + L(pid, "コイン", " coins"), description: Pitches.describeCustom(d, pid) + " (" + p.coin + L(pid, "コイン所持)", " coins)"), canBuy: p.coin >= price, buyButtonText: p.coin >= price ? (isMod ? L(pid, "改造", "Upgrade") : L(pid, "作成", "Create")) : L(pid, "コイン不足", "Not enough") })
		li("lab_delete", { image: "Book", customTitle: L(pid, "オリジナル球を削除", "Delete custom pitch"), description: L(pid, "選んだスロットを削除（返金なし）。", "Deletes the chosen slot (no refund)."), userInput: { type: "dropdown", dropdownOptions: slotOptions(pid) }, buyButtonText: L(pid, "削除", "Delete") })

		// ===== 球種解放（XP） =====
		const cost = Profile.unlockCost(pid)
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) {
			const owned = Profile.isOwned(pid, ps[i].key)
			item(pid, CAT_UNLOCK, "un_" + ps[i].key, {
				image: "Snowball",
				customTitle: (owned ? "✅ " : "🔒 ") + Pitches.nameOf(ps[i], pid),
				description: pitchDesc(ps[i], pid) + (owned ? "" : L(pid, "\n必要XP: ", "\nXP needed: ") + cost + " (" + p.xp + ")" + L(pid, " ※所持球種が増えるほど必要XPが増えます", " - grows with pitches owned")),
				canBuy: !owned && p.xp >= cost,
				buyButtonText: owned ? L(pid, "解放済み", "Unlocked") : p.xp >= cost ? L(pid, "解放 ", "Unlock ") + cost + "XP" : L(pid, "XP不足", "Need XP") + "(" + cost + ")",
				sortPriority: 100 - i,
			})
		}

		// ===== 持ち球（1方向2・合計12） =====
		const keys = ps.map(function (x) {
			return x.key
		})
		for (let s = 0; s < CFG.CUSTOM_SLOTS; s++) keys.push("custom" + s)
		for (let i = 0; i < keys.length; i++) {
			const k = keys[i]
			const def = Profile.defOf(pid, k)
			const owned = def !== null && Profile.isOwned(pid, k)
			const eq = owned && p.loadout.indexOf(k) !== -1
			item(pid, CAT_LOADOUT, "lo_" + k, {
				image: k.indexOf("custom") === 0 ? "Firecracker" : "Snowball",
				customTitle: owned ? (eq ? "✅ " : "　") + Pitches.nameOf(def, pid) : "-",
				description: owned ? pitchDesc(def, pid) + "\n" + Pitches.dirName(def.dir, pid) + ": " + Profile.dirCount(pid, def.dir) + "/" + Profile.MAX_PER_DIR + L(pid, "  合計 ", "  total ") + p.loadout.length + "/" + Profile.MAX_LOADOUT : "",
				canBuy: owned,
				buyButtonText: eq ? L(pid, "外す", "Remove") : L(pid, "装備", "Equip"),
				sortPriority: (eq ? 200 : 100) - i,
				hidden: !owned,
			})
		}

		// ===== CPU設定 =====
		const co = cpuModeOptions(pid)
		item(pid, CAT_CPU, "cpu_mode", {
			image: "Snowball",
			customTitle: L(pid, "CPUの球種: ", "CPU pitch: ") + cpuModeLabel(pid),
			description: L(pid, "フリー打撃でCPU投手が投げる球種", "Pitch type the CPU throws in free batting"),
			userInput: {
				type: "dropdown",
				dropdownOptions: co.map(function (o) {
					return o.label
				}),
				initialValue: cpuModeLabel(pid),
				autoSubmit: true,
			},
			buyButtonText: "OK",
			sortPriority: 10,
		})
		item(pid, CAT_CPU, "cpu_rate", {
			image: "Compass",
			customTitle: L(pid, "ストライク率: ", "Strike rate: ") + Math.round(Game.cpuStrikeRate(pid) * 100) + "%",
			description: L(pid, "CPU投手のストライク率", "CPU pitcher's strike rate"),
			userInput: { type: "dropdown", dropdownOptions: ["80%", "64%", "45%"], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 9,
		})
	}

	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}
	function openMenu(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_MENU])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// メニュー項目の実行（パッドからも呼ばれる）
	function menuAction(pid, key) {
		if (key === "m_red" || key === "red") Game.joinTeam(pid, "red")
		else if (key === "m_blue" || key === "blue") Game.joinTeam(pid, "blue")
		else if (key === "m_stands" || key === "stands") Game.goStands(pid)
		else if (key === "m_lobby" || key === "lobby") Game.leaveRole(pid, false)
		else if (key === "m_bat") Game.requestBat(pid)
		else if (key === "m_lang" || key === "lang") toggleLang(pid)
		else if (key === "menu") openMenu(pid)
		else if (key.indexOf("mg_") === 0) Minigames.start(pid, key.slice(3))
		else if (key.indexOf("mg:") === 0) Minigames.start(pid, key.slice(3))
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
		if (cat === CAT_MENU) {
			menuAction(pid, key)
			return
		}
		if (cat === CAT_LAB) {
			if (key === "lab_slot") {
				const i = slotOptions(pid).indexOf(val)
				if (i >= 0) {
					const c = Profile.get(pid).customs[i]
					if (c) drafts[pid] = Object.assign({}, c, { slot: i })
					else d.slot = i
				}
			} else if (key === "lab_base") {
				const o = ownedPresetOptions(pid)
				for (let i = 0; i < o.length; i++) {
					if (o[i].label === val) {
						const b0 = Pitches.get(d.base)
						const keepName = d.name && d.name !== b0.name + "改"
						const nb = Pitches.get(o[i].key)
						setDraft(pid, { base: nb.key, speed: nb.speed, name: keepName ? d.name : nb.name + "改" })
					}
				}
			} else if (key === "lab_name") setDraft(pid, { name: val })
			else if (key === "lab_speed") setDraft(pid, { speed: val })
			else if (key === "lab_lv") setDraft(pid, { lv: num(val) })
			else if (key === "lab_kire") setDraft(pid, { kire: num(val) })
			else if (key === "lab_weight") setDraft(pid, { weight: num(val) })
			else if (key === "lab_wobble") setDraft(pid, { wobble: num(val) })
			else if (key === "lab_test") {
				Game.setCpuMode(pid, "draft")
				msg(pid, L(pid, "🧪 CPUが試作球「", "🧪 The CPU will throw your prototype \"") + d.name + L(pid, "」を投げます。[B]でフリー打撃へ！", "\". Press [B] for free batting!"), "#ffd84a")
			} else if (key === "lab_save") {
				const r = Profile.saveCustom(pid, d.slot, d)
				result(pid, r)
				if (r.ok) Game.setCpuMode(pid, "c:" + d.slot)
			} else if (key === "lab_delete") {
				const i = slotOptions(pid).indexOf(val)
				if (i >= 0) result(pid, Profile.deleteCustom(pid, i))
			}
		} else if (cat === CAT_UNLOCK && key.indexOf("un_") === 0) {
			result(pid, Profile.unlock(pid, key.slice(3)))
		} else if (cat === CAT_LOADOUT && key.indexOf("lo_") === 0) {
			result(pid, Profile.toggleLoadout(pid, key.slice(3)))
			refreshPitcherHud(pid)
		} else if (cat === CAT_CPU) {
			if (key === "cpu_mode") {
				const co = cpuModeOptions(pid)
				for (let i = 0; i < co.length; i++) if (co[i].label === val) Game.setCpuMode(pid, co[i].mode)
			} else if (key === "cpu_rate") {
				Game.setStrikeRate(pid, num(val) / 100 || 0.64)
			}
		}
		buildShop(pid)
		refreshHud(pid)
	}

	function forget(pid) {
		delete roles[pid]
		delete drafts[pid]
	}

	return {
		setRole: setRole,
		role: role,
		toggleLang: toggleLang,
		refreshHud: refreshHud,
		refreshAllHud: refreshAllHud,
		refreshPitcherHud: refreshPitcherHud,
		flashAll: flashAll,
		msg: msg,
		showBatterHelp: showBatterHelp,
		showPitcherHelp: showPitcherHelp,
		showHelp: showHelp,
		cycleCpuMode: cycleCpuMode,
		draft: draft,
		draftDef: draftDef,
		setDraft: setDraft,
		buildShop: buildShop,
		openLab: openLab,
		openMenu: openMenu,
		menuAction: menuAction,
		onShop: onShop,
		result: result,
		forget: forget,
	}
})()
