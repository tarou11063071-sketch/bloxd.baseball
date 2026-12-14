#!/usr/bin/env node
// =====================================================================
// tools/smoke_test.js — dist_world_code.js をモック api で実際に動かすテスト
//  - 球場生成 → 打席 → CPU投球 → スイング（ジャスト/空振り/見逃し）→ 打球 → 結果
//  - 人間投手 / 変化球ラボ（作成・改造）/ 球種解放(XP) / 持ち球の制限 / /clearballs
//  - 「生成したボールが全部 deleteEntity されたか」を最後に検証
//  - 公式ドキュメント(Bloxdy/code-api)があれば、ブロック名・アイテム名・サウンド名・
//    パーティクル名を公式リストと照合する（BLOXD_DOCS=パス で指定）
// =====================================================================
"use strict"
const fs = require("fs")
const path = require("path")
const vm = require("vm")

const ROOT = path.join(__dirname, "..")
const DOCS = process.env.BLOXD_DOCS || "/home/user/bloxdy/code-api"
const code = fs.readFileSync(path.join(ROOT, "dist_world_code.js"), "utf8")

// ---------------- 公式名リスト ----------------
let NAMES = null
if (fs.existsSync(path.join(DOCS, "BLOCK_NAMES.txt"))) {
	const lines = (f) =>
		fs
			.readFileSync(path.join(DOCS, f), "utf8")
			.split("\n")
			.map((l) => l.trim())
			.filter((l) => l && !l.startsWith("#"))
			.map((l) => l.replace(/\s*\[.*\]$/, ""))
	const sounds = fs.readFileSync(path.join(DOCS, "SOUNDS_AND_MUSIC.md"), "utf8").match(/^`[^`]+`$/gm).map((s) => s.slice(1, -1))
	const particles = fs.readFileSync(path.join(DOCS, "PARTICLES.md"), "utf8").match(/^`[^`]+`$/gm).map((s) => s.slice(1, -1))
	NAMES = { blocks: new Set(lines("BLOCK_NAMES.txt").concat(["Air"])), items: new Set(lines("ITEM_NAMES.txt")), sounds: sounds, particles: new Set(particles) }
	console.log("・公式名リストで検証: blocks " + NAMES.blocks.size + " / items " + NAMES.items.size + " / sounds " + sounds.length + " / particles " + NAMES.particles.size)
} else {
	console.log("・公式ドキュメントが見つからないため名前検証はスキップ（BLOXD_DOCS で指定可）")
}

const problems = []
function bad(msg) {
	if (problems.indexOf(msg) === -1) problems.push(msg)
}
function checkBlock(b) {
	if (NAMES && !NAMES.blocks.has(b)) bad("存在しないブロック名: " + b)
}
function checkSound(s) {
	if (NAMES && !NAMES.sounds.some((x) => x === s || x.startsWith(s))) bad("存在しないサウンド名: " + s)
}
function checkImage(s) {
	if (NAMES && !NAMES.items.has(s) && !NAMES.blocks.has(s)) bad("存在しないアイテム/ブロック画像: " + s)
}

// ---------------- モック api ----------------
let clock = 1000000
let eidSeq = 100
const players = {} // id -> {pos, name, dbId, look:[x,y,z]}
const entities = {} // id -> {type, opts, pos}
const lobbyDb = {}
const playerDb = {}
const logs = []
const created = { Box: 0, Person: 0 }
const deletedIds = new Set()
let blocksSet = 0
const clientOpts = {}
const shopItems = {}
const callCounts = {}

const codeBlocks = {}
const api = {
	ownerDbId: "db_owner",
	now: () => clock,
	log: (...a) => logs.push(a.join(" ")),
	getPlayerIds: () => Object.keys(players),
	getPosition: (id) => (players[id] ? players[id].pos.slice() : entities[id] ? entities[id].pos.slice() : [0, 0, 0]),
	setPosition: (id, x, y, z) => {
		const p = Array.isArray(x) ? x.slice() : [x, y, z]
		if (p.some((v) => typeof v !== "number" || !isFinite(v))) throw new Error("setPosition NaN: " + p)
		if (players[id]) players[id].pos = p
		else if (entities[id]) entities[id].pos = p
		else throw new Error("setPosition: unknown entity " + id)
	},
	getEntityName: (id) => (players[id] ? players[id].name : ""),
	getEntityType: (id) => (players[id] ? "Player" : "MeshEntity"),
	getPlayerDbId: (id) => players[id].dbId,
	attemptCreateMeshEntity: (type, opts) => {
		if (!["Box", "Person", "BloxdBlock", "ParticleEmitter", "Leaderboard"].includes(type)) throw new Error("bad mesh type " + type)
		if (type === "Box" && !(opts.width > 0 && opts.height > 0 && opts.depth > 0)) throw new Error("bad box size")
		if (Object.keys(entities).length >= 400) return null
		const id = eidSeq++
		entities[id] = { type, opts, pos: [0, 0, 0] }
		created[type] = (created[type] || 0) + 1
		return id
	},
	deleteEntity: (id) => {
		const ok = !!entities[id]
		delete entities[id]
		deletedIds.add(id)
		if (ok && ctx.onEntityDeleted) ctx.onEntityDeleted(id, "MeshEntity")
		return ok
	},
	deleteMeshEntity: (id) => api.deleteEntity(id),
	updateMeshEntity: () => {},
	setEntityRotation: () => {},
	animateEntity: () => {},
	checkValid: () => true,
	setItemSlot: () => {},
	getItemSlot: () => null,
	setSelectedInventorySlotI: () => {},
	setTargetedPlayerSettingForEveryone: () => {},
	setOtherEntitySetting: () => {},
	isBlockInLoadedChunk: () => true,
	isNearInterrupt: () => false,
	setBlock: (x, y, z, b) => {
		checkBlock(b)
		blocksSet++
		if (b === "Code Block") codeBlocks[x + "," + y + "," + z] = b
	},
	getBlock: (x, y, z) => codeBlocks[x + "," + y + "," + z] || "Air",
	setBlockRect: (a, b, name) => {
		checkBlock(name)
		blocksSet += (Math.abs(b[0] - a[0]) + 1) * (Math.abs(b[1] - a[1]) + 1) * (Math.abs(b[2] - a[2]) + 1)
	},
	getLobbyDbValue: (k) => (k in lobbyDb ? lobbyDb[k] : null),
	setLobbyDbValue: (k, v) => (lobbyDb[k] = v),
	getPlayerDbValue: (p, k) => (playerDb[p + k] !== undefined ? playerDb[p + k] : null),
	setPlayerDbValue: (p, k, v) => {
		if (typeof v !== "string" && typeof v !== "number") throw new Error("db value type")
		playerDb[p + k] = v
	},
	getEntitiesInRect: () => Object.keys(entities).map(Number),
	getPlayerTargetInfo: (id) => {
		const p = players[id]
		const t = p.target || [Math.floor(p.pos[0]), Math.floor(p.pos[1]), Math.floor(p.pos[2]) + 1]
		return { position: t, normal: [0, 0, -1], adjacent: [t[0], t[1], t[2] - 1] }
	},
	getPlayerFacingInfo: (id) => {
		const p = players[id]
		// gameCamera が fixed なら、視点はそのカメラ位置から（実機と同じ）
		const gc = clientOpts[id + ".gameCamera"]
		const cam = gc && gc.mode === "fixed" && Array.isArray(gc.position) ? gc.position.slice() : [p.pos[0], p.pos[1] + 1.6, p.pos[2]]
		const d = [p.look[0] - cam[0], p.look[1] - cam[1], p.look[2] - cam[2]]
		const l = Math.hypot(d[0], d[1], d[2])
		return { camPos: cam, dir: [d[0] / l, d[1] / l, d[2] / l], angleDir: {}, moveHeading: 0 }
	},
	setClientOption: (id, k, v) => {
		clientOpts[id + "." + k] = v
	},
	setClientOptions: (id, o) => {
		for (const k in o) clientOpts[id + "." + k] = o[k]
	},
	setClientOptionToDefault: () => {},
	setCameraDirection: () => {},
	sendMessage: () => {},
	broadcastMessage: () => {},
	sendFlyingMiddleMessage: () => {},
	shakePlayerCamera: () => {},
	playSound: (id, s) => checkSound(s),
	broadcastSound: (s) => checkSound(s),
	playParticleEffect: (o) => {
		if (o.presetId) {
			if (NAMES && !NAMES.particles.has(o.presetId)) bad("存在しないパーティクルプリセット: " + o.presetId)
		} else if (NAMES && !NAMES.particles.has(o.texture)) bad("存在しないパーティクルテクスチャ: " + o.texture)
	},
	configureShopCategoryForPlayer: () => {},
	createShopItemForPlayer: (pid, cat, key, item) => {
		checkImage(item.image)
		shopItems[pid + "|" + cat + "|" + key] = item
	},
	openShop: () => {},
}
// 未知の api 呼び出しを検出
const apiProxy = new Proxy(api, {
	get(t, k) {
		if (typeof k === "string") callCounts[k] = (callCounts[k] || 0) + 1
		if (!(k in t)) {
			bad("モックに無い api." + String(k) + " を呼んでいます（実在するか要確認）")
			return () => null
		}
		return t[k]
	},
})

