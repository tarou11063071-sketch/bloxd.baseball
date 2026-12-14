# CLAUDE.md — Bloxd Baseball 開発メモ

Bloxd.io の **World Code**（F8 で開くワールド全体のコード）で動く野球ゲーム。
`src/` を機能ごとに分割して書き、`node build.js` で 1 ファイル `dist_world_code.js` に連結して貼り付ける。

## ビルド・テスト

```bash
node build.js            # 連結 + 禁止API検出 + 構文チェック（vm.Script と node --check）
node build.js --smoke    # さらに tools/smoke_test.js（モック api で実際に動かす）
```

- `dist_world_code.js` は生成物。**直接編集しない**（src を直して再ビルド）。
- スモークテストは公式ドキュメント（`Bloxdy/code-api`）があれば、使っている
  ブロック名・アイテム名・サウンド名・パーティクル名を公式リストと照合する。
  場所は環境変数 `BLOXD_DOCS`（既定 `/home/user/bloxdy/code-api`）。
  取得: `git clone --depth 1 https://github.com/Bloxdy/code-api`
- モックに無い `api.xxx` を呼ぶとテストが失敗する → 新しい API を使うときは
  公式ドキュメントで実在を確認してからモック（tools/smoke_test.js）にも追加する。

## ファイル構成（番号順に連結される）

| ファイル | 役割 |
|---|---|
| `src/00_utils.js` | `U`: 数学・`U.call`（try/catch 付き api 呼び出し）・tick 駆動タイマー `U.after`・一時テキスト `U.flash` |
| `src/01_config.js` | `CFG`: すべての調整値（球場寸法・ゾーン・球速係数・打撃・守備・サウンド・キー） |
| `src/02_field.js` | `Field`: 球場の自動生成（チャンク単位キュー）、3Dストライクゾーン枠、スコアボード(B/S/Oランプ)、CPU投手NPC |
| `src/03_ball.js` | `Balls`: ボールの生成・移動・軌跡・**確実な消去**（registry 一元管理、寿命、リトライ、掃除） |
| `src/04_pitches.js` | `Pitches`: 20種+超スローボールの定義、6方向分類、オリジナル変化球（元球種ベース）と価格式、軌道計算 |
| `src/05_pitching.js` | `Pitching`: CPU投手 / 人間投手（狙いマーカー・持ち球切替）、投球中ボールの更新と見逃し判定 |
| `src/06_batting.js` | `Batting`: 打者視点・3Dミートカーソル・スイング評価・打球物理・簡易守備判定・HR演出・中継カメラ |
| `src/07_profile.js` | `Profile`: XP/コイン、球種解放（必要XPは所持数で増加）、持ち球（1方向2・合計12）、オリジナル作成/改造、DB保存 |
| `src/08_game.js` | `Game`: フリー打撃/順番待ち・フリーの人間投手、観戦席、スタジアム練習の占有、投球/打球結果の振り分け（試合中は `Match` へ） |
| `src/09_ui.js` | `UI`: HUD(RightInfoText)、役割ごとの customButtons、[B] の専用UI（オプション/能力/ラボ/解放/持ち球/CPU設定。**試合参加・ミニゲームは出さない**） |
| `src/10_main.js` | コールバック登録・コマンド（`/menu` `/team` `/steal` `/mini` `/lang` `/bat` `/pitch` `/lab` `/clearballs` …）、ロビーのエリア/パッド判定 |
| `src/11_minigames.js` | `Minigames`: 7種の練習ミニゲーム（専用エリア自動生成・スコア/コンボ/調子・ハイスコア） |
| `src/13_bats.js` | `Bats`: 打者がバットを持って振る（プレイヤーは Wood Club をスロット0に一時付与＋animateEntity、NPC は Box バットを弧状に回す） |
| `src/14_play.js` | `Play`: 打った後のプレー。打球軌道を先に計算し、野手9人（追う/ベースカバー/バックアップ）と走者（打者走者・塁上）が一人一人自律的に動く。送球・フォース/タッチ・タッチアップ・ゲッツー・野選・ランニングHR。中継カメラ（frame） |
| `src/12_match.js` | `Match`: 本格試合。カウントダウン自動開始・9人制(NPC補充/途中参加/切断時NPC引継ぎ)・打順(最低4人)・5回制/コールド/タイブレーク/引き分け・投手スタミナと自動交代・NPC打者・盗塁・守備モードA/B・報酬 |

