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
        check(WidgetSync.accept(prefs,"sample",4,21,events.toString()));
        check(!WidgetSync.accept(prefs,"sample",4,20,"[]"));
        check(!WidgetSync.accept(prefs,"different",4,22,"[]"));
        check(!WidgetSync.accept(prefs,"sample",3,22,"[]"));
        values.put("dirty",true);
        check(!WidgetSync.accept(prefs,"sample",4,22,"[]"));
        check(values.get("events").equals(events.toString()));
        values.put("dirty",false);
        check(WidgetSync.accept(prefs,"sample",4,22,"[]"));
        check(values.get("events").equals("[]"));
        System.out.println("PASS: projection, deletion, version, connection, revision and pending changes");
    }
}
