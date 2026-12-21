(()=>{
'use strict';
const TYPES={products:'商品',locations:'保管場所',suppliers:'仕入先',categories:'分類'};
function deletionReason(kind,id,data){
 if(!Object.hasOwn(TYPES,kind))return '削除対象が不正です';
 const item=data[kind].find(x=>x.id===id);
 if(!item)return '対象マスタが見つかりません';
 if(data.settings.find(x=>x.key==='workSession')?.value)return '子機作業中はマスタを削除できません';
 if(item.active!==false)return '先に使用停止してください';
 const jobs=data.settings.find(x=>x.key==='workJobs')?.value;
 const pending=Array.isArray(jobs)?jobs.filter(j=>j.status!=='取込済み'):[];
 if(kind==='products'){
  if(data.lots.some(l=>l.productId===id))return '在庫ロットが残っています';
  if(data.transactions.some(t=>t.productId===id))return '過去の履歴があるため、使用停止で保持してください';
  if(pending.some(j=>j.productIds?.includes(id)))return '未取込の共同作業で参照されています';
 }
 if(kind==='locations'){
  if(data.locations.some(l=>l.parentId===id))return '子の棚・区画を先に整理してください';
  if(data.products.some(p=>p.locationId===id))return '標準保管場所として商品に設定されています';
  if(data.lots.some(l=>l.locationId===id))return '在庫ロットが残っています';
  if(data.transactions.some(t=>[t.locationId,t.fromLocationId,t.toLocationId].includes(id)))return '過去の履歴から参照されています';
  if(pending.some(j=>j.scopeId===id||j.scopeIds?.includes(id)))return '未取込の共同作業で参照されています';
 }
 if(kind==='suppliers'&&data.products.some(p=>p.supplierId===id||(!p.supplierId&&p.supplier===item.name)))return '商品から参照されています';
 if(kind==='categories'){
  if(data.categories.some(c=>c.parentId===id))return '子分類を先に整理してください';
  if(data.products.some(p=>p.categoryId===id))return '商品から参照されています';
 }
 return '';
}
async function remove(kind,id){
 if(!Object.hasOwn(TYPES,kind))throw new Error('削除対象が不正です');
 const d=await InventoryDB.open(),stores=InventoryDB.STORES;
 return new Promise((resolve,reject)=>{
  const tx=d.transaction(stores,'readwrite'),data={};let remaining=stores.length,finished=false;
  const fail=e=>{if(finished)return;finished=true;try{tx.abort();}catch(_){}reject(e instanceof Error?e:new Error(String(e)));};
  for(const name of stores){
   const req=tx.objectStore(name).getAll();
   req.onsuccess=()=>{data[name]=req.result;if(--remaining||finished)return;try{
    const reason=deletionReason(kind,id,data);if(reason)throw new Error(reason);
    // No cascades. Existing lots, transactions, and backup references stay untouched.
    tx.objectStore(kind).delete(id);
   }catch(e){fail(e);}};
   req.onerror=()=>fail(req.error);
  }
  tx.oncomplete=()=>{if(!finished){finished=true;resolve({id,kind});}};
  tx.onerror=()=>fail(tx.error||new Error('削除に失敗しました'));
  tx.onabort=()=>fail(tx.error||new Error('削除が中断されました'));
 });
}
window.MasterDelete={deletionReason,remove};
})();
