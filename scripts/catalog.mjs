import {readFile} from 'node:fs/promises';
const code = x => typeof x === 'string' && /^[A-Z0-9]{2,4}$/.test(x);
const city = x => typeof x==='string' && /^CITY-[A-Z0-9]{3,10}$/.test(x);
const txt = x => typeof x === 'string' && x.trim().length > 0;
const own = (x,k) => Object.prototype.hasOwnProperty.call(x,k);
export const https = x => {
  if (typeof x !== 'string') return false;
  try {const u=new URL(x);return u.protocol==='https:' && !u.username && !u.password && u.port==='' && u.hostname.includes('.');}
  catch {return false;}
};
export const date = x => typeof x==='string' && /^\d{4}-\d{2}-\d{2}(?:T\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d))?$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===x.slice(0,10);
const timestamp = (x,end=false) => Date.parse(x.length===10?x+(end?'T23:59:59.999+09:00':'T00:00:00+09:00'):x);
export function saleState(o, now=Date.now()) {
  if (!date(o.saleStart) || !date(o.saleEnd)) return o.status==='ended'?'ended':'unknown';
  if (now>timestamp(o.saleEnd,true)) return 'ended';
  if (now<timestamp(o.saleStart)) return 'upcoming';
  if (o.status==='ended'||o.status==='unknown') return o.status;
  return 'active';
}
export function summarize(catalog,now=Date.now()) {
  const eventId=o=>o.eventId??o.saleId??o.id??o.source;
  const priceSales=catalog.offers.filter(o=>o.kind==='official-sale');
  const campaigns=catalog.campaigns??[];
  const offers=priceSales.filter(o=>saleState(o,now)==='active');
  const historyPrices=[...catalog.history.filter(o=>Number.isSafeInteger(o.price)&&o.price>0),...priceSales.filter(o=>saleState(o,now)==='ended')];
  const historyEvents=new Set([...catalog.history,...campaigns,...priceSales].filter(o=>saleState(o,now)==='ended').map(eventId));
  const historyPricedEvents=new Set(historyPrices.filter(o=>historyEvents.has(eventId(o))).map(eventId));
  const activePricedEvents=new Set(offers.map(eventId));
  const activeAnnouncedEvents=new Set([...offers,...campaigns.filter(o=>saleState(o,now)==='active')].map(eventId));
  const origins=new Set(catalog.routes.map(r=>r.from));
  const cityAliases=new Map();
  for(const x of catalog.airports.filter(a=>city(a.code)))for(const p of (x.airportCandidates??[])){
    if(!cityAliases.has(p))cityAliases.set(p,x.code);
    else if(cityAliases.get(p)!==x.code)cityAliases.set(p,null);
  }
  const marketsWithCityRow=new Set(catalog.routes.filter(r=>r.destinationScope==='city').map(r=>r.from+'>'+r.to));
  const rawRoutes=new Set(catalog.routes.map(r=>r.from+'>'+r.to));
  const marketRoutes=new Set(catalog.routes.map(r=>{
    const alias=r.from+'>'+cityAliases.get(r.to);
    return marketsWithCityRow.has(alias)?alias:r.from+'>'+r.to;
  }));
  return {
    airports:catalog.airports.filter(a=>a.country==='JP'&&!city(a.code)).length,
    coveredOrigins:origins.size, airportsAndCityLabels:catalog.airports.length, airlines:catalog.airlines.length,
    cityOnlyRoutePairs:marketsWithCityRow.size,
    directRoutes:marketRoutes.size, rawDirectionalPairs:rawRoutes.size,
    overlappingCityAndAirportPairs:rawRoutes.size-marketRoutes.size,
    operatingRouteRecords:catalog.routes.length,
    activeSales:activeAnnouncedEvents.size,
    activePricedSales:activePricedEvents.size,
    activeCampaignsWithoutRoutePrice:[...activeAnnouncedEvents].filter(x=>!activePricedEvents.has(x)).length,
    activeSaleRoutes:new Set(offers.map(o=>o.from+'>'+o.to)).size,
    activePriceRows:offers.length,
    checkedItineraries:new Set(catalog.offers.filter(o=>o.kind==='live-fare').map(o=>[o.from,o.to,o.departureDate,o.returnDate??''].join('>'))).size,
    historicalSales:historyEvents.size,
    historicalSalesWithPrice:historyPricedEvents.size,
    historicalPriceRows:new Set(historyPrices.map(o=>o.id)).size,
    historicalCampaignsWithoutRoutePrice:[...historyEvents].filter(x=>!historyPricedEvents.has(x)).length
  };
}
export function validateCatalog(catalog) {
  if (!catalog || typeof catalog!=='object') throw new Error('catalog must be an object');
  const fail=(label,msg)=>{throw new Error(label+': '+msg);};
  const keys=['airports','airlines','routes','offers','history','sources'];
  for(const k of keys) if(!Array.isArray(catalog[k])) fail(k,'array is required');
  const airports=new Set(), airlines=new Set(), ids=new Set(), routeKeys=new Set();
  for(const [key,seen] of [['airports',airports],['airlines',airlines]]){
    for(const row of catalog[key]){
      if(!row||!(code(row.code)||key==='airports'&&row.codeType==='city-market'&&city(row.code))||!txt(row.name)||seen.has(row.code))fail(key,'invalid or duplicated code/name: '+JSON.stringify(row?.code));
      seen.add(row.code);
    }
  }
  const offerKinds=['official-sale','live-fare'];
  const offerStatuses=['active','upcoming','ended','unknown'];
  const sourceMap = new Set();
  for(const [i,s] of catalog.sources.entries()){
    const u=typeof s==='string'?s:s?.url??s?.source;
    if(!https(u)) fail('sources['+i+']','HTTPS provenance required');
    sourceMap.add(u);
  }
  const sourceOK=s=>https(s)||sourceMap.has(s);
  const route=(row,label)=>{
    if(!row || !code(row.from)||!(code(row.to)||(city(row.to)&&row.destinationScope==='city'))||row.from===row.to||!airports.has(row.from)||!airlines.has(row.airline))fail(label,'invalid origin, destination or airline reference');
    if(row.isDirect===false)fail(label,'connecting service is not allowed');
    if(!sourceOK(row.source)) fail(label,'HTTPS provenance required');
  };
  for(const [i,row] of catalog.routes.entries()) {
    const label='routes['+i+']';route(row,label);
    const k=[row.from,row.to,row.airline].join(':');
    if(routeKeys.has(k)) fail(label,'duplicate operating carrier record');
    routeKeys.add(k);
  }
  for(const [i,row] of catalog.offers.entries()) {
    const label='offers['+i+']';route(row,label);
    if(!txt(row.id)||ids.has(row.id))fail(label,'unique id required');
    ids.add(row.id);
    if(!offerKinds.includes(row.kind)||!offerStatuses.includes(row.status)||!date(row.checkedAt))fail(label,'invalid kind/status/check date');
    if(!Number.isSafeInteger(row.price)||row.price<=0)fail(label,'positive integer yen price required');
    if(own(row,'currency')&&row.currency!=='JPY')fail(label,'cannot mix unconverted currencies');
    for(const k of ['saleStart','saleEnd','travelStart','travelEnd','departureDate','returnDate']) if(row[k]!=null&&!date(row[k]))fail(label,'invalid '+k);
    if(row.kind==='official-sale' && (!txt(row.eventId??row.saleId) || !date(row.saleStart) || !date(row.saleEnd) || timestamp(row.saleStart)>timestamp(row.saleEnd,true))) fail(label,'sale requires eventId and ordered sale window');
    if(row.kind==='live-fare' && (!date(row.departureDate)||!txt(row.checkedAt)||row.checkedAt.length===10)) fail(label,'a live fare requires itinerary date and timestamp');
    if(row.travelStart&&row.travelEnd&&timestamp(row.travelStart)>timestamp(row.travelEnd,true))fail(label,'date window reversed');
  }
  if(own(catalog,'campaigns')&&!Array.isArray(catalog.campaigns))fail('campaigns','array is required when present');
  for(const [key,rows] of [['history',catalog.history],['campaigns',catalog.campaigns??[]]]){
    const seen=new Set();
    for(const [i,row] of rows.entries()) {
      const label=key+'['+i+']';
      if(!row || !sourceOK(row.source)||!txt(row.id)||seen.has(row.id)||!txt(row.eventId??row.saleId)||!airlines.has(row.airline))fail(label,'unique id, eventId, airline and HTTPS provenance required');
      seen.add(row.id);
      if(!date(row.saleStart)||!date(row.saleEnd)||!date(row.checkedAt)||timestamp(row.saleStart)>timestamp(row.saleEnd,true))fail(label,'ordered sales period and verified date required');
      if(row.price!=null){
        route(row,label);
        if(!Number.isSafeInteger(row.price)||row.price<=0||row.currency&&row.currency!=='JPY')fail(label,'positive integer yen price required');
      }
    }
  }
  return catalog;
}
export async function readCatalog(file='data/catalog.json') {return validateCatalog(JSON.parse(await readFile(file,'utf8')));}