const ctx = vm.createContext({ api: apiProxy, console, Math, JSON, Date, Object, Array, String, Number, isFinite })
vm.runInContext(code, ctx, { filename: "dist_world_code.js" })
const G = (expr) => vm.runInContext(expr, ctx)

function tick(n) {
	for (let i = 0; i < (n || 1); i++) {
		clock += 50
		ctx.tick(50)
	}
}
function assert(cond, msg) {
	if (!cond) {
		console.error("✖ " + msg)
		console.error("  logs:", logs.slice(-10))
		process.exit(1)
	}
	console.log("✔ " + msg)
}

// ---------------- シナリオ ----------------
players.p1 = { pos: [10.5, 21, 10.5], name: "Taro", dbId: "db_owner", look: [10.5, 21, 30] }
ctx.onPlayerJoin("p1")
tick(80) // 3秒後に足元を原点に → 生成
assert(G("Field.getOrigin()") !== null, "最初のプレイヤーの足元を球場の原点に設定")
for (let i = 0; i < 400 && G("Field.state()") !== "built"; i++) tick()
assert(G("Field.state()") === "built", "球場の自動生成が完了（" + blocksSet + " ブロック設置）")
assert(G("Field.isReady()"), "ストライクゾーン枠・ホームベース・CPU投手メッシュを配置")
assert(lobbyDb.bb_lobby_built_v6 === lobbyDb.bb_field_built_v2, "ロビー（赤/青チームエリア・パッド）も自動生成済み")
// 旧バージョンで球場だけ生成済みのワールド → ロビーだけ自動で作り直す
lobbyDb.bb_lobby_built_v6 = ""
const bs0 = blocksSet
G("Field.setOrigin(Field.getOrigin(), false)")
assert(G("Field.state()") === "building", "ロビー未生成なら球場はそのまま、ロビーだけ自動生成を開始")
for (let i = 0; i < 400 && G("Field.state()") !== "built"; i++) tick()
assert(G("Field.state()") === "built" && lobbyDb.bb_lobby_built_v6 === lobbyDb.bb_field_built_v2 && blocksSet - bs0 < 150000, "ロビーの自動再生成が完了（" + (blocksSet - bs0) + " ブロック）")
// サーバーに入り直しても（同じロビーDB）生成し直さない
{
	const bsA = blocksSet
	G("Field.setOrigin(Field.getOrigin(), false)")
	tick(5)
	assert(G("Field.state()") === "built" && blocksSet === bsA, "生成済みなら入り直しても球場を作り直さない")
	assert(playerDb["p1bb_field_origin_hint"] === lobbyDb.bb_field_origin_v1, "球場の位置をプレイヤーDBにも覚えておく（ロビーDBが空のときの予備）")
	// 途中で全員抜けても、次回は続きから（生成済みのチャンクは飛ばす）
	lobbyDb.bb_field_built_v2 = ""
	const bsB = blocksSet
	G("Field.setOrigin(Field.getOrigin(), false)")
	for (let i = 0; i < 400 && !(G("Field._doneCount()") > 15 && String(lobbyDb.bb_field_chunks_v2 || "").length > 20); i++) tick()
	const partial = blocksSet - bsB
	G("Field.setOrigin(Field.getOrigin(), false)") // 再起動したつもり
	for (let i = 0; i < 400 && G("Field.state()") !== "built"; i++) tick()
	const total = blocksSet - bsB
	assert(G("Field.state()") === "built" && partial > 0 && total - partial < 193308 * 0.97, "途中まで生成した球場は続きから（" + partial + " + " + (total - partial) + " ブロック）")
}
const fieldMeshes = Object.keys(entities).length
assert(fieldMeshes >= 16, "フィールドのメッシュ数 " + fieldMeshes)

