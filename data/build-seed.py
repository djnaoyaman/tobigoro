"""Build attributed verified seed. Use python with openpyxl and two source files; see README."""
import csv, json, sys, pathlib, re
import openpyxl

ROOT=pathlib.Path(__file__).parent
INT='https://www.mlit.go.jp/koku/content/002028814.xlsx'
FDA='https://www.fujidream.co.jp/campaign/blackfriday2026/'
FDA_RELEASE='https://www.fujidream.co.jp/wp-content/uploads/2026/11/6dcf955add106f0cc1d39dbd0158ae09.pdf'
JAL='https://www.jal.co.jp/jp/ja/inter/fare/special_fare/index.html?121=1573D&Ma=6'
JAL_SCHEDULE='https://www.jal.co.jp/jp/ja/info/2026/inter/east-asia/second/'
OA='https://ourairports.com/data/'
STAMP='2026-12-01T01:32:00+09:00'
jp_rows='''
北海道 WKJ:稚内 RIS:利尻 MBE:紋別 MMB:女満別 SHB:中標津 KUH:釧路 AKJ:旭川 OBO:帯広 CTS:新千歳 OKD:札幌丘珠 HKD:函館 OIR:奥尻
東北 AOJ:青森 MSJ:三沢 ONJ:大館能代 AXT:秋田 HNA:花巻 SYO:庄内 GAJ:山形 SDJ:仙台 FKS:福島
関東 IBR:茨城 NRT:成田 HND:羽田 OIM:大島 MYE:三宅島 HAC:八丈島
中部 KIJ:新潟 SDS:佐渡 MMJ:松本 TOY:富山 NTQ:能登 KMQ:小松 FSZ:静岡 NGO:中部 NKM:小牧
近畿 ITM:伊丹 KIX:関西 UKB:神戸 TJH:但馬 SHM:南紀白浜
中国・四国 TTJ:鳥取 YGJ:米子 IZO:出雲 IWJ:石見 OKI:隠岐 OKJ:岡山 HIJ:広島 IWK:岩国 UBJ:山口宇部 TKS:徳島 TAK:高松 MYJ:松山 KCZ:高知
九州 FUK:福岡 KKJ:北九州 HSG:佐賀 OIT:大分 NGS:長崎 TSJ:対馬 IKI:壱岐 FUJ:福江 KMJ:熊本 AXJ:天草 KMI:宮崎 KOJ:鹿児島 TNE:種子島 KUM:屋久島 ASJ:奄美 KKX:喜界島 TKN:徳之島 OKE:沖永良部 RNJ:与論
沖縄 OKA:那覇 UEO:久米島 AGJ:粟国 MMD:南大東 KTD:北大東 MMY:宮古 SHI:下地島 TRA:多良間 ISG:石垣 OGN:与那国
'''
airports={}
jp_alias={}
for line in jp_rows.strip().splitlines():
 region,*tokens=line.split()
 for token in tokens:
  code,name=token.split(':')
  airports[code]=dict(code=code,name=name,region=region,country='JP',source=OA)
  jp_alias[name]=code
jp_alias.update({'新千歳空港':'CTS','奄美大島':'ASJ','宮古島':'MMY'})

