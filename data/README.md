# 航空データの出典と収録条件

`catalog.json` は、各レコードの出典をたどれる初期台帳です。空港名・路線・企画期間・公式運賃の事実のみ収録し、公式ページの文章・写真は転載しません。出典元とトビゴロに提携・推奨関係はありません。

- 国際線：国土交通省「国際線就航状況」の2026年冬期・直行便（冬期初週、日本発の計画便数）を加工。[原ページ](https://www.mlit.go.jp/koku/koku_tk1_000013.html)、[直行便原表](https://www.mlit.go.jp/koku/content/002028814.xlsx)、[利用条件](https://www.mlit.go.jp/link.html)。到着は原表の都市単位。空港コードの候補は検索補助であり、空港を特定した予約情報ではありません。同一都市に複数の主要空港がある場合は都市識別子で保存します。
- 国内線：ANA公式冬期時刻表と、JAL、FDA、ジェットスター、空港、地域航空会社・自治体の運航資料を照合した初期収録。販売会社と運航会社は異なる場合があります。曜日・季節限定便を含みます。事業者全社の全路線及び現在の運航・空席を照合したものではありません。
- 空港コード：[OurAirports](https://ourairports.com/data/) のパブリックドメインデータと空港・空港運航会社の公式時刻表。IATAコードのない調布・新島・神津島はICAOコード。佐渡は調査対象に残しますが、チャーター便と定期旅客便を区別し、定期便を確認できないため路線登録していません。
- 公式運賃は航空会社が公表した指定区間・条件の下限等で、条件と追加料金を併記します。「実売価格」は特定日の予約画面で直行便・価格・税等を確認したもの専用。現在の実売確認は0日程。割引率だけ分かるセールや全体の開催実績には区間別の金額を補いません。
- 開催履歴は企画IDで重複集計を避け、同一商品・方向・課金範囲でのみ比較します。掲載した運賃は市場全体の最安値とは限りません。
- `automaticAllowed` が真の情報源を追加する前に、データの二次利用条件と自動アクセス可否を別々に確認します。真でも更新ジョブが実際に価格を収集しているとは限りません。

## 初期データの再生成

`build-seed.py` は記録済みの検証時点を再現する専用のツールです。将来の更新では、出典の有効期間・路線の変化を検証してから確認日を変更してください。Python 3 + openpyxl と Poppler が必要です。

```sh
curl -fsSL https://www.mlit.go.jp/koku/content/002028814.xlsx -o /tmp/intl.xlsx
curl -fsSL https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv -o /tmp/airports.csv
curl -fsSL https://www.ana.co.jp/guide/plan/airinfo/dom-timetable/pdf/timetable_all_20261025_20270131.pdf -o /tmp/anadom.pdf
pdftotext -layout /tmp/anadom.pdf /tmp/anadom.txt
python data/build-seed.py /tmp/intl.xlsx /tmp/airports.csv /tmp/anadom.txt
```