// 打席へ
ctx.playerCommand("p1", "/bat")
assert(G("Game.batter()") === "p1", "/bat で打席に入る")
const zone = G("Field.zone()")
{
	// 後ろ（捕手側）を向いていてもカーソルはゾーン中央に出る → ↑キーで上へ動く
	const look0 = players.p1.look
	players.p1.look = [players.p1.pos[0], players.p1.pos[1] + 1.6, players.p1.pos[2] - 10]
	tick()
	const c0 = G("Batting.cursorPos()")
	ctx.onPlayerPressedButton("p1", "aimDown")
	const c1 = G("Batting.cursorPos()")
	assert(c0 && c1 && c1.y < c0.y, "視点が取れなくてもカーソルが残り、矢印キーで動く")
	ctx.onPlayerPressedButton("p1", "aimUp")
	players.p1.look = look0
	tick()
}
let results = { hit: 0, whiff: 0, take: 0 }
let maxAlive = 0
let lastPitchKeys = new Set()
// 30球：ジャストで当てる / わざと外す / 見逃す を順番に
for (let pitch = 0; pitch < 30; pitch++) {
	let live = null
	for (let i = 0; i < 200 && !(live = G("Pitching.getLive()")); i++) tick()
	assert(live !== null || pitch > 0, "CPU が投球（" + pitch + "球目）")
	if (!live) break
	lastPitchKeys.add(live.def.key)
	const mode = pitch % 3
	const a = live.traj.arrive
	// カーソルをボール到達点へ（視線をその点に向ける）
	players.p1.look = mode === 1 ? [a[0] + 2, a[1] + 2, a[2]] : [a[0], a[1], a[2]]
	const comp = G("Batting.latencyComp('p1')")
	const swingAt = live.arriveAt + comp
	while (clock < swingAt - 25) {
		tick()
		maxAlive = Math.max(maxAlive, G("Balls.count()"))
	}
	if (mode !== 2) {
		ctx.onPlayerClick("p1", pitch % 4 === 0)
		if (mode === 0) results.hit++
		else results.whiff++
	} else results.take++
	// 次の投球が始まるまで進める（打球の落下・消去を含む）
	for (let i = 0; i < 160 && (G("Pitching.getLive()") || G("Batting.hasActiveBall()")); i++) {
		tick()
		maxAlive = Math.max(maxAlive, G("Balls.count()"))
	}
}
const st = G("Profile.stats('p1')")
assert(st.ab + st.bb > 0, "打席結果が記録された（打数" + st.ab + " 安打" + st.h + " HR" + st.hr + " 三振" + st.k + " 四球" + st.bb + " 最長" + st.best + "m）")
assert(st.h > 0, "ジャストスイングで安打が出る")
assert(maxAlive <= 2, "同時に存在するボールは最大 " + maxAlive + " 個")
console.log("  投げられた球種: " + [...lastPitchKeys].join(", "))

// 人間らしいスイング（タイミング・カーソルを散らす）で打球結果がバラけるか
const kinds = {}
const origOnBatted = G("Game.onBattedResult")
ctx.__rec = (s, res) => { kinds[res.kind] = (kinds[res.kind] || 0) + 1; if (process.env.BB_VERBOSE) console.log("   ", res.label, "v=" + s.v.toFixed(1), "la=" + s.launch.toFixed(0), "spray=" + s.spray.toFixed(0)) }
G("(function(){ const o = Game.onBattedResult; Game.onBattedResult = function(s, r){ __rec(s, r); return o(s, r) } })()")
for (let pitch = 0; pitch < 120; pitch++) {
	let live = null
	for (let i = 0; i < 200 && !(live = G("Pitching.getLive()")); i++) tick()
	if (!live) break
	const a = live.traj.arrive
	players.p1.look = [a[0] + (Math.random() - 0.5) * 0.5, a[1] + (Math.random() - 0.5) * 0.4, a[2]]
	const swingAt = live.arriveAt + G("Batting.latencyComp('p1')") + (Math.random() - 0.5) * 200
	while (clock < swingAt - 25) tick()
	ctx.onPlayerClick("p1", Math.random() < 0.3)
	for (let i = 0; i < 160 && (G("Pitching.getLive()") || G("Batting.hasActiveBall()")); i++) tick()
}
console.log("  ばらつきスイングの打球結果: " + JSON.stringify(kinds))
const inPlay = (kinds.out || 0) + (kinds.single || 0) + (kinds.double || 0) + (kinds.triple || 0) + (kinds.hr || 0)
const hitRate = (inPlay - (kinds.out || 0)) / Math.max(1, inPlay)
assert(hitRate > 0.1 && hitRate < 0.7, "インプレー打球の安打率が適度（" + hitRate.toFixed(2) + "）")
assert(Object.keys(kinds).length >= 2, "打球結果がバラける（" + Object.keys(kinds).join("/") + "）")
const st2 = G("Profile.stats('p1')")
console.log("  通算: 打数" + st2.ab + " 安打" + st2.h + " HR" + st2.hr + " 最長" + st2.best + "m")
assert(st2.best <= 175, "最長飛距離が現実的（" + st2.best + "m ≤ 175m）")

// 打席を外すとボールは全部消える
ctx.playerCommand("p1", "/leave")
tick(120)
assert(G("Balls.count()") === 0, "打席を外した後、投球・打球のボールはすべて消去済み")
ctx.playerCommand("p1", "/bat")

// 全21球種の軌道がゾーン付近に正確に届くか
const errs = G(`(function(){
	const out = []
	const z = Field.zone()
	const ps = Pitches.presets()
	for (let i = 0; i < ps.length; i++) {
		const t = [z.cx, z.cy, z.z]
		const tr = Pitches.buildTrajectory(ps[i], { release: Field.releasePoint(1), target: t, hand: 1 })
		const e = Math.hypot(tr.arrive[0]-t[0], tr.arrive[1]-t[1], tr.arrive[2]-t[2])
		let maxH = 0
		for (let p = 0; p <= 1; p += 0.05) { const q = Pitches.pointAt(tr, p); maxH = Math.max(maxH, Math.abs(q[0]-z.cx)) }
		out.push([ps[i].name, e, tr.Tms, maxH])
	}
	return out
})()`)
for (const [n, e, T, mh] of errs) {
	if (n !== "ナックル" && e > 0.001) bad(n + " がゾーンに届かない（誤差 " + e + "）")
	if (!(T > 300 && T < 2500)) bad(n + " の到達時間が異常 " + T)
}
assert(errs.length === 21, "20種類＋超スローボール = " + errs.length + " 球種の軌道計算OK（ナックル以外は誤差0で到達）")

