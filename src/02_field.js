// =====================================================================
// 02_field.js — 球場の自動生成 ＆ 3Dストライクゾーン枠
//  - ブロック設置はチャンク(32^3)単位のキューに分割し、ロード済みチャンクから
//    tick ごとに少しずつ処理する（未ロードチャンクは後でリトライ）。
//  - 同じチャンク内の設置順は保証（地面→ライン→ベース…の上書き順が崩れない）。
// =====================================================================

const Field = (function () {
	const F = CFG.FIELD
	const B = F.BLOCKS
	const CH = 32

	let origin = null // [ox, oy, oz] ホームベース位置の「地面ブロック」
	let state = "none" // none | building | built
	let plan = []
	let planIdx = 0
	let chunkQ = {} // "cx,cy,cz" -> ops[]
	let opsTotal = 0
	let opsDone = 0
	let lastAnnounce = 0
	let meshIds = []
	let meshesReady = false
	let npcId = null
	let lampCache = ""
	let originWaitStarted = false

	// ---------------- 幾何 ----------------
	function gt() {
		return origin[1] + 1 // 地面の上面 y
	}
	function hx() {
		return origin[0] + 0.5
	}
	function hz() {
		return origin[2] + 0.5
	}
	function home() {
		return [hx(), gt(), hz()]
	}
	function zone() {
		const Z = CFG.ZONE
		return {
			cx: hx(),
			z: hz(),
			halfW: Z.WIDTH / 2,
			left: hx() - Z.WIDTH / 2,
			right: hx() + Z.WIDTH / 2,
			bottom: gt() + Z.BOTTOM,
			top: gt() + Z.TOP,
			cy: gt() + (Z.BOTTOM + Z.TOP) / 2,
			halfH: (Z.TOP - Z.BOTTOM) / 2,
		}
	}
	function moundTop() {
		return [hx(), gt() + F.MOUND_HEIGHT, hz() + F.MOUND_DIST]
	}
	// hand: +1 = 右投げ, -1 = 左投げ。右投手は捕手から見て左(+X)側から投げる。
	function releasePoint(hand) {
		const m = moundTop()
		return [m[0] + hand * CFG.PITCH.RELEASE_SIDE, m[1] + CFG.PITCH.RELEASE_HEIGHT, m[2] - CFG.PITCH.RELEASE_FORWARD]
	}
	function fenceDist(thDeg) {
		const a = Math.abs(thDeg)
		if (a > 45) return F.FENCE_LINE
		return F.FENCE_LINE + (F.FENCE_CENTER - F.FENCE_LINE) * Math.cos(U.deg2rad(2 * thDeg))
	}
	function fenceTopY() {
		return gt() + F.FENCE_H
	}
	// ホーム中心からの水平距離と角度（センター=0°, レフト側が +）
	function polarOf(pos) {
		const dx = pos[0] - hx()
		const dz = pos[2] - hz()
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	function batterStand() {
		const back = Math.round(CFG.BAT.EYE_BACK)
		const y = CFG.BAT.STAND_ON_BLOCK ? gt() + 1 : gt()
		return [hx(), y, hz() - back]
	}
	function pitcherStand() {
		const m = moundTop()
		return [m[0], m[1], m[2] + 0.3]
	}
	function lobbySpot() {
		return [hx() + 7, gt(), hz() - 7]
	}
	function bbox() {
		const o = origin
		return {
			min: [o[0] - 72, o[1] - 2, o[2] - F.BEHIND_HOME - 2],
			max: [o[0] + 72, o[1] + F.POLE_H + 30, o[2] + F.FENCE_CENTER + F.SCOREBOARD_BACK + 3],
		}
	}

	// ---------------- 敷地の分類 ----------------
	function polarXZ(dx, dz) {
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	function inGround(dx, dz) {
		if (dz >= -F.BEHIND_HOME && dz <= 2 && Math.abs(dx) <= F.BACKSTOP_HALF_W + 5) return true
		const p = polarXZ(dx, dz)
		const a = Math.abs(p.th)
		if (a <= 45) return p.r <= fenceDist(p.th) + 0.6
		if (a - 45 <= 90) {
			const d = U.deg2rad(a - 45)
			const along = p.r * Math.cos(d)
			const perp = p.r * Math.sin(d)
			if (along >= -2 && along <= F.FENCE_LINE + 1 && perp <= F.FOUL_W) return true
		}
		return false
	}
	function infieldDirt(dx, dz) {
		const rm = Math.sqrt(dx * dx + (dz - F.MOUND_DIST) * (dz - F.MOUND_DIST))
		if (rm <= F.MOUND_R + 0.6) return true
		const p = polarXZ(dx, dz)
		if (p.r <= F.HOME_CIRCLE_R) return true
		const a = Math.abs(p.th)
		// 本塁→一塁/三塁のベースライン
		const d = U.deg2rad(a - 45)
		const along = p.r * Math.cos(d)
		const perp = Math.abs(p.r * Math.sin(d))
		if (along >= 0 && along <= F.BASE_DIST + 2.5 && perp <= F.BASE_PATH_W * 0.6) return true
		if (a > 47) return false
		if (rm > F.INFIELD_R) return false
		const D = F.BASE_DIST / Math.SQRT2
		if (Math.abs(dx) + Math.abs(dz - D) <= D - F.BASE_PATH_W) return false // 内野の芝
		return true
	}
	function groundBlock(dx, dz) {
		if (!inGround(dx, dz)) return null
		if (infieldDirt(dx, dz)) return B.DIRT
		const p = polarXZ(dx, dz)
		if (Math.abs(p.th) <= 45 && p.r >= fenceDist(p.th) - F.WARNING_TRACK) return B.TRACK
		return B.GRASS
	}

	// ---------------- 設置キュー ----------------
	function key(cx, cy, cz) {
		return cx + "," + cy + "," + cz
	}
	function pushOp(op) {
		const k = key(Math.floor(op.a[0] / CH), Math.floor(op.a[1] / CH), Math.floor(op.a[2] / CH))
		if (!chunkQ[k]) chunkQ[k] = []
		chunkQ[k].push(op)
		opsTotal++
	}
	// ワールド座標の直方体（両端含む）をチャンク境界で分割して積む
	function rect(x1, y1, z1, x2, y2, z2, block) {
		const ax = Math.min(x1, x2),
			bx = Math.max(x1, x2)
		const ay = Math.min(y1, y2),
			by = Math.max(y1, y2)
		const az = Math.min(z1, z2),
			bz = Math.max(z1, z2)
		for (let cx = Math.floor(ax / CH); cx <= Math.floor(bx / CH); cx++) {
			const sx = Math.max(ax, cx * CH),
				ex = Math.min(bx, cx * CH + CH - 1)
			for (let cy = Math.floor(ay / CH); cy <= Math.floor(by / CH); cy++) {
				const sy = Math.max(ay, cy * CH),
					ey = Math.min(by, cy * CH + CH - 1)
				for (let cz = Math.floor(az / CH); cz <= Math.floor(bz / CH); cz++) {
					const sz = Math.max(az, cz * CH),
						ez = Math.min(bz, cz * CH + CH - 1)
					pushOp({ a: [sx, sy, sz], b: [ex, ey, ez], block: block })
				}
			}
		}
	}
	function block1(x, y, z, block) {
		rect(x, y, z, x, y, z, block)
	}

	// ---------------- 生成プラン（重い計算も tick に分割） ----------------
	function buildPlan() {
		const o = origin
		const steps = []
		const XMAX = 70
		const ZMIN = -F.BEHIND_HOME
		const ZMAX = Math.ceil(F.FENCE_CENTER + 2)

		// 1) 地面 + 上空の掃除（列ごとにランレングスで矩形化）
		for (let x0 = -XMAX; x0 <= XMAX; x0 += 10) {
			steps.push(
				(function (xs) {
					return function () {
						for (let dx = xs; dx < xs + 10 && dx <= XMAX; dx++) {
							let runStart = null
							let runBlock = null
							let clearStart = null
							for (let dz = ZMIN; dz <= ZMAX + 1; dz++) {
								const b = dz <= ZMAX ? groundBlock(dx, dz) : null
								if (b !== null && clearStart === null) clearStart = dz
								if (b === null && clearStart !== null) {
									rect(o[0] + dx, o[1] + 1, o[2] + clearStart, o[0] + dx, o[1] + F.CLEAR_HEIGHT, o[2] + dz - 1, "Air")
									clearStart = null
								}
								if (b !== runBlock) {
									if (runBlock !== null) rect(o[0] + dx, o[1], o[2] + runStart, o[0] + dx, o[1], o[2] + dz - 1, runBlock)
									runBlock = b
									runStart = dz
								}
							}
						}
					}
				})(x0),
			)
		}

		// 2) ファウルライン（ホーム→ポール）
		steps.push(function () {
			const seen = {}
			const L = fenceDist(45) + 0.5
			for (let s = -1; s <= 1; s += 2) {
				for (let t = 0.8; t <= L; t += 0.5) {
					const dx = Math.round(s * t * Math.SQRT1_2)
					const dz = Math.round(t * Math.SQRT1_2)
					const k = dx + "," + dz
					if (seen[k]) continue
					seen[k] = true
					block1(o[0] + dx, o[1], o[2] + dz, B.LINE)
				}
			}
		})

		// 3) ベース、バッターボックス、ネクストバッターズサークル
		steps.push(function () {
			const D = Math.round(F.BASE_DIST / Math.SQRT2)
			const bases = [
				[-D, D],
				[0, 2 * D],
				[D, D],
			]
			for (let i = 0; i < bases.length; i++) {
				block1(o[0] + bases[i][0], o[1], o[2] + bases[i][1], B.BASE)
				block1(o[0] + bases[i][0], o[1] + 1, o[2] + bases[i][1], "White Concrete Slab")
			}
			// バッターボックス（右打席=+X側, 左打席=-X側）の白線
			const boxes = [
				[2, 4],
				[-4, -2],
			]
			for (let i = 0; i < boxes.length; i++) {
				const x1 = o[0] + boxes[i][0],
					x2 = o[0] + boxes[i][1]
				rect(x1, o[1], o[2] - 2, x2, o[1], o[2] - 2, B.LINE)
				rect(x1, o[1], o[2] + 2, x2, o[1], o[2] + 2, B.LINE)
				rect(x1, o[1], o[2] - 2, x1, o[1], o[2] + 2, B.LINE)
				rect(x2, o[1], o[2] - 2, x2, o[1], o[2] + 2, B.LINE)
			}
			// ネクストバッターズサークル（一塁側・三塁側）
			for (let s = -1; s <= 1; s += 2) {
				const cx = s * 12,
					cz = -5
				for (let dx = -3; dx <= 3; dx++) {
					for (let dz = -3; dz <= 3; dz++) {
						const r = Math.sqrt(dx * dx + dz * dz)
						if (r <= 2.6) block1(o[0] + cx + dx, o[1], o[2] + cz + dz, r >= 1.8 ? B.LINE : B.DIRT)
					}
				}
			}
		})

		// 4) マウンド（半ブロック盛り）
		steps.push(function () {
			const R = F.MOUND_R
			for (let dx = -R; dx <= R; dx++) {
				for (let dz = -R; dz <= R; dz++) {
					if (Math.sqrt(dx * dx + dz * dz) <= R + 0.2) block1(o[0] + dx, o[1] + 1, o[2] + F.MOUND_DIST + dz, B.MOUND)
				}
			}
		})

		// 5) 外野フェンス（上端の黄色がホームランライン）＋ポール
		steps.push(function () {
			const seen = {}
			let prev = null
			function col(dx, dz) {
				const k = dx + "," + dz
				if (seen[k]) return
				seen[k] = true
				rect(o[0] + dx, o[1] + 1, o[2] + dz, o[0] + dx, o[1] + F.FENCE_H - 1, o[2] + dz, B.FENCE)
				block1(o[0] + dx, o[1] + F.FENCE_H, o[2] + dz, B.FENCE_TOP)
			}
			for (let th = -45; th <= 45.001; th += 0.25) {
				const d = fenceDist(th)
				const dx = Math.round(d * Math.sin(U.deg2rad(th)))
				const dz = Math.round(d * Math.cos(U.deg2rad(th)))
				if (prev && prev[0] !== dx && prev[1] !== dz) col(prev[0], dz) // 斜めの隙間を埋める
				col(dx, dz)
				prev = [dx, dz]
			}
			for (let s = -1; s <= 1; s += 2) {
				const dx = Math.round(s * F.FENCE_LINE * Math.SQRT1_2)
				const dz = Math.round(F.FENCE_LINE * Math.SQRT1_2)
				rect(o[0] + dx, o[1] + 1, o[2] + dz, o[0] + dx, o[1] + F.POLE_H, o[2] + dz, B.POLE)
			}
		})

		// 6) バックネット、打者の立ち位置（透明ブロック）
		steps.push(function () {
			const z = o[2] + F.BACKSTOP_Z
			rect(o[0] - F.BACKSTOP_HALF_W, o[1] + 1, z, o[0] + F.BACKSTOP_HALF_W, o[1] + F.BACKSTOP_H, z, B.BACKSTOP)
			if (CFG.BAT.STAND_ON_BLOCK) {
				block1(o[0], o[1] + 1, o[2] - Math.round(CFG.BAT.EYE_BACK), B.BATTER_STAND)
			}
		})

		// 7) スコアボード枠（センター後方）
		steps.push(function () {
			buildScoreboard()
		})

		return steps
	}

	// ---------------- スコアボード ----------------
	const FONT = {
		B: ["110", "101", "110", "101", "110"],
		L: ["100", "100", "100", "100", "111"],
		O: ["111", "101", "101", "101", "111"],
		X: ["101", "101", "010", "101", "101"],
		D: ["110", "101", "101", "101", "110"],
		A: ["010", "101", "111", "101", "101"],
		S: ["111", "100", "111", "001", "111"],
		E: ["111", "100", "110", "100", "111"],
		" ": ["000", "000", "000", "000", "000"],
	}
	const BOARD_W = 65
	const BOARD_H = 31
	function boardZ() {
		return origin[2] + Math.round(F.FENCE_CENTER + F.SCOREBOARD_BACK)
	}
	function boardTopY() {
		return origin[1] + F.SCOREBOARD_BOTTOM + BOARD_H - 1
	}
	// 視点(ホーム)から見た 列c・行r → ワールド座標（ホームから見て左が +X）
	function boardXY(c, r) {
		return [origin[0] + 32 - c, boardTopY() - r]
	}
	function boardRect(c1, r1, c2, r2, block) {
		const p1 = boardXY(c1, r1)
		const p2 = boardXY(c2, r2)
		const z = boardZ()
		rect(p1[0], p1[1], z, p2[0], p2[1], z, block)
	}
	function drawText(text, c0, r0, block) {
		for (let i = 0; i < text.length; i++) {
			const g = FONT[text[i]] || FONT[" "]
			for (let r = 0; r < 5; r++) {
				for (let c = 0; c < 3; c++) {
					if (g[r][c] === "1") boardRect(c0 + i * 4 + c, r0 + r, c0 + i * 4 + c, r0 + r, block)
				}
			}
		}
	}
	const LAMPS = { B: { row: 10, n: 3 }, S: { row: 17, n: 2 }, O: { row: 24, n: 2 } }
	function buildScoreboard() {
		const z = boardZ()
		// 支柱
		for (let s = -1; s <= 1; s += 2) {
			const x = origin[0] + s * 20
			rect(x, origin[1] - 2, z + 1, x + s, origin[1] + F.SCOREBOARD_BOTTOM - 1, z + 2, B.BOARD_POST)
		}
		boardRect(0, 0, BOARD_W - 1, BOARD_H - 1, B.BOARD_FRAME)
		boardRect(1, 1, BOARD_W - 2, BOARD_H - 2, B.BOARD)
		const title = "BLOXD BASEBALL"
		drawText(title, Math.floor((BOARD_W - (title.length * 4 - 1)) / 2), 2, B.BOARD_TEXT)
		const keys = ["B", "S", "O"]
		for (let i = 0; i < keys.length; i++) {
			const L = LAMPS[keys[i]]
			drawText(keys[i], 12, L.row, B.BOARD_TEXT)
			for (let j = 0; j < L.n; j++) boardRect(18 + j * 5, L.row + 1, 20 + j * 5, L.row + 3, B.LAMP_OFF)
		}
	}
	// B/S/O ランプの点灯（カウント変化時のみ）
	function setLamps(b, s, o) {
		if (!origin || state !== "built") return
		const sig = b + "," + s + "," + o
		if (sig === lampCache) return
		const z = boardZ()
		const p = boardXY(18, LAMPS.B.row)
		if (!U.call("isBlockInLoadedChunk", [p[0], p[1], z], false)) return
		lampCache = sig
		const vals = { B: [b, B.LAMP_B], S: [s, B.LAMP_S], O: [o, B.LAMP_O] }
		for (const k in LAMPS) {
			const L = LAMPS[k]
			for (let j = 0; j < L.n; j++) {
				const p1 = boardXY(18 + j * 5, L.row + 1)
				const p2 = boardXY(20 + j * 5, L.row + 3)
				U.call("setBlockRect", [[p1[0], p1[1], z], [p2[0], p2[1], z], j < vals[k][0] ? vals[k][1] : B.LAMP_OFF])
			}
		}
	}

	// ---------------- メッシュ（ゾーン枠・ホームベース・投手板・CPU投手） ----------------
	function mkBox(w, h, d, center, diffuse, emissive, name) {
		const opts = { width: w, height: h, depth: d, diffuseColor: diffuse, meshOffset: [0, 0, 0], hideDist: 160 }
		if (emissive) opts.emissiveColor = emissive
		const id = U.call("attemptCreateMeshEntity", ["Box", opts, name || ""], null)
		if (id === null || id === undefined) return null
		U.call("setPosition", [id, center[0], center[1] + CFG.MESH_Y_OFFSET, center[2]])
		meshIds.push(id)
		return id
	}
	// 軸に沿った細い棒（a→b）
	function bar(a, b, t, diffuse, emissive) {
		const w = Math.max(Math.abs(b[0] - a[0]), t)
		const h = Math.max(Math.abs(b[1] - a[1]), t)
		const d = Math.max(Math.abs(b[2] - a[2]), t)
		return mkBox(w, h, d, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], diffuse, emissive)
	}
	function setupMeshes() {
		deleteMeshes()
		const z = zone()
		const D = CFG.ZONE.DEPTH / 2
		const T = CFG.ZONE.BAR
		const W = [255, 255, 255]
		const xs = [z.left, z.right]
		const ys = [z.bottom, z.top]
		const zs = [z.z - D, z.z + D]
		// 12本の辺
		for (let i = 0; i < 2; i++) {
			for (let j = 0; j < 2; j++) {
				bar([z.left, ys[i], zs[j]], [z.right, ys[i], zs[j]], T, W, W)
				bar([xs[i], z.bottom, zs[j]], [xs[i], z.top, zs[j]], T, W, W)
				bar([xs[i], ys[j], zs[0]], [xs[i], ys[j], zs[1]], T, W, W)
			}
		}
		if (CFG.ZONE.GRID) {
			const g = [150, 150, 150]
			const ge = [70, 70, 70]
			const w3 = CFG.ZONE.WIDTH / 3
			const h3 = (z.top - z.bottom) / 3
			for (let k = 1; k <= 2; k++) {
				bar([z.left + w3 * k, z.bottom, zs[1]], [z.left + w3 * k, z.top, zs[1]], T * 0.6, g, ge)
				bar([z.left, z.bottom + h3 * k, zs[1]], [z.right, z.bottom + h3 * k, zs[1]], T * 0.6, g, ge)
			}
		}
		// ホームベース（五角形 ≒ 長方形 + 45°回転した正方形）
		const g0 = gt()
		mkBox(CFG.ZONE.WIDTH, 0.05, 0.7, [hx(), g0 + 0.03, hz() + 0.25], [245, 245, 245], [120, 120, 120])
		const tip = mkBox(0.99, 0.049, 0.99, [hx(), g0 + 0.03, hz() - 0.1], [245, 245, 245], [120, 120, 120])
		if (tip !== null) U.call("setEntityRotation", [tip, 0, Math.PI / 4, 0])
		// 投手板
		const m = moundTop()
		mkBox(0.8, 0.06, 0.2, [m[0], m[1] + 0.03, m[2]], [245, 245, 245], [120, 120, 120])
		// CPU 投手
		createNpc()
		meshesReady = true
	}
	function createNpc() {
		if (npcId !== null) {
			U.call("deleteEntity", [npcId])
			npcId = null
		}
		const id = U.call("attemptCreateMeshEntity", ["Person", { size: 1, pose: "standing" }, "CPU投手"], null)
		if (id === null || id === undefined) return
		npcId = id
		placeNpc(false)
		U.call("setTargetedPlayerSettingForEveryone", [id, "lockHeadToBody", true, true])
	}
	// aside=true で人間投手のじゃまにならない場所へよける
	function placeNpc(aside) {
		if (npcId === null) return
		const m = moundTop()
		const p = aside ? [m[0] + 6, gt(), m[2] + 2] : [m[0], m[1], m[2] + 0.4]
		U.call("setPosition", [npcId, p[0], p[1], p[2]])
		U.call("setEntityRotation", [npcId, 0, Math.PI, 0]) // ホーム(-Z)を向く
	}
	function deleteMeshes() {
		for (let i = 0; i < meshIds.length; i++) U.call("deleteEntity", [meshIds[i]])
		meshIds = []
		if (npcId !== null) U.call("deleteEntity", [npcId])
		npcId = null
		meshesReady = false
	}

	// ---------------- 原点・保存 ----------------
	function originStr(o) {
		return o[0] + "," + o[1] + "," + o[2]
	}
	function loadOrigin() {
		if (CFG.FIELD.ORIGIN) return CFG.FIELD.ORIGIN.slice()
		const v = U.call("getLobbyDbValue", [F.DB_KEY_ORIGIN], null)
		if (typeof v === "string") {
			const p = v.split(",").map(Number)
			if (p.length === 3 && p.every(isFinite)) return p
		}
		return null
	}
	function setOrigin(o, forceRebuild) {
		const changed = !origin || originStr(o) !== originStr(origin)
		if (changed && meshesReady) deleteMeshes()
		origin = [Math.floor(o[0]), Math.floor(o[1]), Math.floor(o[2])]
		U.call("setLobbyDbValue", [F.DB_KEY_ORIGIN, originStr(origin)])
		const built = U.call("getLobbyDbValue", [F.DB_KEY_BUILT], null)
		chunkQ = {}
		opsTotal = 0
		opsDone = 0
		lampCache = ""
		if (!forceRebuild && built === originStr(origin)) {
			state = "built"
			plan = []
			planIdx = 0
		} else {
			state = "building"
			plan = buildPlan()
			planIdx = 0
			U.call("broadcastMessage", ["⚾ 球場を生成しています… (ホームベース: " + originStr(origin) + ")", { color: "#ffd84a" }])
		}
	}
	function init() {
		const o = loadOrigin()
		if (o) setOrigin(o, false)
	}
	// ORIGIN 未設定時：最初のプレイヤーの足元を使う
	function onPlayerJoin(playerId) {
		if (origin || originWaitStarted) return
		originWaitStarted = true
		U.after(F.AUTO_ORIGIN_DELAY_MS, function () {
			originWaitStarted = false
			if (origin) return
			const p = U.call("getPosition", [playerId], null)
			if (!p) return
			setOrigin([Math.floor(p[0]), Math.floor(p[1]) - 1, Math.floor(p[2])], false)
		})
	}

	// ---------------- tick ----------------
	function tick(t) {
		if (!origin) return
		let budget = F.BLOCKS_PER_TICK
		// プラン（重い計算）を少しずつ
		while (planIdx < plan.length && budget > 0) {
			plan[planIdx++]()
			budget -= 2500
			if (U.call("isNearInterrupt", [], false)) return
		}
		// 設置キュー
		if (state === "building") {
			for (const k in chunkQ) {
				const q = chunkQ[k]
				if (q.length === 0) {
					delete chunkQ[k]
					continue
				}
				if (!U.call("isBlockInLoadedChunk", [q[0].a[0], q[0].a[1], q[0].a[2]], false)) continue
				while (q.length > 0 && budget > 0) {
					const op = q.shift()
					const n = (op.b[0] - op.a[0] + 1) * (op.b[1] - op.a[1] + 1) * (op.b[2] - op.a[2] + 1)
					if (n === 1) U.call("setBlock", [op.a[0], op.a[1], op.a[2], op.block])
					else U.call("setBlockRect", [op.a, op.b, op.block])
					budget -= n
					opsDone++
				}
				if (q.length === 0) delete chunkQ[k]
				if (budget <= 0 || U.call("isNearInterrupt", [], false)) break
			}
			let remaining = false
			for (const k2 in chunkQ) {
				remaining = true
				break
			}
			if (!remaining && planIdx >= plan.length) {
				state = "built"
				U.call("setLobbyDbValue", [F.DB_KEY_BUILT, originStr(origin)])
				U.call("broadcastMessage", ["⚾ 球場が完成しました！ [B]キーで打席へ / [M]キーでマウンドへ", { color: "#7cff6b" }])
			} else if (t - lastAnnounce > 4000) {
				lastAnnounce = t
				const pct = opsTotal > 0 ? Math.floor((opsDone / opsTotal) * 100) : 0
				U.call("broadcastMessage", ["⚾ 球場生成中… " + pct + "%（遠くのチャンクはプレイヤーが近づくと生成されます）", { color: "#bbbbbb" }])
			}
		}
		// メッシュ（ホーム付近のチャンクがロードされたら）
		if (!meshesReady && U.call("isBlockInLoadedChunk", [origin[0], origin[1], origin[2]], false)) {
			if (CFG.BALL.STARTUP_SWEEP) Balls.sweepArea(bbox().min, bbox().max)
			setupMeshes()
		}
	}

	function progress() {
		if (state === "built") return 1
		return opsTotal > 0 ? opsDone / opsTotal : 0
	}

	return {
		init: init,
		tick: tick,
		onPlayerJoin: onPlayerJoin,
		setOrigin: setOrigin,
		getOrigin: function () {
			return origin
		},
		isReady: function () {
			return origin !== null && meshesReady
		},
		state: function () {
			return state
		},
		progress: progress,
		groundTop: gt,
		home: home,
		zone: zone,
		moundTop: moundTop,
		releasePoint: releasePoint,
		fenceDist: fenceDist,
		fenceTopY: fenceTopY,
		polarOf: polarOf,
		batterStand: batterStand,
		pitcherStand: pitcherStand,
		lobbySpot: lobbySpot,
		bbox: bbox,
		setLamps: setLamps,
		placeNpc: placeNpc,
		knownMeshIds: function () {
			return npcId !== null ? meshIds.concat([npcId]) : meshIds.slice()
		},
		resetMeshes: function () {
			deleteMeshes()
		},
	}
})()
