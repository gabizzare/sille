import { initialState, SCHEMA } from './domain.js';
// A whole-state atomic transaction makes START/PAUSE/SIDE/STOP indivisible, including across tabs.
// A future remote adapter belongs behind this boundary; this version has no network sync.
const DB_NAME='bebesuivi-local-v1';
let dbPromise;
export function openDB() {
  if(!dbPromise) dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('states');
    req.onsuccess=()=>{ const db=req.result; db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db); };
    req.onerror=()=>{dbPromise=null;reject(req.error);};
    req.onblocked=()=>reject(new Error('Fermez les autres onglets BébéSuivi pour mettre le stockage à jour.'));
  });
  return dbPromise;
}
export class LocalRepository {
  constructor(onExternalChange=()=>{}) {
    this.channel=typeof BroadcastChannel==='function'?new BroadcastChannel('bebesuivi-changes'):null;
    if(this.channel) this.channel.onmessage=onExternalChange;
  }
  async read(mode='real') {
    const db=await openDB();return new Promise((resolve,reject)=>{
      const tx=db.transaction('states','readonly'),req=tx.objectStore('states').get(mode);let value;
      req.onsuccess=()=>{value=req.result??initialState();};tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(tx.error??req.error);
    });
  }
  async mutate(mode,reducer) {
    const db=await openDB();return new Promise((resolve,reject)=>{
      let tx;try{tx=db.transaction('states','readwrite',{durability:'strict'});}catch{tx=db.transaction('states','readwrite');}
      const store=tx.objectStore('states'),req=store.get(mode);let next,problem;
      req.onsuccess=()=>{try{const current=req.result??initialState(); if(current.schema!==SCHEMA) throw new Error('Version de données non prise en charge.');next=reducer(current);if(!next||typeof next.then==='function') throw new Error('Transaction invalide.');next.revision=(current.revision??0)+1;store.put(next,mode);}catch(e){problem=e;tx.abort();}};
      tx.oncomplete=()=>{this.channel?.postMessage({mode,revision:next.revision});resolve(next);};
      tx.onabort=tx.onerror=()=>reject(problem??tx.error??new Error('L’enregistrement local a échoué.'));
    });
  }
}
