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
	setTargetedPlayerSettingForEveryone: () => {},
	setOtherEntitySetting: () => {},
	isBlockInLoadedChunk: () => true,
	isNearInterrupt: () => false,
	setBlock: (x, y, z, b) => {
		checkBlock(b)
		blocksSet++
	},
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
const fieldMeshes = Object.keys(entities).length
assert(fieldMeshes >= 16, "フィールドのメッシュ数 " + fieldMeshes)

// 打席へ
ctx.playerCommand("p1", "/bat")
assert(G("Game.batter()") === "p1", "/bat で打席に入る")
const zone = G("Field.zone()")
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
for (let pitch = 0; pitch < 60; pitch++) {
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
assert(hitRate > 0.2 && hitRate < 0.7, "インプレー打球の安打率が適度（" + hitRate.toFixed(2) + "）")
assert(Object.keys(kinds).length >= 3, "打球結果がバラける（" + Object.keys(kinds).join("/") + "）")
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
assert(pads.length === 12, "ロビーのパッド 12個（赤/青/観戦/メニュー/言語 + ミニゲーム7）")
const sp = pads.find((p) => p.id === "stands")
players.p1.pos = [sp.x, gt0, sp.z]
tick(30)
assert(players.p1.pos[1] > gt0 + 3, "観戦パッドに乗ると内野スタンドへ移動（高さ +" + (players.p1.pos[1] - gt0) + "）")
ctx.playerCommand("p1", "/lang")
assert(G("BB_lang('p1')") === "en", "/lang で English に切替")
const hud = JSON.stringify(clientOpts["p1.RightInfoText"])
assert(hud.includes("Condition") && !hud.includes("調子"), "HUD が英語表示になる")
ctx.playerCommand("p1", "/lang")

// ---------------- チーム戦 ----------------
players.p3 = { pos: [0, 21, 0], name: "Saburo", dbId: "db_3", look: [0, 0, 0] }
ctx.onPlayerJoin("p3")
tick(20)
ctx.playerCommand("p1", "/team red")
ctx.playerCommand("p3", "/team red")
ctx.playerCommand("p2", "/team blue")
tick(40)
assert(G("Game.matchActive()") && G("Game.batter()") === "p1", "赤チームの1番打者が打席へ")
const od = G("Field.onDeck(1)")
assert(Math.hypot(players.p3.pos[0] - od[0], players.p3.pos[2] - od[2]) < 0.5, "次の打者はネクストバッターズサークルで待機")
const battersSeen = new Set()
for (let n = 0; n < 80; n++) {
	let live = null
	for (let i = 0; i < 200 && !(live = G("Pitching.getLive()")); i++) tick()
	if (!live) break
	const b = live.batterId
	battersSeen.add(b)
	const a = live.traj.arrive
	players[b].look = n % 2 === 0 ? [a[0], a[1], a[2]] : [a[0] + 3, a[1] + 3, a[2]]
	while (clock < live.arriveAt + G("Batting.latencyComp('" + b + "')") - 25) tick()
	ctx.onPlayerClick(b, false)
	for (let i = 0; i < 200 && (G("Pitching.getLive()") || G("Batting.hasActiveBall()")); i++) tick()
	if (battersSeen.has("p2") && G("Game.getCount()").score.red > 0) break
}
const sc = G("Game.getCount()").score
assert(sc.red > 0, "得点が入る（赤 " + sc.red + " - " + sc.blue + " 青）")
assert(battersSeen.has("p3") && battersSeen.has("p2"), "打順が回り、3アウトで攻守交代（打者: " + [...battersSeen].join(",") + "）")
for (const pid of ["p1", "p2", "p3"]) ctx.playerCommand(pid, "/lobby")
tick(80)
assert(!G("Game.matchActive()") && G("Balls.count()") === 0, "全員抜けると試合終了・ボールも残らない")

// ---------------- 7種類のミニゲーム ----------------
function playMini(id) {
	const pid = "p1"
	ctx.onPlayerBoughtShopItem(pid, "bb_menu", "mg_" + id, {}, "")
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
ctx.onPlayerLeave("p3")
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
