package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.graphics.Color;
import android.widget.RemoteViews;
import java.time.LocalDate;
import org.json.*;

public class CalendarWidget extends AppWidgetProvider {
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, CalendarWidget.class));
        if (ids.length > 0) new CalendarWidget().onUpdate(context, manager, ids);
    }

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (Intent.ACTION_DATE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIME_CHANGED.equals(intent.getAction())) refresh(context);
    }

    private PendingIntent open(Context context, LocalDate day) {
        Intent intent = new Intent(context, MainActivity.class)
            .putExtra("calendarDay", day.toString());
        return PendingIntent.getActivity(context, (int) day.toEpochDay(), intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        LocalDate today = LocalDate.now(), first = today.withDayOfMonth(1);
        int offset = first.getDayOfWeek().getValue() % 7;
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_widget);
        int slots = offset + first.lengthOfMonth();
        view.setViewVisibility(R.id.week4, slots > 28 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setViewVisibility(R.id.week5, slots > 35 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setTextViewText(R.id.heading, today.getYear()+"년 "+today.getMonthValue()+"월    ·    내 생활");
        view.setOnClickPendingIntent(R.id.heading, open(context, today));
        JSONArray events;
        try {
            events = new JSONArray(context.getSharedPreferences("widget", 0).getString("events","[]"));
        } catch (JSONException invalid) { events = new JSONArray(); }
        for (int i = 0; i < 42; i++) {
            LocalDate date = first.plusDays(i-offset);
            int id = context.getResources().getIdentifier("day"+i, "id", context.getPackageName());
            boolean visible = date.getMonth() == today.getMonth();
            view.setViewVisibility(id, visible ? android.view.View.VISIBLE : android.view.View.INVISIBLE);
            if (!visible) continue;
            String key = date.toString();
            int total = 0, done = 0;
            for (int j = 0; j < events.length(); j++) {
                JSONArray event = events.optJSONArray(j);
                if (event == null || key.compareTo(event.optString(0)) < 0 ||
                    key.compareTo(event.optString(1)) > 0) continue;
                total++;
                if (event.optBoolean(2)) done++;
            }
            String count = total == 0 ? "" : (done == total ? "✓" : done > 0 ? "◐" : "") + total;
            boolean current = date.equals(today);
            int color = current ? Color.WHITE : Color.parseColor(total == 0 ? (i%7 == 0 ? "#AA4545" : "#37443F")
                : done == total ? "#187060" : "#584399");
            view.setTextViewText(id, date.getDayOfMonth()+"\n"+count);
            view.setTextColor(id, color);
            view.setInt(id,"setBackgroundColor", current ? Color.parseColor("#1F6F5C") :
                total == 0 ? Color.TRANSPARENT : Color.parseColor(done == total ? "#DAF2E7" : "#EEE8FF"));
            view.setContentDescription(id, key+", 전체 "+total+"건, 완료 "+done+"건");
            view.setOnClickPendingIntent(id, open(context, date));
        }
        manager.updateAppWidget(ids, view);
    }
}
