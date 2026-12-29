package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.os.Build;
import android.net.Uri;
import android.widget.RemoteViews;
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
            LocalDate today = LocalDate.now();
            SharedPreferences.Editor edit = months(context).edit();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (intent.hasExtra("month")) {
                LocalDate first = LocalDate.ofEpochDay(intent.getLongExtra("month",0));
                if (first.getDayOfMonth() != 1 || first.getYear() < 2 || first.getYear() > 9998) return;
                edit.putLong(String.valueOf(id), first.toEpochDay());
                if (intent.hasExtra("day")) {
                    long epoch = intent.getLongExtra("day",0);
                    if (epoch < first.toEpochDay()-6 || epoch > first.toEpochDay()+36) return;
                    edit.putLong("day" + id, epoch);
                }
            } else {
                edit.remove(String.valueOf(id)).remove("day" + id);
            }
            edit.apply();
            render(context, manager, id, today, readEvents(context), true);
            return;
        }
        if (Intent.ACTION_DATE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction()) ||
            Intent.ACTION_TIME_CHANGED.equals(intent.getAction())) refresh(context);
    }

    // Keep navigation separate from the widget data that sync replaces.
    private static SharedPreferences months(Context context) {
        return context.getSharedPreferences("calendar_months", Context.MODE_PRIVATE);
    }

    // StackView starts at zero and wraps. Swiping up decrements its position.
    private static final int PAGE_COUNT = 2401;
    private static LocalDate monthAt(LocalDate today, int position) {
        int offset = position > PAGE_COUNT / 2 ? PAGE_COUNT - position : -position;
        return today.withDayOfMonth(1).plusMonths(offset);
    }

    private static LocalDate selectedDay(Context context, int id, LocalDate today) {
        return LocalDate.ofEpochDay(months(context).getLong("day" + id, today.toEpochDay()));
    }

    private static LocalDate weekStart(LocalDate day) {
        return day.minusDays(day.getDayOfWeek().getValue() % 7);
    }

    @Override public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor edit = months(context).edit();
        for (int id : ids) edit.remove("day" + id).remove(String.valueOf(id)).remove("layout" + id).remove("data" + id);
        edit.apply();
    }

    private static PendingIntent navigation(Context context, int id, boolean reset) {
        Intent intent = new Intent(context, CalendarWidget.class).setAction(MOVE)
            .setData(Uri.parse("mylife://calendar/" + id + (reset ? "/today" : "/select")))
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        int flags = reset ? PendingIntent.FLAG_IMMUTABLE : Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        return PendingIntent.getBroadcast(context, 0, intent, flags);
    }

    private static PendingIntent open(Context context, LocalDate day) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(OPEN)
            .putExtra("calendarDay", day.toString());
        return PendingIntent.getActivity(context, (int) day.toEpochDay(), intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void showWeek(RemoteViews view, Context context, LocalDate today, LocalDate selected,
                                 JSONArray events, int height) {
        LocalDate start = weekStart(selected), end = start.plusDays(6);
        String first = start.toString(), last = end.toString();
        String range = start.getMonthValue()+"/"+start.getDayOfMonth()+" – "+end.getMonthValue()+"/"+end.getDayOfMonth();
        view.setTextViewText(R.id.week_title, range);
        view.setContentDescription(R.id.agenda, first+" ~ "+last+" 주간 일정 열기");
        ArrayList<JSONArray> week = new ArrayList<>();
        for (int i = 0; i < events.length(); i++) {
            JSONArray event = events.optJSONArray(i);
            if (event != null && event.optString(0).compareTo(last) <= 0 &&
                event.optString(1).compareTo(first) >= 0) week.add(event);
        }
        int[] rows = { R.id.event0, R.id.event1, R.id.event2, R.id.event3, R.id.event4 };
        String focus = selected.toString();
        Comparator<JSONArray> byDate = Comparator.comparing((JSONArray e) -> e.optString(0))
            .thenComparing(e -> e.optString(4));
        int limit = Math.min(rows.length, Math.max(2, (height-46)/27));
        int extra = Math.max(0, week.size() - limit);
        if (extra > 0) {
            // Keep the tapped day's events visible when a week overflows.
            week.sort(Comparator.comparingInt((JSONArray e) ->
                e.optString(0).compareTo(focus) <= 0 && e.optString(1).compareTo(focus) >= 0 ? 0 :
                e.optBoolean(2) ? 3 : e.optString(1).compareTo(focus) < 0 ? 2 : 1).thenComparing(byDate));
            week.subList(limit, week.size()).clear();
        }
        week.sort(byDate);
        view.setTextViewText(R.id.extra, "+"+extra);
        view.setViewVisibility(R.id.extra, extra > 0 ? View.VISIBLE : View.GONE);
        view.setOnClickPendingIntent(R.id.agenda, open(context, selected));
        for (int i=0; i<rows.length; i++) {
            int id = rows[i];
            if (i >= limit) {
                view.setViewVisibility(id, View.GONE);
                continue;
            }
            boolean empty = week.isEmpty() && i == 0;
            view.setViewVisibility(id, i < week.size() || empty ? View.VISIBLE : View.INVISIBLE);
            if (i >= week.size() && !empty) continue;
            LocalDate day = selected;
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
        for (int id : ids) render(context, manager, id, today, events, false);
    }

    private static void render(Context context, AppWidgetManager manager, int id, LocalDate today,
                               JSONArray events, boolean navigate) {
        SharedPreferences state = months(context);
        LocalDate selected = selectedDay(context,id,today);
        String data = today + "/" + events.toString().hashCode();
        boolean alternate = state.getBoolean("layout" + id, false);
        // Recreate the stack at page zero when its anchor or contents change.
        // A wrapped StackView drops cards on an in-place adapter refresh.
        boolean reload = navigate || !data.equals(state.getString("data" + id, ""));
        if (reload) {
            alternate = !alternate;
            state.edit().putBoolean("layout" + id, alternate).putString("data" + id, data).apply();
        }
        RemoteViews view = new RemoteViews(context.getPackageName(),
            alternate ? R.layout.calendar_widget_alt : R.layout.calendar_widget);
        long anchor = state.getLong(String.valueOf(id), today.withDayOfMonth(1).toEpochDay());
        Intent adapter = new Intent(context, MonthService.class)
            .setData(Uri.parse("mylife://calendar/pages/" + id + "/" + anchor + "/" + selected + "/" + data))
            .putExtra("anchor", anchor).putExtra("selected", selected.toEpochDay());
        view.setRemoteAdapter(R.id.months, adapter);
        view.setPendingIntentTemplate(R.id.months, navigation(context, id, false));
        view.setOnClickPendingIntent(R.id.current_month, navigation(context, id, true));
        showWeek(view, context, today, selected, events, widgetHeight(context,id));
        manager.updateAppWidget(id, view);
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

    public static class MonthService extends android.widget.RemoteViewsService {
        @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
            return new Months(getApplicationContext(), LocalDate.ofEpochDay(intent.getLongExtra("anchor",0)),
                LocalDate.ofEpochDay(intent.getLongExtra("selected",0)));
        }
    }

    private static class Months implements android.widget.RemoteViewsService.RemoteViewsFactory {
        private final Context context;
        private final LocalDate anchor, selected;
        private final java.util.Map<String,String> holidays = new java.util.HashMap<>();
        private LocalDate today;
        private JSONArray events;
        Months(Context context, LocalDate anchor, LocalDate selected) {
            this.context = context;
            this.anchor = anchor;
            this.selected = selected;
        }
        @Override public void onCreate() {
            for (String entry : context.getResources().getStringArray(R.array.holidays))
                holidays.put(entry.substring(0,10), entry.substring(11));
            onDataSetChanged();
        }
        @Override public void onDataSetChanged() {
            today = LocalDate.now();
            events = readEvents(context);
        }
        @Override public int getCount() { return PAGE_COUNT; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public boolean hasStableIds() { return true; }
        @Override public long getItemId(int position) { return monthAt(anchor, position).toEpochDay(); }
        @Override public RemoteViews getLoadingView() { return new RemoteViews(context.getPackageName(), R.layout.month_loading); }
        @Override public void onDestroy() {}
        @Override public RemoteViews getViewAt(int position) {
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.calendar_month);
            LocalDate first = monthAt(anchor, position);
            showMonth(view, context, today, first, selected, events, holidays);
            view.setOnClickFillInIntent(R.id.previous_month, new Intent().putExtra("month", first.minusMonths(1).toEpochDay()));
            view.setOnClickFillInIntent(R.id.next_month, new Intent().putExtra("month", first.plusMonths(1).toEpochDay()));
            return view;
        }
    }

    private static void showMonth(RemoteViews view, Context context, LocalDate today, LocalDate first,
                                  LocalDate selected, JSONArray events, java.util.Map<String,String> holidays) {
        int offset = first.getDayOfWeek().getValue() % 7;
        int slots = offset + first.lengthOfMonth();
        view.setViewVisibility(R.id.week4, slots > 28 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setViewVisibility(R.id.week5, slots > 35 ? android.view.View.VISIBLE : android.view.View.GONE);
        view.setTextViewText(R.id.month, first.getYear()+"년 "+first.getMonthValue()+"월");
        for (int row = 0; row < 6; row++) {
            boolean active = first.plusDays(row * 7 - offset).equals(weekStart(selected));
            view.setInt(cell(context,"week",row), "setBackgroundResource", active ? R.drawable.widget_calendar_chip : 0);
        }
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
            view.setInt(id,"setBackgroundResource", current ? R.drawable.widget_today :
                date.equals(selected) ? R.drawable.widget_selected : 0);
            view.setTextViewCompoundDrawables(id,0,0,0,current || total == 0 ? 0 :
                done == total ? R.drawable.widget_done : R.drawable.widget_dot);
            view.setContentDescription(id, key+" "+holidays.getOrDefault(key,"")+", 전체 "+total+"건, 완료 "+done+"건");
            view.setOnClickFillInIntent(id, new Intent().putExtra("month", first.toEpochDay()).putExtra("day", date.toEpochDay()));
        }
    }
}
