# 黒点の部屋

Phaser 3 + Vite の横スクロールゲーム。設計は DESIGN.md を参照。

## ルール

- 個人プロジェクトなので、コミットは main に直接してよい（ブランチを切らなくてよい）
- コミットの前に `npm run check` を通す（全部屋の到達チェック＋ビルド）。失敗したらコミットしない
- 画面に出す文字には、惑星名と「太陽」を出さない（DESIGN.md「表示名」の例外を除く）
  - 部屋・玉・最初の部屋の名前は `displayRoomName` / `displayOrbName` / `displayHubName` を使い、`PLANETS[id].name` を直接画面に出さない
  - 例外は、わざと置いている手がかりだけ（一覧は DESIGN.md「表示名」）
