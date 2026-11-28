// Optional integration suite: start `npm start`, then `npm run test:browser`.
// Uses an isolated temporary browser profile. Never touches a personal Chrome profile.
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.TEST_URL??'http://127.0.0.1:4173';
const profile=await mkdtemp(path.join(os.tmpdir(),'bebesuivi-test-'));
const shots=path.resolve(process.env.SCREENSHOT_DIR??'docs/captures');await mkdir(shots,{recursive:true});
const errors=[],passed=[];
let context,page;
const launch=async()=>{context=await chromium.launchPersistentContext(profile,{channel:process.env.BROWSER_CHANNEL??'chrome',headless:true,args:['--use-fake-device-for-media-stream'],viewport:{width:1440,height:1000},timezoneId:'Europe/Brussels',colorScheme:'light'});page=context.pages()[0]??await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.locator('.nursing-card').waitFor();await page.evaluate(()=>navigator.serviceWorker.ready);};
const read=async(mode='real')=>page.evaluate(async mode=>{const {LocalRepository}=await import('./src/storage.js');const r=new LocalRepository();const s=await r.read(mode);r.channel?.close();return s;},mode);
const patch=async changes=>page.evaluate(async changes=>{const {LocalRepository}=await import('./src/storage.js');const r=new LocalRepository();await r.mutate('real',s=>{if(changes.theme)s.settings.theme=changes.theme;if(changes.shift){s.active.nursing.start-=changes.shift;s.active.nursing.segments[0].start-=changes.shift;}return s;});r.channel?.close();},changes);
const until=async fn=>{for(let i=0;i<200;i++){if(await fn())return;await new Promise(r=>setTimeout(r,50));}throw new Error('Timed out waiting for persisted data');};
const click=async selector=>{await page.locator(selector).click();};
const nav=async name=>{await page.locator(`.sidebar [data-view="${name}"]`).click();};
const check=(name)=>{passed.push(name);console.log('PASS',name);};
try{
  await launch();
  assert.equal((await read()).entries.length,0);assert.equal((await read()).settings.geoEnabled,false);assert.equal((await read()).settings.micEnabled,false);check('Empty real journal; microphone and location off by default');
  await patch({theme:'light'});await page.reload();await page.locator('.nursing-card').waitFor();
  await page.screenshot({path:path.join(shots,'accueil-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('[data-action="start-nursing"]').evaluate(el=>el.getBoundingClientRect().bottom<window.innerHeight-74),'START should be reachable in the first mobile viewport');
  await page.screenshot({path:path.join(shots,'accueil-mobile.png'),fullPage:false});check('Mobile START visible without scrolling');
  await click('[data-action="side"][data-side="left"]');await click('[data-action="start-nursing"]');
  await until(async()=>Boolean((await read()).active.nursing));const id=(await read()).active.nursing.id;assert.equal((await read()).active.nursing.segments[0].side,'left');check('START immediately persisted in IndexedDB');
  // Simulate elapsed wall time while the app was suspended, then terminate the whole browser.
  await patch({shift:12*60000});
  await context.close();await launch();await page.setViewportSize({width:390,height:844});
  assert.equal((await read()).active.nursing.id,id);assert.ok((await page.locator('[data-clock="nursing"]').textContent()).startsWith('00:12:'));check('Chronometer recovered after complete browser restart');
  await click('[data-action="pause"]');await until(async()=>(await read()).active.nursing.segments.at(-1).end!==null);
  const paused=await read();await click('[data-action="side"][data-side="right"]');await until(async()=>(await read()).active.nursing.segments.at(-1).side==='right');
  const pausedAgain=await read();assert.notEqual(pausedAgain.active.nursing.segments.at(-1).end,null);assert.equal(pausedAgain.active.nursing.segments[0].end,paused.active.nursing.segments[0].end);
  await click('[data-action="pause"]');await until(async()=>(await read()).active.nursing.segments.at(-1).end===null);
  await click('[data-action="tag"][data-tag="pain-low"]');await until(async()=>(await read()).active.nursing.tags.some(t=>t.id==='pain-low'));
  await click('[data-action="stop-nursing"]');await until(async()=>(await read()).active.nursing===null);
  let s=await read();assert.equal(s.entries.length,1);assert.equal(s.entries[0].id,id);assert.ok(s.entries[0].segments.some(x=>x.side==='right'));assert.equal(await page.locator('dialog[open]').count(),0);check('Pause, side change, observation and automatic STOP save without a form');
  await click('.saved-actions [data-action="bottle"]');const dialog=page.locator('#modal');
  await dialog.locator('[name="offered"]').fill('120');await dialog.locator('[name="remaining"]').fill('30');await dialog.locator('[name="milk"]').selectOption('maternel');assert.equal(await dialog.locator('#volume-result').textContent(),'90 ml');
  await dialog.locator('button[type="submit"]').click();await until(async()=>(await read()).entries.length===2);s=await read();assert.equal(s.entries[0].mealId,s.entries[1].mealId);assert.equal(s.entries[1].offered,120);assert.equal(s.entries[1].remaining,30);check('Bottle volume and mixed-meal grouping');
  // Verify input errors keep the form open and do not create an activity.
  await click('.bottle-card [data-action="bottle"]');await dialog.locator('[name="offered"]').fill('30');await dialog.locator('[name="remaining"]').fill('60');await dialog.locator('button[type="submit"]').click();assert.ok(await dialog.locator('.form-error').textContent());assert.equal((await read()).entries.length,2);await dialog.locator('[data-close]').first().click();check('Invalid bottle is rejected without data loss');
  await click('[data-action="start-sleep"]');await until(async()=>Boolean((await read()).active.sleep));await page.locator('#active-place').selectOption('Berceau');await until(async()=>(await read()).active.sleep.place==='Berceau');await page.reload();await page.locator('[data-action="stop-sleep"]').waitFor();assert.equal((await read()).active.sleep.place,'Berceau');await click('[data-action="stop-sleep"]');await until(async()=>(await read()).active.sleep===null);check('Sleep timer and place survive reload');
  await page.setViewportSize({width:1440,height:1000});await nav('journal');
  const originalSegments=structuredClone((await read()).entries.find(e=>e.id===id).segments);
  await click(`.activity-row[data-id="${id}"]`);await dialog.locator('[name="notes"]').fill('Test de correction du journal');await dialog.locator('button[type="submit"]').click();await until(async()=>(await read()).entries.find(e=>e.id===id).notes==='Test de correction du journal');assert.deepEqual((await read()).entries.find(e=>e.id===id).segments,originalSegments);check('Editable journal persists corrections and exact sub-second segments');
  await nav('reglages');await click('[data-action="add-place"]');await dialog.locator('[name="value"]').fill('Chez les grands-parents');await dialog.locator('button.primary-button').click();await until(async()=>(await read()).settings.sleepPlaces.includes('Chez les grands-parents'));await click('[data-action="add-tag"]');await dialog.locator('[name="value"]').fill('Peau à peau');await dialog.locator('button.primary-button').click();await until(async()=>(await read()).settings.tags.some(t=>t.label==='Peau à peau'));check('Custom sleep places and observation chips');
  const beforeDemo=(await read()).entries.length;await click('[data-action="mode"][data-mode="demo"]');await page.locator('.demo-banner').waitFor();assert.ok((await read('demo')).entries.length>20);assert.equal((await read()).entries.length,beforeDemo);await nav('statistiques');await page.locator('#cross-metric').selectOption('quality');assert.ok(await page.locator('table').first().locator('tbody tr').count()>0);await page.screenshot({path:path.join(shots,'statistiques-demo.png'),fullPage:true});check('Separate demo dataset, statistics and cross tables');
  await click('.demo-banner [data-mode="real"]');assert.equal((await read()).entries.length,beforeDemo);
  await nav('reglages');const downloadPromise=page.waitForEvent('download');await click('[data-action="export-json"]');const download=await downloadPromise;const backupPath=path.join(profile,'backup.json');await download.saveAs(backupPath);
  const {readFile}=await import('node:fs/promises');const backup=JSON.parse(await readFile(backupPath,'utf8'));assert.equal(backup.mode,'real');assert.equal(backup.state.entries.length,3);check('Complete JSON export');
  const csvPromise=page.waitForEvent('download');await click('[data-action="export-csv"]');const csv=await csvPromise;await csv.saveAs(path.join(profile,'export.csv'));assert.ok((await readFile(path.join(profile,'export.csv'),'utf8')).includes('propose_ml'));check('CSV export');
  await click('[data-action="import"]');await dialog.locator('input[type=file]').setInputFiles(backupPath);await dialog.locator('[name=confirmation]').fill('RESTAURER');await dialog.locator('button[type=submit]').click();await until(async()=>(await read()).entries.length===3);check('JSON restore with explicit confirmation');
  // Two independent tabs contend on the same atomic transaction.
  const other=await context.newPage();await other.goto(url);await other.locator('.nursing-card').waitFor();
  const conflicts=await Promise.all([page,other].map(p=>p.evaluate(async()=>{const{LocalRepository}=await import('./src/storage.js');const{startNursing}=await import('./src/domain.js');const r=new LocalRepository();try{await r.mutate('real',s=>startNursing(s,Date.now()));return 'saved';}catch{return 'refused';}finally{r.channel?.close();}})));
  assert.deepEqual(conflicts.sort(),['refused','saved']);assert.ok((await read()).active.nursing);await other.close();await page.bringToFront();check('Concurrent tabs cannot start two nursing timers');
  await nav('accueil');await page.locator('[data-action="stop-nursing"]').waitFor();await click('[data-action="stop-nursing"]');await until(async()=>!(await read()).active.nursing);
  await context.setOffline(true);await page.reload();await page.locator('.nursing-card').waitFor();assert.equal(await page.locator('.connection').textContent(),'Hors connexion');await click('[data-action="start-nursing"]');await until(async()=>Boolean((await read()).active.nursing));await click('[data-action="stop-nursing"]');await until(async()=>(await read()).active.nursing===null);check('Offline cold reload, START and STOP');await context.setOffline(false);
  const cdp=await context.newCDPSession(page);const manifest=await cdp.send('Page.getAppManifest');assert.ok(manifest.url.endsWith('manifest.webmanifest'));assert.equal(manifest.errors.length,0);const data=JSON.parse(manifest.data);assert.equal(data.display,'standalone');for(const i of data.icons){assert.equal((await context.request.get(new URL(i.src,url).href)).status(),200);}assert.ok(await page.evaluate(()=>Boolean(navigator.serviceWorker.controller)));check('Manifest, 192/512 PNG icons, standalone display and controlling service worker');
  await page.bringToFront();await context.grantPermissions(['geolocation','microphone'],{origin:url});await context.setGeolocation({latitude:50.123456,longitude:4.654321,accuracy:20});
  await nav('reglages');await click('[data-action="habitual"]');await dialog.locator('[name="value"]').fill('Lieu fictif de test');await dialog.locator('button.primary-button').click();await until(async()=>(await read()).settings.habitualPlaces.length===1);assert.equal((await read()).settings.habitualPlaces[0].latitude,50.123);
  await page.locator('[data-toggle="permission"][data-key="geo"]').check();await until(async()=>(await read()).settings.geoEnabled);await page.locator('[data-toggle="permission"][data-key="mic"]').check();await until(async()=>(await read()).settings.micEnabled);
  await nav('accueil');await click('[data-action="start-nursing"]');await until(async()=>(await read()).active.nursing?.place==='Lieu fictif de test');assert.equal((await read()).active.nursing.latitude,undefined);check('Opt-in location stores rounded habitual center and only a label on the activity');
  await page.evaluate(()=>{const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.testStreams=[];navigator.mediaDevices.getUserMedia=async c=>{const s=await original(c);window.testStreams.push(s);return s;};});
  await page.locator('.observation-area summary').click();await click('[data-action="sound"]');await until(async()=>Boolean((await read()).active.nursing?.noise));assert.ok(await page.evaluate(()=>window.testStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));assert.deepEqual(Object.keys((await read()).active.nursing.noise).sort(),['bucket','measuredAt']);check('Opt-in local sound measure with synthetic audio; tracks ended and no recording stored');
  await click('[data-action="stop-nursing"]');await until(async()=>(await read()).active.nursing===null);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});for(const v of ['accueil','journal','statistiques','reglages']){await page.goto(url+'/#'+v);await page.locator('main h1').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Horizontal overflow at ${width} on ${v}`);}}
  check('All four screens fit 320, 390, 768 and 1440 px widths');
  await page.setViewportSize({width:390,height:844});await page.goto(url+'/#accueil');await page.locator('.nursing-card').waitFor();await click('[data-action="theme"]');await until(async()=>(await read()).settings.theme==='dark');await page.screenshot({path:path.join(shots,'accueil-sombre-mobile.png'),fullPage:false});check('Dark mode');
  await page.evaluate(()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('Stockage plein (simulation de test)','QuotaExceededError');};});
  await click('[data-action="start-nursing"]');await page.locator('.error-banner').waitFor();assert.equal((await read()).active.nursing,null);await page.evaluate(()=>{IDBObjectStore.prototype.put=window.originalPut;});await click('[data-action="start-nursing"]');await until(async()=>Boolean((await read()).active.nursing));await click('[data-action="stop-nursing"]');await until(async()=>(await read()).active.nursing===null);check('Failed disk write is visible and never reported as a saved activity; retry succeeds');
  assert.deepEqual(errors,[]);check('No unhandled browser errors');
  console.log(JSON.stringify({passed:passed.length,checks:passed,browser:await context.browser().version()},null,2));
}catch(error){console.log('Last app message:',await page?.locator('#toast').textContent().catch(()=>''));await page?.screenshot({path:path.join(shots,'diagnostic.png'),fullPage:true}).catch(()=>{});throw error;}finally{await context?.close();await rm(profile,{recursive:true,force:true});}