lookup={r['iata_code']:r for r in csv.DictReader(open(sys.argv[2],encoding='utf-8',newline='')) if r['iata_code'] and r['type'] not in ('closed','heliport')}
citycodes={}
# Where the winter source says only the city, keep a market identifier, not an invented arrival airport.
# Unambiguous cities instead map to their known airport codes in public-domain OurAirports.
citylines='''アブダビ=AUH ドバイ=DXB テルアビブ=TLV ミラノ=MXP ローマ=FCO デリー=DEL ベンガルール=BLR ムンバイ=BOM ジャカルタ=CGK デンパサール=DPS
タシケント=TAS カイロ=CAI アムステルダム=AMS ケアンズ=CNS シドニー=SYD パース=PER ブリスベン=BNE メルボルン=MEL ウィーン=VIE ドーハ=DOH
カルガリー=YYC トロント=YYZ バンクーバー=YVR モントリオール=YUL シンガポール=SIN チューリッヒ=ZRH ストックホルム=ARN マドリッド=MAD コロンボ=CMB チェンマイ=CNX
バンコク=BKK+DMK コペンハーゲン=CPH イスタンブール=IST フランクフルト=FRA ミュンヘン=MUC オークランド=AKL カトマンズ=KTM ダッカ=DAC ポートモレスビー=POM
コロール=ROR ナンディ=NAN クラーク=CRK セブ=CEB マニラ=MNL ヘルシンキ=HEL パペーテ=PPT パリ=CDG バンダルスリブガワン=BWN ダナン=DAD ハノイ=HAN
ホーチミン=SGN ブリュッセル=BRU ワルシャワ=WAW マカオ=MFM クアラルンプール=KUL メキシコシティ=MEX ウランバートル=UBN ハルビン=HRB 上海=PVG+SHA 北京=PEK+PKX
南京=NKG 厦門=XMN 大連=DLC 天津=TSN 広州=CAN 成都=TFU+CTU 杭州=HGH 海口=HAK 深セン=SZX 済南=TNA 瀋陽=SHE 無錫=WUX 福州=FOC 重慶=CKG 長春=CGQ 青島=TAO
台中=RMQ 台北=TPE+TSA 高雄=KHH アトランタ=ATL グアム=GUM サイパン=SPN サンディエゴ=SAN サンフランシスコ=SFO シアトル=SEA シカゴ=ORD ダラス=DFW
デトロイト=DTW デンバー=DEN ニューアーク=EWR ニューヨーク=JFK ヒューストン=IAH ホノルル=HNL ボストン=BOS ミネアポリス=MSP ロサンゼルス=LAX ワシントンD.C.=IAD
ロンドン=LHR+LGW ソウル=ICN+GMP 大邱=TAE 清州=CJJ 済州=CJU 釜山=PUS 香港=HKG'''
for token in citylines.split():
 city,codes=token.split('=')
 citycodes[city]=codes
airlines={}
routes={}
def route(f,t,air,src,status='season-schedule',**extras):
 assert f in airports and t in airports, (f,t)
 key=f,t,air
 if key not in routes: routes[key]={'id':f'{f}-{t}-{air}', 'from':f,'to':t,'destination':airports[t]['name'],'region':airports[t]['region'],'airline':air,'source':src,'status':status,'isDirect':True,**extras}
 return routes[key]
def foreign(code,name,region,country,candidates=None,**kwargs):
 data=lookup.get(code,{})
 airports.setdefault(code,dict(code=code,name=name,region=region,country=data.get('iso_country',country),countryName=country,source=OA if data else INT,codeType='iata' if data else 'city-market',**kwargs))
 if candidates: airports[code]['airportCandidates']=candidates
total_source_rows=0
for raw in list(openpyxl.load_workbook(sys.argv[1],data_only=True).active.values)[2:]:
 origin,region,country,city,airline,name,weekly=raw
 if not city or not (isinstance(weekly,(float,int)) and weekly>0): continue
 total_source_rows+=1
 f=jp_alias[origin]
 candidates=citycodes[city].split('+')
 t=candidates[0] if len(candidates)==1 else 'CITY-'+candidates[0]
 foreign(t,city,region,country,candidates if len(candidates)>1 else None,airportCodeConfidence='city-source; exact terminal not provided')
 airline=str(airline).strip()
 airlines.setdefault(airline,dict(code=airline,name=name,source=INT))
 r=route(f,t,airline,INT,validFrom='2026-10-25',validUntil='2027-03-27',destinationScope='city',sourceBasis='国土交通省の冬期初週データ。現在の運航・空席は航空会社で確認。',weeklyFlights=0,countryName=country,scope='international')
 r['weeklyFlights']+=weekly
