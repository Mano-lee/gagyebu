// 이전 백업의 재고와 거래 연결은 구버전 기기와 동기화할 때 보존한다.
const legacyStores=new Set(['chilled','frozen','pantry']);
const legacyStates=new Set(['active','consumed','discarded']);
function prepareSharedData(data){
  if(!data||typeof data!=='object'||!data.p||Array.isArray(data.p)||typeof data.p!=='object')throw new Error('invalid-data');
  for(const p of Object.values(data.p))if(!p||!Array.isArray(p.tx)||!Array.isArray(p.fixed))throw new Error('invalid-data');
  if(data.foods!==undefined&&(!data.foods||Array.isArray(data.foods)||typeof data.foods!=='object'))throw new Error('invalid-foods');
  validateShopping(data.shopping);
  const foods={};
  for(const [id,f] of Object.entries(data.foods||{})){
    if(!f||f.id!==id||!/^[a-zA-Z0-9_-]+$/.test(id)||['__proto__','constructor','prototype'].includes(id)||typeof f.name!=='string'||!legacyStores.has(f.store)||!legacyStates.has(f.status)||!Number.isFinite(f.quantity)||f.quantity<=0)throw new Error('invalid-food');
    const item={...f,initialQuantity:Math.max(f.quantity,Number.isFinite(f.initialQuantity)?f.initialQuantity:0)};
    delete item.openedAt;
    // 예전 '다 먹음' 기록의 수량은 복원용으로 보존하고 남은 수량은 0으로 읽는다.
    if(item.status==='consumed'&&item.quantity>0)item.restoreQuantity=item.quantity;
    foods[id]=item;
  }
  return prepareTaskData(prepareRecipeData({...data,schemaVersion:Math.max(6,Number(data.schemaVersion)||0),foods}));
}

function daysFromToday(date){if(!date)return null;const days=(Date.parse(date+'T00:00:00Z')-Date.parse(today()+'T00:00:00Z'))/864e5;return Number.isFinite(days)?Math.round(days):null}

function mergeRecords(base={},local={},remote={}){
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),out={};
  for(const id of new Set([...Object.keys(local),...Object.keys(remote)])){
    const b=base[id],l=local[id],r=remote[id];
    if(!b){out[id]=l||r;continue}
    if(!l||!r){const other=l||r;if(!equal(other,b))out[id]=other;continue}
    const item={};
    for(const key of new Set([...Object.keys(l),...Object.keys(r)])){const value=equal(l[key],b[key])?r[key]:l[key];if(value!==undefined)item[key]=value}
    out[id]=item;
  }
  return out;
}
