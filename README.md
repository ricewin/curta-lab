# クルタ計算機 3D（curta-lab）

1940年代の名機「クルタ計算機 Type I」を、3Dグラフィックと操作音で再現したWebアプリです。
実機と同じ操作——セットレバーで数を置き、ハンドルを回して計算する——をブラウザー上で体験できます。
歯車が噛み合って動く透視・分解ビューと、歴史や仕組みを学べる学習モードを搭載しています。

## 機能

### 自由計算モード

- **実機準拠の計算機構** — 8桁のセットレバー、11桁の結果レジスター、6桁の回転カウンター
- **ハンドル操作** — ハンドルを回すと加算、引き上げて回すと9の補数による減算
- **キャリッジ移動** — 上部リングを回して桁を10倍ずつシフトし、かけ算に対応
- **反転レバー** — 背面のレバーを下げると回転カウンターの増減が反転し、引き算による割り算で商を数えられます
- **クリアレバー** — メニューから結果レジスター／回転カウンター／両方をゼロリセット。3Dのレバーを直接ドラッグして回すこともでき、一回転で両方をクリアします
- **実機に合わせた機構の動き** — 数字ダイヤルは常に前進回転し、桁上がり・デテント（球とスパイダースプリング）・底部の爪とローラーまで連動します。動作中は安全機構（インターロック）で他の操作が固定されます
- **操作音** — ハンドルやレバーの機械音を再現（オン／オフ切り替え可能）

### 学習モード

- **歴史** — クルト・ヘルツシュタルクの構想から、極限環境での設計完成、リヒテンシュタインでの製品化、ラリー競技での活躍まで
- **仕組みのレッスン** — 段付き歯車（ライプニッツ車）、9の補数による減算、キャリッジ移動とかけ算、桁上がりとクリアレバー、反転レバーと割り算の5レッスンを、カメラアングル・透視・分解と連動したデモ付きで解説
- **チャレンジ** — お題の式を実際にクルタで計算する練習問題（ヒント・手順付き）

### 3Dビュー

- **表示スタイル** — 外観／透視（外装の透明度調整）／分解（分解幅調整）の3種
- **学習モードの視点切替** — 歴史や仕組みの選択に応じて、全体・ドラム・キャリッジ・ハンドル・レジスター・側面などの視点へ自動切替
- **ジェスチャー** — ドラッグで回転、ハンドルをタップで計算、クリアレバーをドラッグして消去、反転レバーをタップで切り替え

## 技術構成

- **言語 / フレームワーク**: TypeScript + React 19
- **3D描画**: Three.js（実機CADモデル由来の詳細メッシュを遅延読み込み。読み込み前・失敗時は、同じモデルから内部機構を省略して軽量化したプレースホルダーを表示）
- **ビルド**: Vite 8 + Tailwind CSS 4
- **アイコン**: lucide-react
- **フォント**: Shippori Mincho / Zen Kaku Gothic New / IBM Plex Mono

## 開発

```bash
# 依存関係のインストール
bun install   # または npm install

# 開発サーバー（http://localhost:3000）
bun run dev

# 型チェック
bun run lint

# 本番ビルド
bun run build
```

> `.env.example` に `GEMINI_API_KEY` と `APP_URL` の項目がありますが、現在のアプリ本体のコードでは使用していません。環境変数なしで起動・ビルドできます。

## プロジェクト構成

```
src/
├── App.tsx                  # モード切り替えと全体の状態管理
├── components/
│   ├── CurtaViewport.tsx    # 3Dビューポート（Three.js描画・ジェスチャー）
│   ├── CalculatorDock.tsx   # 操作パネル（レバー、ハンドル、キャリッジ、クリア）
│   ├── LearningSheet.tsx    # 学習モード（歴史・レッスン・チャレンジ）
│   └── ModeHeader.tsx       # ヘッダー（モード選択、結果表示、音量）
├── engine/
│   ├── curtaStepModel.ts    # 実機CADモデル由来メッシュの読み込みと機構アニメーション
│   ├── curtaPhase.ts        # クランク角に同期した桁・桁上がり・クリアの位相
│   ├── curtaMath.ts         # 計算ロジック（補数、桁上がりなど）
│   ├── curtaAudio.ts        # 操作音の生成
│   └── curta-lite.b64.txt   # 初期表示用プレースホルダーモデル（詳細モデルの派生）
├── assets/
│   └── curta.manifest.json  # 部品と可動ノードの対応表
├── data/
│   └── lessons.ts           # 歴史・レッスン・チャレンジのコンテンツ
└── types/
    └── curta.ts             # 型定義（状態、表示スタイル、カメラ等）
```

## クルタ計算機について

クルタ計算機は、オーストリアの技術者クルト・ヘルツシュタルクが設計した手回し式の機械式計算機です。
Type I は8桁の入力・11桁の結果・6桁の回転カウンターを持ち、加減乗除が可能でした。
直径約5cm・高さ約8.5cmの円筒形ボディに数百点の部品が収められ、「数学の胡椒挽き」とも呼ばれました。

## クレジット

3Dモデルは、Darren Lee さんが GrabCAD で公開している
[Curta Type I](https://grabcad.com/library/curta-type-i-1) のCADモデルを、
作者の許可を得て使用しています。STEPデータを変換した派生メッシュ
（`public/models/curta.glb.b64.txt`、約61.9万ポリゴン）を同梱し、
初期表示を軽くするため遅延読み込みしています。初期表示用の
プレースホルダー（`src/engine/curta-lite.b64.txt`）も同じモデルの派生です。

モデルデータの権利は原作者に帰属し、本リポジトリのコードに適用される
ライセンスの対象には含まれません。モデルを再利用する場合は、
原作者へのクレジットと上記リンクの記載をお願いします。

## License

The original source code of this project is licensed under the
MIT License. See the [LICENSE](LICENSE) file for details.

### Third-Party 3D Assets

The Curta Type I 3D model used in this project is derived from a
CAD model created by Darren Lee and published on GrabCAD:

https://grabcad.com/library/curta-type-i-1

This includes the model data in `public/models/` and
`src/engine/curta-lite.b64.txt`, as well as any modified,
optimized, or simplified derivatives of the original model.

These 3D assets are **not** covered by this project's MIT
License. All rights to the original model remain with Darren Lee
and any other respective rights holders.

Permission to use the model in this project was granted to the
project author by Darren Lee. This permission does not extend to
third parties: use, modification, redistribution, or commercial
use of these 3D assets by others requires the applicable
permission from the original rights holders.

The MIT License applies only to the original source code
authored for this project. Third-party libraries and dependencies
remain under their respective licenses.
