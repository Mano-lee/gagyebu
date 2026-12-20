package io.github.manolee.mylife;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "Life")
public class LifePlugin extends Plugin {
    @PluginMethod public void driveToken(PluginCall call) {
        MainActivity activity = (MainActivity)getActivity();
        activity.runOnUiThread(() -> activity.authorizeDrive(call));
    }

    private volatile boolean updating;

    @PluginMethod public synchronized void installUpdate(PluginCall call) {
        if (updating) { call.reject("이미 업데이트 중이에요."); return; }
        updating = true;
        if (getContext().getPackageManager().canRequestPackageInstalls()) {
            download(call);
            return;
        }
        try {
            Intent settings = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                android.net.Uri.parse("package:" + getContext().getPackageName()));
            startActivityForResult(call, settings, "installPermission");
        } catch (Exception e) {
            updating = false;
            call.reject("설정에서 내 생활의 앱 설치를 허용해 주세요.");
        }
    }

    @ActivityCallback private void installPermission(PluginCall call, ActivityResult result) {
        if (call == null || !getContext().getPackageManager().canRequestPackageInstalls()) {
            updating = false;
            if (call != null) call.reject("설치 권한을 허용해야 업데이트할 수 있어요.");
            return;
        }
        download(call);
    }

    private void download(PluginCall call) {
        notifyListeners("updateDownload", new JSObject());
        new Thread(() -> {
            try {
                Intent intent = Updater.prepare(getContext(), call.getString("version",""),
                    call.getInt("code",0), call.getString("sha256",""));
                getActivity().runOnUiThread(() -> {
                    try {
                        getActivity().startActivity(intent);
                        call.resolve();
                    } catch (Exception e) { call.reject("설치 화면을 열지 못했어요."); }
                    finally { updating = false; }
                });
            } catch (Exception e) {
                updating = false;
                call.reject(e instanceof SecurityException ? "APK 검증에 실패해 설치를 중단했어요." :
                    "다운로드에 실패했어요. 인터넷 연결과 저장 공간을 확인해 주세요.");
            }
        }).start();
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        String action = intent.getStringExtra("ledgerAction");
        if ("shopping".equals(action) || "home".equals(action) || "in".equals(action) || "out".equals(action)) {
            intent.removeExtra("ledgerAction");
            JSObject event = new JSObject();
            event.put("action",action);
            notifyListeners("openLedger",event,true);
            return;
        }
        String day = intent.getStringExtra("calendarDay");
        if (day == null || !day.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return;
        intent.removeExtra("calendarDay");
        JSObject detail = new JSObject();
        detail.put("day", day);
        notifyListeners("openDay", detail, true);
    }

    @PluginMethod public void shoppingChecks(PluginCall call) {
        try {
            JSObject result=new JSObject();
            result.put("checks",ShoppingWidget.collect(getContext(),call.getObject("ack")));
            call.resolve(result);
        } catch (Exception error) { call.reject("Shopping widget unavailable"); }
    }

    @PluginMethod public void updateCalendar(PluginCall call) {
        String data = call.getString("events");
        if (data == null) { call.reject("Missing events"); return; }
        try {
            String ledger = LedgerWidget.project(new org.json.JSONObject(call.getString("ledger","{}"))).put("shopping",new org.json.JSONArray(call.getString("shopping","[]"))).toString();
            WidgetSync.local(getContext(), data, ledger, call.getString("source",""), call.getString("secret",""),
                Long.parseLong(call.getString("version","0")), call.getBoolean("dirty",false));
            WidgetSync.schedule(getContext());
            CalendarWidget.refresh(getContext());
            LedgerWidget.refresh(getContext());
            ShoppingWidget.refresh(getContext());
            call.resolve();
        } catch (Exception e) { call.reject("Widget update failed"); }
    }

    @PluginMethod public void pendingSync(PluginCall call) {
        JSObject result = new JSObject();
        try {
            String json = WidgetSync.pending(getContext(),call.getString("source",""),
                Long.parseLong(call.getString("version","0")));
            if (json != null) result.put("json",json);
        } catch (Exception ignored) { /* The regular foreground pull is still available. */ }
        call.resolve(result);
    }

    @PluginMethod public void appVersion(PluginCall call) {
        try {
            android.content.pm.PackageInfo info = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(),0);
            JSObject result = new JSObject();
            result.put("code",info.versionCode);
            result.put("version",info.versionName);
            call.resolve(result);
        } catch (Exception e) { call.reject("Version unavailable"); }
    }

    @PluginMethod public void backup(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("filename"));
        startActivityForResult(call, intent, "writeBackup");
    }

    @ActivityCallback private void writeBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        bridge.execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
                out.write(call.getString("json").getBytes(StandardCharsets.UTF_8));
            } catch (Exception e) {
                call.reject("Backup failed", e);
                return;
            }
            call.resolve();
        });
    }
}
