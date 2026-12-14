// RemoteViews are inflated by the launcher, so keep theme choices in Android resources.
const fs = require('node:fs');
module.exports = function widgetLayout(main, write) {
  const ns = 'xmlns:android="http://schemas.android.com/apk/res/android"';
  const colors = {
    panel:['FCFDFF','152826'], ink:['152238','F2F7F4'], muted:['59697F','B0C5C0'],
    accent:['205EC9','90E1C4'], on_accent:['FFFFFF','112D26'], tint:['E5EFFF','284A43'],
    divider:['DFE7F1','354B47'], sunday:['C1474D','FFAAA2'], complete:['38826A','69C3A8']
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
  shape('pill','@color/widget_tint',20);
  ['#598BFA','#28B89B','#F39B50','#A189EF'].forEach((c,i)=>shape('bar'+i,c,3));
  write('res/drawable/widget_today.xml',`<layer-list ${ns}>
    <item android:gravity="center" android:width="18dp" android:height="18dp">
      <shape android:shape="oval"><solid android:color="@color/widget_accent"/></shape>
    </item></layer-list>`);
  for (const [name,color] of [['dot','accent'],['done','complete']]) {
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
  function week(n) {
    const cells=Array.from('일월화수목금토',(label,i)=>{
      const k=n*7+i;
      if(n<0)return text('',label,10,i?'muted':'sunday',col(1),'','center',true);
      return text('day'+k,k<31?k+1:'',12,i?'ink':'sunday',col(1));
    });
    return `<LinearLayout ${id(n<0?'':'week'+n)} ${row(1)} android:orientation="horizontal">${cells.join('\n')}</LinearLayout>`;
  }
  function event(i) {
    return `<LinearLayout ${id('event'+i)} ${row(1)} android:orientation="horizontal" android:gravity="center_vertical">
      <LinearLayout ${box('26dp',full)} android:orientation="vertical">
        ${text('weekday'+i,i?'':'오늘',10,'muted',row(1),'','center|bottom',true)}
        ${text('number'+i,i?'':'14',12,'muted',row(1.1),'','center|top',true)}
      </LinearLayout>
      <TextView ${id('bar'+i)} ${box('3dp',full)} android:layout_marginStart="3dp" android:layout_marginEnd="6dp"
        android:layout_marginVertical="5dp" android:background="@drawable/widget_bar${i}"/>
      <LinearLayout ${col(1)} android:orientation="vertical">
        ${text('title'+i,i?'':'주간 회의',12.5,'ink',row(1.15),'','start|bottom',true)}
        ${text('time'+i,i?'':'09:00',11,'muted',row(1),'','start|top')}
      </LinearLayout>
    </LinearLayout>`;
  }
  write('res/layout/calendar_widget.xml',`<LinearLayout ${ns} ${box(full,full)} android:orientation="horizontal"
    android:background="@drawable/widget_panel" android:paddingHorizontal="10dp" android:paddingVertical="6dp">
    <LinearLayout ${col(46)} android:orientation="vertical">
      <LinearLayout ${id('heading')} ${box(full,'20dp')} android:orientation="horizontal" android:paddingStart="3dp">
        ${text('month','12월',15,'ink',box(wrap,full),'','start|center_vertical',true)}
        ${text('year','2026',11,'muted',col(1),'android:paddingStart="6dp"','start|center_vertical')}
      </LinearLayout>
      ${[-1,0,1,2,3,4,5].map(week).join('\n')}
    </LinearLayout>
    <TextView ${box('1dp',full)} android:layout_marginHorizontal="8dp" android:background="@color/widget_divider"/>
    <LinearLayout ${col(54)} android:orientation="vertical">
      <LinearLayout ${id('agenda')} ${box(full,'20dp')} android:orientation="horizontal" android:gravity="center_vertical">
        ${text('week_title','이번 주 일정',13,'ink',col(1),'','start|center_vertical',true)}
        ${text('extra','+1',11,'accent',box(wrap,'17dp'),'android:paddingHorizontal="6dp" android:background="@drawable/widget_pill"','center',true)}
      </LinearLayout>
      ${[0,1,2,3].map(event).join('\n')}
    </LinearLayout>
  </LinearLayout>`);
};
