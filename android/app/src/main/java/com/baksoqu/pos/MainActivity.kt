package com.baksoqu.pos

import android.content.pm.ActivityInfo
import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VideoEditorPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Ikuti putaran tangan di HP (portrait & landscape otomatis)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR

        // Pastikan header status/baterai dan tombol navigasi Android tidak tertutup konten
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.parseColor("#09090b")
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.parseColor("#09090b")

        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false

        val contentView = findViewById<View>(android.R.id.content)
        contentView.setBackgroundColor(Color.parseColor("#09090b"))
        ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }
}