// ---------------- 成長要素 ----------------
const prof = () => G("Profile.get('p1')")
const cost0 = G("Profile.unlockCost('p1')")
ctx.playerCommand("p1", "/bbgive 5000 5000")
ctx.playerCommand("p1", "/unlock カーブ")
const cost1 = G("Profile.unlockCost('p1')")
assert(prof().owned.includes("curve") && cost1 > cost0, "XPで球種解放、所持数が増えると必要XPが増える（" + cost0 + " → " + cost1 + "）")
// スライダー方向: cutter, slider, hslider → 2つまで
ctx.playerCommand("p1", "/unlock カットボール")
ctx.playerCommand("p1", "/unlock 高速スライダー")
const lo = prof().loadout
const slideCount = G("Profile.dirCount('p1','slide')")
assert(slideCount <= 2, "1方向あたり最大2球種（スライダー方向 " + slideCount + "）")
// 全部解放して装備を試みても12球種まで
for (const d of G("Pitches.presets()")) {
	prof().xp += 100000
	ctx.playerCommand("p1", "/unlock " + d.key)
	if (!prof().loadout.includes(d.key)) ctx.playerCommand("p1", "/equip " + d.key)
}
assert(prof().loadout.length === 12, "全球種を装備しようとしても持ち球は 6方向×2 = 12球種まで（" + prof().loadout.length + "）")
for (const dk of ["fast", "slide", "curve", "fall", "sink", "shoot"]) if (G("Profile.dirCount('p1','" + dk + "')") > 2) bad("方向 " + dk + " が2球種を超えた")

// オリジナル変化球: ショップUI経由で作成 → 改造
const coinBefore = prof().coin
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_base", {}, "スライダー [スライダー方向]")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_name", {}, "魔球ハリケーン")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_speed", {}, "140")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_lv", {}, "Lv6")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_kire", {}, "キレ8")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_weight", {}, "重さ3")
const cheap = G("Pitches.customPrice({base:'slider', speed:131, lv:4, kire:5, weight:0})")
const rich = G("Pitches.customPrice({base:'slider', speed:150, lv:7, kire:10, weight:10, wobble:5})")
assert(rich > cheap * 5, "数値を盛るほどコストが増える（控えめ " + cheap + " → 盛り盛り " + rich + "コイン）")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_save", {}, "")
assert(prof().customs[0] && prof().customs[0].name === "魔球ハリケーン" && prof().coin < coinBefore, "ラボで「魔球ハリケーン」を作成（-" + (coinBefore - prof().coin) + "コイン）")
const c2 = prof().coin
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_lv", {}, "Lv7")
ctx.onPlayerBoughtShopItem("p1", "bb_lab", "lab_save", {}, "")
assert(prof().customs[0].lv === 7 && prof().coin < c2, "改造（変化量Lv7）で追加コスト -" + (c2 - prof().coin))
assert(G("Game.cpuMode('p1')") === "c:0", "作ったオリジナル球をCPUが投げる設定になる")
let live2 = null
for (let i = 0; i < 300 && !(live2 = G("Pitching.getLive()")); i++) tick()
assert(live2 && live2.def.name === "魔球ハリケーン", "CPUがオリジナル変化球を投げる")
for (let i = 0; i < 200 && (G("Pitching.getLive()") || G("Batting.hasActiveBall()")); i++) tick()

// ---------------- 人間投手 ----------------
players.p2 = { pos: [0, 21, 0], name: "Jiro", dbId: "db_2", look: [0, 0, 0] }
ctx.onPlayerJoin("p2")
tick(20)
ctx.onPlayerPressedButton("p2", "pitch")
assert(G("Pitching.human()") === "p2", "2人目がマウンドへ（CPU投手は停止）")
const z2 = G("Field.zone()")
players.p2.look = [z2.cx, z2.cy, z2.z]
ctx.onPlayerPressedButton("p2", "next")
for (let i = 0; i < 80 && G("Pitching.getLive()"); i++) tick()
tick(40)
ctx.onPlayerClick("p2", false)
let live3 = null
for (let i = 0; i < 40 && !(live3 = G("Pitching.getLive()")); i++) tick()
assert(live3 && live3.pitcherId === "p2", "人間投手がクリックで投球（" + live3.def.name + "）")
for (let i = 0; i < 200 && (G("Pitching.getLive()") || G("Batting.hasActiveBall()")); i++) tick()

// ---------------- 緊急全消去 ----------------
tick(60) // 次の投球が可能になるまで待つ
ctx.onPlayerClick("p2", false)
tick(12)
const before = G("Balls.count()")
if (before < 1) bad("/clearballs テスト用のボールが飛んでいない")
ctx.playerCommand("p1", "/clearballs")
assert(G("Balls.count()") === 0, "/clearballs で全ボール消去（" + before + " → 0）")

// ---------------- ロビー・観戦席・言語 ----------------
ctx.playerCommand("p2", "/leave")
ctx.playerCommand("p1", "/leave")
tick(60)
const gt0 = G("Field.groundTop()")
const pads = G("Field.pads()")
assert(pads.length === 12, "ロビーのエリア/パッド 12個（赤/青チームエリア・観戦・フリー打撃・言語 + ミニゲーム7）")
const sp = pads.find((p) => p.id === "stands")
players.p1.pos = [sp.x, gt0, sp.z]
tick(30)
assert(players.p1.pos[1] > gt0 + 3, "観戦パッドに乗ると内野スタンドへ移動（高さ +" + (players.p1.pos[1] - gt0) + "）")
ctx.playerCommand("p1", "/lang")
assert(G("BB_lang('p1')") === "en", "/lang で English に切替")
const hud = JSON.stringify(clientOpts["p1.RightInfoText"])
assert(hud.includes("Condition") && !hud.includes("調子"), "HUD が英語表示になる")
ctx.playerCommand("p1", "/lang")