モジュール間は「呼び出し時に参照」するだけなので順序依存はない（トップレベル初期化で他モジュールの関数を呼ばないこと）。

## Bloxd.io World Code の制約（公式ドキュメントで確認済み）

- **コールバックは代入形式** `tick = function (ms) {}` で登録（公式推奨。`function tick(){}` 宣言はモジュール実行時に効かない可能性）。
- `tick` は 20回/秒（50ms）。`api.now()` は tick 開始時の時刻。
- **`setTimeout` / `setInterval` は無い**（`@plugins/helpers` を import すれば使えるが、1ファイル貼り付けのため使わない）→ `U.after(ms, fn)`。
- 重い処理は `api.isNearInterrupt()` を見て分割（時間超過で強制中断される）。球場生成はプラン計算もブロック設置も tick に分割済み。
- 未ロードチャンクには置けない: `api.isBlockInLoadedChunk(x,y,z)` / `api.getBlock()==="Unloaded"`。チャンクは 32³。
- メッシュ: `api.attemptCreateMeshEntity("Box", {width,height,depth,diffuseColor,emissiveColor,meshOffset,hideDist}, name)`。
  上限は物理なし **400 個**（失敗時 `null`）、各プレイヤーに見えるのは種類ごとに近い **100 個**。
- 削除: `api.deleteEntity(eId)`（プレイヤー以外なんでも）。予備に `api.deleteMeshEntity(eId)`。外部要因の削除は `onEntityDeleted`。
- `playerCommand(playerId, command)`: 処理したら `true`。処理しないなら **何も返さない**（false を返すとゲーム本来のコマンドも止まる）。
- `onPlayerClick(playerId, wasAltClick)`: 左右クリック両方。タッチ端末は常に `wasAltClick=false`。
- `onPlayerAltAction` は押しっぱなしで 50〜150ms ごとに連続発火 → 使っていない（スイングは onPlayerClick）。
- ボタン: client option `customButtons` = `[{id, icon(FontAwesome), keycode, description}]`、押下は `onPlayerPressedButton`。
  使えるキーは `KeyA`〜`KeyZ`、`Digit0`〜`9`、矢印、`Space` のみ（元の機能も残る：WASD/E/Q/T などは避ける）。
- 専用UI: ショップ（`createShopItemForPlayer` + `userInput` の text/number/dropdown）→ `onPlayerBoughtShopItem(pid, cat, key, item, userInput)`。
- カメラ: client option `gameCamera`（`mode: "fixed"` + `lookAt: entityId` で打球を追う中継カメラ）。戻すときは `{mode:"default"}`。
- 保存: `setLobbyDbValue`（球場の位置・生成済みフラグ）、`setPlayerDbValue`（プロフィール JSON）。値は string|number。
- 名前は実在するものだけ: ブロック（`Grass Block`, `Dirt`, `Dirt Slab`, `White Concrete(Slab)`, `Green/Yellow/Red/Lime/Gray/Black Concrete`, `Red/Blue/Orange Wool`, `Net`, `Invisible Solid`）、
  サウンド（`hit1`, `rpgMetalPot1`, `drumSwish1`, `bigDrumSwish1`, `rpgDropLeather`, `snare`, `lowDrum1`, `crowdCheer`, `trumpetFlare`, `exp_levelup`, `firecracker`(prefix), `uiClick`, `wood1`）、
  パーティクル（texture `square_particle`、presetId `<色>FirecrackerLarge`）、ショップ画像アイテム（`Book` `Gold Bar` `Snowball` `Name Tag` `Arrow` `Compass` `Diamond` `Iron Bar` `Firecracker` `Stick`）。

## 座標系・ゲーム設計

