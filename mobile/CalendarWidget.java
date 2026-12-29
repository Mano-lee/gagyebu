package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.os.Build;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import android.view.View;
import org.json.*;

public class CalendarWidget extends AppWidgetProvider {
    private static final String OPEN = "io.github.manolee.mylife.OPEN_CALENDAR";
    private static final String MOVE = "io.github.manolee.mylife.MOVE_MONTH";
    @Override public void onEnabled(Context context) { WidgetSync.schedule(context); }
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
        if (MOVE.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
            if (id < 0) return;
            RemoteViews navigation = new RemoteViews(context.getPackageName(), R.layout.calendar_widget);
            navigation.setScrollPosition(R.id.months, intent.getIntExtra("direction", 1)>0 ? 1 : 0);
            AppWidgetManager.getInstance(context).partiallyUpdateAppWidget(id, navigation);
            return;
        }
        if (Intent.ACTION_DATE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIME_CHANGED.equals(intent.getAction())) refresh(context);
    }

    private PendingIntent move(Context context, int id, int direction) {
        Intent intent = new Intent(context, CalendarWidget.class).setAction(MOVE)
            .setData(Uri.parse("mylife://month/" + id + "/" + direction))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).putExtra("direction", direction);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent open(Context context, LocalDate day) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(OPEN)
            .putExtra("calendarDay", day.toString());
        return PendingIntent.getActivity(context, (int) day.toEpochDay(), intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void showWeek(RemoteViews view, Context context, LocalDate today, JSONArray events, int height) {
        LocalDate start = today.minusDays(today.getDayOfWeek().getValue() % 7);
        String first = start.toString(), last = start.plusDays(6).toString();
        ArrayList<JSONArray> week = new ArrayList<>();
        for (int i = 0; i < events.length(); i++) {
            JSONArray event = events.optJSONArray(i);
            if (event != null && event.optString(0).compareTo(last) <= 0 &&
                event.optString(1).compareTo(first) >= 0) week.add(event);
        }
        int[] rows = { R.id.event0, R.id.event1, R.id.event2, R.id.event3, R.id.event4 };
        String now = today.toString();
        Comparator<JSONArray> byDate = Comparator.comparing((JSONArray e) -> e.optString(0))
            .thenComparing(e -> e.optString(4));
        int limit = Math.min(rows.length, Math.max(2, (height-46)/27));
        int extra = Math.max(0, week.size() - limit);
        if (extra > 0) {
            // Keep ongoing and upcoming unfinished appointments in the limited space.
            week.sort(Comparator.comparingInt((JSONArray e) -> e.optBoolean(2) ? 2 :
                e.optString(1).compareTo(now) < 0 ? 1 : 0).thenComparing(byDate));
            week.subList(limit, week.size()).clear();
        }
        week.sort(byDate);
        view.setTextViewText(R.id.extra, "+"+extra);
        view.setViewVisibility(R.id.extra, extra > 0 ? View.VISIBLE : View.GONE);
        view.setOnClickPendingIntent(R.id.agenda, open(context, today));
        for (int i=0; i<rows.length; i++) {
            int id = rows[i];
            if (i >= limit) {
                view.setViewVisibility(id, View.GONE);
                continue;
            }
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
            int number = cell(context,"number",i);
            int title = cell(context,"title",i);
            int tone = day.equals(today) ? R.color.widget_calendar_blue : R.color.widget_calendar_secondary;
            color(view, context, number, tone);
            color(view, context, title, done || empty ? R.color.widget_calendar_secondary : R.color.widget_calendar_text);
            view.setTextViewText(number, empty ? "" : day.getDayOfMonth()+" "+when);
            view.setTextViewText(title, label);
            view.setTextViewText(cell(context,"time",i),time);
            view.setViewVisibility(cell(context,"bar",i),empty ? View.GONE : View.VISIBLE);
            view.setContentDescription(id,empty ? label : day+" "+time+" "+label);
            view.setOnClickPendingIntent(id, open(context,day));
        }
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        WidgetSync.schedule(context);
        LocalDate today = LocalDate.now();
        JSONArray events = readEvents(context);
        for (int id : ids) {
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_widget);
            Intent adapter = new Intent(context, MonthService.class)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                .setData(Uri.parse("mylife://calendar/" + id));
            view.setRemoteAdapter(R.id.months, adapter);
            // The launcher fills in only the selected day on this explicit activity intent.
            int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
            Intent template = new Intent(context, MainActivity.class).setAction(OPEN)
                .setData(Uri.parse("mylife://calendar/open/" + id));
            view.setPendingIntentTemplate(R.id.months, PendingIntent.getActivity(context, id, template, flags));
            view.setOnClickPendingIntent(R.id.previous_month, move(context, id, -1));
            view.setOnClickPendingIntent(R.id.next_month, move(context, id, 1));
            view.setOnClickPendingIntent(R.id.calendar_panel, open(context, today));
            showWeek(view, context, today, events, widgetHeight(context,id));
            manager.updateAppWidget(id, view);
        }
        manager.notifyAppWidgetViewDataChanged(ids, R.id.months);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
                                                   int id, android.os.Bundle options) {
        onUpdate(context, manager, new int[]{id});
    }

    private static int widgetHeight(Context context, int id) {
        android.os.Bundle options = AppWidgetManager.getInstance(context).getAppWidgetOptions(id);
        boolean portrait = context.getResources().getConfiguration().orientation ==
            android.content.res.Configuration.ORIENTATION_PORTRAIT;
        String key = portrait ? AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT;
        // Reserve the widget's vertical padding and the launcher's edge insets.
        return Math.max(96, options.getInt(key, 180)-22);
    }

    private static JSONArray readEvents(Context context) {
        try {
            return new JSONArray(context.getSharedPreferences("widget", 0).getString("events","[]"));
        } catch (JSONException invalid) { return new JSONArray(); }
    }

    public static class MonthService extends RemoteViewsService {
        @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
            return new MonthFactory(getApplicationContext(), intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1));
        }
    }

    private static class MonthFactory implements RemoteViewsService.RemoteViewsFactory {
        private final Context context;
        private final java.util.Map<String,String> holidays = new java.util.HashMap<>();
        private LocalDate today;
        private JSONArray events;
        private final int widgetId;
        private int height;
        MonthFactory(Context context, int widgetId) { this.context = context; this.widgetId = widgetId; }
        @Override public void onCreate() {
            for (String entry : context.getResources().getStringArray(R.array.holidays))
                holidays.put(entry.substring(0,10),entry.substring(11));
        }
        @Override public void onDataSetChanged() {
            today = LocalDate.now();
            events = readEvents(context);
            height = widgetHeight(context,widgetId);
        }
        @Override public int getCount() { return 2; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public boolean hasStableIds() { return true; }
        @Override public long getItemId(int position) { return position; }
        @Override public RemoteViews getLoadingView() { return null; }
        @Override public void onDestroy() {}
        @Override public RemoteViews getViewAt(int position) {
            LocalDate first = today.withDayOfMonth(1).plusMonths(position);
            RemoteViews view = monthView(context, today, first, events, holidays);
            if (Build.VERSION.SDK_INT >= 31)
                view.setViewLayoutHeight(R.id.month_page, height, android.util.TypedValue.COMPLEX_UNIT_DIP);
            return view;
        }
    }

    private static RemoteViews monthView(Context context, LocalDate today, LocalDate first,
                                         JSONArray events, java.util.Map<String,String> holidays) {
        int offset = first.getDayOfWeek().getValue() % 7;
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_month);
        int slots = offset + first.lengthOfMonth();
        view.setViewVisibility(R.id.week4, slots > 28 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setViewVisibility(R.id.week5, slots > 35 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setTextViewText(R.id.month, first.getYear()+"년 "+first.getMonthValue()+"월");
        LocalDate selected = today.withDayOfMonth(1).equals(first) ? today : first;
        view.setOnClickFillInIntent(R.id.month, new Intent().putExtra("calendarDay", selected.toString()));
        for (int i = 0; i < 42; i++) {
            LocalDate date = first.plusDays(i-offset);
            int id = cell(context,"day",i);
            boolean adjacent = date.getMonth() != first.getMonth();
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
            color(view, context, id, current ? R.color.widget_calendar_on_blue :
                adjacent ? R.color.widget_calendar_adjacent :
                i%7 == 0 || holidays.containsKey(key) ? R.color.widget_sunday : R.color.widget_calendar_text);
            view.setInt(id,"setBackgroundResource", current ? R.drawable.widget_today : 0);
            view.setTextViewCompoundDrawables(id,0,0,0,current || total == 0 ? 0 :
                done == total ? R.drawable.widget_done : R.drawable.widget_dot);
            view.setContentDescription(id, key+" "+holidays.getOrDefault(key,"")+", 전체 "+total+"건, 완료 "+done+"건");
            view.setOnClickFillInIntent(id, new Intent().putExtra("calendarDay",key));
        }
        return view;
    }
}
