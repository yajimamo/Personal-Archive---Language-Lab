# フェーズ1 基本設計書

## 1. システム構成
- アーキテクチャ：SPA（Single Page Application / フロントエンド完結型）
- データ永続化：ブラウザ `localStorage`
  - キー1：`pal_works_v1`（作品データ＋二重タグ）
  - キー2：`pal_posts_v1`（擬似投稿・コメントスレッド）
- 外部連携設計（差し替え用インターフェース）：
  - `extractObjectiveTags(work)`：将来 Google Books API / TMDB API（`work.apiId` 利用）に差し替え
  - `extractEmotionTags(note)`：将来 Gemini API に差し替え
  - `generateReaderComments(post)`：将来 Gemini API に差し替え

## 2. 画面設計（2タブ構成）
- 共通ヘッダー：アプリタイトル / タブ切替（[作品ナビ・分析] [擬似投稿]） / JSON保存・読込ボタン
- 画面1：作品ナビ・分析タブ
  1. CSV取込＆サマリーバー：ファイル選択ボタン、登録件数（done件数 / notYet件数）、再分析ボタン
  2. 気分セレクター（レコメンド）：なりたい気持ちチップ / 種別フィルタ（すべて／本／映画／ドラマ）
  3. レコメンド結果エリア（3カード・表示順）：
     - 1・新規開拓：傾向から探す新規ジャンル（将来外部検索連携枠）
     - 2・積読リスト：積読・リストから（notYet）
     - 3・振り返り：過去の名作（done）
  4. 相関プロファイルエリア：「客観ジャンル × 感情タグ」上位ペアのランキングカード表示（比率バー・平均評価・タップで作品絞り込み）
  5. 作品一覧・検索・タグ編集エリア：種別/status/タグで絞り込み、各作品のタグ編集モーダル
- 画面2：擬似投稿タブ
  1. 投稿フォーム：既存作品からの選択（任意） / カテゴリ / 本文 / [投稿する]
  2. タイムライン：投稿カード（本文・タグ・仮想読者コメント2件・自分の返信欄・[英語にしてみる(Phase 2)]ボタン）

## 3. データモデル（JSON Schemaイメージ）
### Work（作品レコード）
{
  "id": "string (apiIdがある場合はapiType+apiId、なければハッシュ)",
  "title": "string",
  "note": "string",
  "category": "本 | 映画 | ドラマ | その他",
  "dateLogged": "string (YYYY/MM/DD)",
  "rate": "number (0-5)",
  "status": "done | notYet",
  "apiId": "string | null",
  "author": "string | null",
  "apiType": "book | movie | tv | none",
  "objectiveTags": ["string"], // 客観ジャンル・特徴タグ
  "emotionTags": ["string"],   // 主観感情タグ（doneかつnoteあり中心）
  "tagsEditedManually": "boolean" // 手動編集済み保護フラグ
}

### Post（擬似投稿レコード）
{
  "id": "string",
  "workId": "string | null",
  "workTitle": "string | null",
  "category": "book | movie | tv | other",
  "body": "string",
  "tags": ["string"],
  "createdAt": "ISO8601 string",
  "comments": [
    {
      "id": "string",
      "authorType": "empathy | prompt | user",
      "authorName": "string",
      "body": "string",
      "createdAt": "ISO8601 string"
    }
  ]
}

## 4. 相関・レコメンドロジック（フェーズ1簡易版）
1. 相関集計：
   - `status === "done"` の全作品について、`objectiveTags` × `emotionTags` のペア出現回数を `matrix[objTag][emoTag]` にカウントする。
2. `notYet` レコメンドスコア算出：
   - ユーザーが「なりたい気持ち（targetEmotion）」を選択した際、各 `notYet` 作品について以下でスコアを算出：
     `score = sum( matrix[tag][targetEmotion] for tag in work.objectiveTags )`
   - スコア上位の作品を「積読・リストから」枠に表示する。