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
        getContext().getSharedPreferences("widget", 0).edit().putString("events", data).apply();
        CalendarWidget.refresh(getContext());
        call.resolve();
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
