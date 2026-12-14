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
  .replace(/versionCode \d+/, 'versionCode 3')
  .replace(/versionName "[^"]+"/, 'versionName "1.0.2"'));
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
    android:minWidth="260dp" android:minHeight="260dp"
    android:targetCellWidth="4" android:targetCellHeight="4"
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
      android:layout_weight="1" android:gravity="center" android:layout_margin="1dp"
      android:includeFontPadding="false" android:textStyle="bold" android:textColor="#50655E"
      android:textSize="13sp" android:autoSizeTextType="uniform" android:autoSizeMinTextSize="9sp"
      android:autoSizeMaxTextSize="14sp" android:autoSizeStepGranularity="1sp"/>`;
  });
  return `<LinearLayout ${n<0?'':'android:id="@+id/week'+n+'"'} android:layout_width="match_parent" android:orientation="horizontal"
    android:layout_height="${n<0?'22dp':'0dp'}" android:layout_weight="${n<0?0:1}">${cells.join('\n')}</LinearLayout>`;
}
write('res/layout/calendar_widget.xml', `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:orientation="vertical" android:layout_width="match_parent" android:layout_height="match_parent"
  android:background="@drawable/widget_panel" android:padding="9dp">
  <TextView android:id="@+id/heading" android:layout_width="match_parent" android:layout_height="32dp"
    android:gravity="center" android:text="내 생활 캘린더" android:textColor="#1F6F5C"
    android:textSize="16sp" android:textStyle="bold"/>
  ${[-1,0,1,2,3,4,5].map(row).join('\n')}
</LinearLayout>`);
