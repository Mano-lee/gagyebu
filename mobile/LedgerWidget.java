package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.json.*;

public class LedgerWidget extends AppWidgetProvider {
    static void refresh(Context context) {
        AppWidgetManager manager=AppWidgetManager.getInstance(context);
        int[] ids=manager.getAppWidgetIds(new ComponentName(context,LedgerWidget.class));
        if(ids.length>0)new LedgerWidget().onUpdate(context,manager,ids);
    }

    @Override public void onReceive(Context context,Intent intent) {
        super.onReceive(context,intent);
        String action=intent.getAction();
        if(Intent.ACTION_DATE_CHANGED.equals(action)||Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            ||Intent.ACTION_TIME_CHANGED.equals(action))refresh(context);
    }

    private static long sum(JSONArray items) throws JSONException {
        long total=0;
        if(items!=null)for(int i=0;i<items.length();i++)total+=items.getJSONObject(i).getLong("amt");
        return total;
    }

    // Discard transaction descriptions and keep only per-period and per-day totals.
    static JSONObject project(JSONObject data) throws JSONException {
        JSONObject periods=data.getJSONObject("p"), totals=new JSONObject(), cards=new JSONObject(), days=new JSONObject();
        int start=data.optInt("day",0);
        for(Iterator<String> it=periods.keys();it.hasNext();) {
            String key=it.next();
            if(start==0)start=LocalDate.parse(key).getDayOfMonth();
            JSONObject m=periods.getJSONObject(key);
            JSONObject item=new JSONObject().put("start",m.opt("start")).put("fixed",sum(m.optJSONArray("fixed")))
                .put("plan",sum(m.optJSONArray("plan")));
            long income=0,debit=0;
            JSONArray transactions=m.getJSONArray("tx");
            for(int i=0;i<transactions.length();i++) {
                JSONObject t=transactions.getJSONObject(i);
                long amount=t.getLong("amt");
                if("in".equals(t.optString("type")))income+=amount;
                if(!"out".equals(t.optString("type")))continue;
                String date=t.getString("date");
                long net=amount-t.optLong("back");
                days.put(date,days.optLong(date)+net);
                debit+=net;
                if("credit".equals(t.optString("pay"))) {
                    String month=date.substring(0,7);
                    cards.put(month,cards.optLong(month)+amount);
                    debit-=amount;
                }
            }
            totals.put(key,item.put("income",income).put("debit",debit));
        }
        return new JSONObject().put("day",start==0?1:start).put("cardDay",data.optInt("cardDay",13))
            .put("periods",totals).put("cards",cards).put("days",days);
    }

    static class Budget {
        final LocalDate start,end;
        final int days,percent;
        final boolean known;
        final long remaining,spent,daily;
        Budget(JSONObject snapshot,LocalDate now) {
            int day=snapshot.optInt("day",1);
            LocalDate date=now.withDayOfMonth(day);
            start=now.isBefore(date)?date.minusMonths(1):date;
            end=start.plusMonths(1).minusDays(1);
            days=(int)ChronoUnit.DAYS.between(now,end)+1;
            JSONObject periods=snapshot.optJSONObject("periods"),current=null,previous=null;
            String best="";
            if(periods!=null) {
                current=periods.optJSONObject(start.toString());
                for(Iterator<String> it=periods.keys();it.hasNext();) {
                    String key=it.next();
                    if(key.compareTo(start.toString())<0 && key.compareTo(best)>0)best=key;
                }
                previous=periods.optJSONObject(best);
            }
            JSONObject base=current!=null?current:previous;
            known=base!=null&&!base.isNull("start");
            YearMonth billing=YearMonth.from(start).minusMonths(snapshot.optInt("cardDay",13)<day?0:1);
            JSONObject cards=snapshot.optJSONObject("cards"),byDay=snapshot.optJSONObject("days");
            long bill=cards==null?0:cards.optLong(billing.toString());
            spent=byDay==null?0:byDay.optLong(now.toString());
            remaining=(base==null?0:base.optLong("start")-base.optLong("fixed"))-bill+
                (current==null?0:current.optLong("income")-current.optLong("debit")-current.optLong("plan"));
            daily=Math.max(0,remaining)/days;
            long funds=(known?base.optLong("start"):0)+(current==null?0:current.optLong("income"));
            percent=known&&funds>0?(int)Math.min(100,Math.max(0,Math.round(100.0*remaining/funds))):-1;
        }
    }

    private PendingIntent open(Context context,String action,int code) {
        Intent intent=new Intent(context,MainActivity.class).setAction("io.github.manolee.ledger."+action)
            .putExtra("ledgerAction",action);
        return PendingIntent.getActivity(context,code,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private static String won(long amount) {return String.format(Locale.KOREA,"%,d원",amount);}
    private static String shortDate(LocalDate date) {return date.getMonthValue()+"."+date.getDayOfMonth();}

    @Override public void onUpdate(Context context,AppWidgetManager manager,int[] ids) {
        RemoteViews v=new RemoteViews(context.getPackageName(),R.layout.ledger_widget);
        LocalDate today=LocalDate.now();
        Budget b;
        try {
            String raw=context.getSharedPreferences("widget",0).getString("ledger","{}");
            b=new Budget(new JSONObject(raw),today);
        } catch(Exception bad) { b=new Budget(new JSONObject(),today); }
        v.setTextViewText(R.id.budgetRange,shortDate(b.start)+" – "+shortDate(b.end));
        v.setTextViewText(R.id.budgetBalance,b.known?won(b.remaining):"시작 잔고를 입력하세요");
        v.setTextViewText(R.id.balanceLabel,b.percent<0?"남은 생활비":"남은 생활비 · "+b.percent+"%");
        v.setProgressBar(R.id.balanceBar,100,Math.max(b.percent,0),false);
        v.setViewVisibility(R.id.balanceBar,b.percent<0?android.view.View.INVISIBLE:android.view.View.VISIBLE);
        v.setTextViewText(R.id.todaySpent,won(b.spent));
        v.setTextViewText(R.id.availablePerDay,b.known?won(b.daily):"—");
        v.setTextViewText(R.id.daysRemaining,b.days+"일");
        v.setOnClickPendingIntent(R.id.ledgerSummary,open(context,"home",0));
        v.setOnClickPendingIntent(R.id.addExpense,open(context,"out",1));
        v.setOnClickPendingIntent(R.id.addIncome,open(context,"in",2));
        manager.updateAppWidget(ids,v);
    }
}
