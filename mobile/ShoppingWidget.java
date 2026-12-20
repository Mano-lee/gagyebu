package io.github.manolee.mylife;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.view.View;
import android.widget.RemoteViews;
import java.util.*;
import org.json.*;

public class ShoppingWidget extends AppWidgetProvider {
    private static final String CHECK="io.github.manolee.mylife.CHECK_SHOPPING";
    private static final String NEXT="io.github.manolee.mylife.NEXT_SHOPPING";
    private static final int[] labels={R.id.shopItem0,R.id.shopItem1,R.id.shopItem2};
    private static final int[] checks={R.id.shopCheck0,R.id.shopCheck1,R.id.shopCheck2};
    private static SharedPreferences pending(Context c){return c.getSharedPreferences("shoppingPending",0);}

    static JSONArray project(JSONObject items) throws JSONException {
        JSONArray result=new JSONArray();
        if(items==null)return result;
        List<JSONObject> active=new ArrayList<>();
        for(Iterator<String> keys=items.keys();keys.hasNext();){
            JSONObject item=items.getJSONObject(keys.next());
            if(!item.optBoolean("done"))active.add(item);
        }
        active.sort(Comparator.comparing((JSONObject i)->i.optBoolean("wish"))
            .thenComparing((a,b)->Long.compare(b.optLong("created"),a.optLong("created"))));
        for(JSONObject item:active)result.put(new JSONArray().put(item.getString("id")).put(item.getString("name"))
            .put(item.optString("qty")).put(item.optLong("price")).put(item.optBoolean("wish")));
        return result;
    }

    // Keep checks separate from widget snapshots. Only the app can acknowledge a persisted edit.
    static synchronized JSONObject collect(Context c,JSONObject ack) throws JSONException {
        SharedPreferences p=pending(c);
        SharedPreferences.Editor editor=p.edit();
        JSONObject result=new JSONObject();
        for(Map.Entry<String,?> entry:p.getAll().entrySet()){
            String key=entry.getKey();
            if(!key.startsWith("buy_"))continue;
            long time=(Long)entry.getValue();
            if(ack!=null&&ack.optLong(key)==time)editor.remove(key);
            else result.put(key,time);
        }
        editor.apply();
        return result;
    }

    static void refresh(Context c){
        AppWidgetManager manager=AppWidgetManager.getInstance(c);
        int[] ids=manager.getAppWidgetIds(new ComponentName(c,ShoppingWidget.class));
        if(ids.length>0)new ShoppingWidget().onUpdate(c,manager,ids);
    }
    @Override public void onReceive(Context c,Intent intent){
        super.onReceive(c,intent);
        if(CHECK.equals(intent.getAction())){
            String id=intent.getStringExtra("item");
            if(id!=null&&id.matches("buy_[A-Za-z0-9_-]+")){
                pending(c).edit().putLong(id,System.currentTimeMillis()).apply();
                refresh(c);
            }
        }else if(NEXT.equals(intent.getAction())){
            pending(c).edit().putInt("page",pending(c).getInt("page",0)+1).apply();
            refresh(c);
        }
    }

    @Override public void onUpdate(Context c,AppWidgetManager manager,int[] ids){
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.shopping_widget);
        int flags=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open=PendingIntent.getActivity(c,31,new Intent(c,MainActivity.class)
            .setAction("io.github.manolee.ledger.shopping").putExtra("ledgerAction","shopping"),flags);
        List<JSONArray> rows=new ArrayList<>();
        long total=0;
        try{
            String raw=c.getSharedPreferences("widget",0).getString("ledger","{}");
            JSONArray items=new JSONObject(raw).optJSONArray("shopping");
            for(int i=0;items!=null&&i<items.length();i++){
                JSONArray row=items.getJSONArray(i);
                if(!pending(c).contains(row.getString(0))){rows.add(row);total+=row.optLong(3);}
            }
        }catch(JSONException ignored){}
        int pages=Math.max(1,(rows.size()+2)/3),page=pending(c).getInt("page",0)%pages;
        v.setTextViewText(R.id.shopHeading,String.format(Locale.KOREA,"살 것  %d   ·   예상 %,d원",rows.size(),total));
        v.setOnClickPendingIntent(R.id.shopHeading,open);
        v.setTextViewText(R.id.shopNext,pages==1?"열기  ›":(page+1)+"/"+pages+"  ›");
        v.setOnClickPendingIntent(R.id.shopNext,pages==1?open:PendingIntent.getBroadcast(c,32,
            new Intent(c,ShoppingWidget.class).setAction(NEXT),flags));
        for(int i=0;i<3;i++){
            int pos=page*3+i;
            boolean show=pos<rows.size();
            v.setViewVisibility(checks[i],show?View.VISIBLE:View.INVISIBLE);
            v.setOnClickPendingIntent(labels[i],open);
            if(!show){
                v.setTextViewText(labels[i],i==0?"살 물건을 추가해 보세요":"");
                continue;
            }
            JSONArray item=rows.get(pos);
            String id=item.optString(0);
            v.setTextViewText(labels[i],(item.optBoolean(4)?"☆  ":"")+item.optString(1)+"  "+item.optString(2));
            v.setContentDescription(checks[i],item.optString(1)+" 구매 완료");
            Intent check=new Intent(c,ShoppingWidget.class).setAction(CHECK)
                .setData(android.net.Uri.fromParts("shopping",id,null)).putExtra("item",id);
            v.setOnClickPendingIntent(checks[i],PendingIntent.getBroadcast(c,33,check,flags));
        }
        manager.updateAppWidget(ids,v);
    }
}
