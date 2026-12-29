// Keep snapshots outside localStorage so photo backups don't consume the live record quota.
let recoveryDB, recoveryQueue=Promise.resolve(), recoveryFailed=false;
function recoveryStore(){
  if(!recoveryDB)recoveryDB=new Promise((resolve,reject)=>{
    const request=indexedDB.open('my-life-recovery',1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('snapshots',{autoIncrement:true});
      request.result.createObjectStore('summary');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return recoveryDB;
}
function recoverySummary(raw,reason){
  const data=JSON.parse(raw);
  if(!data?.p)throw Error('Invalid snapshot');
  return {at:Date.now(),reason,transactions:Object.values(data.p).reduce((n,p)=>n+p.tx.length+(p.plan||[]).length,0),
    shopping:Object.keys(data.shopping||{}).length,tasks:Object.keys(data.tasks||{}).length,recipes:Object.keys(data.recipes||{}).length};
}
function recoveryChanges(current,next){
  // Compare IDs across budget periods so moving a transaction is not a deletion.
  function ids(data,kind){
    if(kind==='ledger')return new Set(Object.values(data.p).flatMap(p=>[...p.tx,...(p.plan||[])].map(t=>String(t.id))));
    return new Set(Object.keys(data[kind]||{}));
  }
  return [['ledger','가계부'],['shopping','살 것'],['recipes','레시피'],['tasks','할 일·일정']].map(([kind,label])=>{
    const from=ids(current,kind),to=ids(next,kind);
    const add=[...to].filter(id=>!from.has(id)).length,remove=[...from].filter(id=>!to.has(id)).length;
    return add||remove?label+'  복원 '+add+'건 · 사라짐 '+remove+'건':'';
  }).filter(Boolean).join('\n');
}
async function archiveState(raw,reason){
  const entry=recoverySummary(raw,reason),db=await recoveryStore();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(['snapshots','summary'],'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    const states=tx.objectStore('snapshots'),summary=tx.objectStore('summary');
    const add=states.add(raw);
    add.onsuccess=()=>{
      summary.put(entry,add.result);
      const keys=summary.getAllKeys();
      keys.onsuccess=()=>keys.result.slice(0,-30).forEach(id=>{states.delete(id);summary.delete(id)});
    };
  });
}
function queueSnapshot(raw,reason){
  const result=recoveryQueue.then(()=>archiveState(raw,reason));
  recoveryQueue=result.then(()=>{recoveryFailed=false},()=>{
    recoveryFailed=true;
    const note=$('recoveryStatus');
    if(note)note.textContent='자동 백업을 저장하지 못했어요. 여유 공간을 확인하고 파일로 백업해 주세요.';
  });
  return result;
}
function persistState(data,reason='변경 전',archive=true){
  const raw=JSON.stringify(data),previous=localStorage.getItem(KEY);
  localStorage.setItem(KEY,raw);
  if(archive&&previous&&previous!==raw&&typeof indexedDB!=='undefined')queueSnapshot(previous,reason);
}
// 이전 버전에서 이름이 바뀐 거래는 이 기기의 백업에서 원래 항목을 확인한다.
async function earlierTaxiExpenses(candidates){
  const matches=new Set();
  try{
    await recoveryQueue;
    const db=await recoveryStore();
    await new Promise((resolve,reject)=>{
      const request=db.transaction('snapshots').objectStore('snapshots').openCursor(null,'prev');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const cursor=request.result;
        if(!cursor||matches.size===candidates.size)return resolve();
        let snapshot;
        try{snapshot=JSON.parse(cursor.value)}catch{cursor.continue();return}
        for(const period of Object.values(snapshot.p||{})){
          for(const old of period.tx||[]){
            const current=candidates.get(old.id);
            if(!current||old.type!=='out'||old.date!==current.date||old.amt!==current.amt)continue;
            if(['cat','memo','purchaseItem'].some(field=>current[field]==='교통비'&&String(old[field]||'').trim()==='택시비'))matches.add(old.id);
          }
        }
        cursor.continue();
      };
    });
  }catch{ /* 백업에 접근할 수 없을 때는 현재 장부만 검색한다. */ }
  return matches;
}
function recoveryCard(){
  return `<div class="card"><h2>자동 백업·복구</h2>
    <p class="muted" id="recoveryStatus">${recoveryFailed?'자동 백업에 실패했어요. 백업 파일을 별도로 저장해 주세요.':'변경 직전 상태를 이 기기에 최대 30개 보관해요. 앱 삭제나 사이트 데이터 삭제 시 함께 사라져요.'}</p>
    <button class="btn ghost" onclick="showRecovery()">복원 시점 보기</button>
    <div id="recoveryList" aria-live="polite"></div></div>`;
}
async function showRecovery(){
  const list=$('recoveryList');
  list.textContent='백업을 확인하고 있어요.';
  try{
    await recoveryQueue;
    const db=await recoveryStore(),rows=[];
    const request=db.transaction('summary').objectStore('summary').openCursor(null,'prev');
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor){
        list.innerHTML=rows.join('')||'<p class="muted">아직 복원할 기록이 없어요. 기록을 변경하면 이전 상태가 저장돼요.</p>';
        return;
      }
      const r=cursor.value;
      rows.push(`<button class="restore-point" onclick="restoreSnapshot(${Number(cursor.key)})">
        <strong>${new Date(r.at).toLocaleString('ko-KR')} · ${esc(r.reason)}</strong>
        <span>가계부 ${Number(r.transactions)}건 · 살 것 ${Number(r.shopping||0)}개 · 레시피 ${Number(r.recipes)}개 · 할 일·일정 ${Number(r.tasks)}건</span></button>`);
      cursor.continue();
    };
    request.onerror=()=>list.textContent='백업 목록을 읽지 못했어요.';
  }catch{list.textContent='이 기기에서 자동 백업을 열 수 없어요.'}
}
async function restoreSnapshot(id){
  if(busy)return alert('동기화가 끝난 후 다시 시도해 주세요.');
  try{
    const db=await recoveryStore();
    const raw=await new Promise((resolve,reject)=>{
      const request=db.transaction('snapshots').objectStore('snapshots').get(id);
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    if(!raw)return alert('이 백업은 만료되었어요. 목록을 다시 열어 주세요.');
    const next=markRecipeCollection(prepareLedgerData(JSON.parse(raw)));
    const changes=recoveryChanges(S,next);
    if(!confirm('선택한 시점으로 세 앱 전체를 복원할까요?\n'+(changes?changes+'\n':'')+
        '수정 내용과 예산 설정도 그때로 돌아가요. 현재 상태는 먼저 백업해요.'+
        (syncOn()?'\n복원한 기록은 연결된 클라우드에도 반영됩니다.':'')))return;
    const previous=S,start=START_DAY,version=SY.ver,source=SY.url,original=JSON.stringify(S);
    await queueSnapshot(original,'복원 직전');
    if(busy||S!==previous||version!==SY.ver||source!==SY.url||original!==JSON.stringify(S))
      return alert('기록이 변경됐어요. 복원 시점을 다시 선택해 주세요.');
    S=next;START_DAY=dayOf(S);S.cur=periodOf(today());
    if(!save(false)){S=previous;START_DAY=start;return}
    openPlatform();alert('복원했어요. 직전 상태도 자동 백업 목록에 보관했어요.');
  }catch{alert('백업을 읽거나 현재 기록을 보관하지 못해 복원을 중단했어요.')}
}

let pendingRelease=null,installing=false;
function updateProgress(message){
  updateMessage=message;
  if($('updateStatus'))$('updateStatus').textContent=message;
  $('releaseText').textContent=message;
}
async function installReleaseNow(){
  if(!pendingRelease||installing||checkingRelease)return;
  installing=true;
  $('installRelease').disabled=true;
  updateProgress('설정이 열리면 내 생활의 앱 설치를 허용하고 돌아와 주세요.');
  try{
    await lifeAndroid.installUpdate(pendingRelease);
    updateProgress('안드로이드 설치 화면에서 업데이트를 눌러 주세요. 취소했다면 다시 시도할 수 있어요.');
  }catch(error){updateProgress(error.message||'업데이트를 다시 시도해 주세요.')}
  finally{installing=false;$('installRelease').disabled=false}
}
let updateMessage='새 버전을 자동으로 확인해요.',checkingRelease=false;
let announcedCode=null,snoozedRelease=null;
function snoozeRelease(){
  snoozedRelease={code:announcedCode,until:Date.now()+6*3600000};
  $('releaseNotice').hidden=true;
}
function checkVisibleRelease(){
  if(document.visibilityState==='visible')return checkRelease();
}
async function checkRelease(manual=false){
  if(installing||!lifeAndroid?.appVersion)return;
  if(manual)snoozedRelease=null;
  if(checkingRelease)return;
  checkingRelease=true;
  const status=text=>{updateMessage=text;if($('updateStatus'))$('updateStatus').textContent=text};
  if(manual||!announcedCode)status('버전을 확인하고 있어요.');
  let timeout;
  try{
    const installed=await lifeAndroid.appVersion();
    const controller=new AbortController();
    timeout=setTimeout(()=>controller.abort(),12000);
    const response=await fetch('https://mano-lee.github.io/gagyebu/release.json?t='+Date.now(),
      {cache:'no-store',credentials:'omit',signal:controller.signal});
    if(!response.ok)throw Error('release');
    const release=await response.json();
    if(!Number.isSafeInteger(release.code)||!/^\d+\.\d+\.\d+$/.test(release.version))throw Error('version');
    pendingRelease=null;
    const banner=$('releaseNotice');
    if(release.code>installed.code){
      announcedCode=release.code;
      const message='새 버전 '+release.version+'이 나왔어요. '+String(release.notes||'').slice(0,150);
      const {code,version,sha256}=release;
      if(lifeAndroid.installUpdate&&/^[a-f0-9]{64}$/.test(sha256))pendingRelease={code,version,sha256};
      $('installRelease').hidden=!pendingRelease;
      status(message);
      const snoozed=snoozedRelease?.code===release.code&&Date.now()<snoozedRelease.until;
      if(banner&&!snoozed){$('releaseText').textContent=message;banner.hidden=false}
    }else{
      announcedCode=null;
      if(banner)banner.hidden=true;
      status('현재 '+installed.version+' · 최신 버전입니다.');
    }
  }catch{status('새 버전을 확인하지 못했어요. 네트워크를 확인해 주세요.')}
  finally{clearTimeout(timeout);checkingRelease=false}
}
