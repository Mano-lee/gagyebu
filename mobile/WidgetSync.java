package io.github.manolee.mylife;

import android.app.job.*;
import android.content.*;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.AtomicFile;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalDate;
import java.util.Iterator;
import java.util.concurrent.FutureTask;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

// Background reads never write to the sheet. The WebView validates and adopts the
// encrypted inbox on resume, using the same path as an ordinary foreground pull.
public class WidgetSync extends JobService {
    private static final int JOB = 2606;
    private static final String ALIAS = "mylife.widget";
    private FutureTask<Void> running;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("widget",0); }
    static void cancel(Context c) { c.getSystemService(JobScheduler.class).cancel(JOB); }
    static void schedule(Context c) {
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        if (!prefs(c).contains("token") || scheduler.getPendingJob(JOB) != null) return;
        scheduler.schedule(new JobInfo.Builder(JOB,new ComponentName(c, WidgetSync.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
            .setPeriodic(30 * 60 * 1000L).build());
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator generator = KeyGenerator.getInstance("AES","AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return generator.generateKey();
    }

    private static String seal(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        return Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+"."+
            Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    }

    private static String unseal(String token) throws Exception {
        int dot = token.indexOf('.');
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(token.substring(0,dot),0)));
        return new String(cipher.doFinal(Base64.decode(token.substring(dot+1),0)),StandardCharsets.UTF_8);
    }

    private static AtomicFile inbox(Context c) {
        return new AtomicFile(new File(c.getNoBackupFilesDir(),"sheet-inbox.enc"));
    }

    static synchronized String pending(Context c, String source, long version) throws Exception {
        SharedPreferences p=prefs(c);
        if (!source.equals(p.getString("source","")) || p.getBoolean("dirty",true)
                || version>=p.getLong("version",0) || !inbox(c).getBaseFile().exists()) return null;
        JSONObject envelope=new JSONObject(unseal(new String(inbox(c).readFully(),StandardCharsets.UTF_8)));
        if (!p.getString("token","").equals(envelope.getString("token"))) return null;
        JSONObject reply=envelope.getJSONObject("reply");
        return reply.getLong("ver")==p.getLong("version",0)?reply.toString():null;
    }

    static synchronized void local(Context c, String events, String ledger, String source, String secret,
                                   long version, boolean dirty) throws Exception {
        SharedPreferences p = prefs(c);
        if (secret.isEmpty() || !source.matches("drive:[A-Za-z0-9_-]+") && !source.matches("https://script[.]google[.]com/macros/s/[A-Za-z0-9_-]+/exec")) {
            if (p.contains("token")) { cancel(c); inbox(c).delete(); }
            p.edit().clear().putString("events",events).putString("ledger",ledger).apply();
            return;
        }
        String token = p.getString("token","");
        boolean same = source.equals(p.getString("source","")) && !token.isEmpty();
        if (same) {
            try { same = secret.equals(unseal(token)); } catch (Exception expired) { same = false; }
        }
        if (!same) {
            inbox(c).delete();
            p.edit().clear().putString("events",events).putString("ledger",ledger).apply();
            token = seal(secret);
        }
        SharedPreferences.Editor next = p.edit().putString("source",source).putString("token",token)
            .putBoolean("dirty",dirty).putLong("revision",p.getLong("revision",0)+1);
        // On resume the web app may still show an older copy until its foreground pull finishes.
        if (!same || dirty || version >= p.getLong("version",0)) {
            if (inbox(c).getBaseFile().exists()) inbox(c).delete();
            next.putString("events",events).putString("ledger",ledger).putLong("version",version);
        }
        next.apply();
    }

    static JSONArray project(JSONObject tasks) throws Exception {
        JSONArray events = new JSONArray();
        for (Iterator<String> it = tasks.keys(); it.hasNext();) {
            JSONObject event = tasks.getJSONObject(it.next());
            String date = event.optString("date","");
            if (date.isEmpty()) continue;
            String end = event.optString("endDate","");
            if (end.isEmpty()) end = date;
            if (LocalDate.parse(end).isBefore(LocalDate.parse(date))) throw new IOException("Invalid dates");
            events.put(new JSONArray().put(date).put(end).put(event.optBoolean("done"))
                .put(event.getString("title")).put(event.optString("time","")));
        }
        return events;
    }

    private JSONObject fetch(String source,String secret) throws Exception {
        boolean drive = source.matches("drive:[A-Za-z0-9_-]+");
        String access = null;
        if (drive) {
            com.google.android.gms.auth.api.identity.AuthorizationResult result =
                com.google.android.gms.tasks.Tasks.await(
                    com.google.android.gms.auth.api.identity.Identity.getAuthorizationClient(this)
                        .authorize(MainActivity.driveRequest()), 25, java.util.concurrent.TimeUnit.SECONDS);
            access = result.getAccessToken();
            if (access == null) throw new IOException("Sign in required");
        }
        URL url = drive ? new URL("https://www.googleapis.com/drive/v3/files/"+source.substring(6)+"?alt=media")
            : new URL(source+"?clientSchema=6&key="+URLEncoder.encode(secret,"UTF-8"));
        for (int attempt=0; attempt<3; attempt++) {
            HttpURLConnection conn = (HttpURLConnection)url.openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(30000);
                conn.setUseCaches(false);
                if (drive) conn.setRequestProperty("Authorization","Bearer "+access);
                int status = conn.getResponseCode();
                if (drive && status != 200) throw new IOException("Drive unavailable");
                if (status==302 || status==303 || status==301) {
                    url = new URL(url,conn.getHeaderField("Location"));
                    if (!"https".equals(url.getProtocol()) || !"script.googleusercontent.com".equals(url.getHost()))
                        throw new IOException("Unexpected redirect");
                    continue;
                }
                if (status != 200) throw new IOException("Read failed");
                try (Reader reader = new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8)) {
                    char[] buffer = new char[8192];
                    StringBuilder result = new StringBuilder();
                    int count;
                    while ((count=reader.read(buffer))!=-1) {
                        if (Thread.currentThread().isInterrupted() || result.length()+count>16000000)
                            throw new IOException("Read cancelled");
                        result.append(buffer,0,count);
                    }
                    return new JSONObject(result.toString());
                }
            } finally { conn.disconnect(); }
        }
        throw new IOException("Redirect limit");
    }

    static synchronized boolean accept(SharedPreferences p, String token, long revision, long version,
                                       String events, String ledger, AtomicFile file, byte[] encrypted) throws IOException {
        if (Thread.currentThread().isInterrupted() || p.getBoolean("dirty",true) ||
            !token.equals(p.getString("token","")) || revision != p.getLong("revision",0) ||
            version <= p.getLong("version",0)) return false;
        FileOutputStream out=file.startWrite();
        try {
            out.write(encrypted);
            file.finishWrite(out);
        } catch(IOException failure) {
            file.failWrite(out);
            throw failure;
        }
        p.edit().putString("events",events).putString("ledger",ledger).putLong("version",version).apply();
        return true;
    }

    @Override public boolean onStartJob(JobParameters params) {
        SharedPreferences p = prefs(this);
        String token = p.getString("token","");
        long revision = p.getLong("revision",0);
        String source = p.getString("source","");
        if (token.isEmpty() || p.getBoolean("dirty",true)) return false;
        running = new FutureTask<>(() -> {
            try {
                JSONObject reply = fetch(source,unseal(token));
                long version = reply.getLong("ver");
                if (!reply.has("error") && reply.getJSONObject("data").optInt("schemaVersion",0)<=6 && version > p.getLong("version",0)) {
                    JSONObject data=reply.getJSONObject("data");
                    String events=project(data.getJSONObject("tasks")).toString();
                    String ledger=LedgerWidget.project(data).put("shopping",ShoppingWidget.project(data.optJSONObject("shopping"))).toString();
                    String envelope=new JSONObject().put("token",token).put("reply",reply).toString();
                    byte[] encrypted=seal(envelope).getBytes(StandardCharsets.UTF_8);
                    if (accept(p,token,revision,version,events,ledger,inbox(this),encrypted)) {
                        CalendarWidget.refresh(this);
                        LedgerWidget.refresh(this);
                        ShoppingWidget.refresh(this);
                    }
                }
            } catch (Exception unavailable) {
                // Offline, rejected or malformed responses leave the last good snapshot intact.
            } finally {
                if (!Thread.currentThread().isInterrupted()) jobFinished(params,false);
            }
            return null;
        });
        new Thread(running,"sheet-read").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (running!=null) running.cancel(true);
        return false;
    }
}