for c,n,u in [('JH','フジドリームエアラインズ',FDA),('JL','日本航空',JAL),('GK','ジェットスター・ジャパン','https://files.jetstar.com/api/public/content/20261113'),('BC','スカイマーク','https://www.skymark.co.jp/ja/news/detail/1196186_1625.html'),('FW','IBEXエアラインズ','https://www.ibexair.co.jp/assets/20261110_saleinfo.pdf'),('NH','全日本空輸','https://www.ana.co.jp/ja/jp/domestic/theme/timesale/sale/?budget=00&dep=tyo')]:
 airlines.setdefault(c,dict(code=c,name=n,source=u))
sources=[
 dict(id='mlit-international-winter26',name='国土交通省 国際線就航状況・2026年冬期',title='国土交通省 国際線就航状況・2026年冬期',url='https://www.mlit.go.jp/koku/koku_tk1_000013.html',dataUrl=INT,license='PDL1.0',terms='https://www.mlit.go.jp/link.html',note='国土交通省の直行便データをトビゴロが加工。冬期第1週の日本発計画便数。到着地は都市単位の原表から推定した空港コードまたは都市識別子で、実際の到着空港及び運航・空席の保証ではありません。',kind='schedule',automaticAllowed=True,checkedAt=STAMP),
 dict(id='ourairports',name='OurAirports オープンデータ',title='OurAirports オープンデータ',url=OA,dataUrl='https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv',license='Public domain',terms=OA,note='空港コード補助。路線の運航を示すものではありません。',kind='airport-metadata',automaticAllowed=True,checkedAt=STAMP),
 dict(id='fda-blackfriday-2026',name='FDA ブラックフライデー2026',title='FDA ブラックフライデー2026',url=FDA,note='公式発表の運賃と対象日のみ要約。空席を確認した実売価格ではない。',kind='campaign',automaticAllowed=False,checkedAt=STAMP),
 dict(id='fda-blackfriday-2026-release',name='FDA 公式発表 2026年11月18日',title='FDA 公式発表 2026年11月18日',url=FDA_RELEASE,kind='campaign',automaticAllowed=False,checkedAt=STAMP),
 dict(id='jal-taipei-special',name='JAL 台北スペシャル運賃',title='JAL 台北スペシャル運賃',url=JAL,kind='campaign',automaticAllowed=False,checkedAt=STAMP),
 dict(id='jal-winter-flights',name='JAL 東アジア線 2026年冬ダイヤ',title='JAL 東アジア線 2026年冬ダイヤ',url=JAL_SCHEDULE,kind='schedule',automaticAllowed=False,checkedAt=STAMP),
]
offers=[]
history=[]
def fare(f,t,a,price,title,event,ss,se,ts,te,src,conditions,target=offers,**kwargs):
 assert f in airports and t in airports and a in airlines
 target.append(dict(id=f'{event}-{f}-{t}',eventId=event,**{'from':f},to=t,destination=airports[t]['name'],airline=a,price=price,currency='JPY',kind='official-sale',status='active' if target is offers else 'ended',title=title,saleStart=ss,saleEnd=se,travelStart=ts,travelEnd=te,source=src,checkedAt=STAMP,conditions=conditions,**kwargs))
