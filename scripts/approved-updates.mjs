import {readFile,readdir} from 'node:fs/promises';
import {date,https,validateCatalog} from './catalog.mjs';
/**
 * Only editor-approved, explicitly keyed deltas checked into the reviewed branch
 * can replace an existing item or add one. Never copies scraped data into fares.
 */
export function applyApprovedUpdates(catalog,updates,now){
  const allowed=new Set(['offers','history','routes']);
  // Never mutate the source snapshot; a rejected update does not affect an existing deployment.
  const copy=structuredClone(catalog);
  const audit=[];
  const key=(section,o)=>section==='routes'?[o.from,o.to,o.airline].join('>'):o.id;
  const seenUpdates=new Set();
  for(const [file,delta] of updates){
    if(!delta||delta.schema!==1||delta.approved!==true||!date(delta.verifiedAt)||Date.parse(delta.verifiedAt)>now||!https(delta.source)||typeof delta.evidence!=='string'||delta.evidence.trim().length<12||!Array.isArray(delta.changes)||!delta.changes.length)throw new Error('Invalid/unsourced editorial review: '+file);
    for(const c of delta.changes){
      if(!c||!allowed.has(c.section)||!['add','replace'].includes(c.operation)||!c.value||c.value.source!==delta.source||typeof key(c.section,c.value)!=='string'||!key(c.section,c.value))throw new Error('Invalid editorial change: '+file);
      if(c.section==='offers' && (!date(c.value.checkedAt)||Date.parse(c.value.checkedAt)>Date.parse(delta.verifiedAt)))throw new Error('Offer observations must precede approval: '+file);
      const k=key(c.section,c.value), composite=c.section+':'+k;
      if(seenUpdates.has(composite))throw new Error('Conflicting editorial updates: '+composite);
      seenUpdates.add(composite);
      const rows=copy[c.section];
      const idx=rows.findIndex(o=>key(c.section,o)===k);
      if(c.operation==='add'&&idx>=0||c.operation==='replace'&&idx<0)throw new Error('Unexpected existing state for editorial change: '+composite);
      if(idx<0)rows.push(c.value);else rows[idx]=c.value;
      audit.push({section:c.section,operation:c.operation,key:k,source:delta.source,verifiedAt:delta.verifiedAt});
    }
  }
  return {catalog:validateCatalog(copy),audit};
}
export async function readApprovedUpdates(dir='data/approved-updates'){
  let entries=[];try{entries=await readdir(dir,{withFileTypes:true});}catch(e){if(e.code!=='ENOENT')throw e;}
  return Promise.all(entries.filter(e=>e.name.endsWith('.json')).sort((a,b)=>a.name.localeCompare(b.name)).map(async e=>{
    if(!e.isFile())throw new Error('Only regular files allowed for editorial updates: '+e.name);
    return [e.name, JSON.parse(await readFile(dir+'/'+e.name,'utf8'))];
  }));
}
