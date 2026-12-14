package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.os.Build;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import android.view.View;
import org.json.*;

public class CalendarWidget extends AppWidgetProvider {
    @Override public void onEnabled(Context context) { WidgetSync.schedule(context); }
    @Override public void onDisabled(Context context) { WidgetSync.cancel(context); }
    private static void color(RemoteViews view, Context context, int id, int resource) {
        if (Build.VERSION.SDK_INT >= 31) view.setColor(id, "setTextColor", resource);
        else view.setTextColor(id, context.getColor(resource));
    }

    private static int cell(Context context, String name, int index) {
        return context.getResources().getIdentifier(name+index, "id", context.getPackageName());
    }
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
        view.setTextViewText(R.id.extra, "+"+extra);
        view.setViewVisibility(R.id.extra, extra > 0 ? View.VISIBLE : View.GONE);
        view.setOnClickPendingIntent(R.id.agenda, open(context, today));
        for (int i=0; i<rows.length; i++) {
            int id = rows[i];
            boolean empty = week.isEmpty() && i == 0;
            view.setViewVisibility(id, i < week.size() || empty ? View.VISIBLE : View.INVISIBLE);
            if (i >= week.size() && !empty) continue;
            LocalDate day = today;
            String label = "일정이 없어요", when = "", time = "";
            boolean done = false;
            if (!empty) {
                JSONArray e = week.get(i);
                LocalDate from;
                try { from = LocalDate.parse(e.optString(0)); }
                catch (java.time.DateTimeException invalid) { view.setViewVisibility(id, View.INVISIBLE); continue; }
                day = from.isBefore(start) ? start : from;
                done = e.optBoolean(2);
                time = from.isBefore(start) ? "진행 중" : e.optString(4);
                if (time.isEmpty()) time = "종일";
                when = from.isBefore(start) ? "계속" : day.equals(today) ? "오늘" :
                    String.valueOf("일월화수목금토".charAt(day.getDayOfWeek().getValue()%7));
                label = (done ? "✓ " : "") + e.optString(3,"일정");
            }
            int weekday = cell(context,"weekday",i), number = cell(context,"number",i);
            int title = cell(context,"title",i);
            int tone = day.equals(today) ? R.color.widget_accent : R.color.widget_muted;
            color(view, context, weekday, tone);
            color(view, context, number, tone);
            color(view, context, title, done || empty ? R.color.widget_muted : R.color.widget_ink);
            view.setTextViewText(weekday, when);
            view.setTextViewText(number, empty ? "" : String.valueOf(day.getDayOfMonth()));
            view.setTextViewText(title, label);
            view.setTextViewText(cell(context,"time",i),time);
            view.setViewVisibility(cell(context,"bar",i),empty ? View.GONE : View.VISIBLE);
            view.setContentDescription(id,empty ? label : day+" "+time+" "+label);
            view.setOnClickPendingIntent(id, open(context,day));
        }
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetSync.schedule(context);
        java.util.Map<String,String> holidays = new java.util.HashMap<>();
        for (String entry : context.getResources().getStringArray(R.array.holidays))
            holidays.put(entry.substring(0,10),entry.substring(11));
        LocalDate today = LocalDate.now(), first = today.withDayOfMonth(1);
        int offset = first.getDayOfWeek().getValue() % 7;
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_widget);
        int slots = offset + first.lengthOfMonth();
        view.setViewVisibility(R.id.week4, slots > 28 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setViewVisibility(R.id.week5, slots > 35 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setTextViewText(R.id.month, today.getMonthValue()+"월");
        view.setTextViewText(R.id.year, String.valueOf(today.getYear()));
        int currentWeek = (offset+today.getDayOfMonth()-1)/7;
        for(int w=0;w<6;w++) view.setInt(cell(context,"week",w),"setBackgroundResource",
            w == currentWeek ? R.drawable.widget_pill : 0);
        view.setOnClickPendingIntent(R.id.heading, open(context, today));
        JSONArray events;
        try {
            events = new JSONArray(context.getSharedPreferences("widget", 0).getString("events","[]"));
        } catch (JSONException invalid) { events = new JSONArray(); }
        showWeek(view, context, today, events);
        for (int i = 0; i < 42; i++) {
            LocalDate date = first.plusDays(i-offset);
            int id = cell(context,"day",i);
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
            view.setTextViewText(id, String.valueOf(date.getDayOfMonth()));
            color(view, context, id, current ? R.color.widget_on_accent :
                i%7 == 0 || holidays.containsKey(key) ? R.color.widget_sunday : R.color.widget_ink);
            view.setInt(id,"setBackgroundResource", current ? R.drawable.widget_today : 0);
            view.setTextViewCompoundDrawables(id,0,0,0,current || total == 0 ? 0 :
                done == total ? R.drawable.widget_done : R.drawable.widget_dot);
            view.setContentDescription(id, key+" "+holidays.getOrDefault(key,"")+", 전체 "+total+"건, 완료 "+done+"건");
            view.setOnClickPendingIntent(id, open(context, date));
        }
        manager.updateAppWidget(ids, view);
    }
}
