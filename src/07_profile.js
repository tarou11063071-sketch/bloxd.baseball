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
	const ABIL_MAX = 7
	const ABIL_KEYS = ["contact", "power", "speed", "velo", "control", "stamina"]
	const ABIL_LETTER = "GFEDCBAS"
	const AP_COIN = 250 // コインで能力ポイントを買うときの値段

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
			abil: { contact: 2, power: 2, speed: 2, velo: 2, control: 2, stamina: 2 },
			ap: 6,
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
				if (d.abil) for (const k3 in p.abil) if (isFinite(d.abil[k3])) p.abil[k3] = U.clamp(Math.round(d.abil[k3]), 0, ABIL_MAX)
				if (isFinite(d.ap)) p.ap = Math.max(0, Math.floor(d.ap))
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
		const d = { xp: p.xp, coin: p.coin, owned: p.owned, loadout: p.loadout, customs: p.customs, stats: p.stats, lang: p.lang, cond: p.cond, hs: p.hs, pos: p.pos, fmode: p.fmode, npcLv: p.npcLv, abil: p.abil, ap: p.ap }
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

	// ---------------- 能力（パワプロ風 G〜S） ----------------
	// 効果は Profile.eff(key, lv) に集約（NPC も同じ式を使う）
	function eff(key, lv) {
		lv = U.clamp(lv === undefined ? 2 : lv, 0, ABIL_MAX)
		if (key === "contact") return 0.92 + 0.04 * lv // ミートカーソルの大きさ倍率（F=1.0 / S=1.2）
		if (key === "power") return 0.96 + 0.02 * lv // 打球初速の倍率（F=1.0 / S=1.1）
		if (key === "speed") return 6.6 + 0.25 * lv // 走る速さ m/秒
		if (key === "velo") return (lv - 2) * 2 // 球速 +km/h
		if (key === "control") return 1.3 - 0.1 * lv // 制球ブレ倍率
		if (key === "stamina") return 60 + 10 * lv // スタミナ最大値
		return 1
	}
	function abil(pid, key) {
		const a = get(pid).abil
		return a && isFinite(a[key]) ? a[key] : 2
	}
	function abilEff(pid, key) {
		return eff(key, abil(pid, key))
	}
	function abilLetter(lv) {
		return ABIL_LETTER.charAt(U.clamp(lv, 0, ABIL_MAX))
	}
	function abilName(key, pid) {
		const n = { contact: ["ミート", "Contact"], power: ["パワー", "Power"], speed: ["走力", "Speed"], velo: ["球速", "Velocity"], control: ["コントロール", "Control"], stamina: ["スタミナ", "Stamina"] }[key]
		return n ? L(pid, n[0], n[1]) : key
	}
	function raiseCost(pid, key) {
		return abil(pid, key) + 1
	}
	function raiseAbil(pid, key) {
		const p = get(pid)
		if (ABIL_KEYS.indexOf(key) === -1) return { ok: false, msg: "?" }
		const lv = abil(pid, key)
		if (lv >= ABIL_MAX) return { ok: false, msg: abilName(key, pid) + L(pid, " は最高ランク(S)です", " is already S rank") }
		const c = raiseCost(pid, key)
		if (p.ap < c) return { ok: false, msg: L(pid, "能力ポイントが足りません（必要 ", "Not enough ability points (need ") + c + " / " + p.ap + ")" }
		p.ap -= c
		p.abil[key] = lv + 1
		save(pid)
		return { ok: true, msg: abilName(key, pid) + " " + abilLetter(lv) + " → " + abilLetter(lv + 1) + L(pid, "（残り ", " (") + p.ap + "AP)" }
	}
	// 割り振りをやり直す（使ったポイントを全額返却）
	function resetAbil(pid) {
		const p = get(pid)
		let refund = 0
		for (let i = 0; i < ABIL_KEYS.length; i++) {
			const k = ABIL_KEYS[i]
			for (let lv = 2; lv < p.abil[k]; lv++) refund += lv + 1
			for (let lv2 = p.abil[k]; lv2 < 2; lv2++) refund -= lv2 + 1
			p.abil[k] = 2
		}
		p.ap = Math.max(0, p.ap + refund)
		save(pid)
		return { ok: true, msg: L(pid, "能力をリセットしました（", "Abilities reset (") + p.ap + "AP)" }
	}
	function buyAp(pid) {
		const p = get(pid)
		if (p.coin < AP_COIN) return { ok: false, msg: L(pid, "コインが足りません（", "Not enough coins (") + AP_COIN + ")" }
		p.coin -= AP_COIN
		p.ap++
		save(pid)
		return { ok: true, msg: "+1AP (" + p.ap + "AP)" }
	}
	function addAp(pid, n) {
		get(pid).ap += n
		save(pid)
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
		raiseCost: raiseCost,
		raiseAbil: raiseAbil,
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
