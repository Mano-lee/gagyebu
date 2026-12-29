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
for (const name of ['MainActivity', 'LifePlugin', 'Updater', 'CalendarWidget', 'MonthActivity', 'LedgerWidget', 'ShoppingWidget', 'WidgetSync']) {
  fs.copyFileSync('mobile/'+name+'.java', main+'java/io/github/manolee/mylife/'+name+'.java');
}
fs.copyFileSync('app-icon-512.png', main+'res/drawable/life.png');
edit('android/variables.gradle', 'minSdkVersion = 24', 'minSdkVersion = 26');
edit('android/app/build.gradle','dependencies {',`dependencies {
    implementation "com.google.android.gms:play-services-auth:22.0.0"`);
const gradle = 'android/app/build.gradle',release=require('../release.json');
fs.writeFileSync(gradle, fs.readFileSync(gradle,'utf8')
  .replace(/versionCode \d+/, 'versionCode '+release.code)
  .replace(/versionName "[^"]+"/, 'versionName "'+release.version+'"'));
edit(main+'AndroidManifest.xml','<application',`<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"/>
    <application`);
edit(main+'AndroidManifest.xml','android:allowBackup="true"','android:allowBackup="false"');
edit(main+'AndroidManifest.xml','android:roundIcon="@mipmap/ic_launcher_round"','android:roundIcon="@drawable/life"');
edit(main+'AndroidManifest.xml','android:icon="@mipmap/ic_launcher"','android:icon="@drawable/life"');
edit(main+'res/values/styles.xml','@drawable/splash','@drawable/life');
if (!fs.readFileSync(main+'AndroidManifest.xml','utf8').includes('android:name=".CalendarWidget"'))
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
// Remove the old scrollable widget service on existing Android checkouts.
write('AndroidManifest.xml',fs.readFileSync(main+'AndroidManifest.xml','utf8')
  .replace(/<service android:name="\.CalendarWidget\$MonthService"[^>]*\/>\s*/, ''));
if (!fs.readFileSync(main+'AndroidManifest.xml','utf8').includes('android:name=".MonthActivity"'))
  edit(main+'AndroidManifest.xml','</application>',`<activity android:name=".MonthActivity" android:exported="false"
            android:theme="@android:style/Theme.Material.Light.Dialog.NoActionBar"
            android:taskAffinity="" android:excludeFromRecents="true" android:noHistory="true"/>
    </application>`);
if (!fs.readFileSync(main+'AndroidManifest.xml','utf8').includes('android:name=".WidgetSync"'))
  edit(main+'AndroidManifest.xml','</application>',`<service android:name=".WidgetSync" android:exported="true"
            android:permission="android.permission.BIND_JOB_SERVICE"/>
    </application>`);
edit(main+'AndroidManifest.xml','</manifest>',`<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>
</manifest>`);
write('res/values/holidays.xml','<resources><string-array name="holidays">'+
  Object.entries(require('../holidays.js')).map(([day,name])=>`<item>${day} ${name}</item>`).join('')+
  '</string-array></resources>');
require('./widget-layout.cjs')(main, write);
if (!fs.readFileSync(main+'AndroidManifest.xml','utf8').includes('android:name=".LedgerWidget"'))
  edit(main+'AndroidManifest.xml','</application>',`<receiver android:name=".LedgerWidget" android:exported="false" android:label="내 생활 가계부">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE"/>
                <action android:name="android.intent.action.DATE_CHANGED"/>
                <action android:name="android.intent.action.TIME_SET"/>
                <action android:name="android.intent.action.TIMEZONE_CHANGED"/>
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/ledger_widget_info"/>
        </receiver>
    </application>`);
write('res/xml/ledger_widget_info.xml',fs.readFileSync(main+'res/xml/calendar_widget_info.xml','utf8').replaceAll('calendar_widget','ledger_widget'));
require('./ledger-layout.cjs')(write);
if (!fs.readFileSync(main+'AndroidManifest.xml','utf8').includes('android:name=".ShoppingWidget"'))
  edit(main+'AndroidManifest.xml','</application>',`<receiver android:name=".ShoppingWidget" android:exported="false" android:label="내 생활 살 것">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE"/></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/shopping_widget_info"/>
        </receiver>
    </application>`);
write('res/xml/shopping_widget_info.xml',fs.readFileSync(main+'res/xml/calendar_widget_info.xml','utf8').replaceAll('calendar_widget','shopping_widget'));
require('./shopping-layout.cjs')(write);
