# assets（静的アセット置き場）

画像・音声・データなどの静的ファイルを用途別に置く。ビルド時に `docs/HTML/assets/` へ
そのままコピーされ、各ページから `../assets/<サブ>/<ファイル>` で参照できる。

## ディレクトリ構成（用途別）
| サブ | 用途 | 例 |
|---|---|---|
| `data/` | データ（TSV/CSV/JSON 等） | `data/fanbox-posts.tsv`（FANBOX記事一覧） |
| `voices/` | 音声（応援ボイス等） | `voices/cheer-1.wav` |
| `evidence/` | タスクの証拠スクショ | `evidence/TSK-013-subscribe.png` |
| `captures/` | 画面キャプチャ集（`pnpm captures` の出力。手で編集しない） | `captures/phone/08-shop-mid.jpg` |
| `gallery/` | 生成画像・作品（学習アウトプット） | `gallery/mochizuki-nako-01.png` |

## 命名の目安
- 証拠スクショ: `evidence/<タスクID>-<内容>.png`（例: `TSK-013-subscribe.png`）
- 作品: `gallery/<題材>-<連番>.png`
- 新しい用途が増えたら、ここにサブディレクトリと行を追加する。
