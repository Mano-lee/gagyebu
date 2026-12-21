// Drive's private appDataFolder is shared by the web and Android clients of one Cloud project.
const driveClient='780413886945-9mq4pt8vcso76kumbgn4e51sv3j3m85o.apps.googleusercontent.com';
const driveScope='https://www.googleapis.com/auth/drive.appdata';
const driveName='my-life-v1.json';
const driveRoot='https://www.googleapis.com/drive/v3/files';
const driveUpload='https://www.googleapis.com/upload/drive/v3/files';
let driveSession=null,googleLoader,connectingDrive=false;
// Only a non-exportable wrapping key lives in IndexedDB. The encrypted
// short-lived access token belongs to this tab and the linked Drive file.
const driveTabKey='my-life-drive-session-v2';
async function driveWrappingKey(){
  const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('my-life-web-auth',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('keys');
    open.onerror=open.onblocked=()=>reject(Error('Session storage unavailable'));
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('keys','readwrite'),store=tx.objectStore('keys');
      const get=store.get('drive');
      get.onsuccess=()=>{if(!get.result)store.add(candidate,'drive')};
      tx.oncomplete=()=>resolve(get.result||candidate);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
let cacheGeneration=0;
async function webDriveCache(action){
  if(lifeAndroid||!SY.drive)return null;
  const file=SY.drive,session=driveSession;
  const generation=action==='read'?cacheGeneration:++cacheGeneration;
  try{
    sessionStorage.removeItem('my-life-drive-tab');
    if(action==='clear'){sessionStorage.removeItem(driveTabKey);return null}
    const saving=action==='save';
    const entry=saving?session:JSON.parse(sessionStorage.getItem(driveTabKey));
    if(!(entry?.until>Date.now())||entry.until>Date.now()+3600000){
      sessionStorage.removeItem(driveTabKey);return null;
    }
    const key=await nativeDriveResult(driveWrappingKey(),2500);
    const encoder=new TextEncoder();
    const iv=saving?crypto.getRandomValues(new Uint8Array(12)):new Uint8Array(entry.iv);
    const algorithm={name:'AES-GCM',iv,additionalData:encoder.encode(JSON.stringify([driveClient,file,entry.until]))};
    if(saving){
      const bytes=await crypto.subtle.encrypt(algorithm,key,encoder.encode(entry.token));
      if(generation===cacheGeneration&&file===SY.drive&&session===driveSession)
        sessionStorage.setItem(driveTabKey,JSON.stringify({until:entry.until,iv:[...iv],data:[...new Uint8Array(bytes)]}));
      return null;
    }
    const bytes=await crypto.subtle.decrypt(algorithm,key,new Uint8Array(entry.data));
    if(generation!==cacheGeneration||file!==SY.drive||entry.until<=Date.now())return null;
    return {token:new TextDecoder().decode(bytes),until:entry.until};
  }catch{
    try{if(generation===cacheGeneration)sessionStorage.removeItem(driveTabKey)}catch{}
    return null;
  }
}
function clearDriveSession(){
  driveSession=null;
  webDriveCache('clear');
}
let autoLoginTried=false;
async function restoreWebDrive(){
  if(lifeAndroid||!SY.drive||!webNeedsLogin()||connectingDrive||busy||autoLoginTried||
     document.visibilityState==='hidden'||navigator.onLine===false)return false;
  const session=SY;
  autoLoginTried=true;
  connectingDrive=true;
  setSync('ing');
  try{
    const cached=await webDriveCache('read');
    if(SY!==session)return true;
    let auth=cached;
    if(!(auth?.until>Date.now())){
      await nativeDriveResult(loadGoogleLogin(),8000);
      if(SY!==session||document.visibilityState==='hidden')return true;
      auth=await nativeDriveResult(webDriveToken('none'),10000);
    }
    if(SY!==session)return true;
    driveSession={token:auth.token,until:auth.until};
    autoLoginTried=false;
    if(!cached)await webDriveCache('save');
  }catch{
    clearDriveSession();
  }finally{
    connectingDrive=false;
    if(!driveSession)setSync('err');
    else updateDrivePrompt();
    queuedDriveSync=null;
  }
  if(SY===session&&driveSession)await pull();
  return true;
}
function loadGoogleLogin(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!googleLoader)googleLoader=new Promise((ok,fail)=>{
    const tag=document.createElement('script');
    tag.src='https://accounts.google.com/gsi/client';
    tag.async=true;tag.onload=ok;tag.onerror=()=>{googleLoader=null;fail(Error('Google 로그인을 불러오지 못했어요.'))};
    document.head.appendChild(tag);
  });
  return googleLoader;
}
let queuedDriveSync=null;
function requestDriveSync(){
  if(!SY.drive)return pull();
  if(busy||connectingDrive){
    queuedDriveSync=SY;
    setSync('ing');
    return;
  }
  return pull();
}
function finishDriveSync(){
  if(busy||connectingDrive||!queuedDriveSync)return;
  const session=queuedDriveSync;
  queuedDriveSync=null;
  if(session===SY)Promise.resolve().then(()=>{if(session===SY)requestDriveSync()});
}
async function nativeDriveResult(promise,ms){
  let timer;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Google 응답 시간이 초과됐어요. 다시 시도해 주세요.')),ms);
    })]);
  }finally{clearTimeout(timer)}
}
async function authorizeDrive(interactive){
  if(lifeAndroid){
    if(!interactive&&driveSession?.until>Date.now())return driveSession.token;
    const {token}=await nativeDriveResult(lifeAndroid.driveToken({interactive}),interactive?120000:15000);
    if(!token)throw Error('Google에 다시 로그인해 주세요.');
    return token;
  }
  if(!interactive){
    if(driveSession?.until>Date.now())return driveSession.token;
    throw Error('Google에 다시 로그인해 주세요.');
  }
  const auth=await webDriveToken('select_account');
  driveSession=auth;
  autoLoginTried=false;
  return auth.token;
}
async function webDriveToken(prompt){
  await loadGoogleLogin();
  const result=await new Promise((ok,fail)=>{
    const cancel=()=>fail(Error('Google 로그인을 완료하지 못했어요. 팝업 허용과 계정 권한을 확인해 주세요.'));
    window.google.accounts.oauth2.initTokenClient({
      client_id:driveClient,scope:driveScope,include_granted_scopes:false,
      callback:r=>r.access_token&&r.scope?.split(' ').includes(driveScope)?ok(r):cancel(),
      error_callback:cancel
    }).requestAccessToken({prompt});
  });
  const seconds=Number(result.expires_in);
  if(!Number.isFinite(seconds)||seconds<=60)throw Error('Google 인증이 만료됐어요.');
  return {token:result.access_token,until:Date.now()+Math.min(seconds-60,3600)*1000};
}
async function driveError(response,stage){
  let error;
  try{error=(await response.json()).error}catch{}
  const reasons=[...(error?.details||[]),...(error?.errors||[])].map(item=>item.reason);
  const has=(...codes)=>codes.some(code=>reasons.includes(code));
  let hint='잠시 후 다시 연결해 주세요.';
  if(has('SERVICE_DISABLED','accessNotConfigured'))hint='Google Cloud 프로젝트에서 Google Drive API를 사용 설정해야 해요.';
  else if(has('storageQuotaExceeded'))hint='Google Drive 저장공간이 부족해요.';
  else if(response.status===429||has('rateLimitExceeded','userRateLimitExceeded','quotaExceeded'))hint='Google 요청 한도에 도달했어요. 잠시 후 다시 시도해 주세요.';
  else if(response.status===401)hint='인증이 만료됐어요. 같은 Google 계정으로 다시 로그인해 주세요.';
  else if(has('ACCESS_TOKEN_SCOPE_INSUFFICIENT','insufficientPermissions'))hint='로그인 화면에서 앱 전용 Drive 데이터 접근을 허용해 주세요.';
  else if(response.status===403)hint='접근이 거부됐어요. 계정의 Drive 권한과 앱 사용 제한을 확인해 주세요.';
  else if(response.status===404)hint='연결한 파일을 찾지 못했어요. 처음 사용한 Google 계정인지 확인해 주세요.';
  else if(response.status===400)hint='Google이 요청 형식을 거부했어요. 오류 번호를 알려 주세요.';
  return Error('Drive '+stage+' 실패 ('+response.status+') · '+hint);
}
async function driveFetch(token,url,options={}){
  const response=await fetch(url,{...options,cache:'no-store',credentials:'omit',redirect:'error',
    signal:AbortSignal.timeout(45000),headers:{...options.headers,Authorization:'Bearer '+token}});
  if((response.status===401||response.status===404)&&driveSession?.token===token){
    clearDriveSession();
    autoLoginTried=true;
  }
  if(!response.ok&&!(options.method==='PATCH'&&response.status===412))throw await driveError(response,
    options.method==='PATCH'?'변경 저장':options.method==='POST'?'첫 저장':url.includes('spaces=')?'파일 조회':'기록 읽기');
  return response;
}
async function driveFind(token){
  const q=encodeURIComponent("name = '"+driveName+"' and trashed = false");
  const response=await driveFetch(token,driveRoot+'?spaces=appDataFolder&fields=nextPageToken,incompleteSearch,files(id)&q='+q);
  const result=await response.json();
  if(result.nextPageToken||result.incompleteSearch||!Array.isArray(result.files)||result.files.length>1)
    throw Error('Drive에서 기록 파일을 하나로 확인할 수 없어 연결을 중단했어요.');
  return result.files[0]?.id;
}
function driveFile(id){
  if(!id||!/^[A-Za-z0-9_-]+$/.test(id))throw Error('잘못된 Drive 파일이에요.');
  return '/'+id+'?alt=media';
}
async function driveRead(token,id){
  const response=await driveFetch(token,driveRoot+driveFile(id));
  const doc=await response.json();
  if(!Number.isSafeInteger(doc.ver)||doc.ver<=0||!doc.data?.p||doc.data.schemaVersion>6)
    throw Error('Drive 기록 형식을 확인할 수 없어요. 앱 버전을 확인해 주세요.');
  validateShopping(doc.data.shopping);
  return {...doc,etag:response.headers.get('etag')};
}
async function driveCreate(token,data){
  const boundary='life_'+crypto.randomUUID();
  const meta={name:driveName,parents:['appDataFolder'],mimeType:'application/json'};
  const part=value=>'--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(value)+'\r\n';
  const ver=Date.now();
  const response=await driveFetch(token,driveUpload+'?uploadType=multipart&fields=id',{
    method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},
    body:part(meta)+part({ver,data})+'--'+boundary+'--\r\n'});
  const {id}=await response.json();
  driveFile(id);
  return {id,ver,data};
}
async function driveApi(session,request){
  // Freeze the sent snapshot before waiting for authorization or the conflict check.
  const data=request&&JSON.stringify(request.data);
  const token=await authorizeDrive(false);
  const current=await driveRead(token,session.drive);
  if(!request)return current;
  if(session!==SY)throw Error('연결 변경');
  if(current.ver<request.base)throw Error('Drive 기록이 이전 버전이라 덮어쓰지 않았어요. 잠시 후 다시 확인해 주세요.');
  const baseData=getBase();
  if(current.ver!==request.base||(baseData&&!driveMatches(baseData,current.data)))return {...current,conflict:true};
  const ver=Math.max(Date.now(),current.ver+1);
  const headers={'Content-Type':'application/json'};
  if(current.etag)headers['If-Match']=current.etag;
  const response=await driveFetch(token,driveUpload+'/'+session.drive+'?uploadType=media',{
    method:'PATCH',headers,body:'{"ver":'+ver+',"data":'+data+'}'});
  if(response.status===412)return {...await driveRead(token,session.drive),conflict:true};
  // Only acknowledge an upload once Drive returns the saved revision and transactions.
  const saved=await driveRead(token,session.drive);
  if(saved.ver!==ver||!driveMatches(saved.data,JSON.parse(data)))
    throw Error('Drive 저장 결과가 일치하지 않아요. 이 기기에 변경을 보관했어요. 지금 동기화를 다시 눌러 주세요.');
  return {ok:true,ver};
}
async function connectDrive(){
  if(connectingDrive)return alert('Google 연결을 확인하고 있어요.');
  if(busy&&!SY.drive)return alert('동기화가 끝나면 다시 시도해 주세요.');
  const previous=SY;
  if(!previous.drive&&previous.dirty)return alert('먼저 시트에 변경 사항을 동기화해 주세요.');
  connectingDrive=true;
  const initial=JSON.stringify(S);
  const unchanged=()=>previous===SY&&!busy&&!previous.dirty&&initial===JSON.stringify(S);
  try{
    const token=await authorizeDrive(true);
    if(previous.drive){
      if(previous===SY){
        // Use this authorization for the actual sync, without requesting another token.
        if(lifeAndroid)driveSession={token,until:Date.now()+90000};
        queuedDriveSync=previous;
      }
      return;
    }
    if(previous.url){
      const sheet=await api();
      if(sheet.ver!==previous.ver||previous.dirty)
        throw Error('시트에 변경 사항이 있어요. 지금 동기화 후 다시 시도해 주세요.');
    }
    const id=await driveFind(token);
    let record=id?await driveRead(token,id):null;
    if(!unchanged())throw Error('기록이 변경됐어요. 다시 시도해 주세요.');
    const notice=previous.url?'\n기존 시트는 남겨 두고 이 기기의 동기화만 Drive로 전환해요.':'';
    if(record){
      const summary=recoverySummary(JSON.stringify(record.data),'Drive');
      if(!confirm('Google Drive에 이미 기록이 있어요.\n가계부 '+summary.transactions+'건 · 일정 '+summary.tasks+'건 · 레시피 '+summary.recipes+'개\n이 기기의 기록을 Drive 기록으로 교체할까요?'+notice))return;
    }else{
      if(!confirm('선택한 Google 계정의 앱 전용 공간에 이 기기의 가계부, 레시피, 사진, 일정을 저장할까요?'+notice))return;
      if(await driveFind(token)||!unchanged())throw Error('기록이 변경됐어요. 다시 연결해 주세요.');
      record=await driveCreate(token,JSON.parse(initial));
    }
    if(!unchanged())throw Error('기기 기록이 변경됐어요. Drive 연결을 다시 확인해 주세요.');
    const file=id||record.id;
    SY={drive:file,url:'drive:'+file,ver:record.ver};
    if(id){
      if(!adopt(record)){SY=previous;return}
    }else{setBase(initial);stamp();render()}
  }catch(e){
    if(SY!==previous&&SY.drive&&!previous.drive)SY=previous;
    alert(e.message||'Drive 연결을 완료하지 못했어요.');
  }finally{
    if(!SY.drive)driveSession=null;
    else if(!lifeAndroid&&driveSession)await webDriveCache('save');
    connectingDrive=false;
    updateDrivePrompt();
    finishDriveSync();
  }
}
// Ignore the selected month and empty periods generated by rendering the ledger.
function driveRows(data){
  return Object.keys(data.p).sort().flatMap(period=>['tx','plan'].flatMap(kind=>
    (data.p[period][kind]||[]).map(tx=>[period,kind,normalizePurchase(tx)])));
}
function ledgerMatches(a,b){
  return JSON.stringify(driveRows(a))===JSON.stringify(driveRows(b));
}
function driveChecks(data){
  const tasks=Object.keys(data.tasks||{}).sort().map(id=>[id,!!data.tasks[id].done]);
  const payments=Object.keys(data.p).sort().flatMap(key=>{
    const p=data.p[key];
    return p.fixed.length||p.cardDone?[[key,!!p.cardDone,p.fixed.map(f=>[f.name,f.day,f.amt,!!f.done])]]:[];
  });
  return JSON.stringify([tasks,payments]);
}
function driveMatches(a,b){
  return ledgerMatches(a,b)&&driveChecks(a)===driveChecks(b)&&JSON.stringify(shoppingItems(a))===JSON.stringify(shoppingItems(b));
}
function reconcileDriveChecks(remote){
  // Only copy completion fields for matching items. Never replace unrelated local data.
  const next=JSON.parse(JSON.stringify(S));
  for(const [id,t] of Object.entries(next.tasks||{})){
    const other=remote.data.tasks?.[id];
    if(other&&!!other.done!==!!t.done){
      t.done=!!other.done;
      t.completedAt=other.completedAt||'';
      if(other.updatedAt)t.updatedAt=other.updatedAt;
    }
  }
  for(const [key,p] of Object.entries(next.p)){
    const other=remote.data.p[key];
    if(!other)continue;
    p.cardDone=!!other.cardDone;
    p.fixed.forEach((item,i)=>{
      const match=other.fixed[i];
      if(match&&item.name===match.name&&item.day===match.day&&item.amt===match.amt)item.done=!!match.done;
    });
  }
  if(driveChecks(next)!==driveChecks(remote.data))return false;
  if(!adopt({...remote,data:next}))return false;
  setBase(JSON.stringify(remote.data));
  return true;
}
async function compareDriveChecks(){
  if(!SY.drive||busy||connectingDrive||currentAppSheet())return alert('현재 작업을 마친 후 다시 확인해 주세요.');
  const session=SY,start=seq;
  busy++;
  try{
    const remote=await driveRead(await authorizeDrive(false),session.drive);
    if(session!==SY||start!==seq||SY.dirty||remote.ver<SY.ver||currentAppSheet())
      return alert('저장할 변경 사항이 있어요. 먼저 지금 동기화를 눌러 주세요.');
    if(driveChecks(S)===driveChecks(remote.data))return alert('할 일, 고정지출, 카드 대금 체크 상태가 Drive와 일치해요.');
    if(remote.ver>SY.ver)return alert('Drive에 새 기록이 있어요. 지금 동기화를 눌러 주세요.');
    if(confirm('이 기기의 할 일·고정지출·카드 대금 체크 상태를 Drive에 저장된 상태로 맞출까요?')&&!reconcileDriveChecks(remote))
      alert('항목 구성이 달라 체크 상태를 교체하지 않았어요. 두 기기의 백업을 먼저 저장해 주세요.');
  }catch(e){setSync('err',e);alert(syncInfo())}
  finally{busy--;finishDriveSync();if(session===SY&&seq!==start&&SY.dirty)push()}
}
function webNeedsLogin(){
  return !!(SY.drive&&!lifeAndroid&&!(driveSession?.until>Date.now()));
}
function updateDrivePrompt(){
  const notice=$('driveLoginNotice');
  if(!notice)return;
  notice.hidden=!webNeedsLogin()||connectingDrive;
  if(!notice.hidden&&window.location.origin==='https://mano-lee.github.io')loadGoogleLogin().catch(()=>{});
}
let lastDriveCheck=0;
function refreshDriveWhenActive(){
  if(!SY.drive||document.visibilityState!=='visible'||busy||connectingDrive||currentAppSheet()||
     ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
  if(webNeedsLogin()){if(!autoLoginTried)return restoreWebDrive();setSync('err');return}
  if(Date.now()-lastDriveCheck<5000)return;
  lastDriveCheck=Date.now();
  return pull();
}
function driveDetails(){
  if(!SY.drive)return '';
  const rows=driveRows(S);
  return '연결 코드 '+hash(SY.drive).slice(-8)+' · 가계부 '+rows.length+'건 (예정 포함) · 내역 코드 '+hash(JSON.stringify(rows)).slice(-8)+' · 체크 코드 '+hash(driveChecks(S)).slice(-8);
}
function applyDriveRows(remote){
    const next={...S,p:{...S.p}};
    for(const key of new Set([...Object.keys(S.p),...Object.keys(remote.data.p)])){
      const period=remote.data.p[key];
      next.p[key]={...(S.p[key]||period),tx:period?.tx||[],plan:period?.plan||[]};
    }
    if(adopt({...remote,data:next}))setBase(JSON.stringify(remote.data));
}
async function compareDriveLedger(){
  if(!SY.drive||busy||connectingDrive)return alert('현재 작업을 마친 뒤 다시 비교해 주세요.');
  const session=SY,start=seq;
  busy++;
  try{
    const remote=await driveRead(await authorizeDrive(false),session.drive);
    if(SY!==session||start!==seq||currentAppSheet())return alert('기록이 변경됐어요. 다시 비교해 주세요.');
    const localRows=driveRows(S),cloudRows=driveRows(remote.data);
    const report='이 기기 '+localRows.length+'건 · Drive '+cloudRows.length+'건 (예정 포함)';
    if(ledgerMatches(S,remote.data))return alert(report+'\n가계부 거래가 일치해요. 다른 기기에서도 연결 코드와 내역 코드를 확인해 주세요.');
    if(SY.dirty||remote.ver<SY.ver)return alert(report+'\n저장 대기 중인 변경이 있거나 Drive 기록이 더 오래되어 교체하지 않았어요.');
    if(remote.ver>SY.ver)return alert(report+'\nDrive에 더 최근 기록이 있어요. 지금 동기화를 눌러 주세요.');
    const changes=recoveryChanges(S,remote.data);
    if(!confirm(report+'\n'+changes.split('\n').filter(line=>line.startsWith('가계부')).join('')+
      '\n이 기기의 거래와 예정 내역만 Drive 내용으로 맞출까요? 이 기기에만 있는 거래는 사라져요.'))return;
    applyDriveRows(remote);
  }catch(e){setSync('err',e);alert(syncInfo())}
  finally{busy--;finishDriveSync();if(session===SY&&seq!==start&&SY.dirty)push()}
}
function driveCard(){
  if(!lifeAndroid&&window.location.origin==='https://mano-lee.github.io')loadGoogleLogin().catch(()=>{});
  const linked=!!SY.drive;
  return '<div class="card"><h2>Google Drive 동기화</h2>'+
    '<p class="muted" style="margin-bottom:12px">'+(linked?
      '내 계정의 앱 전용 공간에 연결했어요.':'같은 Google 계정으로 PC와 휴대폰의 기록을 맞춰요. 다른 Drive 파일에는 접근하지 않아요.')+'</p>'+
    '<button class="btn '+(linked?'ghost':'')+'" onclick="connectDrive()">'+
    (linked?'Google 다시 로그인':syncOn()?'Google Drive로 이전':'Google 계정으로 연결')+'</button>'+
    (linked?'':'</div>');
}