- **実寸スケール（1ブロック=1m）**: 投手板 18.44m・塁間 27.43m・両翼 84m・中堅 104m（少し狭め）・ゾーン幅 0.52m。打球は重力 9.8 + 空気抵抗（`CFG.BAT.DRAG`）。
- 打者はバッターボックス内に立ち、`gameCamera`(fixed＋playerLook) で打者の斜め後ろ上から見る。カーソルは `getPlayerFacingInfo` の camPos/dir から計算（実機で視点が動かない場合は `CFG.BAT.CAMERA = "firstPerson"`）。
- エリア配置（ホーム基準）: ロビー z=-42（赤/青チームエリア 7x7 羊毛＋看板、パッド10個）、観戦席は両ファウルライン外、練習エリアは z≈-70〜-125（投球レーン x=-95/-80/-65、ノック x≈-30、盗塁 x≈10〜38）。ホームラン競争・実践打撃はメインスタジアムを占有。
- 試合の流れ: `Match.tick` が `nextBatter()`（人間=Batting.enter / NPC=メッシュ＋`planNpcSwing`）→ 投球は `Pitching`（`Game.atBat()` で許可）→
  結果は `Game.onPitchResult/onBattedResult` → `live.match`/`s.match` なら `Match` へ。打席番号 `paId` が一致しない結果は無視。
  打球は `Play.start(s)` が引き受ける（ホームラン・ふつうのファウル・スタジアム練習は従来どおり `Batting.judgeLanding`）。
  Play は `Match.playSetup` から守備9人・走者を受け取り、終わったら `res.play`（アウト数・得点・塁）を `Match.applyPlay` が反映。
  CPUのリアルさ: 状況別の守備シフト（前進守備・ゲッツー態勢・引っ張り/長打警戒 `CFG.MATCH.SHIFT`）、反応＋加速、中継プレー、ダイビング、ファンブル、悪送球、
  カバーが塁に着くのに合わせた送球、プレー後は走って定位置へ。走者はリード・ハーフウェイ・タッチアップ・一塁かけ抜け・塁を回る・塁の手前で次を狙う判断・性格差。
  人間の野手: モードA=自動で走って捕って送球（本人を setPosition で動かす）、モードB=本人が走って捕球→クリック or 自動で送球。調整値は `CFG.PLAY`。
- 球場の生成: 生成済みフラグ（ロビーDB `DB_KEY_BUILT`）があれば作らない。途中で全員抜けても、終わったチャンクは `DB_KEY_CHUNKS` に記録して次回は続きから。
  ロビーDBが空でもプレイヤーDB（`PLAYER_KEY_ORIGIN`）に覚えた位置を使う。旧サイズ(v1)の球場は外側の古いフェンス等を片付けてから作る。
- 能力は 0〜100（初期50・上限100、投手: 球速/コントロール/スタミナ/変化球、野手: 弾道/ミート/パワー/走力/肩力/守備力）。
  内部では lv=(値-30)/10 に換算して `Profile.eff(key, lv)`（50→lv2 が基準値1.0）。実効値は `Profile.abilEff`（道具の値加算＋特殊能力込み）。
  ランク S90 A80 B70 C60 D50 E40 F30 G0（`Profile.rankOf/rankColor`）。NPC は難易度1〜4 → lv 1/3/5/7。1AP=5pt。
- 特殊能力 `Profile.SKILLS`（コイン or 実績で解放、最大5個装備）、専用道具 `Profile.GEAR`（バット=スロット0のクラブ、グラブ=スロット48、スパイク=50）、
  消耗アイテム `Profile.ITEMS`。[B] の「能力」「特殊能力」「ショップ」カテゴリ。
- 打者カーソル: fixed カメラ中は視線の起点を `Field.batterCamera` にそろえる（camPos が頭の位置でもズレない）。向きが取れない間は最後の位置/ゾーン中央に出し、↑↓←→ で微調整（`CFG.BAT.NUDGE_STEP`）。
  投手: 向きが取れない間は最後の狙い、↑↓で高さ補正、投げられない間のクリックは `CFG.PITCH.QUEUE_MS` だけ予約して自動投球。
- ベンチ: 攻撃中で出番待ち（role "team"・打席/塁上/ネクストでない・ミニゲーム外）はダグアウト外に出ると `Field.bench` に戻される（`Match.tickBench`）。
  ダグアウト奥の `Code Block`（`Field.codeBlockPos`、既存球場にも自動設置）をクリック or 横に立つと `UI.openBenchMenu` でミニゲーム選択。
- 文言はすべて `L(pid, "日本語", "English")`。全員向けは `L_each(fn)`。言語は Profile.lang（/lang・[J]・ロビーの白パッド）。
- 調子(1〜5)は連続成功で上がり、報酬倍率・打球初速・制球に影響（`CFG.CONDITION`）。
- 原点 `origin` = ホームベース位置の **地面ブロック**。ホーム→センターが **+Z**。Bloxd は +Z を向くと +X が右なので、
  捕手から見て左(三塁/レフト)は **-X**（`CFG.FIELD.LEFT_X = -1`）。左右に関わる座標は必ず `Field.LX()` を掛ける
  （角度 th は「レフト側が +」のまま。basePos/lineXZ/batterStand/polarOf/スコアボード/打球の横速度/変化の向き など）。
