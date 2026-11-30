# トビゴロの公開・更新

- 公開リポジトリの Pages 設定は **GitHub Actions**。main の push と手動実行、00:07 / 09:07 / 12:07 / 18:07 / 21:07 JST の定時実行で公開用サイトを組み立てます。PR は検査のみ。標準の公開リポジトリ GitHub ホストランナーに限定し、有料 API、独自ドメイン、SaaS の購読はありません。
- 日付の切り替わり、朝、昼休み、夕方、夜に定時確認します。販売開始と終了が公式に公表されているものは、事前に確認・登録し、閲覧時の日本時間で表示を切り替えます。ページを開いたままの場合は最大約1分ごと（前面のとき）および再表示時に反映。新しい情報は、承認済みデータの main 反映で定時を待たず更新します。新規の価格・空席の発見や、GitHub の実行時刻を保証するものではありません。
- 手元で `node scripts/build.mjs && node --test scripts/test.mjs`。`BUILD_AS_OF` をオフセット付き ISO 時刻に設定すると同じ時点の状態を再検証できます。`dist/` が公開物です。ブラウザ確認は `node scripts/browser.mjs`（Playwright 1.64.1、Chromium / WebKit）。Playwright を別ディレクトリに入れる場合は `PLAYWRIGHT_MODULE` にその `node_modules/playwright/index.mjs` の絶対パスを指定します。実機検査ではありません。
- `node scripts/source-check.mjs` は自動照会可能と明示した国土交通省・OurAirports の固定公開資料に HEAD を行い、応答・Last-Modified を記録します。国土交通省の公開目次にも1回だけアクセスし、新版の直行便表が見つかればレビュー候補に追加します。データの自動差し替えや、価格・空席・運航の変化の断定はしません。自動で航空会社の予約画面やキャンペーン HTML を巡回しません。予約情報を取得する契約・書面の許諾・制限がある場合は、別アダプターを作る前に範囲を確認します。
- 公式サイトに新しい案件が出たら、販売期間・搭乗期間・除外日・総額の条件・公式 URL を人が照合してから、`data/catalog.json` を編集するか、`data/approved-updates/*.json` に確定差分を置きます。差分は次の構造です（以下はフィールドの説明であり、価格データではありません）。
  - `schema: 1`、`approved: true`、`verifiedAt`（検証日時）、`source`（一次資料の HTTPS URL）、`evidence`（確認箇所・適用条件の簡潔な記録）。
  - `changes` 配列。各行に `section`（offers / history / routes）、`operation`（add / replace）、`value`（data/catalog.json と同じ型の完全なレコード。source は上記と同じ URL）。識別は offers/history の id、routes の出発地・到着地・運航会社。重複、同じレコードへの複数差分、未承認、証拠のない更新、時刻逆転は公開を止めます。長期的にはマージ済み差分を台帳に統合し、その差分ファイルを取り除きます。
- 収集状況は `data/health.json`、処理結果はワークフローのログ、サイトの告知下書きは `dispatch/drafts.json`、購読用 RSS は `feed.xml`。SNS 及びメルマガは下書きだけで、認証や販促契約なしで送信したとは扱いません。メールアドレスなどの個人情報は保存しません。
- GitHub Pages と GitHub Actions は規約の範囲で利用します。Pages は商取引を主とする事業用途の無料ホストではありません。広告・アフィリエイト・販売は試作の対象外です。開始前に GitHub の利用条件と別ホスティングを確認します。Actions のスケジュールは公開リポジトリの無活動が 60 日続くと停止することがあり、時刻も保証されません。
- 公開確認は本番 URL と data/health.json、data/catalog.json、sitemap.xml、feed.xml を確認し、GitHub の Actions 出力と照合。登録数・運航・実売価格をサイト上の表示のみで確認済みとしません。

公式資料：[GitHub Pages 制限](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) ／ [GitHub Actions の費用](https://docs.github.com/en/actions/concepts/billing-and-usage) ／ [GitHub Actions のスケジュール](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。
