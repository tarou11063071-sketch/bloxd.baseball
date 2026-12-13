// =====================================================================
// 07_profile.js — 成長要素（XP・コイン・球種の解放・持ち球・オリジナル変化球）
//  - 球種の解放には XP が必要。所持球種が増えるほど必要XPが増える:
//        必要XP = 50 + 30n + 6n^2   （n = 現在の所持球種数。オリジナル含む）
//  - 試合用の持ち球（ロードアウト）は 1方向あたり最大2球種・合計最大12球種
//  - オリジナル変化球は コインで作成/改造（数値を盛るほど高い → Pitches.customPrice）
//  - プレイヤーDBに JSON で保存（打撃成績も一緒に保存）
// =====================================================================

const Profile = (function () {
	const KEY = "bb_profile_v1"
	const MAX_PER_DIR = 2
	const MAX_LOADOUT = 12
	const START = { xp: 100, coin: 300, owned: ["straight", "slider", "fork"] }
	const P = {}
	const POS_KEYS = ["auto", "P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]
	const ABIL_BASE = 50 // 初期値
	const ABIL_MAX_V = 100 // 上限
	const PITCH_KEYS = ["velo", "control", "stamina", "breaking"]
	const BAT_KEYS = ["traj", "contact", "power", "speed", "arm", "defense"]
	const ABIL_KEYS = PITCH_KEYS.concat(BAT_KEYS)
	const START_PTS = 30 // 初期の手持ちポイント
	const PTS_PER_AP = 5 // 1AP = 5ポイント
	const AP_COIN = 250 // コインで能力ポイント(5pt)を買うときの値段

	function avBlank() {
		const o = {}
		for (let i = 0; i < ABIL_KEYS.length; i++) o[ABIL_KEYS[i]] = ABIL_BASE
		return o
	}
	function blank() {
		const slots = []
		for (let i = 0; i < CFG.CUSTOM_SLOTS; i++) slots.push(null)
		return {
			xp: START.xp,
			coin: START.coin,
			owned: START.owned.slice(),
			loadout: START.owned.slice(),
			customs: slots,
			stats: { ab: 0, h: 0, hr: 0, bb: 0, k: 0, best: 0, pk: 0, pout: 0, rbi: 0, sb: 0, fine: 0, w: 0, l: 0, d: 0, games: 0 },
			// オプション（[B]キー）
			pos: "auto", // 希望ポジション auto | P | C | 1B | 2B | 3B | SS | LF | CF | RF
			fmode: "A", // 守備操作モード A=半自動+ファインプレークリック / B=自分で走って捕球&送球
			npcLv: 2, // NPC難易度（1人プレイ時）1初級 2中級 3上級 4最強
			// 能力（0=G … 7=S）と能力ポイント
			av: avBlank(),
			pts: START_PTS,
			sk: [], // 解放済み特殊能力
			skEq: [], // 装備中の特殊能力
			gear: ["bat_wood"], // 所持道具
			eq: { bat: "bat_wood" }, // 装備中の道具 bat/glove/spike
			inv: {}, // 消耗アイテム
			lang: CFG.DEFAULT_LANG,
			cond: CFG.CONDITION.START, // 調子 1〜5
			streak: 0, // 連続成功
			hs: {}, // ミニゲームのハイスコア
		}
	}

	function load(pid) {
		const p = blank()
		const raw = U.call("getPlayerDbValue", [pid, KEY], null)
		if (typeof raw === "string" && raw.length > 0) {
			try {
				const d = JSON.parse(raw)
				if (isFinite(d.xp)) p.xp = Math.max(0, Math.floor(d.xp))
				if (isFinite(d.coin)) p.coin = Math.max(0, Math.floor(d.coin))
				if (Array.isArray(d.owned)) p.owned = d.owned.filter(function (k) {
					return Pitches.get(k) !== null
				})
				if (p.owned.indexOf("straight") === -1) p.owned.unshift("straight")
				if (Array.isArray(d.customs)) {
					for (let i = 0; i < CFG.CUSTOM_SLOTS; i++) p.customs[i] = d.customs[i] ? Pitches.sanitizeCustom(d.customs[i]) : null
				}
				if (Array.isArray(d.loadout)) p.loadout = d.loadout
				if (d.stats) for (const k in p.stats) if (isFinite(d.stats[k])) p.stats[k] = d.stats[k]
				if (d.lang === "ja" || d.lang === "en") p.lang = d.lang
				if (isFinite(d.cond)) p.cond = U.clamp(Math.round(d.cond), 1, 5)
				if (d.hs && typeof d.hs === "object") for (const k2 in d.hs) if (isFinite(d.hs[k2])) p.hs[k2] = d.hs[k2]
				if (POS_KEYS.indexOf(d.pos) !== -1) p.pos = d.pos
				if (d.fmode === "A" || d.fmode === "B") p.fmode = d.fmode
				if (isFinite(d.npcLv)) p.npcLv = U.clamp(Math.round(d.npcLv), 1, 4)
				if (d.av && typeof d.av === "object") {
					for (const k3 in p.av) if (isFinite(d.av[k3])) p.av[k3] = U.clamp(Math.round(d.av[k3]), 0, ABIL_MAX_V)
					if (isFinite(d.pts)) p.pts = Math.max(0, Math.floor(d.pts))
				} else if (d.abil) {
					// 旧形式(G〜S 0〜7 + AP) → 使ったAPも含めて全額ポイントに変換（能力は50に）
					let ap = isFinite(d.ap) ? Math.max(0, d.ap) : 0
					for (const k4 in d.abil) for (let lv = 2; lv < d.abil[k4]; lv++) ap += lv + 1
					p.pts = START_PTS + Math.floor(ap) * PTS_PER_AP
				}
				if (Array.isArray(d.sk)) p.sk = d.sk.filter(function (k) {
					return skillDef(k) !== null
				})
				if (Array.isArray(d.skEq)) p.skEq = d.skEq.filter(function (k) {
					return p.sk.indexOf(k) !== -1
				}).slice(0, SKILL_SLOTS)
				if (Array.isArray(d.gear)) for (let i = 0; i < d.gear.length; i++) if (gearDef(d.gear[i]) && p.gear.indexOf(d.gear[i]) === -1) p.gear.push(d.gear[i])
				if (d.eq && typeof d.eq === "object") for (const s in d.eq) {
					const g = gearDef(d.eq[s])
					if (g && g.slot === s && p.gear.indexOf(g.key) !== -1) p.eq[s] = g.key
				}
				if (d.inv && typeof d.inv === "object") for (const k5 in d.inv) if (itemDef(k5) && isFinite(d.inv[k5])) p.inv[k5] = Math.max(0, Math.floor(d.inv[k5]))
			} catch (e) {
				U.warn("profile.load", e)
			}
		}
		P[pid] = p
		p.loadout = validLoadout(pid, p.loadout)
		return p
	}
	function save(pid) {
		const p = P[pid]
		if (!p) return
		const d = { xp: p.xp, coin: p.coin, owned: p.owned, loadout: p.loadout, customs: p.customs, stats: p.stats, lang: p.lang, cond: p.cond, hs: p.hs, pos: p.pos, fmode: p.fmode, npcLv: p.npcLv, av: p.av, pts: p.pts, sk: p.sk, skEq: p.skEq, gear: p.gear, eq: p.eq, inv: p.inv }
		U.call("setPlayerDbValue", [pid, KEY, JSON.stringify(d)])
	}
	function get(pid) {
		return P[pid] || load(pid)
	}
	function forget(pid) {
		save(pid)
		delete P[pid]
	}

	// ---------------- 球種 ----------------
	function customDef(pid, slot) {
		const c = get(pid).customs[slot]
		return c ? Pitches.fromCustom(c, slot) : null
	}
	function customDefs(pid) {
		const out = []
		const cs = get(pid).customs
		for (let i = 0; i < cs.length; i++) if (cs[i]) out.push(Pitches.fromCustom(cs[i], i))
		return out
	}
	function defOf(pid, key) {
		if (key.indexOf("custom") === 0) return customDef(pid, Number(key.slice(6)))
		return Pitches.get(key)
	}
	function isOwned(pid, key) {
		if (key.indexOf("custom") === 0) return customDef(pid, Number(key.slice(6))) !== null
		return get(pid).owned.indexOf(key) !== -1
	}
	function ownedCount(pid) {
		const p = get(pid)
		let n = p.owned.length
		for (let i = 0; i < p.customs.length; i++) if (p.customs[i]) n++
		return n
	}
	function unlockCost(pid) {
		const n = ownedCount(pid)
		return 50 + 30 * n + 6 * n * n
	}
	function unlock(pid, key) {
		const p = get(pid)
		const d = Pitches.get(key)
		if (!d) return { ok: false, msg: L(pid, "その球種はありません", "No such pitch") }
		if (isOwned(pid, key)) return { ok: false, msg: Pitches.nameOf(d, pid) + L(pid, " は解放済みです", " is already unlocked") }
		const cost = unlockCost(pid)
		if (p.xp < cost) return { ok: false, msg: L(pid, "XPが足りません（必要 ", "Not enough XP (need ") + cost + " / " + p.xp + ")" }
		p.xp -= cost
		p.owned.push(key)
		// 空きがあれば自動で持ち球に入れる
		if (canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: Pitches.nameOf(d, pid) + L(pid, " を解放！（-", " unlocked! (-") + cost + L(pid, "XP）次の解放は ", "XP) Next unlock: ") + unlockCost(pid) + "XP" }
	}

	// ---------------- 持ち球（1方向2球種・合計12球種） ----------------
	function dirCount(pid, dir, loadout) {
		const lo = loadout || get(pid).loadout
		let n = 0
		for (let i = 0; i < lo.length; i++) {
			const d = defOf(pid, lo[i])
			if (d && d.dir === dir) n++
		}
		return n
	}
	function canEquip(pid, key) {
		const p = get(pid)
		const d = defOf(pid, key)
		if (!d) return { ok: false, msg: L(pid, "未所持の球種です", "You don't own that pitch") }
		if (p.loadout.indexOf(key) !== -1) return { ok: false, msg: L(pid, "装備済みです", "Already equipped") }
		if (p.loadout.length >= MAX_LOADOUT) return { ok: false, msg: L(pid, "持ち球は最大" + MAX_LOADOUT + "球種です", "Max " + MAX_LOADOUT + " pitches") }
		if (dirCount(pid, d.dir) >= MAX_PER_DIR) return { ok: false, msg: Pitches.dirName(d.dir, pid) + L(pid, "はすでに" + MAX_PER_DIR + "球種です（1方向最大" + MAX_PER_DIR + "）", " is full (max " + MAX_PER_DIR + " per direction)") }
		return { ok: true, msg: "" }
	}
	function validLoadout(pid, lo) {
		const out = []
		const per = {}
		for (let i = 0; i < lo.length && out.length < MAX_LOADOUT; i++) {
			const k = lo[i]
			if (typeof k !== "string" || out.indexOf(k) !== -1 || !isOwned(pid, k)) continue
			const d = defOf(pid, k)
			per[d.dir] = (per[d.dir] || 0) + 1
			if (per[d.dir] > MAX_PER_DIR) continue
			out.push(k)
		}
		return out
	}
	function toggleLoadout(pid, key) {
		const p = get(pid)
		const i = p.loadout.indexOf(key)
		if (i !== -1) {
			if (p.loadout.length <= 1) return { ok: false, msg: L(pid, "持ち球を0にはできません", "You need at least one pitch") }
			p.loadout.splice(i, 1)
			save(pid)
			return { ok: true, msg: Pitches.nameOf(defOf(pid, key), pid) + L(pid, " を外しました", " removed") }
		}
		const c = canEquip(pid, key)
		if (!c.ok) return c
		p.loadout.push(key)
		save(pid)
		return { ok: true, msg: Pitches.nameOf(defOf(pid, key), pid) + L(pid, " を持ち球に入れました（", " equipped (") + p.loadout.length + "/" + MAX_LOADOUT + L(pid, "）", ")") }
	}
	function loadoutDefs(pid) {
		const p = get(pid)
		const out = []
		for (let i = 0; i < p.loadout.length; i++) {
			const d = defOf(pid, p.loadout[i])
			if (d) out.push(d)
		}
		return out
	}

	// ---------------- オリジナル変化球（コイン） ----------------
	function priceFor(pid, slot, params) {
		const old = get(pid).customs[slot]
		return old ? Pitches.modifyPrice(old, params) : Pitches.customPrice(params)
	}
	function saveCustom(pid, slot, params) {
		const p = get(pid)
		if (!(slot >= 0 && slot < CFG.CUSTOM_SLOTS)) return { ok: false, msg: L(pid, "スロット番号が不正です", "Invalid slot") }
		const c = Pitches.sanitizeCustom(params)
		if (!isOwned(pid, c.base)) return { ok: false, msg: L(pid, "元にする球種（", "Base pitch (") + Pitches.nameOf(Pitches.get(c.base), pid) + L(pid, "）が未解放です", ") is locked") }
		const isNew = !p.customs[slot]
		const cost = priceFor(pid, slot, c)
		if (p.coin < cost) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + cost + " / " + p.coin + ")" }
		p.coin -= cost
		p.customs[slot] = c
		const key = "custom" + slot
		// 方向が変わった改造で枠超過しないよう持ち球を整理
		p.loadout = validLoadout(pid, p.loadout)
		if (isNew && canEquip(pid, key).ok) p.loadout.push(key)
		save(pid)
		return { ok: true, msg: "「" + c.name + "」" + L(pid, isNew ? "を作成しました！" : "を改造しました！", isNew ? " created!" : " upgraded!") + " (-" + cost + L(pid, "コイン)", " coins)") }
	}
	function deleteCustom(pid, slot) {
		const p = get(pid)
		if (!p.customs[slot]) return { ok: false, msg: L(pid, "そのスロットは空です", "That slot is empty") }
		const name = p.customs[slot].name
		p.customs[slot] = null
		p.loadout = validLoadout(pid, p.loadout)
		save(pid)
		return { ok: true, msg: "「" + name + "」" + L(pid, "を削除しました", " deleted") }
	}

	// ---------------- 報酬 ----------------
	function reward(pid, xp, coin) {
		if (!pid || (!xp && !coin)) return
		const p = get(pid)
		p.xp += xp
		p.coin += coin
		save(pid)
		const parts = []
		if (xp) parts.push("+" + xp + " XP")
		if (coin) parts.push("+" + coin + L(pid, " コイン", " coins"))
		U.call("sendFlyingMiddleMessage", [pid, parts.join("  "), 60, 1300])
	}

	// ---------------- 調子（1〜5） ----------------
	function condMult(pid, table) {
		if (!pid) return 1
		const c = get(pid).cond || 3
		return CFG.CONDITION[table][c] || 1
	}
	function condName(pid) {
		const c = get(pid).cond || 3
		return L(pid, CFG.CONDITION.NAMES_JA[c], CFG.CONDITION.NAMES_EN[c])
	}
	// 成功/失敗で連続記録と調子を更新
	function onAttempt(pid, success) {
		const p = get(pid)
		if (success) {
			p.streak++
			if (p.streak % CFG.CONDITION.UP_STREAK === 0 && p.cond < 5) {
				p.cond++
				U.call("sendFlyingMiddleMessage", [pid, L(pid, "調子UP！ ", "Condition UP! ") + condName(pid), 40, 1500])
			}
		} else {
			if (p.streak >= CFG.CONDITION.UP_STREAK * 2 && p.cond > 1) p.cond--
			p.streak = 0
		}
		return p.streak
	}
	// ミニゲーム終了時の報酬：スコア × 係数 × 調子倍率。ハイスコア更新ボーナス付き
	function miniReward(pid, gameId, score, bonusMult) {
		const p = get(pid)
		const m = condMult(pid, "REWARD_MULT") * (bonusMult || 1)
		let coin = Math.round(score * CFG.MINI.REWARD_COIN * m)
		let xp = Math.round(score * CFG.MINI.REWARD_XP * m)
		const prev = p.hs[gameId] || 0
		const best = score > prev
		if (best) {
			p.hs[gameId] = score
			coin += 20
			xp += 30
		}
		p.coin += coin
		p.xp += xp
		save(pid)
		return { coin: coin, xp: xp, best: best, prev: prev, mult: m }
	}
	function stats(pid) {
		return get(pid).stats
	}

	// ---------------- 能力（初期50・上限100・パワプロ配色 G〜S） ----------------
	//  値 v(0〜100) は内部で「旧ランク lv」= (v-30)/10 に換算（50 → 2 = 基準値1.0、100 → 7）。
	//  道具の補正は値に加算（最大 +10 で 110 まで）。NPC は Match 側で lv を直接使う。
	function lvOf(v) {
		return (v - 30) / 10
	}
	function eff(key, lv) {
		lv = U.clamp(lv === undefined ? 2 : lv, -3, 8)
		if (key === "contact") return 0.92 + 0.04 * lv // ミートカーソルの大きさ倍率（50=1.0 / 100=1.2）
		if (key === "power") return 0.96 + 0.02 * lv // 打球初速の倍率（飛距離）
		if (key === "speed") return 6.6 + 0.25 * lv // 走る速さ m/秒（盗塁・内野安打・守備範囲）
		if (key === "velo") return Math.round((lv - 2) * 2.4) // 球速 +km/h
		if (key === "control") return Math.max(0.4, 1.3 - 0.1 * lv) // 制球ブレ倍率
		if (key === "stamina") return Math.round(60 + 10 * lv) // スタミナ最大値
		if (key === "breaking") return 0.9 + 0.05 * lv // 変化量倍率
		if (key === "traj") return (lv - 2) * 2.5 // 打球角度 +度（弾道）
		if (key === "arm") return 0.95 + 0.025 * lv // 送球（守備範囲の補正に含める）
		if (key === "defense") return 0.9 + 0.05 * lv // 守備範囲倍率
		return 1
	}
	function val(pid, key) {
		const a = get(pid).av
		return a && isFinite(a[key]) ? a[key] : ABIL_BASE
	}
	// 道具・特殊能力を含めた実効値
	function totalVal(pid, key) {
		return val(pid, key) + gearBonus(pid, key)
	}
	function abil(pid, key) {
		return lvOf(totalVal(pid, key))
	}
	function abilEff(pid, key) {
		let e = eff(key, abil(pid, key))
		if (key === "contact") {
			if (hasSkill(pid, "avg")) e *= 1.08
			if (hasSkill(pid, "chance") && typeof Match !== "undefined" && Match.chance()) e *= 1.08
			if (typeof Match !== "undefined" && Match.intimidated(pid)) e *= 0.92
		} else if (key === "power") {
			if (hasSkill(pid, "power")) e *= 1.04
			if (hasSkill(pid, "chance") && typeof Match !== "undefined" && Match.chance()) e *= 1.03
		} else if (key === "traj" && hasSkill(pid, "power")) e += 3
		else if (key === "defense" && hasSkill(pid, "glovework")) e *= 1.1
		else if (key === "arm" && hasSkill(pid, "laser")) e *= 1.08
		else if (key === "breaking" && hasSkill(pid, "kire")) e *= 1.1
		else if (key === "velo" && hasSkill(pid, "nobi")) e += 3
		return e
	}
	function rankOf(v) {
		v = Math.round(v)
		return v >= 90 ? "S" : v >= 80 ? "A" : v >= 70 ? "B" : v >= 60 ? "C" : v >= 50 ? "D" : v >= 40 ? "E" : v >= 30 ? "F" : "G"
	}
	const RANK_COLOR = { S: "#ff6ec7", A: "#a64dff", B: "#ff3b3b", C: "#ff9a1f", D: "#ffe14d", E: "#9be04b", F: "#5fd8ff", G: "#9a9a9a" }
	const RANK_ICON = { S: "🩷", A: "🟣", B: "🔴", C: "🟠", D: "🟡", E: "🟢", F: "🩵", G: "🩶" }
	function rankColor(v) {
		return RANK_COLOR[rankOf(v)]
	}
	function rankIcon(v) {
		return RANK_ICON[rankOf(v)]
	}
	// 互換: 旧 lv → 文字（NPC 表示用）
	function abilLetter(lv) {
		return rankOf(lv * 10 + 30)
	}
	function abilName(key, pid) {
		const n = {
			contact: ["ミート", "Contact"],
			power: ["パワー", "Power"],
			speed: ["走力", "Speed"],
			traj: ["弾道", "Trajectory"],
			arm: ["肩力", "Arm"],
			defense: ["守備力", "Fielding"],
			velo: ["球速", "Velocity"],
			control: ["コントロール", "Control"],
			stamina: ["スタミナ", "Stamina"],
			breaking: ["変化球", "Breaking"],
		}[key]
		return n ? L(pid, n[0], n[1]) : key
	}
	// 値を直接指定（差分のポイントを消費/返却）。0〜100
	function setVal(pid, key, v) {
		const p = get(pid)
		if (ABIL_KEYS.indexOf(key) === -1) return { ok: false, msg: "?" }
		v = U.clamp(Math.round(Number(v)), 0, ABIL_MAX_V)
		if (!isFinite(v)) return { ok: false, msg: L(pid, "数値を入力してください", "Enter a number") }
		const cur = val(pid, key)
		const diff = v - cur
		if (diff === 0) return { ok: false, msg: abilName(key, pid) + L(pid, " は変わりません", " unchanged") }
		if (diff > p.pts) return { ok: false, msg: L(pid, "ポイントが足りません（必要 ", "Not enough points (need ") + diff + " / " + p.pts + ")" }
		p.pts -= diff
		p.av[key] = v
		save(pid)
		return { ok: true, msg: abilName(key, pid) + " " + cur + rankOf(cur) + " → " + v + rankOf(v) + L(pid, "（残り ", " (left ") + p.pts + "pt)" }
	}
	function raiseAbil(pid, key, n) {
		return setVal(pid, key, val(pid, key) + (n || 5))
	}
	// 振り直し（全能力を50に戻し、差分を全額返却）
	function resetAbil(pid) {
		const p = get(pid)
		for (let i = 0; i < ABIL_KEYS.length; i++) {
			const k = ABIL_KEYS[i]
			p.pts += val(pid, k) - ABIL_BASE
			p.av[k] = ABIL_BASE
		}
		p.pts = Math.max(0, p.pts)
		save(pid)
		return { ok: true, msg: L(pid, "能力を振り直しました（", "Abilities reset (") + p.pts + "pt)" }
	}
	function buyAp(pid) {
		const p = get(pid)
		if (p.coin < AP_COIN) return { ok: false, msg: L(pid, "コインが足りません（", "Not enough coins (") + AP_COIN + ")" }
		p.coin -= AP_COIN
		p.pts += PTS_PER_AP
		save(pid)
		return { ok: true, msg: "+" + PTS_PER_AP + "pt (" + p.pts + "pt)" }
	}
	// 試合報酬などの AP は 1AP = 5 ポイント
	function addAp(pid, n) {
		get(pid).pts += n * PTS_PER_AP
		save(pid)
	}

	// ---------------- 特殊能力 ----------------
	//  コインで解放、または実績(ach)達成で無料解放。装備は最大 SKILL_SLOTS 個
	const SKILLS = [
		{ key: "power", t: "B", ja: "パワーヒッター", en: "Power Hitter", dja: "弾道+3度・打球初速x1.04", den: "+3° launch, x1.04 exit velo", price: 1500, ach: ["hr", 20] },
		{ key: "avg", t: "B", ja: "アベレージヒッター", en: "Average Hitter", dja: "ミートカーソル x1.08", den: "Contact cursor x1.08", price: 1500, ach: ["h", 60] },
		{ key: "wide", t: "B", ja: "広角打法", en: "Spray Hitter", dja: "流し打ちでも飛距離が落ちない（逆方向 初速x1.07）", den: "Opposite-field hits fly far (x1.07)", price: 1200, ach: ["h", 40] },
		{ key: "chance", t: "B", ja: "チャンス◎", en: "Clutch ◎", dja: "得点圏でミートx1.08・パワーx1.03", den: "RISP: contact x1.08, power x1.03", price: 1200, ach: ["rbi", 30] },
		{ key: "steal", t: "B", ja: "盗塁◎", en: "Base Stealer ◎", dja: "盗塁成功率 +12%", den: "+12% steal success", price: 1000, ach: ["sb", 10] },
		{ key: "glovework", t: "B", ja: "守備職人", en: "Gold Glove", dja: "守備範囲 x1.1", den: "Fielding range x1.1", price: 1000, ach: ["fine", 10] },
		{ key: "laser", t: "B", ja: "レーザービーム", en: "Laser Arm", dja: "肩力 x1.08（守備範囲に反映）", den: "Arm x1.08 (affects range)", price: 900, ach: null },
		{ key: "nobi", t: "P", ja: "ノビ◎", en: "Rising Fastball ◎", dja: "全球種 球速+3km/h", den: "+3 km/h on all pitches", price: 1500, ach: ["pk", 40] },
		{ key: "kire", t: "P", ja: "キレ◎", en: "Sharp Break ◎", dja: "変化量 x1.1", den: "Break x1.1", price: 1500, ach: ["pk", 60] },
		{ key: "k", t: "P", ja: "奪三振", en: "Strikeout Artist", dja: "2ストライクから変化量 x1.12", den: "Break x1.12 with 2 strikes", price: 1300, ach: ["pk", 30] },
		{ key: "intim", t: "P", ja: "威圧感", en: "Intimidator", dja: "相手打者のミートカーソル x0.92", den: "Opposing batter's cursor x0.92", price: 2000, ach: ["w", 10] },
		{ key: "iron", t: "P", ja: "鉄腕", en: "Iron Arm", dja: "スタミナ消費 x0.8", den: "Stamina use x0.8", price: 1300, ach: ["games", 15] },
	]
	const SKILL_SLOTS = 5
	function skillDef(key) {
		for (let i = 0; i < SKILLS.length; i++) if (SKILLS[i].key === key) return SKILLS[i]
		return null
	}
	function skillName(s, pid) {
		return L(pid, s.ja, s.en)
	}
	function achMet(pid, s) {
		return !!(s.ach && (get(pid).stats[s.ach[0]] || 0) >= s.ach[1])
	}
	function achText(s, pid) {
		if (!s.ach) return ""
		const n = { hr: ["本塁打", "HR"], h: ["安打", "hits"], rbi: ["打点", "RBI"], sb: ["盗塁", "SB"], fine: ["ファインプレー", "fine plays"], pk: ["奪三振", "K"], w: ["勝利", "wins"], games: ["試合", "games"] }[s.ach[0]]
		return L(pid, "実績: 通算" + n[0] + s.ach[1] + "で無料", "Free at " + s.ach[1] + " career " + n[1])
	}
	function hasSkill(pid, key) {
		if (!pid) return false
		const p = P[pid]
		return !!(p && p.skEq.indexOf(key) !== -1)
	}
	function ownsSkill(pid, key) {
		return get(pid).sk.indexOf(key) !== -1
	}
	function unlockSkill(pid, key) {
		const p = get(pid)
		const s = skillDef(key)
		if (!s) return { ok: false, msg: "?" }
		if (ownsSkill(pid, key)) return toggleSkill(pid, key)
		const free = achMet(pid, s)
		if (!free && p.coin < s.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + s.price + " / " + p.coin + ")" }
		if (!free) p.coin -= s.price
		p.sk.push(key)
		if (p.skEq.length < SKILL_SLOTS) p.skEq.push(key)
		save(pid)
		return { ok: true, msg: "✨ " + skillName(s, pid) + L(pid, " を習得！", " learned!") + (free ? L(pid, "（実績達成）", " (achievement)") : " (-" + s.price + L(pid, "コイン)", " coins)")) }
	}
	function toggleSkill(pid, key) {
		const p = get(pid)
		const s = skillDef(key)
		const i = p.skEq.indexOf(key)
		if (i !== -1) {
			p.skEq.splice(i, 1)
			save(pid)
			return { ok: true, msg: skillName(s, pid) + L(pid, " を外しました", " unequipped") }
		}
		if (p.skEq.length >= SKILL_SLOTS) return { ok: false, msg: L(pid, "特殊能力は最大" + SKILL_SLOTS + "個まで装備できます", "Max " + SKILL_SLOTS + " skills equipped") }
		p.skEq.push(key)
		save(pid)
		return { ok: true, msg: skillName(s, pid) + L(pid, " を装備しました", " equipped") }
	}

	// ---------------- 専用道具（装備で能力補正＋見た目） ----------------
	//  item = 見た目に使う実在アイテム（バット=スロット0のクラブ / グラブ=スロット48 / スパイク=スロット50）
	const GEAR = [
		{ key: "bat_wood", slot: "bat", item: "Wood Club", ja: "木製バット", en: "Wooden Bat", price: 0, b: {} },
		{ key: "bat_metal", slot: "bat", item: "Iron Club", ja: "金属バット", en: "Metal Bat", price: 800, b: { power: 4, contact: 2 } },
		{ key: "bat_diamond", slot: "bat", item: "Diamond Club", ja: "ダイヤバット", en: "Diamond Bat", price: 2500, b: { power: 7, contact: 4, traj: 2 } },
		{ key: "bat_moon", slot: "bat", item: "Moonstone Club", ja: "ムーンストーンバット", en: "Moonstone Bat", price: 6000, b: { power: 10, contact: 6, traj: 4 } },
		{ key: "glove_iron", slot: "glove", item: "Iron Gauntlets", ja: "鉄のグラブ", en: "Iron Glove", price: 700, b: { defense: 4, arm: 2 } },
		{ key: "glove_gold", slot: "glove", item: "Gold Gauntlets", ja: "金のグラブ", en: "Gold Glove", price: 2000, b: { defense: 7, arm: 4 } },
		{ key: "glove_diamond", slot: "glove", item: "Diamond Gauntlets", ja: "ダイヤのグラブ", en: "Diamond Glove", price: 4500, b: { defense: 10, arm: 6, control: 3 } },
		{ key: "spike_basic", slot: "spike", item: "Iron Boots", ja: "スパイク", en: "Spikes", price: 700, b: { speed: 4 } },
		{ key: "spike_pro", slot: "spike", item: "Spiked Boots", ja: "プロ仕様スパイク", en: "Pro Spikes", price: 2500, b: { speed: 8, defense: 2 } },
		{ key: "spike_diamond", slot: "spike", item: "Diamond Boots", ja: "ダイヤスパイク", en: "Diamond Spikes", price: 5000, b: { speed: 10, defense: 3, stamina: 3 } },
	]
	const GEAR_SLOT_INV = { glove: 48, spike: 50 }
	function gearDef(key) {
		for (let i = 0; i < GEAR.length; i++) if (GEAR[i].key === key) return GEAR[i]
		return null
	}
	function gearName(g, pid) {
		return L(pid, g.ja, g.en)
	}
	function gearBonus(pid, key) {
		const p = P[pid]
		if (!p) return 0
		let n = 0
		for (const s in p.eq) {
			const g = gearDef(p.eq[s])
			if (g && g.b[key]) n += g.b[key]
		}
		return n
	}
	function gearBonusText(g, pid) {
		const out = []
		for (const k in g.b) out.push(abilName(k, pid) + "+" + g.b[k])
		return out.length ? out.join(" ") : L(pid, "補正なし", "no bonus")
	}
	function batItem(pid) {
		const g = gearDef(get(pid).eq.bat)
		return g ? g.item : "Wood Club"
	}
	function applyLook(pid) {
		const p = get(pid)
		for (const s in GEAR_SLOT_INV) {
			const g = gearDef(p.eq[s])
			U.call("setItemSlot", [pid, GEAR_SLOT_INV[s], g ? g.item : "Air", null, {}, true])
		}
	}
	function buyGear(pid, key) {
		const p = get(pid)
		const g = gearDef(key)
		if (!g) return { ok: false, msg: "?" }
		if (p.gear.indexOf(key) === -1) {
			if (p.coin < g.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + g.price + " / " + p.coin + ")" }
			p.coin -= g.price
			p.gear.push(key)
		} else if (p.eq[g.slot] === key) {
			if (g.slot === "bat") return { ok: false, msg: L(pid, "装備中です", "Already equipped") }
			delete p.eq[g.slot]
			save(pid)
			applyLook(pid)
			return { ok: true, msg: gearName(g, pid) + L(pid, " を外しました", " unequipped") }
		}
		p.eq[g.slot] = key
		save(pid)
		applyLook(pid)
		return { ok: true, msg: "🛠 " + gearName(g, pid) + L(pid, " を装備！ ", " equipped! ") + gearBonusText(g, pid) }
	}

	// ---------------- 消耗アイテム ----------------
	const ITEMS = [
		{ key: "drink", ja: "スタミナ回復ドリンク", en: "Stamina Drink", dja: "試合で登板中の投手スタミナを全回復", den: "Fully restores your stamina while pitching in a match", price: 300, image: "Snowball" },
		{ key: "fire", ja: "絶好調ドリンク", en: "On-Fire Tonic", dja: "調子を「絶好調」にする", den: "Sets your condition to On Fire", price: 600, image: "Firecracker" },
		{ key: "up", ja: "調子アップ飴", en: "Mood Candy", dja: "調子を1段階上げる", den: "Raises your condition one step", price: 200, image: "Diamond" },
	]
	function itemDef(key) {
		for (let i = 0; i < ITEMS.length; i++) if (ITEMS[i].key === key) return ITEMS[i]
		return null
	}
	function buyItem(pid, key) {
		const p = get(pid)
		const it = itemDef(key)
		if (!it) return { ok: false, msg: "?" }
		if (p.coin < it.price) return { ok: false, msg: L(pid, "コインが足りません（必要 ", "Not enough coins (need ") + it.price + " / " + p.coin + ")" }
		p.coin -= it.price
		p.inv[key] = (p.inv[key] || 0) + 1
		save(pid)
		return { ok: true, msg: L(pid, it.ja, it.en) + L(pid, " を購入（所持 ", " bought (have ") + p.inv[key] + ")" }
	}
	function useItem(pid, key) {
		const p = get(pid)
		const it = itemDef(key)
		if (!it || !(p.inv[key] > 0)) return { ok: false, msg: L(pid, "所持していません", "You don't have that") }
		if (key === "drink") {
			if (typeof Match === "undefined" || !Match.restoreStamina(pid)) return { ok: false, msg: L(pid, "試合で登板中のときだけ使えます", "Only usable while pitching in a match") }
		} else if (key === "fire") {
			if (p.cond >= 5) return { ok: false, msg: L(pid, "すでに絶好調です", "Already On Fire") }
			p.cond = 5
		} else if (key === "up") {
			if (p.cond >= 5) return { ok: false, msg: L(pid, "すでに絶好調です", "Already On Fire") }
			p.cond++
		}
		p.inv[key]--
		save(pid)
		return { ok: true, msg: L(pid, it.ja, it.en) + L(pid, " を使った！ 調子: ", " used! Condition: ") + condName(pid) }
	}

	function setOpt(pid, key, val) {
		const p = get(pid)
		if (key === "pos" && POS_KEYS.indexOf(val) !== -1) p.pos = val
		else if (key === "fmode" && (val === "A" || val === "B")) p.fmode = val
		else if (key === "npcLv" && isFinite(val)) p.npcLv = U.clamp(Math.round(val), 1, 4)
		save(pid)
	}

	return {
		get: get,
		load: load,
		save: save,
		forget: forget,
		customDef: customDef,
		customDefs: customDefs,
		defOf: defOf,
		isOwned: isOwned,
		ownedCount: ownedCount,
		unlockCost: unlockCost,
		unlock: unlock,
		dirCount: dirCount,
		canEquip: canEquip,
		toggleLoadout: toggleLoadout,
		loadoutDefs: loadoutDefs,
		priceFor: priceFor,
		saveCustom: saveCustom,
		deleteCustom: deleteCustom,
		reward: reward,
		condMult: condMult,
		condName: condName,
		onAttempt: onAttempt,
		miniReward: miniReward,
		setLang: function (pid, lang) {
			get(pid).lang = lang
			save(pid)
		},
		stats: stats,
		eff: eff,
		abil: abil,
		abilEff: abilEff,
		abilLetter: abilLetter,
		abilName: abilName,
		val: val,
		totalVal: totalVal,
		setVal: setVal,
		raiseAbil: raiseAbil,
		rankOf: rankOf,
		rankColor: rankColor,
		rankIcon: rankIcon,
		SKILLS: SKILLS,
		SKILL_SLOTS: SKILL_SLOTS,
		skillDef: skillDef,
		skillName: skillName,
		achMet: achMet,
		achText: achText,
		hasSkill: hasSkill,
		ownsSkill: ownsSkill,
		unlockSkill: unlockSkill,
		toggleSkill: toggleSkill,
		GEAR: GEAR,
		gearDef: gearDef,
		gearName: gearName,
		gearBonusText: gearBonusText,
		batItem: batItem,
		applyLook: applyLook,
		buyGear: buyGear,
		ITEMS: ITEMS,
		buyItem: buyItem,
		useItem: useItem,
		PITCH_KEYS: PITCH_KEYS,
		BAT_KEYS: BAT_KEYS,
		PTS_PER_AP: PTS_PER_AP,
		resetAbil: resetAbil,
		buyAp: buyAp,
		addAp: addAp,
		setOpt: setOpt,
		POS_KEYS: POS_KEYS,
		ABIL_KEYS: ABIL_KEYS,
		AP_COIN: AP_COIN,
		MAX_PER_DIR: MAX_PER_DIR,
		MAX_LOADOUT: MAX_LOADOUT,
	}
})()
