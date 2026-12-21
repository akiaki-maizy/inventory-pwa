(()=>{
'use strict';
const CYCLE_KEY='stocktakeCycleV1';
const STORES=['settings','locations','products','lots','transactions'];
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'_'+Math.random().toString(16).slice(2);
function today(){const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
const sorted=items=>[...items].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
const key=(p,e)=>JSON.stringify([p,e||null]);
function qty(n){if(typeof n!=='number'||!Number.isSafeInteger(n)||n<0)throw new Error('実数は0以上の整数で入力してください');return n;}
function date(value){if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error('賞味期限が不正です');const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==value)throw new Error('賞味期限が不正です');return value;}
function activeLocations(data){
 const session=data.settings.find(s=>s.key==='workSession')?.value;
 const jobs=data.settings.find(s=>s.key==='workJobs')?.value;
 const allowed=session?.job?new Set(session.job.scopeIds):null,locked=new Set();
 if(!session&&Array.isArray(jobs))for(const job of jobs)if(job.status!=='取込済み')for(const id of job.scopeIds||[])locked.add(id);
 return data.locations.filter(l=>l.active!==false&&(!l.parentId||data.locations.some(p=>p.id===l.parentId&&p.active!==false))&&(!allowed||allowed.has(l.id))&&!locked.has(l.id));
}
function snapshotFor(data,locationId){
 const session=data.settings.find(s=>s.key==='workSession')?.value;
 if(session?.resultExportedAt)throw new Error('共同作業結果を作成済みのため、在庫は変更できません');
 const location=activeLocations(data).find(l=>l.id===locationId);
 if(!location)throw new Error('この保管場所は使用停止中、担当範囲外、または共同作業中です');
 const allowed=session?.job?new Set(session.job.productIds):null;
 const products=sorted(data.products.filter(p=>p.active!==false&&(!allowed||allowed.has(p.id))));
 const lots=sorted(data.lots.filter(l=>l.locationId===locationId));
 const signature=JSON.stringify({location,products,lots,session:session?.job?.jobId||null});
 const byProduct=new Map(products.map(p=>[p.id,p])),groups=new Map();
 for(const l of lots){
  if(!byProduct.has(l.productId)||!Number.isSafeInteger(l.qty)||l.qty<0)throw new Error('この場所に不正な商品またはロットがあります。マスタ・在庫を確認してください');
  const k=key(l.productId,l.expiry),g=groups.get(k)||{productId:l.productId,expiry:l.expiry||null,current:0,lots:[]};
  g.current=qty(g.current+l.qty);g.lots.push(l);groups.set(k,g);
 }
 const rows=[...groups.values()].map(({productId,expiry,current})=>({productId,expiry,current}));
 // Also show standard-location products with zero stock, allowing them to be counted or found.
 for(const p of products)if(p.locationId===locationId&&!rows.some(r=>r.productId===p.id))rows.push({productId:p.id,expiry:null,current:0,empty:true});
 rows.sort((a,b)=>String(byProduct.get(a.productId)?.name).localeCompare(String(byProduct.get(b.productId)?.name),'ja')||a.productId.localeCompare(b.productId)||String(a.expiry||'9999').localeCompare(String(b.expiry||'9999')));
 return {location,products,rows,signature,groups};
}
function cycleOf(data){const c=data.settings.find(s=>s.key===CYCLE_KEY)?.value;return c&&typeof c.id==='string'&&Array.isArray(c.records)?c:null;}
function requireCycle(data,id){const cycle=cycleOf(data);if(!cycle||cycle.id!==id)throw new Error('棚卸し回が変更されました。画面を開き直してください');return cycle;}
function recordOf(cycle,locationId){return cycle?.records.find(r=>r.locationId===locationId)||null;}
function storeRecord(tx,cycle,record){
 const next={...cycle,records:[...cycle.records.filter(r=>r.locationId!==record.locationId),record]};
 tx.objectStore('settings').put({key:CYCLE_KEY,value:next});return next;
}
function scopeSignature(snap){
 const pids=new Set(snap.rows.map(r=>r.productId));
 return JSON.stringify({location:snap.location,products:snap.products.filter(p=>pids.has(p.id)),rows:snap.rows,lots:[...snap.groups.values()].flatMap(g=>g.lots)});
}
function progressFor(snap,record){
 const sig=scopeSignature(snap),valid=record?.signature===sig,keys=new Set(valid?record.confirmed||[]:[]);
 const confirmed=snap.rows.filter(r=>keys.has(key(r.productId,r.expiry))).length,draft=record?.draft||null,draftStale=!!draft&&draft.signature!==snap.signature;
 const finished=!!record?.finishedAt&&valid&&confirmed===snap.rows.length&&!draft;
 const state=draftStale||record&&!valid&&record.signature?'再確認':finished?'完了':draft?'下書きあり':record?'作業中':'未着手';
 return {state,confirmed,total:snap.rows.length,confirmedKeys:[...keys],finishedAt:finished?record.finishedAt:null,draft,draftStale,signature:sig};
}
function scopeLocations(data){
 const session=data.settings.find(s=>s.key==='workSession')?.value,scope=session?.job?new Set(session.job.scopeIds):null;
 return data.locations.filter(l=>l.active!==false&&(!l.parentId||data.locations.some(p=>p.id===l.parentId&&p.active!==false))&&(!scope||scope.has(l.id)));
}
function ensureCycleRecord(data,tx,reset=false){
 const session=data.settings.find(s=>s.key==='workSession')?.value;
 if(session?.resultExportedAt)throw new Error('共同作業結果を作成済みです');
 const existing=cycleOf(data);if(existing&&!reset)return existing;
 const cycle={id:uid(),startedAt:new Date().toISOString(),records:[]};
 tx.objectStore('settings').put({key:CYCLE_KEY,value:cycle});return cycle;
}
async function beginCycle(reset=false){return transact('readwrite',(data,tx)=>ensureCycleRecord(data,tx,reset));}
async function overview(cycleId){return transact('readonly',data=>{
 const cycle=requireCycle(data,cycleId),allowed=new Set(activeLocations(data).map(l=>l.id));
 const rows=scopeLocations(data).map(l=>{
  if(!allowed.has(l.id))return {location:l,state:'共同作業中',confirmed:0,total:0};
  try{const snap=snapshotFor(data,l.id);const {draft,signature,confirmedKeys,...progress}=progressFor(snap,recordOf(cycle,l.id));return {location:l,...progress};}
  catch(e){return {location:l,state:'要確認',confirmed:0,total:0,error:e.message};}
 });
 return {id:cycle.id,startedAt:cycle.startedAt,rows,all:data.locations,finished:rows.filter(r=>r.state==='完了').length,total:rows.length};
});}
async function saveDraft(locationId,cycleId,signature,rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw new Error('保存する下書きがありません');
 return transact('readwrite',(data,tx)=>{
  const cycle=requireCycle(data,cycleId),snap=snapshotFor(data,locationId);
  if(signature!==snap.signature)throw new Error('在庫またはマスタが変更されたため下書きを保存できません');
  const allowed=new Set(snap.products.map(p=>p.id)),original=new Set(snap.rows.map(r=>key(r.productId,r.expiry)));
  for(const r of rows){
   if(!r||!allowed.has(r.productId)||typeof r.added!=='boolean'||!r.added&&!original.has(key(r.productId,r.originalExpiry))||['cases','loose','expiry'].some(k=>typeof r[k]!=='string'||r[k].length>40))throw new Error('下書きの内容が不正です');
  }
  const old=recordOf(cycle,locationId),prog=progressFor(snap,old);
  if(prog.draftStale)throw new Error('古い下書きを先に破棄してください');
  const record={locationId,signature:prog.signature,confirmed:prog.confirmedKeys,finishedAt:null,draft:{signature,rows,savedAt:new Date().toISOString()}};
  storeRecord(tx,cycle,record);return record.draft;
 });
}
async function discardDraft(locationId,cycleId){return transact('readwrite',(data,tx)=>{
 const cycle=requireCycle(data,cycleId),record=recordOf(cycle,locationId);
 if(record?.draft)storeRecord(tx,cycle,{...record,draft:null});
});}
async function finishLocation(locationId,cycleId,signature){return transact('readwrite',(data,tx)=>{
 const cycle=requireCycle(data,cycleId),snap=snapshotFor(data,locationId),rec=recordOf(cycle,locationId),prog=progressFor(snap,rec);
 if(snap.signature!==signature)throw new Error('開始後に在庫またはマスタが変更されました。再読込してください');
 if(rec?.draft)throw new Error('先に下書きを確定または破棄してください');
 if(prog.confirmed!==prog.total)throw new Error('未確認の行が残っています');
 const finishedAt=new Date().toISOString();storeRecord(tx,cycle,{locationId,signature:prog.signature,confirmed:prog.confirmedKeys,draft:null,finishedAt});
 return {finishedAt};
});}
// Read and validate under one IndexedDB transaction. Writes use the same transaction.
async function transact(mode,handler){
 const d=await InventoryDB.open();
 return new Promise((resolve,reject)=>{
  const tx=d.transaction(STORES,mode),data={},readStores=STORES.filter(n=>n!=='transactions');let pending=readStores.length,done=false,result;
  const fail=e=>{if(done)return;done=true;try{tx.abort();}catch(_){}reject(e instanceof Error?e:new Error(String(e)));};
  for(const name of readStores){const req=tx.objectStore(name).getAll();req.onsuccess=()=>{data[name]=req.result;if(--pending||done)return;try{result=handler(data,tx);}catch(e){fail(e);}};req.onerror=()=>fail(req.error);}
  tx.oncomplete=()=>{if(!done){done=true;resolve(result);}};tx.onerror=()=>fail(tx.error||new Error('棚卸処理に失敗しました'));tx.onabort=()=>fail(tx.error||new Error('棚卸処理が中断されました'));
 });
}
async function locations(){return transact('readonly',data=>({locations:activeLocations(data),all:data.locations}));}
async function load(locationId,cycleId=null){return transact('readonly',data=>{const snap=snapshotFor(data,locationId),{groups,...result}=snap;if(cycleId){const cycle=requireCycle(data,cycleId);result.progress=progressFor(snap,recordOf(cycle,locationId));}return result;});}
async function save(locationId,signature,entries,cycleId=null){
 if(typeof signature!=='string'||!Array.isArray(entries)||!entries.length)throw new Error('入力済みの実数がありません');
 return transact('readwrite',(data,tx)=>{
  const snap=snapshotFor(data,locationId);
  if(snap.signature!==signature)throw new Error('棚卸し開始後に在庫またはマスタが変更されました。再読込して確認してください');
  const cycle=cycleId?requireCycle(data,cycleId):null,old=recordOf(cycle,locationId),prog=cycle?progressFor(snap,old):null;
  if(prog?.draftStale)throw new Error('古い下書きを先に破棄してください');
  const byProduct=new Map(snap.products.map(p=>[p.id,p])),seen=new Set(),changes=[];
  for(const entry of entries){
   const p=byProduct.get(entry.productId);if(!p)throw new Error('対象商品は使用できません');
   const expiry=date(entry.expiry),target=qty(entry.target),k=key(p.id,expiry),existing=snap.groups.get(k);
   if(seen.has(k))throw new Error('同じ商品・賞味期限を重複して入力しています');seen.add(k);
   if(target>0&&p.expiryManaged===false&&expiry)throw new Error('期限なし商品に賞味期限は設定できません');
   if(target>0&&p.expiryManaged!==false&&!expiry&&!existing)throw new Error('新しい在庫には賞味期限が必要です');
   const current=existing?.current||0;
   if(target!==current)changes.push({p,expiry,target,current,lots:existing?.lots||[]});
  }
  const balances=new Map();
  for(const l of data.lots)balances.set(l.productId,qty((balances.get(l.productId)||0)+qty(l.qty)));
  const storeName=data.settings.find(s=>s.key==='storeName')?.value||'',ls=tx.objectStore('lots'),ts=tx.objectStore('transactions');
  let historyCount=0;
  const lotMap=new Map(data.lots.map(l=>[l.id,l]));
  function putLot(l){ls.put(l);lotMap.set(l.id,l);}
  function deleteLot(id){ls.delete(id);lotMap.delete(id);}
  function write(p,l,delta,note){
   const total=qty((balances.get(p.id)||0)+delta);balances.set(p.id,total);
   ts.put({id:uid(),timestamp:new Date().toISOString(),productId:p.id,lotId:l.id,locationId,type:'期限別棚卸',qty:delta,balance:total,reason:null,note,unitPrice:null,storeName,fromLocationId:null,toLocationId:null,movedQty:null});historyCount++;
  }
  // Apply reductions before increases so the total never temporarily overflows.
  changes.sort((a,b)=>(a.target-a.current)-(b.target-b.current));
  for(const {p,expiry,target,current,lots} of changes){
   const label=expiry?'賞味期限 '+expiry:(p.expiryManaged===false?'期限なし':'期限未設定'),note='場所別棚卸 / '+label;
   const diff=target-current;
   if(diff<0){
    let remaining=-diff;
    const ordered=[...lots].sort((a,b)=>String(a.receivedAt||'').localeCompare(String(b.receivedAt||''))||a.id.localeCompare(b.id));
    for(const l of ordered){if(!remaining)break;const take=Math.min(l.qty,remaining);if(!take)continue;const next=l.qty-take;if(next)putLot({...l,qty:next});else deleteLot(l.id);write(p,l,-take,note);remaining-=take;}
   }else{
    if(lots.length){
     const l=lots[0];putLot({...l,qty:qty(l.qty+diff)});write(p,l,diff,note);
    }else{
     const l={id:uid(),productId:p.id,locationId,qty:diff,expiry,receivedAt:today()};putLot(l);write(p,l,diff,note);
    }
   }
  }
  if(cycle){
   const confirmed=new Set([...prog.confirmedKeys,...seen]);data.lots=[...lotMap.values()];const next=snapshotFor(data,locationId);
   for(const r of next.rows)if(r.empty&&snap.rows.filter(prev=>prev.productId===r.productId).every(prev=>confirmed.has(key(prev.productId,prev.expiry))))confirmed.add(key(r.productId,r.expiry));
   const currentKeys=new Set(next.rows.map(r=>key(r.productId,r.expiry)));
   storeRecord(tx,cycle,{locationId,signature:scopeSignature(next),confirmed:[...confirmed].filter(k=>currentKeys.has(k)),draft:null,finishedAt:null});
  }
  return {changed:changes.length,counted:entries.length,historyCount};
 });
}
window.StocktakeService={locations,load,save,beginCycle,overview,saveDraft,discardDraft,finishLocation};
})();
