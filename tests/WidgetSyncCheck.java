package io.github.manolee.mylife;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.json.*;

// Run against the compiled WidgetSync class on a disposable Android emulator.
// Only in-memory preferences and synthetic JSON are used.
public class WidgetSyncCheck {
    static void check(boolean result) {
        if (!result) throw new AssertionError("Widget sync regression");
    }

    public static void main(String[] args) throws Exception {
        JSONObject data = new JSONObject();
        data.put("memo",new JSONObject().put("title","undated"));
        data.put("event",new JSONObject().put("date","2027-01-01").put("endDate","2027-01-02")
            .put("title","trip").put("notes","private").put("time","10:30").put("done",true));
        JSONArray events = WidgetSync.project(data);
        check(events.length()==1);
        check(events.getJSONArray(0).getString(1).equals("2027-01-02"));
        check(events.getJSONArray(0).getBoolean(2));
        check(events.getJSONArray(0).getString(4).equals("10:30"));
        check(!events.toString().contains("private"));
        JSONObject dataSet = new JSONObject("{day:21,cardDay:13,p:{'2026-11-21':{start:1000000,"+
            "fixed:[{amt:100000}],plan:[{amt:50000}],tx:["+
            "{type:'out',amt:70000,pay:'credit',date:'2026-11-28'},"+
            "{type:'out',amt:20000,pay:'credit',date:'2026-12-14',back:5000},"+
            "{type:'out',amt:13000,date:'2026-12-14',back:1000,memo:'secret'},"+
            "{type:'in',amt:27000,date:'2026-12-14'}]}}}");
        JSONObject projection=LedgerWidget.project(dataSet);
        check(!projection.toString().contains("secret"));
        LedgerWidget.Budget budget = new LedgerWidget.Budget(projection,java.time.LocalDate.parse("2026-12-14"));
        check(budget.known && budget.days==7 && budget.spent==27000 && budget.remaining==800000 && budget.daily==114285);
        LedgerWidget.Budget next = new LedgerWidget.Budget(projection,java.time.LocalDate.parse("2026-12-21"));
        check(next.remaining==880000 && next.days==31 && next.spent==0);
        check(!new LedgerWidget.Budget(new JSONObject(),java.time.LocalDate.now()).known);
        android.util.AtomicFile file=new android.util.AtomicFile(new java.io.File("/data/local/tmp/life-test-inbox"));
        byte[] sample={3,1,4};
        Map<String,Object> values = new HashMap<>();
        values.put("dirty",false);
        values.put("revision",4L);
        values.put("version",20L);
        values.put("token","sample");
        ClassLoader loader=WidgetSyncCheck.class.getClassLoader();
        Object editor=Proxy.newProxyInstance(loader,new Class[]{SharedPreferences.Editor.class},(p,m,a)->{
            if(m.getName().startsWith("put")) { values.put((String)a[0],a[1]); return p; }
            return null;
        });
        SharedPreferences prefs=(SharedPreferences)Proxy.newProxyInstance(loader,new Class[]{SharedPreferences.class},
            (p,m,a)->m.getName().equals("edit")?editor:values.get(a[0]));
        check(WidgetSync.accept(prefs,"sample",4,21,events.toString(),projection.toString(),file,sample));
        check(!WidgetSync.accept(prefs,"sample",4,20,"[]",projection.toString(),file,sample));
        check(!WidgetSync.accept(prefs,"different",4,22,"[]",projection.toString(),file,sample));
        check(!WidgetSync.accept(prefs,"sample",3,22,"[]",projection.toString(),file,sample));
        values.put("dirty",true);
        check(!WidgetSync.accept(prefs,"sample",4,22,"[]",projection.toString(),file,sample));
        check(values.get("events").equals(events.toString()));
        values.put("dirty",false);
        check(WidgetSync.accept(prefs,"sample",4,22,"[]",projection.toString(),file,sample));
        check(values.get("events").equals("[]"));
        check(java.util.Arrays.equals(file.readFully(),sample));
        check(values.get("ledger").equals(projection.toString()));
        file.delete();
        System.out.println("PASS: ledger calculation, cache, projection, deletion, version, connection, revision and pending changes");
    }
}
