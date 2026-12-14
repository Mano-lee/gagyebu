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
  .replace(/versionCode \d+/, 'versionCode 6')
  .replace(/versionName "[^"]+"/, 'versionName "1.0.5"'));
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
require('./widget-layout.cjs')(main, write);
