// 설치된 Chrome/Edge와 Node.js로 검증. --live는 공개 사이트를 새 임시 프로필에서 점검한다.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const http=require('node:http');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browserPath=process.env.BROWSER_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome','/usr/bin/chromium'
].find(p=>fs.existsSync(p));
if(!browserPath)throw new Error('Set BROWSER_PATH to an installed Chromium browser.');
const allowed=new Set(['index.html','fridge.js','fridge.css','platform.js','platform.css','recipes.js','recipes.css','recipe-collection.js','tasks.js','tasks.css','sw.js','manifest.webmanifest','icon-192.png','icon-512.png','app-icon.svg','app-icon-192.png','app-icon-512.png','apple-touch-icon.png','favicon-32.png']);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  if(!allowed.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache'});
  res.end(fs.readFileSync(path.join(root,name)));
});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(fn,label){for(let n=0;n<100;n++){if(await fn())return;await delay(100)}throw new Error('Timed out: '+label)}
let browser,socket,profile;
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=process.argv.includes('--live')?'https://mano-lee.github.io/gagyebu':`http://127.0.0.1:${server.address().port}`;
  profile=fs.mkdtempSync(path.join(os.tmpdir(),'gagyebu-fridge-qa-'));
  browser=spawn(browserPath,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let stderr='';browser.stderr.on('data',data=>{stderr+=data});
  let spawnError;browser.on('error',error=>{spawnError=error});
  await waitFor(()=>{if(spawnError)throw spawnError;return /DevTools listening on (ws:\/\/\S+)/.test(stderr)},'Chrome debugging endpoint');
  console.log('Browser launched; connecting to isolated test session.');
  socket=new WebSocket(stderr.match(/DevTools listening on (ws:\/\/\S+)/)[1]);
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Browser WebSocket connection timed out')),10000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Browser WebSocket connection failed'))},{once:true})});
  const pending=new Map(),errors=[];let sequence=0,sessionId;
  socket.addEventListener('message',event=>{
    const m=JSON.parse(event.data);
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.id&&pending.has(m.id)){const {resolve,reject,timer}=pending.get(m.id);clearTimeout(timer);pending.delete(m.id);m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result)}
  });
  function send(method,params={},session=true){const id=++sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method))},15000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(session&&sessionId?{sessionId}:{})}))})}
  const {targetId}=await send('Target.createTarget',{url:'about:blank'},false);
  ({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true},false));
  for(const domain of ['Runtime','Page','Network'])await send(domain+'.enable');
  const evaluate=async expression=>{
    const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  };
  if(process.argv.includes('--render-icons')){
    for(const [size,name] of [[512,'app-icon-512.png'],[192,'app-icon-192.png'],[180,'apple-touch-icon.png'],[32,'favicon-32.png']]){
      await send('Emulation.setDeviceMetricsOverride',{width:size,height:size,deviceScaleFactor:1,mobile:false});
      await send('Page.navigate',{url:origin+'/app-icon.svg'});
      await waitFor(()=>evaluate('document.documentElement.tagName.toLowerCase()==="svg" && document.readyState==="complete"'),'icon SVG load');
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      const data=Buffer.from(shot.data,'base64');assert.equal(data.readUInt32BE(16),size);assert.equal(data.readUInt32BE(20),size);
      fs.writeFileSync(path.join(root,name),data);console.log(`Rendered ${name}: ${size}×${size}`);
    }
    await send('Browser.close',{},false).catch(()=>{});return;
  }
  const ready=()=>evaluate('typeof S!=="undefined" && !!document.getElementById("foodNavCount") && document.getElementById("view").children.length>0');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Page.navigate',{url:origin+'/'});await waitFor(ready,'app ready');
  console.log('App loaded; checking purchase and registration flow.');
  const out=path.join(root,'.qa-preview');fs.mkdirSync(out,{recursive:true});
  assert.equal(await evaluate('activeApp'),'platform');
  assert.equal(await evaluate('document.querySelector(".platform-logo").complete && document.querySelector(".platform-logo").naturalWidth>0'),true);
  assert.equal(await evaluate(`fetch('manifest.webmanifest').then(r=>r.json()).then(m=>m.name==='내 생활'&&m.icons.every(i=>i.src.startsWith('app-icon-')))`),true);
  assert.equal(await evaluate('getComputedStyle($("appShell")).display'),'none');
  assert.equal(await evaluate('document.querySelectorAll(".platform-apps .app-launch").length===PLATFORM_APPS.length'),true);
  assert.equal(await evaluate('document.querySelector(".app-summary,.app-metric,.app-description,.app-enter")===null'),true);
  assert.equal(await evaluate('document.querySelector(".platform-alerts")===null'),true);
  for(const [width,height,name] of [[390,844,'platform-mobile'],[360,800,'platform-small-mobile'],[1280,900,'platform-desktop']]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
    assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),`Platform overflow at ${width}px`);
    assert.ok(await evaluate('$("t-fridge").getBoundingClientRect().left>$("t-ledger").getBoundingClientRect().right'),`App icons must share a row at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  console.log('Checking app order editing and persistence after reload.');
  await evaluate(`$('platformEditApps').click();$('move-tasks-before').click();$('move-tasks-before').click();$('move-tasks-before').click()`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.app-launch'),el=>el.id)`),['t-tasks','t-ledger','t-fridge','t-recipes']);
  assert.equal(await evaluate(`$('move-tasks-before').disabled`),true);
  for(const width of [360,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<960});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`App order editor overflow at ${width}px`);
    const editShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'platform-order-'+width+'.png'),Buffer.from(editShot.data,'base64'));
  }
  await evaluate(`$('platformEditApps').click()`);
  await send('Page.reload');await waitFor(ready,'saved platform order restored');
  assert.equal(await evaluate(`document.querySelector('.app-launch').id`),'t-tasks');
  assert.equal(await evaluate(`document.querySelector('.app-move-controls')===null`),true);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate('$("t-ledger").click()');
  assert.equal(await evaluate('activeApp'),'ledger');
  assert.equal(await evaluate('getComputedStyle($("fridgeNav")).display'),'none');
  await evaluate('window.__alerts=[];window.alert=m=>__alerts.push(m);window.confirm=()=>true');
  console.log('Checking card bills in fixed expenses and balances without double-counting purchases.');
  await evaluate(`window.__cardBudgetState={p:S.p,cur:S.cur,day:S.day,cardDay:S.cardDay,startDay:START_DAY,Date,date:'2026-11-24'};
    window.Date=class extends Date{constructor(...args){super(...(args.length?args:[__cardBudgetState.date+'T12:00:00']))}};
    START_DAY=S.day=1;S.cardDay=13;S.cur='2026-11-01';S.p={
      '2026-10-01':{start:1000000,fixed:[],tx:[{id:1,type:'out',pay:'credit',amt:100000,date:'2026-10-10',cat:'쇼핑'}]},
      '2026-11-01':{start:1000000,fixed:[{name:'테스트 월세',amt:200000,day:5}],tx:[
        {id:2,type:'out',amt:50000,date:'2026-11-05',cat:'식비'},
        {id:3,type:'out',pay:'credit',amt:60000,date:'2026-11-10',cat:'쇼핑'}
      ]}
    };render()`);
  assert.equal(await evaluate(`$('pFixed').textContent`),'200,000원');
  const billSummary=id=>evaluate(`['','Range','Status','PayDate'].map(suffix=>$('${id}'+suffix).textContent)`);
  const spendingSummary=()=>evaluate(`['pSpent','pCashSpent','pCreditSpent'].map(id=>$(id).textContent)`);
  assert.deepEqual(await billSummary('pCard'),['100,000원','10월 1~31일','마감','11/13 출금일']);
  assert.deepEqual(await billSummary('pCardNext'),['60,000원','11월 1~30일','집계 중','12/13 출금일']);
  assert.equal(await evaluate(`$('remain').textContent`),'650,000원');
  assert.deepEqual(await spendingSummary(),['110,000원','50,000원','60,000원']);
  for(const width of [320,360,390,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<960});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Card budget overflow at ${width}px`);
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#ledgerHeader .pill,#ledgerHeader .pill b')).every(el=>el.scrollWidth<=el.clientWidth)`),`Card summary text must fit inside each pill at ${width}px`);
    const cardShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'ledger-card-'+width+'.png'),Buffer.from(cardShot.data,'base64'));
  }
  await evaluate(`toggleFixed('card')`);
  assert.equal(await evaluate(`$('remain').textContent`),'650,000원');
  await evaluate(`movePeriod(1)`);
  assert.equal(await evaluate(`$('remain').textContent`),'740,000원');
  assert.equal(await evaluate(`$('pFixed').textContent`),'200,000원');
  assert.deepEqual(await billSummary('pCard'),['60,000원','11월 1~30일','집계 중','12/13 출금일']);
  assert.deepEqual(await billSummary('pCardNext'),['0원','12월 1~31일','집계 예정','1/13 출금일']);
  assert.deepEqual(await spendingSummary(),['0원','0원','0원']);
  await evaluate(`START_DAY=S.day=21;S.p={};
    for(const [date,amt] of [['2026-11-20',40000],['2026-11-21',60000],['2026-11-24',5000],['2026-12-01',7000],['2026-12-20',8000],['2026-12-21',9000]]){
      ensure(periodOf(date)).tx.push({id:Number(date.replaceAll('-','')),type:'out',pay:'credit',amt,date,cat:'쇼핑'});
    }
    ensure('2026-11-21').tx.push({id:1,type:'out',amt:30000,date:'2026-12-02',cat:'식비'});
    S.cur=periodOf(today());render()`);
  await evaluate(`__cardBudgetState.date='2026-12-02';render()`);
  assert.deepEqual(await billSummary('pCard'),['105,000원','11월 1~30일','마감','12/13 출금일']);
  assert.deepEqual(await billSummary('pCardNext'),['24,000원','12월 1~31일','집계 중','1/13 출금일']);
  assert.deepEqual(await spendingSummary(),['110,000원','30,000원','80,000원']);
  await evaluate(`movePeriod(1)`);
  assert.deepEqual(await spendingSummary(),['9,000원','0원','9,000원']);
  console.log('Checking ledger statistics for a budget period spanning two calendar months.');
  await evaluate(`movePeriod(-1);
    Object.assign(findTx(20261121).t,{back:27000,purchasePlace:'테스트 마트',purchaseItem:'생필품'});
    cur().tx.push({id:15,type:'in',amt:90000,date:'2026-12-02',cat:'월급'});
    cur().plan=[{id:16,type:'plan',amt:8000,date:'2026-12-11',cat:'식비'}];
    $('t-stats').click()`);
  assert.equal(await evaluate(`location.hash==='#ledger/stats' && $('t-stats').getAttribute('aria-current')==='page'`),true);
  assert.equal(await evaluate(`document.querySelector('.stats-date').textContent`),'2026년 11월 21일 ~ 12월 20일');
  assert.equal(await evaluate(`document.querySelector('.stats-amount').textContent`),'83,000원');
  const groups=selector=>evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector+' .stats-group')}),el=>[el.querySelector('.stats-group-label span').textContent,el.querySelector('.stats-group-label b').textContent])`);
  assert.deepEqual(await groups('#statsPayments'),[['신용카드','53,000원'],['체크·현금','30,000원']]);
  assert.equal(await evaluate(`$('view').textContent.includes('구매처별 지출')`),false);
  assert.deepEqual(await groups('#statsCategories'),[['쇼핑','53,000원'],['식비','30,000원']]);
  assert.deepEqual(await groups('#statsWeeks'),[
    ['11월 21일','33,000원'],['11월 22~28일','5,000원'],['11월 29일~12월 5일','37,000원'],
    ['12월 6~12일','0원'],['12월 13~19일','0원'],['12월 20일','8,000원']
  ]);
  for(const width of [320,390,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<960});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Ledger statistics overflow at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'ledger-stats-'+width+'.png'),Buffer.from(shot.data,'base64'));
  }
  await evaluate(`document.querySelector('#statsPayments [data-payment="credit"] summary').click()`);
  await waitFor(()=>evaluate(`ledgerStatsOpen.has(document.querySelector('#statsPayments [data-payment="credit"]').dataset.statsKey)`),'card history expanded');
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#statsPayments [data-payment="credit"][open] .stats-tx'),el=>Number(el.dataset.txId))`),[20261220,20261201,20261124,20261121]);
  await evaluate(`document.querySelector('#statsPayments [data-payment="check"] summary').click()`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#statsPayments [data-payment="check"][open] .stats-tx'),el=>Number(el.dataset.txId))`),[1]);
  await evaluate(`Array.from(document.querySelectorAll('#statsWeeks summary')).find(el=>el.textContent.includes('11월 29일~12월 5일')).click()`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#statsWeeks details[open] .stats-tx'),el=>Number(el.dataset.txId))`),[1,20261201]);
  await evaluate(`document.querySelector('#statsCategories summary').click();document.querySelector('#statsCategories [data-tx-id="20261121"]').click()`);
  assert.deepEqual(await evaluate(`[editId,$('fAmt').value,$('fBack').value,$('fPurchasePlace').value]`),[20261121,'60,000','27,000','테스트 마트']);
  await evaluate(`window.history.back()`);
  await waitFor(()=>evaluate(`tab==='stats'&&!$('sheet').classList.contains('show')`),'back returns to statistics');
  await evaluate(`$('ledgerHeader').querySelector('.mnav button:last-child').click()`);
  assert.equal(await evaluate(`document.querySelector('.stats-amount').textContent`),'9,000원');
  assert.deepEqual((await groups('#statsWeeks'))[0],['12월 21~26일','9,000원']);
  await evaluate(`movePeriod(1)`);
  assert.ok(await evaluate(`$('view').textContent.includes('이번 기간에 지출 기록이 없어요')`));
  await evaluate(`go('home')`);
  assert.equal(await evaluate(`$('ledgerHeader').classList.contains('ledger-stats-header')`),false);
  await evaluate(`S.p=__cardBudgetState.p;S.cur=__cardBudgetState.cur;S.day=__cardBudgetState.day;S.cardDay=__cardBudgetState.cardDay;START_DAY=__cardBudgetState.startDay;window.Date=__cardBudgetState.Date;delete window.__cardBudgetState;save();render()`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  // Let the breakpoint change finish re-rendering before opening the review list.
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  console.log('Checking purchase fields and the review list for older records.');
  await evaluate(`window.__beforePurchaseReview=S.p;
    S.p=prepareLedgerData({...S,p:{[S.cur]:{start:null,fixed:[],tx:[
      {id:1,type:'out',date:today(),amt:5000,cat:'식비',memo:'마트(사과, 배)'},
      {id:2,type:'out',date:today(),amt:4000,cat:'식비',memo:'간식(커피)'},
      {id:3,type:'out',date:today(),amt:7000,cat:'식비',memo:'점심(회사 앞 식당)'},
      {id:4,type:'out',date:today(),amt:12000,cat:'쇼핑',pay:'credit',purchaseItem:'세탁 세제',purchasePlace:'테스트 상점',memo:'행사 상품'}
    ]}}}).p;render();document.querySelector('.purchase-review summary').click()`);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.purchase-review[open] .purchase-review-item'),el=>Number(el.dataset.txId))`),[2]);
  assert.deepEqual(await evaluate(`[findTx(3).t.purchaseItem,findTx(3).t.purchasePlace]`),['점심밥','회사 앞 식당']);
  await evaluate(`document.querySelector('.purchase-review-item').click()`);
  assert.deepEqual(await evaluate(`['fPurchaseItem','fPurchasePlace','fMemo'].map(id=>$(id).value)`),['','','간식(커피)']);
  await evaluate(`$('fPurchaseItem').value='커피';$('fPurchasePlace').value='테스트 카페';$('fMemo').value='점심';saveTx()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'purchase review saved');
  assert.equal(await evaluate(`document.querySelector('.purchase-review')===null`),true);
  await evaluate(`openSheet(1)`);
  assert.deepEqual(await evaluate(`['fPurchaseItem','fPurchasePlace','fMemo'].map(id=>$(id).value)`),['사과, 배','마트','']);
  assert.equal(await evaluate(`$('fOriginal').textContent.includes('마트(사과, 배)')`),true);
  const purchaseShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'ledger-purchase-mobile.png'),Buffer.from(purchaseShot.data,'base64'));
  await evaluate(`closeSheet()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'purchase review editor closed');
  console.log('Checking item and place autocomplete while preserving manually entered notes.');
  await evaluate(`openSheet();setType('out','식비');setPay('chk');
    $('fPurchaseItem').value='직접 입력한 품목';$('fMemo').value='직접 쓴 메모';$('fAmt').value='3200';
    $('fPurchasePlace').focus();$('fPurchasePlace').value='테스트 상';$('fPurchasePlace').dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#fPurchasePlaceSug button').click()`);
  const purchaseDraft=()=>evaluate(`[...['fPurchaseItem','fPurchasePlace','fMemo'].map(id=>$(id).value),fCat,fPay,calcAmt()]`);
  assert.deepEqual(await purchaseDraft(),['직접 입력한 품목','테스트 상점','직접 쓴 메모','식비','chk',3200]);
  await evaluate(`$('fPurchasePlace').value='다른 구매처';$('fAmt').value='';
    $('fPurchaseItem').focus();$('fPurchaseItem').value='세탁';$('fPurchaseItem').dispatchEvent(new Event('input',{bubbles:true}));
    for(const key of ['ArrowDown','Enter'])$('fPurchaseItem').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}))`);
  assert.deepEqual(await purchaseDraft(),['세탁 세제','테스트 상점','직접 쓴 메모','쇼핑','credit',12000]);
  await evaluate(`$('fAmt').value='3200';$('fMemo').value='';$('fPurchaseItem').dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#fPurchaseItemSug button').click()`);
  assert.equal(await evaluate(`$('fMemo').value`),'');
  assert.equal(await evaluate('calcAmt()'),3200);
  await evaluate(`$('fMemo').focus();$('fMemo').value='행사';$('fMemo').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('#sheet .sug button').length`),0);
  await evaluate(`closeSheet(true);S.p=__beforePurchaseReview;delete window.__beforePurchaseReview;save();render()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'autocomplete editor closed');
  await evaluate(`$('addRecord').click();$('fAmt').value='42000';$('fPurchaseItem').value='우유, 계란 등';$('fPurchasePlace').value='마트';$('fMemo').value='장보기';document.querySelector('#fFoodW input[value=chilled]').click();document.querySelector('#fFoodW input[value=pantry]').click();document.querySelector('#sheet .btn').click()`);
  assert.equal(await evaluate('pendingFoodTasks().length'),1);
  assert.deepEqual(await evaluate(`[cur().tx[0].purchaseItem,cur().tx[0].purchasePlace,cur().tx[0].memo]`),['우유, 계란 등','마트','장보기']);
  assert.equal(await evaluate('foodItems().length'),0);
  assert.equal(await evaluate('calc(S.cur).spent'),42000);
  console.log('Checking native Back for ledger records, planned expenses and fixed expenses.');
  const ledgerTxId=await evaluate('cur().tx[0].id');
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'purchase history settled');
  await evaluate(`openPlatform();openApp('ledger','list');selDay=today();render()`);
  const ledgerView=await evaluate('[activeApp,tab,S.cur,selDay]');
  for(const type of ['out','in','plan']){
    await evaluate(`openSheet();setType('${type}');$('fAmt').value='5000';window.history.back()`);
    await waitFor(()=>evaluate(`!$('sheet').classList.contains('show')`),'back closes '+type+' entry');
    assert.deepEqual(await evaluate('[activeApp,tab,S.cur,selDay]'),ledgerView);
    assert.equal(await evaluate('cur().tx.length'),1);
  }
  await evaluate(`openSheet(${ledgerTxId});$('fMemo').value='저장 전 가계부';$('fAmt').value='42,000 + 1,000';window.__ledgerBackPrompts=0;window.confirm=()=>{window.__ledgerBackPrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`__ledgerBackPrompts===1 && window.history.state?.appSheet?.kind==='transaction'`),'cancel ledger back');
  assert.equal(await evaluate(`$('sheet').classList.contains('show') && $('fMemo').value==='저장 전 가계부' && $('fAmt').value==='42,000 + 1,000'`),true);
  assert.equal(await evaluate('cur().tx[0].amt'),42000);
  await evaluate('openSharedSettings()');assert.equal(await evaluate('activeApp'),'ledger');
  await evaluate('window.confirm=()=>true;window.history.back()');
  await waitFor(()=>evaluate(`!$('sheet').classList.contains('show')`),'discard ledger edit');
  assert.deepEqual(await evaluate('[activeApp,tab,S.cur,selDay]'),ledgerView);
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'next back leaves ledger');
  for(const action of ['saveTx()','closeSheet()']){
    await evaluate(`openApp('ledger','list');openSheet(${ledgerTxId});${action}`);
    await waitFor(()=>evaluate('!sheetHistoryBackPending'),'ledger close history settled');
    await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after ledger '+action);
  }
  // Close and immediately reopen before the asynchronous native back event arrives.
  await evaluate(`openApp('ledger','list');openSheet(${ledgerTxId});closeSheet();openSheet(${ledgerTxId})`);
  await waitFor(()=>evaluate(`!sheetHistoryBackPending && window.history.state?.appSheet?.id===${ledgerTxId}`),'immediate ledger reopen');
  await evaluate('window.history.back()');await waitFor(()=>evaluate(`!$('sheet').classList.contains('show')`),'back after immediate reopen');
  assert.equal(await evaluate('activeApp'),'ledger');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'leave ledger after reopen');
  await evaluate(`openApp('ledger','set');openFx();$('xName').value='테스트 고정지출';$('xAmt').value='1000';$('xDay').value='5';window.__fixedBackPrompts=0;window.confirm=()=>{window.__fixedBackPrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`__fixedBackPrompts===1 && window.history.state?.appSheet?.kind==='fixed'`),'cancel fixed expense back');
  assert.equal(await evaluate(`$('fxSheet').classList.contains('show') && $('xName').value==='테스트 고정지출'`),true);
  await evaluate('window.confirm=()=>true;window.history.back()');
  await waitFor(()=>evaluate(`!$('fxSheet').classList.contains('show')`),'back closes fixed expense');
  assert.deepEqual(await evaluate('[activeApp,tab,cur().fixed.length]'),['ledger','set',0]);
  await evaluate(`openFx();$('xName').value='테스트 고정지출';$('xAmt').value='1000';$('xDay').value='5';saveFx()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'fixed save history settled');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after fixed save');
  await evaluate(`openApp('ledger','set');openFx(0);window.history.back()`);
  await waitFor(()=>evaluate(`!$('fxSheet').classList.contains('show')`),'back closes fixed editor');
  assert.deepEqual(await evaluate('[activeApp,tab]'),['ledger','set']);
  await evaluate('window.history.forward()');await waitFor(()=>evaluate(`$('fxSheet').classList.contains('show')`),'forward restores fixed editor');
  assert.equal(await evaluate(`$('xName').value`),'테스트 고정지출');
  await evaluate('delFixed()');await waitFor(()=>evaluate('!sheetHistoryBackPending'),'fixed deletion history settled');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after fixed delete');
  await evaluate(`openApp('ledger');openSheet();setType('plan');$('fAmt').value='8000';$('fMemo').value='테스트 예정';saveTx()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'plan save history settled');
  const planId=await evaluate('cur().plan[0].id');
  await evaluate(`confirmPlan(${planId});window.history.back()`);
  await waitFor(()=>evaluate(`!$('sheet').classList.contains('show')`),'back closes planned confirmation');
  assert.equal(await evaluate('cur().plan.length'),1);assert.equal(await evaluate('cur().tx.length'),1);
  await evaluate('window.history.forward()');await waitFor(()=>evaluate(`$('sheet').classList.contains('show')`),'forward restores planned confirmation');
  assert.equal(await evaluate('fromPlan'),planId);assert.equal(await evaluate(`$('sTitle').textContent`),'예정 지출 확정');
  await evaluate(`closeSheet();openSheet(${planId});delTx()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'plan deletion history settled');
  assert.equal(await evaluate('cur().plan.length'),0);
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after record delete');
  await evaluate(`openApp('ledger')`);
  await evaluate(`$('backToPlatform').click()`);
  assert.equal(await evaluate('document.querySelector("#platformPendingAlert").textContent.includes("1건")'),true);
  assert.ok(await evaluate('document.querySelector(".platform-alerts").getBoundingClientRect().bottom<=document.querySelector(".platform-apps").getBoundingClientRect().top'),'App alerts must appear above icons');
  const alertShot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,'platform-notification.png'),Buffer.from(alertShot.data,'base64'));
  await evaluate(`$('platformPendingAlert').click();document.querySelector('.food-task .food-actions .btn').click()`);
  assert.equal(await evaluate('getComputedStyle($("ledgerHeader")).display'),'none');
  assert.equal(await evaluate('getComputedStyle($("ledgerNav")).display'),'none');
  assert.equal(await evaluate('foodTaskId'),await evaluate('cur().tx[0].id'));
  await evaluate(`$('fdName').value='우유';$('fdExpiry').value=today();$('fdSave').click()`);
  assert.equal(await evaluate('foodItems().length'),1);
  assert.equal(await evaluate('pendingFoodTasks().length'),1);
  await evaluate(`document.querySelector('#foodSheet form button:last-child').click();document.querySelector('.food-task .food-actions .btn').click();$('fdName').value='계란';$('fdQty').value='10';$('fdUnit').value='개';$('fdSave').click();$('fdFinish').click()`);
  assert.equal(await evaluate('foodItems().length'),2);
  assert.equal(await evaluate('pendingFoodTasks().length'),0);
  assert.equal(await evaluate('cur().tx.length'),1);
  assert.equal(await evaluate('document.body.textContent.includes("개봉")'),false);
  assert.equal(await evaluate('document.querySelector(".food-grid").textContent.includes("마트")'),false);
  assert.equal(await evaluate('document.querySelector(".food-grid").textContent.includes("42,000")'),false);
  await evaluate(`document.querySelector('.food-grid .food-row-main').focus();document.querySelector('.food-grid .food-row-main').click()`);
  assert.equal(await evaluate(`$('foodSheet').classList.contains('show')`),true);
  assert.equal(await evaluate(`$('sheet').classList.contains('show')`),false);
  assert.equal(await evaluate(`$('fdTitle').textContent`),'식재료 수정');
  assert.equal(await evaluate(`$('fdName').value`),'우유');
  assert.equal(await evaluate(`$('fdExtra').open`),false);
  await evaluate(`document.querySelector('#fdExtra summary').click()`);
  assert.equal(await evaluate(`$('fdExtraInfo').textContent.includes('마트')`),true);
  assert.equal(await evaluate(`$('fdExtraInfo').textContent.includes('42,000원')`),true);
  assert.equal(await evaluate(`$('sheet').classList.contains('show')`),false);
  await evaluate(`$('fdStore').value='frozen';$('fdSave').click()`);
  assert.equal(await evaluate('foodItems().filter(f=>f.store===\'frozen\').length'),1);
  await evaluate(`openFoodSheet();$('fdName').value='양파';$('fdStore').value='pantry';$('fdExpiry').value=new Date(Date.parse(today()+'T00:00:00Z')-864e5).toISOString().slice(0,10);$('fdSave').click();openApp('fridge')`);
  assert.equal(await evaluate(`$('storage-frozen').textContent.includes('임박 1')`),true);
  assert.equal(await evaluate(`$('storage-chilled').textContent.includes('기한 미입력 1')`),true);
  assert.equal(await evaluate(`$('storage-pantry').textContent.includes('기한 지남 1')`),true);
  await evaluate('openPlatform()');
  assert.equal(await evaluate('$("platformSoonAlert").textContent.includes("2개 품목")'),true);
  await evaluate('$("platformSoonAlert").click()');assert.equal(await evaluate('foodView'),'soon');assert.equal(await evaluate('document.querySelectorAll(".food-grid article").length'),2);
  await evaluate('openApp("fridge")');
  for(const store of ['chilled','frozen','pantry']){
    await evaluate(`$('storage-${store}').click()`);
    assert.equal(await evaluate('foodStore'),store);
    assert.equal(await evaluate('document.querySelectorAll(".food-grid article").length'),1);
    assert.equal(await evaluate(`$('storage-${store}').getAttribute('aria-pressed')`),'true');
    assert.equal(await evaluate('document.querySelector(".storage-overview-heading").textContent.includes("총 3개 품목")'),true);
  }
  const eggId=await evaluate(`foodItems().find(f=>f.name==='계란').id`),milkId=await evaluate(`foodItems().find(f=>f.name==='우유').id`),onionId=await evaluate(`foodItems().find(f=>f.name==='양파').id`);
  // A phone Back uses the same native history transition as browser Back.
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'editor history settled');
  await evaluate(`openPlatform();openApp('fridge');setFoodStore('chilled');filterFoods('계란');document.querySelector('[data-food-id="${eggId}"] .food-row-main').click()`);
  await evaluate('window.history.back()');
  await waitFor(()=>evaluate(`!$('foodSheet').classList.contains('show')`),'back closes only ingredient editor');
  assert.deepEqual(await evaluate('[activeApp,foodStore,foodQuery,window.location.hash]'),['fridge','chilled','계란','#fridge/active']);
  await evaluate('window.history.forward()');
  await waitFor(()=>evaluate(`$('foodSheet').classList.contains('show')`),'forward reopens ingredient editor');
  assert.equal(await evaluate('foodEditId'),eggId);
  await evaluate(`$('fdName').value='저장 전 이름';window.__backPrompts=0;window.confirm=()=>{window.__backPrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`window.__backPrompts===1 && window.history.state?.appSheet && $('fdName').value==='저장 전 이름'`),'cancel back retains unsaved input');
  assert.equal(await evaluate(`$('foodSheet').classList.contains('show')`),true);
  await evaluate('window.confirm=()=>true;window.history.back()');
  await waitFor(()=>evaluate(`!$('foodSheet').classList.contains('show')`),'confirmed back discards edits');
  assert.equal(await evaluate(`S.foods['${eggId}'].name`),'계란');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'next back leaves fridge');
  await evaluate(`openApp('fridge');editFood('${eggId}');$('fdSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'save removes editor step');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after save leaves fridge directly');
  await evaluate(`openApp('fridge');editFood('${eggId}');closeFoodSheet()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'close removes editor step');
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'back after close leaves fridge directly');
  await evaluate(`openApp('fridge')`);
  await evaluate(`$('storage-chilled').click();document.querySelector('[data-food-id="${eggId}"] .food-quantity').click()`);
  assert.equal(await evaluate('foodEditId'),eggId);assert.equal(await evaluate(`$('sheet').classList.contains('show')`),false);
  assert.equal(await evaluate(`$('fdExtra').open`),false);
  await evaluate(`closeFoodSheet();document.querySelector('[data-food-id="${eggId}"] .food-expiry').click()`);
  assert.equal(await evaluate('foodEditId'),eggId);assert.equal(await evaluate(`$('sheet').classList.contains('show')`),false);
  await evaluate('closeFoodSheet()');
  await evaluate(`$('storage-chilled').click();$('use-${eggId}').click()`);
  assert.equal(await evaluate(`$('foodSheet').classList.contains('show')`),false);
  assert.equal(await evaluate(`$('sheet').classList.contains('show')`),false);
  assert.equal(await evaluate(`foodRemaining(S.foods['${eggId}'])`),9);
  assert.equal(await evaluate(`S.foods['${eggId}'].initialQuantity`),10);
  assert.equal(await evaluate(`$('storage-chilled').querySelector('.storage-count strong').textContent`),'1');
  await evaluate(`$('use-${eggId}').click();$('undoFoodUse').click()`);
  assert.equal(await evaluate(`foodRemaining(S.foods['${eggId}'])`),9);
  await evaluate(`$('storage-frozen').click();$('use-${milkId}').click()`);
  assert.equal(await evaluate(`foodRemaining(S.foods['${milkId}'])`),0);
  assert.equal(await evaluate(`S.foods['${milkId}'].status`),'consumed');
  assert.equal(await evaluate('document.querySelectorAll(".food-grid article").length'),0);
  assert.equal(await evaluate(`$('storage-frozen').querySelector('.storage-count strong').textContent`),'0');
  await evaluate(`$('undoFoodUse').click()`);
  assert.equal(await evaluate(`foodRemaining(S.foods['${milkId}'])`),1);
  await evaluate(`$('use-${milkId}').click();openApp('fridge','history')`);
  assert.equal(await evaluate('document.querySelector(".food-quantity strong").textContent'),'0개');
  await evaluate(`document.querySelector('.food-grid .food-restore').click();editFood('${onionId}');$('fdUnit').value='통';$('fdQty').value='2';$('fdSave').click();selectFoodStorage('pantry')`);
  assert.equal(await evaluate(`$('use-${onionId}').textContent.includes('1통 사용')`),true);
  await evaluate(`$('use-${onionId}').click()`);
  assert.equal(await evaluate(`foodRemaining(S.foods['${onionId}'])`),1);
  await evaluate('dismissFoodUse()');
  await evaluate(`openApp('fridge')`);
  for(const [width,height,name] of [[390,844,'mobile'],[360,800,'small-mobile'],[1280,900,'desktop']]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
    await delay(100);
    assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),`Page overflow at ${width}px`);
    assert.ok(await evaluate(`$('storage-pantry').getBoundingClientRect().left > $('storage-frozen').getBoundingClientRect().right`),`Pantry must remain to the right at ${width}px`);
    assert.ok(await evaluate(`['#storage-frozen','#storage-chilled','#storage-pantry .pantry-label'].every(selector=>{const el=document.querySelector(selector);return el.scrollWidth<=el.clientWidth})`),`Storage text overflow at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));
    fs.writeFileSync(path.join(out,'fridge-overview-'+name+'.png'),Buffer.from(shot.data,'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:1,mobile:true});
  await evaluate(`selectFoodStorage('chilled');$('foodList').scrollIntoView({block:'start',behavior:'instant'})`);
  assert.ok(await evaluate(`document.querySelector('.food-quantity').scrollWidth <= document.querySelector('.food-quantity').clientWidth`),'Quantity control overflow');
  const quantityShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'remaining-stock-mobile.png'),Buffer.from(quantityShot.data,'base64'));
  await evaluate(`document.querySelector('.food-heading .btn').click()`);
  await evaluate(`$('fdBought').value='2026-01-31';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}))`);
  for(const [preset,expected] of [['1d','2026-02-01'],['1w','2026-02-07'],['1m','2026-02-28'],['3m','2026-04-30'],['6m','2026-07-31']]){
    await evaluate(`resetFoodExpiry();document.querySelector('[data-preset="${preset}"]').click()`);
    assert.equal(await evaluate(`$('fdExpiry').value`),expected);
    assert.equal(await evaluate(`document.querySelector('[data-preset="${preset}"]').dataset.count`),'1');
    assert.equal(await evaluate('foodItems().length'),3);
  }
  await evaluate(`resetFoodExpiry();$('fdBought').value='2024-01-31';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset="1m"]').click()`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2024-02-29');
  await evaluate(`document.querySelector('[data-preset="1m"]').click()`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2024-03-29');
  await evaluate(`resetFoodExpiry();$('fdBought').value='2026-11-13';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset="1d"]').click();document.querySelector('[data-preset="1d"]').click()`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2026-11-15');
  assert.equal(await evaluate(`document.querySelector('[data-preset="1d"]').dataset.count`),'2');
  await evaluate(`document.querySelector('[data-preset="1w"]').click();$('fdBought').value='2026-11-20';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2026-11-29');
  await evaluate(`$('fdExpiry').value='2024-03-15';$('fdExpiry').dispatchEvent(new Event('input',{bubbles:true}));$('fdBought').value='2024-03-01';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2024-03-15');
  assert.equal(await evaluate(`document.querySelectorAll('#fdExpiryPresets .on').length`),0);
  await evaluate(`document.querySelector('[data-preset="1d"]').click()`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2024-03-16');
  await evaluate(`closeFoodSheet(true);editFood('${eggId}');resetFoodExpiry();$('fdBought').value='2024-03-01';$('fdBought').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset="3m"]').click();document.querySelector('[data-preset="3m"]').click();$('fdSave').click();editFood('${eggId}')`);
  assert.equal(await evaluate(`$('fdExpiry').value`),'2024-09-01');
  assert.equal(await evaluate(`document.querySelector('[data-preset="3m"]').dataset.count`),'2');
  assert.equal(await evaluate('document.getElementById("fdOpened")===null'),true);
  assert.equal(await evaluate('document.body.textContent.includes("개봉")'),false);
  assert.ok(await evaluate(`document.querySelector('#foodSheet .panel').scrollWidth <= document.querySelector('#foodSheet .panel').clientWidth`),'Product form horizontal overflow');
  assert.ok(await evaluate(`[...document.querySelectorAll('#fdExpiryPresets button')].every(b=>b.scrollWidth<=b.clientWidth)`),'Expiry shortcut text overflow');
  const formShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'product-form.png'),Buffer.from(formShot.data,'base64'));
  await evaluate('closeFoodSheet()');
  await waitFor(()=>evaluate('navigator.serviceWorker.controller!==null'),'service worker control');
  await evaluate('openPlatform();openSharedSettings()');
  assert.equal(await evaluate('!!document.getElementById("imp")'),true);
  assert.equal(await evaluate('document.getElementById("sStart")===null'),true);
  await evaluate('window.history.back()');await waitFor(()=>evaluate('activeApp==="platform"'),'browser back to platform');
  await evaluate('window.history.forward()');await waitFor(()=>evaluate('activeApp==="settings"'),'browser forward to settings');
  console.log('Checking imported document recipes, review markers, servings and multiple sources.');
  await evaluate(`openApp('recipes')`);assert.equal(await evaluate('recipeItems().length'),29);
  assert.equal(await evaluate(`recipeItems().filter(item=>item.category==='칵테일').length`),22);
  await send('Page.reload');await waitFor(ready,'document collection persists after reload');assert.equal(await evaluate('recipeItems().length'),29);
  await evaluate('window.__alerts=[];window.alert=m=>__alerts.push(m);window.confirm=()=>true');
  await evaluate(`openApp('recipes','doc_20261116_02')`);assert.equal(await evaluate(`document.querySelectorAll('.recipe-source-link').length`),3);
  assert.equal(await evaluate(`document.querySelector('.recipe-facts').textContent.includes('30분 이내')`),true);
  assert.equal(await evaluate(`!!document.querySelector('.recipe-review-notice')`),true);
  for(const [width,height,name] of [[360,800,'mobile'],[1280,900,'desktop']]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Document recipe detail overflow at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'document-recipe-'+name+'.png'),Buffer.from(shot.data,'base64'));
  }
  await evaluate(`openRecipeSheet('doc_20261116_02');$('rcReviewNeeded').checked=false;$('rcSave').click()`);await waitFor(()=>evaluate('!sheetHistoryBackPending'),'review resolved');
  await evaluate(`openApp('recipes');$('recipeReviewOnly').click()`);assert.equal(await evaluate('recipeResults().length'),28);
  await evaluate(`recipeReviewOnly=false;openRecipeSheet('doc_20261116_29');deleteRecipe()`);await waitFor(()=>evaluate('!sheetHistoryBackPending'),'document recipe deleted');
  await send('Page.reload');await waitFor(ready,'deleted document recipe stays deleted');assert.equal(await evaluate('recipeItems().length'),28);
  await evaluate('window.__alerts=[];window.alert=m=>__alerts.push(m);window.confirm=()=>true');
  assert.equal(await evaluate('S.recipes.doc_20261116_29===undefined'),true);
  // Keep the following app regression flows synthetic and isolated from bundled records.
  await evaluate(`S.recipes={};save();openPlatform()`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  console.log('Checking recipes with pasted text, photos, favorites, native Back and shared backup.');
  await evaluate(`openPlatform();$('t-recipes').click();$('addRecord').click();$('rc-title').value='김치볶음밥';$('rc-source').value='테스트 요리 노트';$('rc-url').value='https://example.com/recipe';$('rc-tags').value='한식, 간단 요리';$('rc-original').value='김치볶음밥\\n[재료]\\n김치 100g\\n밥 1공기\\n[만드는 법]\\n1. 김치를 볶아요.\\n2. 밥을 넣어요.';splitRecipeText()`);
  assert.equal(await evaluate(`$('rc-ingredients').value`),'김치 100g\n밥 1공기');
  await evaluate(`$('rc-category').value='한식'`);
  assert.equal(await evaluate(`!!document.querySelector('#rcCategoryOptions option[value="칵테일"]')`),true);
  await evaluate(`(async()=>{const canvas=document.createElement('canvas');canvas.width=900;canvas.height=600;const ctx=canvas.getContext('2d');ctx.fillStyle='#f1e2cb';ctx.fillRect(0,0,900,600);ctx.fillStyle='#3b624b';ctx.font='48px sans-serif';ctx.fillText('Recipe photo',80,140);ctx.font='30px sans-serif';ctx.fillText('Synthetic test image',80,220);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const transfer=new DataTransfer();transfer.items.add(new File([blob],'test-recipe.png',{type:'image/png'}));$('rcImages').files=transfer.files;await addRecipeImages($('rcImages'))})()`);
  assert.equal(await evaluate('recipeDraftImages.length'),1);
  assert.equal(await evaluate(`document.querySelector('#rcImagePreview img').complete`),true);
  await evaluate(`$('rcSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending && activeApp==="recipes" && recipeItems().length===1'),'recipe save');
  const recipeId=await evaluate('recipeItems()[0].id');
  assert.equal(await evaluate('currentAppRoute.section'),recipeId);
  assert.equal(await evaluate(`document.querySelector('.recipe-category').textContent`),'한식');
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-steps li').length`),2);
  assert.equal(await evaluate(`document.querySelector('.recipe-source-link').getAttribute('rel')`),'noopener noreferrer');
  await evaluate(`document.querySelector('.recipe-star').click();openApp('recipes','favorites')`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),1);
  await evaluate(`$('recipeCategory').value='category:칵테일';$('recipeCategory').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),0);
  await evaluate(`$('recipeCategory').value='category:한식';$('recipeCategory').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),1);
  await evaluate(`$('recipeCategory').value='';$('recipeCategory').dispatchEvent(new Event('change',{bubbles:true}))`);
  await evaluate(`$('recipeSearch').value='없는 재료';$('recipeSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),0);
  assert.equal(await evaluate(`document.activeElement===$('recipeSearch') || $('recipeSearch').value==='없는 재료'`),true);
  await evaluate(`$('recipeSearch').value='김치';$('recipeSearch').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.recipe-card-open').click();openRecipeSheet('${recipeId}');$('rc-notes').value='저장 전 메모';window.__recipePrompts=0;window.confirm=()=>{__recipePrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`__recipePrompts===1 && window.history.state?.appSheet?.kind==='recipe'`),'cancel recipe back');
  assert.equal(await evaluate(`$('recipeSheet').classList.contains('show') && $('rc-notes').value==='저장 전 메모'`),true);
  await evaluate('openPlatform()');assert.equal(await evaluate('activeApp'),'recipes');
  await evaluate('window.confirm=()=>true;window.history.back()');
  await waitFor(()=>evaluate(`!$('recipeSheet').classList.contains('show')`),'discard recipe changes');
  assert.equal(await evaluate(`S.recipes['${recipeId}'].notes`),'');
  await evaluate(`openRecipeSheet('${recipeId}');$('rc-notes').value='다음엔 김치를 조금 더';$('rcSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'recipe edit saved');
  assert.equal(await evaluate(`S.recipes['${recipeId}'].category`),'한식');
  for(const [width,height,name] of [[360,800,'small-mobile'],[390,844,'mobile'],[1280,900,'desktop']]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
    await evaluate(`openApp('recipes','${recipeId}')`);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Recipe detail overflow at ${width}px`);
    const detailShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'recipe-detail-'+name+'.png'),Buffer.from(detailShot.data,'base64'));
    await evaluate(`recipeQuery='';openApp('recipes')`);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Recipe list overflow at ${width}px`);
    assert.equal(await evaluate(`(()=>{const r=$('addRecord').getBoundingClientRect();return $('addRecord').contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()`),true,`Recipe add button must remain above cards at ${width}px`);
    const listShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'recipes-'+name+'.png'),Buffer.from(listShot.data,'base64'));
    await evaluate(`openRecipeSheet('${recipeId}')`);
    assert.equal(await evaluate(`$('rc-category').value`),'한식');
    assert.ok(await evaluate(`document.querySelector('#recipeSheet .panel').scrollWidth<=document.querySelector('#recipeSheet .panel').clientWidth`),`Recipe form overflow at ${width}px`);
    const editShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'recipe-form-'+name+'.png'),Buffer.from(editShot.data,'base64'));
    await evaluate('closeRecipeSheet()');await waitFor(()=>evaluate('!sheetHistoryBackPending'),'recipe editor close');
  }
  console.log('Checking task calendar, undated notes, completion, native Back and layouts.');
  await evaluate(`openPlatform();$('t-tasks').click()`);
  assert.equal(await evaluate('activeApp'),'tasks');
  for(const id of ['ledgerNav','fridgeNav','recipeNav'])assert.equal(await evaluate(`getComputedStyle($('${id}')).display`),'none');
  await evaluate(`$('tk-inbox').click();$('addRecord').click();$('tkTitle').value='평소 할 일';$('tkNotes').value='분리수거 준비물 메모';$('tkImportant').click();$('tkSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'undated task saved');
  const noteId=await evaluate('taskItems().at(-1).id');
  assert.equal(await evaluate('currentAppRoute.section'),'inbox');assert.equal(await evaluate(`S.tasks['${noteId}'].date`),'');
  await evaluate(`$('tk-calendar').click();openTaskSheet(null,today());$('tkTitle').value='오늘 약속';$('tkTime').value='14:30';$('tkNotes').value='미리 준비하기';$('tkSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'timed event saved');
  const eventId=await evaluate('taskItems().at(-1).id');
  assert.equal(await evaluate(`document.querySelector('.task-day.selected small').textContent`),'1건');
  await evaluate(`document.querySelector('[data-task-id="${eventId}"] .task-copy').click();$('tkNotes').value='저장하지 않은 메모';window.__taskPrompts=0;window.confirm=()=>{window.__taskPrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`__taskPrompts===1 && !!window.history.state?.appSheet`),'task Back cancel preserves draft');
  assert.equal(await evaluate(`$('tkNotes').value`),'저장하지 않은 메모');
  await evaluate(`window.confirm=()=>true;window.history.back()`);
  await waitFor(()=>evaluate(`!$('taskSheet').classList.contains('show')`),'task Back closes editor');
  assert.equal(await evaluate(`S.tasks['${eventId}'].notes`),'미리 준비하기');
  await evaluate(`openPlatform()`);assert.equal(await evaluate(`$('platformTaskAlert').textContent.includes('오늘 할 일·일정 1건')`),true);
  await evaluate(`$('platformTaskAlert').click();document.querySelector('[data-task-id="${eventId}"] .task-check').click();$('tk-done').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('.task-done').length`),1);
  await evaluate(`document.querySelector('[data-task-id="${eventId}"] .task-check').click();$('tk-inbox').click();$('taskSearch').value='분리수거';$('taskSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.task-row').length`),1);
  await evaluate(`searchTasks('없는 내용')`);assert.equal(await evaluate(`document.querySelectorAll('.task-row').length`),0);
  await evaluate(`searchTasks('');openTaskSheet(null,'2020-01-01');$('tkTitle').value='지난 일';saveTask()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'overdue task saved');
  const pastId=await evaluate('taskItems().at(-1).id');
  await evaluate(`openApp('tasks','today')`);assert.equal(await evaluate(`document.querySelectorAll('.task-late').length`),1);
  await evaluate(`openTaskSheet('${pastId}');deleteTask()`);await waitFor(()=>evaluate('!sheetHistoryBackPending'),'task deleted');
  console.log('Checking the today page mini calendar and upcoming date navigation.');
  const upcomingDate=await evaluate(`new Date(Date.parse(today()+'T12:00:00Z')+3*864e5).toISOString().slice(0,10)`);
  await evaluate(`openTaskSheet(null,'${upcomingDate}');$('tkTitle').value='미리 준비할 약속';saveTask()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'upcoming event saved');
  const upcomingId=await evaluate('taskItems().at(-1).id');
  await evaluate(`openPlatform()`);
  assert.equal(await evaluate(`$('platformUpcomingTaskAlert').textContent.includes('3일 이내 예정 일정 1건')&&$('platformUpcomingTaskAlert').textContent.includes('미리 준비할 약속')`),true);
  const upcomingShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'platform-upcoming-tasks.png'),Buffer.from(upcomingShot.data,'base64'));
  await evaluate(`taskQuery='없는 검색';$('platformUpcomingTaskAlert').click()`);
  assert.equal(await evaluate(`currentAppRoute.section==='today'&&taskQuery===''`),true);
  assert.equal(await evaluate(`document.querySelector('.task-outlook').textContent.includes('미리 준비할 약속')`),true);
  await evaluate(`toggleTask('${upcomingId}');openPlatform()`);
  assert.equal(await evaluate(`$('platformUpcomingTaskAlert')===null`),true);
  await evaluate(`toggleTask('${upcomingId}')`);
  await evaluate(`openApp('tasks','today');resetTaskOverviewMonth()`);
  assert.equal(await evaluate(`document.querySelector('.task-today-primary .task-group h2').textContent.startsWith('오늘의 일정·할 일')`),true);
  assert.equal(await evaluate(`document.querySelector('.task-mini-calendar .is-today small').textContent`),'1건');
  await evaluate(`document.querySelector('.task-mini-calendar .task-month button:last-child').click()`);
  assert.equal(await evaluate('currentAppRoute.section'),'today');
  assert.equal(await evaluate(`taskOverviewMonth!==today().slice(0,7)`),true);
  await evaluate(`document.querySelector('.task-mini-calendar .task-today-button').click()`);
  assert.equal(await evaluate(`document.querySelector('.task-mini-calendar .is-today')!==null`),true);
  // The upcoming date may fall in the next month, so show its month before clicking.
  await evaluate(`taskOverviewMonth='${upcomingDate.slice(0,7)}';render();document.querySelector('.task-mini-calendar [data-date="${upcomingDate}"]').click()`);
  assert.equal(await evaluate('currentAppRoute.section'),'calendar');assert.equal(await evaluate('taskDay'),upcomingDate);
  assert.equal(await evaluate(`document.querySelector('.task-row strong').textContent`),'미리 준비할 약속');
  await evaluate(`window.history.back()`);await waitFor(()=>evaluate(`currentAppRoute.section==='today'`),'back restores today with mini calendar');
  await evaluate(`resetTaskOverviewMonth();document.querySelector('.task-today-primary [data-task-id="${eventId}"] .task-check').click()`);
  assert.equal(await evaluate(`document.querySelector('.task-mini-calendar .is-today').querySelector('small.all-done').textContent`),'✓1건');
  await evaluate(`toggleTask('${eventId}')`);
  for(const [width,height,name] of [[360,800,'small-mobile'],[390,844,'mobile'],[1280,900,'desktop']]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
    await evaluate(`openApp('tasks','today')`);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Today mini calendar overflow at ${width}px`);
    const todayShot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'tasks-today-'+name+'.png'),Buffer.from(todayShot.data,'base64'));
    const placement=await evaluate(`(()=>{const mini=document.querySelector('.task-mini-calendar').getBoundingClientRect(),list=document.querySelector('.task-today-primary .task-group').getBoundingClientRect();return {top:mini.top,left:mini.left,height:mini.height,listBottom:list.bottom,listRight:list.right,children:[...document.querySelector('.task-mini-calendar').children].map(el=>[el.className,el.getBoundingClientRect().height]),dayHeight:document.querySelector('.task-mini-calendar .task-day').getBoundingClientRect().height}})()`);
    assert.ok((width<960?placement.top>=placement.listBottom:placement.left>=placement.listRight)&&placement.height<360,`Today and compact calendar placement at ${width}px: ${JSON.stringify(placement)}`);
    await evaluate(`taskGoToday();openApp('tasks','calendar')`);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),`Task calendar overflow at ${width}px`);
    assert.equal(await evaluate(`(()=>{const r=$('addRecord').getBoundingClientRect();return $('addRecord').contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()`),true,`Task add button at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'tasks-calendar-'+name+'.png'),Buffer.from(shot.data,'base64'));
    await evaluate(`openApp('tasks','inbox');document.querySelector('.task-copy').click()`);
    assert.equal(await evaluate(`$('tkImportant').checked`),true);
    assert.ok(await evaluate(`document.querySelector('#taskSheet .panel').scrollWidth<=document.querySelector('#taskSheet .panel').clientWidth`),`Task form overflow at ${width}px`);
    const form=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'tasks-form-'+name+'.png'),Buffer.from(form.data,'base64'));
    await evaluate('closeTaskSheet()');await waitFor(()=>evaluate('!sheetHistoryBackPending'),'task editor close');
  }
  console.log('Checking inclusive date ranges, ongoing work, completion and range editing.');
  const rangeStart=await evaluate(`new Date(Date.parse(today()+'T12:00:00Z')-864e5).toISOString().slice(0,10)`),rangeEnd=await evaluate(`new Date(Date.parse(today()+'T12:00:00Z')+864e5).toISOString().slice(0,10)`);
  await evaluate(`openTaskSheet();$('tkTitle').value='이틀 이상 이어지는 일정';$('tkDate').value='${rangeStart}';$('tkDate').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`!$('tkEndDate').disabled&&$('tkEndDate').min==='${rangeStart}'`),true);
  await evaluate(`$('tkEndDate').value='${rangeEnd}';$('tkSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'range saved');
  const rangeId=await evaluate('taskItems().at(-1).id');
  for(const date of [rangeStart,await evaluate('today()'),rangeEnd]){
    await evaluate(`taskMonth='${date.slice(0,7)}';selectTaskDay('${date}')`);
    assert.equal(await evaluate(`document.querySelector('[data-task-id="${rangeId}"]')!==null`),true);
    assert.equal(await evaluate(`document.querySelector('.task-calendar [data-date="${date}"]').classList.contains('has-tasks')`),true);
  }
  await evaluate(`openApp('tasks','today')`);
  assert.equal(await evaluate(`document.querySelector('.task-today-primary .task-group:first-child [data-task-id="${rangeId}"] .task-meta').textContent.includes('진행 중')`),true);
  assert.equal(await evaluate(`document.querySelector('[data-task-id="${rangeId}"] .task-meta').classList.contains('task-late')`),false);
  await evaluate(`openTaskSheet('${rangeId}');$('tkEndDate').value='0100-01-01';saveTask()`);
  assert.equal(await evaluate(`$('tkEndDate').checkValidity()`),false);
  assert.equal(await evaluate(`S.tasks['${rangeId}'].endDate`),rangeEnd);
  assert.equal(await evaluate(`$('tkNotice').textContent.includes('종료일')`),true);
  await evaluate(`$('tkEndDate').value='9999-12-31';window.__rangePrompts=0;window.confirm=()=>{window.__rangePrompts++;return false};window.history.back()`);
  await waitFor(()=>evaluate(`__rangePrompts===1&&!!window.history.state?.appSheet`),'end date draft protected on Back');
  assert.equal(await evaluate(`$('tkEndDate').value`),'9999-12-31');
  await evaluate(`window.confirm=()=>true;window.history.back()`);await waitFor(()=>evaluate(`!$('taskSheet').classList.contains('show')`),'range editor discarded');
  for(const width of [360,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<960});
    await evaluate(`openTaskSheet('${rangeId}')`);assert.equal(await evaluate(`$('tkEndDate').value`),rangeEnd);
    assert.ok(await evaluate(`document.querySelector('#taskSheet .panel').scrollWidth<=document.querySelector('#taskSheet .panel').clientWidth`),`Range form overflow at ${width}px`);
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'tasks-range-form-'+width+'.png'),Buffer.from(shot.data,'base64'));
    await evaluate(`closeTaskSheet()`);await waitFor(()=>evaluate('!sheetHistoryBackPending'),'range form closed');
  }
  await evaluate(`toggleTask('${rangeId}');taskMonth='${rangeStart.slice(0,7)}';taskDay='${rangeStart}';openApp('tasks','calendar')`);
  assert.equal(await evaluate(`document.querySelector('.task-day.selected').querySelector('small.all-done').textContent`),'✓1건');
  assert.equal(await evaluate(`document.querySelector('[data-task-id="${rangeId}"]').classList.contains('task-done')`),true);
  await evaluate(`toggleTask('${rangeId}')`);assert.equal(await evaluate(`document.querySelector('.task-day.selected').classList.contains('has-tasks')`),true);
  // Capture the real export Blob, then import it through a synthetic file input.
  await evaluate(`openSharedSettings();window.__recipeBackup=null;window.__originalCreateURL=URL.createObjectURL;window.__originalAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};URL.createObjectURL=blob=>{window.__recipeBackup=blob;return __originalCreateURL(blob)};try{exportData()}finally{URL.createObjectURL=__originalCreateURL;HTMLAnchorElement.prototype.click=__originalAnchorClick}`);
  assert.equal(await evaluate(`__recipeBackup.text().then(text=>JSON.parse(text).recipes['${recipeId}'].images.length)`),1);
  assert.equal(await evaluate(`__recipeBackup.text().then(text=>JSON.parse(text).tasks['${noteId}'].notes)`),'분리수거 준비물 메모');
  assert.equal(await evaluate(`__recipeBackup.text().then(text=>JSON.parse(text).appOrder[0])`),'tasks');
  assert.equal(await evaluate(`__recipeBackup.text().then(text=>JSON.parse(text).tasks['${rangeId}'].endDate)`),rangeEnd);
  await evaluate(`(async()=>{const transfer=new DataTransfer();transfer.items.add(new File([await __recipeBackup.text()],'synthetic-backup.json',{type:'application/json'}));S.recipes={};S.tasks={};$('imp').files=transfer.files;importData($('imp'))})()`);
  await waitFor(()=>evaluate(`recipeItems().length===1 && activeApp==='platform'`),'recipe backup import');
  assert.equal(await evaluate(`S.recipes['${recipeId}'].notes`),'다음엔 김치를 조금 더');
  assert.equal(await evaluate(`S.recipes['${recipeId}'].category`),'한식');
  assert.equal(await evaluate(`S.tasks['${eventId}'].time`),'14:30');
  assert.equal(await evaluate(`S.tasks['${rangeId}'].endDate`),rangeEnd);
  await evaluate(`openApp('recipes');openRecipeSheet();$('rc-title').value='삭제할 임시 레시피';saveRecipe()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'temporary recipe saved');
  const deletedRecipe=await evaluate('recipeItems().at(-1).id');
  await evaluate(`openRecipeSheet('${deletedRecipe}');$('rcDelete').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'temporary recipe deleted');assert.equal(await evaluate('recipeItems().length'),1);
  console.log('Checking custom recipe categories and uncategorized records.');
  await evaluate(`openRecipeSheet();$('rc-title').value='나만의 조합';$('rc-category').value='실험실 & 음료';saveRecipe()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'custom recipe category saved');
  const customRecipeId=await evaluate('currentAppRoute.section');
  await evaluate(`openApp('recipes');$('recipeCategory').value='category:실험실 & 음료';$('recipeCategory').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),1);
  assert.equal(await evaluate(`document.querySelector('.recipe-card strong').textContent`),'나만의 조합');
  await evaluate(`openRecipeSheet('${customRecipeId}');$('rc-category').value='';$('rcSave').click()`);
  await waitFor(()=>evaluate('!sheetHistoryBackPending'),'recipe category cleared');
  await evaluate(`openApp('recipes')`);
  assert.equal(await evaluate(`$('recipeCategory').value`),'category:실험실 & 음료');
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),0);
  await evaluate(`$('recipeCategory').value='uncategorized';$('recipeCategory').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-card').length`),1);
  assert.equal(await evaluate(`document.querySelector('.recipe-category').textContent`),'미분류');
  await evaluate(`openRecipeSheet('${customRecipeId}');deleteRecipe()`);await waitFor(()=>evaluate('!sheetHistoryBackPending'),'custom category recipe deleted');
  await evaluate(`recipeCategory='';render()`);
  await evaluate('openPlatform()');
  assert.equal(await evaluate(`caches.keys().then(async keys=>{const c=await caches.open(keys.find(k=>k.startsWith('gagyebu-platform-')));return !!(await c.match('./tasks.js'))&&!!(await c.match('./tasks.css'))})`),true);
  assert.equal(await evaluate(`caches.keys().then(async keys=>{const c=await caches.open(keys.find(k=>k.startsWith('gagyebu-platform-')));return !!(await c.match('./fridge.js'))&&!!(await c.match('./platform.css'))&&!!(await c.match('./platform.js'))&&!!(await c.match('./recipes.js'))&&!!(await c.match('./recipes.css'))})`),true);
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await send('Page.reload');await waitFor(ready,'offline reload');
  assert.equal(await evaluate('activeApp'),'platform');
  assert.equal(await evaluate(`document.querySelector('.app-launch').id`),'t-tasks');
  await evaluate(`openApp('ledger','stats')`);
  await send('Page.reload');await waitFor(ready,'offline statistics reload');
  assert.deepEqual(await evaluate(`[tab,location.hash,document.querySelector('.stats-amount').textContent]`),['stats','#ledger/stats','42,000원']);
  await evaluate(`openPlatform()`);
  await evaluate(`$('t-tasks').click();$('tk-inbox').click()`);
  assert.equal(await evaluate(`document.querySelector('.task-copy strong').textContent.includes('평소 할 일')`),true);
  await evaluate(`$('tk-today').click()`);assert.equal(await evaluate(`document.querySelector('.task-today-primary .task-group:first-child [data-task-id="${rangeId}"]')!==null`),true);
  assert.equal(await evaluate(`S.tasks['${eventId}'].time`),'14:30');
  await evaluate(`openPlatform()`);
  await evaluate(`$('t-recipes').click();document.querySelector('.recipe-card-open').click()`);
  assert.equal(await evaluate(`S.recipes['${recipeId}'].images.length`),1);
  assert.equal(await evaluate(`S.recipes['${recipeId}'].favorite`),true);
  assert.equal(await evaluate(`document.querySelector('.recipe-category').textContent`),'한식');
  await waitFor(()=>evaluate(`document.querySelector('.recipe-photos img').complete && document.querySelector('.recipe-photos img').naturalWidth>0`),'offline recipe photo');
  assert.equal(await evaluate(`document.querySelectorAll('.recipe-steps li').length`),2);
  await evaluate('openPlatform()');
  await evaluate(`$('t-fridge').click()`);
  assert.equal(await evaluate('foodItems().length'),3);
  assert.equal(await evaluate('document.querySelectorAll(".food-grid article").length'),3);
  assert.equal(await evaluate(`foodRemaining(S.foods['${eggId}'])`),9);
  assert.equal(await evaluate(`S.foods['${eggId}'].initialQuantity`),10);
  assert.equal(await evaluate(`S.foods['${eggId}'].bestBefore`),'2024-09-01');
  assert.deepEqual(await evaluate(`S.foods['${eggId}'].expirySteps`),['3m','3m']);
  assert.equal(await evaluate(`foodRemaining(S.foods['${milkId}'])`),1);
  assert.equal(await evaluate(`$('storage-pantry').textContent.includes('기한 지남 1')`),true);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.food-grid')).display`),'grid');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: ledger, fridge and recipes regression checks; tasks with calendar, undated notes, timed events, importance, search, completion/undo, save/edit/delete, native Back, mobile/desktop layouts, shared backup and offline persistence.');
  console.log('Screenshots: .qa-preview/platform-mobile.png, .qa-preview/platform-desktop.png, .qa-preview/mobile.png');
  await send('Browser.close',{},false).catch(()=>{});
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
  socket?.close();
  if(browser&&browser.exitCode===null)browser.kill();
  await new Promise(resolve=>server.close(resolve));
  if(profile){
    // 이 테스트가 tmp 안에 만든 전용 프로필만 정리한다.
    const target=path.resolve(profile),tmp=path.resolve(os.tmpdir())+path.sep;
    if(target.startsWith(tmp)&&path.basename(target).startsWith('gagyebu-fridge-qa-')){
      for(let n=0;n<10;n++){try{fs.rmSync(target,{recursive:true,force:true});break}catch{await delay(100)}}
    }
  }
});
