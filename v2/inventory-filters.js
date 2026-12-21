(()=>{
'use strict';
const txt=v=>String(v??'').trim();
const norm=v=>txt(v).normalize('NFKC').toLowerCase();
const compare=(a,b)=>txt(a).localeCompare(txt(b),'ja',{numeric:true,sensitivity:'base'});
const NONE='none',UNKNOWN='unknown';
function build(products,suppliers,categories){
  const active=products.filter(p=>p.active!==false);
  const supplierMap=new Map(suppliers.map(s=>[s.id,s])),categoryMap=new Map(categories.map(c=>[c.id,c]));
  function categoryChain(id){
    const chain=[],seen=new Set();
    while(id&&!seen.has(id)&&categoryMap.has(id)){seen.add(id);const c=categoryMap.get(id);chain.unshift(c);id=c.parentId;}
    return chain;
  }
  const meta=new Map();
  const supplierOptions=new Map(),categoryOptions=new Map();
  for(const s of suppliers)if(s.active!==false)supplierOptions.set('id:'+s.id,{value:'id:'+s.id,label:s.name});
  for(const c of categories)if(c.active!==false)categoryOptions.set('id:'+c.id,{value:'id:'+c.id,label:categoryChain(c.id).map(x=>x.name).join(' ＞ ')});
  for(const p of active){
    const s=supplierMap.get(p.supplierId),legacy=txt(p.supplier),supplierKey=s?'id:'+s.id:legacy?'legacy:'+legacy:p.supplierId?UNKNOWN:NONE;
    const supplierName=s?.name||legacy||(p.supplierId?'取引先不明':'取引先未設定');
    if(s||legacy)supplierOptions.set(supplierKey,{value:supplierKey,label:supplierName+(s?.active===false?'（停止中）':!s?'（旧登録）':'')});
    else supplierOptions.set(supplierKey,{value:supplierKey,label:supplierName});
    const chain=categoryChain(p.categoryId),categoryPath=chain.map(c=>c.name).join(' ＞ '),categoryKey=chain.length?'id:'+p.categoryId:p.categoryId?UNKNOWN:NONE;
    const categoryName=categoryPath||(p.categoryId?'分類不明':'分類未設定');
    if(chain.length){for(const c of chain){const key='id:'+c.id;categoryOptions.set(key,{value:key,label:categoryChain(c.id).map(x=>x.name).join(' ＞ ')+(c.active===false?'（停止中）':'')});}}
    else categoryOptions.set(categoryKey,{value:categoryKey,label:categoryName});
    const managed=p.expiryManaged!==false;
    meta.set(p.id,{supplierKey,supplierName,categoryKey,categoryName,categoryAncestors:chain.map(c=>'id:'+c.id),managed,expiryLabel:managed?'賞味期限管理あり':'賞味期限管理なし'});
  }
  const unspecified=key=>key===NONE||key===UNKNOWN;
  const optionSort=(a,b)=>Number(unspecified(a.value))-Number(unspecified(b.value))||compare(a.label,b.label)||compare(a.value,b.value);
  return {active,meta,supplierOptions:[...supplierOptions.values()].sort(optionSort),categoryOptions:[...categoryOptions.values()].sort(optionSort)};
}
function select(model,filters={},scopeIds=null,lots=[]){
  const q=norm(filters.query),sup=filters.supplier||'',cat=filters.category||'',expiry=filters.expiry||'',sort=filters.sort||'name';
  const inStock=new Set(scopeIds?lots.filter(l=>scopeIds.has(l.locationId)&&Number(l.qty)>0).map(l=>l.productId):[]);
  const out=model.active.filter(p=>{
    const m=model.meta.get(p.id);
    if(scopeIds&&!scopeIds.has(p.locationId)&&!inStock.has(p.id))return false;
    if(sup&&m.supplierKey!==sup)return false;
    if(cat&&m.categoryKey!==cat&&!m.categoryAncestors.includes(cat))return false;
    if(expiry==='managed'&&!m.managed||expiry==='none'&&m.managed)return false;
    if(q&&![p.name,p.spec,p.jan,m.supplierName,m.categoryName,m.expiryLabel,m.managed?'期限あり 期限管理':'期限なし'].some(v=>norm(v).includes(q)))return false;
    return true;
  });
  const unspecified=key=>key===NONE||key===UNKNOWN;
  const byName=(a,b)=>compare(a.name,b.name)||compare(a.id,b.id);
  return out.sort((a,b)=>{
    const x=model.meta.get(a.id),y=model.meta.get(b.id);
    if(sort==='supplier')return Number(unspecified(x.supplierKey))-Number(unspecified(y.supplierKey))||compare(x.supplierName,y.supplierName)||byName(a,b);
    if(sort==='category')return Number(unspecified(x.categoryKey))-Number(unspecified(y.categoryKey))||compare(x.categoryName,y.categoryName)||byName(a,b);
    if(sort==='expiryManaged')return Number(y.managed)-Number(x.managed)||byName(a,b);
    if(sort==='expiryNone')return Number(x.managed)-Number(y.managed)||byName(a,b);
    if(sort==='nameDesc')return compare(b.name,a.name)||compare(a.id,b.id);
    return byName(a,b);
  });
}
window.InventoryFilters={build,select};
})();
