package com.thatht137.fightingclub;

import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.CookieHandler;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Set;
import me.uwen.orahako.nativebridge.OrahakoNativePlugin;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "OrahakoHostBridge";
    private boolean wasPaused = false;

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
    public void onPause() {
        wasPaused = true;
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (wasPaused) {
            wasPaused = false;
            if (bridge != null) {
                WebView webView = bridge.getWebView();
                if (webView != null) {
                    // Request a fresh surface pass after background GPU texture reclaim.
                    webView.post(() -> {
                        webView.invalidate();
                        webView.postInvalidateOnAnimation();
                    });
                }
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

    private static String originOf(String url) {
        if (url == null || url.isEmpty()) {
            return null;
        }

        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme();
        String authority = uri.getEncodedAuthority();
        if (scheme == null || scheme.isEmpty() || authority == null || authority.isEmpty()) {
            return null;
        }
        return new Uri.Builder().scheme(scheme).encodedAuthority(authority).build().toString();
    }

    private Set<String> getHostBridgeAllowedOrigins() {
        Set<String> origins = new LinkedHashSet<>();
        CapConfig config = CapConfig.loadDefault(this);
        String scheme = config.getAndroidScheme();
        String hostname = config.getHostname();
        if (scheme != null && !scheme.isEmpty() && hostname != null && !hostname.isEmpty()) {
            String configuredLocal = originOf(scheme + "://" + hostname);
            if (configuredLocal != null) {
                origins.add(configuredLocal);
            }
        }
        if (origins.isEmpty()) {
            origins.add("https://localhost");
        }
        String configuredServer = originOf(config.getServerUrl());
        if (configuredServer != null) {
            origins.add(configuredServer);
        }
        return origins;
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
            WebViewCompat.addDocumentStartJavaScript(webView, script, getHostBridgeAllowedOrigins());
        } catch (IOException error) {
            Log.e(TAG, "Unable to load the orahako-host-bridge.js asset", error);
        }
    }
}
