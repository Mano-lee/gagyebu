// Apply the app-specific files to the pinned Capacitor Android template.
const fs = require('node:fs');
const main = 'android/app/src/main/';
function write(file, text) { fs.writeFileSync(main + file, text); }
function edit(path, before, after) {
  const text = fs.readFileSync(path, 'utf8');
  if (text.includes(after)) return;
  if (!text.includes(before)) throw Error('Check Android template: ' + path);
  fs.writeFileSync(path, text.replace(before, after));
}
for (const name of ['MainActivity', 'LifePlugin', 'CalendarWidget']) {
  fs.copyFileSync('mobile/'+name+'.java', main+'java/io/github/manolee/mylife/'+name+'.java');
}
fs.copyFileSync('app-icon-512.png', main+'res/drawable/life.png');
edit('android/variables.gradle', 'minSdkVersion = 24', 'minSdkVersion = 26');
const gradle = 'android/app/build.gradle';
fs.writeFileSync(gradle, fs.readFileSync(gradle,'utf8')
  .replace(/versionCode \d+/, 'versionCode 4')
  .replace(/versionName "[^"]+"/, 'versionName "1.0.3"'));
edit(main+'AndroidManifest.xml','android:allowBackup="true"','android:allowBackup="false"');
edit(main+'AndroidManifest.xml','android:roundIcon="@mipmap/ic_launcher_round"','android:roundIcon="@drawable/life"');
edit(main+'AndroidManifest.xml','android:icon="@mipmap/ic_launcher"','android:icon="@drawable/life"');
edit(main+'res/values/styles.xml','@drawable/splash','@drawable/life');
edit(main+'AndroidManifest.xml','</application>',`<receiver android:name=".CalendarWidget" android:exported="false" android:label="내 생활 캘린더">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE"/>
                <action android:name="android.intent.action.DATE_CHANGED"/>
                <action android:name="android.intent.action.TIME_SET"/>
                <action android:name="android.intent.action.TIMEZONE_CHANGED"/>
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/calendar_widget_info"/>
        </receiver>
    </application>`);
write('res/xml/calendar_widget_info.xml', `<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp" android:minHeight="110dp"
    android:targetCellWidth="4" android:targetCellHeight="2"
    android:updatePeriodMillis="1800000" android:resizeMode="horizontal|vertical"
    android:previewLayout="@layout/calendar_widget" android:initialLayout="@layout/calendar_widget"
    android:widgetCategory="home_screen"/>`);
write('res/drawable/widget_panel.xml', `<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <solid android:color="#FFFCF7"/><corners android:radius="20dp"/>
</shape>`);
function row(n) {
  const cells = Array.from('일월화수목금토', (label, i) => {
    const attrs = n < 0 ? 'android:text="'+label+'"' : 'android:id="@+id/day'+(n*7+i)+'" android:text="'+(n*7+i<31?n*7+i+1:'')+'"';
    return `<TextView ${attrs} android:layout_width="0dp" android:layout_height="match_parent"
      android:layout_weight="1" android:gravity="center" android:maxLines="1"
      android:includeFontPadding="false" android:textStyle="bold" android:textColor="#50655E"
      android:textSize="11sp" android:autoSizeTextType="uniform" android:autoSizeMinTextSize="7dp"
      android:autoSizeMaxTextSize="12sp" android:autoSizeStepGranularity="1dp"/>`;
  });
  return `<LinearLayout ${n<0?'':'android:id="@+id/week'+n+'"'} android:layout_width="match_parent" android:orientation="horizontal"
    android:layout_height="0dp" android:layout_weight="1">${cells.join('\n')}</LinearLayout>`;
}
function heading(id,label) {
  return `<TextView android:id="@+id/${id}" android:layout_width="match_parent" android:layout_height="20dp"
    android:gravity="center_vertical" android:text="${label}" android:textColor="#175C4C"
    android:textSize="13sp" android:textStyle="bold" android:maxLines="1" android:includeFontPadding="false"/>`;
}
write('res/layout/calendar_widget.xml', `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:orientation="horizontal" android:layout_width="match_parent" android:layout_height="match_parent"
  android:background="@drawable/widget_panel" android:paddingHorizontal="9dp" android:paddingVertical="5dp">
  <LinearLayout android:layout_width="0dp" android:layout_weight="46" android:layout_height="match_parent" android:orientation="vertical">
    ${heading('heading','내 생활')}
    ${[-1,0,1,2,3,4,5].map(row).join('\n')}
  </LinearLayout>
  <TextView android:layout_width="1dp" android:layout_height="match_parent" android:layout_marginHorizontal="7dp" android:background="#E0E5DE"/>
  <LinearLayout android:layout_width="0dp" android:layout_weight="54" android:layout_height="match_parent" android:orientation="vertical">
    ${heading('agenda','이번 주 일정')}
    ${[0,1,2,3].map(i=>`<TextView android:id="@+id/event${i}" android:layout_width="match_parent"
      android:layout_height="0dp" android:layout_weight="1" android:gravity="center_vertical"
      android:textSize="12sp" android:maxLines="1" android:ellipsize="end" android:includeFontPadding="false"
      android:textColor="#273932" android:text="${i===0?'오늘  10:00  약속':''}"/>`).join('\n')}
  </LinearLayout>
</LinearLayout>`);