fdarows='''NKM AOJ 7500
NKM HNA 7500
NKM GAJ 7500
NKM KIJ 7500
NKM IZO 7500
NKM KCZ 7500
NKM FUK 9000
NKM KMJ 8500
NGO KCZ 7500
NGO KMJ 8500
FSZ CTS 8200
FSZ FUK 7900
FSZ KOJ 9500
MMJ CTS 12000
MMJ UKB 6500
MMJ FUK 14000
CTS GAJ 7500
CTS KIJ 5800
CTS FUK 10000
FUK HNA 9000
FUK SDJ 9000
FUK KIJ 9000'''
for line in fdarows.splitlines():
 f,t,p=line.split()
 for f,t in [(f,t),(t,f)]:
  route(f,t,'JH',FDA,'carrier-listed',scope='domestic',sourceBasis='公式運賃表に掲載された対象区間。搭乗日別の運航は未照会。')
  fare(f,t,'JH',int(p),'FDA ブラックフライデー メンバーズプライス','fda-bf-2026','2026-11-25T11:00:00+09:00','2026-12-01T23:59:59+09:00','2026-12-14','2027-02-28',FDA,'FDA会員限定・片道。燃油特別付加運賃、一部空港の施設使用料は別。年末年始除外、座席数限定。',tripType='oneWay',inclTaxes=False,priceBasis='official-base',exclusions=[{'from':'2026-12-26','to':'2027-01-04'}])
foreign('TPE','台北（桃園）','アジア','台湾')
for f,p in [('NRT',64000),('NGO',68000)]:
 route(f,'TPE','JL',JAL_SCHEDULE,'season-schedule',validFrom='2026-10-25',validUntil='2027-03-27',destinationScope='airport',scope='international')
 fare(f,'TPE','JL',p,'JAL 台北 スペシャル運賃','jal-taipei-o-2026','2026-09-02T00:00:00+09:00','2026-12-22T23:59:59+09:00','2026-09-05','2027-03-27',JAL,'往復の下限目安。燃油特別付加運賃込み、航空保険特別料金・施設使用料など別。3日前までに購入。適用便限定。',tripType='roundTrip',inclTaxes=False,priceBasis='official-base',isFromPrice=True,additionalSource=JAL_SCHEDULE)
ANA_DOM='https://www.ana.co.jp/guide/plan/airinfo/dom-timetable/pdf/timetable_all_20261025_20270131.pdf'
if len(sys.argv)>3:
 ana_alias={**jp_alias,'オホーツク紋別':'MBE','五島福江':'FUJ','名古屋（中部）':'NGO','大阪（伊丹）':'ITM','大阪（神戸）':'UKB','大阪（関西）':'KIX','大館能代':'ONJ','札幌（新千歳）':'CTS','東京（成田）':'NRT','東京（羽田）':'HND','根室中標津':'SHB','沖縄（那覇）':'OKA','萩・石見':'IWJ'}
 for line in pathlib.Path(sys.argv[3]).read_text().splitlines():
  for pair in re.split(r'\s{2,}',line.strip()):
   if not re.fullmatch(r'[\w（）・]+→[\w（）・]+', pair): continue
   left,right=pair.split('→')
   f,t=ana_alias[left],ana_alias[right]
   route(f,t,'NH',ANA_DOM,scope='domestic',validFrom='2026-10-25',validUntil='2027-01-31',sourceBasis='ANAが販売する掲載路線。運航は提携会社の場合あり。日別の運航は未照会。')
 sources.append(dict(id='ana-domestic-winter26',name='ANA国内線 冬期時刻表',title='ANA国内線 冬期時刻表',url=ANA_DOM,kind='schedule',automaticAllowed=False,note='運航会社が提携会社の場合がある。対象は2027年1月31日までの掲載ダイヤ。',checkedAt=STAMP))

GK_FEES='https://files.jetstar.com/api/public/content/gk_fee_table_26'
for pair in 'NRT-AKJ FUK-CTS KIX-CTS NRT-CTS NGO-FUK NRT-FUK NRT-KCZ NRT-KIX KIX-OKA NRT-KMI NRT-KMJ NRT-KOJ NRT-MYJ NGO-OKA NRT-NGS NRT-OIT NRT-OKA NRT-TAK'.split():
 f,t=pair.split('-')
 for f,t in [(f,t),(t,f)]:
  route(f,t,'GK',GK_FEES,'carrier-listed',scope='domestic',sourceBasis='2026年11月21日発効の公式路線別料金表。搭乗日別の運航は未照会。')

