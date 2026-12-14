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
	let catcherId = null // 常に見える捕手（しゃがみ＝sitting ポーズ）
	let catcherShown = true
	let lampCache = ""
	let originWaitStarted = false
	// 生成し終わったチャンクの記録（サーバーに入り直しても、終わった所は作り直さない）
	let planKind = "" // "full" | "lobby"
	let doneChunks = {}
	let touched = {}
	let chunksDirty = false
	let chunksSavedAt = 0
	let clearOld = false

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
	// 「捕手から見て左」を表すワールドX方向（+1 or -1）
	function LX() {
		return CFG.FIELD.LEFT_X === -1 ? -1 : 1
	}
	function releasePoint(hand) {
		const m = moundTop()
		return [m[0] + LX() * hand * CFG.PITCH.RELEASE_SIDE, m[1] + CFG.PITCH.RELEASE_HEIGHT, m[2] - CFG.PITCH.RELEASE_FORWARD]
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
		const dx = (pos[0] - hx()) * LX()
		const dz = pos[2] - hz()
		return { r: Math.sqrt(dx * dx + dz * dz), th: U.rad2deg(Math.atan2(dx, dz)) }
	}
	// side: +1 = 右打席（捕手から見て左=+X側） / -1 = 左打席
	function batterStand(side) {
		return [hx() + LX() * (side || 1) * CFG.BAT.BOX_OFFSET_X, gt(), hz()]
	}
	// パワプロ視点カメラの位置（打者の少し後ろ・上）
	function batterCamera(side) {
		return [hx() + LX() * (side || 1) * 0.25, gt() + CFG.BAT.CAM_HEIGHT, hz() - CFG.BAT.CAM_BACK]
	}
	// ネクストバッターズサークル（三塁側=+1 / 一塁側=-1）
	function onDeck(side) {
		return [hx() + LX() * (side || 1) * 12, gt(), hz() - 6]
	}
	// 観戦席（三塁側=+1 / 一塁側=-1）の最上段中央
	function standsSpot(side) {
		const s = side || 1
		const along = 8 + F.STANDS_LEN / 2
		const perp = F.FOUL_W + F.STANDS_ROWS + 0.5
		const x = LX() * s * (along * Math.SQRT1_2 + perp * Math.SQRT1_2)
		const z = along * Math.SQRT1_2 - perp * Math.SQRT1_2
		return [origin[0] + Math.round(x) + 0.5, gt() + F.STANDS_ROWS, origin[2] + Math.round(z) + 0.5]
	}
	function pitcherStand() {
		const m = moundTop()
		return [m[0], m[1], m[2] + 0.3]
	}
	function lobbySpot() {
		return [hx(), gt(), hz() + CFG.LOBBY.Z + 2]
	}
	// 塁の位置（0=一塁 1=二塁 2=三塁）
	function basePos(i) {
		const D = Math.round(F.BASE_DIST / Math.SQRT2)
		const b = [
			[-D, D],
			[0, 2 * D],
			[D, D],
		][i]
		return [origin[0] + LX() * b[0] + 0.5, gt(), origin[2] + b[1] + 0.5]
	}
	// ファウルライン基準の座標（along=ホームからライン沿い, perp=ラインから外側）→ ホーム相対 dx,dz
	function lineXZ(side, along, perp) {
		const s = side || 1
		return [LX() * s * (along + perp) * Math.SQRT1_2, (along - perp) * Math.SQRT1_2]
	}
	// 攻撃中のベンチ＝ダグアウトの中（三塁側=+1 / 一塁側=-1）。床は1段掘り下げてある
	function bench(side) {
		const D = CFG.FIELD.DUGOUT
		const p = lineXZ(side, (D.ALONG[0] + D.ALONG[1]) / 2, D.PERP[0] + 2.5)
		return [origin[0] + Math.round(p[0]) + 0.5, gt() - 1, origin[2] + Math.round(p[1]) + 0.5]
	}
	// ダグアウト内のミニゲーム用 Code Block の位置（背面ベンチの奥の端）
	function codeBlockPos(side) {
		const D = CFG.FIELD.DUGOUT
		const p = lineXZ(side, D.ALONG[1] - 1.5, D.PERP[1] - 1)
		return [origin[0] + Math.round(p[0]), origin[1], origin[2] + Math.round(p[1])]
	}
	// 座標がダグアウトの中か（壁の内側・床の高さ付近）
	function inDugout(side, pos) {
		if (!origin || !pos) return false
		const D = CFG.FIELD.DUGOUT
		const dx = (pos[0] - origin[0] - 0.5) * LX(),
			dz = pos[2] - origin[2] - 0.5
		const a = (side * dx + dz) * Math.SQRT1_2
		const q = (side * dx - dz) * Math.SQRT1_2
		return a >= D.ALONG[0] + 0.3 && a <= D.ALONG[1] - 0.3 && q >= D.PERP[0] + 0.6 && q <= D.PERP[1] - 0.3 && pos[1] >= origin[1] - 1 && pos[1] <= origin[1] + 3
	}
	// 既存の球場にも Code Block を置く（未ロードなら次の機会に）
	function ensureCodeBlocks() {
		if (!origin || !meshesReady) return
		for (let s = -1; s <= 1; s += 2) {
			const c = codeBlockPos(s)
			if (!U.call("isBlockInLoadedChunk", [c[0], c[1], c[2]], false)) continue
			if (U.call("getBlock", [c[0], c[1], c[2]], "") !== B.CODE_BLOCK) U.call("setBlock", [c[0], c[1], c[2], B.CODE_BLOCK])
		}
	}
	// ロビーのエリア/パッド（ホーム基準の相対座標）。r = 半径（r=1 → 3x3、r=3 → 7x7）
	//  手前の列: 赤チームエリア(赤い羊毛) ・ 観戦席 ・ フリー打撃 ・ 言語 ・ 青チームエリア(青い羊毛)
	//  奥の列  : 7種の練習ミニゲーム
	const PADS = [
		{ id: "red", dx: -15, dz: -5, r: 3, block: "PAD_RED_WOOL" },
		{ id: "blue", dx: 15, dz: -5, r: 3, block: "PAD_BLUE_WOOL" },
		{ id: "stands", dx: -6, dz: -6, r: 1, block: "PAD_STANDS" },
		{ id: "bat", dx: 0, dz: -6, r: 1, block: "PAD_BAT" },
		{ id: "lang", dx: 6, dz: -6, r: 1, block: "BOARD_TEXT" },
	]
	function pads() {
		const out = []
		const mg = typeof Minigames !== "undefined" ? Minigames.list() : []
		for (let i = 0; i < PADS.length; i++) out.push(PADS[i])
		for (let j = 0; j < mg.length; j++) out.push({ id: "mg:" + mg[j].id, dx: -18 + j * 6, dz: 6, r: 1, block: "PAD_PRACTICE" })
		return out.map(function (p) {
			return { id: p.id, block: p.block, r: p.r, x: hx() + p.dx, z: hz() + CFG.LOBBY.Z + p.dz }
		})
	}
	function bbox() {
		const o = origin
		return {
			min: [o[0] - 110, o[1] - 2, o[2] - 140],
			max: [o[0] + 110, o[1] + F.POLE_H + 30, o[2] + F.FENCE_CENTER + F.SCOREBOARD_BACK + 3],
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
		if (doneChunks[k]) return // 前回までに生成済み
		touched[k] = true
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
		const XMAX = 90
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
			// バッターボックスの白線は実寸（1.22m x 1.83m）のメッシュで描く（setupMeshes）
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
					if (Math.sqrt(dx * dx + dz * dz) <= R + 0.2) block1(o[0] + dx, o[1] + 1, o[2] + Math.floor(F.MOUND_DIST + 0.5) + dz, B.MOUND)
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

		// 6) バックネット
		steps.push(function () {
			const z = o[2] + F.BACKSTOP_Z
			rect(o[0] - F.BACKSTOP_HALF_W, o[1] + 1, z, o[0] + F.BACKSTOP_HALF_W, o[1] + F.BACKSTOP_H, z, B.BACKSTOP)
		})

		// 6b) 内野観戦席（一塁側・三塁側、ファウルグラウンドの外に階段状）
		for (let side = -1; side <= 1; side += 2) {
			steps.push(
				(function (s) {
					return function () {
						const ux = s * Math.SQRT1_2,
							uz = Math.SQRT1_2
						const nx = s * Math.SQRT1_2,
							nz = -Math.SQRT1_2
						const p0 = F.FOUL_W + 1
						for (let dx = s > 0 ? 0 : -95; dx <= (s > 0 ? 95 : 0); dx++) {
							for (let dz = -40; dz <= 80; dz++) {
								const along = dx * ux + dz * uz
								const perp = dx * nx + dz * nz
								if (along < 8 || along > 8 + F.STANDS_LEN || perp < p0 || perp >= p0 + F.STANDS_ROWS) continue
								const row = Math.floor(perp - p0)
								rect(o[0] + dx, o[1], o[2] + dz, o[0] + dx, o[1] + row + 1, o[2] + dz, row % 2 === 0 ? B.STAND_SEAT : B.STAND_SEAT2)
								rect(o[0] + dx, o[1] + row + 2, o[2] + dz, o[0] + dx, o[1] + row + 4, o[2] + dz, "Air")
							}
						}
					}
				})(side),
			)
		}

		const ls = lobbySteps()
		for (let i = 0; i < ls.length; i++) steps.push(ls[i])
		// ※ ダグアウト・ブルペンも lobbySteps に含む（既存ワールドでも自動で追加される）

		// 7) スコアボード枠（センター後方）
		// 0) 旧サイズ（両翼100m・中堅122m）の球場が建っていたら、新しいフェンスより外側を片付ける
		if (clearOld) {
			for (let x0 = -100; x0 <= 100; x0 += 10) {
				steps.push(
					(function (xs) {
						return function () {
							for (let dx = xs; dx < xs + 10 && dx <= 100; dx++) {
								let z1 = null
								for (let dz = 0; dz <= 140; dz++) {
									const r = Math.sqrt(dx * dx + dz * dz)
									const th = U.rad2deg(Math.atan2(dx, dz))
									const old = Math.abs(th) <= 46.5 && r <= 136 && r > fenceDist(th) + 2.5
									if (old && z1 === null) z1 = dz
									if ((!old || dz === 140) && z1 !== null) {
										const z2 = old ? dz : dz - 1
										rect(o[0] + dx, o[1] + 1, o[2] + z1, o[0] + dx, o[1] + 34, o[2] + z2, "Air")
										rect(o[0] + dx, o[1], o[2] + z1, o[0] + dx, o[1], o[2] + z2, B.GRASS)
										z1 = null
									}
								}
							}
						}
					})(x0),
				)
			}
		}
		steps.push(function () {
			buildScoreboard()
		})

		return steps
	}

	// ロビー（チームエリア・パッド）と練習エリアだけの生成プラン。
	// 球場生成済みのワールドでもロビーのバージョンが古ければこれだけ自動で作り直す。
	function lobbySteps() {
		const o = origin
		const steps = []
		// 6b') 球場のダグアウト（一塁側・三塁側）とブルペン（両翼のファウルゾーン）
		for (let sd = -1; sd <= 1; sd += 2) {
			steps.push(
				(function (side) {
					return function () {
						buildDugout(o, side)
						buildBullpen(o, side)
					}
				})(sd),
			)
		}

		// 6c) ロビー（バックネット裏）
		steps.push(function () {
			const LB = CFG.LOBBY
			const z1 = o[2] + LB.Z - LB.HALF_D,
				z2 = o[2] + LB.Z + LB.HALF_D
			rect(o[0] - LB.HALF_W, o[1] + 1, z1, o[0] + LB.HALF_W, o[1] + F.CLEAR_HEIGHT, z2, "Air")
			rect(o[0] - LB.HALF_W, o[1], z1, o[0] + LB.HALF_W, o[1], z2, B.LOBBY_FLOOR)
			// ロビー → 球場への通路（バックネット横）
			rect(o[0] + F.BACKSTOP_HALF_W + 1, o[1], z2, o[0] + F.BACKSTOP_HALF_W + 3, o[1], o[2] - F.BEHIND_HOME, B.LOBBY_FLOOR)
			rect(o[0] + F.BACKSTOP_HALF_W + 1, o[1] + 1, z2, o[0] + F.BACKSTOP_HALF_W + 3, o[1] + F.CLEAR_HEIGHT, o[2] - F.BEHIND_HOME, "Air")
			const ps = pads()
			for (let i = 0; i < ps.length; i++) {
				const px = Math.floor(ps[i].x),
					pz = Math.floor(ps[i].z)
				const r = ps[i].r
				rect(px - r, o[1], pz - r, px + r, o[1], pz + r, B[ps[i].block])
				if (r >= 3) {
					// チームエリア：白い縁取り＋奥に羊毛の看板（RED / BLUE の文字）
					const wool = B[ps[i].block]
					rect(px - r - 1, o[1], pz - r - 1, px + r + 1, o[1], pz - r - 1, B.LINE)
					rect(px - r - 1, o[1], pz + r + 1, px + r + 1, o[1], pz + r + 1, B.LINE)
					rect(px - r - 1, o[1], pz - r - 1, px - r - 1, o[1], pz + r + 1, B.LINE)
					rect(px + r + 1, o[1], pz - r - 1, px + r + 1, o[1], pz + r + 1, B.LINE)
					const wz = pz - r - 2
					const word = ps[i].id === "red" ? "RED" : "BLUE"
					const w = word.length * 4 - 1
					const hw = Math.max(r + 1, Math.ceil(w / 2) + 1)
					rect(px - hw, o[1] + 1, wz, px + hw, o[1] + 7, wz, wool)
					for (let c = 0; c < word.length; c++) {
						const g = FONT[word[c]]
						for (let rr = 0; rr < 5; rr++)
							for (let cc = 0; cc < 3; cc++) {
								// ロビー中心(+Z側)から -Z を向いて見ると右が +X
								if (g[rr][cc] === "1") block1(px - Math.floor(w / 2) + (c * 4 + cc), o[1] + 6 - rr, wz + 1, B.LINE)
							}
					}
				}
			}
		})

		// 6c') 石造りのロビー：石レンガの外壁・柱・ランタン・四隅の塔・「LOBBY」看板（屋根なしで上からも見える）
		steps.push(function () {
			buildLobbyHall(o)
		})

		// 6d) 練習ミニゲームの専用エリア
		steps.push(function () {
			if (typeof Minigames !== "undefined") Minigames.buildAreas({ rect: rect, block1: block1, origin: o })
		})
		return steps
	}

	// ---------------- ダグアウト・ブルペン ----------------
	// ライン基準の領域を走査して fn(x, z, along, perp) を呼ぶ（ワールド座標）
	function eachLine(o, side, a0, a1, p0, p1, fn) {
		const seen = {}
		for (let a = a0; a <= a1; a += 0.5) {
			for (let q = p0; q <= p1; q += 0.5) {
				const d = lineXZ(side, a, q)
				const x = o[0] + Math.round(d[0]),
					z = o[2] + Math.round(d[1])
				const k = x + "," + z
				if (seen[k]) continue
				seen[k] = true
				fn(x, z, a, q)
			}
		}
	}
	function lamp(x, y0, z, h) {
		rect(x, y0 + 1, z, x, y0 + h, z, B.LOBBY_PILLAR)
		block1(x, y0 + h + 1, z, B.LOBBY_LAMP)
	}
	// ダグアウト：1段掘り下げた床・背面と側面の壁・屋根・ベンチ・前面の手すり(ネット)・階段
	function buildDugout(o, side) {
		const D = F.DUGOUT
		const a0 = D.ALONG[0],
			a1 = D.ALONG[1],
			p0 = D.PERP[0],
			p1 = D.PERP[1]
		const y = o[1]
		eachLine(o, side, a0, a1, p0, p1, function (x, z, a, q) {
			const edgeA = a <= a0 + 0.4 || a >= a1 - 0.4
			const back = q >= p1 - 0.4
			const front = q <= p0 + 0.4
			rect(x, y + 1, z, x, y + 4, z, "Air")
			if (back || (edgeA && !front)) {
				// 壁（緑のコンクリート）＋ 屋根
				rect(x, y - 1, z, x, y + 3, z, B.DUGOUT_WALL)
				block1(x, y + 4, z, B.DUGOUT_ROOF)
				return
			}
			if (front) {
				// 前面：地面の高さのまま、手すり代わりのネット
				block1(x, y, z, B.DUGOUT_WALL)
				block1(x, y + 1, z, B.BACKSTOP)
				return
			}
			// 中：床を1段下げる
			block1(x, y - 1, z, B.DUGOUT_FLOOR)
			block1(x, y, z, "Air")
			block1(x, y + 4, z, B.DUGOUT_ROOF)
			if (q >= p1 - 1.4) block1(x, y, z, B.BENCH) // 背面沿いのベンチ（木のハーフブロック）
		})
		// 出入口の階段（ホーム寄りの端、前面に穴を開ける）
		eachLine(o, side, a0 + 1, a0 + 2.5, p0, p0 + 0.4, function (x, z) {
			block1(x, o[1], z, "Air")
			block1(x, o[1] + 1, z, "Air")
			block1(x, o[1] - 1, z, B.DUGOUT_FLOOR)
		})
		// ミニゲームへ飛べる Code Block（ベンチの奥）
		const cb = lineXZ(side, a1 - 1.5, p1 - 1)
		block1(o[0] + Math.round(cb[0]), y, o[2] + Math.round(cb[1]), B.CODE_BLOCK)
		// 屋根の上の照明
		const l1 = lineXZ(side, a0 + 1, p1),
			l2 = lineXZ(side, a1 - 1, p1)
		block1(o[0] + Math.round(l1[0]), y + 5, o[2] + Math.round(l1[1]), B.LOBBY_LAMP)
		block1(o[0] + Math.round(l2[0]), y + 5, o[2] + Math.round(l2[1]), B.LOBBY_LAMP)
	}
	// ブルペン：ライン沿いに2レーン（土・盛ったマウンド・投手板・ホームベース）、後ろにネット、控えのベンチ
	function buildBullpen(o, side) {
		const P = F.BULLPEN
		const a0 = P.ALONG
		const a1 = a0 + 18.44 + 4
		const y = o[1]
		const lanes = [P.PERP[0] + 2.5, P.PERP[0] + 6.5]
		// 土のエリア
		eachLine(o, side, a0 - 3, a1 + 1, P.PERP[0], P.PERP[1], function (x, z, a, q) {
			rect(x, y + 1, z, x, y + 3, z, "Air")
			block1(x, y, z, Math.abs(q - lanes[0]) <= 1.2 || Math.abs(q - lanes[1]) <= 1.2 ? B.DIRT : B.GRASS)
		})
		for (let i = 0; i < lanes.length; i++) {
			const q = lanes[i]
			// マウンド（半ブロック盛り）
			eachLine(o, side, a0 - 1.6, a0 + 1.6, q - 1.6, q + 1.6, function (x, z, a, qq) {
				if ((a - a0) * (a - a0) + (qq - q) * (qq - q) <= 2.9) block1(x, y + 1, z, B.MOUND)
			})
			// ホームベース
			const hp = lineXZ(side, a0 + 18.44, q)
			block1(o[0] + Math.round(hp[0]), y + 1, o[2] + Math.round(hp[1]), "White Concrete Slab")
		}
		// 捕手の後ろのネット
		eachLine(o, side, a1, a1 + 0.4, P.PERP[0], P.PERP[1], function (x, z) {
			rect(x, y + 1, z, x, y + 4, z, B.BACKSTOP)
		})
		// 控え投手のベンチ（外側）＋照明
		eachLine(o, side, a0 + 3, a0 + 14, P.PERP[1] - 0.4, P.PERP[1], function (x, z) {
			block1(x, y + 1, z, B.BENCH)
		})
		const lp = [lineXZ(side, a0 - 3, P.PERP[1]), lineXZ(side, a1 + 1, P.PERP[1])]
		for (let i = 0; i < lp.length; i++) lamp(o[0] + Math.round(lp[i][0]), y, o[2] + Math.round(lp[i][1]), 5)
	}

	// ---------------- 石造りのロビー ----------------
	function buildLobbyHall(o) {
		const LB = CFG.LOBBY
		const ST = B.LOBBY_WALL,
			PIL = B.LOBBY_PILLAR,
			CAP = B.LOBBY_CAP,
			LAMP = B.LOBBY_LAMP
		const y0 = o[1]
		const cz = o[2] + LB.Z
		const xa = o[0] - LB.HALF_W - 1,
			xb = o[0] + LB.HALF_W + 1
		const za = cz - LB.HALF_D - 1,
			zb = cz + LB.HALF_D + 1
		const H = 4 // 外壁の高さ
		// 上空を広めに掃除（塔や看板が地形に埋もれないように）
		rect(xa - 2, y0 + 1, za - 2, xb + 2, y0 + 14, zb + 2, "Air")
		// 床の縁取り（石レンガ）と外周の基礎
		rect(xa - 2, y0, za - 2, xb + 2, y0, zb + 2, ST)
		rect(xa + 1, y0, za + 1, xb - 1, y0, zb - 1, B.LOBBY_FLOOR)
		// 出入口：前(+Z)は球場への通路、後(-Z)は練習エリアへの通路、左右に1か所ずつ
		const gaps = {
			front: [[o[0] + F.BACKSTOP_HALF_W, o[0] + F.BACKSTOP_HALF_W + 4], [o[0] - 2, o[0] + 2]],
			back: [[o[0] - 8, o[0] + 8]],
			side: [[cz - 2, cz + 2]],
		}
		function inGap(list, v) {
			for (let i = 0; i < list.length; i++) if (v >= list[i][0] && v <= list[i][1]) return true
			return false
		}
		// 前後の壁
		for (let x = xa; x <= xb; x++) {
			if (!inGap(gaps.front, x)) rect(x, y0 + 1, zb, x, y0 + H, zb, ST)
			if (!inGap(gaps.back, x)) rect(x, y0 + 1, za, x, y0 + H, za, ST)
		}
		// 左右の壁
		for (let z = za; z <= zb; z++) {
			if (!inGap(gaps.side, z)) {
				rect(xa, y0 + 1, z, xa, y0 + H, z, ST)
				rect(xb, y0 + 1, z, xb, y0 + H, z, ST)
			}
		}
		// 壁の上に石レンガのハーフブロック（胸壁）
		for (let x = xa; x <= xb; x += 2) {
			if (!inGap(gaps.front, x)) block1(x, y0 + H + 1, zb, CAP)
			if (!inGap(gaps.back, x)) block1(x, y0 + H + 1, za, CAP)
		}
		for (let z = za; z <= zb; z += 2) {
			if (!inGap(gaps.side, z)) {
				block1(xa, y0 + H + 1, z, CAP)
				block1(xb, y0 + H + 1, z, CAP)
			}
		}
		// 柱（安山岩レンガ）＋ランタン：壁沿いに一定間隔、出入口の両脇
		function pillar(x, z, h) {
			rect(x, y0 + 1, z, x, y0 + h, z, PIL)
			block1(x, y0 + h + 1, z, LAMP)
		}
		for (let x = xa; x <= xb; x += 6) {
			if (!inGap(gaps.front, x)) pillar(x, zb, H + 2)
			if (!inGap(gaps.back, x)) pillar(x, za, H + 2)
		}
		for (let z = za; z <= zb; z += 6) {
			if (!inGap(gaps.side, z)) {
				pillar(xa, z, H + 2)
				pillar(xb, z, H + 2)
			}
		}
		const gl = gaps.front.concat(gaps.back)
		for (let i = 0; i < gl.length; i++) {
			const zz = i < gaps.front.length ? zb : za
			pillar(gl[i][0] - 1, zz, H + 3)
			pillar(gl[i][1] + 1, zz, H + 3)
		}
		// 四隅の塔（遠くからでも見える目印）
		const corners = [
			[xa, za],
			[xa, zb],
			[xb, za],
			[xb, zb],
		]
		for (let i = 0; i < corners.length; i++) {
			const c = corners[i]
			rect(c[0] - 1, y0 + 1, c[1] - 1, c[0] + 1, y0 + 10, c[1] + 1, ST)
			rect(c[0] - 1, y0 + 11, c[1] - 1, c[0] + 1, y0 + 11, c[1] + 1, CAP)
			block1(c[0], y0 + 11, c[1], PIL)
			block1(c[0], y0 + 12, c[1], LAMP)
		}
		// 正面(+Z、球場側)の「LOBBY」看板：中央の出入口の上にアーチ
		const word = "LOBBY"
		const w = word.length * 4 - 1
		const sx = o[0] - Math.floor(w / 2) - 2,
			ex = o[0] + Math.floor(w / 2) + 2
		rect(sx, y0 + H + 1, zb, ex, y0 + H + 8, zb, ST) // 看板の石板
		rect(sx, y0 + H + 9, zb, ex, y0 + H + 9, zb, CAP)
		rect(o[0] - 2, y0 + 1, zb, o[0] + 2, y0 + H, zb, "Air") // アーチの下は通れる
		for (let c = 0; c < word.length; c++) {
			const g = FONT[word[c]]
			for (let r = 0; r < 5; r++)
				for (let k = 0; k < 3; k++) {
					if (g[r][k] !== "1") continue
					const y = y0 + H + 7 - r
					// 外側（球場から -Z を向いて見る → 右が +X）
					block1(o[0] - Math.floor(w / 2) + c * 4 + k, y, zb + 1, B.LINE)
					// 内側（ロビーから +Z を向いて見る → 右が -X）
					block1(o[0] + Math.floor(w / 2) - (c * 4 + k), y, zb - 1, B.LINE)
				}
		}
		// ロビー内の目印：中央に石の噴水台風の台座＋ランタン
		rect(o[0] - 1, y0 + 1, cz - 1, o[0] + 1, y0 + 1, cz + 1, CAP)
		block1(o[0], y0 + 2, cz, PIL)
		block1(o[0], y0 + 3, cz, LAMP)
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
		R: ["110", "101", "110", "101", "101"],
		Y: ["101", "101", "010", "010", "010"],
		U: ["101", "101", "101", "101", "111"],
		I: ["111", "010", "010", "010", "111"],
		N: ["101", "111", "111", "111", "101"],
		T: ["111", "010", "010", "010", "010"],
		P: ["110", "101", "110", "100", "100"],
		0: ["111", "101", "101", "101", "111"],
		1: ["010", "110", "010", "010", "111"],
		2: ["111", "001", "111", "100", "111"],
		3: ["111", "001", "111", "001", "111"],
		4: ["101", "101", "111", "001", "001"],
		5: ["111", "100", "111", "001", "111"],
		6: ["111", "100", "111", "101", "111"],
		7: ["111", "001", "010", "010", "010"],
		8: ["111", "101", "111", "101", "111"],
		9: ["111", "101", "111", "001", "111"],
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
		return [origin[0] - LX() * (c - 32), boardTopY() - r]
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

	// スコア表示（RED nn / BLU nn / INN n + T/B）。変化した時だけ描き直す
	let scoreCache = ""
	function setScoreboard(red, blue, inning, top) {
		if (!origin || state !== "built") return
		const sig = red + "," + blue + "," + inning + "," + top
		if (sig === scoreCache) return
		const z = boardZ()
		const p = boardXY(39, 10)
		if (!U.call("isBlockInLoadedChunk", [p[0], p[1], z], false)) return
		scoreCache = sig
		const two = function (n) {
			n = Math.max(0, Math.min(99, n))
			return (n < 10 ? " " : "") + n
		}
		const rows = [
			["RED " + two(red), 10],
			["BLU " + two(blue), 17],
			["INN " + Math.min(9, inning) + (top ? "T" : "B"), 24],
		]
		const ops = []
		for (let i = 0; i < rows.length; i++) {
			const a = boardXY(39, rows[i][1]),
				b = boardXY(61, rows[i][1] + 4)
			U.call("setBlockRect", [[a[0], a[1], z], [b[0], b[1], z], B.BOARD])
			const text = rows[i][0]
			for (let k = 0; k < text.length; k++) {
				const g = FONT[text[k]] || FONT[" "]
				for (let r = 0; r < 5; r++)
					for (let c = 0; c < 3; c++) {
						if (g[r][c] !== "1") continue
						const q = boardXY(39 + k * 4 + c, rows[i][1] + r)
						ops.push([q[0], q[1], z])
					}
			}
		}
		for (let j = 0; j < ops.length; j++) U.call("setBlock", [ops[j][0], ops[j][1], ops[j][2], B.BOARD_TEXT])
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
	function bar(a, b, t, diffuse, emissive, flat) {
		const w = Math.max(Math.abs(b[0] - a[0]), t)
		const h = flat ? 0.01 : Math.max(Math.abs(b[1] - a[1]), t)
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
		// ホームベース（実寸 43.2cm。五角形 ≒ 長方形 + 45°回転した正方形）
		const g0 = gt()
		mkBox(0.432, 0.04, 0.216, [hx(), g0 + 0.02, hz() + 0.108], [245, 245, 245], [120, 120, 120])
		const tip = mkBox(0.305, 0.039, 0.305, [hx(), g0 + 0.02, hz()], [245, 245, 245], [120, 120, 120])
		// バッターボックス（実寸 1.22m x 1.83m、ホームベースから15cm）の白線
		for (let s = -1; s <= 1; s += 2) {
			const xa = hx() + s * 0.366,
				xb = hx() + s * 1.586
			const za = hz() - 0.915,
				zb = hz() + 0.915
			const LW = [235, 235, 235]
			bar([xa, g0 + 0.02, za], [xb, g0 + 0.02, za], 0.06, LW, LW, true)
			bar([xa, g0 + 0.02, zb], [xb, g0 + 0.02, zb], 0.06, LW, LW, true)
			bar([xa, g0 + 0.02, za], [xa, g0 + 0.02, zb], 0.06, LW, LW, true)
			bar([xb, g0 + 0.02, za], [xb, g0 + 0.02, zb], 0.06, LW, LW, true)
		}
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
		if (catcherId !== null) U.call("deleteEntity", [catcherId])
		catcherId = null
		const c = U.call("attemptCreateMeshEntity", ["Person", { size: CFG.FIELD.CATCHER_SIZE, pose: "sitting" }, "捕手 / C"], null)
		if (c !== null && c !== undefined) {
			catcherId = c
			showCatcher(catcherShown)
		}
	}
	// 捕手の定位置（ホームベースの真後ろ。打者視点のじゃまにならないよう低く・小さめ）
	function catcherSpot() {
		return [hx(), gt(), hz() - CFG.FIELD.CATCHER_BACK]
	}
	// プレー中は Play の動く捕手に任せるので隠す
	let catcherViewHide = false // 人間が打席にいる間は打者視点のじゃまになるので隠す
	function hideCatcherForView(on) {
		if (catcherViewHide === !!on) return
		catcherViewHide = !!on
		showCatcher(catcherShown)
	}
	function showCatcher(on) {
		catcherShown = on
		if (catcherId === null) return
		const p = catcherSpot()
		const vis = on && !(catcherViewHide && CFG.FIELD.CATCHER_HIDE_FOR_BATTER)
		U.call("setPosition", [catcherId, p[0], vis ? p[1] : p[1] - 6, p[2]])
		U.call("setEntityRotation", [catcherId, 0, 0, 0]) // 投手(+Z)を向く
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
		if (catcherId !== null) U.call("deleteEntity", [catcherId])
		catcherId = null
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
		const lobbyBuilt = U.call("getLobbyDbValue", [F.DB_KEY_LOBBY], null)
		touched = {}
		chunksDirty = false
		chunksSavedAt = 0
		if (!forceRebuild && built === originStr(origin) && lobbyBuilt === originStr(origin)) {
			state = "built"
			plan = []
			planIdx = 0
			planKind = ""
		} else if (!forceRebuild && built === originStr(origin)) {
			// 球場はそのまま、ロビーだけ新しいレイアウトで自動生成
			state = "building"
			loadDone("lobby", forceRebuild)
			plan = lobbySteps()
			plan.push(buildScoreboard) // 左右の向きを直したスコアボードを描き直す
			scoreCache = ""
			planIdx = 0
			U.call("broadcastMessage", ["⚾ ロビーを自動生成しています…（赤/青チームエリア・ミニゲームのパッド）", { color: "#ffd84a" }])
		} else {
			state = "building"
			const resumed = loadDone("full", forceRebuild)
			clearOld = false
			for (let i = 0; i < F.DB_KEY_BUILT_OLD.length; i++) if (U.call("getLobbyDbValue", [F.DB_KEY_BUILT_OLD[i]], null) === originStr(origin)) clearOld = true
			plan = buildPlan()
			planIdx = 0
			U.call("broadcastMessage", [resumed ? "⚾ 球場の生成を続きから再開します（生成済みの部分はそのまま）" : "⚾ 球場を生成しています… (ホームベース: " + originStr(origin) + ")", { color: "#ffd84a" }])
		}
	}
	// 生成済みチャンクの読み込み（同じ位置・同じ種類のプランのときだけ）
	function loadDone(kind, force) {
		planKind = kind
		doneChunks = {}
		if (force) {
			U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, ""])
			return false
		}
		const raw = U.call("getLobbyDbValue", [F.DB_KEY_CHUNKS], null)
		if (typeof raw !== "string" || raw.length === 0) return false
		try {
			const d = JSON.parse(raw)
			if (d.o !== originStr(origin) || d.p !== kind || !Array.isArray(d.k)) return false
			for (let i = 0; i < d.k.length; i++) doneChunks[d.k[i]] = true
			return d.k.length > 0
		} catch (e) {
			return false
		}
	}
	function saveDone(t) {
		if (!chunksDirty || t - chunksSavedAt < 3000) return
		chunksDirty = false
		chunksSavedAt = t
		U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, JSON.stringify({ o: originStr(origin), p: planKind, k: Object.keys(doneChunks) })])
	}
	function init() {
		const o = loadOrigin()
		if (o) setOrigin(o, false)
	}
	// ORIGIN 未設定時：最初のプレイヤーの足元を使う
	function onPlayerJoin(playerId) {
		if (origin) {
			if (state === "built") U.call("setPlayerDbValue", [playerId, F.PLAYER_KEY_ORIGIN, originStr(origin)])
			return
		}
		if (originWaitStarted) return
		// ロビーDBが空でも、このプレイヤーが前に球場の場所を覚えていればそこを使う（毎回別の場所に作らない）
		const hint = U.call("getPlayerDbValue", [playerId, F.PLAYER_KEY_ORIGIN], null)
		if (typeof hint === "string") {
			const hp = hint.split(",").map(Number)
			if (hp.length === 3 && hp.every(isFinite)) {
				setOrigin(hp, false)
				return
			}
		}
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
			// プランを積み終えたら、キューが空になったチャンクを「生成済み」として記録
			if (planIdx >= plan.length) {
				for (const tk in touched) {
					if (chunkQ[tk]) continue
					doneChunks[tk] = true
					delete touched[tk]
					chunksDirty = true
				}
				saveDone(t)
			}
			if (!remaining && planIdx >= plan.length) {
				state = "built"
				// 完成したら途中経過の記録は不要（次回は生成済みフラグで判断）
				chunksDirty = false
				doneChunks = {}
				U.call("setLobbyDbValue", [F.DB_KEY_CHUNKS, ""])
				const ids = U.call("getPlayerIds", [], []) || []
				for (let i = 0; i < ids.length; i++) U.call("setPlayerDbValue", [ids[i], F.PLAYER_KEY_ORIGIN, originStr(origin)])
				U.call("setLobbyDbValue", [F.DB_KEY_BUILT, originStr(origin)])
				U.call("setLobbyDbValue", [F.DB_KEY_LOBBY, originStr(origin)])
				U.call("broadcastMessage", ["⚾ 球場とロビーが完成しました！ ロビーの赤/青の羊毛エリアに入ると試合に参加 / パッドでミニゲーム・フリー打撃", { color: "#7cff6b" }])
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
		LX: LX,
		init: init,
		tick: tick,
		onPlayerJoin: onPlayerJoin,
		setOrigin: setOrigin,
		_doneCount: function () {
			return Object.keys(doneChunks).length
		},
		rebuildLobby: function () {
			if (!origin) return false
			U.call("setLobbyDbValue", [F.DB_KEY_LOBBY, ""])
			setOrigin(origin, false)
			return true
		},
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
		batterCamera: batterCamera,
		onDeck: onDeck,
		standsSpot: standsSpot,
		pads: pads,
		basePos: basePos,
		bench: bench,
		codeBlockPos: codeBlockPos,
		inDugout: inDugout,
		ensureCodeBlocks: ensureCodeBlocks,
		setScoreboard: setScoreboard,
		pitcherStand: pitcherStand,
		lobbySpot: lobbySpot,
		bbox: bbox,
		setLamps: setLamps,
		placeNpc: placeNpc,
		showCatcher: showCatcher,
		hideCatcherForView: hideCatcherForView,
		catcherSpot: catcherSpot,
		npcMesh: function () {
			return npcId
		},
		catcherMesh: function () {
			return catcherId
		},
		knownMeshIds: function () {
			return npcId !== null ? meshIds.concat([npcId]) : meshIds.slice()
		},
		resetMeshes: function () {
			deleteMeshes()
		},
	}
})()
