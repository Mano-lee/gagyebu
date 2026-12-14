package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.graphics.Color;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import android.view.View;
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

    private void showWeek(RemoteViews view, Context context, LocalDate today, JSONArray events) {
        LocalDate start = today.minusDays(today.getDayOfWeek().getValue() % 7);
        String first = start.toString(), last = start.plusDays(6).toString();
        ArrayList<JSONArray> week = new ArrayList<>();
        for (int i = 0; i < events.length(); i++) {
            JSONArray event = events.optJSONArray(i);
            if (event != null && event.optString(0).compareTo(last) <= 0 &&
                event.optString(1).compareTo(first) >= 0) week.add(event);
        }
        int[] rows = { R.id.event0, R.id.event1, R.id.event2, R.id.event3 };
        String now = today.toString();
        Comparator<JSONArray> byDate = Comparator.comparing((JSONArray e) -> e.optString(0))
            .thenComparing(e -> e.optString(4));
        int extra = Math.max(0, week.size() - rows.length);
        if (extra > 0) {
            // Keep ongoing and upcoming unfinished appointments in the limited space.
            week.sort(Comparator.comparingInt((JSONArray e) -> e.optBoolean(2) ? 2 :
                e.optString(1).compareTo(now) < 0 ? 1 : 0).thenComparing(byDate));
            week.subList(rows.length, week.size()).clear();
        }
        week.sort(byDate);
        view.setTextViewText(R.id.agenda, "이번 주 일정" + (extra > 0 ? "  +"+extra : ""));
        view.setOnClickPendingIntent(R.id.agenda, open(context, today));
        for (int i=0; i<rows.length; i++) {
            int id = rows[i];
            boolean empty = week.isEmpty() && i == 0;
            view.setViewVisibility(id, i < week.size() || empty ? View.VISIBLE : View.INVISIBLE);
            if (i >= week.size() && !empty) continue;
            LocalDate day = today;
            String label = "일정이 없어요";
            boolean done = false;
            if (!empty) {
                JSONArray e = week.get(i);
                LocalDate from;
                try { from = LocalDate.parse(e.optString(0)); }
                catch (java.time.DateTimeException invalid) { view.setViewVisibility(id, View.INVISIBLE); continue; }
                day = from.isBefore(start) ? start : from;
                done = e.optBoolean(2);
                String time = e.optString(4);
                String when = from.isBefore(start) ? "계속" : day.equals(today) ? "오늘" :
                    String.valueOf("일월화수목금토".charAt(day.getDayOfWeek().getValue()%7));
                label = (done ? "✓ " : "") + when + (time.isEmpty() || from.isBefore(start) ? "" : " "+time)
                    + "  " + e.optString(3,"일정");
            }
            view.setTextColor(id, Color.parseColor(empty || done ? "#61756D" : day.equals(today) ? "#14634F" : "#292D38"));
            view.setTextViewText(id, label);
            view.setOnClickPendingIntent(id, open(context,day));
        }
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        LocalDate today = LocalDate.now(), first = today.withDayOfMonth(1);
        int offset = first.getDayOfWeek().getValue() % 7;
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_widget);
        int slots = offset + first.lengthOfMonth();
        view.setViewVisibility(R.id.week4, slots > 28 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setViewVisibility(R.id.week5, slots > 35 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setTextViewText(R.id.heading, today.getYear()+"년 "+today.getMonthValue()+"월");
        view.setOnClickPendingIntent(R.id.heading, open(context, today));
        JSONArray events;
        try {
            events = new JSONArray(context.getSharedPreferences("widget", 0).getString("events","[]"));
        } catch (JSONException invalid) { events = new JSONArray(); }
        showWeek(view, context, today, events);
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
            boolean current = date.equals(today);
            int color = current ? Color.WHITE : Color.parseColor(total == 0 ? (i%7 == 0 ? "#AA4545" : "#37443F")
                : done == total ? "#187060" : "#584399");
            view.setTextViewText(id, String.valueOf(date.getDayOfMonth()));
            view.setTextColor(id, color);
            view.setInt(id,"setBackgroundColor", current ? Color.parseColor("#1F6F5C") :
                total == 0 ? Color.TRANSPARENT : Color.parseColor(done == total ? "#DAF2E7" : "#EEE8FF"));
            view.setContentDescription(id, key+", 전체 "+total+"건, 완료 "+done+"건");
            view.setOnClickPendingIntent(id, open(context, date));
        }
        manager.updateAppWidget(ids, view);
    }
}