FDA_PAST='https://www.fujidream.co.jp/campaign/blackfriday2025/'
FDA_PAST_RELEASE='https://www.fujidream.co.jp/company/press/doc/251118.pdf'
JAL_PAST='https://www.jal.co.jp/jp/ja/dom/special/timesale/?nonTarget=timesale'
JET_PAST='https://files.jetstar.com/api/public/content/20261113'
FDA_2024='https://www.fujidream.co.jp/company/press/doc/241121.pdf'
FD2025='NKM-AOJ-8500 NKM-HNA-9500 NKM-GAJ-8800 NKM-KIJ-8800 NKM-FUK-9800 NKM-KMJ-9800 NKM-IZO-8500 NGO-IZO-8500 NKM-KCZ-8800 NGO-KCZ-8800 FSZ-CTS-10000 FSZ-IZO-8800 FSZ-FUK-9800 FSZ-KOJ-10000 MMJ-CTS-12500 MMJ-UKB-7000 MMJ-FUK-14500 CTS-GAJ-7800 CTS-KIJ-9000 FUK-CTS-14800 FUK-HNA-16500 FUK-SDJ-14800 FUK-KIJ-11000'
for row in FD2025.split():
 f,t,p=row.split('-')
 for f,t in [(f,t),(t,f)]:
  fare(f,t,'JH',int(p),'FDA ブラックフライデー2025','fda-bf-2025','2025-11-25T09:00:00+09:00','2025-11-30T23:59:59+09:00','2025-12-15','2026-02-28',FDA_PAST,'FDA会員限定・片道。2025年に公表された運賃。追加料金あり。',target=history,tripType='oneWay',inclTaxes=False,priceBasis='official-base',additionalSource=FDA_PAST_RELEASE,campaignFamily='black-friday')
for t,p in [('CTS',11000),('ITM',9460),('FUK',12210),('OKA',11440)]:
 fare('HND',t,'JL',p,'JAL 国内航空券ブラックフライデー2026','jal-dom-bf-2026','2026-11-18T00:00:00+09:00','2026-11-18T23:59:59+09:00','2026-12-01','2027-01-31',JAL_PAST,'一般販売分・片道。11月17日はJMB会員先行。対象空港の施設使用料別、座席数限定。',target=history,tripType='oneWay',inclTaxes=False,priceBasis='official-base',isFromPrice=True,campaignFamily='black-friday')

campaigns=[
 dict(id='jetstar-bf-2026',eventId='jetstar-bf-2026',campaignFamily='black-friday',title='ジェットスター ブラックフライデー2026',airline='GK',saleStart='2026-11-20T12:00:00+09:00',saleEnd='2026-11-26T16:59:59+09:00',status='ended',kind='official-sale',source=JET_PAST,checkedAt=STAMP,note='国内線 3,696円〜、アジア線 7,696円〜、豪州線 24,696円〜の方面別公表下限。特定路線の検証済み価格ではない。'),
 dict(id='fda-bf-2024',eventId='fda-bf-2024',campaignFamily='black-friday',title='FDA ブラックフライデー2024',airline='JH',saleStart='2024-11-22',saleEnd='2024-11-29',status='ended',kind='campaign-window',source=FDA_2024,checkedAt=STAMP,note='企画全体の開催期間。2025年・2026年とは運賃商品の内容が異なり、価格比較対象外。'),
]
for record in offers+history:
 if record['eventId']=='fda-bf-2026': record['campaignFamily']='black-friday'

updates=[]
SKY_NEWS='https://www.skymark.co.jp/ja/company/press/pdf/__icsFiles/afieldfile/2026/11/27/press_1127_1.pdf'
for t in ('UKB','FUK','KOJ','OKA'):
 updates.append(dict(id='bc-extra-hnd-'+t,title='スカイマーク 羽田―'+airports[t]['name']+' 冬の臨時便',**{'from':'HND'},to=t,airline='BC',kind='extra-service',publishedAt='2026-11-27',source=SKY_NEWS,summary='2026年12月・2027年1月の対象日限定。羽田発着の計4区間・28便。'))