- 捕手: `Field` が常設の捕手メッシュ（sitting ポーズ・`CFG.FIELD.CATCHER_*`）を出す。プレー中は隠して Play の立って動く捕手に交代、人間が捕手なら隠す。
- 打った瞬間: 打席の打者そのものが走る（人間は本人を Play が動かし `enforceStand` はプレー中停止、NPC は打席メッシュを消して走るメッシュ1体）。
  CPU投手はマウンドのメッシュ自身が P として動く。動いているメッシュには走るアニメーション（`animateEntity` ループ）。
- 打者カーソル: `CFG.BAT.AIM_MODE = "cursor"` で gameCamera の `playerFacing:"cursor"`（画面は固定、マウスの下の点を向く）。カメラ→その点の線とゾーン面の交点がカーソル。動かなければ `"camera"` に戻す。
- 人間の野手の送球: 捕ったら [1]〜[4]塁 / [5]中継 / クリック=おまかせ（`Play.humanThrowTo`、`HUMAN_AUTO_THROW_MS` で自動）。
- 野手・走者の速さ: 走力(m/秒) × `PLAY.FIELD_SPEED_K` / `RUN_SPEED_K`。
- 捕手のサイン（`Match.signButton/ensureSign/signTarget`）: 人間の捕手は [→]球種 [↑]コース、CPU捕手は毎球自動。CPU投手は `MATCH.SIGN_FOLLOW` の確率で従い、外れると首を振る。人間投手には表示のみ。
- 人型メッシュは作成時に `lockHeadToBody`（頭だけ回る＝走り方が変、の対策。`U.call` 内で自動）。HUD は `UI_MAX_SEGMENTS` 以内に色区切りをまとめる。
- `U.call` は NaN/Infinity・巨大値・長すぎる文字列の引数を送らない（"Argument too large" 対策）、同じ id の二重 `deleteEntity` もしない。
- 原点は `CFG.FIELD.ORIGIN`、なければロビーDB、なければ「最初に入ったプレイヤーの足元（参加3秒後）」。`/buildfield` で作り直し、`/buildlobby` でロビーだけ作り直し（オーナーのみ）。ロビーは `DB_KEY_LOBBY` が古ければ自動で作り直す。
- 投球軌道（`04_pitches.js` 冒頭のコメント参照）は p=1 で必ず目標点に到達する式。到達時間 = `TIME_K / 球速`。
- 打撃判定: `e = クリック時刻 - 遅延補正 - 到達時刻`。|e|≤JUST でジャスト、≤HIT_WINDOW で当たり得る。
  カーソル正規化座標でボールとのズレを見て、芯(CORE_R)＝強い打球、ボールがカーソルより上＝フライ、下＝ゴロ。
- テンポ: 結果→次の投球 1.6 秒（HRは3秒）。投球中ボールは捕球後すぐ消去、打球は着弾/結果から 1 秒で消去。
- ボール寿命: 各フェーズ 5 秒・生成から 9 秒で強制 `deleteEntity`。`/clearballs [all]` で緊急全消去。

## 実機で要確認（ドキュメントだけでは確定できない点）

- Box メッシュの原点が中心か（`meshOffset:[0,0,0]` を明示。ずれていたら `CFG.MESH_Y_OFFSET` で補正）。
- `setEntityRotation` がメッシュ（ホームベース先端・CPU投手 Person）に効くか。
- ショップ項目で `cost` を省略したとき無料で「購入」できるか（できない場合はチャットコマンド `/mypitch` `/unlock` `/equip` で代替可能）。
- 通信遅延: `CFG.BAT.LATENCY_COMP_MS`（既定110ms）。各自 `/timing ±ms` で調整。
- World Code の文字数上限（未記載）。現在 dist は約 270KB。
- `Person` メッシュ（NPC野手・打者・走者）の向き/名札表示。
- `gameCamera` の `playerLook` 中に `getPlayerFacingInfo` がカメラの向きを返すか（返さなければ CAMERA を firstPerson に）。

## コーディング規約

- ES2017 程度で書く（`?.` / `??` / import / require / setTimeout は build.js が拒否）。
- api 呼び出しは原則 `U.call("name", [args], fallback)`。毎 tick の高頻度呼び出しのみ直接 try/catch。
- 調整値は `CFG` に置く。表示文言は日本語。
