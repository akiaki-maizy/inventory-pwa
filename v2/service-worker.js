'use strict';
const CACHE='inventory-pwa-v2-shell-20261223a';
const SHELL=[
  './','./index.html','./manual.html','./device-check.html','./style.css','./manifest.webmanifest',
  './db.js','./inventory-service.js','./master-service.js','./master-delete.js','./stocktake-service.js','./backup-service.js','./backup-health.js','./backup-health-ui.js','./migration-service.js',
  './inventory-filters.js','./app.js','./product-master-ui.js','./order-ui.js','./master-management.js','./product-master-transfer.js','./data-management.js','./receive-input-guard.js',
  './jan-scanner-v2.js','./date-wheel-v2.js','./work-session.js','./stocktake-ui.js','./location-sort-v2.js','./csv-export-v2.js','./csv-export-ui-v2.js','./update-manager.js',
  '../icon-192.png','../icon-512.png'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)));
});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('inventory-pwa-v2-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(req.mode==='navigate'){
    const isManual=url.pathname.endsWith('/manual.html'),isAux=/\/(test|device-check)\.html$/.test(url.pathname),fallback=isManual?'./manual.html':isAux?null:'./index.html';
    event.respondWith(fetch(req).then(res=>{
      if(res&&res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}
      return res;
    }).catch(async()=>{const exact=await caches.match(req,{ignoreSearch:true});if(exact)return exact;if(fallback){const cached=await caches.match(fallback);if(cached)return cached;}return new Response('オフラインではこのページを開けません。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});}));
    return;
  }
  if(!url.pathname.includes('/inventory-pwa/v2/')&&!url.pathname.endsWith('/inventory-pwa/icon-192.png')&&!url.pathname.endsWith('/inventory-pwa/icon-512.png'))return;
  event.respondWith(fetch(req).then(res=>{
    if(res&&res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}
    return res;
  }).catch(()=>caches.match(req,{ignoreSearch:true})));
});