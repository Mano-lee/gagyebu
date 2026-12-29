// RemoteViews are inflated by the launcher, so keep theme choices in Android resources.
const fs = require('node:fs');
module.exports = function widgetLayout(main, write) {
  const ns = 'xmlns:android="http://schemas.android.com/apk/res/android"';
  const colors = {
    panel:['FCFDFF','152826'], ink:['152238','F2F7F4'], muted:['59697F','B0C5C0'],
    accent:['205EC9','90E1C4'], on_accent:['FFFFFF','112D26'], tint:['E5EFFF','284A43'],
    divider:['DFE7F1','354B47'], sunday:['C1474D','FFAAA2'], complete:['38826A','69C3A8'],
    calendar_panel:['FFFFFF','202124'], calendar_text:['202124','E8EAED'],
    calendar_secondary:['5F6368','BDC1C6'], calendar_adjacent:['92979E','92979E'],
    calendar_blue:['1967D2','8AB4F8'], calendar_on_blue:['FFFFFF','17243A'],
    calendar_tint:['E8F0FE','253651']
  };
  for (const [i,dir] of ['values','values-night'].entries()) {
    fs.mkdirSync(main+'res/'+dir,{recursive:true});
    write('res/'+dir+'/widget_colors.xml','<resources>\n'+Object.entries(colors)
      .map(([name,pair])=>`<color name="widget_${name}">#${pair[i]}</color>`).join('\n')+'\n</resources>');
  }
  function shape(name,color,radius) {
    write('res/drawable/widget_'+name+'.xml', `<shape ${ns}><solid android:color="${color}"/>
      <corners android:radius="${radius}dp"/></shape>`);
  }
  shape('panel','@color/widget_panel',22);
  shape('calendar','@color/widget_calendar_panel',20);
  shape('pill','@color/widget_tint',20);
  ['#4285F4','#0F9D58','#F9AB00','#A142F4','#E94235'].forEach((c,i)=>shape('bar'+i,c,3));
  write('res/drawable/widget_today.xml',`<layer-list ${ns}>
    <item android:gravity="center" android:width="18dp" android:height="18dp">
      <shape android:shape="oval"><solid android:color="@color/widget_calendar_blue"/></shape>
    </item></layer-list>`);
  for (const [name,color] of [['dot','calendar_blue'],['done','complete']]) {
    write('res/drawable/widget_'+name+'.xml',`<shape ${ns} android:shape="oval">
      <size android:width="3dp" android:height="3dp"/><solid android:color="@color/widget_${color}"/></shape>`);
  }
  const full='match_parent', wrap='wrap_content';
  function box(w,h,weight=0) {
    return `android:layout_width="${w}" android:layout_height="${h}" android:layout_weight="${weight}"`;
  }
  const col = weight=>box('0dp',full,weight);
  const row = weight=>box(full,'0dp',weight);
  const id = name=>name ? 'android:id="@+id/'+name+'"' : '';
  function text(name,value,size,color,bounds,attrs='',gravity='center',bold=false) {
    return `<TextView ${id(name)} ${bounds} android:text="${value}" android:textColor="@color/widget_${color}"
      android:textStyle="${bold?'bold':'normal'}" android:gravity="${gravity}" android:includeFontPadding="false"
      android:maxLines="1" android:ellipsize="end" android:textSize="${size}sp" android:autoSizeTextType="uniform"
      android:autoSizeMinTextSize="${Math.max(7,size-3)}dp" android:autoSizeMaxTextSize="${size}sp"
      android:autoSizeStepGranularity="0.5dp" ${attrs}/>`;
  }
  function week(n, large) {
    const cells=Array.from('일월화수목금토',(label,i)=>{
      const k=n*7+i;
      if(n<0)return text('',label,large?12:10,i?'calendar_secondary':'sunday',col(1),'','center',true);
      return text('day'+k,k<31?k+1:'',large?15:12,i?'calendar_text':'sunday',col(1));
    });
    return `<LinearLayout ${id(n<0?'':'week'+n)} ${row(1)} android:orientation="horizontal">${cells.join('\n')}</LinearLayout>`;
  }
  function event(i) {
    return `<LinearLayout ${id('event'+i)} ${row(1)} android:orientation="horizontal" android:gravity="center_vertical">
      <TextView ${id('bar'+i)} ${box('3dp',full)} android:layout_marginEnd="5dp"
        android:layout_marginVertical="3dp" android:background="@drawable/widget_bar${i}"/>
      <LinearLayout ${col(1)} android:orientation="vertical">
        ${text('title'+i,i?'':'주간 회의',12,'calendar_text',row(1.15),'','start|bottom',true)}
        <LinearLayout ${row(1)} android:orientation="horizontal">
          ${text('number'+i,i?'':'14 월',10,'calendar_secondary',box(wrap,full),'','start|top')}
          ${text('time'+i,i?'':'09:00',10,'calendar_secondary',col(1),'android:paddingStart="4dp"','start|top')}
        </LinearLayout>
      </LinearLayout>
    </LinearLayout>`;
  }
  shape('calendar_chip','@color/widget_calendar_tint',15);
  function month(large) {
    const arrow = box(large?'44dp':'30dp',full);
    const title = large?'':'android:drawableEnd="@drawable/widget_expand" android:contentDescription="월별 달력 열기"';
    return `<LinearLayout ${box(full,large?'46dp':'28dp')} android:orientation="horizontal">
      ${text('previous_month','‹',23,'calendar_blue',arrow,'android:contentDescription="이전 달"')}
      ${text('month','2026년 12월',large?18:14,'calendar_text',col(1),title,'center',true)}
      ${text('next_month','›',23,'calendar_blue',arrow,'android:contentDescription="다음 달"')}
    </LinearLayout>
    ${[-1,0,1,2,3,4,5].map(n=>week(n,large)).join('\n')}`;
  }
  write('res/drawable/widget_expand.xml',`<vector ${ns} android:width="12dp" android:height="12dp"
    android:viewportWidth="12" android:viewportHeight="12">
    <path android:fillColor="@color/widget_calendar_secondary" android:pathData="M2,4 L10,4 L6,8 Z"/>
  </vector>`);
  const chip='android:background="@drawable/widget_calendar_chip"';
  write('res/layout/calendar_picker.xml',`<LinearLayout ${ns} ${box(full,full)} android:orientation="vertical"
    android:background="@drawable/widget_calendar" android:padding="12dp">
    ${month(true)}
    <LinearLayout ${box(full,'42dp')} android:orientation="horizontal" android:gravity="center_vertical">
      ${text('current_month','이번 달',14,'calendar_blue',box('74dp','38dp'),chip,'center',true)}
      ${text('','좌우로 밀어 월 이동',12,'calendar_secondary',col(1))}
      ${text('close_picker','닫기',14,'calendar_blue',box('54dp',full),'','center',true)}
    </LinearLayout>
  </LinearLayout>`);
  write('res/layout/calendar_widget.xml',`<LinearLayout ${ns} ${id('calendar_panel')} ${box(full,full)} android:orientation="horizontal"
    android:background="@drawable/widget_calendar" android:paddingHorizontal="10dp" android:paddingVertical="7dp">
    <LinearLayout ${col(62)} android:orientation="vertical">
      ${month(false)}
    </LinearLayout>
    <TextView ${box('1dp',full)} android:layout_marginHorizontal="6dp" android:background="@color/widget_divider"/>
    <LinearLayout ${col(38)} android:orientation="vertical">
      <LinearLayout ${id('agenda')} ${box(full,'22dp')} android:orientation="horizontal" android:gravity="center_vertical">
        ${text('week_title','이번 주 일정',12,'calendar_text',col(1),'','start|center_vertical',true)}
        ${text('extra','+1',11,'calendar_blue',box(wrap,'17dp'),'','center',true)}
      </LinearLayout>
      ${[0,1,2,3,4].map(event).join('\n')}
      ${text('current_month','이번 달',12,'calendar_blue',box(full,'26dp'),chip,'center',true)}
    </LinearLayout>
  </LinearLayout>`);
};
