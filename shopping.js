// Shopping estimates never enter the budget until a transaction is saved.
let shopEdit=null,shopBaseline='',shopFilter='all',shopPlace='',shopHistory=false,shopPurchase=null;
function validateShopping(items){
  if(items===undefined)return;
  if(!items||typeof items!=='object'||Array.isArray(items))throw Error('invalid-shopping');
  for(const [id,item] of Object.entries(items)){
    if(!/^buy_[a-zA-Z0-9_-]+$/.test(id)||item?.id!==id||typeof item.name!=='string'||!item.name.trim()||
       typeof item.place!=='string'||typeof item.qty!=='string'||typeof item.note!=='string'||
       !Number.isSafeInteger(item.price)||item.price<0||typeof item.done!=='boolean'||typeof item.wish!=='boolean'||
       !Number.isSafeInteger(item.created)||!Number.isSafeInteger(item.completed))throw Error('invalid-shopping');
  }
}
function shoppingItems(data=S){
  validateShopping(data.shopping);
  return Object.values(data.shopping||{}).sort((a,b)=>Number(a.wish)-Number(b.wish)||b.created-a.created);
}
function shoppingCommit(items){
  const old=S.shopping;
  S.shopping=items;
  if(!save()){S.shopping=old;return false}
  render();return true;
}
function shoppingPut(item){return shoppingCommit({...S.shopping,[item.id]:item})}
function shopDraft(){
  return JSON.stringify(['shopName','shopQty','shopPrice','shopStore','shopNote'].map(id=>$(id).value).concat($('shopKind').value));
}
function openShopping(id=null){
  const item=S.shopping?.[id];
  if(id&&!item)return;
  shopEdit=id;
  $('shopTitle').textContent=item?'품목 수정':'살 것 추가';
  $('shopKind').value=(item?item.wish:shopFilter==='wish')?'wish':'need';
  $('shopName').value=item?.name||'';
  $('shopQty').value=item?.qty||'';
  $('shopPrice').value=item?.price||'';
  $('shopStore').value=item?.place??shopPlace;
  $('shopNote').value=item?.note||'';
  $('shopDelete').hidden=!item;
  $('shopStores').innerHTML=[...new Set(shoppingItems().map(x=>x.place).filter(Boolean))].map(s=>'<option value="'+esc(s)+'"></option>').join('');
  shopBaseline=shopDraft();
  $('shoppingSheet').classList.add('show');trackAppSheetHistory();$('shopName').focus();
}
function closeShopping(force=false,history=false){
  if(!force&&shopDraft()!==shopBaseline&&!confirm('작성 중인 내용을 닫을까요?'))return false;
  $('shoppingSheet').classList.remove('show');
  if(!history)leaveAppSheetHistory();
  return true;
}
function saveShopping(){
  const name=$('shopName').value.trim(),raw=String($('shopPrice').value).trim();
  if(!name)return $('shopName').focus();
  if(raw&&!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})$/.test(raw))return alert('예상 금액을 원 단위 숫자로 입력해 주세요.');
  const old=S.shopping?.[shopEdit];
  const item={id:'buy_'+crypto.randomUUID(),created:Date.now(),done:false,completed:0,...old,
    name,qty:$('shopQty').value.trim(),price:num(raw),place:$('shopStore').value.trim(),
    note:$('shopNote').value.trim(),wish:$('shopKind').value==='wish'};
  if(shopPlace!==item.place)shopPlace='';
  if(shopFilter!=='all')shopFilter=item.wish?'wish':'need';
  if(shoppingPut(item))closeShopping(true);
}
function deleteShopping(){
  if(!shopEdit||!confirm('이 품목을 목록에서 삭제할까요? 등록한 지출은 유지돼요.'))return;
  const items={...S.shopping};delete items[shopEdit];
  if(shoppingCommit(items))closeShopping(true);
}
function toggleShopping(id){
  const item=S.shopping?.[id];if(!item)return;
  if(item.done&&shoppingTx(id))return alert('이미 지출을 등록했어요. 다시 사려면 다시 담기를 눌러 주세요.');
  shopHistory=true;
  shoppingPut({...item,done:!item.done,completed:item.done?0:Date.now()});
}
function repeatShopping(id){
  const item=S.shopping?.[id];if(!item)return;
  shopPlace='';shopFilter='all';
  shoppingPut({...item,id:'buy_'+crypto.randomUUID(),created:Date.now(),done:false,completed:0});
}
function shoppingTx(id){
  for(const period of Object.values(S.p)){
    const tx=period.tx.find(t=>t.shoppingId===id&&t.type==='out');
    if(tx)return tx;
  }
}
function shoppingExpense(id){
  const item=S.shopping?.[id];if(!item)return;
  const tx=shoppingTx(id);if(tx)return openSheet(tx.id);
  openSheet();shopPurchase=id;
  $('sIn').hidden=$('sPlan').hidden=true;
  $('sTitle').textContent='구매 지출 등록';
  $('fPurchaseItem').value=item.name;$('fPurchasePlace').value=item.place;
  $('fMemo').value=[item.qty,item.note].filter(Boolean).join(' · ');
  $('fAmt').value=item.price?item.price.toLocaleString('ko-KR'):'';
  calcShow();txDraftBaseline=txDraft();trackAppSheetHistory();
}
function shoppingRow(item){
  const {id,name,place,price,qty,note,done,wish}=item,tx=shoppingTx(id);
  const meta=[qty,place,note].filter(Boolean).map(esc).join(' · ');
  return `<div class="buy-row">
    <button class="buy-check" role="checkbox" aria-checked="${done}" aria-label="${esc(name)} 구매 완료" onclick="toggleShopping('${id}')">${done?'✓':''}</button>
    <button class="buy-name" onclick="openShopping('${id}')"><strong>${esc(name)}</strong>${wish?'<small>위시</small>':''}
    ${meta?'<span>'+meta+'</span>':''}</button>
    <div class="buy-money">${tx?won(tx.amt):price?won(price):''}
    ${done?`<div><button onclick="shoppingExpense('${id}')">${tx?'지출 보기':'지출 등록'}</button><button onclick="repeatShopping('${id}')">다시 담기</button></div>`:''}</div></div>`;
}
function shoppingPage(){
  const all=shoppingItems(),places=[...new Set(all.map(i=>i.place).filter(Boolean))].sort();
  if(!places.includes(shopPlace))shopPlace='';
  const items=all.filter(i=>(!shopPlace||i.place===shopPlace)&&(shopFilter==='all'||i.wish===(shopFilter==='wish')));
  const active=items.filter(i=>!i.done),done=items.filter(i=>i.done).sort((a,b)=>b.completed-a.completed);
  const total=active.reduce((sum,i)=>sum+i.price,0);
  return `<section class="buy-page"><div class="buy-summary"><div><h2>살 것 <b>${active.length}</b></h2>
    <span>예상 합계</span><strong>${won(total)}</strong></div>
    <button onclick="openShopping()">＋ 품목 추가</button></div>
    <div class="buy-filter">${[['all','전체'],['need','필수 구매'],['wish','위시리스트']].map(([v,label])=>`<button aria-pressed="${shopFilter===v}" onclick="shopFilter='${v}';render()">${label}</button>`).join('')}
    <select aria-label="구매처 필터" onchange="shopPlace=this.value;render()"><option value="">모든 구매처</option>${places.map(p=>`<option value="${esc(p)}" ${p===shopPlace?'selected':''}>${esc(p)}</option>`).join('')}</select></div>
    <div class="card">${active.map(shoppingRow).join('')||'<p class="muted">살 물건이 없어요. 품목 추가에서 이름만 적어도 돼요.</p>'}</div>
    <details class="card" ${shopHistory?'open':''} ontoggle="if(this.isConnected)shopHistory=this.open"><summary>구매 완료 · ${done.length}건</summary>
    ${done.map(shoppingRow).join('')||'<p class="muted">구매한 품목에 체크하면 여기에 모여요.</p>'}</details>
    <p class="muted">체크해도 잔액은 바뀌지 않아요. 구매 완료에서 지출을 등록할 수 있어요.</p></section>`;
}
let takingChecks=false;
async function importShoppingChecks(){
  if(!lifeAndroid?.shoppingChecks||takingChecks||currentAppSheet())return;
  takingChecks=true;
  try{
    const {checks}=await lifeAndroid.shoppingChecks({});
    if(!checks||currentAppSheet())return;
    const items={...S.shopping},ack={};let missing=false;
    for(const [id,time] of Object.entries(checks)){
      const item=items[id];
      if(!item){missing=true;continue}
      if(!item.done)items[id]={...item,done:true,completed:time};
      ack[id]=time;
    }
    if(Object.keys(ack).length&&shoppingCommit(items))await lifeAndroid.shoppingChecks({ack});
    return missing;
  }catch{ /* Retained by the widget for the next resume. */ }
  finally{takingChecks=false}
}