JAL_WINTER='https://press.jal.co.jp/ja/release/202608/009668.html'
updates.append(dict(id='jal-itm-obo-launch',title='JAL 伊丹―帯広 12月に新規開設',**{'from':'ITM'},to='OBO',airline='JL',kind='new-route',publishedAt='2026-08-18',source=JAL_WINTER,summary='JALの冬ダイヤ発表で12月から新設。詳しい運航日は航空会社の最新情報をご確認ください。'))
for f,t in [('ITM','OBO'),('ITM','AKJ'),('ITM','MMB'),('HND','ITM'),('HND','CTS'),('HND','FUK'),('HND','OKA')]:
 for f,t in [(f,t),(t,f)]:
  route(f,t,'JL',JAL_WINTER if t in ('OBO','AKJ','MMB','FUK','OKA') or f in ('OBO','AKJ','MMB','FUK','OKA') else JAL_PAST,'carrier-listed',scope='domestic',sourceBasis='JAL公式の路線計画または価格対象路線。日別の運航は未照会。')

for id_,title,url,kind in [
 ('jetstar-2026-nov-routes','ジェットスター 国内線路線別料金表',GK_FEES,'schedule'),
 ('fda-bf-2025','FDA ブラックフライデー2025',FDA_PAST,'campaign'),
 ('fda-bf-2024','FDA ブラックフライデー2024',FDA_2024,'campaign'),
 ('jal-dom-bf-2026','JAL 国内ブラックフライデー2026',JAL_PAST,'campaign'),
 ('jetstar-bf-2026','ジェットスター ブラックフライデー2026',JET_PAST,'campaign'),
 ('skymark-extra-2026-w','スカイマーク 臨時便発表',SKY_NEWS,'schedule'),
 ('jal-winter-2026','JAL 下期の路線便数計画',JAL_WINTER,'schedule')]:
 sources.append(dict(id=id_,name=title,title=title,url=url,kind=kind,automaticAllowed=False,checkedAt=STAMP))

# Regional timetable coverage. Airport pairs are directional in the generated data.
def regional(code,name,source,pairs,note,start=None,end=None):
 airlines.setdefault(code,dict(code=code,name=name,source=source))
 sources.append(dict(id='regional-'+code.lower(),name=name+' 公式路線情報',title=name+' 公式路線情報',url=source,kind='schedule',automaticAllowed=False,checkedAt=STAMP))
 for pair in pairs.split():
  a,b=pair.split(':')
  for f,t in [(a,b),(b,a)]:
   r=route(f,t,code,source,'carrier-listed',scope='domestic',sourceBasis=note)
   if start: r['validFrom']=start
   if end: r['validUntil']=end

for code,name,region,codeType in [('RJTF','調布','関東','icao'),('RJAN','新島','関東','icao'),('RJAZ','神津島','関東','icao'),('HTR','波照間','沖縄','iata')]:
 airports[code]=dict(code=code,name=name,region=region,country='JP',source=OA,codeType=codeType)

regional('HC','北海道エアシステム','https://www.jal.co.jp/jp/ja/dom/special/hokkaido/2chiiki/index.html',
 'OKD:KUH OKD:HKD OKD:MMB OKD:SHB OKD:RIS OKD:OIR HKD:OIR','JALグループ北海道公式路線案内。曜日・期間は運航会社へ確認。')
regional('3X','日本エアコミューター','https://www.jac.co.jp/network/',
 'KOJ:TNE KOJ:KUM KOJ:KKX KOJ:ASJ KOJ:TKN KOJ:OKE KOJ:RNJ KOJ:FUK KOJ:MYJ KUM:ITM KUM:FUK KKX:ASJ ASJ:TKN TKN:OKE OKE:OKA TJH:ITM OKI:IZO FUK:IZO',
 '運航会社公式路線図。季節・曜日による変更は運航会社の最新情報へ。')
