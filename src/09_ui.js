// =====================================================================
// 09_ui.js — HUD・操作ボタン・専用UI（ショップ画面を利用）
//   [変化球ラボ]   元にする球種を選び、変化量/キレ/重さ/揺れ/球速/名前をカスタム → コインで作成/改造
//   [球種解放]     XP で球種を解放（所持数が増えるほど必要XPが増える）
//   [持ち球]       試合用の持ち球を編成（1方向2球種・合計12球種まで）
//   [CPU設定]      打撃練習で CPU が投げる球種・ストライク率
// =====================================================================

const UI = (function () {
	const roles = {} // pid -> none | batter | pitcher | queue
	const drafts = {} // pid -> ラボの編集中データ
	const K = CFG.KEYS
	const CAT_LAB = "bb_lab",
		CAT_UNLOCK = "bb_unlock",
		CAT_LOADOUT = "bb_loadout",
		CAT_CPU = "bb_cpu"

	// ---------------- 役割とボタン ----------------
	function buttons(role) {
		const lab = { id: "lab", icon: "flask", keycode: K.LAB, description: "変化球ラボ / 球種解放 / 持ち球" }
		if (role === "batter")
			return [
				{ id: "swing", icon: "baseball-bat-ball", keycode: K.SWING, description: "スイング（左クリックでもOK・右クリック=強振）" },
				{ id: "hand", icon: "arrows-left-right", keycode: K.HAND, description: "右打ち/左打ち 切替" },
				{ id: "cpumode", icon: "robot", keycode: K.CPU_MODE, description: "CPUの球種を切替" },
				{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "打席を外す" },
				lab,
			]
		if (role === "pitcher")
			return [
				{ id: "prev", icon: "arrow-left", keycode: K.PREV, description: "前の球種" },
				{ id: "next", icon: "arrow-right", keycode: K.NEXT, description: "次の球種" },
				{ id: "hand", icon: "hand", keycode: K.HAND, description: "右投げ/左投げ 切替" },
				{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "マウンドを降りる" },
				lab,
			]
		if (role === "queue") return [{ id: "leave", icon: "right-from-bracket", keycode: K.LEAVE, description: "打席待ちをやめる" }, lab]
		return [
			{ id: "bat", icon: "baseball-bat-ball", keycode: K.BAT, description: "打席に入る（CPU投手が投げてくれる）" },
			{ id: "pitch", icon: "baseball", keycode: K.PITCH, description: "マウンドへ（投手になる）" },
			lab,
		]
	}
	function setRole(pid, role) {
		roles[pid] = role
		U.call("setClientOption", [pid, "customButtons", buttons(role)])
		if (role !== "pitcher") U.call("setClientOption", [pid, "crosshairText", ""])
		else refreshPitcherHud(pid)
		refreshHud(pid)
	}
	function role(pid) {
		return roles[pid] || "none"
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
		lines.push({ str: "B " + dots(c.b, 3) + "\n", style: { color: "#7cff6b" } })
		lines.push({ str: "S " + dots(c.s, 2) + "\n", style: { color: "#ffe14a" } })
		lines.push({ str: "O " + dots(c.o, 2) + "\n", style: { color: "#ff6b6b" } })
		lines.push({ str: "打者: " + (b ? Game.name(b) : "-") + "  投手: " + (Pitching.human() ? Game.name(Pitching.human()) : "CPU") + "\n", style: { color: "#dddddd" } })
		lines.push({ str: "打率 " + avg(st) + "  " + st.h + "安打 " + st.hr + "本塁打\n", style: { color: "#ffffff" } })
		lines.push({ str: "最長 " + st.best + "m  三振 " + st.k + "  奪三振 " + st.pk + "\n", style: { color: "#cccccc" } })
		lines.push({ str: "XP " + p.xp + "  コイン " + p.coin + "\n", style: { color: "#9fd3ff" } })
		lines.push({ str: "持ち球 " + p.loadout.length + "/" + Profile.MAX_LOADOUT + "  次の解放 " + Profile.unlockCost(pid) + "XP\n", style: { color: "#9fd3ff" } })
		if (r === "batter") {
			lines.push({ str: "CPU: " + cpuModeLabel(pid) + "  " + (Batting.hand(pid) === "R" ? "右打席" : "左打席") + "\n", style: { color: "#ffb36b" } })
			lines.push({ str: "タイミング補正 " + Batting.latencyComp(pid) + "ms (/timing ±)", style: { color: "#888888" } })
		} else if (r === "queue") {
			lines.push({ str: "打席待ち " + (Game.queue().indexOf(pid) + 1) + "番目", style: { color: "#9fd3ff" } })
		} else if (r === "none") {
			lines.push({ str: "[B]打席  [M]マウンド  [L]ラボ", style: { color: "#888888" } })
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
				{ str: "▶ " + d.name, style: { color: "#ffd84a", fontWeight: "bold" } },
				{ str: "  " + d.speed + "km/h [" + Pitches.dirName(d.dir) + "] " + (idx + 1) + "/" + rep.length + (Pitching.hand(pid) === 1 ? " 右投" : " 左投"), style: { color: "#ffffff" } },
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
		msg(pid, "⚾ 打席に入りました！ 視点を動かすと黄色いミートカーソルが動きます。", "#ffd84a")
		msg(pid, "・左クリック/Space=ミート打ち  右クリック=強振（オレンジ枠内で当てると飛ぶ）", "#ffffff")
		msg(pid, "・早く振る=引っ張り / 遅く振る=流し。カーソルがボールより上=ゴロ、下=フライ、芯=ホームラン！", "#ffffff")
		msg(pid, "・[C]でCPUの球種切替、[H]で左右打席、[X]で打席を外す。ズレる時は /timing +20 などで補正。", "#bbbbbb")
	}
	function showPitcherHelp(pid) {
		msg(pid, "⚾ マウンドに上がりました！ 視点で赤い狙いマーカー（自分だけ見える）を動かし、クリックで投球。", "#ffd84a")
		msg(pid, "・← → で持ち球を切替（[L]→持ち球 で編成。1方向2球種・最大12球種）、[H]で右投げ/左投げ、[X]で降板。", "#ffffff")
	}
	function showHelp(pid) {
		msg(pid, "⚾ Bloxd Baseball " + CFG.VERSION + " コマンド一覧", "#ffd84a")
		msg(pid, "/bat 打席へ  /pitch マウンドへ  /leave 降りる  /lab 変化球ラボ  /hand 左右切替", "#ffffff")
		msg(pid, "/cpu <球種名|random>  /timing <+ms|-ms>  /mypitch <元球種> <名前> <球速> <変化量1-7> <キレ1-10> <重さ0-10> [揺れ0-10] [スロット1-5]", "#ffffff")
		msg(pid, "/unlock <球種名>  /equip <球種名>  /status  /clearballs [all]  /buildfield（今いる場所に球場を作り直す）", "#ffffff")
	}

	// ---------------- CPU モード ----------------
	function cpuModeOptions(pid) {
		const opts = [{ label: "ランダム（全20種+α）", mode: "random" }]
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) opts.push({ label: ps[i].name, mode: "p:" + ps[i].key })
		const cs = Profile.get(pid).customs
		for (let j = 0; j < cs.length; j++) if (cs[j]) opts.push({ label: "★" + cs[j].name, mode: "c:" + j })
		opts.push({ label: "ラボの試作球", mode: "draft" })
		return opts
	}
	function cpuModeLabel(pid) {
		const m = Game.cpuMode(pid)
		const o = cpuModeOptions(pid)
		for (let i = 0; i < o.length; i++) if (o[i].mode === m) return o[i].label
		return "ランダム"
	}
	function cycleCpuMode(pid) {
		const o = cpuModeOptions(pid)
		let i = 0
		for (let k = 0; k < o.length; k++) if (o[k].mode === Game.cpuMode(pid)) i = k
		const n = o[(i + 1) % o.length]
		Game.setCpuMode(pid, n.mode)
		U.flash(pid, "middleTextLower", "CPUの球種: " + n.label, 1200)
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
		for (let i = 0; i < ps.length; i++) if (Profile.isOwned(pid, ps[i].key)) out.push({ label: ps[i].name + " [" + Pitches.dirName(ps[i].dir) + "]", key: ps[i].key })
		return out
	}
	function slotOptions(pid) {
		const cs = Profile.get(pid).customs
		const out = []
		for (let i = 0; i < cs.length; i++) out.push("スロット" + (i + 1) + (cs[i] ? "：" + cs[i].name : "（空き）"))
		return out
	}
	function range(prefix, a, b) {
		const out = []
		for (let i = a; i <= b; i++) out.push(prefix + i)
		return out
	}
	function pitchDesc(def) {
		const h = def.h === 0 ? "横0" : def.h > 0 ? "スライダー方向" + U.round1(def.h * 10) : "シュート方向" + U.round1(-def.h * 10)
		const v = def.v === 0 ? "縦0" : def.v > 0 ? "ホップ" + U.round1(def.v * 10) : "落差" + U.round1(-def.v * 10)
		return def.speed + "km/h  " + h + " / " + v + "  [" + Pitches.dirName(def.dir) + "]"
	}

	function buildShop(pid) {
		const p = Profile.get(pid)
		const d = draft(pid)
		U.call("configureShopCategoryForPlayer", [pid, CAT_LAB, { customTitle: "変化球ラボ", sortPriority: 40 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_UNLOCK, { customTitle: "球種解放(XP)", sortPriority: 30 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_LOADOUT, { customTitle: "持ち球(最大12)", sortPriority: 20 }])
		U.call("configureShopCategoryForPlayer", [pid, CAT_CPU, { customTitle: "CPU設定", sortPriority: 10 }])

		// ===== 変化球ラボ =====
		const isMod = !!p.customs[d.slot]
		const price = Profile.priceFor(pid, d.slot, d)
		const base = Pitches.get(d.base)
		const opts = ownedPresetOptions(pid)
		let sp = 100
		item(pid, CAT_LAB, "lab_info", {
			image: "Book",
			customTitle: "所持: " + p.coin + "コイン / " + p.xp + "XP",
			description: "元にする球種を選び、数値をカスタムして自分だけの変化球を作ろう。数値を盛るほど費用が上がります。作る前に「試投」で確認できます。",
			canBuy: false,
			buyButtonText: "情報",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_slot", {
			image: "Gold Bar",
			customTitle: "保存先: スロット" + (d.slot + 1) + (isMod ? "（改造）" : "（新規作成）"),
			description: "保存先スロットを選ぶ。作成済みスロットを選ぶとその球を読み込んで改造できます。",
			userInput: { type: "dropdown", dropdownOptions: slotOptions(pid), initialValue: slotOptions(pid)[d.slot], autoSubmit: true },
			buyButtonText: "選択",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_base", {
			image: "Snowball",
			customTitle: "元にする球種: " + base.name,
			description: pitchDesc(base) + "（解放済みの球種から選べます。方向は元の球種を引き継ぎます）",
			userInput: { type: "dropdown", dropdownOptions: opts.map(function (o) {
				return o.label
			}), autoSubmit: true },
			buyButtonText: "選択",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_name", {
			image: "Name Tag",
			customTitle: "球種名: " + d.name,
			description: "16文字まで",
			userInput: { type: "text", placeholderText: "例: 魔球ハリケーン", initialValue: d.name },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_speed", {
			image: "Arrow",
			customTitle: "球速: " + d.speed + "km/h",
			description: "60〜165km/h。元の球種(" + base.speed + "km/h)より速くするほど高額。",
			userInput: { type: "number", placeholderText: "60-165", initialValue: String(d.speed) },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_lv", {
			image: "Compass",
			customTitle: "変化量: Lv" + d.lv,
			description: "Lv4 = 元の球種と同じ変化量。Lv7 で約1.65倍。",
			userInput: { type: "dropdown", dropdownOptions: range("Lv", 1, 7), initialValue: "Lv" + d.lv, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_kire", {
			image: "Diamond",
			customTitle: "キレ: " + d.kire,
			description: "大きいほど打者の手元で鋭く曲がる（変化開始が遅い）。5 = 元の球種と同じ。",
			userInput: { type: "dropdown", dropdownOptions: range("キレ", 1, 10), initialValue: "キレ" + d.kire, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_weight", {
			image: "Iron Bar",
			customTitle: "重さ: " + d.weight,
			description: "重い球ほど打たれても飛ばない（打球初速ダウン＋わずかに沈む）。",
			userInput: { type: "dropdown", dropdownOptions: range("重さ", 0, 10), initialValue: "重さ" + d.weight, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_wobble", {
			image: "Firecracker",
			customTitle: "揺れ(ナックル度): " + d.wobble,
			description: "不規則に揺れる。0 で揺れなし。",
			userInput: { type: "dropdown", dropdownOptions: range("揺れ", 0, 10), initialValue: "揺れ" + d.wobble, autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_test", {
			image: "Stick",
			customTitle: "試投（無料）",
			description: "打席でCPUにこの試作球を投げさせます。" + Pitches.describeCustom(d),
			buyButtonText: "試す",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_save", {
			image: "Gold Bar",
			customTitle: (isMod ? "改造して保存" : "作成して保存") + "：" + price + "コイン",
			description: Pitches.describeCustom(d) + "（所持 " + p.coin + "コイン）",
			canBuy: p.coin >= price,
			buyButtonText: p.coin >= price ? (isMod ? "改造" : "作成") : "コイン不足",
			sortPriority: sp--,
		})
		item(pid, CAT_LAB, "lab_delete", {
			image: "Book",
			customTitle: "オリジナル球を削除",
			description: "選んだスロットのオリジナル球を削除します（返金なし）。",
			userInput: { type: "dropdown", dropdownOptions: slotOptions(pid) },
			buyButtonText: "削除",
			sortPriority: sp--,
		})

		// ===== 球種解放（XP） =====
		const cost = Profile.unlockCost(pid)
		const ps = Pitches.presets()
		for (let i = 0; i < ps.length; i++) {
			const owned = Profile.isOwned(pid, ps[i].key)
			item(pid, CAT_UNLOCK, "un_" + ps[i].key, {
				image: "Snowball",
				customTitle: (owned ? "✅ " : "🔒 ") + ps[i].name,
				description: pitchDesc(ps[i]) + (owned ? "" : "\n必要XP: " + cost + "（所持 " + p.xp + "）※所持球種が増えるほど必要XPが増えます"),
				canBuy: !owned && p.xp >= cost,
				buyButtonText: owned ? "解放済み" : p.xp >= cost ? "解放 " + cost + "XP" : "XP不足(" + cost + ")",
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
			const dn = def ? Pitches.dirName(def.dir) : ""
			const it = {
				image: k.indexOf("custom") === 0 ? "Firecracker" : "Snowball",
				customTitle: owned ? (eq ? "✅ " : "　") + def.name : "（未所持）",
				description: owned ? pitchDesc(def) + "\n" + dn + ": " + Profile.dirCount(pid, def.dir) + "/" + Profile.MAX_PER_DIR + "  合計 " + p.loadout.length + "/" + Profile.MAX_LOADOUT : "",
				canBuy: owned,
				buyButtonText: eq ? "外す" : "装備",
				sortPriority: (eq ? 200 : 100) - i,
				hidden: !owned,
			}
			item(pid, CAT_LOADOUT, "lo_" + k, it)
		}

		// ===== CPU設定 =====
		const co = cpuModeOptions(pid)
		item(pid, CAT_CPU, "cpu_mode", {
			image: "Snowball",
			customTitle: "CPUの球種: " + cpuModeLabel(pid),
			description: "打撃練習でCPU投手が投げる球種",
			userInput: { type: "dropdown", dropdownOptions: co.map(function (o) {
				return o.label
			}), initialValue: cpuModeLabel(pid), autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: 10,
		})
		item(pid, CAT_CPU, "cpu_rate", {
			image: "Compass",
			customTitle: "ストライク率: " + Math.round(Game.cpuStrikeRate(pid) * 100) + "%",
			description: "CPU投手のストライク率",
			userInput: { type: "dropdown", dropdownOptions: ["ストライク多め(80%)", "普通(64%)", "ボール多め(45%)"], autoSubmit: true },
			buyButtonText: "決定",
			sortPriority: 9,
		})
	}

	function openLab(pid) {
		buildShop(pid)
		U.call("openShop", [pid, false, CAT_LAB])
	}

	function result(pid, r) {
		msg(pid, (r.ok ? "✅ " : "⚠ ") + r.msg, r.ok ? "#7cff6b" : "#ff9f9f")
		if (r.ok) {
			const S = CFG.SOUNDS.UI
			U.call("playSound", [pid, S[0], S[1], S[2]])
		}
	}

	// ショップで「購入」されたとき
	function onShop(pid, cat, key, input) {
		const val = input === undefined || input === null ? "" : String(input)
		const d = draft(pid)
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
						const keepName = d.name && d.name !== Pitches.get(d.base).name + "改"
						setDraft(pid, { base: o[i].key, speed: Pitches.get(o[i].key).speed, name: keepName ? d.name : Pitches.get(o[i].key).name + "改" })
					}
				}
			} else if (key === "lab_name") setDraft(pid, { name: val })
			else if (key === "lab_speed") setDraft(pid, { speed: val })
			else if (key === "lab_lv") setDraft(pid, { lv: val.replace("Lv", "") })
			else if (key === "lab_kire") setDraft(pid, { kire: val.replace("キレ", "") })
			else if (key === "lab_weight") setDraft(pid, { weight: val.replace("重さ", "") })
			else if (key === "lab_wobble") setDraft(pid, { wobble: val.replace("揺れ", "") })
			else if (key === "lab_test") {
				Game.setCpuMode(pid, "draft")
				msg(pid, "🧪 CPUが試作球「" + d.name + "」を投げます。[B]で打席へ！", "#ffd84a")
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
				Game.setStrikeRate(pid, val.indexOf("80") !== -1 ? 0.8 : val.indexOf("45") !== -1 ? 0.45 : 0.64)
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
		onShop: onShop,
		result: result,
		forget: forget,
	}
})()
