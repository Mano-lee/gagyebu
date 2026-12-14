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
    @Override protected void handleOnNewIntent(Intent intent) {
        String action = intent.getStringExtra("ledgerAction");
        if ("home".equals(action) || "in".equals(action) || "out".equals(action)) {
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

    @PluginMethod public void updateCalendar(PluginCall call) {
        String data = call.getString("events");
        if (data == null) { call.reject("Missing events"); return; }
        try {
            String ledger = LedgerWidget.project(new org.json.JSONObject(call.getString("ledger","{}"))).toString();
            WidgetSync.local(getContext(), data, ledger, call.getString("source",""), call.getString("secret",""),
                Long.parseLong(call.getString("version","0")), call.getBoolean("dirty",false));
            WidgetSync.schedule(getContext());
            CalendarWidget.refresh(getContext());
            LedgerWidget.refresh(getContext());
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
