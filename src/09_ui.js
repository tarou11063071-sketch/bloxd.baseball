// =====================================================================
// 09_ui.js — HUD・操作ボタン・専用UI（ショップ画面を利用） ／ 日本語・English 切替
//   ※ [B] で開くのは「オプション・能力・球種」だけ。試合参加・ミニゲーム・観戦・フリー打撃は
//      ロビーのエリア/パッドから選ぶ（メニューには出さない）
//   [オプション]   希望ポジション・守備操作モード(A/B)・NPC難易度(1人プレイ時)・言語
//   [能力]         投手4・野手6 能力に手持ちポイントを割り振り（初期50・上限100、数値入力）
//   [特殊能力]     コイン/実績で解放・装備（最大5）
//   [ショップ]     専用道具（バット/グラブ/スパイク）と消耗アイテム
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue | team | fielder | runner | mini
	const drafts = {}
	const K = CFG.KEYS
	const CAT_OPT = "bb_opt",
		CAT_ABIL = "bb_abil",
		CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu",
		CAT_SKILL = "bb_skill",
		CAT_SHOP = "bb_shop",
		CAT_BENCH = "bb_bench"

	// ---------------- 役割とボタン ----------------
	function buttons(role, pid) {
		const menu = { id: "options", icon: "gear", keycode: K.OPTIONS, description: L(pid, "オプション・能力・球種（ポジション/守備モード/NPC難易度/言語）", "Options, abilities & pitches (position / fielding mode / NPC level / language)") }
		const inMatch = Match.active() && Match.memberOf(pid)
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: L(pid, "変化球ラボ / 球種解放 / 持ち球", "Pitch Lab / Unlock / Loadout") }
		const leave = function (ja, en) {
			return { id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: L(pid, ja, en) }
		}
		if (role === "batter") {
			const bb = [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: L(pid, "スイング（左クリックでもOK・右クリック=強振）", "Swing (left click, right click = power)") },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: L(pid, "右打席/左打席", "Bat right/left") },
				{ id: "aimUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "カーソルを上へ（視点で動かない時の補助）", "Cursor up (if the mouse doesn't move it)") },
				{ id: "aimDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "カーソルを下へ", "Cursor down") },
				{ id: "aimLeft", icon: "arrow-left", keycode: K.PREV, description: L(pid, "カーソルを左へ", "Cursor left") },
				{ id: "aimRight", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "カーソルを右へ", "Cursor right") },
			]
			if (!inMatch) bb.push({ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: L(pid, "CPUの球種を切替", "CPU pitch type") }, leave("打席を外す", "Leave the box"))
			bb.push(menu)
			return bb
		}
		if (role === "pitcher") {
			const pb = [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: L(pid, "右投げ/左投げ", "Throw right/left") },
				{ id: "aimUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "狙いを高めに", "Aim higher") },
				{ id: "aimDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "狙いを低めに", "Aim lower") },
			]
			if (!inMatch) pb.push(leave("マウンドを降りる", "Leave the mound"))
			pb.push(menu)
			return pb
		}
		if (role === "runner")
			return [
				{ id: "steal", icon: "person-running", keycode: K.STEAL, description: L(pid, "盗塁する（次の投球でスタート）", "Steal (go on the next pitch)") },
				{ id: "nosteal", icon: "hand", keycode: K.NO_STEAL, description: L(pid, "盗塁しない（走塁は自動）", "Don't steal (auto running)") },
				menu,
			]
		const throwBtns = [
			{ id: "throw1", icon: "1", keycode: "Digit1", description: L(pid, "一塁へ送球", "Throw to 1B") },
			{ id: "throw2", icon: "2", keycode: "Digit2", description: L(pid, "二塁へ送球", "Throw to 2B") },
			{ id: "throw3", icon: "3", keycode: "Digit3", description: L(pid, "三塁へ送球", "Throw to 3B") },
			{ id: "throw4", icon: "house", keycode: "Digit4", description: L(pid, "本塁へ送球", "Throw home") },
			{ id: "throw5", icon: "arrows-turn-to-dots", keycode: "Digit5", description: L(pid, "中継（カットマン）へ", "Throw to the cutoff man") },
		]
		if (role === "fielder" && Match.catcherHuman() === pid)
			return throwBtns.concat([
				{ id: "signPrev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "サイン: 前の球種", "Sign: previous pitch") },
				{ id: "signNext", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "サイン: 次の球種", "Sign: next pitch") },
				{ id: "signUp", icon: "arrow-up", keycode: K.AIM_UP, description: L(pid, "サイン: 高めへ", "Sign: aim higher") },
				{ id: "signDown", icon: "arrow-down", keycode: K.AIM_DOWN, description: L(pid, "サイン: 低めへ", "Sign: aim lower") },
				{ id: "signLeft", icon: "angles-left", keycode: K.SIGN_LEFT, description: L(pid, "サイン: 左へ（捕手から見て）", "Sign: aim left (catcher's view)") },
				{ id: "signRight", icon: "angles-right", keycode: K.SIGN_RIGHT, description: L(pid, "サイン: 右へ（捕手から見て）", "Sign: aim right (catcher's view)") },
				menu,
				leave("チームを抜ける（NPCが交代）", "Leave team (an NPC takes over)"),
			])
		if (role === "fielder") return throwBtns.concat([menu, leave("チームを抜ける（NPCが交代）", "Leave team (an NPC takes over)")])
		if (role === "mini")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: L(pid, "前の球種", "Previous pitch") },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: L(pid, "次の球種", "Next pitch") },
				leave("ミニゲームをやめる", "Quit minigame"),
				menu,
			]
		if (role === "queue") return [leave("打席待ちをやめる", "Leave the line"), menu, lab]
		if (role === "team") return [menu, lab, leave("チームを抜ける（試合中はNPCが交代）", "Leave team (an NPC takes over)")]
		return [
			menu,
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: L(pid, "マウンドへ（フリー）", "Take the mound (free play)") },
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
	// 能力のランク（パワプロ配色で1つずつ色分け。例: ミート D55）
	function abilLine(lines, pid, head, keys) {
		// 1能力=1区切り（区切りが多すぎると "Argument too large" になるため）
		for (let i = 0; i < keys.length; i++) {
			const v = Profile.totalVal(pid, keys[i])
			lines.push({ str: (i === 0 ? head : "") + Profile.abilName(keys[i], pid) + Profile.rankOf(v) + v + (i < keys.length - 1 ? " " : "\n"), style: { color: Profile.rankColor(v), fontWeight: "bold" } })
		}
	}
	function refreshHud(pid) {
		const c = Game.getCount()
		const p = Profile.get(pid)
		const st = p.stats
		const r = role(pid)
		const b = Game.batter()
		const lines = []
		lines.push({ str: "⚾ Bloxd Baseball\n", style: { color: "#ffd84a", fontWeight: "bold" } })
		const ml = Match.hudLines(pid)
		for (let i = 0; i < ml.length; i++) lines.push(ml[i])
		if (Game.matchActive()) {
			lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "\n", style: { color: "#7cff6b" } })
		} else {
			lines.push({ str: "B " + dots(c.b, 3) + "  S " + dots(c.s, 2) + "  O " + dots(c.o, 2) + "\n", style: { color: "#7cff6b" } })
			lines.push({ str: L(pid, "打者: ", "Batter: ") + (b ? Game.name(b) : "-") + L(pid, "  投手: ", "  Pitcher: ") + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		}
		lines.push({ str: L(pid, "打率 ", "AVG ") + avg(st) + "  " + st.h + L(pid, "安打 ", "H ") + st.hr + L(pid, "本塁打", "HR") + "\n", style: { color: "#ffffff" } })
		lines.push({ str: L(pid, "最長 ", "Longest ") + st.best + "m  " + L(pid, "奪三振 ", "K ") + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: L(pid, "調子: ", "Condition: ") + Profile.condName(pid) + L(pid, "  連続成功 ", "  streak ") + p.streak + "\n", style: { color: p.cond >= 4 ? "#ff9f4a" : p.cond <= 2 ? "#7bb8ff" : "#ffffff" } })
		lines.push({ str: "XP " + p.xp + L(pid, "  コイン ", "  Coins ") + p.coin + "  " + p.pts + "pt\n", style: { color: "#9fd3ff" } })
		abilLine(lines, pid, L(pid, "投 ", "P "), Profile.PITCH_KEYS)
		abilLine(lines, pid, L(pid, "野 ", "B "), Profile.BAT_KEYS)
		lines.push({ str: L(pid, "持ち球 ", "Loadout ") + p.loadout.length + "/" + Profile.MAX_LOADOUT + L(pid, "  次の解放 ", "  next unlock ") + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		if (r === "batter" && Game.matchActive()) {
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? L(pid, "右打席", "Bats R") : L(pid, "左打席", "Bats L")) + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: L(pid, "タイミング補正 ", "Timing offset ") + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: L(pid, "打席待ち ", "In line #") + (Game.queue().indexOf(pid) + 1), style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: L(pid, "ロビーの赤/青エリアで試合参加・パッドでミニゲーム\n[B]オプション/能力/球種 [L]ラボ [J]Lang", "Red/Blue area in the lobby = join a match, pads = minigames\n[B] Options/Abilities/Pitches [L] Lab [J] 言語"), style: { color: "#888888" } })
		}
		U.call("setClientOption", [pid, "RightInfoText", compact(lines)])
	}
	// 同じ色の連続区切りをまとめ、全体の区切り数と文字数を抑える
	function compact(lines) {
		const out = []
		for (let i = 0; i < lines.length; i++) {
			const a = lines[i]
			const prev = out.length ? out[out.length - 1] : null
			if (prev && JSON.stringify(prev.style || {}) === JSON.stringify(a.style || {})) prev.str += a.str
			else out.push({ str: String(a.str), style: a.style })
		}
		while (out.length > CFG.UI_MAX_SEGMENTS) {
			const b = out.pop()
			out[out.length - 1].str += b.str
		}
		for (let i = 0; i < out.length; i++) if (out[i].str.length > 400) out[i].str = out[i].str.slice(0, 400)
		return out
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

	// ===== オプション（[B]） =====
	const FMODE = ["A", "B"]
	function posOptions(pid) {
		return Profile.POS_KEYS.map(function (k) {
			return Match.posName(k, pid)
		})
	}
	function fmodeOptions(pid) {
		return [L(pid, "A: 半自動＋ファインプレーはクリック", "A: Semi-auto + click for fine plays"), L(pid, "B: 自分で走って捕球＆送球", "B: Run, catch & throw yourself")]
	}
	function npcOptions(pid) {
		return [L(pid, "初級", "Rookie"), L(pid, "中級", "Normal"), L(pid, "上級", "Pro"), L(pid, "最強", "Legend")]
	}
	function buildOptions(pid) {
		const p = Profile.get(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_OPT, { customTitle: L(pid, "オプション", "Options"), sortPriority: 60 }])
		const po = posOptions(pid)
		item(pid, CAT_OPT, "opt_pos", {
			image: "Compass",
			customTitle: L(pid, "希望ポジション: ", "Preferred position: ") + Match.posName(p.pos, pid),
			description: L(pid, "試合で守りたいポジション。空いていなければ自動で割り当て。「投手」希望が複数いると、イニングの区切りやスタミナ低下で自動交代します。", "Position you want in matches. If taken, one is assigned. With several pitcher-hopefuls, pitchers rotate automatically between innings or when tired."),
			userInput: { type: "dropdown", dropdownOptions: po, initialValue: po[Profile.POS_KEYS.indexOf(p.pos)], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 100,
		})
		const fo = fmodeOptions(pid)
		item(pid, CAT_OPT, "opt_fmode", {
			image: "Arrow",
			customTitle: L(pid, "守備操作モード: ", "Fielding mode: ") + p.fmode,
			description: L(pid, "A: 守備は自動。「ファインプレーチャンス」が出たらクリックでアウトに！\nB: 打球に走り寄ると捕球。ゴロはクリックで一塁へ送球。", "A: Automatic fielding. Click on 'Fine play chance' to make the out!\nB: Run to the ball to catch it. Click to throw grounders to first."),
			userInput: { type: "dropdown", dropdownOptions: fo, initialValue: fo[FMODE.indexOf(p.fmode)], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 99,
		})
		const no = npcOptions(pid)
		item(pid, CAT_OPT, "opt_npc", {
			image: "Iron Bar",
			customTitle: L(pid, "NPC難易度: ", "NPC level: ") + no[p.npcLv - 1],
			description: L(pid, "1人プレイ時のNPCの強さ。2人以上の試合では補充NPCの強さはランダムになります。", "NPC strength when you play alone. With 2+ players, fill-in NPCs get random strength."),
			userInput: { type: "dropdown", dropdownOptions: no, initialValue: no[p.npcLv - 1], autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 98,
		})
		item(pid, CAT_OPT, "opt_lang", {
			image: "Name Tag",
			customTitle: L(pid, "言語: 日本語", "Language: English"),
			description: L(pid, "表示言語を切り替えます", "Switch the display language"),
			userInput: { type: "dropdown", dropdownOptions: ["日本語", "English"], initialValue: BB_lang(pid) === "en" ? "English" : "日本語", autoSubmit: true },
			buyButtonText: "OK",
			sortPriority: 97,
		})
		// ===== 能力（初期50・上限100。手持ちポイントを自由に割り振り） =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_ABIL, { customTitle: L(pid, "能力", "Abilities"), sortPriority: 55 }])
		const fx = function (k) {
			const e = Profile.abilEff(pid, k)
			return {
				velo: [L(pid, "全球種の球速", "Pitch velocity"), (e >= 0 ? "+" : "") + Math.round(e) + "km/h"],
				control: [L(pid, "狙ったコースに投げられる", "Hit your spots"), L(pid, "ブレ x", "scatter x") + e.toFixed(2)],
				stamina: [L(pid, "長いイニングを投げられる", "Pitch longer"), L(pid, "最大 ", "max ") + Math.round(e)],
				breaking: [L(pid, "変化球の変化量", "Pitch break"), "x" + e.toFixed(2)],
				traj: [L(pid, "打球の角度（高いほどフライ・HR性）", "Launch angle (higher = more fly balls)"), (e >= 0 ? "+" : "") + e.toFixed(1) + "°"],
				contact: [L(pid, "ミートカーソルの大きさ", "Contact cursor size"), Math.round(e * 100) + "%"],
				power: [L(pid, "打球初速・飛距離", "Exit velocity / distance"), "x" + e.toFixed(2)],
				speed: [L(pid, "盗塁成功率・内野安打・進塁・守備範囲", "Steals, infield hits, extra bases, range"), e.toFixed(1) + "m/s"],
				arm: [L(pid, "送球の強さ（守備範囲に反映）", "Throwing (adds to range)"), "x" + e.toFixed(2)],
				defense: [L(pid, "守備範囲", "Fielding range"), "x" + e.toFixed(2)],
			}[k]
		}
		const st = p.stats
		const ip = st.ab > 0 ? avg(st) : ".000"
		item(pid, CAT_ABIL, "ab_info", {
			image: "Book",
			customTitle: L(pid, "手持ちポイント: ", "Points: ") + p.pts + "pt",
			description:
				L(pid, "各能力に数値を入力して割り振り（初期50・上限100・下げると返却）。試合報酬 1AP = ", "Type a value for each ability (start 50, max 100; lowering refunds). Match reward 1 AP = ") +
				Profile.PTS_PER_AP +
				"pt\n" +
				L(pid, "ランク: S90 A80 B70 C60 D50 E40 F30 G0\n", "Rank: S90 A80 B70 C60 D50 E40 F30 G0\n") +
				L(pid, "通算: 打率 ", "Career: AVG ") + ip + " " + st.hr + L(pid, "本塁打 ", "HR ") + st.pk + L(pid, "奪三振 ", "K ") + st.w + L(pid, "勝", "W"),
			canBuy: false,
			buyButtonText: "Info",
			sortPriority: 100,
		})
		const ks = Profile.ABIL_KEYS
		for (let i = 0; i < ks.length; i++) {
			const k = ks[i]
			const v = Profile.val(pid, k)
			const tv = Profile.totalVal(pid, k)
			const f = fx(k)
			const pitch = Profile.PITCH_KEYS.indexOf(k) !== -1
			item(pid, CAT_ABIL, "ab_" + k, {
				image: pitch ? ["Snowball", "Compass", "Gold Bar", "Arrow"][i] : ["Arrow", "Stick", "Iron Bar", "Name Tag", "Diamond", "Book"][i - Profile.PITCH_KEYS.length],
				customTitle: (pitch ? L(pid, "【投】", "[P] ") : L(pid, "【野】", "[B] ") ) + Profile.abilName(k, pid) + "  " + Profile.rankIcon(tv) + Profile.rankOf(tv) + " " + tv + (tv !== v ? "（" + v + "+" + (tv - v) + "）" : ""),
				description: f[0] + "（" + f[1] + "）\n" + L(pid, "新しい値を入力（0〜100）。残り ", "Enter a new value (0-100). Left: ") + p.pts + "pt",
				userInput: { type: "number", initialValue: v },
				buyButtonText: L(pid, "決定", "Set"),
				sortPriority: 90 - i,
			})
		}
		item(pid, CAT_ABIL, "ab_buy", { image: "Gold Bar", customTitle: L(pid, "ポイントを買う", "Buy points"), description: Profile.AP_COIN + L(pid, "コインで", " coins for ") + Profile.PTS_PER_AP + "pt", canBuy: p.coin >= Profile.AP_COIN, buyButtonText: Profile.AP_COIN + L(pid, "コイン", " coins"), sortPriority: 20 })
		item(pid, CAT_ABIL, "ab_reset", { image: "Book", customTitle: L(pid, "振り直し", "Reset allocation"), description: L(pid, "全能力を50に戻し、ポイントを全額返却", "All abilities back to 50, full refund"), buyButtonText: L(pid, "リセット", "Reset"), sortPriority: 10 })

		// ===== 特殊能力 =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_SKILL, { customTitle: L(pid, "特殊能力", "Special Skills"), sortPriority: 52 }])
		const SK = Profile.SKILLS
		for (let i = 0; i < SK.length; i++) {
			const s = SK[i]
			const own = Profile.ownsSkill(pid, s.key)
			const eqd = Profile.hasSkill(pid, s.key)
			const free = Profile.achMet(pid, s)
			item(pid, CAT_SKILL, "sk_" + s.key, {
				image: s.t === "P" ? "Snowball" : "Stick",
				customTitle: (eqd ? "✅ " : own ? "◻ " : "🔒 ") + (s.t === "P" ? L(pid, "【投】", "[P] ") : L(pid, "【野】", "[B] ")) + Profile.skillName(s, pid),
				description: L(pid, s.dja, s.den) + (s.ach ? "\n" + Profile.achText(s, pid) : "") + "\n" + L(pid, "装備 ", "Equipped ") + p.skEq.length + "/" + Profile.SKILL_SLOTS,
				canBuy: own || free || p.coin >= s.price,
				buyButtonText: own ? (eqd ? L(pid, "外す", "Unequip") : L(pid, "装備", "Equip")) : free ? L(pid, "実績で解放", "Claim") : s.price + L(pid, "コイン", " coins"),
				sortPriority: 90 - i,
			})
		}

		// ===== ショップ（専用道具・消耗アイテム） =====
		U.call("configureShopCategoryForPlayer", [pid, CAT_SHOP, { customTitle: L(pid, "ショップ", "Shop"), sortPriority: 50 }])
		const GR = Profile.GEAR
		const slotJa = { bat: ["バット", "Bat"], glove: ["グラブ", "Glove"], spike: ["スパイク", "Spikes"] }
		for (let i = 0; i < GR.length; i++) {
			const g = GR[i]
			const own = p.gear.indexOf(g.key) !== -1
			const eqd = p.eq[g.slot] === g.key
			item(pid, CAT_SHOP, "gear_" + g.key, {
				image: g.item,
				customTitle: (eqd ? "✅ " : "") + "[" + L(pid, slotJa[g.slot][0], slotJa[g.slot][1]) + "] " + Profile.gearName(g, pid),
				description: Profile.gearBonusText(g, pid) + L(pid, "\n装備すると見た目にも反映されます", "\nShown on your character when equipped"),
				canBuy: own ? !(eqd && g.slot === "bat") : p.coin >= g.price,
				buyButtonText: own ? (eqd ? (g.slot === "bat" ? L(pid, "装備中", "Equipped") : L(pid, "外す", "Unequip")) : L(pid, "装備", "Equip")) : g.price + L(pid, "コイン", " coins"),
				sortPriority: 90 - i,
			})
		}
		const IT = Profile.ITEMS
		for (let i = 0; i < IT.length; i++) {
			const it = IT[i]
			const n = p.inv[it.key] || 0
			item(pid, CAT_SHOP, "buy_" + it.key, { image: it.image, customTitle: L(pid, it.ja, it.en) + L(pid, "（所持 ", " (have ") + n + ")", description: L(pid, it.dja, it.den), canBuy: p.coin >= it.price, buyButtonText: it.price + L(pid, "コイン", " coins"), sortPriority: 60 - i * 2 })
			item(pid, CAT_SHOP, "use_" + it.key, { image: it.image, customTitle: L(pid, "使う: ", "Use: ") + L(pid, it.ja, it.en), description: L(pid, it.dja, it.den), canBuy: n > 0, buyButtonText: L(pid, "使う", "Use"), sortPriority: 59 - i * 2 })
		}
	}

	function buildShop(pid) {
		buildOptions(pid)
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

	// ベンチの Code Block：ミニゲーム選択（スタジアムを使うものは除く）
	function openBenchMenu(pid) {
		U.call("configureShopCategoryForPlayer", [pid, CAT_BENCH, { customTitle: L(pid, "ベンチ: ミニゲーム", "Dugout: Minigames"), sortPriority: 200 }])
		const gs = Minigames.list()
		for (let i = 0; i < gs.length; i++) {
			const g = gs[i]
			if (g.field) continue
			item(pid, CAT_BENCH, "bm_" + g.id, {
				image: ["Arrow", "Snowball", "Compass", "Diamond", "Gold Bar", "Iron Bar", "Book"][i % 7],
				customTitle: Minigames.title(g, pid),
				description: L(pid, g.descJa, g.descEn) + L(pid, "\n打順が近づくと自動でベンチ/ネクストに戻ります", "\nYou'll be sent back when your turn comes"),
				buyButtonText: L(pid, "プレイ", "Play"),
				sortPriority: 90 - i,
			})
		}
		U.call("openShop", [pid, false, CAT_BENCH])
	}
	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}
	// [B] オプション・能力・球種（試合参加やミニゲームはロビーで選ぶので出さない）
	function openMenu(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_OPT])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// ロビーのエリア/パッドの実行
	function menuAction(pid, key) {
		if (key === "red" || key === "blue") Match.enterArea(pid, key)
		else if (key === "stands") Game.goStands(pid)
		else if (key === "bat") Game.requestBat(pid)
		else if (key === "lang") toggleLang(pid)
		else if (key.indexOf("mg:") === 0) Minigames.start(pid, key.slice(3))
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
		if (cat === CAT_OPT) {
			if (key === "opt_pos") {
				const i = posOptions(pid).indexOf(val)
				if (i >= 0) {
					Profile.setOpt(pid, "pos", Profile.POS_KEYS[i])
					msg(pid, L(pid, "希望ポジション: ", "Preferred position: ") + val + (Match.memberOf(pid) ? L(pid, "（次の試合から反映）", " (applies from the next match)") : ""), "#9fd3ff")
				}
			} else if (key === "opt_fmode") {
				const i2 = fmodeOptions(pid).indexOf(val)
				if (i2 >= 0) {
					Profile.setOpt(pid, "fmode", FMODE[i2])
					msg(pid, L(pid, "守備操作モード: ", "Fielding mode: ") + val, "#9fd3ff")
				}
			} else if (key === "opt_npc") {
				const i3 = npcOptions(pid).indexOf(val)
				if (i3 >= 0) {
					Profile.setOpt(pid, "npcLv", i3 + 1)
					msg(pid, L(pid, "NPC難易度: ", "NPC level: ") + val + L(pid, "（1人プレイ時）", " (solo play)"), "#9fd3ff")
				}
			} else if (key === "opt_lang") {
				const want = val === "English" ? "en" : "ja"
				if (want !== BB_lang(pid)) toggleLang(pid)
			}
		} else if (cat === CAT_ABIL) {
			if (key === "ab_buy") result(pid, Profile.buyAp(pid))
			else if (key === "ab_reset") result(pid, Profile.resetAbil(pid))
			else if (key.indexOf("ab_") === 0) result(pid, Profile.setVal(pid, key.slice(3), num(val)))
		} else if (cat === CAT_BENCH && key.indexOf("bm_") === 0) {
			if (!Match.inBench(pid)) msg(pid, L(pid, "ベンチで待機中のときだけ使えます", "Only available while waiting in the dugout"), "#ff9f9f")
			else {
				Minigames.start(pid, key.slice(3))
			}
			return
		} else if (cat === CAT_SKILL && key.indexOf("sk_") === 0) {
			result(pid, Profile.unlockSkill(pid, key.slice(3)))
		} else if (cat === CAT_SHOP) {
			if (key.indexOf("gear_") === 0) result(pid, Profile.buyGear(pid, key.slice(5)))
			else if (key.indexOf("buy_") === 0) result(pid, Profile.buyItem(pid, key.slice(4)))
			else if (key.indexOf("use_") === 0) result(pid, Profile.useItem(pid, key.slice(4)))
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
				msg(pid, L(pid, "🧪 CPUが試作球「", "🧪 The CPU will throw your prototype \"") + d.name + L(pid, "」を投げます。ロビーのオレンジのパッドでフリー打撃へ！", "\". Step on the orange lobby pad for free batting!"), "#ffd84a")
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
		openBenchMenu: openBenchMenu,
		openMenu: openMenu,
		menuAction: menuAction,
		onShop: onShop,
		result: result,
		forget: forget,
	}
})()
