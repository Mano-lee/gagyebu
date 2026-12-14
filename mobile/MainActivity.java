package io.github.manolee.mylife;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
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