regional('CUK','新中央航空','https://central-air.co.jp/schedule-fee.html',
 'RJTF:OIM RJTF:MYE RJTF:RJAN RJTF:RJAZ','公式時刻表。IATAコードのない調布・新島・神津島はICAOコード表記。')
regional('BV','トキエア','https://tokiair.com/schedules/',
 'KIJ:OKD KIJ:NGO KIJ:UKB','公式運航スケジュール。運航日は路線によって異なる。','2026-12-01','2027-03-27')
regional('JL','日本航空','https://www.shirahama-airport.jp/','HND:SHM','南紀白浜空港公式ダイヤ。','2026-10-25','2027-01-04')
regional('RC','琉球エアーコミューター','https://www.pref.okinawa.lg.jp/machizukuri/dorokotsu/1012558/1012560/1012568.html',
 'OKA:UEO OKA:MMY OKA:OGN MMY:ISG MMY:TRA ISG:OGN','沖縄県公式路線一覧。搭乗日別の運航は未照会。')
regional('NU','日本トランスオーシャン航空','https://www.pref.okinawa.lg.jp/machizukuri/dorokotsu/1012558/1012560/1012568.html',
 'OKA:UEO OKA:MMY OKA:ISG','沖縄県公式路線一覧。搭乗日別の運航は未照会。')
for pair in ('OKA:MMD','OKA:KTD'):
 a,b=pair.split(':')
 for f,t in [(a,b),(b,a)]:
  route(f,t,'RC','https://vill.kitadaito.okinawa.jp/kankou/access.html','carrier-listed',scope='domestic',sourceBasis='曜日によって別の島を経由するため、直行便のある日のみ対象。日別の公式運航を要確認。')
MSJ='https://misawa-airport.co.jp/flight-departure/'
sources.append(dict(id='misawa-winter-2026',name='三沢空港 冬期公式時刻表',title='三沢空港 冬期公式時刻表',url=MSJ,kind='schedule',automaticAllowed=False,checkedAt=STAMP))
for t in ('HND','ITM','OKD'):
 for f,t in [(t,'MSJ'),('MSJ',t)]:
  route(f,t,'JL',MSJ,'carrier-listed',scope='domestic',validFrom='2026-10-25',validUntil='2027-01-04',sourceBasis='三沢空港公式時刻表に掲載されたJAL販売便。一部の運航は提携会社、運航日は路線ごとに異なる。')
regional('DAK','第一航空','https://dai1air.com/','OKA:AGJ ISG:TRA ISG:HTR','運航会社・空港の公式時刻表。季節・曜日にご注意ください。')

for code,name,event,src,start,end,note in [
 ('SQ','シンガポール航空','sq-wanderlust-2026','https://www.singaporeair.com/ja_JP/jp/plan-travel/local-promotions/sq-wanderlust/','2026-11-27T10:00:00+09:00','2026-12-07T23:59:59+09:00','公式セール期間。直接就航のシンガポール・成田発ロサンゼルス対象便あり。会員・便・日程で条件が異なり、具体的な日程の実売額は未確認。'),
 ('AK','エアアジア','airasia-anniversary-2026','https://newsroom.airasia.com/news/airasia-celebrates-its-25th-birthday-with-25-off-all-seats-on-all-flights','2026-11-30','2026-12-08','公式発表で対象便の片道基本運賃25%オフ。日本発の対象便と総額は予約画面で確認。路線別の実売額は未確認。'),
]:
 airlines.setdefault(code,dict(code=code,name=name,source=src))
 title={'SQ':'シンガポール航空 Wanderlust','AK':'エアアジア 25周年セール'}[code]
 campaigns.append(dict(id=event,eventId=event,title=title,airline=code,saleStart=start,saleEnd=end,status='active',kind='campaign-window',source=src,checkedAt=STAMP,note=note))
 sources.append(dict(id=event,name=title,title=title,url=src,kind='campaign',automaticAllowed=False,checkedAt=STAMP))

