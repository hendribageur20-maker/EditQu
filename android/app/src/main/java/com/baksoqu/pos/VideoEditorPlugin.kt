package com.baksoqu.pos

import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.Presentation
import androidx.media3.effect.RgbFilter
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@OptIn(UnstableApi::class)
@CapacitorPlugin(name = "VideoEditor")
class VideoEditorPlugin : Plugin() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeTransformer: Transformer? = null
    private var progressRunnable: Runnable? = null

    @PluginMethod
    fun getEngineInfo(call: PluginCall) {
        val result = JSObject().apply {
            put("engine", "Kotlin + Media3 Transformer")
            put("version", "1.4.1")
            put("hardwareAccelerated", true)
            put("platform", "android")
        }
        call.resolve(result)
    }

    @PluginMethod
    fun probeVideo(call: PluginCall) {
        val uriString = call.getString("uri")
        if (uriString.isNullOrBlank()) {
            call.reject("URI video tidak boleh kosong.")
            return
        }

        val retriever = MediaMetadataRetriever()
        try {
            val uri = Uri.parse(uriString)
            if (uri.scheme == "content" || uri.scheme == "file") {
                retriever.setDataSource(context, uri)
            } else {
                retriever.setDataSource(uriString)
            }

            val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 1280
            val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 720
            val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0

            val result = JSObject().apply {
                put("durationMs", durationMs)
                put("width", width)
                put("height", height)
                put("rotation", rotation)
            }
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Gagal membaca metadata video: ${e.message}", e)
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    @PluginMethod
    fun exportVideo(call: PluginCall) {
        val clipsArray = call.getArray("clips")
        if (clipsArray == null || clipsArray.length() == 0) {
            call.reject("Tidak ada klip video untuk diekspor.")
            return
        }

        val resolution = call.getString("resolution") ?: "1080p"
        val aspectRatio = call.getString("aspectRatio") ?: "16:9"
        val outputFileName = call.getString("outputFileName")
            ?: "VideoQu_${System.currentTimeMillis()}.mp4"

        val (targetWidth, targetHeight) = resolveOutputDimensions(resolution, aspectRatio)

        mainHandler.post {
            try {
                val editedItems = mutableListOf<EditedMediaItem>()

                for (i in 0 until clipsArray.length()) {
                    val clipJson = clipsArray.getJSONObject(i)
                    val uriStr = clipJson.optString("uri", "")
                    if (uriStr.isBlank()) continue

                    val trimStartMs = clipJson.optLong("trimStartMs", 0L).coerceAtLeast(0L)
                    val trimEndMs = clipJson.optLong("trimEndMs", 0L)
                    val filter = clipJson.optString("filter", "normal")
                    val brightness = clipJson.optDouble("brightness", 0.0).toFloat().coerceIn(-0.8f, 0.8f)
                    val contrast = clipJson.optDouble("contrast", 0.0).toFloat().coerceIn(-0.8f, 0.8f)
                    val muted = clipJson.optBoolean("muted", false)

                    val mediaBuilder = MediaItem.Builder().setUri(Uri.parse(uriStr))
                    if (trimEndMs > trimStartMs) {
                        mediaBuilder.setClippingConfiguration(
                            MediaItem.ClippingConfiguration.Builder()
                                .setStartPositionMs(trimStartMs)
                                .setEndPositionMs(trimEndMs)
                                .build()
                        )
                    }

                    val videoEffects = mutableListOf<Effect>(
                        Presentation.createForWidthAndHeight(
                            targetWidth,
                            targetHeight,
                            Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
                        )
                    )

                    if (filter == "noir") {
                        videoEffects.add(RgbFilter.createGrayscaleFilter())
                    } else if (filter == "vivid") {
                        videoEffects.add(Contrast(0.22f))
                    } else if (filter == "cinema") {
                        videoEffects.add(Contrast(0.18f))
                        videoEffects.add(Brightness(-0.06f))
                    }

                    if (brightness != 0f) {
                        videoEffects.add(Brightness(brightness))
                    }
                    if (contrast != 0f) {
                        videoEffects.add(Contrast(contrast))
                    }

                    val editedBuilder = EditedMediaItem.Builder(mediaBuilder.build())
                        .setEffects(Effects(emptyList(), videoEffects))
                        .setRemoveAudio(muted)

                    editedItems.add(editedBuilder.build())
                }

                if (editedItems.isEmpty()) {
                    call.reject("Klip video tidak memiliki sumber URI native yang valid.")
                    return@post
                }

                val outDir = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: context.filesDir
                if (!outDir.exists()) outDir.mkdirs()
                val outputFile = File(outDir, outputFileName)
                if (outputFile.exists()) outputFile.delete()

                val sequence = EditedMediaItemSequence(editedItems)
                val composition = Composition.Builder(listOf(sequence)).build()

                val transformer = Transformer.Builder(context)
                    .addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            stopProgressPolling()
                            notifyExportProgress(100)
                            val result = JSObject().apply {
                                put("outputPath", outputFile.absolutePath)
                                put("fileName", outputFile.name)
                                put("sizeBytes", outputFile.length())
                                put("durationMs", exportResult.durationMs)
                            }
                            call.resolve(result)
                        }

                        override fun onError(
                            composition: Composition,
                            exportResult: ExportResult,
                            exportException: ExportException
                        ) {
                            stopProgressPolling()
                            call.reject("Ekspor video Media3 gagal: ${exportException.message}", exportException)
                        }
                    })
                    .build()

                activeTransformer = transformer
                transformer.start(composition, outputFile.absolutePath)
                startProgressPolling(transformer)
            } catch (e: Exception) {
                stopProgressPolling()
                call.reject("Gagal memulai ekspor Media3: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun cancelExport(call: PluginCall) {
        mainHandler.post {
            stopProgressPolling()
            activeTransformer?.cancel()
            activeTransformer = null
            call.resolve()
        }
    }

    private fun startProgressPolling(transformer: Transformer) {
        stopProgressPolling()
        val holder = ProgressHolder()
        val runnable = object : Runnable {
            override fun run() {
                val state = transformer.getProgress(holder)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    notifyExportProgress(holder.progress)
                }
                mainHandler.postDelayed(this, 250L)
            }
        }
        progressRunnable = runnable
        mainHandler.post(runnable)
    }

    private fun stopProgressPolling() {
        progressRunnable?.let { mainHandler.removeCallbacks(it) }
        progressRunnable = null
    }

    private fun notifyExportProgress(progress: Int) {
        val data = JSObject().put("progress", progress.coerceIn(0, 100))
        notifyListeners("exportProgress", data)
    }

    private fun resolveOutputDimensions(resolution: String, aspectRatio: String): Pair<Int, Int> {
        val baseShort = if (resolution == "1080p") 1080 else 720
        return when (aspectRatio) {
            "9:16" -> Pair(baseShort, if (resolution == "1080p") 1920 else 1280)
            "1:1" -> Pair(baseShort, baseShort)
            "4:5" -> Pair(baseShort, (baseShort * 5) / 4)
            else -> Pair(if (resolution == "1080p") 1920 else 1280, baseShort)
        }
    }
}