// ---------------- [B] メニュー：オプション・能力・球種のみ ----------------
ctx.onPlayerPressedButton("p1", "options")
const p1Shop = Object.keys(shopItems).filter((k) => k.startsWith("p1|"))
assert(p1Shop.some((k) => k.includes("|bb_opt|opt_pos")) && p1Shop.some((k) => k.includes("|bb_opt|opt_fmode")) && p1Shop.some((k) => k.includes("|bb_opt|opt_npc")) && p1Shop.some((k) => k.includes("|bb_opt|opt_lang")), "[B] でオプション（希望ポジション・守備モード・NPC難易度・言語）")
assert(p1Shop.some((k) => k.includes("|bb_abil|ab_contact")) && p1Shop.some((k) => k.includes("|bb_loadout|")), "[B] に能力割り振りと球種（持ち球/ラボ/解放）")
assert(!p1Shop.some((k) => k.includes("bb_menu") || k.includes("m_red") || k.includes("mg_")), "[B] メニューに試合参加・ミニゲームは出ない")
const pt0 = prof().pts
assert(G("Profile.val('p1','contact')") === 50 && G("Profile.rankOf(50)") === "D" && G("Profile.rankOf(95)") === "S" && G("Profile.rankOf(29)") === "G", "能力の初期値50（D）・ランク境界（S90 / G0-29）")
ctx.onPlayerBoughtShopItem("p1", "bb_abil", "ab_contact", {}, "65")
assert(G("Profile.val('p1','contact')") === 65 && prof().pts === pt0 - 15, "ミートを 50→65 に割り振り（-15pt）")
const cur0 = G("Profile.abilEff('p1','contact')")
assert(cur0 > 1.05, "ミート65でカーソルが大きくなる（x" + cur0.toFixed(2) + "）")
ctx.onPlayerBoughtShopItem("p1", "bb_abil", "ab_power", {}, "200")
assert(G("Profile.val('p1','power')") === 50, "ポイント不足/上限超えは拒否（上限100）")
ctx.onPlayerBoughtShopItem("p1", "bb_abil", "ab_reset", {}, "")
assert(G("Profile.val('p1','contact')") === 50 && prof().pts === pt0, "振り直し（全額返却）")
G("Profile.get('p1').coin = 20000")
ctx.onPlayerBoughtShopItem("p1", "bb_shop", "gear_bat_moon", {}, "")
assert(G("Profile.get('p1').eq.bat") === "bat_moon" && G("Profile.totalVal('p1','power')") === 60 && G("Profile.batItem('p1')") === "Moonstone Club", "ムーンストーンバットを購入・装備（パワー+10・見た目）")
ctx.onPlayerBoughtShopItem("p1", "bb_shop", "gear_spike_pro", {}, "")
assert(G("Profile.totalVal('p1','speed')") === 58, "スパイク装備で走力+8")
ctx.onPlayerBoughtShopItem("p1", "bb_skill", "sk_avg", {}, "")
assert(G("Profile.hasSkill('p1','avg')") && G("Profile.abilEff('p1','contact')") > 1.1, "特殊能力アベレージヒッターを習得・装備")
G("Profile.get('p1').cond = 3")
ctx.onPlayerBoughtShopItem("p1", "bb_shop", "buy_fire", {}, "")
ctx.onPlayerBoughtShopItem("p1", "bb_shop", "use_fire", {}, "")
assert(prof().cond === 5 && (prof().inv.fire || 0) === 0, "絶好調ドリンクで調子が絶好調に")
G("Profile.save('p1'); Profile.load('p1')")
assert(G("Profile.get('p1').eq.bat") === "bat_moon" && G("Profile.hasSkill('p1','avg')") && G("Profile.get('p1').gear.length") === 3, "道具・特殊能力がDBに保存・復元される")

// ---------------- 本格試合（チーム戦） ----------------
players.p3 = { pos: [0, 21, 0], name: "Saburo", dbId: "db_3", look: [0, 0, 0] }
ctx.onPlayerJoin("p3")
tick(20)
ctx.onPlayerBoughtShopItem("p2", "bb_opt", "opt_pos", {}, "投手")
ctx.onPlayerBoughtShopItem("p3", "bb_opt", "opt_fmode", {}, "B: 自分で走って捕球＆送球")
ctx.onPlayerBoughtShopItem("p1", "bb_opt", "opt_pos", {}, "遊撃手")
assert(G("Profile.get('p2').pos") === "P" && G("Profile.get('p3').fmode") === "B", "オプションで希望ポジション・守備モードを設定")
const redPad = pads.find((p) => p.id === "red")
const bluePad = pads.find((p) => p.id === "blue")
players.p1.pos = [redPad.x + 2, gt0, redPad.z + 1]
tick(30)
assert(G("Match.state()") === "countdown" && G("Match.teamOf('p1')") === "red", "赤チームエリア（赤い羊毛）に入ると開始カウントダウン")
players.p2.pos = [bluePad.x - 1, gt0, bluePad.z]
tick(30)
ctx.playerCommand("p3", "/team red")
assert(G("Match.teamOf('p2')") === "blue" && G("Match.teamOf('p3')") === "red", "青エリア / /team でもエントリー")
for (let i = 0; i < 400 && G("Match.state()") === "countdown"; i++) tick()
assert(G("Match.state()") === "playing", "カウントダウン終了で自動的に試合開始")
const dbg = () => G("Match._debug()")
let D = dbg()
assert(D.teams.red.members.length === 9 && D.teams.blue.members.length === 9, "両チーム9人（足りない枠はNPCで補充）")
const redLU = D.teams.red.lineup.map((m) => m.pid)
assert(redLU.length === 4 && redLU[0] === "p1" && redLU[1] === "p3" && redLU[2] === null, "打順はプレイヤーから → 補充NPCで最低4人（赤: " + redLU.join(",") + "）")
assert(D.teams.blue.members.find((m) => m.pid === "p2").pos === "P" && D.teams.red.members.find((m) => m.pid === "p1").pos === "SS", "希望ポジション（p2=投手, p1=遊撃手）")
assert(G("Pitching.human()") === "p2", "守備側の投手希望プレイヤーがマウンドへ")
const nRand = new Set(D.teams.blue.members.filter((m) => !m.pid).map((m) => m.skill)).size
assert(nRand >= 2, "2人以上の試合では補充NPCの強さがランダム（" + nRand + "種類）")

const kindsM = {}
G("(function(){ const o = Match.onBattedResult; Match.onBattedResult = function(s, r){ __recM(s, r); return o(s, r) } })()")
ctx.__recM = (s, r) => (kindsM[r.kind] = (kindsM[r.kind] || 0) + 1)
const seenBatters = new Set()
let triedMini = false,
	miniStarted = false,
	p3Left = false,
	stealTried = false,
	stealOk = false,
	fineClicks = 0,
	chasePlays = 0,
	maxInning = 1,
	staminaMin = 1,
	sawNpcBatter = false,
	sawTired = false
