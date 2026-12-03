package com.thatht137.fightingclub;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;
import com.thatht137.fightingclub.widget.WidgetBridgePlugin;
import com.thatht137.fightingclub.notify.YsuNotifyPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(WebViewCompatPlugin.class);
        registerPlugin(YsuFilePlugin.class);
        registerPlugin(YsuCalendarPlugin.class);
        registerPlugin(YsuNotifyPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
