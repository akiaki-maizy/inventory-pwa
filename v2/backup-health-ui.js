(()=>{
'use strict';
const $=id=>document.getElementById(id);
const fmt=v=>{if(!v)return '未確認';const d=new Date(v);return Number.isFinite(d.valueOf())?d.toLocaleString('ja-JP'):'記録なし';};
function text(parent,tag,value,cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=value;parent.appendChild(e);return e;}
async function refresh(){
 const el=$('backupStatus');if(!el)return;
 try{
  const record=await BackupHealth.getReceipt(),r=BackupHealth.reminder(record);el.className='note '+(r.level==='warn'?'error-text':'ok-text');
  const due=$('backupDueNotice');if(due){const hasStore=!!(await InventoryDB.get('settings','storeName'))?.value,child=!!(await InventoryDB.get('settings','workSession'))?.value;due.classList.toggle('hidden',!hasStore||child||r.level!=='warn');due.textContent='管理者：バックアップを確認してください';due.classList.add('error-text');}
  el.textContent=r.message+(record?' / 最終出力 '+fmt(record.exportedAt)+' / 最終ファイル検証 '+fmt(record.verifiedAt):'');
 }catch(e){el.textContent='バックアップ状況を読み取れませんでした。';}
}
function showReport(box,diagnostic){
 for(const r of diagnostic.results){
  const node=text(box,'div',r.name+'：'+(r.level==='ok'?'正常':(r.level==='warning'?'要確認':'異常')+' '+r.count+'件'),r.level==='ok'?'ok-text':'error-text');
  for(const ex of r.examples)text(node,'small',ex,'diagnosis-example');
 }
}
$('settingsBtn')?.addEventListener('click',refresh);$('homeBtn')?.addEventListener('click',refresh);window.addEventListener('load',refresh);$('saveSetupBtn')?.addEventListener('click',()=>setTimeout(refresh,500));$('setupDemoBtn')?.addEventListener('click',()=>setTimeout(refresh,500));
$('diagnoseDataBtn')?.addEventListener('click',async()=>{
 const box=$('dataDiagnosisResult'),button=$('diagnoseDataBtn');box.classList.remove('hidden');box.replaceChildren();button.disabled=true;
 try{const result=await BackupHealth.inspect();text(box,'p','診断日時 '+fmt(result.checkedAt),'note');showReport(box,result);text(box,'p','データは変更していません。異常時はバックアップを保全し、管理者に相談してください。','note');}catch(e){text(box,'p','診断失敗：'+e.message,'error-text');}finally{button.disabled=false;}
});
$('verifyBackupFile')?.addEventListener('change',async e=>{
 const input=e.target,box=$('backupVerifyResult'),file=input.files?.[0];if(!file)return;box.classList.remove('hidden');box.replaceChildren();input.disabled=true;
 try{
  if(file.size>BackupHealth.LIMIT)throw new Error('ファイルが大きすぎます（上限20MB）');
  const v=await BackupHealth.verify(await file.text());
  text(box,'strong',v.matched?'直近出力ファイルと一致・読取検証済み':'読み取れるバックアップです（直近出力とは別のファイル）','ok-text');
  text(box,'p','店舗：'+v.storeName+' / 作成：'+fmt(v.exportedAt)+' / 商品 '+v.counts.products+'件 / ロット '+v.counts.lots+'件 / 履歴 '+v.counts.transactions+'件','note');
  showReport(box,v.diagnostic);await refresh();
 }catch(e){text(box,'p','検証失敗：'+e.message,'error-text');}finally{input.disabled=false;input.value='';}
});
window.BackupHealthUI={refresh};
})();
