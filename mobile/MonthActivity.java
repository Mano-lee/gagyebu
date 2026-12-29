package io.github.manolee.mylife;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;

// The launcher owns horizontal gestures, so browse months in a floating window.
public class MonthActivity extends Activity {
    private int widgetId, slop;
    private float startX, startY;
    private boolean dragging;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        if (widgetId < 0) { finish(); return; }
        slop = ViewConfiguration.get(this).getScaledTouchSlop();
        setFinishOnTouchOutside(true);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        show(0);
        DisplayMetrics screen = getResources().getDisplayMetrics();
        getWindow().setLayout(Math.min(Math.round(360*screen.density), Math.round(screen.widthPixels*0.92f)),
            Math.min(Math.round(392*screen.density), Math.round(screen.heightPixels*0.90f)));
    }

    private void show(int direction) {
        View page = CalendarWidget.monthPicker(this, widgetId);
        page.findViewById(R.id.previous_month).setOnClickListener(v -> move(-1));
        page.findViewById(R.id.next_month).setOnClickListener(v -> move(1));
        page.findViewById(R.id.current_month).setOnClickListener(v -> move(0));
        page.findViewById(R.id.close_picker).setOnClickListener(v -> finish());
        setContentView(page);
        if (direction != 0) {
            page.setTranslationX(-direction * 24 * getResources().getDisplayMetrics().density);
            page.animate().translationX(0).setDuration(150).start();
        }
    }

    private void move(int direction) {
        CalendarWidget.changeMonth(this, widgetId, direction);
        show(direction);
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            startX = event.getX();
            startY = event.getY();
            dragging = false;
        }
        float dx = event.getX() - startX, dy = event.getY() - startY;
        if (!dragging && action == MotionEvent.ACTION_MOVE && Math.abs(dx) > slop && Math.abs(dx) > Math.abs(dy)) {
            // Cancel the day button before it can launch the full calendar.
            MotionEvent cancel = MotionEvent.obtain(event);
            cancel.setAction(MotionEvent.ACTION_CANCEL);
            super.dispatchTouchEvent(cancel);
            cancel.recycle();
            dragging = true;
        }
        if (!dragging) return super.dispatchTouchEvent(event);
        if (action == MotionEvent.ACTION_UP && Math.abs(dx) > 4 * slop && Math.abs(dx) > Math.abs(dy))
            move(dx > 0 ? 1 : -1);
        return true;
    }
}
