package com.baksoqu.pos

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VideoEditorPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
