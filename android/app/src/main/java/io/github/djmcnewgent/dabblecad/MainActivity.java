package io.github.djmcnewgent.dabblecad;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DabbleNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