RECONCILED_AT='2026-12-01T07:40:00+09:00'
AIRASIA_JP='https://www.airasia.com/promotions/jp/ja/'
TOKI_NOTICE='https://tokiair.com/news/7016/'
GK_TIMETABLE='https://www.jetstar.com/jp/ja/help/flight-schedules'
airasia=next(c for c in campaigns if c['id']=='airasia-anniversary-2026')
airasia.update(source=AIRASIA_JP,checkedAt=RECONCILED_AT,travelStart='2027-01-11',travelEnd='2027-10-30',
               note='日本向け掲載路線の搭乗期間は2027年1月11日〜10月30日。バンコク、クアラルンプール、台北行きの対象都市は日本向け公式ページへ。グループの25%割引は片道基本運賃が対象。円表示の総額と終了時刻は未確認。',
               campaignFamily='airasia-anniversary')
next(x for x in sources if x['id']==airasia['id']).update(url=AIRASIA_JP,checkedAt=RECONCILED_AT)
updates.extend([
 dict(id='toki-ki-j-ukb-daily',title='トキエア 新潟―神戸 12月1日から毎日運航',**{'from':'KIJ'},to='UKB',airline='BV',kind='extra-service',source=TOKI_NOTICE,summary='2026年12月1日から。最新の運航便は公式時刻表で確認してください。',publishedAt='2026-08-06'),
 dict(id='toki-kij-ngo-increase',title='トキエア 新潟―中部 12月5日から増便',**{'from':'KIJ'},to='NGO',airline='BV',kind='extra-service',source=TOKI_NOTICE,summary='2026年12月5日から増便。期間ごとに運航ダイヤが異なります。',publishedAt='2026-08-06'),
 dict(id='jetstar-oka-khh-launch',title='ジェットスター・ジャパン 那覇―高雄 12月6日就航',**{'from':'OKA'},to='KHH',airline='GK',kind='new-route',source=GK_TIMETABLE,summary='公式時刻表では2026年12月6日運航開始。就航日と搭乗日別の便は公式サイトで確認してください。',checkedAt=RECONCILED_AT),
])
for id_,name,url in [('toki-winter-2026-notices','トキエア 冬ダイヤ告知',TOKI_NOTICE),('jetstar-winter-2026-notices','ジェットスター 時刻表',GK_TIMETABLE)]:
 sources.append(dict(id=id_,name=name,title=name,url=url,kind='schedule',automaticAllowed=False,checkedAt=RECONCILED_AT))
data = {'schemaVersion':1,'asOf':STAMP,'updatedAt':RECONCILED_AT,'airports':list(airports.values()),'airlines':list(airlines.values()),'routes':list(routes.values()),'offers':offers,'history':history,'campaigns':campaigns,'updates':updates,'sources':sources,
'coverage': {'internationalSourceRows':total_source_rows,'japanOriginAirports':len({r['from'] for r in routes.values()}),'japanCatalogAirports':sum(a['country']=='JP' for a in airports.values()),'coveredInternationalOriginAirports':len({r['from'] for r in routes.values() if r['scope']=='international'}),'coveredDomesticOriginAirports':len({r['from'] for r in routes.values() if r['scope']=='domestic'}),'airlineRouteRows':len(routes),'directionalMarkets':len({(r['from'],r['to']) for r in routes.values()}),'verifiedFareDates':0,'historicSaleEvents':len({r['eventId'] for r in history+campaigns if r['status']=='ended'}),'domestic':'初期収録：運航会社の公式資料で確認した定期路線。全社の冬期網は未照合。','international':'2026年冬期の直行版。国土交通省初週計画。到着都市単位、実際の発着空港は航空会社の便別情報へ。'}}
(ROOT/'catalog.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print({k:len(data[k]) for k in ('airports','airlines','routes','offers','history','sources')})
