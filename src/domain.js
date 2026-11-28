// Pure domain functions. All timestamps are UTC milliseconds; calendar views use local dates.
export const SCHEMA = 1;
export const uid = () => globalThis.crypto.randomUUID();
export const places = ['Lit bébé', 'Berceau', 'Lit cododo', 'Dans les bras', 'Porte-bébé', 'Poussette', 'Siège auto (transport)', 'Autre lieu'];
const tag = (id, label, group, value = id) => ({ id, label, group, value });
export const defaultTags = [
  tag('pain-no', 'Sans douleur', 'pain', 0), tag('pain-low', 'Douleur légère', 'pain', 1),
  tag('full', 'Semble rassasié·e', 'satiety', 'full'), tag('hungry', 'Encore faim', 'satiety', 'hungry'),
  tag('agitated', 'Agitation', 'agitation', true),
  tag('asleep', 'Endormi·e au sein', 'asleep', true), tag('quiet', 'Ambiance calme', 'noise', 'calme'),
  tag('noisy', 'Du bruit', 'noise', 'bruit'),
  tag('pain-mid', 'Douleur modérée', 'pain', 2), tag('pain-high', 'Douleur forte', 'pain', 3),
  tag('calm', 'Bébé calme', 'agitation', false), tag('cradle', 'Madone', 'position', 'madone'),
  tag('reclined', 'Semi-allongée', 'position', 'semi-allongée'), tag('side', 'Sur le côté', 'position', 'sur le côté'),
];
export function initialState() {
  return { schema: SCHEMA, revision: 0, entries: [], active: { nursing: null, sleep: null },
    settings: { theme: 'auto', tags: structuredClone(defaultTags), sleepPlaces: [...places], habitualPlaces: [],
      geoEnabled: false, micEnabled: false,
      routines: { suggestSide: true, mixed: true, mixedWindow: 60, asleep: true, forgotten: true, forgottenMinutes: 60, night: true, nightStart: 21, nightEnd: 7 } } };
}
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export function periodBounds(anchor, period = 'day') {
  const [y,m,d] = anchor.split('-').map(Number); const start = new Date(y,m-1,d);
  if (period === 'week') start.setDate(start.getDate() - (start.getDay()+6)%7);
  if (period === 'month') start.setDate(1);
  const end = new Date(start);
  if (period === 'month') end.setMonth(end.getMonth()+1); else end.setDate(end.getDate()+(period==='week'?7:1));
  return [start.getTime(),end.getTime()];
}
export const overlaps = (a,b,c,d) => Math.max(0,Math.min(b,d)-Math.max(a,c));
export function duration(entry, now = Date.now(), side = null, range = [-Infinity, Infinity]) {
  if (!entry) return 0;
  if (entry.kind === 'nursing') return entry.segments.filter(s=>!side || s.side===side)
    .reduce((sum,s)=>sum+overlaps(s.start,s.end ?? now,...range),0);
  return overlaps(entry.start,entry.end ?? now,...range);
}
export function feedGroups(entries) {
  const groups = new Map();
  for (const e of entries.filter(e=>e.kind!=='sleep')) {
    if (!groups.has(e.mealId)) groups.set(e.mealId,{id:e.mealId,start:e.start,entries:[]});
    const g=groups.get(e.mealId); g.start=Math.min(g.start,e.start); g.entries.push(e);
  }
  const ordered=[...groups.values()].sort((a,b)=>a.start-b.start || a.id.localeCompare(b.id)); const counts={};
  for(const g of ordered) { const key=dayKey(g.start); g.day=key; g.number=(counts[key]??0)+1; counts[key]=g.number;
    g.mixed=g.entries.some(e=>e.kind==='nursing')&&g.entries.some(e=>e.kind==='bottle'); }
  return ordered;
}
export function allEntries(state) { return [...state.entries,...Object.values(state.active).filter(Boolean)]; }
export function lastSide(state) {
  const entries=allEntries(state).filter(e=>e.kind==='nursing').sort((a,b)=>b.start-a.start);
  return entries[0]?.segments.at(-1)?.side ?? null;
}
export function suggestedSide(state) { const side=lastSide(state); return side==='left'?'right':side==='right'?'left':null; }
function assertClock(t, start) { if(!Number.isFinite(t)||t<start) throw new Error('L’heure de l’appareil précède le début du chrono. Vérifiez l’horloge, puis corrigez l’activité dans le journal.'); }
export function startNursing(state, now, side=null, id=uid(), mealId=uid()) {
  if(state.active.nursing) throw new Error('Une tétée est déjà en cours.');
  if(!['left','right',null].includes(side)) throw new Error('Sein invalide.');
  state.active.nursing={id,kind:'nursing',start:now,end:null,mealId,segments:[{side,start:now,end:null}],tags:[],notes:'',place:null,noise:null,updatedAt:now};
  return state;
}
export function changeSide(state, side, now) {
  const e=state.active.nursing; if(!e) throw new Error('Aucune tétée en cours.');
  const s=e.segments.at(-1); assertClock(now,s.end??s.start);
  if(s.side===side) return state;
  if(s.end===null) { s.end=now; e.segments.push({side,start:now,end:null}); }
  else e.segments.push({side,start:now,end:now});
  e.updatedAt=now; return state;
}
export function pauseNursing(state,now) {
  const e=state.active.nursing; if(!e) throw new Error('Aucune tétée en cours.');
  const s=e.segments.at(-1); assertClock(now,s.end??s.start);
  if(s.end===null) s.end=now; else e.segments.push({side:s.side,start:now,end:null});
  e.updatedAt=now; return state;
}
export function stopActivity(state,kind,now) {
  const e=state.active[kind]; if(!e) throw new Error('Ce chrono est déjà arrêté.');
  assertClock(now, e.kind==='nursing'?(e.segments.at(-1).end??e.segments.at(-1).start):e.start);
  if(e.kind==='nursing'&&e.segments.at(-1).end===null) e.segments.at(-1).end=now;
  e.end=now; e.updatedAt=now; state.entries.push(e); state.active[kind]=null; return state;
}
export function startSleep(state,now,id=uid(),place=null) {
  if(state.active.sleep) throw new Error('Un sommeil est déjà en cours.');
  state.active.sleep={id,kind:'sleep',start:now,end:null,place,tags:[],notes:'',quality:null,wakes:null,updatedAt:now}; return state;
}
export function selectTag(entry,t) {
  entry.tags??=[];
  if(entry.tags.some(x=>x.id===t.id)) entry.tags=entry.tags.filter(x=>x.id!==t.id);
  else { if(t.group!=='custom') entry.tags=entry.tags.filter(x=>x.group!==t.group); entry.tags.push(structuredClone(t)); }
}
export function bottleVolume(offered,remaining) {
  for(const v of [offered,remaining]) if(v!==null&&(!Number.isFinite(v)||v<0||v>2000)) throw new Error('Indiquez un volume valide entre 0 et 2 000 ml, ou laissez vide.');
  if(offered!==null&&remaining!==null&&remaining>offered) throw new Error('Le volume restant ne peut pas dépasser le volume proposé.');
  return offered===null||remaining===null?null:offered-remaining;
}
export function validateEntry(e) {
  if(!e||!['nursing','bottle','sleep'].includes(e.kind)||typeof e.id!=='string') throw new Error('Activité invalide.');
  if(!Number.isFinite(e.start)||!Number.isFinite(e.end)||e.end<e.start) throw new Error('La fin doit suivre le début de l’activité.');
  if(!Array.isArray(e.tags)||e.tags.length>100||e.tags.some(t=>!t||typeof t.id!=='string'||typeof t.label!=='string'||typeof t.group!=='string')) throw new Error('Observations invalides.');
  if(e.kind!=='sleep'&&(!e.mealId||typeof e.mealId!=='string')) throw new Error('Repas manquant.');
  if(e.kind==='bottle') { bottleVolume(e.offered,e.remaining); if(![null,'maternel','infantile','mixte','autre'].includes(e.milk)) throw new Error('Type de lait invalide.'); }
  if(e.kind==='sleep') { if(![null,1,2,3].includes(e.quality)||e.wakes!==null&&(!Number.isInteger(e.wakes)||e.wakes<0)) throw new Error('Qualité ou réveils invalides.'); }
  if(e.kind==='nursing') {
    if(!Array.isArray(e.segments)||!e.segments.length) throw new Error('Temps par côté manquant.');
    let previous=e.start;
    for(const s of e.segments) { if(![null,'left','right'].includes(s.side)||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<previous||s.end<s.start||s.end>e.end) throw new Error('Les temps par côté doivent être compris entre le début et la fin, sans se chevaucher.'); previous=s.end; }
  }
  return e;
}
export function upsertEntry(state,e) {
  validateEntry(e);
  if(e.kind!=='bottle'&&allEntries(state).some(x=>x.id!==e.id&&x.kind===e.kind&&overlaps(e.start,e.end,x.start,x.end??Date.now())>0)) throw new Error('Cette activité chevauche une autre activité du même type. Corrigez les heures pour éviter un double comptage.');
  const i=state.entries.findIndex(x=>x.id===e.id);
  if(i<0) state.entries.push(e); else state.entries[i]=e;
  return state;
}
export function stats(state,range) {
  const [from,to]=range; const started=state.entries.filter(e=>e.start>=from&&e.start<to);
  const feeds=started.filter(e=>e.kind!=='sleep'); const groups=feedGroups(state.entries).filter(g=>g.start>=from&&g.start<to);
  const nursing=started.filter(e=>e.kind==='nursing'), sleep=started.filter(e=>e.kind==='sleep'), bottles=started.filter(e=>e.kind==='bottle');
  const nursingMs=state.entries.filter(e=>e.kind==='nursing').reduce((n,e)=>n+duration(e,e.end,null,range),0);
  const sleepMs=state.entries.filter(e=>e.kind==='sleep').reduce((n,e)=>n+duration(e,e.end,null,range),0);
  const volumes=bottles.map(e=>bottleVolume(e.offered,e.remaining)).filter(v=>v!==null);
  const pain=nursing.filter(e=>e.tags.some(t=>t.group==='pain')); const painful=pain.filter(e=>e.tags.some(t=>t.group==='pain'&&t.value>0));
  const intervals=groups.slice(1).map((g,i)=>g.start-groups[i].start);
  return { feeds:feeds.length,meals:groups.length,mixed:groups.filter(g=>g.mixed).length,nursing:nursing.length,bottles:bottles.length,sleeps:sleep.length,nursingMs,sleepMs,
    bottleMl:volumes.reduce((a,b)=>a+b,0),volumeKnown:volumes.length,painKnown:pain.length,painful:painful.length,
    leftMs:state.entries.filter(e=>e.kind==='nursing').reduce((n,e)=>n+duration(e,e.end,'left',range),0),rightMs:state.entries.filter(e=>e.kind==='nursing').reduce((n,e)=>n+duration(e,e.end,'right',range),0),
    avgFeed:nursing.length?nursing.reduce((n,e)=>n+duration(e),0)/nursing.length:null,
    avgInterval:intervals.length?intervals.reduce((a,b)=>a+b,0)/intervals.length:null, intervals:intervals.length,
    avgSleep:sleep.length?sleep.reduce((n,e)=>n+duration(e),0)/sleep.length:null,
    maxSleep:sleep.length?Math.max(...sleep.map(e=>duration(e))):null };
}
export function previousMeal(state,sleep) {
  return feedGroups(state.entries).filter(g=>g.entries.every(e=>e.end<=sleep.start)&&sleep.start-Math.max(...g.entries.map(e=>e.end))<=4*3600000).at(-1)??null;
}
export function crossTable(state,range,dimension='place',metric='duration') {
  const sleeps=state.entries.filter(e=>e.kind==='sleep'&&e.start>=range[0]&&e.start<range[1]); const groups=new Map();
  let missing=0;
  for(const e of sleeps) {
    let key=null;
    if(dimension==='place') key=e.place;
    if(dimension==='hour') key=`${String(Math.floor(new Date(e.start).getHours()/6)*6).padStart(2,'0')}–${String(Math.floor(new Date(e.start).getHours()/6)*6+6).padStart(2,'0')} h`;
    if(dimension==='meal') { const g=previousMeal(state,e); if(g) key=g.mixed?'Repas mixte':g.entries[0].kind==='nursing'?'Tétée':'Biberon'; }
    if(dimension==='noise') key=e.tags.find(t=>t.group==='noise')?.label??(e.noise?`Signal ${e.noise.bucket}`:null);
    if(!key) {missing++;continue;}
    if(!groups.has(key)) groups.set(key,{label:key,total:0,values:[]}); const g=groups.get(key); g.total++;
    const v=metric==='quality'?e.quality:duration(e)/60000;
    if(v!==null&&Number.isFinite(v)) g.values.push(v);
  }
  return { rows:[...groups.values()].map(g=>({label:g.label,total:g.total,n:g.values.length,mean:g.values.length?g.values.reduce((a,b)=>a+b,0)/g.values.length:null})),total:sleeps.length,missing };
}
export function csvExport(state) {
  const headers=['id','type','debut_iso','fin_iso','repas_id','repas_numero','jour_repas','actif_secondes','gauche_secondes','droit_secondes','cote_inconnu_secondes','propose_ml','restant_ml','bu_ml','lait','lieu','qualite_sommeil_1a3','reveils','observations_json','notes','signal_relatif'];
  const groups=feedGroups(state.entries);
  const cell=v=> { let s=v===null||v===undefined?'':String(v); if(/^[=+\-@\t\r]/.test(s)) s="'"+s; return '"'+s.replaceAll('"','""')+'"'; };
  return '\uFEFF'+[headers,...state.entries.map(e=>{const g=groups.find(g=>g.id===e.mealId);return [e.id,e.kind,new Date(e.start).toISOString(),new Date(e.end).toISOString(),e.mealId,g?.number,g?.day,Math.round(duration(e)/1000),e.kind==='nursing'?duration(e,e.end,'left')/1000:null,e.kind==='nursing'?duration(e,e.end,'right')/1000:null,e.kind==='nursing'?e.segments.filter(s=>s.side===null).reduce((a,s)=>a+s.end-s.start,0)/1000:null,e.offered,e.remaining,e.kind==='bottle'?bottleVolume(e.offered,e.remaining):null,e.milk,e.place,e.quality,e.wakes,JSON.stringify(e.tags),e.notes,e.noise?.bucket];})].map(row=>row.map(cell).join(';')).join('\r\n');
}
export function demoState(now=Date.now()) {
  const s=initialState(),base=new Date(now);base.setHours(0,0,0,0);
  for(let d=0;d<10;d++) {
    const day=new Date(base);day.setDate(day.getDate()-d);
    for(let i=0;i<4;i++) {
      const start=day.getTime()+(5+i*4)*3600000,mealId=`demo-meal-${d}-${i}`;
      const end=start+(12+i*3)*60000;
      if(end>now) continue;
      const feed={id:`demo-feed-${d}-${i}`,kind:'nursing',start,end,mealId,segments:[{side:i%2?'right':'left',start,end}],tags:[structuredClone(defaultTags[i%2?1:0])],notes:'Exemple fictif',place:'Maison',updatedAt:end};
      s.entries.push(feed);
      if(i%2&&end+900000<=now) s.entries.push({id:`demo-bottle-${d}-${i}`,kind:'bottle',mealId,start:end+300000,end:end+900000,offered:90,remaining:20,milk:'maternel',tags:[],notes:'Exemple fictif',place:null,updatedAt:end+900000});
      const sleepStart=end+1200000,sleepEnd=sleepStart+(45+((d+i)%4)*20)*60000;
      if(sleepEnd<now) s.entries.push({id:`demo-sleep-${d}-${i}`,kind:'sleep',start:sleepStart,end:sleepEnd,quality:1+(i%3),wakes:i%2,place:places[i%4],tags:[],notes:'Exemple fictif',updatedAt:sleepEnd});
    }
  }
  return s;
}
