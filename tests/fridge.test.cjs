const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const core=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(Boolean).join('\n');
const sharedData=fs.readFileSync(path.join(root,'shared-data.js'),'utf8');
const platform=fs.readFileSync(path.join(root,'platform.js'),'utf8');
const recipes=fs.readFileSync(path.join(root,'recipes.js'),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
function app(initial,includeCollection=false,life=null){
  const elements=new Map(),memory=new Map(),alerts=[];
  const element=id=>{
    if(!elements.has(id)){
      const classes=new Set();
      elements.set(id,{value:'',textContent:'',innerHTML:'',checked:false,hidden:false,style:{},dataset:{},files:[],classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle(x,on){on??=!classes.has(x);on?classes.add(x):classes.delete(x)}},setAttribute(){},focus(){},setSelectionRange(){},querySelector(){return element('fabt')}});
    }
    return elements.get(id);
  };
  if(initial)memory.set('my-gagyebu-v2',JSON.stringify(initial));
  const listeners=new Map(),location={hash:'',get href(){return this.hash}},entries=[{hash:'',state:null}];let position=0;
  const history={
    get state(){return entries[position].state},get length(){return entries.length},
    pushState(state,_title,hash){entries.splice(position+1);entries.push({hash,state});position++;location.hash=hash},
    replaceState(state,_title,hash){entries[position]={hash,state};location.hash=hash},
    go(delta){const next=position+delta;if(next<0||next>=entries.length)return;position=next;location.hash=entries[position].hash;for(const listener of listeners.get('popstate')||[])listener({state:this.state})},
    back(){this.go(-1)},forward(){this.go(1)}
  };
  const context=vm.createContext({console,Date,crypto:webcrypto,Blob,URL,setTimeout(){},clearTimeout(){},alert:m=>alerts.push(m),confirm:()=>true,navigator:{},localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},document:{body:element('body'),getElementById:element,addEventListener(){},querySelectorAll:()=>[]},window:{location,history,matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener(type,listener){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(listener)}}});
  if(life)context.AbortController=AbortController;
  if(includeCollection)vm.runInContext(fs.readFileSync(path.join(root,'recipe-collection.js'),'utf8'),context,{filename:'recipe-collection.js'});
  vm.runInContext(fs.readFileSync(path.join(root,'holidays.js'),'utf8'),context,{filename:'holidays.js'});
  vm.runInContext(fs.readFileSync(path.join(root,'tasks.js'),'utf8'),context,{filename:'tasks.js'});
  vm.runInContext(recipes,context,{filename:'recipes.js'});
  vm.runInContext(fs.readFileSync(path.join(root,'recovery.js'),'utf8'),context,{filename:'recovery.js'});
  vm.runInContext(fs.readFileSync(path.join(root,'drive.js'),'utf8'),context,{filename:'drive.js'});
  vm.runInContext(fs.readFileSync(path.join(root,'shopping.js'),'utf8'),context,{filename:'shopping.js'});
  vm.runInContext(sharedData,context,{filename:'shared-data.js'});
  vm.runInContext(platform,context,{filename:'platform.js'});
  if(life)context.window.Capacitor={Plugins:{Life:life}};
  vm.runInContext(core,context,{filename:'index-inline.js'});
  const run=code=>vm.runInContext(code,context);
  return {run,json:code=>clone(run(code)),el:element,alerts,memory,context};
}
test('taxi labels are renamed across periods without changing transaction amounts or unrelated notes',()=>{
  const data={cats:{out:['식비','택시비','교통비']},p:{
    '2026-11-01':{start:100000,fixed:[],tx:[
      {id:1,type:'out',date:'2026-11-12',amt:14000,cat:'택시비',purchaseItem:'택시비',purchasePlace:'카카오',memo:'택시비 정산',pay:'credit',back:3000}
    ]},
    '2026-12-01':{start:100000,fixed:[],tx:[
      {id:2,type:'out',date:'2026-12-12',amt:9000,cat:'교통',memo:'택시비'}
    ],plan:[{id:3,type:'plan',date:'2026-12-31',amt:3000,cat:'교통',purchaseItem:'택시비'}]}
  }};
  const a=app(data);
  assert.deepEqual(a.json('catsOf("out")'),['식비','교통비']);
  assert.deepEqual(a.json('findTx(1).t'),{...data.p['2026-11-01'].tx[0],cat:'교통비',purchaseItem:'교통비',taxiExpense:true});
  assert.equal(a.run('findTx(2).t.memo'),'교통비');
  assert.equal(a.run('findTx(3).t.purchaseItem'),'교통비');
  assert.equal(a.run('calc("2026-11-01").spent'),11000);
  const saved=JSON.parse(a.memory.get('my-gagyebu-v2'));
  assert.deepEqual(app(saved).json('S.p'),saved.p);
  a.context.remote=data;
  a.run('adopt({data:remote,ver:1})');
  assert.equal(a.run('findTx(1).t.purchaseItem'),'교통비');
  a.run('openSheet();$("fAmt").value="5000";$("fPurchaseItem").value="택시비";saveTx()');
  assert.equal(a.run('cur().tx.at(-1).purchaseItem'),'교통비');
  assert.equal(a.run('searchExpenses("택시").length'),3);
  assert.deepEqual(a.json('searchExpenses("카카오").map(t=>t.id)'),[1]);
  assert.deepEqual(a.json('searchExpenses("정산").map(t=>t.id)'),[1]);
});

test('Android re-login while a silent token is stuck retries once and adopts web deletion',async()=>{
  let expire,authorizations=0,reads=0;
  const a=app(undefined,false,{addListener(){},async updateCalendar(){},
    driveToken({interactive}){
      authorizations++;
      return interactive?Promise.resolve({token:'renewed'}):new Promise(()=>{});
    }});
  a.context.AbortSignal=AbortSignal;
  a.context.setTimeout=(fn,ms)=>{if(ms===15000)expire=fn};
  const remote=a.json('S');
  a.context.fetch=async(url,options)=>{
    reads++;
    assert.equal(options.headers.Authorization,'Bearer renewed');
    assert.equal(options.method,undefined);
    return {ok:true,headers:{get:()=>null},json:async()=>({ver:2,data:remote})};
  };
  a.run("SY={drive:'test',url:'drive:test',ver:1};S.tasks.x={id:'x',title:'test',date:'2027-01-01'}");
  const first=a.run('pull()');
  assert.equal(a.run('busy'),1);
  await a.run('connectDrive()');
  a.run('requestDriveSync();requestDriveSync()');
  expire();
  await first;
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(a.alerts,[]);
  assert.equal(a.run('busy'),0);
  assert.equal(a.run('S.tasks.x'),undefined);
  assert.equal(a.run('SY.ver'),2);
  assert.equal(authorizations,2);
  assert.equal(reads,1);
});
test('Drive failure displays status without returning raw details and keeps edits',async()=>{
  const a=driveFixture();
  a.run("SY={drive:'file',ver:1,dirty:true};driveSession={token:'fake',until:Date.now()+60000}");
  a.context.fetch=async()=>({ok:false,status:403,json:async()=>({error:{message:'private',details:[{reason:'SERVICE_DISABLED'}]}})});
  await a.run('push()');
  assert.equal(a.run('busy'),0);
  assert.equal(a.run('SY.dirty'),true);
  assert.match(a.run('syncInfo()'),/403.*Drive API/);
  assert.doesNotMatch(a.run('syncInfo()'),/private/);
});
function driveFixture(){
  const a=app();
  const calls=[];
  a.context.AbortSignal=AbortSignal;
  a.context.window.google={accounts:{oauth2:{initTokenClient:opts=>({
    requestAccessToken(){opts.callback({access_token:'fake-bearer',expires_in:3600,scope:opts.scope})}
  })}}};
  a.context.fetch=async(url,options)=>{
    calls.push({url,options});
    const body=await a.reply(url,options);
    return {ok:true,headers:{get:()=>'"revision"'},json:async()=>body};
  };
  a.calls=calls;
  return a;
}
test('Drive migration reads the sheet, writes only to appDataFolder and never saves bearer tokens',async()=>{
  const a=driveFixture();
  a.run("SY={url:'https://example.invalid/sheet',key:'sheet-password',ver:4}");
  a.reply=url=>url.startsWith('https://example.invalid')?{ver:4}:url.includes('spaces=')?{files:[]}:{id:'my_file'};
  await a.run('connectDrive()');
  assert.deepEqual(a.alerts,[]);
  assert.equal(a.run('SY.drive'),'my_file');
  const post=a.calls.at(-1);
  assert.equal(post.options.method,'POST');
  assert.match(post.options.body,/"parents":\["appDataFolder"\]/);
  assert.doesNotMatch(post.options.body,/sheet-password|fake-bearer/);
  assert.equal(post.options.headers.Authorization,'Bearer fake-bearer');
  assert.doesNotMatch([...a.memory.values()].join(''),/fake-bearer|sheet-password/);
  a.run('driveSession=null;SY.dirty=true');
  await a.run('push()');
  assert.equal(a.run('SY.dirty'),true);
  assert.equal(a.run('syncState'),'err');
});
test('linked web session tries prompt none only once on failure and leaves drafts intact',async()=>{
  const a=driveFixture(),prompts=[];
  a.context.document.visibilityState='visible';
  a.context.window.google.accounts.oauth2.initTokenClient=opts=>({requestAccessToken({prompt}){
    prompts.push(prompt);
    opts.error_callback({type:'popup_failed_to_open'});
  }});
  await a.run('restoreWebDrive()');
  assert.deepEqual(prompts,[]);
  a.run("SY={url:'drive:file',drive:'file',ver:7,dirty:true}");
  await a.run('resumeData()');
  await a.run('refreshDriveWhenActive()');
  await a.run('resumeData()');
  assert.deepEqual(prompts,['none']);
  assert.equal(a.run('SY.dirty'),true);
  assert.equal(a.el('driveLoginNotice').hidden,false);
  assert.equal(a.calls.length,0);
  assert.deepEqual(a.alerts,[]);
  await a.run('connectDrive()');
  assert.deepEqual(prompts,['none','select_account']);
});
test('silent sign-in reads only the linked file and rejects an inaccessible account',async()=>{
  const a=driveFixture();
  a.run("SY={drive:'linked',url:'drive:linked',ver:4,dirty:true}");
  let reads=0;
  a.context.fetch=async(url,options)=>{
    reads++;
    assert.match(url,/files\/linked\?alt=media$/);
    assert.equal(options.method,undefined);
    return {ok:false,status:404,json:async()=>({})};
  };
  await a.run('resumeData()');
  assert.equal(reads,1);
  assert.equal(a.run('driveSession'),null);
  assert.equal(a.el('driveLoginNotice').hidden,false);
  assert.equal(a.run('SY.dirty'),true);
});
test('phone checks flow to a visible desktop and expired sessions show login without losing edits',async()=>{
  const web=driveFixture();
  const phone=app(undefined,false,{addListener(){},async updateCalendar(){},async driveToken(){return {token:'android'}}});
  phone.context.AbortSignal=AbortSignal;
  for(const device of [phone,web]){
    device.run("S.tasks.test={id:'test',title:'test',done:false};cur().fixed=[{name:'rent',day:1,amt:100,done:false}];SY={drive:'same',url:'drive:same',ver:3};setBase(JSON.stringify(S))");
  }
  let cloud={ver:3,data:phone.json('S')};
  web.reply=async(url,opts)=>{
    if(opts.method==='PATCH')cloud=JSON.parse(opts.body);
    return clone(cloud);
  };
  phone.context.fetch=web.context.fetch;
  web.context.document.visibilityState='visible';
  phone.run("toggleTask('test');toggleFixed(0);toggleFixed('card')");
  await phone.run('push()');
  assert.equal(phone.run('SY.dirty'),false);
  await web.run('refreshDriveWhenActive()');
  assert.equal(web.run('driveSession.token'),'fake-bearer');
  assert.equal(web.el('driveLoginNotice').hidden,true);
  assert.deepEqual(web.json('[S.tasks.test.done,cur().fixed[0].done,cur().cardDone]'),[true,true,true]);
  assert.equal(web.run('driveDetails()'),phone.run('driveDetails()'));
  web.context.window.google.accounts.oauth2.initTokenClient=opts=>({requestAccessToken(){opts.error_callback()}});
  web.run("driveSession=null;toggleTask('test')");
  await web.run('refreshDriveWhenActive()');
  assert.equal(web.run('SY.dirty'),true);
  assert.equal(web.run('S.tasks.test.done'),false);
});
test('same version repairs matching checkboxes and keeps local data',async()=>{
  const a=driveFixture();
  a.run("SY={drive:'file',ver:8};driveSession={token:'fake',until:Date.now()+60000};S.tasks.x={id:'x',title:'mine'};cur().fixed=[{name:'rent',day:1,amt:100}];setBase(JSON.stringify(S))");
  const data=a.json('S');
  data.tasks.x.done=true;
  data.tasks.x.title='other';
  data.p[data.cur].fixed[0].done=true;
  a.reply=()=>({ver:8,data});
  await a.run('pull()');
  assert.deepEqual(a.json('[S.tasks.x.title,S.tasks.x.done,cur().fixed[0].done]'),['mine',true,true]);
});
test('merge keeps separate fixed payment ticks from two devices',()=>{
  const a=app();
  a.run("cur().fixed=[{name:'a',amt:10,day:1},{name:'b',amt:20,day:2}]");
  const base=a.json('S'),left=clone(base),right=clone(base);
  left.p[left.cur].fixed[0].done=true;
  right.p[right.cur].fixed[1].done=true;
  Object.assign(a.context,{base,left,right});
  assert.deepEqual(a.json('merge3(base,left,right).p[base.cur].fixed.map(f=>f.done)'),[true,true]);
});
test('phone transaction syncs to web, web delTx saves deletion, phone pulls and persists it',async()=>{
  const web=driveFixture();
  const phone=app(undefined,false,{addListener(){},async updateCalendar(){},async driveToken(){return {token:'android'}}});
  phone.context.AbortSignal=AbortSignal;
  let cloud={ver:7,data:phone.json('S')};
  const replies=async(url,opt)=>{
    if(opt.method==='PATCH')cloud=JSON.parse(opt.body);
    return clone(cloud);
  };
  web.reply=replies;
  phone.context.fetch=web.context.fetch;
  for(const device of [phone,web]){
    device.run("SY={drive:'file',url:'drive:file',ver:7};setBase(JSON.stringify(S))");
  }
  web.run("driveSession={token:'browser',until:Date.now()+90000}");
  phone.run("cur().tx.push({id:'test',date:today(),type:'out',amt:1000,pay:'cash',memo:'test'});save()");
  await phone.run('push()');
  assert.equal(phone.run('SY.dirty'),false);
  await web.run('pull()');
  assert.equal(web.run("findTx('test').t.amt"),1000);
  web.run("editId='test';delTx()");
  assert.equal(web.run("syncState"),'pending');
  await web.run('push()');
  assert.equal(web.run('SY.dirty'),false);
  await phone.run('requestDriveSync()');
  assert.equal(phone.run("findTx('test')"),null);
  assert.equal(phone.run("driveRows(load()).length"),0);
  assert.equal(phone.run("driveDetails()"),web.run("driveDetails()"));
});
test('same revision checks transaction differences and protects unconfirmed local edits',async()=>{
  const a=driveFixture();
  const remote=a.json('S');
  a.run("SY={drive:'file',ver:8};driveSession={token:'browser',until:Date.now()+90000};cur().tx.push({id:'old',type:'out',date:today(),amt:200});setBase(JSON.stringify(S))");
  a.reply=()=>({ver:8,data:remote});
  await a.run('pull()');
  assert.equal(a.run("findTx('old')"),null);
  a.run("cur().tx.push({id:'new',type:'out',date:today(),amt:300})");
  await a.run('pull()');
  assert.equal(a.run('syncState'),'err');
  assert.equal(a.run("findTx('new').t.amt"),300);
  a.context.confirm=()=>false;
  await a.run('compareDriveLedger()');
  assert.equal(a.run("findTx('new').t.amt"),300);
  a.context.confirm=()=>true;
  a.run("S.tasks.keep={id:'keep',title:'Keep my task',date:'2026-12-14'};cur().start=999;");
  await a.run('compareDriveLedger()');
  assert.equal(a.run("findTx('new')"),null);
  assert.equal(a.run('S.tasks.keep.title'),'Keep my task');
  assert.equal(a.run('cur().start'),999);
});
test('unconfirmed Drive write leaves local ledger deletion pending',async()=>{
  const a=driveFixture();
  a.run("SY={drive:'file',ver:5,dirty:true};driveSession={token:'browser',until:Date.now()+90000}");
  const data=a.json('S');
  a.reply=()=>({ver:5,data});
  await a.run('push()');
  assert.equal(a.run('SY.dirty'),true);
  assert.equal(a.run('syncState'),'err');
  assert.match(a.run('syncInfo()'),/Drive 저장/);
});
test('Drive existing records require consent, then conflict checks precede uploads',async()=>{
  const a=driveFixture();
  const data=a.json('S');
  a.reply=url=>url.includes('spaces=')?{files:[{id:'file1'}]}:{ver:5,data};
  a.context.confirm=()=>false;
  await a.run('connectDrive()');
  assert.equal(a.run('syncOn()'),false);
  a.context.confirm=()=>true;
  await a.run('connectDrive()');
  assert.deepEqual(a.alerts,[]);
  assert.equal(a.run('SY.ver'),5);
  assert.equal((await a.run('api({base:4,data:S})')).conflict,true);
  assert.ok(a.calls.every(c=>!c.options.method));
  let saved={ver:5,data};
  a.reply=(url,opts)=>opts.method==='PATCH'?(saved=JSON.parse(opts.body)):saved;
  await a.run('api({base:5,data:S})');
  const patch=a.calls.at(-2).options;
  assert.equal(patch.method,'PATCH');
  assert.equal(patch.headers['If-Match'],'"revision"');
  assert.ok(JSON.parse(patch.body).ver>5);
});
test('Drive login failures and ambiguous files preserve the original connection',async()=>{
  const a=driveFixture();
  a.run("SY={url:'https://example.invalid/sheet',key:'old',ver:5}");
  for(const reply of [()=>{throw Error('offline')},url=>url.includes('spaces=')?{files:[{},{}]}:{ver:5}]){
    a.reply=reply;
    await a.run('connectDrive()');
    assert.equal(a.run('SY.key'),'old');
    assert.equal(a.run('driveSession'),null);
  }
  assert.equal(a.alerts.length,2);
});
test('fresh installs have no default sheet and reject missing or malformed endpoints',async()=>{
  assert.doesNotMatch(core,/script[.]google[.]com\/macros\/s\/[A-Za-z0-9_-]+\/exec/);
  const a=app();
  let calls=0;
  a.context.fetch=async()=>{calls++;throw Error('unexpected')};
  a.el('cKey').value='test';
  for(const url of ['', 'https://script.google.com/macros/s/test/exec?redirect=1']){
    a.el('cUrl').value=url;
    await a.run('connectSync()');
    assert.equal(a.run('syncOn()'),false);
  }
  assert.equal(calls,0);
});

