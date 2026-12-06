'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const form = byId('filters');
  const $ = name => form.elements.namedItem(name);
  const fmt = new Intl.NumberFormat('ja-JP');
  const jst = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit'});
  const timeJst = new Intl.DateTimeFormat('ja-JP', {timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const sale = row => row.kind === 'official-sale';
  const campaign = row => sale(row) || row.kind === 'campaign-window';
  const live = row => row.kind === 'live-fare';
  const yen = row => typeof row.price === 'number' && Number.isFinite(row.price) && row.price > 0 && (row.currency || 'JPY') === 'JPY';
  const sourceUrl = source => {
    if (!source) return null;
    try { const u = new URL(typeof source === 'string' ? source : source.url); return ['https:', 'http:'].includes(u.protocol) ? u.href : null; } catch { return null; }
  };
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
  const empty = message => el('p', message, 'empty');
  const a = (label, href, cls) => { const e = el('a', label, cls); e.href = href; if(/^https?:\/\//.test(href||'')){e.target='_blank';e.rel='noopener noreferrer';} return e; };
  const entries = (list, message, render) => { if (!list.length) return empty(message); const ul = el('ul', null, 'mini-list'); for (const item of list) ul.appendChild(render(item)); return ul; };
  const plainLi = text => el('li', text);
  const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v)) ? v.slice(0,10) : '';
  const at = (v, end = false) => date(v) ? Date.parse(v.length === 10 ? v + (end ? 'T23:59:59+09:00' : 'T00:00:00+09:00') : v) : NaN;
  const asDate = d => date(d).replaceAll('-', '/');
  const text = x => String(x ?? '');
  const normalize = x => text(x).normalize('NFKC').toLocaleLowerCase('ja-JP').trim();
  const all = (catalog, key) => Array.isArray(catalog?.[key]) ? catalog[key].filter(x => x && typeof x === 'object') : [];
  const byCode = rows => new Map(rows.filter(x => x.code).map(x => [x.code,x]));
  const dataset = {airports:[],airlines:[],routes:[],offers:[],history:[],campaigns:[],sources:[],news:[],updates:[],holidays:[]};
  let flights = {airports:new Map(),airlines:new Map()}, currentLimit = 18, offerLimit = 8, failed = false, health = null, loaded = false;
  const code = value => text(value).replace(/^CITY-/, '');
  const cityOnly = row => row.destinationScope === 'city' || text(row.to).startsWith('CITY-');
  const aliases = row => (Array.isArray(row.airportCandidates) ? row.airportCandidates : []).map(x=>typeof x==='string'?x:[x?.code,x?.iata,x?.name].filter(Boolean).join(' ')).join(' ');
  const isJapaneseOrigin = x => !x.country || x.country === 'JP' || x.country === '日本';
  const japaneseOrigins = () => [...flights.airports.values()].filter(isJapaneseOrigin);
  const trip = row => row.tripType === 'roundTrip' ? '往復' : row.tripType === 'oneWay' ? '片道' : '';
  const carrier = row => row.airlineName || flights.airlines.get(row.airline)?.name || row.airline || '航空会社未記録';
  const town = row => row.destination || flights.airports.get(row.to)?.name || row.to || '行き先未記録';
  const origin = row => flights.airports.get(row.from)?.name || row.origin || row.from || '';
  const routesWithScope = new Map();
  const scope = row => {
    const routeType = normalize(row.scope ?? row.type ?? row.region ?? row.serviceType);
    if (/^domestic$|^国内線?$/.test(routeType)) return 'domestic';
    if (/^international$|^国際線?$|^海外$/.test(routeType)) return 'international';
    if (row.domestic === true || row.isDomestic === true) return 'domestic';
    if (row.domestic === false || row.isDomestic === false) return 'international';
    if (flights.airports.has(row.to)) return isJapaneseOrigin(flights.airports.get(row.to)) ? 'domestic' : 'international';
    if (text(row.to).startsWith('CITY-')) return 'international';
    return routesWithScope.get(routeId(row)) || '';
  };
  const usableSource = row => sourceUrl(row.sourceUrl || row.source || row.url);
  const currency = row => fmt.format(row.price) + '円';
  const today = () => jst.format(new Date());
  const saleOpen = row => {
    const begin=at(row.saleStart), finish=at(row.saleEnd,true), now=Date.now();
    return campaign(row)&&!!usableSource(row)&&!!date(row.checkedAt)&&Number.isFinite(begin)&&Number.isFinite(finish)&&begin<=now&&now<=finish&&row.status!=='ended';
  };
  const active = row => {
    if (!yen(row) || !usableSource(row) || !date(row.checkedAt) || !row.from || !row.to) return false;
    if (sale(row)) return saleOpen(row);
    if (live(row)) {
      const depart = date(row.departureDate || row.travelDate || row.travelStart);
      const seen = at(row.checkedAt);
      return (row.status === 'active' || row.status === 'observed') && depart >= today() && Number.isFinite(seen) && seen <= Date.now() && Date.now() - seen <= 86400000;
    }
    return false;
  };
  const itineraryId = row => JSON.stringify([row.from,row.to,row.airline,row.departureDate || row.travelDate,date(row.returnDate),row.flightNumber,row.fareClass,row.tripType,row.taxIncluded ?? row.inclTaxes,row.baggage]);
  const activeSaleGroup = row => row.eventId || row.campaignId || row.saleId || JSON.stringify([row.airline,usableSource(row),row.saleStart,row.saleEnd]);
  const unique = rows => new Set(rows).size;
  const routeId = row => code(row.from) + '>' + code(row.to);
  const exactLive = row => live(row) && yen(row) && !!usableSource(row) && date(row.checkedAt) && date(row.departureDate || row.travelDate);
  const currentOffers = () => dataset.offers.filter(active);
  const activeCampaigns = () => dataset.campaigns.filter(saleOpen);
  const historySales = () => [...dataset.history,...dataset.campaigns,...dataset.offers].filter(row => campaign(row) && !!usableSource(row) && date(row.saleStart) && Number.isFinite(at(row.saleEnd,true)) && at(row.saleEnd,true)<Date.now());
  const evidenceSales = () => [...historySales(), ...currentOffers().filter(sale), ...activeCampaigns()];
  const historicalSaleCount = () => unique(historySales().map(activeSaleGroup));
  const shortTime = value => date(value) ? (/T/.test(value) ? timeJst.format(new Date(at(value))) : asDate(value)) : '';
  const jstDates = row => {
    if (campaign(row)) return [shortTime(row.saleStart), shortTime(row.saleEnd)].filter(Boolean).join(' ～ ');
    return [asDate(row.departureDate || row.travelDate || row.travelStart), asDate(row.returnDate)].filter(Boolean).join(' ～ ');
  };
  const travel = row => [asDate(row.travelStart || row.departureDate || row.travelDate), asDate(row.travelEnd || row.returnDate)].filter(Boolean).join(' ～ ');
  const offerLi = (row, suffix = '') => {
    const li = plainLi(origin(row) + ' → ' + town(row) + ' ｜ ' + carrier(row) + (yen(row) ? ' ｜ ' + currency(row) : '') + suffix);
    const href = usableSource(row);
    if (href) li.append(' ', a(new URL(href).hostname.endsWith('mlit.go.jp')?'国土交通省':'出典',href));
    return li;
  };
  const campaignLi = row => {
    const li=plainLi((row.title||carrier(row))+' ｜ '+jstDates(row)+'（日本時間）');
    const href=usableSource(row);
    if(href)li.append(' ',a('公式発表',href));
    return li;
  };
  const byPrice = (x,y) => x.price-y.price || x.from.localeCompare(y.from) || town(x).localeCompare(town(y),'ja');
  const offerCard = row => {
    const card = el('article', null, live(row) ? 'offer actual' : 'offer');
    const header = el('div', null, 'offer-head');
    header.append(el('span', sale(row) ? '公式セール' : '日程別の確認価格', 'tag'),el('span',carrier(row),'airline'));
    const codes = el('div',null,'flight');codes.append(code(row.from),' ',el('span','→','arrow'),' ',code(row.to));
    card.append(header,codes,el('h3',town(row)));
    const price = el('strong',fmt.format(row.price), 'price');price.append(el('small',' 円'+(sale(row)?'〜':'')+(trip(row)?' ／ '+trip(row):'')));card.append(price);
    card.append(el('p', row.conditions || row.priceNote || (sale(row) ? '公式発表額。税・手数料などは公式条件を確認。' : '確認時点の販売価格。購入時に再確認してください。')));
    const saleRange = jstDates(row);
    if (saleRange) card.append(el('p',(sale(row)?'販売：':'搭乗：') + saleRange + (/T/.test(row.saleEnd || '') && sale(row)?'（日本時間）':'') ));
    const travelRange = travel(row);
    if (sale(row) && travelRange) card.append(el('p','搭乗対象：' + travelRange));
    card.append(el('p','確認：' + shortTime(row.checkedAt),'small-note'));
    card.append(a((sale(row) ? '公式の販売条件' : '航空会社で再確認') + ' ↗',usableSource(row),'official'));
    return card;
  };
  const getFilter = () => ({
    from: $('from').value, q: $('q').value, airline: $('airline').value, budget: Number($('budget').value), scope:$('scope').value, trip:$('trip').value, kind:$('kind').value
  });
  const matches = (row, f, prices) => (!f.from || row.from === f.from) && (!f.airline || row.airline === f.airline) && (!f.scope || scope(row) === f.scope)
    && (!f.q || row.to === f.q || (f.q.startsWith('CITY-') && !cityOnly(row) && (flights.airports.get(f.q)?.airportCandidates ?? []).includes(row.to)))
    && (!prices || ((!f.budget || (yen(row) && row.price <= f.budget)) && (!f.trip || row.tripType===f.trip) && (!f.kind || row.kind===f.kind)));
  const routeRow = row => {
    const li = el('li'), id = el('span',code(row.from) + ' → ' + (cityOnly(row)?'都市':code(row.to)),'flight'), label = el('div',town(row));
    label.append(el('span',origin(row) + ' 発 ／ ' + carrier(row) + (cityOnly(row) ? ' ／ 到着空港は未特定' : ''),'carrier'));
    if (row.status==='scheduled' && date(row.validFrom)) {
      const prefix=Date.now()<at(row.validFrom)?'運航開始予定：':'発表された開始日：';
      label.append(el('span',prefix+asDate(row.validFrom),'carrier'));
    }
    const href = usableSource(row);
    const citation=href?a((new URL(href).hostname.endsWith('mlit.go.jp')?'国土交通省':'出典')+' ↗',href):el('span','未確認','small-note');
    if(href)citation.setAttribute('aria-label',origin(row)+'から'+town(row)+'、'+carrier(row)+'の'+(new URL(href).hostname.endsWith('mlit.go.jp')?'国土交通省の出典':'公式出典')+'（新しいタブ）');
    li.append(id,label,citation);
    return li;
  };
  const update = () => {
    if (!loaded) return;
    const f = getFilter(), prices = currentOffers();
    const found = prices.filter(row => matches(row,f,true)).sort(byPrice);
    if (failed) {
      byId('offers').replaceChildren(empty('データ取得に失敗したため、価格は表示していません。時間をおいて再読み込みしてください。'));
      byId('route-results').replaceChildren(empty('路線データを取得できませんでした。'));
      return;
    }
    const pricesMeta = el('p', fmt.format(found.length) + ' 件 ｜ 直行便','results-meta');
    if (found.length) {
      const grid = el('div',null,'offer-grid');
      for (const row of found.slice(0,offerLimit)) grid.append(offerCard(row));
      byId('offers').replaceChildren(pricesMeta,grid);
      if (found.length > offerLimit) {
        const button=el('button','次の'+Math.min(12,found.length-offerLimit)+'件の航空券を見る','route-more'); button.addEventListener('click',() => {const next=offerLimit;offerLimit+=12;update();byId('offers').querySelectorAll('.official')[next]?.focus();});byId('offers').append(button);
      }
    } else byId('offers').replaceChildren(pricesMeta,empty(prices.length ? 'この条件の掲載価格はありません。出発地や予算を広げてお試しください。' : '現在掲載できる、確認済みのセール・日程別価格がありません。運航区間は直行便図鑑で探せます。'),a('全国直行便図鑑を見る ↓','#routes','inline'));
    const pricedCampaigns=new Set(prices.filter(sale).map(activeSaleGroup));
    const extras=activeCampaigns().filter(row=>!pricedCampaigns.has(activeSaleGroup(row))&&(!f.airline||row.airline===f.airline)&&!f.from&&!f.q&&!f.budget&&!f.scope&&!f.trip&&!f.kind);
    byId('campaign-results').replaceChildren(...(extras.length?[el('h3','価格を確認していない公式のお知らせ'),entries(extras,'',campaignLi)]:[]));
    const routes = dataset.routes.filter(row => row.from && row.to && matches(row,f,false)).sort((a,b) => a.from.localeCompare(b.from) || town(a).localeCompare(town(b),'ja') || carrier(a).localeCompare(carrier(b),'ja'));
    const routeLabel=el('p',fmt.format(unique(routes.map(routeId)))+' 区間 ／ '+fmt.format(routes.length)+' 路線・運航会社の組み合わせ' + ((f.budget||f.trip||f.kind) ? '（価格条件は航空券速報にのみ適用）' : ''),'results-meta');
    if (!routes.length) {byId('route-results').replaceChildren(routeLabel,empty(dataset.routes.length ? 'この条件に合う路線はまだ掲載されていません。' : '確認済みの路線を準備中です。')); return;}
    const ul=el('ul',null,'route-group');
    for (const row of routes.slice(0,currentLimit)) ul.append(routeRow(row));
    byId('route-results').replaceChildren(routeLabel,ul);
    if (routes.length>currentLimit) {
      const button=el('button','次の'+Math.min(24,routes.length-currentLimit)+'件を表示','route-more');
      button.type='button';
      button.addEventListener('click',()=>{const next=currentLimit;currentLimit+=24;update();const item=byId('route-results').querySelectorAll('li')[next];if(item){item.tabIndex=-1;item.focus();}});
      byId('route-results').append(button);
    }
  };
  const query = override => {
    const f={...getFilter(),...override}, p=new URLSearchParams();
    ['from','q','airline','budget','scope','trip','kind'].forEach(key=>{if(f[key])p.set(key,f[key]);});
    return p;
  };
  // The route controls share one inventory. Price filters narrow only airfare
  // results: a route with no published price is still a valid route.
  const routeFilters = ['from','q','airline','scope'];
  const filterRows = () => [...dataset.routes,...currentOffers()]
    .filter(row=>row.from && row.to && row.isDirect!==false && flights.airports.has(row.from) && isJapaneseOrigin(flights.airports.get(row.from)));
  const initialLabels = {from:'すべての空港',q:'すべての行き先',airline:'すべての航空会社'};
  const optionsFor = (rows, key) => {
    const options = new Map();
    for(const row of rows) {
      const value=key==='q'?row.to:row[key];
      if(!value || options.has(value))continue;
      const label=key==='from'?origin(row)+' ('+value+')':key==='airline'?carrier(row)
        :town(row)+' ('+(cityOnly(row)?'都市／'+code(value):code(value))+')';
      options.set(value,{value,label,row});
    }
    return [...options.values()].sort((a,b)=>a.label.localeCompare(b.label,'ja')||a.value.localeCompare(b.value));
  };
  const forFilter = (rows, filter, ignore) => rows.filter(r=>matches(r,{...filter,[ignore]:''},false));
  function rebuildChoices(wanted=getFilter(), preferred) {
    const inventory=filterRows(), selection={from:'',q:'',airline:'',scope:''};
    const order=preferred&&routeFilters.includes(preferred)?[preferred,...routeFilters.filter(key=>key!==preferred)]:routeFilters;
    for(const key of order) {
      const value=wanted[key];
      if(value && forFilter(inventory,{...selection,[key]:value}).length)selection[key]=value;
    }
    for(const key of ['from','q','airline']) {
      const field=$(key), options=optionsFor(forFilter(inventory,selection,key),key);
      const signature=JSON.stringify(options.map(({value,label})=>[value,label]));
      if(field.dataset.choices!==signature) {
        const initial=el('option',initialLabels[key]);initial.value='';initial.defaultSelected=true;
        field.replaceChildren(initial,...options.map(({value,label})=>{const option=el('option',label);option.value=value;return option;}));
        field.dataset.choices=signature;
      }
      field.value=selection[key];
      field.disabled=!options.length;
    }
    form.querySelectorAll('[name=scope]').forEach(radio=>{
      radio.disabled=!!radio.value&&!forFilter(inventory,{...selection,scope:radio.value}).length;
      radio.checked=radio.value===selection.scope;
    });
    const airports=optionsFor(forFilter(inventory,selection,'from'),'from');
    const cities=optionsFor(forFilter(inventory,selection,'q'),'q');
    const airlines=optionsFor(forFilter(inventory,selection,'airline'),'airline');
    byId('filter-note').textContent=selection.from
      ? fmt.format(cities.length)+' 件の行き先を選べます（掲載中の直行便）。空席は航空会社でご確認ください。'
      : '出発空港を選ぶと、掲載中の直行便の行き先だけが出ます。空席の有無は航空会社でご確認ください。';
    chipGroup('airport-picks',airports,x=>chip(origin(x.row),'from',x.value,x.value),'掲載中の出発空港はありません。');
    chipGroup('city-picks',cities,x=>chip(town(x.row),'q',x.value,cityOnly(x.row)?'都市':code(x.value)),'掲載中の行き先はありません。');
    chipGroup('airline-picks',airlines,x=>chip(carrier(x.row),'airline',x.value,x.value),'掲載中の航空会社はありません。');
  }
  function legacyDestination(value,wanted) {
    const rows=forFilter(filterRows(),{...wanted,q:''},'q');
    const same=rows.find(r=>normalize(r.to)===normalize(value));
    if(same)return same.to;
    const exact=rows.filter(r=>[town(r),code(r.to),r.destinationCity,r.city].some(v=>v&&normalize(v)===normalize(value)));
    const ids=[...new Set(exact.map(row=>row.to))];
    if(ids.length===1)return ids[0];
    if(ids.length>1)return ids.find(id=>id.startsWith('CITY-'))||'';
    const search=normalize(value);
    const partial=[...new Set(rows.filter(r=>normalize([town(r),r.to,r.destinationCity,r.city,r.country,r.countryName,aliases(r)].filter(Boolean).join(' ')).includes(search)).map(r=>r.to))];
    return partial.length===1?partial[0]:'';
  }
  const applyQuery = () => {
    const p=new URLSearchParams(location.search);
    const wanted=Object.fromEntries(routeFilters.map(key=>[key,(p.get(key)||'').slice(0,80)]));
    if(wanted.q)wanted.q=legacyDestination(wanted.q,wanted);
    rebuildChoices(wanted);
    for(const key of ['budget','trip','kind'])$(key).value=p.get(key)||'';
    if($('trip').value||$('kind').value)byId('filter-more').open=true;
  };
  const sync = preferred => {
    if(!loaded)return;
    rebuildChoices(getFilter(),preferred);
    const params=query().toString();
    try{history.replaceState(null,'',location.pathname+(params?'?'+params:'')+location.hash);}catch{}
    currentLimit=18;offerLimit=8;update();
  };
  form.addEventListener('submit',event=>{event.preventDefault();sync();});
  form.addEventListener('change',event=>{if(routeFilters.includes(event.target.name)||['budget','trip','kind'].includes(event.target.name))sync(event.target.name);});
  form.addEventListener('reset',()=>setTimeout(sync,0));
  byId('share-filter').addEventListener('click',async()=>{
    const status=byId('share-status'), fallback=byId('share-fallback');
    const url=new URL(location.href);url.search=query().toString();url.hash='board';
    status.hidden=false;fallback.hidden=true;status.textContent='';
    if(navigator.share){try{await navigator.share({title:'トビゴロ：航空券の検索条件',url:url.href});status.textContent='共有しました。';return;}catch(e){if(e.name==='AbortError'){status.hidden=true;return;}}}
    try{if(navigator.clipboard){await navigator.clipboard.writeText(url.href);status.textContent='検索条件のリンクをコピーしました。';return;}}catch{}
    fallback.hidden=false;const field=byId('share-url');field.value=url.href;field.focus();field.select();status.textContent='このURLをコピーして共有できます。';
  });
  function chip(label, key, value, hint) {
    const params=query({[key]:value}).toString();
    const link=a(label,(params?'?'+params:'./')+'#board');
    if(hint) link.prepend(el('b',hint),' ');
    link.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
      event.preventDefault();$(key).value=value;location.hash='#board';sync(key);const heading=byId('board-heading');heading.tabIndex=-1;heading.focus({preventScroll:true});
    });
    return link;
  }
  function chipGroup(id, rows, maker, inactive) {
    const target=byId(id);
    if(!rows.length){target.replaceChildren(empty(inactive));return;}
    const main=rows.slice(0,12).map(maker);
    if (rows.length>12) {
      const rest=el('details',null,'chip-more'), more=el('div',null,'chips');
      rest.append(el('summary','ほか'+(rows.length-12)+'件'),more);
      more.append(...rows.slice(12).map(maker));
      main.push(rest);
    }
    target.replaceChildren(...main);
  }
  function monthly() {
    const m=byId('month').value;
    const fares=currentOffers().filter(x=>exactLive(x)&&(!m || date(x.departureDate||x.travelDate).slice(5,7)===m)).sort(byPrice);
    byId('month-results').replaceChildren(entries(fares.slice(0,10),'搭乗日を確認した価格がありません。公式セールの最低額はここに混ぜません。',(r,i)=>offerLi(r,' ｜ '+asDate(r.departureDate||r.travelDate))));
  }
  for(let m=1;m<=12;m++){const option=el('option',m+'月');option.value=String(m).padStart(2,'0');byId('month').append(option);}
  byId('month').addEventListener('change',monthly);
  function editorial() {
    applyQuery();
    const budgets=[5000,10000,20000,30000,50000,100000];
    byId('budget-picks').replaceChildren(...budgets.map(p=>chip(fmt.format(p)+'円以下','budget',String(p))));
    const sales=evidenceSales();
    const eventMap=new Map();
    for(const row of sales){if(!eventMap.has(activeSaleGroup(row)))eventMap.set(activeSaleGroup(row),row);}
    const events=[...eventMap.values()].sort((a,b)=>a.saleStart.localeCompare(b.saleStart));
    const byMonth=Array.from({length:12},(_,ix)=>events.filter(x=>Number(date(x.saleStart).slice(5,7))===ix+1));
    const cal=el('div',null,'calendar-grid');
    byMonth.forEach((rows,index)=>cal.append(el('div',(index+1)+'月｜'+rows.length+'件')));
    byId('sale-calendar').replaceChildren(el('p','購入時期：確認済み '+events.length+' 回','small-note'),cal,
      entries(events.slice(-5).reverse(),'確認済みの開催実績がまだありません。',r=>{
        const li=plainLi(asDate(r.saleStart)+' ｜ '+carrier(r)+(r.title?' ｜ '+r.title:''));li.append(' ',a('出典',usableSource(r)));return li;
      }));
    const forecastCandidates=new Map();
    for(const row of historySales()){
      const series=row.forecastProductId;
      if(!series||!sale(row))continue;
      if(!series)continue;
      const id=row.airline+'|'+series;
      if(!forecastCandidates.has(id))forecastCandidates.set(id,new Map());
      forecastCandidates.get(id).set(activeSaleGroup(row),row);
    }
    const predictions=[];
    for(const rows of forecastCandidates.values()){
      const byYear=new Map();
      for(const row of rows.values()){const year=date(row.saleStart).slice(0,4);if(!byYear.has(year))byYear.set(year,[]);byYear.get(year).push(row);}
      const consistent=[...byYear].filter(([,v])=>v.length===1).map(([,v])=>v[0]);
      if(consistent.length<3||consistent.length!==byYear.size)continue;
      const monthOf=(r,k)=>date(r[k]).slice(5,7);
      const saleMonths=new Set(consistent.map(r=>monthOf(r,'saleStart')));
      const travelMonths=new Set(consistent.map(r=>monthOf(r,'travelStart')));
      if(saleMonths.size===1){
        predictions.push({sample:consistent[0],years:consistent.length,purchase:[...saleMonths][0],travel:travelMonths.size===1?[...travelMonths][0]:''});
      }
    }
    byId('forecast-results').replaceChildren(entries(predictions,'判断保留。同じ条件の運賃商品について、終了済みの発売実績が3年分そろうまで、開始時期は予想しません。',p=>{const li=plainLi((p.sample.title||carrier(p.sample))+' ｜ 購入時期の参考：'+Number(p.purchase)+'月（終了済み'+p.years+'年分）／ 搭乗開始の参考：'+(p.travel?Number(p.travel)+'月':'判断保留'));li.append(' ',a('実績の出典',usableSource(p.sample)));return li;}));
    const h=[...dataset.history,...dataset.offers].filter(exactLive).sort(byPrice);
    const historicalGroups=new Map();
    for(const row of h){const k=JSON.stringify([routeId(row),row.tripType||'',row.inclTaxes??row.taxIncluded,row.baggage]);if(!historicalGroups.has(k))historicalGroups.set(k,row);}
    const lowest=[...historicalGroups.values()].sort(byPrice);
    const archived=[...new Map(historySales().filter(row=>sale(row)&&yen(row)&&!!row.from&&!!row.to).map(row=>[row.id||JSON.stringify([activeSaleGroup(row),routeId(row),row.price]),row])).values()].sort(byPrice);
    const historyTarget=byId('history-results');
    historyTarget.replaceChildren(el('h3','日程別の販売価格'),entries(lowest.slice(0,12),'同条件で比較できる日程別販売価格の記録がありません。',r=>offerLi(r,' ｜ '+asDate(r.departureDate||r.travelDate))),el('h3','過去の公式セール公表額'),entries(archived.slice(0,6),'過去の路線別公表額は未収録です。',r=>offerLi(r,' ｜ '+asDate(r.saleStart)+(trip(r)?' ／ '+trip(r):''))));
    if(archived.length>6){const more=el('details',null,'chip-more');more.append(el('summary','残り'+(archived.length-6)+'件の記録'),entries(archived.slice(6),'',r=>offerLi(r,' ｜ '+asDate(r.saleStart)+(trip(r)?' ／ '+trip(r):''))));historyTarget.append(more);}
    monthly();
    const liveNow=currentOffers().filter(exactLive);
    const weekend=liveNow.filter(r=>[0,6].includes(new Date(date(r.departureDate||r.travelDate)+'T00:00:00Z').getUTCDay())).sort(byPrice);
    byId('weekend-results').replaceChildren(entries(weekend.slice(0,8),'週末出発の確認価格はまだありません。',r=>offerLi(r,' ｜ '+asDate(r.departureDate||r.travelDate))));
    const holidays=liveNow.filter(r=>dataset.holidays.some(h=>date(r.departureDate||r.travelDate)>=date(h.start) && date(r.departureDate||r.travelDate)<=date(h.end) && !!usableSource(h))).sort(byPrice);
    byId('holiday-results').replaceChildren(entries(holidays.slice(0,8),'連休の日付と一致する確認価格はまだありません。',r=>offerLi(r,' ｜ '+asDate(r.departureDate||r.travelDate))));
    const news=[...new Map([...dataset.news,...dataset.updates].map(r=>[r.id||r.title,r])).values()].filter(r=>!!usableSource(r)&&r.title).sort((a,b)=>text(b.publishedAt||b.checkedAt).localeCompare(text(a.publishedAt||a.checkedAt)));
    byId('news-results').replaceChildren(entries(news.slice(0,10),'掲載条件を満たす就航・増便のお知らせはまだありません。',r=>{
      const li=plainLi(asDate(r.publishedAt||r.checkedAt)+' ｜ '+r.title);if(r.summary)li.append(el('div',r.summary,'small-note'));li.append(' ',a('公式発表',usableSource(r)));return li;
    }));
    const matching=new Map();
    for(const item of h){if(!item.flightNumber||!item.fareClass||!item.tripType||typeof (item.taxIncluded ?? item.inclTaxes)!=='boolean'||item.baggage==null)continue;const key=itineraryId(item);if(!matching.has(key))matching.set(key,[]);matching.get(key).push(item);}
    const drops=[];
    for(const current of liveNow){
      const earlier=(matching.get(itineraryId(current))||[]).filter(r=>at(r.checkedAt)<at(current.checkedAt)).sort((a,b)=>at(b.checkedAt)-at(a.checkedAt))[0];
      if(earlier&&earlier.price>current.price)drops.push({current,amount:earlier.price-current.price});
    }
    drops.sort((a,b)=>b.amount-a.amount);
    byId('drop-results').replaceChildren(entries(drops.slice(0,8),'比較に必要な、同じ便・日程・条件での2回分の確認価格がありません。',r=>offerLi(r.current,' ｜ '+fmt.format(r.amount)+'円値下がり')));
    endingSoon();
  }
  function endingSoon() {
    const byEvent=new Map();
    for(const row of [...currentOffers().filter(sale),...activeCampaigns()]){
      if(!/T/.test(row.saleEnd)||at(row.saleEnd,true)-Date.now()>72*3600000)continue;
      const id=activeSaleGroup(row);if(!byEvent.has(id))byEvent.set(id,row);
    }
    const ending=[...byEvent.values()].sort((a,b)=>at(a.saleEnd,true)-at(b.saleEnd,true));
    byId('ending-results').replaceChildren(entries(ending.slice(0,8),'終了まで72時間以内の、時刻を確認済みの公式セールはありません。',r=>{const li=plainLi(r.title||carrier(r));li.append(el('div','終了 '+shortTime(r.saleEnd)+'（日本時間）','small-note'),a('公式発表',usableSource(r)));return li;}));
  }
  function coverage() {
    const now = currentOffers(), official=now.filter(sale), itinerary=now.filter(exactLive);
    const dataDate=dataset.meta?.checkedAt || dataset.meta?.updatedAt || dataset.updatedAt || dataset.checkedAt || dataset.builtAt || '';
    byId('data-date').textContent = date(dataDate) ? 'データ更新 '+shortTime(dataDate) : (failed?'データ取得不可':'掲載データの概要');
    const contrasts = [japaneseOrigins().length,dataset.coverage?.directionalMarkets ?? unique(dataset.routes.filter(r=>r.from&&r.to).map(routeId)),unique([...official,...activeCampaigns()].map(activeSaleGroup)),unique(itinerary.map(itineraryId))];
    ['count-airports','count-routes','count-sales','count-observed'].forEach((id,index)=>{byId(id).textContent=failed?'–':fmt.format(contrasts[index]);});
    const metrics = [
      ['収集対象の日本の出発空港',contrasts[0]+' 空港'],['路線を確認した出発空港',unique(dataset.routes.filter(r=>r.from&&r.to).map(r=>r.from))+' 空港'],['収録した航空会社',flights.airlines.size+' 社'],['把握済みの直行区間（方向別。都市単位を含む）',contrasts[1]+' 区間'],
      ['開催中の公式セール（キャンペーン単位）',contrasts[2]+' 件'],['開催中のセール対象区間',unique(official.map(routeId))+' 区間'],['価格を確認した有効な日程',contrasts[3]+' 件'],
      ['過去の公式セール実績',historicalSaleCount()+' 件'],['公開ページ（この試作）','1 ページ'],['自動更新','収集状況で確認'],
      ['この公開版の利用料金','無料']
    ];
    if (failed) metrics.splice(0,8);
    const dl=byId('coverage-results');dl.replaceChildren(...metrics.map(([key,value])=>{const d=el('div');d.append(el('dt',key),el('dd',value));return d;}));
    const sources=dataset.sources.filter(x=>x.name||x.title||x.label||x.url);
    byId('source-results').replaceChildren(entries(sources,'情報源の一覧は未取得です。',s=>{
      const label=s.name||s.title||s.label||s.url;const li=plainLi('');
      li.append(sourceUrl(s.url||s.source)?a(label,sourceUrl(s.url||s.source)):document.createTextNode(label));
      if(s.description||s.note)li.append(' ｜ '+(s.description||s.note));
      if(s.license) li.append(' ｜ '+s.license);
      const terms=sourceUrl(s.terms);if(terms)li.append(' ',a('利用条件',terms));
      return li;
    }));
    if(health) {
      const auto=dl.querySelectorAll('dd');const pos=auto.length-2;
      if(health.lastSuccessfulScheduledRun) auto[pos].textContent='定期更新確認 '+shortTime(health.lastSuccessfulScheduledRun);
      else if(health.sourceProbeMode && ['scheduled','live'].includes(health.sourceProbeMode)) auto[pos].textContent='情報源の応答を確認';
      else auto[pos].textContent='定期実行の結果は未確認';
      byId('feeds').replaceChildren(a('RSSで公式セールを読む ↗','./feed.xml','inline'),' ・ ',a('収集データの状態（JSON） ↗','./data/health.json','inline'));
    } else {
      const auto=dl.querySelectorAll('dd');auto[auto.length-2].textContent='定期実行の結果は未確認';
    }
  }
  async function start() {
    const healthJob=fetch('./data/health.json').then(r=>r.ok?r.json():null).catch(()=>null);
    try {
      const r=await fetch('./data/catalog.json');
      if(!r.ok)throw new Error('data HTTP '+r.status);
      const d=await r.json();
      if(!d||!Array.isArray(d.routes)||!Array.isArray(d.airports))throw new Error('invalid data');
      for(const key of ['airports','airlines','routes','offers','history','campaigns','sources','news','updates','holidays'])dataset[key]=all(d,key);
      dataset.meta=d.meta;dataset.coverage=d.coverage;dataset.updatedAt=d.updatedAt;dataset.checkedAt=d.checkedAt;dataset.builtAt=d.builtAt;
      flights={airports:byCode(dataset.airports),airlines:byCode(dataset.airlines)};
      for(const row of dataset.routes){const type=scope(row);if(type)routesWithScope.set(routeId(row),type);}
    } catch {
      failed=true;
      const warn=byId('data-warning');warn.hidden=false;warn.textContent='掲載データを取得できませんでした。未取得データを0件とは表示していません。';
    }
    loaded=true;
    editorial();
    update();
    coverage();
    health=await healthJob;
    if(health)coverage();
  }
  let activeSignature='';
  function checkExpiry() {
    if(!loaded||failed||document.hidden)return;
    const signature=[...currentOffers(),...activeCampaigns()].map(row=>row.id||activeSaleGroup(row)).join('\n');
    if(signature===activeSignature)return;
    activeSignature=signature;
    sync();coverage();
    endingSoon();
    monthly();
  }
  start().then(()=>{activeSignature=[...currentOffers(),...activeCampaigns()].map(row=>row.id||activeSaleGroup(row)).join('\n');setInterval(checkExpiry,60000);document.addEventListener('visibilitychange',checkExpiry);});
})();
