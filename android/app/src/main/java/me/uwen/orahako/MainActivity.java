package me.uwen.orahako;

import android.os.Bundle;
import android.util.Log;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.CookieHandler;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import me.uwen.orahako.nativebridge.OrahakoNativePlugin;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "OrahakoHostBridge";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The native composition and its capability factories are selected at
        // build time (assets/native-companion.json).
        registerPlugin(OrahakoNativePlugin.class);
        super.onCreate(savedInstanceState);
        // CapacitorCookies installs a process-wide handler during bridge startup.
        // HttpURLConnection must use only the explicit Cookie header from the JS jar.
        CookieHandler.setDefault(null);
        EdgeToEdge.enable(this);
        // Hide Android WebView's native View scrollbars on touch screens;
        // CSS scrollbar rules only apply to inner overflow containers.
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                webView.setVerticalScrollBarEnabled(false);
                webView.setHorizontalScrollBarEnabled(false);
            }
        }
    }

    @Override
    protected void load() {
        // BridgeActivity.load() starts the initial page load. Register the
        // document-start script before that load and every subsequent OTA reload.
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        if (webView != null) {
            installHostBridge(webView);
        }
        super.load();
    }

    private void installHostBridge(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Log.w(TAG, "Document-start JavaScript is unsupported; the native host bridge was not injected");
            return;
        }

        try (InputStream input = getAssets().open("orahako-host-bridge.js");
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
            String script = new String(output.toByteArray(), StandardCharsets.UTF_8);
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton("*"));
        } catch (IOException error) {
            Log.e(TAG, "Unable to load the orahako-host-bridge.js asset", error);
        }
    }
}