const coinP1 = prof().coin
const gamesP1 = G("Profile.stats('p1').games")
const playSeen = { n: 0, fielder: false, runner: false, baseRunner: false, thrown: false }
function driveMatch(maxTicks, hook) {
	for (let n = 0; n < maxTicks && G("Match.state()") === "playing"; n++) {
		const live = G("Pitching.getLive()")
		const ph = G("Pitching.human()")
		// 人間投手：狙ってクリック
		if (ph && players[ph] && !live && n % 6 === 0 && G("Pitching.isIdle()")) {
			const z = G("Field.zone()")
			players[ph].look = [z.cx + (Math.random() - 0.5) * 0.4, z.cy + (Math.random() - 0.5) * 0.4, z.z]
			ctx.onPlayerClick(ph, false)
		}
		if (live) {
			if (live.batterId === null) sawNpcBatter = true
			if (live.def.tired) sawTired = true
			// 人間打者：だいたい合わせてスイング
			const b = live.batterId
			if (b && players[b] && !live.swung) {
				const a = live.traj.arrive
				players[b].look = [a[0] + (Math.random() - 0.5) * 0.25, a[1] + (Math.random() - 0.5) * 0.2, a[2]]
				if (!live._plan) live._plan = Math.random() < 0.8 ? 1 : 0
				if (live._plan && clock >= live.arriveAt + G("Batting.latencyComp('" + b + "')") - 25 + (Math.random() - 0.5) * 60) ctx.onPlayerClick(b, Math.random() < 0.3)
			}
		}
		D = dbg()
		if (D.cur) seenBatters.add(D.cur.pid || "npc")
		if (D.inning > maxInning) maxInning = D.inning
		if (D.teams) {
			const pm = D.teams[D.top ? "blue" : "red"].members.find((m) => m.pos === "P")
			staminaMin = Math.min(staminaMin, pm.stamina / G("Profile.eff('stamina', " + (pm.pid ? G("Profile.abil('" + pm.pid + "','stamina')") : [0, 1, 3, 5, 7][pm.skill]) + ")"))
		}
		// 守備モードA：ファインプレーチャンスでクリック
		if (D.pending && D.pending.type === "fine" && Math.random() < 0.5) {
			fineClicks++
			ctx.onPlayerClick(D.pending.pid, false)
		}
		// 守備モードB：打球へ走る → ゴロなら送球
		if (D.pending && D.pending.type === "chase" && !D.pending.fielded) {
			const ab = G("Batting.activeBall()")
			const pid = D.pending.pids[0]
			if (ab && players[pid] && Math.random() < 0.6) {
				players[pid].pos = [ab.rec.pos[0] + 0.5, gt0, ab.rec.pos[2]]
				chasePlays++
			}
		}
		if (D.pending && D.pending.throwBy && players[D.pending.throwBy]) ctx.onPlayerClick(D.pending.throwBy, false)
		// 走者：盗塁を選ぶ
		if (!stealTried && clientOpts["p1.customButtons"] && JSON.stringify(clientOpts["p1.customButtons"]).includes('"steal"')) {
			stealTried = true
			ctx.onPlayerPressedButton("p1", "steal")
			stealOk = G("Match.hudLines('p1')").some((l) => String(l.str).includes("盗塁"))
		}
		// 打った後のプレー：野手・走者が動いているか
		const pa = G("Play.active()")
		if (pa) {
			playSeen.n++
			for (const f of pa.fielders) if (Math.hypot(f.p[0] - f.home[0], f.p[2] - f.home[2]) > 3) playSeen.fielder = true
			for (const r of pa.runners) {
				if (r.prog > r.start + 0.3) playSeen.runner = true
				if (!r.batter && r.prog > r.start + 0.3) playSeen.baseRunner = true
			}
			if (pa.ball.state === "thrown") playSeen.thrown = true
			if (pa.ball.thr && pa.ball.thr.toF) playSeen.relay = true
			if (pa.runners.some((r) => r.overrun)) playSeen.overrun = true
		}
		if (hook && hook(n) === true) break
		tick()
	}
}
let benchTested = false,
	benchKept = false,
	benchMenu = false,
	benchMini = false
driveMatch(60000, function () {
	// ベンチ待機中はダグアウトから出られない／Code Block でミニゲームへ
	if (!benchTested && players.p3 && G("Match.inBench('p3')")) {
		benchTested = true
		players.p3.pos = [players.p3.pos[0] + 40, players.p3.pos[1] + 3, players.p3.pos[2] + 40]
		for (let i = 0; i < 12; i++) tick()
		const sd = G("Match._debug()").top ? 1 : -1
		benchKept = G("Field.inDugout(" + sd + ", " + JSON.stringify(players.p3.pos) + ")")
		players.p3.target = G("Field.codeBlockPos(" + sd + ")")
		ctx.onPlayerClick("p3", false)
		delete players.p3.target
		benchMenu = Object.keys(shopItems).some((k) => k.startsWith("p3|bb_bench|bm_target"))
		ctx.onPlayerBoughtShopItem("p3", "bb_bench", "bm_target", {}, "")
		benchMini = !!G("Minigames.activeOf('p3')")
		return
	}
	// 打順待ち（攻撃中・打席でも塁上でもない）ならミニゲームで遊べる
	if (!triedMini && D.top && D.cur && D.cur.pid === "p1" && players.p3) {
		triedMini = true
		ctx.playerCommand("p3", "/mini 1")
		miniStarted = !!G("Minigames.activeOf('p3')")
	}
	// 3回に p3 が切断 → NPC が引き継ぐ
	if (!p3Left && D.inning >= 3 && players.p3 && !D.pending) {
		p3Left = true
		ctx.onPlayerLeave("p3")
		delete players.p3
		const m3 = dbg().teams.red.members.find((m) => m.nja && m.nja.indexOf("Saburo") === 0)
		assert(m3 && m3.pid === null && dbg().teams.red.lineup.indexOf(m3) !== -1 || (m3 && m3.pid === null), "切断したプレイヤーのポジション・打順を NPC が引き継ぐ（" + (m3 ? m3.nja + " / " + m3.pos : "?") + "）")
	}
})
assert(benchTested && benchKept, "攻撃中のベンチ待機はダグアウトの外に出ると戻される")
assert(benchMenu && benchMini, "ベンチの Code Block をクリック → ミニゲーム選択 → 開始")
assert(miniStarted, "打順待ちの間はミニゲームで遊べる")
assert(seenBatters.has("p3"), "打順が回るとミニゲームから打席へ呼ばれる")
assert(G("Match.state()") === "idle", "試合が最後まで進んで終了（最終 " + maxInning + "回）")
assert(maxInning <= 7, "最大7回まで")
assert(p3Left, "途中切断のテストを実施")
assert(sawNpcBatter, "NPC 打者が打席に立つ（補充NPC）")
console.log("  試合の打球結果: " + JSON.stringify(kindsM) + "  ファインプレークリック " + fineClicks + " / 捕球チャレンジ " + chasePlays + " / 盗塁選択 " + stealTried + " / 最小スタミナ " + staminaMin.toFixed(2))
assert(Object.keys(kindsM).length >= 3, "試合で打球結果がバラける")
assert(playSeen.fielder && playSeen.thrown, "打ったら野手が打球を追い、捕って送球する（" + JSON.stringify(playSeen) + "）")
assert(playSeen.runner && playSeen.baseRunner, "打者走者・塁上の走者が自分で走る")
assert(staminaMin < 0.9, "投手のスタミナが減る（最小 " + Math.round(staminaMin * 100) + "%）")
assert(!stealTried || stealOk, "走者は [G] で盗塁を選べる")
const lastScore = G("Field.getOrigin()") && G("Profile.stats('p1')")
assert(prof().coin > coinP1 && lastScore.games === gamesP1 + 1, "試合後に勝敗・成績に応じた報酬（コイン +" + (prof().coin - coinP1) + "、通算 " + lastScore.w + "勝" + lastScore.l + "敗" + lastScore.d + "分）")
tick(80)
assert(G("Balls.count()") === 0 && G("Match.knownMeshIds().length") === 0, "試合後にボール・NPCメッシュは残らない")

