module.exports=function ledgerLayout(write){
  const full='match_parent';
  function box(w,h,weight=0){
    return `android:layout_width="${w}" android:layout_height="${h}" android:layout_weight="${weight}"`;
  }
  function label(id,text,size,color,area,align='center',extra=''){
    return `<TextView ${id?'android:id="@+id/'+id+'"':''} ${area} android:gravity="${align}"
      android:text="${text}" android:textColor="@color/widget_${color}" android:textStyle="bold"
      android:autoSizeTextType="uniform" android:autoSizeMinTextSize="8dp" android:autoSizeMaxTextSize="${size}sp"
      android:autoSizeStepGranularity="0.5dp" android:maxLines="1" android:includeFontPadding="false" ${extra}/>`;
  }
  const column=box('0dp',full,1),row=(n=1)=>box(full,'0dp',n);
  const metrics=[['오늘 지출','todaySpent','12,500원'],['하루 사용 가능','availablePerDay','38,027원'],['남은 기간','daysRemaining','18일']];
  write('res/layout/ledger_widget.xml',`<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
      ${box(full,full)} android:background="@drawable/widget_panel" android:orientation="vertical"
      android:paddingHorizontal="15dp" android:paddingVertical="9dp">
    <LinearLayout ${row(3.3)} android:id="@+id/ledgerSummary" android:orientation="vertical">
      <LinearLayout ${row(.8)} android:orientation="horizontal">
        ${label('balanceLabel','남은 생활비 · 68%',13,'muted',column,'start|center_vertical')}
        ${label('budgetRange','12.1 – 12.31',12,'muted',column,'end|center_vertical')}
      </LinearLayout>
      ${label('budgetBalance','684,500원',27,'accent',row(1.45),'start|center_vertical')}
      <ProgressBar android:id="@+id/balanceBar" style="@android:style/Widget.ProgressBar.Horizontal"
        android:layout_width="match_parent" android:layout_height="5dp" android:progress="68"
        android:progressTint="@color/widget_accent" android:progressBackgroundTint="@color/widget_tint"/>
      <LinearLayout ${row(1.9)} android:orientation="horizontal" android:paddingVertical="3dp">
        ${metrics.map(([name,id,example])=>`<LinearLayout ${column} android:orientation="vertical">
          ${label('',name,11,'muted',row(.9),'center_horizontal|bottom')}
          ${label(id,example,14,'ink',row(1.1),'center_horizontal|top','android:paddingTop="2dp"')}
        </LinearLayout>`).join('\n')}
      </LinearLayout>
    </LinearLayout>
    <LinearLayout ${row(1.1)} android:orientation="horizontal" android:paddingTop="4dp">
      ${label('addExpense','＋ 지출 추가',13,'on_accent',column,'center','android:layout_marginEnd="4dp" android:background="@drawable/ledger_primary"')}
      ${label('addIncome','＋ 수입 추가',13,'accent',column,'center','android:layout_marginStart="4dp" android:background="@drawable/widget_pill"')}
    </LinearLayout>
  </LinearLayout>`);
  write('res/drawable/ledger_primary.xml',`<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <solid android:color="@color/widget_accent"/><corners android:radius="24dp"/></shape>`);
};
