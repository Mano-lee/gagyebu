// 한국천문연구원 월력요항 https://astro.kasi.re.kr/kor/life/post/calendarData
// 2028년은 발표 전 달력자료 기준. 임시공휴일과 선거일은 연도별로 추가한다.
const koreanHolidays = (() => {
  const days = {};
  const fixed = {'01-01':'신정','03-01':'삼일절','05-05':'어린이날','06-06':'현충일',
    '08-15':'광복절','10-03':'개천절','10-09':'한글날','12-25':'성탄절'};
  const years = {
    2024:['02-10','05-15','09-17',{'02-12':'설날 대체공휴일','04-10':'국회의원 선거일','05-06':'어린이날 대체공휴일','10-01':'임시공휴일'}],
    2025:['01-29','05-05','10-06',{'01-27':'임시공휴일','03-03':'삼일절 대체공휴일','05-06':'대체공휴일','06-03':'대통령 선거일','10-08':'추석 대체공휴일'}],
    2026:['02-17','05-24','09-25',{'03-02':'삼일절 대체공휴일','05-25':'부처님오신날 대체공휴일','06-03':'지방선거일','08-17':'광복절 대체공휴일','10-05':'개천절 대체공휴일'}],
    2027:['02-07','05-13','09-15',{'02-09':'설날 대체공휴일','05-03':'노동절 대체공휴일','07-19':'제헌절 대체공휴일','08-16':'광복절 대체공휴일','10-04':'개천절 대체공휴일','10-11':'한글날 대체공휴일','12-27':'성탄절 대체공휴일'}],
    2028:['01-27','05-02','10-03',{'04-12':'국회의원 선거일','10-05':'대체공휴일'}]
  };
  function add(date,name){days[date]=days[date]?days[date]+' · '+name:name}
  for(const [year,[seol,buddha,chuseok,special]] of Object.entries(years)){
    const extra=Number(year)>=2026?{'05-01':'노동절','07-17':'제헌절'}:{};
    for(const [key,name] of Object.entries({...fixed,...extra,...special}))add(year+'-'+key,name);
    add(year+'-'+buddha,'부처님오신날');
    for(const [date,label] of [[seol,'설날'],[chuseok,'추석']]){
      const noon=Date.parse(year+'-'+date+'T12:00:00Z');
      for(const n of [-1,0,1])add(new Date(noon+n*86400000).toISOString().slice(0,10),label+(n?' 연휴':''));
    }
  }
  return Object.freeze(days);
})();
if(typeof module!=='undefined')module.exports=koreanHolidays;