// スタミナ切れ：球速・変化量・制球が明確に低下
const tiredCheck = G(`(function(){
	const d = Pitches.get("slider")
	const a = Pitches.adjust(d, -14, 0.55)
	return [d.speed, a.speed, d.h, a.h]
})()`)
assert(tiredCheck[1] < tiredCheck[0] - 10 && tiredCheck[3] < tiredCheck[2] * 0.6, "スタミナ切れで球速 " + tiredCheck[0] + "→" + tiredCheck[1] + "km/h・変化量 " + tiredCheck[2] + "→" + tiredCheck[3].toFixed(2))

// ---------------- 1人プレイ：NPC難易度・コールド・タイブレーク・引き分け ----------------
function soloStart() {
	ctx.playerCommand("p1", "/team red")
	for (let i = 0; i < 400 && G("Match.state()") !== "playing"; i++) tick()
	tick(5)
}
ctx.onPlayerBoughtShopItem("p1", "bb_opt", "opt_npc", {}, "最強")
soloStart()
D = dbg()
assert(D.teams.blue.members.every((m) => m.skill === 4) && D.teams.red.members.filter((m) => !m.pid).every((m) => m.skill === 4), "1人プレイ時は NPC 難易度（最強）が全NPCに反映")
const w0 = G("Profile.stats('p1').w")
G("Match._set({ inning: 3, top: false, score: { red: 12, blue: 1 } })")
G("Match._endHalf()")
tick(60)
assert(G("Match.state()") === "idle" && G("Profile.stats('p1').w") === w0 + 1, "3回終了 10点差以上でコールド勝ち")
soloStart()
G("Match._set({ inning: 2, top: false, score: { red: 12, blue: 0 } })")
G("Match._endHalf()")
tick(80)
assert(G("Match.state()") === "playing", "2回終了時点ではコールドにならない")
G("Match._set({ inning: 5, top: false, score: { red: 3, blue: 3 } })")
G("Match._endHalf()")
tick(80)
D = dbg()
assert(D.inning === 6 && D.top && !!D.bases[0] && !!D.bases[1] && !D.bases[2] && D.outs === 0, "5回同点 → 6回タイブレーク（無死一・二塁）")
// 盗塁：走者は「する / しない」を選ぶだけ
const findNpcTop = function () {
	return !!(D.cur && D.cur.pid === null && D.top && !G("Pitching.getLive()") && !G("Play.active()"))
}
driveMatch(3000, findNpcTop)
// プレーに時間がかかるようになったので、見つかる前に試合が終わっていたらもう一度始める
for (let k = 0; k < 3 && G("Match.state()") !== "playing"; k++) {
	soloStart()
	driveMatch(3000, findNpcTop)
}
const p1m = dbg().teams.red.members.find((m) => m.pid === "p1")
G("Match._set({ bases: [null, null, null] })")
dbg().bases[0] = { m: p1m }
ctx.onPlayerPressedButton("p1", "steal")
G("(function(){ Batting.__npcSwing = Batting.npcSwing; Batting.npcSwing = function(){} })()") // この確認中は NPC 打者は振らない
let stealLive = null
const sbBefore = dbg().mstats.p1.sb
const outsBefore = dbg().outs
// ファウルなら走者は戻ってやり直し（盗塁の意思は次の投球へ持ち越し）
for (let tries = 0; tries < 6; tries++) {
	stealLive = null
	for (let i = 0; i < 400 && !(stealLive = G("Pitching.getLive()")); i++) tick()
	if (tries === 0) assert(stealLive && stealLive.steals && stealLive.steals.indexOf(0) !== -1, "[G] 盗塁する → 次の投球でスタート")
	for (let i = 0; i < 200 && (G("Pitching.getLive()") === stealLive || G("Batting.hasActiveBall()")); i++) tick()
	tick(5)
	D = dbg()
	if (!D.bases[0] || D.bases[0].m !== p1m || D.outs !== outsBefore || D.mstats.p1.sb !== sbBefore) break
}
G("(function(){ Batting.npcSwing = Batting.__npcSwing })()")
assert(D.mstats.p1.sb - sbBefore + (D.outs - outsBefore >= 1 || (D.outs === 0 && outsBefore === 2) ? 1 : 0) === 1, "盗塁の判定（成功 " + (D.mstats.p1.sb - sbBefore) + " / 失敗 " + (D.mstats.p1.sb === sbBefore ? 1 : 0) + "）")
const d0 = G("Profile.stats('p1').d")
G("Match._set({ inning: 7, top: false, score: { red: 5, blue: 5 } })")
G("Match._endHalf()")
tick(60)
assert(G("Match.state()") === "idle" && G("Profile.stats('p1').d") === d0 + 1, "7回終了で同点なら引き分け")
soloStart()
G("Match._set({ inning: 5, top: true, score: { red: 1, blue: 4 } })")
G("Match._endHalf()")
tick(60)
assert(G("Match.state()") === "idle", "5回表終了で後攻リードなら裏は行わず試合終了")
// 同じチームに投手希望が2人 → スタミナ低下で自動交代
ctx.onPlayerBoughtShopItem("p1", "bb_opt", "opt_pos", {}, "投手")
ctx.playerCommand("p1", "/team red")
ctx.playerCommand("p2", "/team red")
for (let i = 0; i < 400 && G("Match.state()") !== "playing"; i++) tick()
D = dbg()
const firstP = D.teams.red.members.find((m) => m.pos === "P")
const otherP = firstP.pid === "p1" ? "p2" : "p1"
assert(firstP.pid && D.teams.red.members.find((m) => m.pid === otherP).pos !== "P", "投手希望2人：1人が投手、もう1人は野手")
G("Match._set({ outs: 0 })")
G("Match._endHalf()") // 表を終わらせて赤が守備へ
tick(80)
assert(G("Pitching.human()") === firstP.pid, "赤の守備：投手希望プレイヤーがマウンドへ")
firstP.stamina = 3
driveMatch(4000, function () {
	if (G("Pitching.human()") === otherP) return true
})
assert(G("Pitching.human()") === otherP && dbg().teams.red.members.find((m) => m.pid === otherP).pos === "P", "スタミナ低下で投手希望の別プレイヤーへ自動交代")
ctx.playerCommand("p1", "/leave")
ctx.playerCommand("p2", "/leave")
tick(40)
assert(G("Match.state()") === "idle", "全員抜けると試合終了")
ctx.playerCommand("p1", "/team red")
tick(5)
ctx.playerCommand("p1", "/leave")
tick(5)
assert(G("Match.state()") === "idle" && G("UI.role('p1')") === "none", "エントリー取り消し（全員抜けるとカウントダウン中止）")
ctx.playerCommand("p2", "/lobby")
tick(80)