test('release checks on return detect consecutive updates and snooze only the dismissed build',async()=>{
  const life={addListener(){},async updateCalendar(){}};
  const a=app(undefined,false,life);
  life.appVersion=async()=>({code:20,version:'1.0.19'});
  const banner=a.el('releaseNotice');
  banner.hidden=true;
  let code=20,requests=0;
  a.context.fetch=async()=>{
    requests++;
    return {ok:true,json:async()=>({code,version:'1.0.'+(code-1)})};
  };
  a.context.document.visibilityState='hidden';
  await a.run('checkVisibleRelease()');
  assert.equal(requests,0);
  a.context.document.visibilityState='visible';
  await a.run('checkVisibleRelease()');
  assert.equal(banner.hidden,true);
  code++;
  await a.run('Promise.all([checkVisibleRelease(),checkVisibleRelease()])');
  assert.equal(requests,2);
  assert.equal(banner.hidden,false);
  a.run('snoozeRelease()');
  await a.run('checkVisibleRelease()');
  assert.equal(banner.hidden,true);
  code++;
  await a.run('checkVisibleRelease()');
  assert.equal(banner.hidden,false);
  assert.match(a.el('releaseText').textContent,/1\.0\.21/);
  a.run('snoozeRelease()');
  await a.run('checkRelease(true)');
  assert.equal(banner.hidden,false);
});
test('release notices only appear for newer APK versions and use text content',async()=>{
  const life={addListener(){},async updateCalendar(){}};
  const a=app(undefined,false,life);
  life.appVersion=async()=>({code:8,version:'1.0.7'});
  a.context.AbortSignal=AbortSignal;
  a.el('releaseNotice').hidden=true;
  a.context.fetch=async()=>({ok:true,json:async()=>({code:8,version:'1.0.7'})});
  await a.run('checkRelease(true)');
  assert.equal(a.el('releaseNotice').hidden,true);
  assert.match(a.el('updateStatus').textContent,/최신/);
  a.context.fetch=async()=>({ok:true,json:async()=>({code:9,version:'1.0.8',notes:'<b>test</b>'})});
  await a.run('checkRelease(true)');
  assert.equal(a.el('releaseNotice').hidden,false);
  assert.match(a.el('releaseText').textContent,/1\.0\.8/);
  assert.equal(a.el('releaseText').innerHTML,'');
  assert.equal(a.el('installRelease').hidden,true);
  let requests=0;
  life.installUpdate=async data=>{
    requests++;
    assert.equal(data.code,9);
    assert.equal(data.sha256,'a'.repeat(64));
  };
  a.context.fetch=async()=>({ok:true,json:async()=>({code:9,version:'1.0.8',sha256:'a'.repeat(64)})});
  await a.run('checkRelease(true)');
  assert.equal(a.el('installRelease').hidden,false);
  assert.equal(requests,0);
  await a.run('Promise.all([installReleaseNow(),installReleaseNow()])');
  assert.equal(requests,1);
  assert.match(a.el('releaseText').textContent,/설치 화면/);
});
test('foreground accepts newer offline inbox, keeps drafts and ignores stale responses',async()=>{
  let cached,reads=0;
  const a=app(undefined,false,{addListener(){},async updateCalendar(){},async pendingSync(){reads++;return {json:JSON.stringify(cached)}}});
  a.run("SY={url:'test',key:'test',ver:1}");
  const initial=a.json('S');
  cached={ver:2,data:{...initial,tasks:{x:{id:'x',title:'PC appointment',date:'2027-01-01'}}}};
  a.context.fetch=async()=>{throw Error('offline')};
  await a.run('pull()');
  assert.equal(a.run('SY.ver'),2);
  assert.equal(a.run('S.tasks.x.title'),'PC appointment');
  cached={ver:3,data:initial};
  a.run("openTaskSheet();$('tkTitle').value='draft'");
  await a.run('pull()');
  assert.equal(a.run('SY.ver'),2);
  assert.equal(a.el('tkTitle').value,'draft');
  a.run('closeTaskSheet(true)');
  cached={ver:1,data:initial};
  a.context.fetch=async()=>({json:async()=>cached});
  await a.run('pull()');
  assert.equal(a.run('SY.ver'),2);
  a.run('SY.dirty=true');
  a.context.fetch=async()=>{throw Error('offline')};
  await a.run('pull()');
  assert.equal(reads,3);
  assert.equal(a.run('SY.dirty'),true);
});
test('new ledger entries use the local date at opening regardless of the viewed period',()=>{
  for(const offset of [-1,1])for(const type of ['out','in','plan']){
    const a=app();
    a.run("openApp('ledger');movePeriod("+offset+");openSheet();setType('"+type+"')");
    assert.equal(a.el('fDate').value,a.run('today()'));
    a.el('fAmt').value='2500';
    a.run('saveTx()');
    assert.equal(a.run('S.cur'),a.run('periodOf(today())'));
    assert.equal(a.run(type==='plan'?'cur().plan[0].date':'cur().tx[0].date'),a.run('today()'));
  }
});
test('shopping stays outside budgets until one explicit purchase, supports edits and repeat',()=>{
  const a=app();
  a.run("go('shopping');openShopping();$('shopName').value='우유';$('shopPrice').value='5,400';$('shopStore').value='마트';$('shopQty').value='2팩';saveShopping()");
  assert.match(a.run('shoppingPage()'),/5,400원/);
  a.run('var firstBuy=shoppingItems()[0].id;toggleShopping(firstBuy)');
  assert.equal(a.run('driveRows(S).length'),0);
  a.run('shoppingExpense(firstBuy)');
  assert.equal(a.el('fPurchaseItem').value,'우유');
  assert.equal(a.el('fPurchasePlace').value,'마트');
  a.run("closeSheet(true);shoppingExpense(firstBuy);$('fAmt').value='5200';saveTx();shoppingExpense(firstBuy);saveTx()");
  assert.equal(a.run('driveRows(S).length'),1);
  assert.equal(a.run('shoppingTx(firstBuy).amt'),5200);
  a.run("repeatShopping(firstBuy);openShopping(shoppingItems().find(x=>!x.done).id);$('shopKind').value='wish';saveShopping()");
  assert.equal(a.run('shoppingItems(load()).length'),2);
  assert.equal(a.run('shoppingItems().filter(i=>i.wish&&!i.done).length'),1);
  a.run('openShopping(firstBuy);deleteShopping()');
  assert.equal(a.run('driveRows(S).length'),1);
});
test('shopping validation, escaping, draft protection and independent edits',()=>{
  const a=app();
  a.run("go('shopping');openShopping();$('shopName').value='<svg onload=alert(1)>'");
  a.context.confirm=()=>false;
  assert.equal(a.run('closeShopping()'),false);
  a.run('saveShopping()');
  assert.doesNotMatch(a.run('shoppingPage()'),/<svg/);
  assert.throws(()=>a.run("prepareLedgerData({p:{},shopping:{bad:{}}})"));
  const base=a.json('S'),left=clone(base),right=clone(base);
  const id=Object.keys(base.shopping)[0];
  left.shopping[id].place='A';right.shopping[id].done=true;
  Object.assign(a.context,{base,left,right});
  const merged=a.json('merge3(base,left,right)').shopping[id];
  assert.equal(merged.place,'A');assert.equal(merged.done,true);
});
test('widget applies pending shopping check without creating an expense',async()=>{
  const a=app();
  a.run("openShopping();$('shopName').value='달걀';saveShopping()");
  const id=a.run('shoppingItems()[0].id');
  let ack;
  const b=app(a.json('S'),false,{addListener(){},async updateCalendar(){},async shoppingChecks(args){
    if(args.ack)ack=args.ack;
    return {checks:{[id]:12345}};
  }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ack[id],12345);
  assert.equal(b.run('shoppingItems(load())[0].done'),true);
  assert.equal(b.run('driveRows(S).length'),0);
});
test('widget quick entry opens today with the correct type and leaves edits alone',()=>{
  const listeners={};
  const a=app(undefined,false,{addListener(name,f){listeners[name]=f},async updateCalendar(){}});
  a.run("S.cur=shiftPeriod(S.cur,-1)");
  listeners.openLedger({action:'in'});
  assert.equal(a.run('fType'),'in');
  assert.equal(a.el('fDate').value,a.run('today()'));
  assert.equal(a.run('txDraft()===txDraftBaseline'),true);
  a.el('fAmt').value='123';
  listeners.openLedger({action:'out'});
  assert.equal(a.el('fAmt').value,'123');
  a.run('closeSheet(true)');
  listeners.openLedger({action:'out'});
  assert.equal(a.run('fType'),'out');
});
test('Android widget receives dated titles and times without notes, opens selected day and exports JSON',async()=>{
  const updates=[];
  let openDay,backup;
  const a=app(undefined,false,{
    addListener(name,fn){if(name==='openDay')openDay=fn},
    async updateCalendar({events}){updates.push(JSON.parse(events))},
    async backup(data){backup=data}
  });
  const id=addRangeTask(a,'비공개 약속','2026-12-01','2026-12-03');
  a.run(`S.tasks.note={title:'메모',id:'note'};Object.assign(S.tasks['${id}'],{notes:'private',time:'09:30'});render()`);
  assert.deepEqual(updates.at(-1),[['2026-12-01','2026-12-03',false,'비공개 약속','09:30']]);
  a.run(`toggleTask('${id}')`);
  assert.deepEqual(updates.at(-1),[['2026-12-01','2026-12-03',true,'비공개 약속','09:30']]);
  openDay({day:'2026-12-02'});
  assert.equal(a.run('currentAppRoute.section'),'calendar');
  assert.equal(a.run('taskDay'),'2026-12-02');
  assert.ok(a.el('view').innerHTML.includes('비공개 약속'));
  await a.run('exportData()');
  assert.deepEqual(JSON.parse(backup.json),a.json('S'));
  a.run('S.tasks={};render()');
  assert.deepEqual(updates.at(-1),[]);
});
test('Android Back closes drafts safely, skips sibling tabs and stops at the hub',()=>{
  const a=app(undefined,false,{addListener(){},async updateCalendar(){}});
  const back=()=>a.run('handleAndroidBack()');
  for(const [id,first,last,root] of [
    ['tasks','done','calendar','today'],['ledger','list','stats','home'],
    ['recipes','all','favorites','all']
  ]){
    const before=a.run('window.history.length');
    a.run(`openApp('${id}','${first}');openApp('${id}','${last}')`);
    assert.equal(a.run('window.history.length'),before);
    if(id==='tasks'){
      a.run("openTaskSheet();$('tkTitle').value='draft';confirm=()=>false");
      back();assert.equal(a.run('currentAppSheet().kind'),'task');
      a.run('confirm=()=>true');back();
      assert.equal(a.run('currentAppSheet()'),null);
      assert.equal(a.run('currentAppRoute.section'),last);
    }
    assert.equal(back(),true);
    assert.deepEqual(a.json('currentAppRoute'),{id,section:root});
    back();assert.equal(a.run('activeApp'),'platform');
    assert.equal(back(),false);
  }
  a.run('openSharedSettings()');back();
  assert.equal(a.run('activeApp'),'platform');
  a.run('togglePlatformEditing()');assert.equal(back(),true);
  assert.equal(a.run('platformEditing'),false);
});
function addPurchase(a){
  a.run('openSheet()');a.el('fAmt').value='42000';a.el('fMemo').value='마트(우유, 계란 등)';
  a.run('saveTx()');
  return a.run('cur().tx.at(-1).id');
}
test('old ledger data loads without changing transactions and acquires a separate inventory',()=>{
  const old={p:{'2026-10-01':{start:100000,fixed:[],tx:[{id:1,type:'out',amt:3000,cat:'식비',date:'2026-10-03',memo:'점심'}]}}};
  const a=app(old);assert.deepEqual(a.json('S.p["2026-10-01"].tx'),old.p['2026-10-01'].tx);assert.deepEqual(a.json('S.foods'),{});
});

test('legacy purchase details split only when both parts are clear and keep the original and food link',()=>{
  const date='2026-10-03',key='2026-10-01';
  const records=['마트(우유, 달걀)','점심(구내식당)','저녁(김밥, 편의점)','쿠팡 수세미','간식(커피)','생활용품(방석, 고무)','문화상품권(5만원)']
    .map((memo,i)=>({id:i+1,type:'out',amt:5000,cat:'식비',date,memo,foodStores:['chilled'],foodState:'done'}));
  const a=app({p:{[key]:{start:100000,fixed:[],tx:records}}});
  const migrated=a.json(`S.p['${key}'].tx`);
  assert.deepEqual(migrated.slice(0,4).map(t=>[t.purchaseItem,t.purchasePlace,t.memo,t.purchaseOriginal,t.id,t.foodState]),[
    ['우유, 달걀','마트','',records[0].memo,1,'done'],['점심','구내식당','',records[1].memo,2,'done'],
    ['김밥','편의점','저녁',records[2].memo,3,'done'],['수세미','쿠팡','',records[3].memo,4,'done']
  ]);
  assert.deepEqual(migrated.slice(4),records.slice(4));
  assert.deepEqual(JSON.parse(a.memory.get('my-gagyebu-v2')).p[key].tx,migrated);
  assert.equal(a.run(`calc('${key}').spent`),35000);
  assert.deepEqual(app(JSON.parse(a.memory.get('my-gagyebu-v2'))).json(`S.p['${key}'].tx`),migrated);
  assert.equal(a.run(`[...purchaseReviewCard().matchAll(/class="item purchase-review-item/g)].length`),3);
  a.run('openApp("ledger");openSheet(5)');
  assert.equal(a.el('fMemo').value,'간식(커피)');
  a.el('fPurchaseItem').value='커피';a.el('fPurchasePlace').value='동네 카페';a.el('fMemo').value='간식';
  a.run('saveTx()');
  assert.equal(a.run('needsPurchaseReview(findTx(5).t)'),false);
  assert.equal(a.run('findTx(5).t.purchaseOriginal'),'간식(커피)');
  assert.equal(a.run('findTx(5).t.foodState'),'done');
  a.run('openSheet(7);saveTx()');
  assert.equal(a.run('needsPurchaseReview(findTx(7).t)'),true);
  a.run('openSheet(7)');
  a.el('fKeepPurchaseMemo').checked=true;
  a.run('saveTx()');
  assert.equal(a.run('needsPurchaseReview(findTx(7).t)'),false);
  assert.equal(a.run('findTx(7).t.memo'),'문화상품권(5만원)');
});

test('unclassified breakfast, lunch and dinner records move their parentheses into the purchase place',()=>{
  const k='2026-10-01';
  const names=['아침(동네 국밥집)','점심 (회사 앞 식당)','저녁（분식집 2호점）','아침()'];
  const tx=names.map((memo,i)=>({id:i+1,type:'out',amt:5000,cat:'식비',date:'2026-10-03',memo}));
  const a=app({p:{[k]:{start:100000,fixed:[],tx}}});
  const records=a.json(`S.p['${k}'].tx`);
  assert.deepEqual(records.slice(0,3).map(t=>[t.purchaseItem,t.purchasePlace,t.memo,t.purchaseOriginal]),[
    ['아침밥','동네 국밥집','',names[0]],
    ['점심밥','회사 앞 식당','',names[1]],
    ['저녁밥','분식집 2호점','',names[2]]
  ]);
  assert.deepEqual(records[3],tx[3]);
  assert.equal(a.run(`purchaseReviewCard().includes('확인할 구매 기록 · 1건')`),true);
});

test('automatic purchase splitting does not conflict with remote edits or recreate a deleted purchase',()=>{
  const key='2026-10-01',t={id:1,type:'out',amt:5000,cat:'식비',date:'2026-10-03',memo:'마트(우유)'};
  const baseline={p:{[key]:{start:100000,fixed:[],tx:[t]}}};
  const a=app(baseline);
  const remote=clone(baseline);a.context.baseline=baseline;a.context.remote=remote;
  remote.p[key].tx[0].amt=6000;
  const merged=a.json(`merge3(baseline,S,remote).p['${key}'].tx[0]`);
  assert.equal(merged.amt,6000);assert.equal(merged.purchaseItem,'우유');
  remote.p[key].tx=[];
  assert.equal(a.run(`merge3(baseline,S,remote).p['${key}'].tx.length`),0);
});

test('card bills reduce the withdrawal period balance while purchases retain spending totals',()=>{
  const a=app({day:1,p:{
    '2025-12-01':{start:1000000,fixed:[],tx:[{id:1,type:'out',pay:'credit',amt:100000,back:20000,date:'2025-12-10',cat:'식비'}]},
    '2026-01-01':{start:1000000,fixed:[{name:'월세',amt:200000,day:5}],tx:[
      {id:2,type:'out',amt:50000,back:5000,date:'2026-01-03',cat:'식비'},
      {id:3,type:'out',pay:'credit',amt:60000,back:10000,date:'2026-01-04',cat:'쇼핑'},
      {id:4,type:'in',amt:20000,date:'2026-01-05',cat:'환급'}
    ],plan:[{id:5,type:'plan',amt:30000,date:'2026-01-20',cat:'식비'}]}
  }});
  a.run(`S.cur='2026-01-01';openApp('ledger')`);
  assert.equal(a.run('calc(S.cur).fixed'),300000);
  assert.equal(a.run('calc(S.cur).spent'),95000);
  assert.equal(a.run('calc(S.cur).remain'),655000);
  assert.equal(a.el('pFixed').textContent,'200,000원');
  assert.equal(a.el('pCard').textContent,'100,000원');
  assert.equal(a.el('remain').textContent,'655,000원');
  assert.equal(a.el('pSpent').textContent,'95,000원');
  assert.equal(a.el('pCashSpent').textContent,'45,000원');
  assert.equal(a.el('pCreditSpent').textContent,'50,000원');
  assert.equal(a.el('pPlanned').textContent,'지출 예정 30,000원');
  assert.ok(a.run('home(cur(),calc(S.cur))').includes('쇼핑'));
  assert.equal(a.run(`calc('2025-12-01').remain`),1020000,'card reimbursements increase cash before the full bill is withdrawn');
  a.run(`ensure('2026-02-01')`);
  assert.equal(a.run(`calc('2026-02-01').fixed`),260000);
  assert.equal(a.run(`calc('2026-02-01').remain`),740000);
});

test('salary periods count a card purchase once when its bill falls within the same period',()=>{
  const a=app({day:21,cardDay:13,p:{
    '2026-10-21':{start:1000000,fixed:[],tx:[{id:1,type:'out',pay:'credit',amt:40000,date:'2026-11-05',cat:'식비'}]},
    '2026-11-21':{start:1000000,fixed:[{name:'월세',amt:200000,day:25}],tx:[
      {id:2,type:'out',pay:'credit',amt:60000,date:'2026-11-25',cat:'쇼핑'},
      {id:3,type:'out',amt:30000,date:'2026-12-05',cat:'생활'},
      {id:4,type:'out',pay:'credit',amt:70000,date:'2026-12-10',cat:'쇼핑'}
    ]}
  }});
  assert.deepEqual(a.json(`cardBill('2026-11-21')`),{ym:'2026-11',amt:100000});
  assert.equal(a.run(`calc('2026-11-21').spent`),160000);
  assert.equal(a.run(`calc('2026-11-21').remain`),670000);
  a.run(`ensure('2026-12-21')`);
  assert.equal(a.run(`calc('2026-12-21').fixed`),270000);
  assert.equal(a.run(`calc('2026-12-21').remain`),730000);
});

test('card withdrawal periods handle year changes and month-end payment days',()=>{
  for(const {day,cardDay,key,date,billDate} of [
    {day:1,cardDay:13,key:'2026-01-01',date:'2025-12-31',billDate:'2026-01-13'},
    {day:21,cardDay:13,key:'2025-12-21',date:'2025-12-31',billDate:'2026-01-13'},
    {day:21,cardDay:25,key:'2026-01-21',date:'2025-12-31',billDate:'2026-01-25'},
    {day:1,cardDay:31,key:'2026-02-01',date:'2026-01-31',billDate:'2026-02-28'},
    {day:21,cardDay:31,key:'2028-02-21',date:'2028-01-31',billDate:'2028-02-29'}
  ]){
    const a=app({day,cardDay,p:{}});
    a.run(`ensure(periodOf('${date}')).tx.push({id:1,type:'out',pay:'credit',amt:100000,date:'${date}',cat:'식비'});ensure('${key}').start=1000000`);
    assert.equal(a.run(`fixedDate('${key}',cardDay())`),billDate);
    assert.equal(a.run(`calc('${key}').fixed`),100000,key);
    assert.equal(a.run(`calc('${key}').remain`),900000,key);
  }
});

test('card bill edits, deletion and confirmation update totals without changing saved records',()=>{
  const a=app({day:1,p:{
    '2026-10-01':{start:1000000,fixed:[],tx:[{id:1,type:'out',pay:'credit',amt:100000,date:'2026-10-10',cat:'쇼핑'}]},
    '2026-11-01':{start:1000000,fixed:[],tx:[]}
  }});
  a.run(`S.cur='2026-11-01';render()`);
  const before=a.json('S.p');
  a.run(`toggleFixed('card')`);
  assert.equal(a.run('calc(S.cur).remain'),900000);
  assert.deepEqual(a.json(`S.p['2026-10-01']`),before['2026-10-01']);
  a.run(`S.p['2026-10-01'].tx[0].amt=150000;render()`);
  assert.equal(a.el('remain').textContent,'850,000원');
  a.run(`S.p['2026-10-01'].tx=[];render()`);
  assert.equal(a.el('pFixed').textContent,'0원');
  assert.equal(a.el('pCard').textContent,'0원');
  assert.equal(a.el('remain').textContent,'1,000,000원');
});
test('platform is the initial screen and each app shows only its own menus',()=>{
  const a=app();assert.equal(a.run('activeApp'),'platform');assert.equal(a.el('appShell').hidden,true);assert.ok(a.el('view').innerHTML.includes('가계부 열기'));
  a.run('openApp("ledger")');assert.equal(a.run('activeApp'),'ledger');assert.equal(a.el('ledgerNav').hidden,false);
  a.run('openPlatform()');assert.equal(a.el('appShell').hidden,true);
});
test('shared settings contains sync and backup while ledger settings contains budget controls',()=>{
  const a=app();a.run('openSharedSettings()');assert.ok(a.el('view').innerHTML.includes('가계부·레시피·할 일·일정 백업'));assert.ok(!a.el('view').innerHTML.includes('id="sStart"'));
  a.run('go("set")');assert.ok(a.el('view').innerHTML.includes('id="sStart"'));assert.ok(!a.el('view').innerHTML.includes('onclick="resetAll()"'));
});
test('route restoration supports browser back and forward and unknown routes return to platform',()=>{
  const a=app();a.run('window.location.hash="#ledger/list";restoreAppRoute()');assert.equal(a.run('activeApp'),'ledger');assert.equal(a.run('tab'),'list');
  a.run('window.location.hash="#fridge/history";restoreAppRoute()');assert.equal(a.run('activeApp'),'platform');
  a.run('window.location.hash="#unknown";restoreAppRoute()');assert.equal(a.run('activeApp'),'platform');
});
test('retired app data stays available for older backups but creates no alerts or new purchase flags',()=>{
  const a=app(),id=addPurchase(a);
  assert.equal(a.run('cur().tx[0].foodStores'),undefined);
  assert.equal(a.run('cur().tx[0].foodState'),undefined);
  const old=a.json('S');
  Object.assign(old.p[old.cur].tx[0],{foodStores:['chilled'],foodState:'pending'});
  old.foods={old:{id:'old',name:'우유',store:'chilled',quantity:1,status:'active',txId:id,bestBefore:'2025-01-01'}};
  const b=app(old);
  assert.deepEqual(b.json('platformAppIds()'),['ledger','recipes','tasks']);
  assert.deepEqual(b.json('platformAlerts()'),[]);
  b.run(`openApp('ledger');openSheet(${id});$('fAmt').value='43000';saveTx();openSharedSettings()`);
  assert.equal(b.run('S.foods.old.txId'),id);
  assert.equal(b.run('cur().tx[0].amt'),43000);
  assert.deepEqual(b.json('cur().tx[0].foodStores'),['chilled']);
  assert.doesNotMatch(b.el('view').innerHTML,/냉장고|등록 대기/);
});
test('platform shows app launchers without exposing budget or inventory previews',()=>{
  const a=app();assert.equal(a.run('platformAlerts().length'),0);addPurchase(a);a.run('cur().start=100000;movePeriod(-1);openPlatform()');const page=a.run('platformPage()');assert.ok(!page.includes('58,000원'));assert.ok(!page.includes('이번 기간 남은 예산'));assert.ok(!page.includes('보관 중인 식재료'));assert.ok(!page.includes('냉장고'));assert.ok(!page.includes('platformPendingAlert'));
});
test('ledger alerts include due unconfirmed expenses and disappear once handled',()=>{
  const a=app();a.run(`cur().fixed=[{name:'확인할 지출',amt:10000,day:Number(today().slice(-2))},{name:'확인한 지출',amt:10000,day:1,done:true}];cur().plan=[{id:999,type:'plan',amt:5000,date:today(),cat:'식비',memo:'확정할 예정'},{id:1000,type:'plan',amt:5000,date:'2999-01-01',cat:'식비',memo:'나중 예정'}]`);
  const alerts=a.json('ledgerPlatformAlerts()');assert.equal(alerts.length,1);assert.ok(alerts[0].text.includes('고정지출 1건'));assert.ok(alerts[0].text.includes('예정지출 1건'));
  a.run('cur().fixed[0].done=true;cur().plan.shift()');assert.equal(a.run('ledgerPlatformAlerts().length'),0);
});
test('phone back closes expense, income and planned-entry forms while preserving the ledger view',()=>{
  for(const type of ['out','in','plan']){
    const a=app();a.run(`openApp('ledger','list');selDay=today();selCat='food';openSheet();setType('${type}')`);
    const period=a.run('S.cur'),day=a.run('selDay');a.el('fAmt').value='5000';
    a.run('window.history.back()');
    assert.equal(a.el('sheet').classList.contains('show'),false);assert.equal(a.run('activeApp'),'ledger');assert.equal(a.run('tab'),'list');
    assert.equal(a.run('S.cur'),period);assert.equal(a.run('selDay'),day);assert.equal(a.run('selCat'),'food');assert.equal(a.run('cur().tx.length+(cur().plan||[]).length'),0);
    a.run('window.history.back()');assert.equal(a.run('activeApp'),'platform');
  }
});

test('back from an unchanged transaction editor needs no discard prompt and forward reopens it',()=>{
  const a=app();a.run('openApp("ledger","list")');const id=addPurchase(a),before=a.json('S.p');
  a.run(`openSheet(${id})`);a.context.confirm=()=>{throw new Error('unchanged editor must not prompt')};
  a.run('window.history.back()');assert.equal(a.run('activeApp'),'ledger');assert.deepEqual(a.json('S.p'),before);
  a.run('window.history.forward()');assert.equal(a.run('editId'),id);assert.equal(a.el('sheet').classList.contains('show'),true);
  a.run('window.history.back();window.history.back()');assert.equal(a.run('activeApp'),'platform');
});

test('cancelling ledger back or app navigation retains calculator inputs',()=>{
  const a=app();a.run('openApp("ledger","list");openSheet();setPay("credit");showDutch(true);setBackMode("mine")');
  a.el('fAmt').value='10,000 + 5,000';a.el('fBack').value='5000';a.el('fMemo').value='unsaved';
  const draft=a.run('txDraft()');a.context.confirm=()=>false;
  for(const action of ['window.history.back()','openSharedSettings()']){
    a.run(action);assert.equal(a.el('sheet').classList.contains('show'),true);assert.equal(a.run('txDraft()'),draft);assert.equal(a.run('activeApp'),'ledger');assert.equal(a.run('window.history.state.appSheet.kind'),'transaction');
  }
  a.context.confirm=()=>true;a.run('window.history.back()');assert.equal(a.el('sheet').classList.contains('show'),false);assert.equal(a.run('cur().tx.length'),0);
});

test('fixed expense forms close on back and preserve unsaved edits when discard is cancelled',()=>{
  for(const editing of [false,true]){
    const a=app();a.run('openApp("ledger","set");cur().fixed=[{name:"Rent",amt:10000,day:5,note:"memo"}]');
    const before=a.json('cur().fixed');a.run(editing?'openFx(0)':'openFx()');a.el('xNote').value='unsaved';a.context.confirm=()=>false;
    a.run('window.history.back()');assert.equal(a.el('fxSheet').classList.contains('show'),true);assert.equal(a.el('xNote').value,'unsaved');assert.equal(a.run('window.history.state.appSheet.kind'),'fixed');
    a.context.confirm=()=>true;a.run('window.history.back()');assert.equal(a.el('fxSheet').classList.contains('show'),false);assert.equal(a.run('activeApp'),'ledger');assert.equal(a.run('tab'),'set');assert.deepEqual(a.json('cur().fixed'),before);
    a.run('window.history.forward()');assert.equal(a.el('fxSheet').classList.contains('show'),true);assert.equal(a.el('xNote').value,editing?'memo':'');
  }
});

test('ledger saves, deletes and cancel buttons consume the dialog step before further navigation',()=>{
  for(const [open,actions] of [
    ['openSheet(123)',['closeSheet()','saveTx()','delTx()','openSharedSettings()']],
    ['openFx(0)',['closeFx()','saveFx()','delFixed()','openSharedSettings()']]
  ])for(const action of actions){
    const a=app();a.run(`openApp('ledger','list');cur().tx=[{id:123,type:'out',amt:5000,cat:OUT_CATS[0],memo:'Lunch',date:today()}];cur().fixed=[{name:'Rent',amt:10000,day:5}];${open};${action}`);
    assert.equal(a.el('sheet').classList.contains('show'),false);assert.equal(a.el('fxSheet').classList.contains('show'),false);assert.equal(a.run('sheetHistoryBackPending'),false);assert.equal(a.run('window.history.state?.appSheet'),undefined);
    if(action==='openSharedSettings()'){assert.equal(a.run('activeApp'),'settings');a.run('window.history.back()');assert.equal(a.run('activeApp'),'ledger')}
    a.run('window.history.back()');assert.equal(a.run('activeApp'),'platform');
  }
});

test('planned expense confirmation restores the correct form without changing the plan on back',()=>{
  const a=app();a.run(`openApp('ledger');cur().plan=[{id:123,type:'plan',amt:7000,cat:OUT_CATS[0],memo:'Dinner',date:today()}];confirmPlan(123)`);
  a.context.confirm=()=>{throw new Error('prefilled confirmation is unchanged')};
  a.run('window.history.back()');assert.equal(a.run('cur().plan.length'),1);assert.equal(a.run('cur().tx.length'),0);
  a.run('window.history.forward()');assert.equal(a.run('fromPlan'),123);assert.equal(a.el('fAmt').value,'7,000');assert.equal(a.el('sTitle').textContent,'예정 지출 확정');
});

test('deleted ledger records and shifted fixed-expense indexes do not reopen through forward',()=>{
  for(const action of ['openSheet(123);delTx()','openFx(0);delFixed()']){
    const a=app();a.run(`openApp('ledger');cur().tx=[{id:123,type:'out',amt:5000,cat:OUT_CATS[0],memo:'Lunch',date:today()}];cur().fixed=[{name:'Rent',amt:10000,day:5},{name:'Phone',amt:5000,day:10}];${action};window.history.forward()`);
    assert.equal(a.el('sheet').classList.contains('show'),false);assert.equal(a.el('fxSheet').classList.contains('show'),false);assert.equal(a.run('activeApp'),'ledger');assert.equal(a.run('window.history.state?.appSheet'),undefined);
  }
});

test('forward restores the ledger dialog and visible budget period together after changing periods',()=>{
  for(const open of ['openSheet()','openFx(0)']){
    const a=app();a.run(`openApp('ledger');cur().fixed=[{name:'Rent',amt:10000,day:5}];render()`);
    const period=a.run('S.cur'),label=a.el('plabel').textContent;
    a.run(`${open};window.history.back();movePeriod(1);window.history.forward()`);
    assert.equal(a.run('S.cur'),period);assert.equal(a.el('plabel').textContent,label);assert.equal(a.run('currentAppSheet()!==null'),true);
  }
});
test('new transaction IDs remain unique when saves happen in one millisecond',()=>{
  const a=app();a.run('Date.now=()=>12345');addPurchase(a);addPurchase(a);assert.equal(new Set(a.json('cur().tx.map(t=>t.id)')).size,2);
});
test('backup validation rejects unsafe inventory IDs and malformed inventory',()=>{
  const a=app();assert.throws(()=>a.run('prepareSharedData({p:{},foods:[]})'));
  assert.throws(()=>a.run(`prepareSharedData({p:{},foods:{"bad'":{id:"bad'",name:'x',store:'chilled',status:'active',quantity:1}}})`));
});
test('three-way sync combines distinct products and distinct edits to one product',()=>{
  const id='legacy',a=app({p:{},foods:{legacy:{id,name:'우유',quantity:1,status:'active',store:'chilled'}}}),base=a.json('S'),l=clone(base),r=clone(base);
  l.foods[id].bestBefore='2026-12-01';r.foods[id].quantity=2;r.foods.other={...r.foods[id],id:'other',name:'계란'};
  a.context.base=base;a.context.left=l;a.context.right=r;
  const result=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(Object.keys(result.foods).length,2);assert.equal(result.foods[id].bestBefore,'2026-12-01');assert.equal(result.foods[id].quantity,2);
});
test('three-way sync preserves expense edits alongside completing its food task',()=>{
  const a=app(),id=addPurchase(a),base=a.json('S'),l=clone(base),r=clone(base),k=base.cur;
  l.p[k].tx[0].foodState='done';r.p[k].tx[0].memo='메모 수정';a.context.base=base;a.context.left=l;a.context.right=r;
  const result=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(result.p[k].tx[0].foodState,'done');assert.equal(result.p[k].tx[0].memo,'메모 수정');assert.equal(result.p[k].tx[0].id,id);
});
test('a remote purchase date move stays in the correct period alongside local task completion',()=>{
  const a=app();addPurchase(a);const base=a.json('S'),l=clone(base),r=clone(base),k=base.cur,next=a.run('shiftPeriod(S.cur,1)');
  l.p[k].tx[0].foodState='done';const moved=r.p[k].tx.pop();moved.date=next;r.p[next]={start:0,fixed:[],tx:[moved]};
  a.context.base=base;a.context.left=l;a.context.right=r;
  const result=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(result.p[k].tx.length,0);assert.equal(result.p[next].tx[0].foodState,'done');assert.equal(result.p[next].tx[0].date,next);
});
test('sync preserves deletion and concurrent editing according to three-way rules',()=>{
  const a=app();a.context.b={x:{id:'x',name:'우유',quantity:1}};a.context.l={};a.context.r=clone(a.context.b);
  assert.deepEqual(a.json('mergeRecords(b,l,r)'),{});a.context.r.x.quantity=2;assert.equal(a.run('mergeRecords(b,l,r).x.quantity'),2);
});
test('finance merge uses the parsed baseline so remote changes are not overwritten by unchanged local values',()=>{
  const a=app();addPurchase(a);const base=a.json('S'),l=clone(base),r=clone(base);r.p[base.cur].start=123456;a.context.base=base;a.context.left=l;a.context.right=r;
  assert.equal(a.run('merge3(JSON.stringify(base),left,right).p[base.cur].start'),123456);
});
test('Apps Script accepts new clients and blocks older clients after fridge migration',()=>{
  const src=fs.readFileSync(path.join(root,'구글시트-동기화-코드.gs'),'utf8');let current={ver:1,data:{schemaVersion:3,p:{},foods:{}}},writes=0;
  const c=vm.createContext({LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});
  vm.runInContext(src,c);c.testCurrent=()=>current;c.writeCount=()=>{writes++};
  vm.runInContext('readData=()=>testCurrent();out=x=>x;writeData=()=>writeCount();writeList=()=>{};',c);
  assert.equal(vm.runInContext('handle("incorrect",null,3).error',c),'auth');
  assert.equal(vm.runInContext('handle(SECRET,null,0).error',c),'auth');
  // Test with a configured password; the shipped placeholder intentionally refuses access.
  const configured=src.replace("const SECRET = '여기에-비밀번호-입력';","const SECRET = 'test-only';");
  const d=vm.createContext({LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});vm.runInContext(configured,d);d.testCurrent=()=>current;d.writeCount=()=>{writes++};vm.runInContext('readData=()=>testCurrent();out=x=>x;writeData=()=>writeCount();writeList=()=>{};',d);
  assert.equal(vm.runInContext('handle(SECRET,null,0).error',d),'upgrade');
  assert.equal(vm.runInContext('handle(SECRET,{base:1,data:{}},0).error',d),'upgrade');assert.equal(writes,0);
  assert.equal(vm.runInContext('handle(SECRET,{base:1,data:{}},3).ok',d),true);assert.equal(writes,1);
  current={ver:2,data:{schemaVersion:4,p:{},recipes:{}}};
  assert.equal(vm.runInContext('handle(SECRET,null,3).error',d),'upgrade');
  assert.equal(vm.runInContext('handle(SECRET,{base:2,data:{}},3).error',d),'upgrade');assert.equal(writes,1);
  assert.equal(vm.runInContext('handle(SECRET,{base:2,data:{}},4).ok',d),true);assert.equal(writes,2);
  current={ver:3,data:{schemaVersion:5,p:{},tasks:{}}};
  assert.equal(vm.runInContext('handle(SECRET,null,4).error',d),'upgrade');
  assert.equal(vm.runInContext('handle(SECRET,{base:3,data:{}},4).error',d),'upgrade');assert.equal(writes,2);
  assert.equal(vm.runInContext('handle(SECRET,{base:3,data:{}},5).ok',d),true);assert.equal(writes,3);
  current={ver:4,data:{schemaVersion:6,p:{},tasks:{}}};
  assert.equal(vm.runInContext('handle(SECRET,null,5).error',d),'upgrade');
  assert.equal(vm.runInContext('handle(SECRET,{base:4,data:{}},5).error',d),'upgrade');assert.equal(writes,3);
  assert.equal(vm.runInContext('handle(SECRET,{base:4,data:{}},6).ok',d),true);assert.equal(writes,4);
  current={ver:1,data:{p:{}}};assert.equal(vm.runInContext('handle(SECRET,null,0).ver',d),1);
});

function addRecipe(a,title='김치볶음밥'){
  a.run('openApp("recipes");openRecipeSheet()');a.el('rc-title').value=title;
  a.el('rc-ingredients').value='김치 100g\n밥 1공기';a.el('rc-steps').value='김치를 볶아요.\n밥을 넣어요.';a.el('rc-tags').value='한식, 간단 요리';
  a.run('saveRecipe()');return a.run('recipeItems().at(-1).id');
}
test('recipe app preserves old data and uses only its own navigation',()=>{
  const a=app();addPurchase(a);const purchase=a.json('cur().tx');
  a.run('openApp("recipes")');assert.equal(a.el('recipeNav').hidden,false);assert.equal(a.el('recipeHeader').hidden,false);
  assert.equal(a.el('ledgerNav').hidden,true);assert.deepEqual(a.json('S.recipes'),{});
  assert.deepEqual(a.json('cur().tx'),purchase);assert.equal(a.run('PLATFORM_APPS.some(app=>app.id==="recipes")'),true);
});
test('recipes save, edit and reload with source, text and photos included in shared state',()=>{
  const a=app(),id=addRecipe(a);a.run(`openRecipeSheet('${id}')`);a.el('rc-source').value='가족 노트';a.el('rc-url').value='https://example.com/recipe';
  a.el('rc-original').value='가져온 원문';a.run(`recipeDraftImages=['data:image/png;base64,aGVsbG8='];saveRecipe()`);
  assert.equal(a.run('currentAppRoute.section'),id);const b=app(a.json('S'));
  assert.equal(b.run(`S.recipes['${id}'].source`),'가족 노트');assert.equal(b.run(`S.recipes['${id}'].images.length`),1);
  assert.equal(b.run('recipeItems().length'),1);assert.equal(b.run('S.schemaVersion'),6);
  b.run(`openApp('recipes','${id}')`);assert.ok(b.el('view').innerHTML.includes('가져온 원문'));assert.ok(b.el('view').innerHTML.includes('rel="noopener noreferrer"'));
});
test('recipe search covers ingredients, source and tags and favorites filter independently',()=>{
  const a=app(),id=addRecipe(a);addRecipe(a,'우유 푸딩');a.run(`S.recipes['${id}'].source='엄마';S.recipes['${id}'].favorite=true;openApp('recipes','favorites')`);
  assert.equal(a.run('recipeResults().length'),1);a.run(`recipeQuery='김치'`);assert.equal(a.run('recipeResults().length'),1);
  a.run(`recipeQuery='엄마'`);assert.equal(a.run('recipeResults().length'),1);a.run(`recipeQuery='없는 재료'`);assert.equal(a.run('recipeResults().length'),0);
  a.run(`recipeQuery='';recipeTag='간단 요리';openApp('recipes')`);assert.equal(a.run('recipeResults().length'),2);
});
test('recipe paste splits labeled sections and keeps original unstructured text unchanged',()=>{
  const a=app();a.run('openRecipeSheet()');a.el('rc-original').value='김치볶음밥\n[재료]\n김치 100g\n밥 1공기\n[만드는 법]\n1. 김치를 볶아요.\n2. 밥을 넣어요.';a.run('splitRecipeText()');
  assert.equal(a.el('rc-ingredients').value,'김치 100g\n밥 1공기');assert.equal(a.el('rc-steps').value,'1. 김치를 볶아요.\n2. 밥을 넣어요.');
  a.el('rc-original').value='제목 없는 복사한 글';a.run('splitRecipeText()');assert.equal(a.el('rc-original').value,'제목 없는 복사한 글');assert.ok(a.el('rcNotice').textContent.includes('찾지 못했어요'));
});
test('recipe title and safe URL validation prevent invalid saves and escape all displayed text',()=>{
  const a=app();a.run('openRecipeSheet();saveRecipe()');assert.equal(a.run('recipeItems().length'),0);
  a.el('rc-title').value='<img src=x onerror=alert(1)>';a.el('rc-url').value='javascript:alert(1)';a.run('saveRecipe()');assert.equal(a.run('recipeItems().length'),0);
  a.el('rc-url').value='https://example.com';a.run('saveRecipe()');assert.equal(a.run('recipeItems().length'),1);
  assert.ok(a.el('view').innerHTML.includes('&lt;img'));assert.ok(!a.el('view').innerHTML.includes('<img src=x'));
  assert.throws(()=>a.run(`prepareRecipeData({recipes:{bad:{id:'bad',title:'x',url:'javascript:alert(1)'}}})`));
  assert.throws(()=>a.run(`prepareRecipeData({recipes:{bad:{id:'bad',title:'x',images:['data:image/svg+xml;base64,aGVsbG8=']}}})`));
  assert.throws(()=>a.run(`prepareRecipeData({recipes:JSON.parse('{"__proto__":{"id":"__proto__","title":"x"}}')})`));
  assert.throws(()=>a.run(`prepareRecipeData({recipes:[]})`));
});
test('recipe back protects unsaved text and photos and restores list filters',()=>{
  const a=app();a.run(`openApp('recipes','favorites');recipeQuery='김치';openRecipeSheet()`);a.el('rc-title').value='작성 중';
  a.context.confirm=()=>false;a.run('window.history.back()');assert.equal(a.el('recipeSheet').classList.contains('show'),true);assert.equal(a.el('rc-title').value,'작성 중');
  a.run('openPlatform()');assert.equal(a.run('activeApp'),'recipes');
  a.context.confirm=()=>true;a.run('window.history.back()');assert.equal(a.el('recipeSheet').classList.contains('show'),false);assert.equal(a.run('recipeQuery'),'김치');assert.equal(a.run('currentAppRoute.section'),'favorites');
  a.run(`openRecipeSheet();recipeDraftImages=['data:image/png;base64,aGVsbG8=']`);a.context.confirm=()=>false;a.run('closeRecipeSheet()');assert.equal(a.el('recipeSheet').classList.contains('show'),true);
});
test('recipe saving and deletion consume dialog history and deleted editors cannot restore',()=>{
  const a=app(),id=addRecipe(a);a.run(`openRecipeSheet('${id}');deleteRecipe()`);assert.equal(a.run('recipeItems().length'),0);assert.equal(a.run('activeApp'),'recipes');
  a.run('window.history.back();window.history.forward()');assert.equal(a.el('recipeSheet').classList.contains('show'),false);
});
test('recipe save failure retains editor draft and rolls back memory and favorite state',()=>{
  const a=app(),id=addRecipe(a);a.run(`openRecipeSheet('${id}')`);a.el('rc-title').value='저장 실패한 제목';
  a.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError')};a.run('saveRecipe()');
  assert.equal(a.run(`S.recipes['${id}'].title`),'김치볶음밥');assert.equal(a.el('rc-title').value,'저장 실패한 제목');assert.equal(a.el('recipeSheet').classList.contains('show'),true);
  a.run(`toggleRecipeFavorite('${id}')`);assert.equal(a.run(`S.recipes['${id}'].favorite`),false);
});
test('recipe sync combines additions, field edits and deletion without changing linked purchases',()=>{
  const a=app(),id=addRecipe(a);addPurchase(a);const base=a.json('S'),left=clone(base),right=clone(base);
  left.recipes[id].notes='소금 적게';right.recipes[id].title='새 이름';right.recipes.remote={...right.recipes[id],id:'remote'};
  a.context.base=base;a.context.left=left;a.context.right=right;const merged=a.json('merge3(JSON.stringify(base),left,right)');
  assert.equal(merged.recipes[id].notes,'소금 적게');assert.equal(merged.recipes[id].title,'새 이름');assert.equal(Object.keys(merged.recipes).length,2);assert.deepEqual(merged.p,base.p);
  delete left.recipes[id];right.recipes[id]=clone(base.recipes[id]);assert.equal(a.run(`merge3(JSON.stringify(base),left,right).recipes['${id}']`),undefined);
});
test('backup import and remote adoption keep existing records when larger recipe data cannot be stored',()=>{
  const a=app();addRecipe(a);addPurchase(a);const before=a.json('S');
  a.context.FileReader=class{readAsText(file){this.result=file;this.onload()}};
  a.el('imp').files=[JSON.stringify({p:{},recipes:{remote:{id:'remote',title:'더 큰 사진 백업'}}})];
  a.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError')};a.run(`importData($('imp'))`);assert.deepEqual(a.json('S'),before);
  a.context.remote={ver:9,data:{p:{},recipes:{remote:{id:'remote',title:'다른 기기의 사진'}}}};
  assert.equal(a.run('adopt(remote)'),false);assert.deepEqual(a.json('S'),before);assert.notEqual(a.run('SY.ver'),9);
});
test('a full storage clears a stale merge baseline rather than keeping the wrong synced version',()=>{
  const a=app();a.memory.set('my-gagyebu-base','outdated');a.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError')};
  a.run('setBase("new baseline")');assert.equal(a.memory.has('my-gagyebu-base'),false);
});
test('recipes without a category stay uncategorized without rewriting legacy records',()=>{
  const initial={p:{},recipes:{old:{id:'old',title:'예전 레시피',tags:'간단 요리'}}},a=app(initial);
  a.run(`openApp('recipes');recipeCategory='uncategorized'`);assert.equal(a.run('recipeResults().length'),1);
  assert.equal(a.run(`recipeCategoryOf(S.recipes.old)`),'');assert.equal(Object.hasOwn(initial.recipes.old,'category'),false);
  assert.ok(a.run('recipePage()').includes('미분류'));a.run(`openRecipeSheet('old')`);assert.equal(a.el('rc-category').value,'');
});
test('custom recipe categories survive reload and become reusable escaped choices',()=>{
  const a=app(),id=addRecipe(a),name='나만의 <요리> & 음료';a.run(`openRecipeSheet('${id}')`);a.el('rc-category').value='  '+name+'  ';a.run('saveRecipe()');
  const b=app(a.json('S'));assert.equal(b.run(`S.recipes['${id}'].category`),name);b.run(`openRecipeSheet('${id}')`);
  assert.equal(b.el('rc-category').value,name);assert.ok(b.el('rcCategoryOptions').innerHTML.includes('나만의 &lt;요리&gt; &amp; 음료'));
  assert.equal(b.json('recipeCategories()').filter(value=>value===name).length,1);
  assert.throws(()=>b.run(`prepareRecipeData({recipes:{bad:{id:'bad',title:'x',category:[]}}})`));
});
test('category filters combine with search, tags and favorites and distinguish custom names from special options',()=>{
  const a=app(),food=addRecipe(a),drink=addRecipe(a,'하이볼'),custom=addRecipe(a,'실험 음료');
  a.run(`S.recipes['${food}'].category='한식';S.recipes['${drink}'].category='칵테일';S.recipes['${drink}'].favorite=true;S.recipes['${custom}'].category='uncategorized';recipeCategory='category:칵테일'`);
  assert.deepEqual(a.json('recipeResults().map(item=>item.id)'),[drink]);a.run(`recipeTag='간단 요리';recipeQuery='칵테일';openApp('recipes','favorites')`);assert.equal(a.run('recipeResults().length'),1);
  a.run(`recipeQuery='볶음밥'`);assert.equal(a.run('recipeResults().length'),0);a.run(`recipeQuery='';recipeTag='';openApp('recipes');recipeCategory='category:uncategorized'`);
  assert.deepEqual(a.json('recipeResults().map(item=>item.id)'),[custom]);a.run(`recipeCategory='uncategorized'`);assert.equal(a.run('recipeResults().length'),0);
  a.run(`delete S.recipes['${food}'].category`);assert.deepEqual(a.json('recipeResults().map(item=>item.id)'),[food]);
});
test('category-only changes are protected on Back and roll back if storage is full',()=>{
  const a=app(),id=addRecipe(a);a.run(`openRecipeSheet('${id}')`);a.el('rc-category').value='한식';a.context.confirm=()=>false;a.run('window.history.back()');
  assert.equal(a.el('recipeSheet').classList.contains('show'),true);assert.equal(a.el('rc-category').value,'한식');
  a.context.localStorage.setItem=()=>{throw new Error('QuotaExceededError')};a.run('saveRecipe()');assert.equal(a.run(`S.recipes['${id}'].category`),'');assert.equal(a.el('rc-category').value,'한식');
});
test('recipe sync preserves category edits alongside notes from another device',()=>{
  const a=app(),id=addRecipe(a),base=a.json('S'),left=clone(base),right=clone(base);
  left.recipes[id].category='퓨전';right.recipes[id].notes='두 기기의 수정';a.context.base=base;a.context.left=left;a.context.right=right;
  const merged=a.json('merge3(JSON.stringify(base),left,right)'),b=app(merged);assert.equal(b.run(`S.recipes['${id}'].category`),'퓨전');assert.equal(b.run(`S.recipes['${id}'].notes`),'두 기기의 수정');
});

function addTask(a,title='병원 예약',date='',time=''){
  a.run(`openApp('tasks','inbox');openTaskSheet()`);a.el('tkTitle').value=title;a.el('tkDate').value=date;a.el('tkTime').value=time;a.el('tkNotes').value='준비물과 장소 메모';a.run('saveTask()');return a.run('taskItems().at(-1).id');
}
function addRangeTask(a,title,start,end){
  a.run(`openApp('tasks','calendar');openTaskSheet()`);a.el('tkTitle').value=title;a.el('tkDate').value=start;a.el('tkEndDate').value=end;a.run('saveTask()');return a.run('taskItems().at(-1).id');
}
test('legacy single-day tasks keep their data and new ranges save, reopen and become undated notes',()=>{
  const legacy={id:'legacy',title:'예전 일정',date:'2026-11-23',time:'14:00'},a=app({p:{},tasks:{legacy}});assert.deepEqual(a.json('S.tasks.legacy'),legacy);assert.equal(a.run(`taskEndDate(S.tasks.legacy)`),legacy.date);
  const id=addRangeTask(a,'이틀 일정','2026-11-23','2026-11-24'),b=app(a.json('S'));b.run(`openTaskSheet('${id}')`);assert.equal(b.el('tkDate').value,'2026-11-23');assert.equal(b.el('tkEndDate').value,'2026-11-24');
  b.el('tkDate').value='';b.run('syncTaskTime();saveTask()');assert.equal(b.run(`S.tasks['${id}'].endDate`),'');assert.equal(b.run(`S.tasks['${id}'].date`),'');assert.equal(b.el('tkEndDate').disabled,true);
});
test('Korean holidays show names without creating tasks or hiding real appointments',()=>{
  const a=app();
  a.run("openTaskCalendarDay('2027-02-09')");
  assert.match(a.el('view').innerHTML,/설날 대체공휴일/);
  assert.equal(a.run('taskItems().length'),0);
  assert.equal(a.run("koreanHolidays['2026-07-17']"),'제헌절');
  assert.equal(a.run("koreanHolidays['2027-05-03']"),'노동절 대체공휴일');
  assert.equal(a.run("koreanHolidays['2026-09-28']"),undefined);
  assert.equal(a.run("koreanHolidays['2028-10-03']"),'개천절 · 추석');
  addTask(a,'새해 모임','2027-01-01');
  assert.match(a.run("taskOverviewMonth='2027-01';taskCalendar(true)"),/신정, 전체 1건, 완료 0건/);
  assert.match(a.run('taskCalendar()'),/신정, 전체 1건, 완료 0건/);
});
test('D-Day uses local dates, preserves the marker in backups and edits the same event',()=>{
  const a=app();
  a.context.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-31T12:00:00']))}};
  const id=addTask(a,'새해','2027-01-01');
  a.run(`openTaskSheet('${id}');$('tkDday').checked=true;saveTask()`);
  assert.equal(a.run('currentAppRoute.section'),'dday');
  assert.equal(a.run('taskItems().length'),1);
  assert.match(a.el('view').innerHTML,/D-1/);
  a.run("openTaskSheet();$('tkTitle').value='연말';saveTask()");
  assert.equal(a.run('taskItems().at(-1).dday'),true);
  assert.match(a.el('view').innerHTML,/class="dday-count due"/);
  const b=app(a.json('S'));
  assert.equal(b.run(`S.tasks['${id}'].dday`),true);
  assert.equal(b.run('ddayLabel(-42)'),'D+42');
  b.run(`openTaskSheet('${id}');$('tkDate').value='';syncTaskTime();saveTask()`);
  assert.equal(b.run(`S.tasks['${id}'].dday`),false);
});
test('widget receives sync state changes even if calendar is unchanged',()=>{
  const states=[];
  const a=app(undefined,false,{addListener(){},async updateCalendar(value){states.push(value)}});
  a.run("SY={url:'test',key:'test',ver:30};saveSY()");
  assert.equal(states.at(-1).version,'30');
  a.run('SY.dirty=true;saveSY()');
  assert.equal(states.at(-1).dirty,true);
  a.run('disconnect()');
  assert.equal(states.at(-1).source,'');
  assert.equal(states.at(-1).secret,'');
});
test('range membership and rendered calendars include both endpoints, leap days and year boundaries',()=>{
  const a=app(),id=addRangeTask(a,'윤년 일정','2024-02-28','2024-03-01');
  for(const date of ['2024-02-28','2024-02-29','2024-03-01'])assert.equal(a.run(`taskOnDate(S.tasks['${id}'],'${date}')`),true);
  assert.equal(a.run(`taskOnDate(S.tasks['${id}'],'2024-03-02')`),false);
  a.run(`taskMonth='2024-02';taskDay='2024-02-29';openApp('tasks','calendar')`);assert.ok(a.run('taskCalendar()').includes('aria-label="2024-02-29, 전체 1건, 완료 0건"'));assert.ok(a.el('view').innerHTML.includes('윤년 일정'));
  a.run(`taskMonth='2024-03';taskDay='2024-03-01';render()`);assert.ok(a.run('taskCalendar()').includes('aria-label="2024-03-01, 삼일절, 전체 1건, 완료 0건"'));
  const across=addRangeTask(a,'연말 일정','2026-12-31','2027-01-02');assert.ok(a.run(`taskDateLabel(S.tasks['${across}'])`).includes('2027년'));assert.equal(a.run(`taskOnDate(S.tasks['${across}'],'2027-01-01')`),true);
});
test('today and home alerts show ranges as ongoing until their inclusive end date and count events once',()=>{
  const a=app();a.context.Date=class extends Date{constructor(...args){super(...(args.length?args:['2027-01-01T12:00:00']))}};
  const id=addRangeTask(a,'진행하는 일정','2026-12-31','2027-01-02');addRangeTask(a,'종료일이 오늘','2026-12-30','2027-01-01');addRangeTask(a,'지난 일정','2026-12-29','2026-12-31');addRangeTask(a,'다가올 일정','2027-01-03','2027-01-05');
  a.run(`openApp('tasks','today')`);assert.ok(a.el('view').innerHTML.includes('진행 중'));assert.equal(a.run(`taskIsPast(S.tasks['${id}'])`),false);
  const alerts=a.json('taskPlatformAlerts()');assert.equal(alerts.length,2);assert.ok(alerts[0].text.includes('오늘 할 일·일정 2건'));assert.ok(alerts[0].text.includes('기한 지난 일 1건'));assert.ok(alerts[1].text.includes('예정 일정 1건'));assert.ok(alerts[1].text.includes('01/03 ~ 01/05'));
  a.context.Date=class extends Date{constructor(...args){super(...(args.length?args:['2027-01-03T12:00:00']))}};assert.equal(a.run(`taskIsPast(S.tasks['${id}'])`),true);
});
test('range validation rejects inverted dates, impossible end dates and ends without starts',()=>{
  const a=app();for(const item of [{date:'2026-11-23',endDate:'2026-11-22'},{endDate:'2026-11-24'},{date:'2026-02-01',endDate:'2026-02-30'},{date:'2026-11-23',endDate:[] }]){
    a.context.invalid={p:{},tasks:{x:{id:'x',title:'x',...item}}};assert.throws(()=>a.run('prepareSharedData(invalid)'));
  }
  a.run(`openApp('tasks');openTaskSheet()`);a.el('tkTitle').value='잘못된 기간';a.el('tkDate').value='2026-11-23';a.el('tkEndDate').value='2026-11-22';a.run('saveTask()');assert.equal(a.run('taskItems().length'),0);assert.ok(a.el('tkNotice').textContent.includes('종료일'));
  a.el('tkEndDate').value='2026-11-23';a.run('saveTask()');assert.equal(a.run('taskItems().length'),1);
});
test('completion and undo apply to the whole range and keep every date visible',()=>{
  const a=app(),id=addRangeTask(a,'기간 일정','2026-11-23','2026-11-25');a.run(`taskMonth='2026-11';toggleTask('${id}')`);assert.equal(a.run('taskCalendar()').split('✓1건').length-1,3);
  a.run(`toggleTask('${id}')`);for(const date of ['2026-11-23','2026-11-24','2026-11-25'])assert.ok(a.run('taskCalendar()').includes(`aria-label="${date}, 전체 1건, 완료 0건"`));
});
test('end-date-only drafts are protected by Back and preserved if saving fails',()=>{
  const a=app(),id=addRangeTask(a,'기간','2026-11-23','2026-11-24');a.run(`openTaskSheet('${id}')`);a.el('tkEndDate').value='2026-11-25';a.context.confirm=()=>false;a.run('window.history.back()');assert.equal(a.el('taskSheet').classList.contains('show'),true);assert.equal(a.el('tkEndDate').value,'2026-11-25');
  a.context.localStorage.setItem=()=>{throw Error('full')};a.run('saveTask()');assert.equal(a.run(`S.tasks['${id}'].endDate`),'2026-11-24');assert.equal(a.el('tkEndDate').value,'2026-11-25');
});
test('range sync keeps coherent schedules while combining completion and notes from another device',()=>{
  const a=app(),id=addRangeTask(a,'기간','2026-11-23','2026-11-25'),base=a.json('S'),left=clone(base),right=clone(base);
  left.tasks[id].date='2026-12-01';left.tasks[id].endDate='2026-12-03';right.tasks[id].date='2026-11-20';right.tasks[id].endDate='2026-11-21';right.tasks[id].notes='다른 기기 메모';right.tasks[id].done=true;
  a.context.base=base;a.context.left=left;a.context.right=right;const merged=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(merged.tasks[id].date,'2026-12-01');assert.equal(merged.tasks[id].endDate,'2026-12-03');assert.equal(merged.tasks[id].notes,'다른 기기 메모');assert.equal(merged.tasks[id].done,true);assert.equal(app(merged).run('taskItems().length'),1);
});
test('range backups round trip and malformed imports leave existing records untouched',()=>{
  const a=app(),id=addRangeTask(a,'백업 기간','2026-11-23','2026-11-24'),saved=a.json('S');a.context.FileReader=class{readAsText(file){this.result=file;this.onload()}};
  a.run('S.tasks={}');a.el('imp').files=[JSON.stringify(saved)];a.run(`importData($('imp'))`);assert.equal(a.run(`S.tasks['${id}'].endDate`),'2026-11-24');
  const bad=clone(saved);bad.tasks[id].endDate='2026-11-01';a.el('imp').files=[JSON.stringify(bad)];a.run(`importData($('imp'))`);assert.deepEqual(a.json('S'),saved);
});
test('task migration preserves legacy apps and app routes only expose task navigation',()=>{
  const a=app();addPurchase(a);addRecipe(a);const ledger=a.json('S.p'),recipes=a.json('S.recipes');
  assert.deepEqual(a.json('S.tasks'),{});a.run(`openApp('tasks')`);
  assert.equal(a.el('taskNav').hidden,false);assert.equal(a.el('taskHeader').hidden,false);assert.equal(a.el('recipeNav').hidden,true);assert.equal(a.el('ledgerNav').hidden,true);
  assert.deepEqual(a.json('S.p'),ledger);assert.deepEqual(a.json('S.recipes'),recipes);
  a.run(`window.location.hash='#tasks/calendar';restoreAppRoute()`);assert.equal(a.run('currentAppRoute.section'),'calendar');
  a.run(`openApp('tasks','invalid')`);assert.equal(a.run('currentAppRoute.section'),'today');
});
test('undated notes and timed events save, edit, complete, undo and reload',()=>{
  const a=app(),note=addTask(a),event=addTask(a,'약속','2026-11-20','14:30');
  assert.equal(a.run('currentAppRoute.section'),'calendar');assert.equal(a.run('taskDay'),'2026-11-20');
  a.run(`openTaskSheet('${note}')`);a.el('tkDate').value='2026-11-21';a.el('tkImportant').checked=true;a.run('saveTask()');
  assert.equal(a.run(`S.tasks['${note}'].important`),true);a.run(`toggleTask('${event}')`);assert.equal(a.run(`S.tasks['${event}'].done`),true);
  a.run(`openApp('tasks','done')`);assert.ok(a.el('view').innerHTML.includes('약속'));a.run(`toggleTask('${event}')`);assert.equal(a.run(`S.tasks['${event}'].done`),false);
  const b=app(a.json('S'));assert.equal(b.run(`S.tasks['${event}'].time`),'14:30');assert.equal(b.run(`S.tasks['${note}'].date`),'2026-11-21');
  b.run(`openTaskSheet('${event}')`);b.el('tkDate').value='';b.run('syncTaskTime();saveTask()');assert.equal(b.run(`S.tasks['${event}'].time`),'');assert.equal(b.run('currentAppRoute.section'),'inbox');
});
test('home task alerts exclude completed, undated and distant future work and open the today page',()=>{
  const a=app(),date=a.run('today()'),id=addTask(a,'오늘 일',date);addTask(a,'밀린 일','2020-01-01');addTask(a,'언젠가');addTask(a,'먼 미래','2999-01-01');
  const alerts=a.json('taskPlatformAlerts()');assert.equal(alerts.length,1);assert.ok(alerts[0].text.includes('기한 지난 일 1건'));assert.ok(alerts[0].text.includes('오늘 할 일·일정 1건'));
  a.run(`toggleTask('${id}');openPlatform()`);assert.ok(!a.el('view').innerHTML.includes('오늘 할 일·일정 1건'));assert.ok(a.el('view').innerHTML.includes('platformTaskAlert'));
});
test('upcoming home alerts include tomorrow through day three across year boundaries and clear stale search on opening',()=>{
  const a=app();a.context.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-30T12:00:00']))}};
  const done=addTask(a,'완료한 약속','2027-01-01');a.run(`toggleTask('${done}')`);
  addTask(a,'내일 약속','2026-12-31');addTask(a,'3일 뒤 약속','2027-01-02');addTask(a,'4일 뒤 약속','2027-01-03');addTask(a,'날짜 없음');
  const alerts=a.json('taskPlatformAlerts()');assert.equal(alerts.length,1);assert.equal(alerts[0].id,'platformUpcomingTaskAlert');assert.ok(alerts[0].text.includes('3일 이내 예정 일정 2건'));assert.ok(alerts[0].text.includes('12/31 내일 약속'));
  a.run(`openPlatform();taskQuery='없는 검색';openPlatformAlert('tasks','today')`);assert.equal(a.run('taskQuery'),'');assert.equal(a.run('activeApp'),'tasks');assert.ok(a.el('view').innerHTML.includes('3일 뒤 약속'));
});
test('platform app order normalizes unknown and duplicate ids and appends newly registered apps',()=>{
  const a=app({p:{},appOrder:['tasks','fridge','unknown','tasks','ledger',null]});
  assert.deepEqual(a.json('platformAppIds()'),['tasks','ledger','recipes']);assert.equal(a.run(`orderedPlatformApps()[0].name`),'할 일·일정');
  a.run(`S.appOrder='invalid'`);assert.deepEqual(a.json('platformAppIds()'),['ledger','recipes','tasks']);
});
test('reordering apps persists in shared data and rolls back when storage fails',()=>{
  const a=app();addTask(a);const tasks=a.json('S.tasks');a.run(`openPlatform();togglePlatformEditing();movePlatformApp('tasks',-1)`);
  assert.deepEqual(a.json('S.appOrder'),['ledger','tasks','recipes']);assert.deepEqual(a.json('S.tasks'),tasks);
  const b=app(a.json('S'));assert.deepEqual(b.json('platformAppIds()'),['ledger','tasks','recipes']);assert.ok(!b.el('view').innerHTML.includes('app-move-controls'));
  b.run(`togglePlatformEditing()`);const before=b.json('S.appOrder');b.context.localStorage.setItem=()=>{throw Error('full')};b.run(`movePlatformApp('tasks',-1)`);assert.deepEqual(b.json('S.appOrder'),before);
  b.run(`openApp('tasks')`);assert.equal(b.run('platformEditing'),false);
});
test('app order survives backup import and sync alongside task edits',()=>{
  const a=app(),id=addTask(a),base=a.json('S'),left=clone(base),right=clone(base);left.appOrder=['tasks','ledger','recipes'];right.tasks[id].notes='다른 기기 메모';
  a.context.base=base;a.context.left=left;a.context.right=right;const merged=a.json('merge3(JSON.stringify(base),left,right)');assert.deepEqual(merged.appOrder,left.appOrder);assert.equal(merged.tasks[id].notes,'다른 기기 메모');
  a.context.FileReader=class{readAsText(file){this.result=file;this.onload()}};a.el('imp').files=[JSON.stringify(merged)];a.run(`importData($('imp'))`);assert.equal(a.run('platformAppIds()[0]'),'tasks');
});
test('calendar handles leap years, month boundaries and task counts independently of ledger periods',()=>{
  const a=app();addTask(a,'윤일','2024-02-29');a.run(`openApp('tasks','calendar')`);
  assert.equal((a.run('taskCalendar()').match(/aria-label="2024-02-\d{2}/g)||[]).length,29);
  assert.ok(a.run('taskCalendar()').includes('전체 1건, 완료 0건'));a.run('moveTaskMonth(1)');assert.equal(a.run('taskDay'),'2024-03-01');a.run(`taskMonth='2026-12';moveTaskMonth(1)`);assert.equal(a.run('taskMonth'),'2027-01');
  const before=a.json('S.tasks');a.run('movePeriod(-1)');assert.deepEqual(a.json('S.tasks'),before);
});
test('task drafts are protected on app navigation and native Back and deleted tasks cannot reopen',()=>{
  const a=app(),id=addTask(a);a.run(`openApp('tasks','inbox');openTaskSheet('${id}')`);a.el('tkNotes').value='아직 저장 안 함';a.context.confirm=()=>false;
  a.run('openPlatform()');assert.equal(a.run('activeApp'),'tasks');a.run('window.history.back()');assert.equal(a.el('taskSheet').classList.contains('show'),true);assert.equal(a.el('tkNotes').value,'아직 저장 안 함');
  a.context.confirm=()=>true;a.run('window.history.back()');assert.equal(a.el('taskSheet').classList.contains('show'),false);a.run('window.history.forward()');assert.equal(a.run('taskEditId'),id);
  a.run('deleteTask();window.history.forward()');assert.equal(a.el('taskSheet').classList.contains('show'),false);assert.equal(a.run('taskItems().length'),0);
});
test('task save, completion and deletion failures roll back memory and retain drafts',()=>{
  const a=app(),id=addTask(a),before=a.json('S.tasks');a.run(`openTaskSheet('${id}')`);a.el('tkTitle').value='실패할 수정';a.context.localStorage.setItem=()=>{throw Error('full')};
  a.run('saveTask()');assert.deepEqual(a.json('S.tasks'),before);assert.equal(a.el('taskSheet').classList.contains('show'),true);assert.equal(a.el('tkTitle').value,'실패할 수정');
  a.run(`toggleTask('${id}');deleteTask()`);assert.deepEqual(a.json('S.tasks'),before);
});
test('task validation rejects impossible dates, unsafe ids and malformed fields and escapes notes',()=>{
  const a=app();assert.equal(a.run(`validTaskDate('2024-02-29')`),true);assert.equal(a.run(`validTaskDate('2026-02-29')`),false);
  for(const tasks of [[],{x:{id:'x',title:'x',date:'2026-02-30'}},{x:{id:'x',title:'x',time:'09:00'}},{x:{id:'x',title:'x',date:'2026-11-01',time:'24:00'}},{x:{id:'x',title:'x',done:'false'}},{x:{id:'x',title:'x',notes:[]}},JSON.parse('{"__proto__":{"id":"__proto__","title":"x"}}')]){
    a.context.invalid={p:{},tasks};assert.throws(()=>a.run('prepareSharedData(invalid)'));
  }
  const id=addTask(a,'<img src=x onerror=alert(1)>');a.run(`S.tasks['${id}'].notes='<script>bad</script>';openApp('tasks','inbox')`);
  assert.ok(!a.el('view').innerHTML.includes('<script>'));assert.ok(a.el('view').innerHTML.includes('&lt;img'));a.run(`taskQuery='준비물'`);assert.equal(a.run(`taskItems().filter(taskMatches).length`),0);
});
test('task sync merges distinct additions, completion with remote notes and intentional deletion',()=>{
  const a=app(),id=addTask(a);addPurchase(a);const base=a.json('S'),left=clone(base),right=clone(base);
  left.tasks[id].done=true;left.tasks[id].completedAt='2026-11-16T10:00:00Z';right.tasks[id].notes='다른 기기 메모';right.tasks.remote={id:'remote',title:'새로운 일'};
  a.context.base=base;a.context.left=left;a.context.right=right;const merged=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(merged.tasks[id].done,true);assert.equal(merged.tasks[id].notes,'다른 기기 메모');assert.equal(Object.keys(merged.tasks).length,2);assert.deepEqual(merged.p,base.p);
  assert.equal(app(merged).run('taskItems().length'),2);delete left.tasks[id];right.tasks[id]=clone(base.tasks[id]);assert.equal(a.run(`merge3(JSON.stringify(base),left,right).tasks['${id}']`),undefined);
});
test('task backup import round trips and legacy backup explicitly replaces all app records',()=>{
  const a=app(),id=addTask(a),saved=JSON.stringify(a.json('S'));a.context.FileReader=class{readAsText(file){this.result=file;this.onload()}};
  a.run('S.tasks={}');a.el('imp').files=[saved];a.run(`importData($('imp'))`);assert.equal(a.run(`S.tasks['${id}'].title`),'병원 예약');
  a.el('imp').files=[JSON.stringify({p:{}})];a.run(`importData($('imp'))`);assert.deepEqual(a.json('S.tasks'),{});
});

test('the new rice bowl is added once to an existing collection without restoring deleted recipes',()=>{
  const previous={p:{},recipeCollections:['recipes_doc_20261116'],recipes:{}};
  const a=app(previous,true);
  const recipe=a.json('recipeItems()[0]');
  assert.equal(a.run('recipeItems().length'),1);
  assert.equal(recipe.title,'회덮밥');
  assert.equal(recipe.servings,'1인분');
  assert.match(recipe.ingredients,/부시리 필렛 — 125g\n밥 — 200g/);
  assert.equal(recipe.ingredients.split('\n').length,14);
  assert.equal(recipe.steps.split('\n').length,6);
  a.run('delete S.recipes.doc_20261228_01;save()');
  assert.equal(app(a.json('S'),true).run('recipeItems().length'),0);
});
test('document collection adds 30 complete recipes once and preserves source uncertainty and variants',()=>{
  const a=app(undefined,true);assert.equal(a.run('recipeItems().length'),30);
  assert.equal(a.run(`recipeItems().filter(item=>item.category==='한식').length`),8);assert.equal(a.run(`recipeItems().filter(item=>item.category==='칵테일').length`),22);
  assert.equal(a.json('S.recipes.doc_20261116_07.steps').split('\n').length,7);
  assert.equal(a.run(`recipeSourceURLs(S.recipes.doc_20261116_02).length`),3);
  assert.equal(a.run(`S.recipes.doc_20261116_27.ingredients.includes('진 — 1')`),true);
  assert.equal(a.run(`S.recipes.doc_20261116_10.steps`),'확인 필요 (원문에 만드는 법 없음)');
  assert.equal(a.run(`recipeItems().filter(item=>item.title.startsWith('코스모폴리탄')).length`),3);
  const b=app(a.json('S'),true);assert.equal(b.run('recipeItems().length'),30);assert.equal(b.run('recipeCollectionPending'),false);
});
test('document collection never overwrites same-title recipes or restores edited and deleted records',()=>{
  const initial={p:{},recipes:{mine:{id:'mine',title:'제육볶음 양념',notes:'내가 고친 양념'}}},a=app(initial,true);
  assert.equal(a.run('recipeItems().length'),30);assert.equal(a.run(`S.recipes.mine.notes`),'내가 고친 양념');assert.equal(a.run('S.recipes.doc_20261116_01'),undefined);
  a.run(`S.recipes.doc_20261116_02.title='내 볶음김치';delete S.recipes.doc_20261116_03;save()`);
  const b=app(a.json('S'),true);assert.equal(b.run('recipeItems().length'),29);assert.equal(b.run(`S.recipes.doc_20261116_02.title`),'내 볶음김치');assert.equal(b.run('S.recipes.doc_20261116_03'),undefined);
});
test('legacy backup restore and reset stay empty after reload instead of reimporting the collection',()=>{
  const a=app(undefined,true);a.context.FileReader=class{readAsText(file){this.result=file;this.onload()}};a.el('imp').files=[JSON.stringify({p:{}})];a.run(`importData($('imp'))`);
  assert.equal(app(a.json('S'),true).run('recipeItems().length'),0);
  const b=app(undefined,true);b.run('resetAll()');assert.equal(app(b.json('S'),true).run('recipeItems().length'),0);
});
test('structured pasted recipes fill metadata and all sources without inventing absent links or changing units',()=>{
  const a=app();a.run('openRecipeSheet()');a.el('rc-original').value='레시피 제목: 칵테일 예시\n분류: 칵테일\n인분: 1잔\n조리 시간: 확인 필요\n출처 링크: example.com/a, https://example.org/b\n메모: 원래 단위 확인 필요\n[재료]\n진 — 1 (단위 확인 필요)\n[만드는 법]\n확인 필요';a.run('splitRecipeText();saveRecipe()');
  const r=a.json('recipeItems()[0]');assert.equal(r.servings,'1잔');assert.equal(r.duration,'확인 필요');assert.equal(r.category,'칵테일');assert.equal(r.reviewNeeded,true);assert.equal(r.ingredients,'진 — 1 (단위 확인 필요)');assert.equal(r.url,'https://example.com/a');assert.equal(r.references,'https://example.org/b');
  a.run('openRecipeSheet()');a.el('rc-original').value='레시피 제목: 출처 없는 요리\n출처 링크: 없음 (첨부 파일)\n[재료]\n밥';a.run('splitRecipeText()');assert.equal(a.el('rc-url').value,'');
});
test('review status, servings and references survive sync and drafts reject unsafe extra source links',()=>{
  const a=app(),id=addRecipe(a);a.run(`openRecipeSheet('${id}')`);a.el('rc-servings').value='2인분';a.el('rc-duration').value='30분';a.el('rc-references').value='javascript:alert(1)';a.run('saveRecipe()');assert.equal(a.run(`S.recipes['${id}'].servings`),'');
  a.el('rc-references').value='https://example.org/reference';a.el('rcReviewNeeded').checked=true;a.run('saveRecipe()');
  const b=app(a.json('S'));b.run(`recipeReviewOnly=true`);assert.equal(b.run('recipeResults().length'),1);b.run(`openRecipeSheet('${id}')`);assert.equal(b.el('rcReviewNeeded').checked,true);assert.equal(b.el('rc-servings').value,'2인분');
  b.el('rcReviewNeeded').checked=false;b.context.confirm=()=>false;b.run('window.history.back()');assert.equal(b.el('recipeSheet').classList.contains('show'),true);
  const base=a.json('S'),left=clone(base),right=clone(base);left.recipes[id].reviewNeeded=false;right.recipes[id].duration='40분';a.context.base=base;a.context.left=left;a.context.right=right;
  const merged=a.json('merge3(JSON.stringify(base),left,right)');assert.equal(merged.recipes[id].reviewNeeded,false);assert.equal(merged.recipes[id].duration,'40분');
  assert.throws(()=>a.run(`prepareRecipeData({recipes:{x:{id:'x',title:'x',references:'data:text/html,bad'}}})`));
});
test('large Korean recipe sync uses UTF-8 byte length for the browser keepalive limit',async()=>{
  const a=app();let request;a.context.fetch=async (_url,options)=>{request=options;return {json:async()=>({ok:true})}};
  await a.run(`SY={url:'https://example.com',key:'test'};api({data:{text:'한'.repeat(25000)}})`);assert.equal(request.keepalive,false);
  await a.run(`api({data:{text:'작은 기록'}})`);assert.equal(request.keepalive,true);
});
test('adopting older synced records imports the document collection without duplicating it or losing user data',()=>{
  const a=app(undefined,true);a.context.remote={ver:8,data:{p:{},recipes:{mine:{id:'mine',title:'제육볶음 양념',notes:'시트에서 바꾼 내용'}}}};
  a.run('adopt(remote)');assert.equal(a.run('recipeItems().length'),30);assert.equal(a.run('S.recipes.mine.notes'),'시트에서 바꾼 내용');assert.equal(a.run('S.recipes.doc_20261116_01'),undefined);
  assert.equal(app(a.json('S'),true).run('recipeItems().length'),30);
});
