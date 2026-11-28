import * as D from './domain.js';
import { LocalRepository } from './storage.js';
import { currentPosition, recognizePlace, measureSound } from './sensors.js';
import { accountGate } from './accounts.js';
import { createFeedbackPanel } from './feedback.js';
import { createJournalSync } from './journal-sync.js';
import { withDeviceSettings } from './journal-data.js';

const root=document.querySelector('#app'),modal=document.querySelector('#modal');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',journal:'M5 3h13a1 1 0 0 1 1 1v17H6a3 3 0 0 1 0-6h13M7 3v12M10 7h5M10 10h5',stats:'M4 20V10m8 10V4m8 16v-7',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',nursing:'M13 8c2-1 2-4 0-5-2-2-5 0-5 2s-1 3-2 4c-2 2-3 5-2 8 0 3 4 4 7 2 2 2 6 2 8-1 3-4-1-8-4-6l-2 2-3-3',bottle:'M9 3h6v4l2 3v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V10l2-3Zm0 4h6m-4 7h5m-5 3h5',sleep:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',arrow:'M5 12h14m-5-5 5 5-5 5',chevron:'m9 5 7 7-7 7',plus:'M12 5v14M5 12h14',check:'m5 12 4 4L19 6',close:'m6 6 12 12M6 18 18 6',sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Zm-7-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',shield:'m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Zm-4 9 3 3 5-6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',edit:'m15 4 5 5M4 20l5-1L21 7l-5-5L4 14Z',play:'m9 5 11 7-11 7Z',pause:'M8 5v14M16 5v14',stop:'M6 6h12v12H6Z',mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Zm-3 6v1a6 6 0 0 0 12 0v-1m-6 7v4m-4 0h8',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v6l4 2',leaf:'M20 4C7 1 1 11 8 17c6 6 14-2 12-13ZM5 21 16 9',sparkles:'M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7ZM5 3v4M3 5h4',switch:'M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4',rest:'M3 19V8m18 11v-6a2 2 0 0 0-2-2h-7v5m-9 0h18M7 11a2 2 0 1 0 0 .01',bolt:'m13 2-8 12h6l-1 8 9-12h-6Z',smile:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 10h.01M16 10h.01M8 15c2 3 6 3 8 0',heart:'M20 9c0 5-8 10-8 10S4 14 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1Z',back:'m15 5-7 7 7 7'};
icons.bell='M18 8a6 6 0 0 0-12 0c0 7-2 7-2 9h16c0-2-2-2-2-9M10 21h4';
const icon=(name,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]??icons.leaf}"/></svg>`;
const time=t=>new Intl.DateTimeFormat('fr-BE',{hour:'2-digit',minute:'2-digit'}).format(t);
const dateLabel=t=>new Intl.DateTimeFormat('fr-BE',{weekday:'long',day:'numeric',month:'long'}).format(t);
const minutes=ms=>{const m=Math.floor(ms/60000);return m>=60?`${Math.floor(m/60)} h ${String(m%60).padStart(2,'0')}`:`${m} min`;};
const clockText=ms=>{const s=Math.max(0,Math.floor(ms/1000));return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
const num=v=>v===null||v===undefined?'—':new Intl.NumberFormat('fr-BE',{maximumFractionDigits:1}).format(v);
const sideName=s=>s==='left'?'Gauche':s==='right'?'Droit':'Non renseigné';
const localInput=t=>{const d=new Date(t);return new Date(t-d.getTimezoneOffset()*60000).toISOString().slice(0,19);};
const checked=v=>v?'checked':'';
const selected=(a,b)=>a===b?'selected':'';
let state=D.initialState(),mode='real',view=location.hash.slice(1)||'accueil',busy=false,saveError='',nextSide=null,lastStopped=null;
let period='week',anchor=D.dayKey(Date.now()),dimension='place',metric='duration',journalDate='',journalKind='all',installPrompt=null,toastTimer,soundBusy=false;
let storageReady=false,offlineReady=false;
let settingsTab='general', trend='sleep';
let writeQueue=Promise.resolve(),repo=null,legacyJournalAvailable=false;
let sync=null,syncStatus='saving',syncIssue='',inspection=null;
const gate=accountGate(root,switchAccount);
const feedback=createFeedbackPanel({
  panel:document.querySelector('#support-panel'),resume:document.querySelector('#feedback-resume'),
  onUnauthorized:gate.refresh,logout:gate.logout,toast,
  context:()=>({accueil:'Accueil',journal:'Journal',statistiques:'Statistiques',reglages:settingsTab==='routines'?'Routines':'Réglages'}[view]??'Autre'),
  legacyAvailable:()=>legacyJournalAvailable,openJournal:inspectAccount,
  async importLegacy(){
    const current=repo;
    if(!current||!await current.legacyJournal(true))throw new Error('Le journal ne peut plus être importé ici.');
    if(current!==repo)return;
    legacyJournalAvailable=false;
    sync?.queue();
    await changeMode('real');
    toast('Votre ancien journal a été récupéré sur cet appareil.');
  }
});
function toast(message){clearTimeout(toastTimer);const el=document.querySelector('#toast');el.textContent=message;el.classList.add('visible');toastTimer=setTimeout(()=>el.classList.remove('visible'),4500);}
function report(error){console.error(error);saveError=error.message||'Impossible de sauvegarder sur cet appareil.';render();toast(saveError);}
async function mutate(reducer,message){const targetMode=mode,target=repo;const run=async()=>{if(!target||target!==repo||inspection)return false;busy=true;try{const next=await target.mutate(targetMode,reducer);if(target!==repo)return false;if(mode===targetMode&&!inspection)state=next;if(targetMode==='real')sync?.queue();saveError='';if(message)toast(message);return true;}catch(e){if(target===repo)report(e);return false;}finally{if(target===repo){busy=false;render();}}};const pending=writeQueue.then(run,run);writeQueue=pending;return pending;}
const findEntry=id=>D.allEntries(state).find(e=>e.id===id);
function navigate(to){
  if(to!=='accueil')lastStopped=null;
  view=to;
  location.hash=to;
  render();
  window.scrollTo({top:0,behavior:'instant'});
}
function theme(){const s=state.settings,r=s.routines,h=new Date().getHours(),night=r.night&&(r.nightStart>r.nightEnd?(h>=r.nightStart||h<r.nightEnd):(h>=r.nightStart&&h<r.nightEnd));document.documentElement.dataset.theme=s.theme==='dark'||s.theme==='auto'&&(night||matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';}
function settingsLink(tab,label,iconName){
  const isActive=view==='reglages'&&settingsTab===tab;
  return `<button data-action="settings-tab" data-tab="${tab}" class="nav-item ${isActive?'active':''}" ${isActive?'aria-current="page"':''}>${icon(iconName)}<span>${label}</span></button>`;
}
function nav(mobile=false){
  const items=[['accueil','home','Accueil'],['journal','journal','Journal'],['statistiques','stats',mobile?'Stats':'Statistiques']];
  return items.map(([v,i,label])=>`<button data-action="nav" data-view="${v}" class="nav-item ${view===v?'active':''}" ${view===v?'aria-current="page"':''}>${icon(i)}<span>${label}</span></button>`).join('')+
    settingsLink('routines','Routines','sparkles')+
    `<button data-action="nav" data-view="reglages" class="nav-item ${view==='reglages'&&settingsTab!=='routines'?'active':''}" ${view==='reglages'&&settingsTab!=='routines'?'aria-current="page"':''}>${icon('settings')}<span>Réglages</span></button>`;
}
function brand(){
  return `<a class="brand" href="#accueil"><span class="brand-mark">${icon('nursing')}</span>BébéSuivi<span class="brand-heart" aria-hidden="true">♥</span></a>`;
}
function render(){
  if(!storageReady)return;
  if(inspection){renderInspection();return;}
  const openedDetails=new Set([...root.querySelectorAll('details[open][id]')].map(el=>el.id));
  const focused=document.activeElement;
  const focusKey=root.contains(focused)&&focused.matches('button')
    ? [...focused.attributes].filter(attr=>attr.name.startsWith('data-')).map(attr=>[attr.name,attr.value])
    : [];
  theme();
  if(!['accueil','journal','statistiques','reglages'].includes(view))view='accueil';
  root.innerHTML=`<aside class="sidebar">${brand()}<nav aria-label="Navigation principale">${nav()}</nav><div class="local-status">${icon('shield')} Journal privé et synchronisé</div></aside>
  <div class="workspace"><header class="topbar">${brand()}<div class="top-actions"><span class="connection ${!navigator.onLine?'offline':''}"><i></i>${!navigator.onLine?'Hors connexion':mode==='demo'?'Démonstration':syncStatus==='synced'?'Synchronisé':syncStatus==='saving'?'Synchronisation…':'Copie locale'}</span><button class="icon-button support-trigger" data-action="feedback-open" aria-label="Retours et compte" title="Retours et compte">${icon('journal')}</button><button class="icon-button support-trigger" data-action="notification-open" aria-label="Notifications" title="Notifications">${icon('bell')}<span class="support-badge" data-support-badge hidden></span></button><button class="icon-button" data-action="theme" aria-label="Changer le mode clair ou sombre">${icon(document.documentElement.dataset.theme==='dark'?'sun':'sleep')}</button></div></header>
  <main id="main" tabindex="-1">${mode==='demo'?`<div class="demo-banner"><span><strong>Mode démonstration</strong> · Exemples fictifs</span><button data-action="mode" data-mode="real">Mes données ${icon('arrow')}</button></div>`:''}
  ${saveError?`<div class="error-banner" role="alert"><strong>Enregistrement non confirmé.</strong> ${esc(saveError)}<br>Vous pouvez réessayer ou exporter les données déjà enregistrées.</div>`:''}
  ${mode==='real'?syncNotice():''}
  ${view!=='accueil'&&Object.values(state.active).some(Boolean)?`<button class="active-banner" data-action="nav" data-view="accueil">${icon('clock')} Chronomètre en cours ${icon('arrow')}</button>`:''}
  ${view==='accueil'?home():view==='journal'?journal():view==='statistiques'?statistics():settings()}</main>
  <footer class="page-footer">${icon('shield')} ${mode==='demo'?'La démonstration reste sur cet appareil.':'Votre journal est enregistré sur le serveur et sur cet appareil.'}</footer></div><nav class="bottom-nav" aria-label="Navigation mobile">${nav(true)}</nav>`;
  for(const id of openedDetails){const details=document.getElementById(id);if(details)details.open=true;}
  if(focusKey.length){
    const replacement=[...root.querySelectorAll('button')].find(button=>button.getClientRects().length&&focusKey.every(([name,value])=>button.getAttribute(name)===value));
    replacement?.focus({preventScroll:true});
  }
  tick();
  feedback.updateBadge();
}

function syncNotice(){
  if(syncStatus==='error')return `<section class="error-banner" role="status"><strong>Synchronisation en attente.</strong> Les données sont conservées ici. ${esc(syncIssue)} <button class="text-button" data-action="sync-retry">Réessayer</button></section>`;
  if(syncStatus!=='conflict')return '';
  return `<section class="error-banner" role="status"><strong>Deux versions du journal se chevauchent.</strong> Choisissez la copie à conserver après avoir sauvegardé celle de cet appareil.<div class="support-actions"><button class="support-secondary" data-action="export-json">Exporter cette copie</button><button class="support-secondary" data-action="sync-choose" data-side="server">Utiliser la copie serveur</button><button class="support-secondary" data-action="sync-choose" data-side="device">Publier cette copie</button></div></section>`;
}

function renderInspection(){
  theme();
  const active=Object.values(state.active).filter(Boolean);
  root.innerHTML=`<main id="main" class="inspection-view"><section class="card inspection-banner"><div><strong>Consultation administrative · lecture seule</strong><p>${esc(inspection.subject.email)}</p><small>${inspection.updatedAt?'Dernière synchronisation : '+esc(new Date(inspection.updatedAt).toLocaleString('fr-BE')):'Aucun journal synchronisé pour ce compte.'}</small></div><button class="support-secondary" data-action="inspection-exit">Retour à mon espace</button></section><nav class="support-actions" aria-label="Journal consulté"><button class="support-secondary" data-action="inspection-view" data-view="journal" aria-pressed="${view==='journal'}">Journal</button><button class="support-secondary" data-action="inspection-view" data-view="statistiques" aria-pressed="${view==='statistiques'}">Statistiques</button></nav>${active.length?`<section class="card inspection-banner"><h2>Chronos en cours</h2><ul>${active.map(entry=>`<li>${entry.kind==='nursing'?'Tétée':'Sommeil'} · ${dateLabel(entry.start)} à ${time(entry.start)}</li>`).join('')}</ul></section>`:''}${view==='statistiques'?statistics():journal()}</main>`;
  root.querySelector('[data-action="manual"]')?.remove();
}

function inspectAccount(snapshot){
  if(gate.account()?.role!=='admin'||busy)return;
  closeModal();
  inspection=snapshot;
  state=snapshot.state?withDeviceSettings(snapshot.state):D.initialState();
  journalDate='';journalKind='all';view='journal';
  render();window.scrollTo(0,0);
}

async function exitInspection(){
  closeModal();inspection=null;view='accueil';history.replaceState(null,'',location.pathname+location.search);
  state=D.initialState();
  await refreshJournal();
}
function summaryCards(s,home=false){
  const cards=[
    ['nursing','sage',s.nursing,'Tétées',minutes(s.nursingMs)],
    ['bottle','peach',s.bottles,'Biberons',s.volumeKnown?`${num(s.bottleMl)} ml bus`:'— ml'],
    home?['rest','blue',s.sleeps,'Sommeils',null]:['journal','blue',s.meals,'Repas',`${s.mixed} mixte${s.mixed===1?'':'s'}`],
    ['sleep','lavender',s.sleepMs?minutes(s.sleepMs):'—','Sommeil total',home?null:`${s.sleeps} période${s.sleeps===1?'':'s'}`]
  ];
  return `<div class="summary-grid">${cards.map(([symbol,color,value,label,detail])=>`<div class="summary-card ${color}">${icon(symbol)}<strong>${value}</strong><span>${label}</span>${detail?`<small>${detail}</small>`:''}</div>`).join('')}</div>`;
}
function sidePicker(entry=null){
  const current=entry?entry.segments.at(-1).side:nextSide;
  return `<div class="side-picker" role="group" aria-label="Choisir le sein">${['left','right'].map(side=>`<button type="button" data-action="side" data-side="${side}" aria-pressed="${side===current}" class="${side===current?'chosen':''}">${sideName(side)}${entry?` <small data-side-clock="${side}">${minutes(D.duration(entry,Date.now(),side))}</small>`:''}</button>`).join('')}</div>`;
}
function sleepCard(sleep){
  if(!sleep)return `<section class="sleep-card"><button class="quick-action lavender" data-action="start-sleep">${icon('rest')}<span>Sommeil</span><i>${icon('plus')}</i></button></section>`;
  return `<section class="card sleep-card sleep-active"><h2>${icon('rest')} Bébé dort</h2><div class="sleep-timer" data-clock="sleep">${clockText(D.duration(sleep))}</div>
    <label class="field">Lieu du sommeil<select id="active-place"><option value="">Non renseigné</option>${placeOptions(sleep.place)}</select></label>
    <details id="sleep-observations"><summary>Observations facultatives</summary>${tagChips(sleep)}<label class="field">Qualité apparente<select id="active-quality"><option value="">Non renseignée</option>${[1,2,3].map((v,i)=>`<option value="${v}" ${selected(sleep.quality,v)}>${['Difficile','Intermédiaire','Paisible'][i]}</option>`).join('')}</select></label>${sensorButtons(sleep)}</details>
    <button class="secondary-button" data-action="stop-sleep">${icon('stop')} Bébé est réveillé</button></section>`;
}
function home(){
  const {nursing,sleep}=state.active;
  if(nursing)return nursingSession(nursing,sleep);
  const now=Date.now();
  const today=D.stats(state,D.periodBounds(D.dayKey(now)));
  const latest=state.entries.toSorted((a,b)=>b.start-a.start).slice(0,3);
  const receipt=state.entries.find(e=>e.id===lastStopped&&e.kind==='nursing');
  const proposal=state.settings.routines.suggestSide?D.suggestedSide(state):null;
  if(receipt)return nursingReceipt(receipt,sleep);
  return `<div class="home-grid">
    <section class="home-actions"><h1>Commencer une activité</h1>
      <section class="nursing-card start-card" aria-label="Allaitement">
        <div>${icon('nursing')}<h2>Allaitement</h2><p>Démarrer une tétée</p></div>
        <button class="start-control" data-action="start-nursing">${icon('play')} START</button>
      </section>
      <div class="start-side"><span>${proposal?'Sein suggéré : '+sideName(proposal).toLowerCase():'Sein de départ · facultatif'}</span>${sidePicker()}</div>
      <div class="quick-actions">${bottleShortcut()}${sleepCard(sleep)}</div>
    </section>
    <section class="daily-overview"><button class="section-link" data-action="today"><h2>Aujourd’hui <span>· ${esc(dateLabel(now))}</span></h2>${icon('chevron')}</button>${summaryCards(today,true)}</section>
    <section class="recent-section"><div class="section-title"><h2>${latest.length>1?'Dernières activités':'Dernière activité'}</h2><button class="text-button" data-action="manual">${icon('plus')} Ajouter</button></div>
      ${latest.length?`<div class="card activity-list">${latest.map(entryRow).join('')}</div>`:empty('Aucune activité enregistrée','Les tétées, biberons et sommeils apparaîtront ici.')}
    </section></div>`;
}
function bottleShortcut(){
  return `<section class="bottle-card"><button class="quick-action peach" data-action="bottle">${icon('bottle')}<span>Biberon</span><i>${icon('plus')}</i></button></section>`;
}
function nursingSession(entry,sleep){
  const segment=entry.segments.at(-1);
  const paused=segment.end!==null;
  const otherSide=segment.side==='left'?'right':'left';
  return `<div class="session-layout"><section class="nursing-card session-card">
    <div class="session-heading"><button class="icon-button" data-action="nav" data-view="journal" aria-label="Voir le journal">${icon('journal')}</button><h1>Tétée en cours</h1></div>
    <div class="clock-dial ${paused?'paused':''}">
      ${icon('nursing')}<span class="meal-pill">${esc(mealLabel(entry))}</span>
      <div class="big-timer" data-clock="nursing" role="timer">${clockText(D.duration(entry))}</div>
      <p>Début à ${time(entry.start)}${paused?' · En pause':''}</p>
    </div>
    <div class="current-side lavender"><span class="round-icon">${icon('nursing')}</span><div>Sein en cours<strong>${sideName(segment.side)}</strong></div>
      ${segment.side?`<button class="side-switch" data-action="switch-side" data-side="${otherSide}">${icon('switch')} Changer de sein</button>`:''}
    </div>
    ${sidePicker(entry)}
    <div class="timer-controls"><button class="stop-control" data-action="stop-nursing"><strong>${icon('stop')} STOP</strong><span>Terminer et sauvegarder</span></button>
      <button class="pause-button" data-action="pause">${icon(paused?'play':'pause')}<span>${paused?'Reprendre':'Pause'}</span></button></div>
    <div class="forgotten" id="forgotten" hidden>Chronomètre ouvert depuis un moment. Après STOP, vous pourrez corriger l’heure de fin dans le journal.</div>
    <div class="session-context">
      <div>${icon('pin')}<span>Lieu</span><strong>${esc(entry.place??'Non renseigné')}</strong></div>
      <div>${icon('mic')}<span>Ambiance</span><strong>${esc(entry.tags.find(tag=>tag.group==='noise')?.label??(entry.noise?`Signal ${entry.noise.bucket}`:'Non renseignée'))}</strong></div>
    </div>
    <div class="observation-area"><h2>Observations <small>facultatives</small></h2>${tagChips(entry,8)}
      <details id="live-observations"><summary>Plus d’observations</summary>${tagChips(entry,100,8)}<div class="sensor-row">${sensorButtons(entry)}</div></details>
    </div></section>${sleep?`<aside>${sleepCard(sleep)}</aside>`:''}</div>`;
}
const observationGroups=[
  ['pain','Douleur ressentie','bolt'],['agitation','Comportement de bébé','smile'],
  ['satiety','Satiété apparente','heart'],['asleep','Sommeil au sein','rest'],
  ['noise','Ambiance','mic'],['position','Position','nursing'],['custom','Autres observations','sparkles']
];
function groupedTags(tags, renderChip){
  return observationGroups.map(([group,label,symbol])=>{
    const choices=tags.filter(tag=>tag.group===group);
    if(!choices.length)return '';
    return `<div class="observation-group"><div>${icon(symbol)}<strong>${label}</strong></div><div class="chips">${choices.map(renderChip).join('')}</div></div>`;
  }).join('');
}
function nursingReceipt(entry,sleep){
  const sides=['left','right'].filter(side=>D.duration(entry,entry.end,side)>0);
  return `<div class="session-layout"><section class="nursing-card receipt-card">
    <div class="session-heading"><span class="receipt-check">${icon('check')}</span><h1 tabindex="-1">Tétée enregistrée !</h1></div>
    <div class="receipt-summary lavender"><span class="round-icon peach">${icon('nursing')}</span><div><strong>${esc(mealLabel(entry))}</strong><small>${time(entry.start)} → ${time(entry.end)}</small></div><div class="receipt-duration sage"><small>Durée active</small><strong>${durationLabel(D.duration(entry))}</strong></div></div>
    <div class="receipt-sides"><h2>Seins utilisés</h2><div class="chips">${sides.length?sides.map(side=>`<span class="chip selected">${icon('check')} ${sideName(side)} · ${durationLabel(D.duration(entry,entry.end,side))}</span>`).join(''):'<span class="chip">Non renseigné</span>'}${sides.length&&entry.segments.some(s=>s.side===null&&s.end>s.start)?'<span class="chip">Côté partiellement renseigné</span>':''}</div></div>
    <div class="observation-area"><h2>Observations <small>facultatives</small></h2>${groupedTags(state.settings.tags,tag=>tagButton(entry,tag))}</div>
    <button class="notes-link" data-action="edit" data-id="${esc(entry.id)}">${icon('edit')} <span>Notes, lieu et détails</span>${icon('chevron')}</button>
    <div class="saved-actions">${state.settings.routines.mixed?`<button class="secondary-button" data-action="bottle" data-meal="${esc(entry.mealId)}">${icon('plus')} Complément</button>`:''}${state.settings.routines.asleep&&entry.tags.some(t=>t.group==='asleep')&&!sleep?'<button class="secondary-button" data-action="start-sleep">Bébé s’endort</button>':''}</div>
    <button class="primary-button done-button" data-action="finish-receipt">${icon('check')} Terminer</button>
    </section>${sleep?`<aside>${sleepCard(sleep)}</aside>`:''}</div>`;
}
function durationLabel(ms){
  if(ms>=60000)return minutes(ms);
  if(ms>0&&ms<1000)return 'moins de 1 s';
  return `${Math.floor(ms/1000)} s`;
}
function tagButton(entry,tag){
  const on=entry.tags.some(item=>item.id===tag.id);
  return `<button class="chip ${on?'selected':''}" data-action="tag" data-id="${esc(entry.id)}" data-tag="${esc(tag.id)}" aria-pressed="${on}">${on?icon('check'):''}${esc(tag.label)}</button>`;
}
function tagChips(e,limit=100,offset=0){return `<div class="chips">${state.settings.tags.slice(offset,limit).map(tag=>tagButton(e,tag)).join('')}</div>`;}
function sensorButtons(e){return `${state.settings.geoEnabled?`<button class="text-button" data-action="locate" data-id="${esc(e.id)}">${icon('pin')} Repérer le lieu</button>`:''}${state.settings.micEnabled?`<button class="text-button" data-action="sound" data-id="${esc(e.id)}" ${soundBusy?'disabled':''}>${icon('mic')} ${soundBusy?'Mesure en cours…':'Mesurer 3 s'}</button>`:''}${e.noise?`<small>Signal ${esc(e.noise.bucket)} · indicatif</small>`:''}`;}
function placeOptions(current){const all=[...new Set([...(current?[current]:[]),...state.settings.sleepPlaces])];return all.map(p=>`<option ${selected(current,p)} value="${esc(p)}">${esc(p)}</option>`).join('');}
function empty(title,text){return `<div class="empty-state">${icon('leaf')}<h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;}
function mealLabel(e){const g=D.feedGroups(D.allEntries(state)).find(g=>g.id===e.mealId);return g?`Repas nº ${g.number}${g.mixed?' · mixte':''}`:'';}
function entryRow(e){const kind={nursing:'Tétée',bottle:'Biberon',sleep:'Sommeil'}[e.kind],cls={nursing:'sage',bottle:'peach',sleep:'lavender'}[e.kind];let detail='';
  if(e.kind==='nursing')detail=`${minutes(D.duration(e))} · G ${minutes(D.duration(e,e.end,'left'))} / D ${minutes(D.duration(e,e.end,'right'))}${e.segments.some(s=>s.side===null)?' · côté incomplet':''}`;
  if(e.kind==='bottle'){const v=D.bottleVolume(e.offered,e.remaining);detail=`${v===null?'Volume bu non renseigné':`${num(v)} ml bus`} · ${{maternel:'Lait maternel',infantile:'Préparation infantile',mixte:'Lait mixte',autre:'Autre lait'}[e.milk]??'Lait non renseigné'}`;}
  if(e.kind==='sleep')detail=`${minutes(D.duration(e))} · ${e.place??'Lieu non renseigné'}`;
  return `<button class="activity-row" data-action="edit" data-id="${esc(e.id)}"><span class="round-icon ${cls}">${icon(e.kind)}</span><span class="entry-description"><strong>${kind}<span class="meal-label">${esc(mealLabel(e))}</span></strong><span>${esc(detail)}</span>${e.tags.length?`<small>${esc(e.tags.map(t=>t.label).join(' · '))}</small>`:''}</span><span class="entry-time">${time(e.start)}<small>${D.dayKey(e.start)===D.dayKey(Date.now())?'Aujourd’hui':new Date(e.start).toLocaleDateString('fr-BE',{day:'numeric',month:'short'})}</small></span>${icon('chevron')}</button>`;
}
function journal(){const entries=state.entries.filter(e=>(!journalDate||D.dayKey(e.start)===journalDate||D.overlaps(e.start,e.end,...D.periodBounds(journalDate))>0)&&(journalKind==='all'||e.kind===journalKind)).sort((a,b)=>b.start-a.start);const groups=Map.groupBy(entries,e=>D.dayKey(e.start));return `<section class="page-heading"><h1>Journal</h1><button class="primary-button" data-action="manual">${icon('plus')} Ajouter</button></section>
  <div class="filter-bar card"><div class="date-step"><button class="icon-button" data-action="journal-step" data-step="-1" aria-label="Jour précédent">${icon("back")}</button><label class="field"><span class="sr-only">Jour</span><input id="journal-date" type="date" value="${esc(journalDate)}"></label><button class="icon-button" data-action="journal-step" data-step="1" aria-label="Jour suivant">${icon("chevron")}</button></div><label class="field">Activité<select id="journal-kind">${[['all','Toutes les activités'],['nursing','Tétées'],['bottle','Biberons'],['sleep','Sommeil']].map(([v,l])=>`<option value="${v}" ${selected(journalKind,v)}>${l}</option>`).join('')}</select></label><button class="text-button" data-action="clear-filters">Tout afficher</button></div>
  ${journalDate?timeline(entries,journalDate):''}${entries.length?[...groups].map(([day,rows])=>`<section class="journal-group"><div class="section-title"><h2>${esc(dateLabel(rows[0].start))}</h2><span>${rows.length} activité${rows.length>1?'s':''}</span></div><div class="card activity-list">${rows.map(entryRow).join('')}</div></section>`).join(''):empty('Une page encore blanche','Les activités enregistrées apparaîtront ici. Vous pouvez aussi ajouter un moment passé.')}`;}
function timeline(entries,day){const range=D.periodBounds(day);return `<section class="card timeline-card"><h3>Le rythme sur 24 heures</h3><div class="timeline-labels"><span>00 h</span><span>06 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>${['nursing','bottle','sleep'].map(k=>`<div class="timeline-row"><span>${{nursing:'Tétée',bottle:'Biberon',sleep:'Sommeil'}[k]}</span><div class="timeline-track">${entries.filter(e=>e.kind===k).map(e=>{const left=Math.max(0,(Math.max(e.start,range[0])-range[0])/(range[1]-range[0])*100),width=Math.min(100-left,Math.max(.6,D.overlaps(e.start,e.end,...range)/(range[1]-range[0])*100));return `<button class="timeline-event ${k}" style="left:${left}%;width:${width}%" data-action="edit" data-id="${esc(e.id)}" aria-label="${k} à ${time(e.start)}"></button>`;}).join('')}</div></div>`).join('')}</section>`;}
function statistics(){const range=D.periodBounds(anchor,period),s=D.stats(state,range),cross=D.crossTable(state,range,dimension,metric);let days=[];for(let d=new Date(range[0]);d.getTime()<range[1];d.setDate(d.getDate()+1)){const key=D.dayKey(d.getTime());days.push({key,s:D.stats(state,D.periodBounds(key))});}const max=Math.max(1,...days.map(d=>d.s.sleepMs/3600000));const known=cross.rows.reduce((n,r)=>n+r.n,0);const valid=cross.rows.filter(r=>r.n>=3).sort((a,b)=>b.mean-a.mean);
  return `<section class="page-heading"><h1>Statistiques</h1></section><div class="stats-toolbar"><div class="segmented" role="group" aria-label="Période">${[['day','Jour'],['week','Semaine'],['month','Mois']].map(([v,l])=>`<button data-action="period" data-period="${v}" aria-pressed="${period===v}" class="${period===v?'selected':''}">${l}</button>`).join('')}</div><label class="date-select">À partir de<input id="stats-date" aria-label="Date de référence" type="date" value="${anchor}"></label></div><p class="period-label">${new Date(range[0]).toLocaleDateString('fr-BE')} – ${new Date(range[1]-1).toLocaleDateString('fr-BE')} · Activités terminées uniquement</p>${summaryCards(s)}
  <div class="stats-layout">${trendCard(days,max)}
  <section class="card insights"><h2>Dans votre journal</h2><dl><div><dt>Tétée moyenne <small>n = ${s.nursing}</small></dt><dd>${s.avgFeed===null?'—':minutes(s.avgFeed)}</dd></div><div><dt>Intervalle entre repas <small>n = ${s.intervals}</small></dt><dd>${s.avgInterval===null?'—':minutes(s.avgInterval)}</dd></div><div><dt>Sommeil moyen <small>n = ${s.sleeps}</small></dt><dd>${s.avgSleep===null?'—':minutes(s.avgSleep)}</dd></div><div><dt>Gauche / droit</dt><dd>${minutes(s.leftMs)} / ${minutes(s.rightMs)}</dd></div><div><dt>Douleur signalée</dt><dd>${s.painKnown?`${s.painful} / ${s.painKnown}`:'Non renseignée'}</dd></div></dl><p class="muted">Douleur : seules les tétées avec une observation explicite sont comptées. Aucune quantité de lait au sein n’est estimée.</p></section></div>
  <section class="card cross-card"><div class="section-title"><div><h2>Tableau croisé du sommeil</h2></div><span class="badge">${cross.total} période${cross.total>1?'s':''}</span></div><div class="cross-controls"><label class="field">Regrouper par<select id="cross-dimension">${[['place','Lieu du sommeil'],['hour','Heure d’endormissement'],['meal','Repas précédent (≤ 4 h)'],['noise','Ambiance observée']].map(([v,l])=>`<option value="${v}" ${selected(dimension,v)}>${l}</option>`).join('')}</select></label><label class="field">Comparer<select id="cross-metric"><option value="duration" ${selected(metric,'duration')}>Durée moyenne</option><option value="quality" ${selected(metric,'quality')}>Qualité moyenne (1 à 3)</option></select></label></div><div class="table-scroll"><table><caption class="sr-only">Tableau croisé des sommeils enregistrés</caption><thead><tr><th>Groupe</th><th>Périodes</th><th>Valeurs connues (n)</th><th>${metric==='duration'?'Moyenne (min)':'Moyenne / 3'}</th></tr></thead><tbody>${cross.rows.length?cross.rows.map(r=>`<tr><td>${esc(r.label)}</td><td>${r.total}</td><td>${r.n}${r.n<5?' · faible effectif':''}</td><td>${num(r.mean)}</td></tr>`).join(''):'<tr><td colspan="4">Pas encore de données pour cette comparaison.</td></tr>'}</tbody></table></div><div class="analysis-note">${icon('stats')}<div><strong>${valid.length>=2?`Écart descriptif : ${num(valid[0].mean-valid.at(-1).mean)} ${metric==='duration'?'min':'point(s)'}.`:'Encore peu de recul.'}</strong><p>${valid.length>=2?`${esc(valid[0].label)} : n = ${valid[0].n} ; ${esc(valid.at(-1).label)} : n = ${valid.at(-1).n}. `:''}${known} valeur${known>1?'s':''} connue${known>1?'s':''}, ${cross.missing} période${cross.missing>1?'s':''} sans groupe renseigné et ${cross.rows.reduce((n,r)=>n+r.total-r.n,0)} mesure${metric==='quality'?' de qualité':''} manquante${cross.rows.reduce((n,r)=>n+r.total-r.n,0)>1?'s':''}. Les petits effectifs sont instables. Une association ne prouve aucune causalité ; l’âge, l’heure et les observations manquantes peuvent modifier les résultats.</p></div></div><p class="muted">Qualité : 1 difficile, 2 intermédiaire, 3 paisible (échelle subjective). Repas précédent : dernier repas terminé dans les 4 heures avant l’endormissement ; au-delà, inconnu. Ces descriptions ne servent pas à modifier les apports alimentaires ou à retarder un repas.</p></section>${feedingComparison(range)}${sleepDistribution(range)}`;
}
function trendCard(days,sleepMax){
  const sleep=trend==='sleep';
  const maximum=sleep?sleepMax:Math.max(1,...days.map(d=>d.s.nursing+d.s.bottles));
  return `<section class="card chart-card"><div class="section-title"><h2>Évolutions et tendances</h2></div>
    <div class="segmented chart-tabs" role="group" aria-label="Indicateur">${[['feeding','Alimentation'],['sleep','Sommeil']].map(([key,label])=>`<button data-action="trend" data-trend="${key}" class="${trend===key?'selected':''}" aria-pressed="${trend===key}">${label}</button>`).join('')}</div>
    <h3>${sleep?'Durée du sommeil par jour':'Tétées et biberons par jour'}</h3>
    <div class="bar-chart ${sleep?'sleep-trend':'feed-trend'}">${days.map(({key,s})=>{
      const value=sleep?s.sleepMs/3600000:s.nursing+s.bottles;
      const date=new Date(key+'T12:00:00');
      const detail=sleep?minutes(s.sleepMs):`${s.nursing} tétées, ${s.bottles} biberons`;
      return `<div class="bar-column" title="${esc(dateLabel(date))} · ${detail}"><span>${num(value)}</span><div class="bar-track" aria-hidden="true">${sleep?`<div class="bar" style="height:${value/maximum*100}%"></div>`:`<div class="bar feed-bar" style="height:${s.nursing/maximum*100}%"></div><div class="bar bottle-bar" style="height:${s.bottles/maximum*100}%"></div>`}</div><small>${date.toLocaleDateString('fr-BE',{day:'numeric',...(period==='month'?{}:{weekday:'short'})})}</small><span class="sr-only">${detail}</span></div>`;
    }).join('')}</div>
    ${sleep?'<p class="muted">Durées en heures, réparties sur les jours traversés.</p>':'<div class="chart-legend"><span>Tétées</span><span>Biberons</span></div>'}</section>`;
}
function sleepDistribution(range){
  const colors=['#67a68d','#ac90de','#77a5d7','#f4bd86','#d981aa','#9183c2'];
  const groups=new Map();
  for(const entry of state.entries){
    if(entry.kind!=='sleep')continue;
    const duration=D.duration(entry,entry.end,null,range);
    if(!duration)continue;
    const place=entry.place??'Lieu non renseigné';
    groups.set(place,(groups.get(place)??0)+duration);
  }
  const ordered=[...groups].sort((a,b)=>b[1]-a[1]);
  const rows=ordered.slice(0,colors.length);
  if(ordered.length>colors.length){
    rows.splice(colors.length-1,1,['Autres lieux',ordered.slice(colors.length-1).reduce((sum,row)=>sum+row[1],0)]);
  }
  if(!rows.length)return '';
  const total=rows.reduce((sum,row)=>sum+row[1],0);
  let from=0;
  const stops=rows.map(([,value],index)=>{
    const start=from;
    from+=value/total*100;
    return `${colors[index]} ${start}% ${from}%`;
  }).join(',');
  return `<section class="card distribution"><h2>Répartition du sommeil par lieu</h2><div class="distribution-body">
    <div class="donut" style="--slices:${stops}" aria-hidden="true"><strong>${minutes(total)}</strong></div>
    <ul>${rows.map(([place,value],index)=>`<li><i style="--dot:${colors[index]}"></i><span>${esc(place)}</span><strong>${num(value/total*100)} %</strong></li>`).join('')}</ul></div></section>`;
}
function feedingComparison(range){const entries=state.entries.filter(e=>e.kind==='nursing'&&e.start>=range[0]&&e.start<range[1]);const groups=new Map();for(const e of entries){const key=e.tags.find(t=>t.group==='position')?.label??'Position non renseignée';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}return `<section class="card cross-card"><h2>Position × douleur signalée</h2><div class="table-scroll"><table><thead><tr><th>Position</th><th>Tétées</th><th>Douleur renseignée (n)</th><th>Avec douleur</th></tr></thead><tbody>${[...groups].map(([label,rows])=>{const pain=rows.filter(e=>e.tags.some(t=>t.group==='pain')),yes=pain.filter(e=>e.tags.some(t=>t.group==='pain'&&t.value>0));return `<tr><td>${esc(label)}</td><td>${rows.length}</td><td>${pain.length}</td><td>${pain.length?`${yes.length} (${num(yes.length/pain.length*100)} %)`:'—'}</td></tr>`;}).join('')||'<tr><td colspan="4">Aucune tétée sur cette période.</td></tr>'}</tbody></table></div><p class="muted">Une absence d’observation ne signifie pas une absence de douleur. Comparaison descriptive, sans conclusion médicale ni causale.</p></section>`;}

function settings(){
  const s=state.settings,r=s.routines;
  const options=[['routines','Automatismes','sparkles'],['general','Général','settings'],['privacy','Confidentialité','shield']];
  const tabs=`<div class="segmented settings-tabs" role="group" aria-label="Catégories des réglages">${options.map(([name,label,symbol])=>`<button data-action="settings-tab" data-tab="${name}" aria-pressed="${settingsTab===name}" class="${settingsTab===name?'selected':''}">${icon(symbol)}${label}</button>`).join('')}</div>`;
  let content;
  if(settingsTab==='routines'){
    content=`<section class="card settings-card"><h2>${icon("sparkles")} Automatismes et aides</h2>${toggle('suggestSide','Proposer l’autre sein','Proposition visible, à confirmer d’un clic.',r.suggestSide)}${toggle('mixed','Proposer un repas mixte','Un complément peut rejoindre le repas récent.',r.mixed)}<label class="field inline-field">Fenêtre du complément (minutes)<input type="number" min="1" max="240" id="mixed-window" value="${r.mixedWindow}"></label>${toggle('asleep','Sommeil au sein','Après une tétée marquée « endormi·e », proposer le chrono sommeil.',r.asleep)}${toggle('forgotten','Chronomètre de tétée oublié','Afficher un rappel dans l’application ouverte.',r.forgotten)}<label class="field inline-field">Rappeler après (minutes)<input type="number" min="5" max="240" id="forgotten-minutes" value="${r.forgottenMinutes}"></label>${toggle('night','Ambiance nocturne','Activer le mode sombre sur la plage choisie, en apparence automatique.',r.night)}<div class="field-pair"><label class="field">Début (heure)<input id="night-start" type="number" min="0" max="23" value="${r.nightStart}"></label><label class="field">Fin (heure)<input id="night-end" type="number" min="0" max="23" value="${r.nightEnd}"></label></div><p class="muted">Les rappels s’affichent pendant que l’application est ouverte.</p></section>
    <button class="privacy-link sage" data-action="settings-tab" data-tab="privacy">${icon('shield')} <span><strong>Confidentialité et contrôle</strong><small>Gérer la localisation et le microphone</small></span>${icon('chevron')}</button>`;
  }else if(settingsTab==='privacy'){
    content=`<section class="card settings-card privacy-card"><span class="round-icon sage">${icon('shield')}</span><h2>Confidentialité et contrôle</h2><p>Votre journal se synchronise avec votre compte et reste disponible sur cet appareil. L’administration peut le consulter pour l’assistance, en lecture seule.</p><div class="privacy-divider"></div>${toggle('geo','Localisation ponctuelle','Désactivée par défaut. Reconnaître un lieu habituel au START, sans suivi continu.',s.geoEnabled,'permission')}${toggle('mic','Microphone facultatif','Désactivé par défaut. Mesure locale de 3 secondes, uniquement à votre demande.',s.micEnabled,'permission')}<p class="muted">Aucun audio conservé. Le signal relatif dépend du téléphone ; ce n’est pas un sonomètre. Les événements conservent seulement un nom de lieu, jamais les coordonnées GPS.</p><button class="secondary-button" data-action="habitual">${icon('pin')} Ajouter un lieu habituel ici</button><ul class="editable-list">${s.habitualPlaces.map((p,i)=>`<li><span>${esc(p.label)} <small>rayon ${p.radius} m</small></span><button data-action="delete-habitual" data-index="${i}" aria-label="Supprimer ${esc(p.label)}">${icon('close')}</button></li>`).join('')}</ul><p class="muted">Les lieux habituels conservent localement des coordonnées arrondies à 0,001° et un rayon de 300 m. Un lieu incertain reste inconnu. Supprimer un lieu efface ses coordonnées.</p></section><section class="card settings-card"><h2>Export & sauvegarde</h2><div class="export-buttons"><button class="secondary-button" data-action="export-json">${icon('download')} Sauvegarde JSON</button><button class="secondary-button" data-action="export-csv">${icon('download')} Export CSV</button><button class="text-button" data-action="import">Restaurer une sauvegarde JSON</button></div><p class="muted">Le JSON inclut les chronos en cours et les réglages, y compris les lieux habituels. Le CSV contient les activités terminées. Conservez les exports dans un endroit privé. Le navigateur peut effacer son stockage : exportez régulièrement.</p><button class="text-button" data-action="persist">Demander un stockage persistant</button></section><section class="card settings-card"><h2>Synchronisation</h2><p>Connectez-vous au même compte sur vos appareils pour retrouver votre journal. Les saisies hors ligne seront envoyées au retour du réseau.</p><p class="muted">La démonstration, les coordonnées des lieux habituels et les autorisations des capteurs restent sur chaque appareil.</p></section><button class="danger-link" data-action="erase">Effacer ${mode==='demo'?'la démonstration':'mon journal'}</button>`;
  }else{
    content=`<section class="card settings-card"><h2>Affichage & installation</h2><label class="field">Apparence<select id="theme-setting"><option value="auto" ${selected(s.theme,'auto')}>Automatique (système et routine nocturne)</option><option value="light" ${selected(s.theme,'light')}>Claire</option><option value="dark" ${selected(s.theme,'dark')}>Sombre</option></select></label><button class="secondary-button" data-action="install">${icon('download')} Installer BébéSuivi</button><p class="muted">iPhone / iPad : Safari → Partager → Sur l’écran d’accueil. Android / ordinateur : menu du navigateur → Installer. HTTPS est nécessaire hors de localhost.</p><div class="status-line">${icon(offlineReady?'check':'clock')} ${offlineReady?'L’application est prête hors connexion.':'Le cache hors connexion est en préparation ou indisponible.'}</div></section><section class="card settings-card"><div class="section-title"><div><h2>Lieux de sommeil</h2></div><button class="text-button" data-action="add-place">${icon('plus')} Ajouter</button></div><ul class="editable-list">${s.sleepPlaces.map((p,i)=>`<li><span>${esc(p)}</span><button data-action="rename-place" data-index="${i}" aria-label="Renommer ${esc(p)}">${icon('edit')}</button><button data-action="delete-place" data-index="${i}" aria-label="Retirer ${esc(p)}">${icon('close')}</button></li>`).join('')}</ul><p class="muted">Ces lieux décrivent les observations ; ils ne sont pas des recommandations de couchage. Les changements de liste préservent les libellés du journal.</p></section><section class="card settings-card"><div class="section-title"><div><h2>Pastilles d’observation</h2></div><button class="text-button" data-action="add-tag">${icon('plus')} Ajouter</button></div><div class="editable-chips">${s.tags.map((t,i)=>`<span class="editable-chip">${esc(t.label)}<button data-action="rename-tag" data-index="${i}" aria-label="Renommer ${esc(t.label)}">${icon('edit')}</button><button data-action="delete-tag" data-index="${i}" aria-label="Retirer ${esc(t.label)}">${icon('close')}</button></span>`).join('')}</div><p class="muted">Les pastilles restent facultatives. Une seule réponse par thème, plusieurs observations personnelles possibles.</p></section><section class="card settings-card"><h2>Mode démonstration</h2><p>Explorez les statistiques avec des données fictives dans un espace séparé.</p><button class="secondary-button" data-action="mode" data-mode="${mode==='demo'?'real':'demo'}">${mode==='demo'?'Revenir à mes données':'Explorer la démonstration'} ${icon('arrow')}</button></section>`;
  }
  return `<section class="page-heading"><h1>Réglages</h1></section>${tabs}<div class="settings-layout ${settingsTab}">${content}</div>`;
}
function toggle(key,title,description,value,kind='routine'){return `<label class="toggle-row"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" data-toggle="${kind}" data-key="${key}" ${checked(value)}><span class="switch" aria-hidden="true"></span></label>`;}

function openModal(html){modal.innerHTML=`<div class="dialog-top"><button class="icon-button" data-close aria-label="Fermer">${icon('back')}</button></div>${html}`;modal.showModal();}
function closeModal(){modal.close();modal.innerHTML='';}
function mealOptions(value,exclude){return `<option value="new" ${selected(value,'new')}>Nouveau repas</option>${D.feedGroups(D.allEntries(state)).filter(g=>g.id!==exclude).toReversed().slice(0,100).map(g=>`<option value="${esc(g.id)}" ${selected(value,g.id)}>Repas nº ${g.number} · ${new Date(g.start).toLocaleDateString('fr-BE')} à ${time(g.start)}${g.mixed?' · mixte':''}</option>`).join('')}`;}
function optionalNumber(value){return value===''?null:Number(value);}
function editActivity(id=null,kind='nursing',meal=null){
  const existing=id?state.entries.find(e=>e.id===id):null;if(id&&!existing){toast('Cette activité a été supprimée.');return;}
  const now=Date.now(),e=existing?structuredClone(existing):{id:D.uid(),kind,start:now,end:now,tags:[],notes:'',place:null,milk:null,offered:null,remaining:null,quality:null,wakes:null,segments:[{side:null,start:now,end:now}],mealId:D.uid()};
  kind=e.kind;let mealValue=existing?e.mealId:meal??'new';
  if(!existing&&!meal&&kind==='bottle'&&state.settings.routines.mixed){const last=D.feedGroups(state.entries).at(-1);if(last&&now-Math.max(...last.entries.map(x=>x.end))<=state.settings.routines.mixedWindow*60000)mealValue=last.id;}
  const nursingTimes=kind==='nursing'?['left','right',null].map(side=>e.segments.filter(s=>s.side===side).reduce((n,s)=>n+s.end-s.start,0)/1000):[];
  const formTags=structuredClone(e.tags);
  const options=[...new Map([...state.settings.tags,...e.tags].map(t=>[t.id,t])).values()];
  const renderTag=tag=>`<button type="button" class="chip ${formTags.some(t=>t.id===tag.id)?'selected':''}" data-form-tag="${esc(tag.id)}" aria-pressed="${formTags.some(t=>t.id===tag.id)}">${esc(tag.label)}</button>`;
  const types={nursing:'Allaitement',bottle:'Biberon',sleep:'Sommeil'};
  openModal(`<h2 id="dialog-title">${existing?'Modifier':'Ajouter'} ${{nursing:'une tétée',bottle:'un biberon',sleep:'un sommeil'}[kind]}</h2><div class="form-kind ${{nursing:'sage',bottle:'peach',sleep:'lavender'}[kind]}">${icon(kind)} ${types[kind]}</div><form id="activity-form"><div class="form-error" role="alert"></div><div class="field-pair"><label class="field">Début<input name="start" type="datetime-local" step="1" required value="${localInput(e.start)}"></label><label class="field">Fin<input name="end" type="datetime-local" step="1" required value="${localInput(e.end)}"></label></div>
  ${kind!=='sleep'?`<label class="field">Regrouper dans un repas<select name="meal">${mealOptions(mealValue)}</select></label><p class="muted">Les numéros sont recalculés par jour, dans l’ordre du premier événement du repas. Un complément partage le même numéro.</p>`:''}
  ${kind==='nursing'?`<p class="field-title">Temps actif par côté (secondes)</p><div class="field-triple">${['Gauche','Droit','Non renseigné'].map((label,i)=>`<label class="field">${label}<input name="side-${i}" type="number" min="0" step="0.001" value="${nursingTimes[i]}"></label>`).join('')}</div><p class="muted">Le temps restant entre début et fin compte comme pause. Aucun volume de lait au sein n’est calculé.</p>`:''}
  ${kind==='bottle'?`<label class="field">Type de lait<select name="milk"><option value="">Non renseigné</option>${[['maternel','Lait maternel tiré'],['infantile','Préparation infantile'],['mixte','Mixte'],['autre','Autre']].map(([v,l])=>`<option value="${v}" ${selected(e.milk,v)}>${l}</option>`).join('')}</select></label><div class="field-pair"><label class="field">Proposé (ml)<input name="offered" inputmode="decimal" type="number" min="0" max="2000" step="0.1" placeholder="Inconnu" value="${e.offered??''}"></label><label class="field">Restant (ml)<input name="remaining" inputmode="decimal" type="number" min="0" max="2000" step="0.1" placeholder="Inconnu" value="${e.remaining??''}"></label></div><div class="quick-volumes">${[30,60,90,120,150,180].map(v=>`<button type="button" data-volume="${v}">${v} ml</button>`).join('')}</div><div class="volume-result">Quantité bue <strong id="volume-result">— ml</strong></div><p class="muted">Le volume bu est calculé seulement si les deux volumes sont renseignés. Mettez « 0 » dans restant si tout a été bu.</p>`:''}
  ${kind==='sleep'?`<div class="sleep-duration lavender">Durée <strong id="sleep-duration">—</strong></div><label class="field">Lieu du sommeil<select name="place"><option value="">Non renseigné</option>${placeOptions(e.place)}</select></label><div class="field-pair"><label class="field">Qualité apparente<select name="quality"><option value="">Non renseignée</option>${[1,2,3].map((v,i)=>`<option value="${v}" ${selected(e.quality,v)}>${['Difficile','Intermédiaire','Paisible'][i]}</option>`).join('')}</select></label><label class="field">Nombre de réveils<input name="wakes" type="number" min="0" step="1" placeholder="Inconnu" value="${e.wakes??''}"></label></div>`:`<label class="field">Lieu / contexte (facultatif)<input name="place" maxlength="80" value="${esc(e.place)}" placeholder="Non renseigné"></label>`}
  <details ${existing?'open':''}><summary>Observations facultatives</summary>${groupedTags(options,renderTag)}<label class="field form-notes">Notes<textarea name="notes" maxlength="4000" rows="3" placeholder="Facultatif">${esc(e.notes)}</textarea></label></details>
  <div class="dialog-actions"><button class="primary-button" type="submit">${icon('check')} Enregistrer</button>${existing?'<button class="danger-link" type="button" id="delete-entry">Supprimer</button>':'<button class="text-button" type="button" data-close>Annuler</button>'}</div></form>`);
  const form=modal.querySelector('form');
  if(inspection){
    modal.querySelector('#dialog-title').textContent='Détail de l’activité';
    form.querySelectorAll('input, select, textarea, button:not([data-close])').forEach(control=>{control.disabled=true;if(control.matches('button[type="submit"],#delete-entry'))control.hidden=true;});
    form.onsubmit=event=>event.preventDefault();
    return;
  }
  if(kind==='sleep'){
    const duration=form.querySelector('#sleep-duration');
    const update=()=>{
      const ms=new Date(form.elements.end.value)-new Date(form.elements.start.value);
      duration.textContent=Number.isFinite(ms)&&ms>=0?durationLabel(ms):'—';
    };
    form.addEventListener('input',update);
    update();
  }
  const updateVolume=()=>{if(kind!=='bottle')return;try{const v=D.bottleVolume(optionalNumber(form.elements.offered.value),optionalNumber(form.elements.remaining.value));modal.querySelector('#volume-result').textContent=v===null?'— ml':`${num(v)} ml`;}catch{modal.querySelector('#volume-result').textContent='À vérifier';}};
  updateVolume();form.addEventListener('input',updateVolume);
  form.addEventListener('click',event=>{const vol=event.target.closest('[data-volume]');if(vol){form.elements.offered.value=vol.dataset.volume;updateVolume();}const b=event.target.closest('[data-form-tag]');if(b){const t=[...state.settings.tags,...e.tags].find(t=>t.id===b.dataset.formTag);const temp={tags:formTags};D.selectTag(temp,t);formTags.splice(0,formTags.length,...temp.tags);form.querySelectorAll('[data-form-tag]').forEach(btn=>{const on=formTags.some(t=>t.id===btn.dataset.formTag);btn.classList.toggle('selected',on);btn.setAttribute('aria-pressed',on);});}});
  form.onsubmit=async event=>{event.preventDefault();const data=new FormData(form);try{
    const parsedStart=new Date(data.get('start')).getTime(),parsedEnd=new Date(data.get('end')).getTime();
    // datetime-local is shown to the second; preserve saved sub-second precision when unchanged.
    const start=existing&&parsedStart===new Date(localInput(e.start)).getTime()?e.start:parsedStart;
    const end=existing&&parsedEnd===new Date(localInput(e.end)).getTime()?e.end:parsedEnd;
    const updated={...e,start,end,tags:formTags,notes:data.get('notes')?.trim()??'',place:data.get('place')?.trim()||null,updatedAt:Date.now()};
    if(kind!=='sleep')updated.mealId=data.get('meal')==='new'?D.uid():data.get('meal');
    if(kind==='bottle'){updated.offered=optionalNumber(data.get('offered'));updated.remaining=optionalNumber(data.get('remaining'));updated.milk=data.get('milk')||null;D.bottleVolume(updated.offered,updated.remaining);}
    if(kind==='sleep'){updated.quality=optionalNumber(data.get('quality'));updated.wakes=optionalNumber(data.get('wakes'));}
    if(kind==='nursing'){
      const values=[0,1,2].map(i=>Number(data.get(`side-${i}`)));
      if(values.some(v=>!Number.isFinite(v)||v<0))throw new Error('Les temps par côté doivent être positifs.');
      if(existing&&values.every((v,i)=>v===nursingTimes[i])&&updated.end-updated.start===e.end-e.start){const delta=updated.start-e.start;updated.segments=e.segments.map(s=>({...s,start:s.start+delta,end:s.end+delta}));}
      else{let cursor=updated.start;updated.segments=values.flatMap((v,i)=>{if(!v)return [];const s={side:['left','right',null][i],start:cursor,end:cursor+v*1000};cursor=s.end;return [s];});if(!updated.segments.length)updated.segments=[{side:null,start:updated.start,end:updated.start}];}
    }
    if(updated.start>Date.now()+60000||updated.end>Date.now()+60000)throw new Error('Une activité passée ne peut pas être datée dans le futur.');
    D.validateEntry(updated);
    const ok=await mutate(s=>{if(existing){const current=s.entries.find(x=>x.id===e.id);if(!current||current.updatedAt!==e.updatedAt)throw new Error('Cette activité a changé dans un autre onglet. Fermez puis rouvrez-la avant de modifier.');}return D.upsertEntry(s,updated);},'Activité enregistrée sur cet appareil.');if(ok)closeModal();
  }catch(err){form.querySelector('.form-error').textContent=err.message;}};
  const del=modal.querySelector('#delete-entry');if(del)del.onclick=()=>confirmAction('Supprimer cette activité ?','Cette suppression concerne uniquement cette activité. Les autres moments du repas sont conservés.',async()=>{await mutate(s=>{s.entries=s.entries.filter(x=>x.id!==e.id);return s;},'Activité supprimée.');});
}
function confirmAction(title,description,callback,phrase=null){closeModal();openModal(`<h2 id="dialog-title">${title}</h2><p>${description}</p><form id="confirm-form">${phrase?`<label class="field">Saisir ${phrase}<input name="confirmation" required autocomplete="off"></label>`:''}<div class="dialog-actions"><button class="primary-button danger" type="submit">Confirmer</button><button type="button" class="text-button" data-close>Annuler</button></div></form>`);modal.querySelector('form').onsubmit=async e=>{e.preventDefault();if(phrase&&new FormData(e.target).get('confirmation')!==phrase)return toast(`Saisissez ${phrase} pour confirmer.`);closeModal();await callback();};}
function textDialog(title,label,value,callback){openModal(`<h2 id="dialog-title">${title}</h2><form><label class="field">${label}<input name="value" value="${esc(value)}" required maxlength="80" autocomplete="off"></label><div class="dialog-actions"><button class="primary-button">Enregistrer</button><button type="button" class="text-button" data-close>Annuler</button></div></form>`);modal.querySelector('form').onsubmit=async e=>{e.preventDefault();const v=new FormData(e.target).get('value').trim();if(v){closeModal();await callback(v);}};}
function manualDialog(){openModal(`<h2 id="dialog-title">Un moment passé</h2><p>Choisissez le type d’activité à ajouter.</p><div class="manual-choices">${[['nursing','Une tétée'],['bottle','Un biberon'],['sleep','Un sommeil']].map(([k,l])=>`<button class="secondary-button" data-manual-kind="${k}">${icon(k)}${l}${icon('arrow')}</button>`).join('')}</div>`);modal.querySelectorAll('[data-manual-kind]').forEach(b=>b.onclick=()=>{closeModal();editActivity(null,b.dataset.manualKind);});}

async function locate(id,silent=false){const capturedMode=mode,target=repo;try{const p=await currentPosition();if(target!==repo||mode!==capturedMode)return;const label=recognizePlace(p.coords,state.settings.habitualPlaces);const ok=await mutate(s=>{const e=D.allEntries(s).find(e=>e.id===id);if(e){e.place=label;e.updatedAt=Date.now();}return s;});if(ok&&!silent)toast(label?`Lieu reconnu : ${label}`:'Lieu inconnu ; aucune position précise conservée.');}catch(e){if(!silent&&target===repo)toast(e.message);}}
async function startActivity(kind){const now=Date.now();const ok=await mutate(s=>kind==='nursing'?D.startNursing(s,now,nextSide):D.startSleep(s,now),kind==='nursing'?'Tétée démarrée et début sauvegardé.':'Sommeil démarré et début sauvegardé.');if(ok){nextSide=null;lastStopped=null;render();if(kind==='nursing')window.scrollTo(0,0);if(kind==='nursing'&&state.settings.geoEnabled&&state.settings.habitualPlaces.length)locate(state.active.nursing.id,true);}}
async function readMode(target,space){const saved=await target.read(space);if(space==='demo'&&!saved.entries.length&&!Object.values(saved.active).some(Boolean))return target.mutate(space,s=>s.entries.length||Object.values(s.active).some(Boolean)?s:D.demoState());return saved;}
async function changeMode(to){const target=repo;if(busy||!target)return;mode=to;try{localStorage.setItem(`bebesuivi-mode:${target.accountId}`,to);}catch{}const next=await readMode(target,to);if(target!==repo||mode!==to)return;state=next;lastStopped=null;nextSide=null;render();toast(to==='demo'?'Démonstration : exemples fictifs uniquement.':'Votre journal réel est ouvert.');}
function download(content,type,extension){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=`bebesuivi-${mode}-${D.dayKey(Date.now())}.${extension}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function exportJSON(){download(JSON.stringify({app:'BébéSuivi',schema:D.SCHEMA,mode,exportedAt:new Date().toISOString(),state},null,2),'application/json','json');}
async function importJSON(){
  const target=repo;
  openModal(`<h2 id="dialog-title">Restaurer une sauvegarde</h2><p>La restauration remplace cet espace (${mode==='demo'?'démonstration':'données réelles'}). Exportez-le d’abord si nécessaire.</p><label class="field">Sauvegarde BébéSuivi JSON<input id="import-file" type="file" accept="application/json,.json"></label><div class="form-error" role="alert"></div>`);
  modal.querySelector('input').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>20000000)throw new Error('Sauvegarde trop volumineuse (maximum 20 Mo).');const backup=JSON.parse(await file.text());
    if(target!==repo)return;
    validateBackup(backup);
    if(backup.mode==='demo'&&mode==='real')throw new Error('Les données fictives doivent être restaurées dans le mode démonstration.');
    if(backup.mode==='real'&&mode==='demo')throw new Error('Revenez à vos données réelles pour restaurer cette sauvegarde.');
    confirmAction('Remplacer cet espace ?',`${backup.state.entries.length} activités et les chronomètres de cette sauvegarde seront restaurés.`,async()=>{await mutate(()=>backup.state,'Sauvegarde restaurée.');},'RESTAURER');
  }catch(err){const problem=modal.querySelector('.form-error');if(target===repo&&problem)problem.textContent=err.message;}};
}
function validateBackup(b){
  if(!b||b.app!=='BébéSuivi'||b.schema!==D.SCHEMA||!['demo','real'].includes(b.mode)||!Array.isArray(b.state?.entries)||b.state.schema!==D.SCHEMA)throw new Error('Ce fichier n’est pas une sauvegarde BébéSuivi compatible.');
  b.state.entries.forEach(D.validateEntry);const ids=new Set();for(const e of b.state.entries){if(ids.has(e.id))throw new Error('Identifiants dupliqués.');ids.add(e.id);}
  const a=b.state.active;if(!a||!Object.hasOwn(a,'nursing')||!Object.hasOwn(a,'sleep'))throw new Error('Chronomètres invalides.');
  for(const [k,e]of Object.entries(a)){if(!['nursing','sleep'].includes(k))throw new Error('Chronomètre inconnu.');if(!e)continue;if(e.kind!==k||e.end!==null||ids.has(e.id))throw new Error('Chronomètre invalide.');let end=Date.now();if(e.kind==='nursing'){if(!Array.isArray(e.segments)||!e.segments.length||e.segments.filter(s=>s.end===null).length>1||e.segments.slice(0,-1).some(s=>s.end===null))throw new Error('Segments invalides.');end=Math.max(end,e.start,...e.segments.map(s=>s.end??s.start));}D.validateEntry({...e,end,segments:e.segments?.map(s=>({...s,end:s.end??end}))});ids.add(e.id);}
  const s=b.state.settings;if(!s||!['auto','light','dark'].includes(s.theme)||!Array.isArray(s.tags)||!Array.isArray(s.sleepPlaces)||!Array.isArray(s.habitualPlaces)||!s.routines)throw new Error('Réglages invalides.');
  if(s.tags.some(t=>!t||typeof t.id!=='string'||typeof t.label!=='string'||typeof t.group!=='string')||s.sleepPlaces.some(p=>typeof p!=='string')||s.habitualPlaces.some(p=>typeof p.label!=='string'||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||!Number.isFinite(p.radius)))throw new Error('Réglages de lieux ou observations invalides.');
  const defaults=D.initialState().settings;s.routines={...defaults.routines,...s.routines};
  for(const [key,min,max]of [['mixedWindow',1,240],['forgottenMinutes',5,240],['nightStart',0,23],['nightEnd',0,23]])if(!Number.isInteger(s.routines[key])||s.routines[key]<min||s.routines[key]>max)throw new Error('Paramètre de routine invalide.');
  s.geoEnabled=false;s.micEnabled=false; // Restoring never grants consent to sensors.
}

root.addEventListener('click',async event=>{const button=event.target.closest('[data-action]');if(!button)return;const a=button.dataset.action;try{
  if(inspection){
    if(a==='inspection-exit'){await exitInspection();return;}
    if(a==='inspection-view'){view=button.dataset.view;render();return;}
    if(!['edit','journal-step','clear-filters','trend','period','today'].includes(a))return;
  }
  if(a==='feedback-open'||a==='notification-open'){feedback.open(a==='notification-open'?'notifications':'inbox',button);return;}
  if(a==='sync-retry'){sync?.queue(0);return;}
  if(a==='sync-choose'){
    const server=button.dataset.side==='server';
    if(confirm(server?'Utiliser la copie serveur ? Les changements propres à cet appareil seront remplacés.':'Publier cette copie ? Les changements propres à la version serveur seront remplacés.')){
      try{if(!await sync?.choose(button.dataset.side))toast('Synchronisation en cours. Réessayez dans un instant.');}catch(error){toast(error.message);}
    }
    return;
  }
  if(a==='nav'){
    if(button.dataset.view==='reglages')settingsTab='general';
    navigate(button.dataset.view);
  }
  if(a==='settings-tab'){settingsTab=button.dataset.tab;navigate('reglages');}
  if(a==='today'){journalDate=D.dayKey(Date.now());journalKind='all';navigate('journal');}
  if(a==='finish-receipt'){lastStopped=null;render();window.scrollTo(0,0);}
  if(a==='trend'){trend=button.dataset.trend;render();}
  if(a==='retry')location.reload();
  if(a==='start-nursing')await startActivity('nursing');
  if(a==='start-sleep')await startActivity('sleep');
  if(a==='stop-nursing'){const id=state.active.nursing?.id;if(await mutate(s=>D.stopActivity(s,'nursing',Date.now()),'Tétée sauvegardée. Vous pouvez quitter l’app.')){lastStopped=id;render();window.scrollTo(0,0);root.querySelector('.receipt-card h1')?.focus({preventScroll:true});}}
  if(a==='stop-sleep')await mutate(s=>D.stopActivity(s,'sleep',Date.now()),'Sommeil sauvegardé. Les détails sont modifiables dans le journal.');
  if(a==='pause')await mutate(s=>D.pauseNursing(s,Date.now()),state.active.nursing?.segments.at(-1).end===null?'Pause enregistrée.':'Chrono repris.');
  if(a==='side'||a==='switch-side'){const side=button.dataset.side;if(state.active.nursing)await mutate(s=>D.changeSide(s,side,Date.now()),'Côté enregistré.');else{nextSide=nextSide===side?null:side;render();}}
  if(a==='tag'){const t=state.settings.tags.find(t=>t.id===button.dataset.tag);await mutate(s=>{const e=D.allEntries(s).find(e=>e.id===button.dataset.id);if(e&&t){D.selectTag(e,t);e.updatedAt=Date.now();}return s;});}
  if(a==='bottle')editActivity(null,'bottle',button.dataset.meal);
  if(a==='edit')editActivity(button.dataset.id);
  if(a==='manual')manualDialog();
  if(a==='journal-step'){
    const date=new Date((journalDate||D.dayKey(Date.now()))+'T12:00:00');
    date.setDate(date.getDate()+Number(button.dataset.step));
    journalDate=D.dayKey(date);
    render();
  }
  if(a==='clear-filters'){journalDate='';journalKind='all';render();}
  if(a==='period'){period=button.dataset.period;render();}
  if(a==='theme')await mutate(s=>{s.settings.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';return s;});
  if(a==='mode')await changeMode(button.dataset.mode);
  if(a==='export-json')exportJSON();
  if(a==='export-csv')download(D.csvExport(state),'text/csv;charset=utf-8','csv');
  if(a==='import')await importJSON();
  if(a==='add-place')textDialog('Un nouveau lieu','Nom du lieu','',async v=>mutate(s=>{if(!s.settings.sleepPlaces.includes(v))s.settings.sleepPlaces.push(v);return s;},'Lieu ajouté.'));
  if(a==='rename-place'){const i=Number(button.dataset.index);textDialog('Renommer le lieu','Nom du lieu',state.settings.sleepPlaces[i],v=>mutate(s=>{s.settings.sleepPlaces[i]=v;return s;},'Liste mise à jour. Les anciens événements gardent leur libellé.'));}
  if(a==='delete-place')await mutate(s=>{s.settings.sleepPlaces.splice(Number(button.dataset.index),1);return s;},'Lieu retiré de la liste. Le journal est conservé.');
  if(a==='add-tag')textDialog('Une observation personnelle','Texte de la pastille','',v=>mutate(s=>{s.settings.tags.push({id:D.uid(),label:v,group:'custom',value:true});return s;},'Pastille ajoutée.'));
  if(a==='rename-tag'){const i=Number(button.dataset.index);textDialog('Renommer la pastille','Texte de la pastille',state.settings.tags[i].label,v=>mutate(s=>{s.settings.tags[i].label=v;return s;},'Pastille mise à jour.'));}
  if(a==='delete-tag')await mutate(s=>{s.settings.tags.splice(Number(button.dataset.index),1);return s;},'Pastille retirée. Les observations passées sont conservées.');
  if(a==='delete-habitual')await mutate(s=>{s.settings.habitualPlaces.splice(Number(button.dataset.index),1);return s;},'Lieu et coordonnées supprimés.');
  if(a==='habitual'){const target=repo;textDialog('Un lieu habituel','Nom (ex. Maison)','',async label=>{try{const p=await currentPosition();if(target!==repo)return;await mutate(s=>{s.settings.habitualPlaces.push({id:D.uid(),label,latitude:Math.round(p.coords.latitude*1000)/1000,longitude:Math.round(p.coords.longitude*1000)/1000,radius:300});return s;},'Lieu ajouté. Activez la localisation pour le reconnaître au démarrage.');}catch(e){if(target===repo)toast(e.message);}});}
  if(a==='locate')await locate(button.dataset.id);
  if(a==='sound'&&!soundBusy){if(feedback.usesMicrophone()){toast('Arrêtez d’abord la dictée du retour.');return;}const id=button.dataset.id,captured=mode,target=repo;soundBusy=true;render();try{const noise=await measureSound();if(target===repo&&captured===mode)await mutate(s=>{const e=D.allEntries(s).find(e=>e.id===id);if(e){e.noise=noise;e.updatedAt=Date.now();}return s;},`Signal ${noise.bucket}. Mesure indicative, audio non conservé.`);}catch(e){if(target===repo)toast(e.message);}finally{if(target===repo){soundBusy=false;render();}}}
  if(a==='persist'){const persisted=await navigator.storage?.persist?.();toast(persisted?'Stockage persistant accordé. Pensez aussi aux exports.':'Le navigateur n’a pas accordé de garantie supplémentaire. Exportez régulièrement.');}
  if(a==='install'){if(installPrompt){await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;}else toast('iOS : Safari → Partager → Sur l’écran d’accueil. Sinon : menu du navigateur → Installer l’application.');}
  if(a==='erase')confirmAction('Effacer cet espace ?',`Les activités, chronos et réglages de ${mode==='demo'?'la démonstration':'votre journal réel'} seront effacés. Une sauvegarde exportée permet de les restaurer.`,async()=>mutate(()=>D.initialState(),'Espace local effacé.'),'EFFACER');
}catch(e){report(e);}});
root.addEventListener('change',async event=>{const el=event.target;try{
  if(inspection&&!['journal-date','journal-kind','stats-date','cross-dimension','cross-metric'].includes(el.id))return;
  if(el.id==='journal-date'){journalDate=el.value;render();}
  if(el.id==='journal-kind'){journalKind=el.value;render();}
  if(el.id==='stats-date'&&el.value){anchor=el.value;render();}
  if(el.id==='cross-dimension'){dimension=el.value;render();}
  if(el.id==='cross-metric'){metric=el.value;render();}
  if(el.id==='active-place'||el.id==='active-quality'){const value=el.id==='active-quality'?optionalNumber(el.value):el.value||null;await mutate(s=>{if(s.active.sleep){s.active.sleep[el.id==='active-place'?'place':'quality']=value;s.active.sleep.updatedAt=Date.now();}return s;});}
  if(el.id==='theme-setting')await mutate(s=>{s.settings.theme=el.value;return s;});
  if(el.dataset.toggle){const value=el.checked,key=el.dataset.key;await mutate(s=>{if(el.dataset.toggle==='permission')s.settings[key==='geo'?'geoEnabled':'micEnabled']=value;else s.settings.routines[key]=value;return s;});}
  const fieldMap={'mixed-window':'mixedWindow','forgotten-minutes':'forgottenMinutes','night-start':'nightStart','night-end':'nightEnd'};
  if(fieldMap[el.id]){if(!el.checkValidity()||!Number.isInteger(Number(el.value))){toast('Choisissez une valeur dans la plage indiquée.');render();return;}await mutate(s=>{s.settings.routines[fieldMap[el.id]]=Number(el.value);return s;});}
}catch(e){report(e);}});
modal.addEventListener('click',e=>{if(e.target.closest('[data-close]'))closeModal();});
modal.addEventListener('cancel',()=>{modal.innerHTML='';});
window.addEventListener('hashchange',()=>{
  if(inspection)return;
  if(location.hash.startsWith('#invitation=')){void gate.refresh();return;}
  const destination=location.hash.slice(1)||'accueil';
  if(destination==='main')return;
  view=destination;
  if(view!=='accueil')lastStopped=null;
  render();
});
window.addEventListener('online',async()=>{await gate.refresh();sync?.queue(0);render();});window.addEventListener('offline',render);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
window.addEventListener('appinstalled',()=>toast('BébéSuivi est installé.'));
async function refreshJournal(target=repo){if(!target||busy||inspection)return;const space=mode;try{const next=await target.read(space);if(target===repo&&mode===space&&!busy&&!inspection){state=next;render();}}catch(e){if(target===repo)report(e);}}
document.addEventListener('visibilitychange',async()=>{if(!document.hidden){await gate.refresh();sync?.queue(0);await refreshJournal();}});
function tick(){const now=Date.now();document.querySelectorAll('[data-clock]').forEach(el=>{const e=state.active[el.dataset.clock];el.textContent=clockText(D.duration(e,now));});document.querySelectorAll('[data-side-clock]').forEach(el=>el.textContent=minutes(D.duration(state.active.nursing,now,el.dataset.sideClock)));document.querySelectorAll('[data-since]').forEach(el=>el.textContent=`Il y a ${minutes(Math.max(0,now-Number(el.dataset.since)))}`);const banner=document.querySelector('#forgotten');if(banner)banner.hidden=!(state.settings.routines.forgotten&&state.active.nursing&&now-state.active.nursing.start>=state.settings.routines.forgottenMinutes*60000);theme();}
setInterval(tick,1000);
async function switchAccount(account){
  storageReady=false;
  closeModal();
  sync?.stop();sync=null;inspection=null;syncStatus='saving';syncIssue='';
  repo?.close();
  repo=null;
  writeQueue=Promise.resolve();
  state=D.initialState();
  busy=soundBusy=legacyJournalAvailable=false;
  nextSide=lastStopped=null;
  saveError='';
  mode='real';
  journalDate='';journalKind='all';settingsTab='general';
  feedback.setAccount(account);
  document.querySelector('#toast').classList.remove('visible');
  root.innerHTML='';
  if(!account)return;
  root.innerHTML='<main class="loading"><p>Ouverture de votre journal…</p></main>';
  const target=new LocalRepository(()=>{void refreshJournal(target);if(target===repo)sync?.queue();},account.id);
  repo=target;
  try{mode=localStorage.getItem(`bebesuivi-mode:${account.id}`)==='demo'?'demo':'real';}catch{}
  try{
    const [next,legacy]=await Promise.all([readMode(target,mode),target.legacyJournal()]);
    if(target!==repo)return;
    state=next;legacyJournalAvailable=legacy;storageReady=true;render();
    sync=createJournalSync(target,{
      status(value,issue=''){if(target!==repo||value===syncStatus&&issue===syncIssue)return;syncStatus=value;syncIssue=issue;if(!inspection)render();},
      changed:()=>refreshJournal(target),unauthorized:gate.refresh
    });
    sync.queue(0);
    if(legacy)toast('Un ancien journal local est récupérable dans Retours → Mon compte.');
  }catch(error){if(target===repo)root.innerHTML=`<main class="loading"><h1>Le stockage local est indisponible</h1><p>${esc(error.message)}</p><button data-action="retry">Réessayer</button></main>`;}
}
async function cacheApp(){
  if(!('serviceWorker'in navigator))return;
  try{const reg=await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;offlineReady=true;render();reg.addEventListener('updatefound',()=>toast('Une mise à jour se prépare. Vos données restent enregistrées.'));}
  catch(error){console.warn('Service worker indisponible',error);}
}
void gate.refresh();
void cacheApp();
setInterval(()=>{if(gate.account())void gate.refresh();},60_000);
setInterval(()=>{if(!document.hidden)sync?.queue(0);},20_000);
