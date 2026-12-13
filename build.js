#!/usr/bin/env node
// =====================================================================
// build.js — src/*.js を連結して、Bloxd.io の World Code にそのまま貼れる
//            dist_world_code.js を出力し、構文チェックまで行う。
//
//   node build.js            … ビルド + 構文チェック
//   node build.js --smoke    … さらにモックAPIでの動作テスト(tools/smoke_test.js)
// =====================================================================
"use strict"
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const { execFileSync } = require("child_process")

const ROOT = __dirname
const SRC = path.join(ROOT, "src")
const OUT = path.join(ROOT, "dist_world_code.js")

function fail(msg) {
	console.error("✖ " + msg)
	process.exit(1)
}

const files = fs
	.readdirSync(SRC)
	.filter((f) => /^\d\d_.+\.js$/.test(f))
	.sort()
if (files.length === 0) fail("src/ に NN_name.js 形式のファイルがありません")

// Bloxd の World Code サンドボックスに存在しない/使えないもの
const FORBIDDEN = [
	[/^\s*import\s/m, "import 文（1ファイルに貼るため使わない）"],
	[/^\s*export\s/m, "export 文"],
	[/\brequire\s*\(/, "require()"],
	[/\bsetTimeout\s*\(/, "setTimeout（World Code には無い。U.after を使う）"],
	[/\bsetInterval\s*\(/, "setInterval（U.after を使う）"],
	[/\bprocess\./, "process"],
	[/\bwindow\./, "window"],
	[/\bdocument\./, "document"],
	[/\?\./, "オプショナルチェーン ?. （古いエンジン対策で不使用）"],
	[/\?\?/, "Null 合体演算子 ?? （古いエンジン対策で不使用）"],
]

let body = ""
for (const f of files) {
	const code = fs.readFileSync(path.join(SRC, f), "utf8")
	// コメントと文字列を雑に除いてから禁止パターンを探す
	const stripped = code
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/\/\/.*$/gm, "")
		.replace(/"(?:\\.|[^"\\])*"/g, '""')
		.replace(/'(?:\\.|[^'\\])*'/g, "''")
		.replace(/`(?:\\.|[^`\\])*`/g, "``")
	for (const [re, why] of FORBIDDEN) {
		if (re.test(stripped)) fail(f + ": 使用禁止 → " + why)
	}
	// ファイル単体の構文チェック（エラー位置を分かりやすく）
	try {
		new vm.Script(code, { filename: "src/" + f })
	} catch (e) {
		fail("構文エラー src/" + f + ": " + e.message)
	}
	body += "\n// ===== src/" + f + " =====\n" + code.replace(/\s+$/, "") + "\n"
}

const header = [
	"// =====================================================================",
	"// Bloxd Baseball — World Code (自動生成ファイル。編集は src/ で行い node build.js)",
	"// Built: " + new Date().toISOString(),
	"// Files: " + files.join(", "),
	"// 使い方: Bloxd.io のワールドで F8 → World Code に全文を貼り付けて保存",
	"// =====================================================================",
	"",
].join("\n")
const out = header + body

// 連結後の構文チェック（vm と node --check の二重チェック）
try {
	new vm.Script(out, { filename: "dist_world_code.js" })
} catch (e) {
	fail("連結後の構文エラー: " + e.message)
}
fs.writeFileSync(OUT, out)
try {
	execFileSync(process.execPath, ["--check", OUT], { stdio: "pipe" })
} catch (e) {
	fail("node --check 失敗:\n" + (e.stderr ? e.stderr.toString() : e.message))
}

// コールバックが代入形式で定義されているか
const required = ["tick", "onPlayerJoin", "onPlayerLeave", "onPlayerClick", "playerCommand", "onPlayerBoughtShopItem", "onPlayerPressedButton"]
for (const cb of required) {
	if (!new RegExp("^" + cb + "\\s*=\\s*function", "m").test(out)) fail("コールバック " + cb + " が見つかりません")
}

const kb = (Buffer.byteLength(out, "utf8") / 1024).toFixed(1)
console.log("✔ " + files.length + " ファイルを連結 → dist_world_code.js (" + kb + " KB, " + out.split("\n").length + " 行)")
console.log("✔ 構文チェック OK（vm.Script + node --check）")

if (process.argv.includes("--smoke")) {
	try {
		execFileSync(process.execPath, [path.join(ROOT, "tools", "smoke_test.js")], { stdio: "inherit" })
	} catch (e) {
		fail("スモークテスト失敗")
	}
}
