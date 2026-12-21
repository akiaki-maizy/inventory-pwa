(()=>{
'use strict';
const $=id=>document.getElementById(id),view=$('stocktakeView');if(!view)return;
let snapshot=null,selected='',dirty=false,busy=false,loadToken=0,cycleId=null,savedFingerprint='[]';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=(p,e)=>JSON.stringify([p,e||null]);
const visible=()=>!view.classList.contains('hidden');
const status=t=>{$('stocktakeStatus').textContent=t;};
function confirmDiscard(){return !dirty||confirm('下書き保存していない入力を破棄しますか？ 保存済みの下書きと確定済み在庫は残ります。');}
const getRows=()=>[...$('stocktakeList').querySelectorAll('.count-row')];
function captureDraft(){
 return getRows().map(r=>({productId:r.dataset.productId,originalExpiry:r.dataset.expiry||null,added:r.dataset.added==='true',cases:r.querySelector('.count-cases')?.value||'',loose:r.querySelector('.count-loose').value,expiry:r.querySelector('.count-expiry')?.value||''})).filter(r=>r.added||r.cases!==''||r.loose!==''||r.expiry!==''&&r.expiry!==r.originalExpiry);
}
function inputChanged(){
 const rows=getRows(),entered=rows.filter(r=>r.querySelector('.count-loose').value!==''||(r.querySelector('.count-cases')?.value||'')!=='');
 const draft=captureDraft(),prog=snapshot?.progress,locked=!snapshot||busy||!!prog?.draftStale;
 dirty=JSON.stringify(draft)!==savedFingerprint;
 $('stocktakeSaveBtn').disabled=locked||!entered.length;
 $('stocktakeDraftBtn').disabled=locked||!draft.length||!dirty;
 $('discardStocktakeDraftBtn').classList.toggle('hidden',!prog?.draft);
 $('discardStocktakeDraftBtn').disabled=busy;
 $('finishStocktakeBtn').disabled=locked||dirty||!!prog?.draft||prog?.state==='完了'||prog?.confirmed!==prog?.total;
 $('stocktakeAddBtn').disabled=locked;
 $('stocktakeSummary').textContent=snapshot?'確定済み '+(prog?.confirmed||0)+' / '+(prog?.total||0)+'行 ・ 入力中 '+entered.length+'行':'';
 for(const r of rows)r.classList.toggle('count-entered',entered.includes(r));
}
function namePath(l,locations){const parent=locations.find(x=>x.id===l.parentId);return (parent?parent.name+' ＞ ':'')+l.name;}
function sortLocations(items,all){const root=l=>all.find(x=>x.id===(l.parentId||l.id))||l;return [...items].sort((a,b)=>(root(a).displayNumber??Infinity)-(root(b).displayNumber??Infinity)||root(a).name.localeCompare(root(b).name,'ja')||Number(!!a.parentId)-Number(!!b.parentId)||(a.displayNumber??Infinity)-(b.displayNumber??Infinity)||a.name.localeCompare(b.name,'ja'));}
function addRow(row,added=false){
 const p=snapshot.products.find(x=>x.id===row.productId);if(!p)return null;
 const pack=p.casePack||1,editable=(row.empty||added)&&p.expiryManaged!==false,expiry=row.expiry||null;
 const r=document.createElement('div');r.className='list-item count-row';r.dataset.productId=p.id;r.dataset.expiry=expiry||'';r.dataset.current=String(row.current);r.dataset.added=String(added);
 const confirmed=!added&&snapshot.progress.confirmedKeys.includes(key(p.id,expiry));
 const label=p.expiryManaged===false?'期限なし':expiry||'期限未設定';
 r.innerHTML='<div class="count-product"><strong>'+esc(p.name)+(p.spec?' / '+esc(p.spec):'')+'</strong><small>'+esc(InventoryService.formatQty(row.current,pack))+(pack>1?' / 1ケース '+pack+'個':'')+'</small>'+(confirmed?'<small class="ok-text">確定済み</small>':'')+(editable?'<label class="count-date">賞味期限<input class="count-expiry" type="date" aria-label="賞味期限"></label>':'<small>'+esc(label)+'</small>')+'</div><div class="count-inputs">'+(pack>1?'<label>ケース<input class="count-cases" type="number" min="0" step="1" inputmode="numeric" placeholder="—" aria-label="ケース数"></label>':'')+'<label>'+(pack>1?'バラ':'個')+'<input class="count-loose" type="number" min="0" step="1" inputmode="numeric" placeholder="—" aria-label="実数"></label><button class="small-btn secondary count-same" type="button">一致</button>'+(added?'<button class="small-btn secondary count-remove" type="button">取消</button>':'')+'</div>';
 r.classList.toggle('count-confirmed',confirmed);
 if(editable)r.querySelector('.count-expiry').value=expiry||'';
 r.querySelectorAll('input').forEach(el=>el.addEventListener('input',inputChanged));
 r.querySelector('.count-same').onclick=()=>{if(pack>1)r.querySelector('.count-cases').value=Math.floor(row.current/pack);r.querySelector('.count-loose').value=pack===1?row.current:row.current%pack;inputChanged();};
 r.querySelector('.count-remove')?.addEventListener('click',()=>{r.remove();inputChanged();});
 $('stocktakeList').appendChild(r);return r;
}
function restoreDraft(draft){
 for(const item of draft.rows){
  const r=item.added?addRow({productId:item.productId,expiry:null,current:0,empty:true},true):getRows().find(r=>r.dataset.added==='false'&&key(r.dataset.productId,r.dataset.expiry)===key(item.productId,item.originalExpiry));
  if(!r)throw new Error('下書きの対象行が見つかりません。破棄して再確認してください');
  if(r.querySelector('.count-cases'))r.querySelector('.count-cases').value=item.cases;
  r.querySelector('.count-loose').value=item.loose;
  if(r.querySelector('.count-expiry'))r.querySelector('.count-expiry').value=item.expiry;
 }
 savedFingerprint=JSON.stringify(captureDraft());
}
async function refreshOverview(){
 const data=await StocktakeService.overview(cycleId),items=sortLocations(data.rows.map(r=>r.location),data.all),byId=new Map(data.rows.map(r=>[r.location.id,r]));
 $('cycleProgress').textContent='完了 '+data.finished+' / '+data.total+'場所';
 $('cycleProgressBar').max=Math.max(1,data.total);$('cycleProgressBar').value=data.finished;
 $('cycleStarted').textContent='開始 '+new Date(data.startedAt).toLocaleString('ja-JP')+' ・ この端末の進捗（共同作業先の進捗は同期しません）';
 const list=$('cycleLocationList');list.replaceChildren();
 for(const l of items){
  const r=byId.get(l.id),button=document.createElement('button');button.type='button';button.className='secondary cycle-location';
  const a=document.createElement('span');a.textContent=namePath(l,data.all);const b=document.createElement('small');b.textContent=r.state+(r.total?' '+r.confirmed+'/'+r.total+'行':'');b.className=r.state==='完了'?'ok-text':r.state==='再確認'||r.state==='要確認'?'error-text':'note';
  button.append(a,b);button.disabled=r.state==='共同作業中'||r.state==='要確認';button.onclick=()=>{if(busy||!confirmDiscard())return;$('stocktakeLocation').value=l.id;loadLocation(l.id);};list.appendChild(button);
 }
 const sel=$('stocktakeLocation'),old=selected;
 sel.innerHTML='<option value="">保管場所を選択</option>'+items.filter(l=>!['共同作業中','要確認'].includes(byId.get(l.id).state)).map(l=>'<option value="'+esc(l.id)+'">'+esc(namePath(l,data.all)+(data.all.some(x=>x.parentId===l.id)?'（直下のみ）':'')+' / '+byId.get(l.id).state)+'</option>').join('');
 sel.value=old;return data;
}
async function loadLocation(id,message=''){
 const token=++loadToken;busy=true;$('stocktakeLocation').disabled=true;$('stocktakePanel').classList.add('hidden');snapshot=null;dirty=false;selected=id;savedFingerprint='[]';$('stocktakeList').replaceChildren();
 try{
  await refreshOverview();
  if(!id)return;
  const next=await StocktakeService.load(id,cycleId);if(token!==loadToken)return;snapshot=next;
  for(const row of next.rows)addRow(row);
  const products=[...next.products].sort((a,b)=>a.name.localeCompare(b.name,'ja')||String(a.spec||'').localeCompare(String(b.spec||''),'ja'));
  const add=$('stocktakeAddProduct');add.innerHTML='<option value="">商品を選択</option>'+products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+(p.spec?' / '+p.spec:''))+'</option>').join('');
  if(next.progress.draftStale)status('在庫またはマスタ変更により前回の下書きは使用できません。破棄して現物を再確認してください。');
  else if(next.progress.draft){restoreDraft(next.progress.draft);status(message||'保存した下書きを再開しました。実数はまだ在庫へ反映されていません。');}
  else status(message||(next.progress.state==='完了'?'この場所は完了済みです。再確認・修正も可能です。':'未入力行は変更されません。すべて確認してから場所を完了してください。'));
  $('stocktakePanel').classList.remove('hidden');
 }catch(e){if(token===loadToken){$('stocktakePanel').classList.remove('hidden');$('stocktakeList').replaceChildren();$('stocktakeAddProduct').replaceChildren();snapshot=null;status(e.message);}}
 finally{if(token===loadToken){busy=false;$('stocktakeLocation').disabled=false;inputChanged();}}
}
async function open(){
 if(busy||!confirmDiscard())return;
 selected='';dirty=false;snapshot=null;savedFingerprint='[]';busy=true;
 document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hidden',v!==view));window.scrollTo(0,0);
 $('stocktakePanel').classList.add('hidden');$('stocktakeLocation').disabled=true;$('stocktakeList').replaceChildren();
 try{
  cycleId=(await StocktakeService.beginCycle()).id;const data=await refreshOverview();
  const active=data.rows.filter(r=>!['共同作業中','要確認'].includes(r.state));
  if(active.length===1){$('stocktakeLocation').value=active[0].location.id;await loadLocation(active[0].location.id);}
  else if(!active.length){$('stocktakePanel').classList.remove('hidden');status('棚卸しできる保管場所がありません。共同作業の担当範囲を確認してください。');}
 }catch(e){$('stocktakePanel').classList.remove('hidden');status(e.message);}
 finally{busy=false;$('stocktakeLocation').disabled=false;inputChanged();}
}
function entries(){
 const result=[];
 for(const r of getRows()){
  const cases=r.querySelector('.count-cases'),loose=r.querySelector('.count-loose'),exp=r.querySelector('.count-expiry');
  if((cases&&!cases.validity.valid)||!loose.validity.valid||(exp&&!exp.validity.valid))throw new Error('実数・賞味期限の入力を確認してください');
  if((cases?.value||'')===''&&loose.value===''){if(r.dataset.added==='true'||exp?.value&&exp.value!==r.dataset.expiry)throw new Error('追加・変更したロットには実数を入力してください。未入力なら取消または下書き保存を選択してください。');continue;}
  const p=snapshot.products.find(x=>x.id===r.dataset.productId),target=Number(cases?.value||0)*(p.casePack||1)+Number(loose.value||0),expiry=exp?exp.value||null:r.dataset.expiry||null;
  if(!Number.isSafeInteger(target)||target<0)throw new Error('実数は0以上の整数で入力してください');
  result.push({productId:p.id,expiry,target});
 }
 return result;
}
$('stocktakeBtn').addEventListener('click',open);
$('stocktakeLocation').addEventListener('change',()=>{const id=$('stocktakeLocation').value;if(!confirmDiscard()){$('stocktakeLocation').value=selected;return;}loadLocation(id);});
$('stocktakeReloadBtn').addEventListener('click',()=>{if(!busy&&confirmDiscard())loadLocation(selected);});
$('newCycleBtn').addEventListener('click',async()=>{
 if(busy||!confirm('新しい棚卸しを開始しますか？ 現在の場所別進捗と下書きは破棄します。確定済み在庫や履歴は変更されません。'))return;
 busy=true;
 try{cycleId=(await StocktakeService.beginCycle(true)).id;selected='';await loadLocation('');}catch(e){status(e.message);$('stocktakePanel').classList.remove('hidden');}finally{busy=false;inputChanged();}
});
$('stocktakeAddBtn').addEventListener('click',()=>{
 if(!snapshot||busy||snapshot.progress.draftStale)return;const id=$('stocktakeAddProduct').value;
 if(!id){status('商品を選択してください。');return;}
 addRow({productId:id,expiry:null,current:0,empty:true},true);inputChanged();$('stocktakeList').lastElementChild.scrollIntoView({block:'nearest'});
});
async function run(action){
 if(!snapshot||busy)return;
 busy=true;inputChanged();$('stocktakeLocation').disabled=true;$('stocktakeReloadBtn').disabled=true;
 try{await action();}catch(e){status(e.message);}
 finally{busy=false;$('stocktakeLocation').disabled=false;$('stocktakeReloadBtn').disabled=false;inputChanged();}
}
$('stocktakeDraftBtn').addEventListener('click',()=>run(async()=>{
 const rows=captureDraft();await StocktakeService.saveDraft(selected,cycleId,snapshot.signature,rows);await loadLocation(selected,'下書きを保存しました。場所を移動したりアプリを閉じたりしても再開できます。');
}));
$('discardStocktakeDraftBtn').addEventListener('click',()=>run(async()=>{
 if(!confirm('この場所の保存済み下書きと未確定入力を破棄しますか？ 確定済み在庫は変わりません。'))return;
 await StocktakeService.discardDraft(selected,cycleId);await loadLocation(selected,'下書きを破棄しました。');
}));
$('stocktakeSaveBtn').addEventListener('click',()=>run(async()=>{
 const rows=entries();if(!rows.length)throw new Error('実数を入力してください');
 if(!confirm(snapshot.location.name+' の '+rows.length+'行を確定します。未入力の行は変更しません。\n数量の差分だけ履歴に記録します。保存しますか？'))return;
 const result=await StocktakeService.save(selected,snapshot.signature,rows,cycleId);
 await loadLocation(selected,result.counted+'行確認 / '+result.changed+'行変更 / 履歴 '+result.historyCount+'件を保存しました。');
}));
$('finishStocktakeBtn').addEventListener('click',()=>run(async()=>{
 if(!confirm(snapshot.location.name+' の現物確認を完了しますか？ 未確認の在庫がないことを確認してください。'))return;
 await StocktakeService.finishLocation(selected,cycleId,snapshot.signature);await loadLocation(selected,'この場所の棚卸しを完了しました。');
}));
document.addEventListener('click',e=>{
 if(!visible()||!e.target.closest('#homeBtn,#historyBtn,#orderBtn,#manageBtn,#settingsBtn,[data-back]'))return;
 if(busy||!confirmDiscard()){e.preventDefault();e.stopImmediatePropagation();return;}
 ++loadToken;dirty=false;snapshot=null;
},true);
window.addEventListener('beforeunload',e=>{if(visible()&&dirty){e.preventDefault();e.returnValue='';}});
})();