// ---------------- 7種類のミニゲーム ----------------
function playMini(id) {
	const pid = "p1"
	ctx.playerCommand(pid, "/mini " + id)
	tick(2)
	let s = G("Minigames.activeOf('p1')")
	if (!s) return bad("ミニゲーム " + id + " が開始できない")
	for (let step = 0; step < 6000 && G("Minigames.activeOf('p1')"); step++) {
		s = G("Minigames.activeOf('p1')")
		const d = s.data
		if (s.lane && !s.inFlight && clock >= (s.nextAt || 0) && s.state !== "done") {
			let tgt = [s.lane.zone.cx, s.lane.zone.cy, s.lane.plateZ]
			if (id === "target") {
				const alive = d.panels.filter((p) => p.alive)
				if (alive.length) tgt = [alive[0].cx, alive[0].cy, s.lane.plateZ]
			}
			if (id === "bullpen" && d.target) tgt = d.target
			players.p1.look = tgt
			tick()
			ctx.onPlayerClick(pid, false)
		} else if (s.g.field) {
			const live = G("Pitching.getLive()")
			if (live && !live.swung) {
				const a = live.traj.arrive
				players.p1.look = [a[0], a[1], a[2]]
				if (clock >= live.arriveAt + G("Batting.latencyComp('p1')") - 25) ctx.onPlayerClick(pid, Math.random() < 0.3)
			}
		} else if (id === "knock") {
			if (d.phase === "ball" && d.rec) players.p1.pos = [d.rec.pos[0], gt0, d.rec.pos[2]]
			if (d.phase === "throw" && clock - d.catchAt > 300) {
				players.p1.look = G("(function(){ const h = Field.home(); return [h[0] - 30, h[1] + 2, h[2] - 70 - 25 + 22] })()")
				ctx.onPlayerClick(pid, false)
			}
		} else if (id === "steal") {
			// リードを 2.8m 取ってから、モーションを見て走る
			if (d.phase === "lead" && !d.ledOff) {
				const b0 = G("(function(){ const s = Minigames.activeOf('p1'); const h = Field.home(); return s.data.base === 1 ? [h[0] + 38, h[2] - 120] : [h[0] + 38, h[2] - 92.57] })()")
				players.p1.pos = d.base === 1 ? [b0[0], gt0 + 1, b0[1] + 2.8] : [b0[0] - 2.8, gt0 + 1, b0[1]]
				G("Minigames.activeOf('p1').data.ledOff = true")
			}
			if (d.phase !== "lead") G("Minigames.activeOf('p1').data.ledOff = false")
			if (d.phase === "run" && clock - d.motionAt > 250) {
				const nb = G("(function(){ const s = Minigames.activeOf('p1'); const n = s.data.base === 3 ? 1 : s.data.base + 1; const b = n === 2 ? [38, -70 - 22.57] : [10.57, -70 - 22.57]; const h = Field.home(); return [h[0] + b[0], h[1] + 1, h[2] + b[1]] })()")
				const p = players.p1.pos
				const dx = nb[0] - p[0], dz = nb[2] - p[2], L2 = Math.hypot(dx, dz)
				const stepLen = Math.min(L2, 9.1 * 0.05)
				players.p1.pos = [p[0] + (dx / L2) * stepLen, p[1], p[2] + (dz / L2) * stepLen]
			}
		}
		tick()
	}
	const hs = G("Profile.get('p1').hs")[id] || 0
	return hs
}
const coins0 = prof().coin
const scores = {}
for (const g of G("Minigames.list()")) scores[g.id] = playMini(g.id)
console.log("  ミニゲームのスコア: " + JSON.stringify(scores))
for (const id in scores) if (!(scores[id] > 0)) bad("ミニゲーム " + id + " でスコアが出ない")
assert(Object.keys(scores).length === 7, "7種類のミニゲームを最後までプレイ（コイン +" + (prof().coin - coins0) + "）")
assert(G("Profile.get('p1').cond") >= 1, "調子: " + G("Profile.condName('p1')"))
assert(G("Minigames.hiscore('hrderby')") !== null, "ロビー全体のハイスコアを記録")
tick(100)
assert(G("Balls.count()") === 0, "ミニゲーム後もボールは残らない")

// 退出
if (players.p3) ctx.onPlayerLeave("p3")
ctx.onPlayerLeave("p2")
ctx.onPlayerLeave("p1")
tick(100)
assert(G("Balls.count()") === 0, "退出後もボールは残らない")
const bs = G("Balls.stats()")
assert(bs.created === bs.deleted, "生成 " + bs.created + " 個 = 消去 " + bs.deleted + " 個（取りこぼし0）")
assert(playerDb["p1bb_profile_v1"] !== undefined, "プロフィールをプレイヤーDBに保存")

// ---------------- エラー・名前チェック ----------------
const errorsLogged = logs.filter((l) => l.indexOf("[BloxdBaseball]") !== -1)
if (errorsLogged.length) errorsLogged.forEach((l) => bad("実行時エラー: " + l))
if (problems.length) {
	console.error("✖ 問題が見つかりました:")
	problems.forEach((p) => console.error("  - " + p))
	process.exit(1)
}
console.log("✔ 実行時エラーなし・使用したブロック/アイテム/サウンド/パーティクル名はすべて公式リストに存在")
console.log("  api 呼び出し上位: " + Object.entries(callCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map((e) => e[0] + "×" + e[1]).join(", "))
console.log("スモークテスト完了 🎉")
