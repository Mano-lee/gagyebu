package io.github.manolee.mylife;

import android.os.Bundle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.PluginCall;
import com.getcapacitor.JSObject;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private PluginCall pendingAuthorization;
    static AuthorizationRequest driveRequest() { return driveRequest(false); }

    private static AuthorizationRequest driveRequest(boolean interactive) {
        AuthorizationRequest.Builder builder = AuthorizationRequest.builder().setRequestedScopes(
            Collections.singletonList(new Scope("https://www.googleapis.com/auth/drive.appdata")));
        if (interactive) builder.setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT);
        return builder.build();
    }

    private final ActivityResultLauncher<IntentSenderRequest> consent = registerForActivityResult(
        new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = pendingAuthorization;
            pendingAuthorization = null;
            if (call == null) return;
            try {
                finishAuthorization(call, Identity.getAuthorizationClient(this)
                    .getAuthorizationResultFromIntent(result.getData()));
            } catch (Exception denied) { call.reject("Google 인증을 완료하지 못했어요."); }
        });

    private void finishAuthorization(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null) { call.reject("Google 로그인 필요"); return; }
        JSObject reply = new JSObject();
        reply.put("token",result.getAccessToken());
        call.resolve(reply);
    }

    void authorizeDrive(PluginCall call) {
        Identity.getAuthorizationClient(this).authorize(driveRequest(call.getBoolean("interactive",false)))
            // A background sync can outlive onStop. Always settle the Capacitor call.
            .addOnCompleteListener(task -> {
                if (!task.isSuccessful() || isDestroyed() || isFinishing()) {
                    call.reject("Google 인증을 완료하지 못했어요."); return;
                }
                AuthorizationResult result = task.getResult();
                if (!result.hasResolution()) { finishAuthorization(call,result); return; }
                if (!call.getBoolean("interactive",false) || pendingAuthorization != null) {
                    call.reject("Google 로그인 필요"); return;
                }
                pendingAuthorization = call;
                try { consent.launch(new IntentSenderRequest.Builder(result.getPendingIntent()).build()); }
                catch (Exception unavailable) {
                    pendingAuthorization = null;
                    call.reject("Google 로그인 화면을 열지 못했어요.");
                }
            });
    }

    @Override public void onCreate(Bundle state) {
        registerPlugin(LifePlugin.class);
        super.onCreate(state);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript(
                    "typeof handleAndroidBack === 'function' && handleAndroidBack()",
                    result -> {
                        if ("false".equals(result)) moveTaskToBack(true);
                    });
            }
        });
    }
}
