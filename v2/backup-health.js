(()=>{
'use strict';
const KEY='backupReceiptV1',LIMIT=20*1024*1024,REMIND_DAYS=7;
const STORES=['settings','locations','suppliers','categories','products','lots','transactions'];
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function report(data){
 const results=[],row=(name,issues,level='error')=>results.push({name,level:issues.length?level:'ok',count:issues.length,examples:issues.slice(0,5)});
 // Backup validation catches all existing structural invariants without changing the DB.
 try{BackupService.validateData(data);row('バックアップ形式・必須項目',[]);}catch(e){row('バックアップ形式・必須項目',[e.message]);}
 if(STORES.some(s=>!Array.isArray(data?.[s])))return {results,checkedAt:new Date().toISOString()};
 const products=new Map(data.products.map(p=>[p.id,p])),locations=new Map(data.locations.map(l=>[l.id,l])),suppliers=new Set(data.suppliers.map(s=>s.id)),categories=new Set(data.categories.map(c=>c.id));
 const jan=new Map(),duplicate=[],refs=[],qty=[],dates=[],history=[],stock=[];
 for(const p of data.products){
  if(p.jan){const code=String(p.jan).normalize('NFKC').trim();if(jan.has(code))duplicate.push(p.name+' / '+jan.get(code));else jan.set(code,p.name);}
  if(p.locationId&&!locations.has(p.locationId)||p.supplierId&&!suppliers.has(p.supplierId)||p.categoryId&&!categories.has(p.categoryId))refs.push(p.name||p.id);
 }
 for(const l of data.lots){
  const p=products.get(l.productId),loc=locations.get(l.locationId);
  if(!p||l.locationId&&!loc)refs.push('ロット '+l.id);
  if(!Number.isSafeInteger(l.qty)||l.qty<0)qty.push('ロット '+l.id);
  if(l.expiry&&!validDate(l.expiry))dates.push('ロット '+l.id+' / '+String(l.expiry));
  if(l.qty>0&&(p?.active===false||loc?.active===false||locations.get(loc?.parentId)?.active===false||!loc))stock.push((p?.name||l.productId)+' / '+(loc?.name||'場所未設定'));
 }
 for(const t of data.transactions){
  if(t.productId&&!products.has(t.productId)||[t.locationId,t.fromLocationId,t.toLocationId].some(id=>id&&!locations.has(id)))history.push('履歴 '+t.id);
  if(!Number.isSafeInteger(t.qty)||t.balance!=null&&(!Number.isSafeInteger(t.balance)||t.balance<0))qty.push('履歴 '+t.id);
 }
 row('JANコード重複',duplicate);row('マスタ・在庫の参照',refs);row('数量の整合性',qty);row('賞味期限の日付',dates);row('履歴の参照',history);row('停止中・場所未設定の在庫',stock,'warning');
 return {results,checkedAt:new Date().toISOString()};
}
async function inspect(){
 const d=await InventoryDB.open();
 return new Promise((resolve,reject)=>{
  const tx=d.transaction(STORES,'readonly'),data={};let remaining=STORES.length,result;
  for(const name of STORES){const q=tx.objectStore(name).getAll();q.onsuccess=()=>{data[name]=q.result;if(!--remaining){try{result=report(data);}catch(e){reject(e);}}};q.onerror=()=>reject(q.error);}
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('診断が中断されました'));
 });
}
async function digest(text){const bytes=new TextEncoder().encode(text);if(bytes.byteLength>LIMIT)throw new Error('バックアップが20MBを超えています。復元上限を超えるため管理者に相談してください。');if(!crypto?.subtle)throw new Error('バックアップ検証には安全な接続が必要です');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function prepare(backup){
 const text=JSON.stringify(backup,null,2);BackupService.normalizeBackup(text);
 const hash=await digest(text);return {text,hash};
}
async function recordExport(backup,name,hash){
 const record={exportedAt:backup.exportedAt,name,hash,verifiedAt:null};
 await InventoryDB.put('settings',{key:KEY,value:record});return record;
}
async function getReceipt(){return (await InventoryDB.get('settings',KEY))?.value||null;}
function reminder(record,now=Date.now()){
 const time=Date.parse(record?.exportedAt||'');
 if(!Number.isFinite(time)||time>now)return {level:'warn',message:'この端末でのバックアップ出力記録はありません。'};
 const days=Math.floor((now-time)/86400000);
 if(days>=REMIND_DAYS)return {level:'warn',message:'バックアップ出力から'+days+'日経過しています。新しいバックアップを保存してください。'};
 if(!record.verifiedAt)return {level:'warn',message:'バックアップを出力しました。保存されたJSONを読み込んで確認してください。'};
 return {level:'ok',message:'直近のバックアップファイルを読み取り検証済みです。'};
}
async function verify(text){
 const backup=BackupService.normalizeBackup(text),hash=await digest(text),d=await InventoryDB.open();
 const matched=await new Promise((resolve,reject)=>{
  const tx=d.transaction(['settings'],'readwrite'),s=tx.objectStore('settings'),q=s.get(KEY);let matched=false;
  q.onsuccess=()=>{const value=q.result?.value;if(value?.hash===hash){matched=true;s.put({key:KEY,value:{...value,verifiedAt:new Date().toISOString()}});}};
  q.onerror=()=>reject(q.error);tx.oncomplete=()=>resolve(matched);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('照合中断'));
 });
 return {matched,exportedAt:backup.exportedAt,storeName:backup.data.settings.find(s=>s.key==='storeName')?.value||'店舗名なし',counts:Object.fromEntries(STORES.map(s=>[s,backup.data[s].length])),diagnostic:report(backup.data)};
}
window.BackupHealth={KEY,LIMIT,REMIND_DAYS,report,inspect,prepare,recordExport,getReceipt,reminder,verify};
})();
