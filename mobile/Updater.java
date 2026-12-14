package io.github.manolee.mylife;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import androidx.core.content.FileProvider;
import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

final class Updater {
    static Intent prepare(Context context, String version, int code, String hash) throws Exception {
        if (!version.matches("[0-9]+[.][0-9]+[.][0-9]+") || !hash.matches("[a-f0-9]{64}"))
            throw new SecurityException();
        File apk = new File(context.getCacheDir(), "life-update-" + code + ".apk");
        PackageManager pm = context.getPackageManager();
        String name = context.getPackageName();
        PackageInfo installed = pm.getPackageInfo(name, PackageManager.GET_SIGNATURES);
        if (code <= installed.versionCode) throw new SecurityException();
        URL url = new URL("https://mano-lee.github.io/gagyebu/downloads/MyLife-" + version + ".apk");
        HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try {
            if (conn.getResponseCode() != 200) throw new IOException();
            try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                byte[] buffer = new byte[32768];
                int total = 0;
                for (int n; (n = in.read(buffer)) != -1;) {
                    if ((total += n) > 64 * 1024 * 1024) throw new IOException();
                    digest.update(buffer, 0, n);
                    out.write(buffer, 0, n);
                }
            }
            StringBuilder actual = new StringBuilder();
            for (byte b : digest.digest()) actual.append(String.format("%02x", b & 255));
            if (!hash.contentEquals(actual)) throw new SecurityException();
            PackageInfo next = pm.getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNATURES);
            if (next == null || !name.equals(next.packageName) || !version.equals(next.versionName)
                || code != next.versionCode || installed.signatures == null || installed.signatures.length == 0
                || !Arrays.equals(installed.signatures, next.signatures)) throw new SecurityException();
            return new Intent(Intent.ACTION_VIEW).setDataAndType(
                FileProvider.getUriForFile(context, name + ".fileprovider", apk),
                "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception e) {
            apk.delete();
            throw e;
        } finally { conn.disconnect(); }
    }
}
