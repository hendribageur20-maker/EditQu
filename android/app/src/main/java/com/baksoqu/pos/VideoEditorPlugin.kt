package com.baksoqu.pos

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Matrix
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.activity.result.ActivityResult
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.SpeedChangingAudioProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.effect.MatrixTransformation
import androidx.media3.effect.Presentation
import androidx.media3.effect.RgbFilter
import androidx.media3.effect.RgbMatrix
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.math.abs

@OptIn(UnstableApi::class)
@CapacitorPlugin(name = "VideoEditor")
class VideoEditorPlugin : Plugin() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val bgExecutor = Executors.newSingleThreadExecutor()
    private var activeTransformer: Transformer? = null
    private var progressRunnable: Runnable? = null

    private var ttsEngine: TextToSpeech? = null
    private var isTtsReady = false
    private val pendingTtsTasks = mutableListOf<(TextToSpeech) -> Unit>()
    private val pendingSynthCallbacks = ConcurrentHashMap<String, Pair<PluginCall, File>>()

    private fun getProxyCacheDir(): File {
        val dir = File(context.cacheDir, "videoqu_proxies")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun getExportsDir(): File {
        val base = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: context.filesDir
        val dir = File(base, "VideoQu_Exports")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun parseSourceUri(uriOrPath: String): Uri {
        return if (uriOrPath.startsWith("content://") || uriOrPath.startsWith("file://")) {
            Uri.parse(uriOrPath)
        } else {
            Uri.fromFile(File(uriOrPath))
        }
    }

    private fun setExtractorDataSource(extractor: MediaExtractor, uriOrPath: String) {
        val uri = parseSourceUri(uriOrPath)
        if (uri.scheme == "content") {
            extractor.setDataSource(context, uri, null)
        } else if (uri.scheme == "file" && uri.path != null) {
            extractor.setDataSource(uri.path!!)
        } else {
            extractor.setDataSource(uriOrPath)
        }
    }

    private fun setRetrieverDataSource(retriever: MediaMetadataRetriever, uriOrPath: String) {
        val uri = parseSourceUri(uriOrPath)
        if (uri.scheme == "content") {
            retriever.setDataSource(context, uri)
        } else if (uri.scheme == "file" && uri.path != null) {
            retriever.setDataSource(uri.path!!)
        } else {
            retriever.setDataSource(uriOrPath)
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        if (uri.scheme == "content") {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) {
                            val name = cursor.getString(idx)
                            if (!name.isNullOrBlank()) return name
                        }
                    }
                }
        }
        return uri.lastPathSegment ?: "video_${System.currentTimeMillis()}.mp4"
    }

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
    fun setOrientationMode(call: PluginCall) {
        val mode = call.getString("mode") ?: "sensor"
        mainHandler.post {
            val act = activity
            if (act == null) {
                call.reject("Activity tidak tersedia.")
                return@post
            }
            act.requestedOrientation = when (mode) {
                "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                else -> ActivityInfo.SCREEN_ORIENTATION_SENSOR
            }
            val res = JSObject().apply {
                put("mode", mode)
            }
            call.resolve(res)
        }
    }

    @PluginMethod
    fun checkAvailableStorage(call: PluginCall) {
        try {
            val cacheDir = context.cacheDir
            val exportDir = getExportsDir()
            val statCache = StatFs(cacheDir.absolutePath)
            val statExport = StatFs(exportDir.absolutePath)

            val availableCacheBytes: Long = statCache.availableBlocksLong * statCache.blockSizeLong
            val availableExportBytes: Long = statExport.availableBlocksLong * statExport.blockSizeLong
            val effectiveAvailable: Long = minOf(availableCacheBytes, availableExportBytes)
            val totalBytes: Long = statExport.blockCountLong * statExport.blockSizeLong
            val availableMb: Double = Math.round((effectiveAvailable / (1024.0 * 1024.0)) * 10.0) / 10.0
            val sufficient: Boolean = effectiveAvailable >= 150L * 1024L * 1024L
            val cachePath: String = cacheDir.absolutePath
            val exportPath: String = exportDir.absolutePath

            val result = JSObject().apply {
                put("availableBytes", effectiveAvailable)
                put("availableMb", availableMb)
                put("totalBytes", totalBytes)
                put("sufficientForEditing", sufficient)
                put("cachePath", cachePath)
                put("exportPath", exportPath)
            }
            call.resolve(result)
        } catch (e: Exception) {
            call.reject("Gagal mengecek sisa ruang penyimpanan: ${e.message ?: "Error tidak diketahui"}", e)
        }
    }

    @PluginMethod
    fun pickVideo(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "video/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "onVideoPicked")
    }

    @ActivityCallback
    private fun onVideoPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
            call.reject("Pemilihan video dibatalkan oleh pengguna.")
            return
        }

        val uri = result.data!!.data!!
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
        } catch (_: Exception) {
            // Sebagian provider dokumen tidak mendukung persistable permission, abaikan dengan aman.
        }

        val response = JSObject().apply {
            put("uri", uri.toString())
            put("displayName", queryDisplayName(uri))
        }
        call.resolve(response)
    }

    @PluginMethod
    fun probeVideo(call: PluginCall) {
        val uriString = call.getString("uri") ?: call.getString("uriOrPath")
        if (uriString.isNullOrBlank()) {
            call.reject("URI atau path video tidak boleh kosong.")
            return
        }

        bgExecutor.execute {
            val retriever = MediaMetadataRetriever()
            try {
                setRetrieverDataSource(retriever, uriString)
                val durationMs =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                        ?.toLongOrNull() ?: 0L
                val width =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                        ?.toIntOrNull() ?: 1280
                val height =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                        ?.toIntOrNull() ?: 720
                val rotation =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
                        ?.toIntOrNull() ?: 0
                val hasAudioMeta =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"

                val result = JSObject().apply {
                    put("durationMs", durationMs)
                    put("width", width)
                    put("height", height)
                    put("rotation", rotation)
                    put("hasAudio", hasAudioMeta)
                }
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("Gagal membaca metadata video asli: ${e.message}", e)
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                }
            }
        }
    }

    @PluginMethod
    fun prepareProxyAndAudio(call: PluginCall) {
        val uriOrPath = call.getString("uriOrPath")
        if (uriOrPath.isNullOrBlank()) {
            call.reject("Parameter uriOrPath wajib diisi.")
            return
        }

        bgExecutor.execute {
            val retriever = MediaMetadataRetriever()
            val extractor = MediaExtractor()
            try {
                notifyProgress("proxyProgress", 5, "Membaca metadata video asli...")
                setRetrieverDataSource(retriever, uriOrPath)

                val durationMs =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                        ?.toLongOrNull() ?: 0L
                val rawWidth =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
                        ?.toIntOrNull() ?: 1280
                val rawHeight =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
                        ?.toIntOrNull() ?: 720
                val rotation =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
                        ?.toIntOrNull() ?: 0

                val effectiveWidth = if (rotation == 90 || rotation == 270) rawHeight else rawWidth
                val effectiveHeight = if (rotation == 90 || rotation == 270) rawWidth else rawHeight

                setExtractorDataSource(extractor, uriOrPath)
                var hasAudioTrack = false
                var audioTrackIndex = -1
                var audioMime = ""

                for (i in 0 until extractor.trackCount) {
                    val format = extractor.getTrackFormat(i)
                    val mime = format.getString(MediaFormat.KEY_MIME) ?: ""
                    if (mime.startsWith("audio/")) {
                        hasAudioTrack = true
                        audioTrackIndex = i
                        audioMime = mime
                        break
                    }
                }

                if (!hasAudioTrack) {
                    hasAudioTrack =
                        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
                }

                val cacheDir = getProxyCacheDir()
                val timestamp = System.currentTimeMillis()
                val proxyFile = File(cacheDir, "proxy_$timestamp.mp4")
                var audioFilePath: String? = null

                // Langkah 1: Ekstrak audio ringan bila video memiliki audio track
                if (hasAudioTrack) {
                    notifyProgress("proxyProgress", 18, "Mengekstrak audio track ringan...")
                    val candidateAudio = File(cacheDir, "audio_$timestamp.m4a")
                    val extractedDirect = if (audioTrackIndex >= 0 && audioMime == "audio/mp4a-latm") {
                        extractAudioTrackFast(uriOrPath, audioTrackIndex, candidateAudio)
                    } else {
                        false
                    }
                    if (extractedDirect && candidateAudio.exists() && candidateAudio.length() > 0L) {
                        audioFilePath = candidateAudio.absolutePath
                    }
                }

                // Hitung resolusi proxy 480p dengan menjaga rasio asli (kelipatan 2)
                val (proxyW, proxyH) = computeProxyDimensions(effectiveWidth, effectiveHeight)
                val sourceUri = parseSourceUri(uriOrPath)

                // Langkah 2: Render file proxy 480p di main looper via Media3 Transformer
                mainHandler.post {
                    if (hasAudioTrack && audioFilePath == null) {
                        // Fallback transcode audio ke AAC m4a via Media3 jika format asli bukan AAC
                        val fallbackAudioFile = File(cacheDir, "audio_${timestamp}_transcoded.m4a")
                        transcodeAudioWithMedia3(sourceUri, fallbackAudioFile) { savedAudioPath ->
                            audioFilePath = savedAudioPath
                            createProxyVideoWithMedia3(
                                call = call,
                                originalUri = uriOrPath,
                                sourceUri = sourceUri,
                                proxyFile = proxyFile,
                                proxyW = proxyW,
                                proxyH = proxyH,
                                originalWidth = effectiveWidth,
                                originalHeight = effectiveHeight,
                                durationMs = durationMs,
                                hasAudio = hasAudioTrack,
                                audioFilePath = audioFilePath
                            )
                        }
                    } else {
                        createProxyVideoWithMedia3(
                            call = call,
                            originalUri = uriOrPath,
                            sourceUri = sourceUri,
                            proxyFile = proxyFile,
                            proxyW = proxyW,
                            proxyH = proxyH,
                            originalWidth = effectiveWidth,
                            originalHeight = effectiveHeight,
                            durationMs = durationMs,
                            hasAudio = hasAudioTrack,
                            audioFilePath = audioFilePath
                        )
                    }
                }
            } catch (e: Exception) {
                call.reject(
                    "Gagal menyiapkan proxy & audio dari video asli ($uriOrPath): ${e.message}",
                    e
                )
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                }
                try {
                    extractor.release()
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun extractAudioTrackFast(
        uriOrPath: String,
        audioTrackIndex: Int,
        outputAudioFile: File
    ): Boolean {
        val extractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        return try {
            setExtractorDataSource(extractor, uriOrPath)
            val audioFormat = extractor.getTrackFormat(audioTrackIndex)
            extractor.selectTrack(audioTrackIndex)

            if (outputAudioFile.exists()) outputAudioFile.delete()
            muxer = MediaMuxer(outputAudioFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val muxTrack = muxer.addTrack(audioFormat)
            muxer.start()

            val buffer = ByteBuffer.allocate(256 * 1024)
            val bufferInfo = MediaCodec.BufferInfo()
            while (true) {
                val sampleSize = extractor.readSampleData(buffer, 0)
                if (sampleSize < 0) break
                bufferInfo.offset = 0
                bufferInfo.size = sampleSize
                bufferInfo.presentationTimeUs = extractor.sampleTime
                bufferInfo.flags = extractor.sampleFlags
                muxer.writeSampleData(muxTrack, buffer, bufferInfo)
                extractor.advance()
            }
            muxer.stop()
            true
        } catch (_: Exception) {
            if (outputAudioFile.exists()) outputAudioFile.delete()
            false
        } finally {
            try {
                muxer?.release()
            } catch (_: Exception) {
            }
            try {
                extractor.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun transcodeAudioWithMedia3(
        sourceUri: Uri,
        outputAudioFile: File,
        onFinished: (String?) -> Unit
    ) {
        try {
            if (outputAudioFile.exists()) outputAudioFile.delete()
            val mediaItem = MediaItem.Builder().setUri(sourceUri).build()
            val editedAudio = EditedMediaItem.Builder(mediaItem)
                .setRemoveVideo(true)
                .build()

            val transformer = Transformer.Builder(context)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        onFinished(outputAudioFile.absolutePath)
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException
                    ) {
                        if (outputAudioFile.exists()) outputAudioFile.delete()
                        onFinished(null)
                    }
                })
                .build()

            transformer.start(editedAudio, outputAudioFile.absolutePath)
        } catch (_: Exception) {
            onFinished(null)
        }
    }

    private fun createProxyVideoWithMedia3(
        call: PluginCall,
        originalUri: String,
        sourceUri: Uri,
        proxyFile: File,
        proxyW: Int,
        proxyH: Int,
        originalWidth: Int,
        originalHeight: Int,
        durationMs: Long,
        hasAudio: Boolean,
        audioFilePath: String?
    ) {
        try {
            if (proxyFile.exists()) proxyFile.delete()
            notifyProgress("proxyProgress", 30, "Merender video proxy 480p...")

            val mediaItem = MediaItem.Builder().setUri(sourceUri).build()
            val scaleEffect = Presentation.createForWidthAndHeight(
                proxyW,
                proxyH,
                Presentation.LAYOUT_SCALE_TO_FIT
            )

            val editedItem = EditedMediaItem.Builder(mediaItem)
                .setEffects(Effects(emptyList(), listOf(scaleEffect)))
                .build()

            val transformer = Transformer.Builder(context)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        stopProgressPolling()
                        notifyProgress("proxyProgress", 100, "Proxy siap diputar")
                        val resolvedDurationMs: Long =
                            if (durationMs > 0L) durationMs else exportResult.durationMs
                        val proxySizeBytes: Long = proxyFile.length()
                        val proxyPath: String = proxyFile.absolutePath

                        val result = JSObject().apply {
                            put("originalUri", originalUri)
                            put("proxyFilePath", proxyPath)
                            if (audioFilePath != null) {
                                put("audioFilePath", audioFilePath)
                            } else {
                                put("audioFilePath", JSONObject.NULL as Any)
                            }
                            put("hasAudio", hasAudio)
                            put("durationMs", resolvedDurationMs)
                            put("width", originalWidth)
                            put("height", originalHeight)
                            put("proxyWidth", proxyW)
                            put("proxyHeight", proxyH)
                            put("proxySizeBytes", proxySizeBytes)
                        }
                        call.resolve(result)
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException
                    ) {
                        stopProgressPolling()
                        if (proxyFile.exists()) proxyFile.delete()
                        call.reject(
                            "Gagal membuat video proxy 480p: ${exportException.message}",
                            exportException
                        )
                    }
                })
                .build()

            activeTransformer = transformer
            transformer.start(editedItem, proxyFile.absolutePath)
            startProgressPolling(transformer, "proxyProgress", "Merender video proxy 480p...")
        } catch (e: Exception) {
            stopProgressPolling()
            call.reject("Gagal memulai proses proxy: ${e.message}", e)
        }
    }

    @PluginMethod
    fun exportSegmentFromOriginal(call: PluginCall) {
        val originalUri = call.getString("originalUri")
        if (originalUri.isNullOrBlank()) {
            call.reject("originalUri wajib diisi untuk ekspor dari video asli.")
            return
        }

        val startMs = (call.getDouble("startMs")?.toLong() ?: 0L).coerceAtLeast(0L)
        val endMs = call.getDouble("endMs")?.toLong() ?: 0L
        val aspectRatio = call.getString("aspectRatio") ?: "16:9"
        val fastCopy = call.getBoolean("fastCopy") ?: false

        if (endMs <= startMs) {
            call.reject("Waktu akhir potong (endMs=$endMs) harus lebih besar dari waktu awal (startMs=$startMs).")
            return
        }

        val exportsDir = getExportsDir()
        val fileName = "VideoQu_Cut_${System.currentTimeMillis()}.mp4"
        val outputFile = File(exportsDir, fileName)

        if (fastCopy) {
            bgExecutor.execute {
                notifyProgress("exportProgress", 15, "Memotong cepat tanpa re-encode...")
                val fastSuccess = fastCopySegmentWithMuxer(originalUri, startMs, endMs, outputFile)
                if (fastSuccess && outputFile.exists() && outputFile.length() > 0L) {
                    notifyProgress("exportProgress", 95, "Menyimpan hasil ke galeri...")
                    val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                    notifyProgress("exportProgress", 100, "Ekspor selesai")
                    val resolvedUri: String = publicUri ?: Uri.fromFile(outputFile).toString()
                    val resolvedPath: String = outputFile.absolutePath
                    val resolvedSize: Long = outputFile.length()
                    val resolvedDur: Long = endMs - startMs
                    val result = JSObject().apply {
                        put("outputUri", resolvedUri)
                        put("outputPath", resolvedPath)
                        put("fileName", fileName)
                        put("sizeBytes", resolvedSize)
                        put("durationMs", resolvedDur)
                        put("modeUsed", "fast-copy")
                    }
                    call.resolve(result)
                } else {
                    // Fallback aman ke Media3 re-encode bila container/codec tidak cocok fast-copy
                    mainHandler.post {
                        reencodeSegmentWithMedia3(
                            call = call,
                            originalUri = originalUri,
                            startMs = startMs,
                            endMs = endMs,
                            aspectRatio = aspectRatio,
                            outputFile = outputFile,
                            fileName = fileName,
                            modeLabel = "reencode-fallback"
                        )
                    }
                }
            }
        } else {
            mainHandler.post {
                reencodeSegmentWithMedia3(
                    call = call,
                    originalUri = originalUri,
                    startMs = startMs,
                    endMs = endMs,
                    aspectRatio = aspectRatio,
                    outputFile = outputFile,
                    fileName = fileName,
                    modeLabel = "reencode-$aspectRatio"
                )
            }
        }
    }

    private fun fastCopySegmentWithMuxer(
        originalUri: String,
        startMs: Long,
        endMs: Long,
        outputFile: File
    ): Boolean {
        val extractor = MediaExtractor()
        var muxer: MediaMuxer? = null
        return try {
            setExtractorDataSource(extractor, originalUri)
            val trackCount = extractor.trackCount
            if (trackCount <= 0) return false

            if (outputFile.exists()) outputFile.delete()
            muxer = MediaMuxer(outputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

            val trackIndexMap = HashMap<Int, Int>()
            var videoTrackOrig = -1

            for (i in 0 until trackCount) {
                val format = extractor.getTrackFormat(i)
                val mime = format.getString(MediaFormat.KEY_MIME) ?: ""
                val supported = mime == "video/avc" ||
                    mime == "video/hevc" ||
                    mime == "audio/mp4a-latm"
                if (supported) {
                    val dstTrack = muxer.addTrack(format)
                    trackIndexMap[i] = dstTrack
                    extractor.selectTrack(i)
                    if (mime.startsWith("video/") && videoTrackOrig < 0) {
                        videoTrackOrig = i
                    }
                }
            }

            if (trackIndexMap.isEmpty()) {
                return false
            }

            // Pertahankan orientasi video asli jika ada metadata rotasi
            val retriever = MediaMetadataRetriever()
            try {
                setRetrieverDataSource(retriever, originalUri)
                val rotation =
                    retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
                        ?.toIntOrNull() ?: 0
                if (rotation != 0) {
                    muxer.setOrientationHint(rotation)
                }
            } finally {
                try {
                    retriever.release()
                } catch (_: Exception) {
                }
            }

            muxer.start()

            val startUs = startMs * 1000L
            val endUs = endMs * 1000L
            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val bufferSize = 1024 * 1024
            val buffer = ByteBuffer.allocate(bufferSize)
            val bufferInfo = MediaCodec.BufferInfo()
            val trackLastPts = HashMap<Int, Long>()
            var baseAnchorUs = -1L

            while (true) {
                val sampleSize = extractor.readSampleData(buffer, 0)
                if (sampleSize < 0) break

                val sampleTimeUs = extractor.sampleTime
                if (sampleTimeUs < 0 || sampleTimeUs > endUs) {
                    break
                }

                val srcTrack = extractor.sampleTrackIndex
                val dstTrack = trackIndexMap[srcTrack]
                if (dstTrack != null) {
                    if (baseAnchorUs < 0L) {
                        baseAnchorUs = sampleTimeUs
                    }
                    var normalizedPts = (sampleTimeUs - baseAnchorUs).coerceAtLeast(0L)
                    val prevPts = trackLastPts[dstTrack] ?: -1L
                    if (normalizedPts <= prevPts) {
                        normalizedPts = prevPts + 1L
                    }
                    trackLastPts[dstTrack] = normalizedPts

                    bufferInfo.offset = 0
                    bufferInfo.size = sampleSize
                    bufferInfo.presentationTimeUs = normalizedPts
                    bufferInfo.flags = extractor.sampleFlags
                    muxer.writeSampleData(dstTrack, buffer, bufferInfo)
                }

                extractor.advance()
            }

            muxer.stop()
            outputFile.exists() && outputFile.length() > 0L
        } catch (_: Exception) {
            if (outputFile.exists()) outputFile.delete()
            false
        } finally {
            try {
                muxer?.release()
            } catch (_: Exception) {
            }
            try {
                extractor.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun reencodeSegmentWithMedia3(
        call: PluginCall,
        originalUri: String,
        startMs: Long,
        endMs: Long,
        aspectRatio: String,
        outputFile: File,
        fileName: String,
        modeLabel: String
    ) {
        try {
            if (outputFile.exists()) outputFile.delete()
            notifyProgress("exportProgress", 10, "Menyiapkan ekspor presisi dari video asli...")

            val sourceUri = parseSourceUri(originalUri)
            val mediaItem = MediaItem.Builder()
                .setUri(sourceUri)
                .setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(startMs)
                        .setEndPositionMs(endMs)
                        .build()
                )
                .build()

            val (targetW, targetH) = resolveOutputDimensions("1080p", aspectRatio)
            val presentation = Presentation.createForWidthAndHeight(
                targetW,
                targetH,
                Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
            )

            val editedItem = EditedMediaItem.Builder(mediaItem)
                .setEffects(Effects(emptyList(), listOf(presentation)))
                .build()

            val transformer = Transformer.Builder(context)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        stopProgressPolling()
                        bgExecutor.execute {
                            val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                            notifyProgress("exportProgress", 100, "Ekspor selesai")
                            val resolvedUri: String = publicUri ?: Uri.fromFile(outputFile).toString()
                            val resolvedPath: String = outputFile.absolutePath
                            val resolvedSize: Long = outputFile.length()
                            val resolvedDur: Long = endMs - startMs
                            val result = JSObject().apply {
                                put("outputUri", resolvedUri)
                                put("outputPath", resolvedPath)
                                put("fileName", fileName)
                                put("sizeBytes", resolvedSize)
                                put("durationMs", resolvedDur)
                                put("modeUsed", modeLabel)
                            }
                            call.resolve(result)
                        }
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException
                    ) {
                        stopProgressPolling()
                        if (outputFile.exists()) outputFile.delete()
                        call.reject(
                            "Ekspor video asli gagal: ${exportException.message}",
                            exportException
                        )
                    }
                })
                .build()

            activeTransformer = transformer
            transformer.start(editedItem, outputFile.absolutePath)
            startProgressPolling(transformer, "exportProgress", "Merender dari video asli...")
        } catch (e: Exception) {
            stopProgressPolling()
            call.reject("Gagal memulai ekspor video asli: ${e.message}", e)
        }
    }

    private fun copyToGalleryMediaStore(sourceFile: File, displayName: String): String? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
        return try {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, displayName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(
                    MediaStore.Video.Media.RELATIVE_PATH,
                    "${Environment.DIRECTORY_MOVIES}/VideoQu"
                )
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val itemUri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: return null

            resolver.openOutputStream(itemUri)?.use { out ->
                FileInputStream(sourceFile).use { input ->
                    input.copyTo(out)
                }
            }

            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            resolver.update(itemUri, values, null, null)
            itemUri.toString()
        } catch (_: Exception) {
            null
        }
    }

    @PluginMethod
    fun cleanupProxies(call: PluginCall) {
        val pathsArray: JSArray? = call.getArray("proxyPaths")
        bgExecutor.execute {
            try {
                val cacheRoot = context.cacheDir.canonicalPath
                var deletedCount = 0
                var freedBytes = 0L

                if (pathsArray != null && pathsArray.length() > 0) {
                    for (i in 0 until pathsArray.length()) {
                        val path = pathsArray.optString(i, "")
                        if (path.isBlank()) continue
                        val target = File(path)
                        if (target.exists() && target.canonicalPath.startsWith(cacheRoot)) {
                            val size = target.length()
                            if (target.delete()) {
                                deletedCount++
                                freedBytes += size
                            }
                        }
                    }
                } else {
                    // Bersihkan seluruh cache proxy sementara bila daftar kosong
                    val proxyDir = getProxyCacheDir()
                    proxyDir.listFiles()?.forEach { f ->
                        val size = f.length()
                        if (f.delete()) {
                            deletedCount++
                            freedBytes += size
                        }
                    }
                }

                val result = JSObject().apply {
                    put("deletedCount", deletedCount)
                    put("freedBytes", freedBytes)
                }
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("Gagal membersihkan file proxy di cache: ${e.message}", e)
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

                    val mediaBuilder = MediaItem.Builder().setUri(parseSourceUri(uriStr))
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

                val outDir = getExportsDir()
                val outputFile = File(outDir, outputFileName)
                if (outputFile.exists()) outputFile.delete()

                val sequence = EditedMediaItemSequence(editedItems)
                val composition = Composition.Builder(listOf(sequence)).build()

                val transformer = Transformer.Builder(context)
                    .addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            stopProgressPolling()
                            notifyProgress("exportProgress", 100, "Ekspor selesai")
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
                startProgressPolling(transformer, "exportProgress", "Merender timeline...")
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

    private fun startProgressPolling(
        transformer: Transformer,
        eventName: String,
        message: String
    ) {
        stopProgressPolling()
        val holder = ProgressHolder()
        val runnable = object : Runnable {
            override fun run() {
                val state = transformer.getProgress(holder)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    notifyProgress(eventName, holder.progress, message)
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

    private fun notifyProgress(eventName: String, progress: Int, message: String) {
        val data = JSObject().apply {
            put("progress", progress.coerceIn(0, 100))
            put("message", message)
        }
        notifyListeners(eventName, data)
    }

    private fun computeProxyDimensions(width: Int, height: Int): Pair<Int, Int> {
        val safeW = width.coerceAtLeast(16)
        val safeH = height.coerceAtLeast(16)
        return if (safeW >= safeH) {
            val targetH = minOf(480, (safeH / 2) * 2)
            val scaledW = (((safeW.toFloat() / safeH.toFloat()) * targetH).toInt() / 2) * 2
            Pair(scaledW.coerceAtLeast(16), targetH.coerceAtLeast(16))
        } else {
            val targetW = minOf(480, (safeW / 2) * 2)
            val scaledH = (((safeH.toFloat() / safeW.toFloat()) * targetW).toInt() / 2) * 2
            Pair(targetW.coerceAtLeast(16), scaledH.coerceAtLeast(16))
        }
    }

    private fun ensureTtsReady(onReady: (TextToSpeech) -> Unit, onError: (String) -> Unit) {
        mainHandler.post {
            val current = ttsEngine
            if (current != null && isTtsReady) {
                onReady(current)
                return@post
            }

            pendingTtsTasks.add(onReady)
            if (ttsEngine != null) {
                return@post
            }

            lateinit var createdTts: TextToSpeech
            createdTts = TextToSpeech(context) { status ->
                mainHandler.post {
                    if (status == TextToSpeech.SUCCESS) {
                        val idLocale = Locale("id", "ID")
                        val langRes = createdTts.setLanguage(idLocale)
                        if (langRes == TextToSpeech.LANG_MISSING_DATA ||
                            langRes == TextToSpeech.LANG_NOT_SUPPORTED
                        ) {
                            createdTts.setLanguage(Locale.getDefault())
                        }
                        createdTts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(utteranceId: String?) {
                                val data = JSObject().apply {
                                    put("status", "speaking")
                                    put("utteranceId", utteranceId ?: "")
                                }
                                notifyListeners("ttsState", data)
                            }

                            override fun onDone(utteranceId: String?) {
                                val data = JSObject().apply {
                                    put("status", "done")
                                    put("utteranceId", utteranceId ?: "")
                                }
                                notifyListeners("ttsState", data)

                                if (utteranceId != null) {
                                    val pending = pendingSynthCallbacks.remove(utteranceId)
                                    if (pending != null) {
                                        val (synthCall, outFile) = pending
                                        val filePath: String = outFile.absolutePath
                                        val fileName: String = outFile.name
                                        val fileSize: Long = outFile.length()
                                        val res = JSObject().apply {
                                            put("audioFilePath", filePath)
                                            put("fileName", fileName)
                                            put("sizeBytes", fileSize)
                                        }
                                        synthCall.resolve(res)
                                    }
                                }
                            }

                            @Deprecated("Deprecated in Java")
                            override fun onError(utteranceId: String?) {
                                handleTtsError(utteranceId, -1)
                            }

                            override fun onError(utteranceId: String?, errorCode: Int) {
                                handleTtsError(utteranceId, errorCode)
                            }
                        })
                        isTtsReady = true
                        val tasks = pendingTtsTasks.toList()
                        pendingTtsTasks.clear()
                        tasks.forEach { it(createdTts) }
                    } else {
                        isTtsReady = false
                        ttsEngine = null
                        pendingTtsTasks.clear()
                        onError("Mesin Android TextToSpeech gagal diinisialisasi (status=$status).")
                    }
                }
            }
            ttsEngine = createdTts
        }
    }

    private fun handleTtsError(utteranceId: String?, errorCode: Int) {
        val data = JSObject().apply {
            put("status", "error")
            put("utteranceId", utteranceId ?: "")
            put("errorCode", errorCode)
        }
        notifyListeners("ttsState", data)

        if (utteranceId != null) {
            val pending = pendingSynthCallbacks.remove(utteranceId)
            if (pending != null) {
                val (synthCall, outFile) = pending
                if (outFile.exists()) outFile.delete()
                synthCall.reject("Gagal membuat file audio TTS (kode=$errorCode).")
            }
        }
    }

    @PluginMethod
    fun speakNarration(call: PluginCall) {
        val text = call.getString("text")?.trim() ?: ""
        if (text.isEmpty()) {
            call.reject("Teks narasi tidak boleh kosong.")
            return
        }
        val rate = (call.getDouble("rate")?.toFloat() ?: 1.0f).coerceIn(0.5f, 2.0f)
        val pitch = (call.getDouble("pitch")?.toFloat() ?: 1.0f).coerceIn(0.5f, 2.0f)

        ensureTtsReady(
            onReady = { tts ->
                tts.setSpeechRate(rate)
                tts.setPitch(pitch)
                val utteranceId = "speak-${UUID.randomUUID()}"
                val speakCode = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                if (speakCode == TextToSpeech.SUCCESS) {
                    val res = JSObject().apply {
                        put("started", true)
                        put("utteranceId", utteranceId)
                    }
                    call.resolve(res)
                } else {
                    call.reject("Gagal memutar suara TTS (kode=$speakCode).")
                }
            },
            onError = { msg -> call.reject(msg) }
        )
    }

    @PluginMethod
    fun stopNarration(call: PluginCall) {
        mainHandler.post {
            try {
                ttsEngine?.stop()
                val data = JSObject().apply {
                    put("status", "stopped")
                    put("utteranceId", "")
                }
                notifyListeners("ttsState", data)
                call.resolve()
            } catch (e: Exception) {
                call.reject("Gagal menghentikan TTS: ${e.message}", e)
            }
        }
    }

    @PluginMethod
    fun synthesizeNarrationToFile(call: PluginCall) {
        val text = call.getString("text")?.trim() ?: ""
        if (text.isEmpty()) {
            call.reject("Teks narasi tidak boleh kosong untuk dibuat audio.")
            return
        }
        val rate = (call.getDouble("rate")?.toFloat() ?: 1.0f).coerceIn(0.5f, 2.0f)
        val pitch = (call.getDouble("pitch")?.toFloat() ?: 1.0f).coerceIn(0.5f, 2.0f)

        val cacheDir = getProxyCacheDir()
        val fileName = "tts_narration_${System.currentTimeMillis()}.wav"
        val outFile = File(cacheDir, fileName)

        ensureTtsReady(
            onReady = { tts ->
                tts.setSpeechRate(rate)
                tts.setPitch(pitch)
                val utteranceId = "synth-${UUID.randomUUID()}"
                pendingSynthCallbacks[utteranceId] = Pair(call, outFile)
                val params = Bundle()
                val resCode = tts.synthesizeToFile(text, params, outFile, utteranceId)
                if (resCode != TextToSpeech.SUCCESS) {
                    pendingSynthCallbacks.remove(utteranceId)
                    call.reject("Gagal memulai sintesis file audio TTS (kode=$resCode).")
                }
            },
            onError = { msg -> call.reject(msg) }
        )
    }

    @PluginMethod
    fun exportKeepSegmentsFromOriginal(call: PluginCall) {
        val originalUri = call.getString("originalUri")
        val segmentsArray = call.getArray("segments")
        val aspectRatio = call.getString("aspectRatio") ?: "9:16"
        val fastCopy = call.getBoolean("fastCopy") ?: false

        if (originalUri.isNullOrBlank()) {
            call.reject("originalUri wajib diisi untuk ekspor segmen.")
            return
        }
        if (segmentsArray == null || segmentsArray.length() == 0) {
            call.reject("Tidak ada segmen berstatus Keep untuk diekspor.")
            return
        }

        val exportsDir = getExportsDir()
        val fileName = "VideoQu_KeepBatch_${System.currentTimeMillis()}.mp4"
        val outputFile = File(exportsDir, fileName)

        // Jika hanya 1 segmen dan fastCopy aktif, gunakan fastCopySegmentWithMuxer
        if (fastCopy && segmentsArray.length() == 1) {
            val seg = segmentsArray.getJSONObject(0)
            val startMs = seg.optLong("startMs", 0L).coerceAtLeast(0L)
            val endMs = seg.optLong("endMs", 0L)
            if (endMs > startMs) {
                bgExecutor.execute {
                    notifyProgress("exportProgress", 20, "Memotong cepat segmen Keep dari video asli...")
                    val ok = fastCopySegmentWithMuxer(originalUri, startMs, endMs, outputFile)
                    if (ok && outputFile.exists() && outputFile.length() > 0L) {
                        val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                        notifyProgress("exportProgress", 100, "Ekspor batch selesai")
                        val resolvedUri: String = publicUri ?: Uri.fromFile(outputFile).toString()
                        val resolvedPath: String = outputFile.absolutePath
                        val resolvedSize: Long = outputFile.length()
                        val resolvedDur: Long = endMs - startMs
                        val res = JSObject().apply {
                            put("outputUri", resolvedUri)
                            put("outputPath", resolvedPath)
                            put("fileName", fileName)
                            put("sizeBytes", resolvedSize)
                            put("durationMs", resolvedDur)
                            put("modeUsed", "fast-copy")
                        }
                        call.resolve(res)
                        return@execute
                    }
                    mainHandler.post {
                        runBatchMedia3Export(call, originalUri, segmentsArray, aspectRatio, outputFile, fileName)
                    }
                }
                return
            }
        }

        mainHandler.post {
            runBatchMedia3Export(call, originalUri, segmentsArray, aspectRatio, outputFile, fileName)
        }
    }

    private fun runBatchMedia3Export(
        call: PluginCall,
        originalUri: String,
        segmentsArray: JSArray,
        aspectRatio: String,
        outputFile: File,
        fileName: String
    ) {
        try {
            if (outputFile.exists()) outputFile.delete()
            notifyProgress("exportProgress", 10, "Menyiapkan ekspor batch dari video asli...")

            val sourceUri = parseSourceUri(originalUri)
            val (targetW, targetH) = resolveOutputDimensions("1080p", aspectRatio)
            val presentation = Presentation.createForWidthAndHeight(
                targetW,
                targetH,
                Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
            )

            val editedItems = mutableListOf<EditedMediaItem>()
            var totalPlannedDurationMs = 0L

            for (i in 0 until segmentsArray.length()) {
                val seg = segmentsArray.getJSONObject(i)
                val startMs = seg.optLong("startMs", 0L).coerceAtLeast(0L)
                val endMs = seg.optLong("endMs", 0L)
                if (endMs <= startMs) continue

                totalPlannedDurationMs += (endMs - startMs)
                val mediaItem = MediaItem.Builder()
                    .setUri(sourceUri)
                    .setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs(startMs)
                            .setEndPositionMs(endMs)
                            .build()
                    )
                    .build()

                val editedItem = EditedMediaItem.Builder(mediaItem)
                    .setEffects(Effects(emptyList(), listOf(presentation)))
                    .build()

                editedItems.add(editedItem)
            }

            if (editedItems.isEmpty()) {
                call.reject("Tidak ada rentang segmen Keep yang valid.")
                return
            }

            val sequence = EditedMediaItemSequence(editedItems)
            val composition = Composition.Builder(listOf(sequence)).build()

            val transformer = Transformer.Builder(context)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        stopProgressPolling()
                        bgExecutor.execute {
                            val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                            notifyProgress("exportProgress", 100, "Ekspor batch selesai")
                            val resolvedUri: String = publicUri ?: Uri.fromFile(outputFile).toString()
                            val resolvedPath: String = outputFile.absolutePath
                            val resolvedSize: Long = outputFile.length()
                            val resolvedDur: Long =
                                if (exportResult.durationMs > 0L) exportResult.durationMs else totalPlannedDurationMs
                            val res = JSObject().apply {
                                put("outputUri", resolvedUri)
                                put("outputPath", resolvedPath)
                                put("fileName", fileName)
                                put("sizeBytes", resolvedSize)
                                put("durationMs", resolvedDur)
                                put("modeUsed", "batch-reencode-$aspectRatio")
                            }
                            call.resolve(res)
                        }
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException
                    ) {
                        stopProgressPolling()
                        if (outputFile.exists()) outputFile.delete()
                        call.reject(
                            "Ekspor batch segmen Keep gagal: ${exportException.message}",
                            exportException
                        )
                    }
                })
                .build()

            activeTransformer = transformer
            transformer.start(composition, outputFile.absolutePath)
            startProgressPolling(transformer, "exportProgress", "Merender segmen Keep dari video asli...")
        } catch (e: Exception) {
            stopProgressPolling()
            call.reject("Gagal memulai ekspor batch segmen Keep: ${e.message}", e)
        }
    }

    private data class KeepSegmentSpec(
        val id: String,
        val title: String,
        val originalUri: String,
        val startMs: Long,
        val endMs: Long,
        val speed: Float,
        val zoomMode: String,
        val transitionOut: String,
        val hasAudioHint: Boolean,
        val ttsAudioPath: String?,
        var sourceHasAudio: Boolean = false,
        var ttsExists: Boolean = false
    )

    @PluginMethod
    fun exportMergedKeepSegments(call: PluginCall) {
        val segmentsArray = call.getArray("segments")
        if (segmentsArray == null || segmentsArray.length() == 0) {
            call.reject("Tidak ada segmen Keep yang valid untuk digabungkan.")
            return
        }

        val aspectRatio = call.getString("aspectRatio") ?: "9:16"
        val resolution = call.getString("resolution") ?: "1080p"
        val mergeKeepSegments = call.getBoolean("mergeKeepSegments") ?: true
        val fastCopy = call.getBoolean("fastCopy") ?: false

        val parsedSpecs = mutableListOf<KeepSegmentSpec>()
        for (i in 0 until segmentsArray.length()) {
            val obj = segmentsArray.optJSONObject(i) ?: continue
            val uri = obj.optString("originalUri", "").trim()
            val startMs = obj.optLong("startMs", 0L).coerceAtLeast(0L)
            val endMs = obj.optLong("endMs", 0L)
            if (uri.isEmpty() || endMs <= startMs) continue

            val speedVal = obj.optDouble("speed", 1.0).toFloat().coerceIn(0.25f, 4.0f)
            val zoomMode = obj.optString("zoomMode", "none")
            val transitionOut = obj.optString("transitionOut", "cut")
            val hasAudioHint = obj.optBoolean("hasAudio", false)
            val rawTts = if (obj.isNull("ttsAudioPath")) "" else obj.optString("ttsAudioPath", "")
            val ttsPath = rawTts.trim().takeIf { it.isNotEmpty() }

            parsedSpecs.add(
                KeepSegmentSpec(
                    id = obj.optString("id", "seg_$i"),
                    title = obj.optString("title", "Segmen ${i + 1}"),
                    originalUri = uri,
                    startMs = startMs,
                    endMs = endMs,
                    speed = speedVal,
                    zoomMode = zoomMode,
                    transitionOut = transitionOut,
                    hasAudioHint = hasAudioHint,
                    ttsAudioPath = ttsPath
                )
            )
        }

        if (parsedSpecs.isEmpty()) {
            call.reject("Rentang waktu atau URI video asli segmen Keep tidak valid.")
            return
        }

        val specs = if (mergeKeepSegments) parsedSpecs else listOf(parsedSpecs.first())
        val exportsDir = getExportsDir()
        val fileName = "VideoQu_Final_${resolution}_${System.currentTimeMillis()}.mp4"
        val outputFile = File(exportsDir, fileName)

        // Fast-copy hanya berlaku jika 1 segmen tanpa perubahan kecepatan, zoom, transisi, atau TTS
        if (fastCopy && specs.size == 1) {
            val single = specs.first()
            val noEffects = abs(single.speed - 1.0f) < 0.01f &&
                single.zoomMode == "none" &&
                single.transitionOut == "cut" &&
                single.ttsAudioPath == null
            if (noEffects) {
                bgExecutor.execute {
                    notifyProgress("exportProgress", 20, "Memotong cepat segmen Keep dari video asli...")
                    val ok = fastCopySegmentWithMuxer(
                        single.originalUri,
                        single.startMs,
                        single.endMs,
                        outputFile
                    )
                    if (ok && outputFile.exists() && outputFile.length() > 0L) {
                        val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                        notifyProgress("exportProgress", 100, "Ekspor hasil akhir selesai")
                        val resolvedUri: String = publicUri ?: Uri.fromFile(outputFile).toString()
                        val resolvedPath: String = outputFile.absolutePath
                        val resolvedSize: Long = outputFile.length()
                        val resolvedDur: Long = single.endMs - single.startMs
                        val res = JSObject().apply {
                            put("outputUri", resolvedUri)
                            put("outputPath", resolvedPath)
                            put("fileName", fileName)
                            put("sizeBytes", resolvedSize)
                            put("durationMs", resolvedDur)
                            put("modeUsed", "fast-copy")
                        }
                        call.resolve(res)
                        return@execute
                    }
                    prepareAndRunMergedExport(call, specs, aspectRatio, resolution, outputFile, fileName)
                }
                return
            }
        }

        bgExecutor.execute {
            prepareAndRunMergedExport(call, specs, aspectRatio, resolution, outputFile, fileName)
        }
    }

    private fun sourceHasAudioTrack(uriOrPath: String): Boolean {
        val extractor = MediaExtractor()
        try {
            setExtractorDataSource(extractor, uriOrPath)
            for (i in 0 until extractor.trackCount) {
                val mime = extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) return true
            }
        } catch (_: Exception) {
        } finally {
            try {
                extractor.release()
            } catch (_: Exception) {
            }
        }
        val retriever = MediaMetadataRetriever()
        return try {
            setRetrieverDataSource(retriever, uriOrPath)
            retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
        } catch (_: Exception) {
            false
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    private fun writeWavHeader(
        out: FileOutputStream,
        pcmDataSize: Int,
        sampleRate: Int,
        channels: Int,
        bitsPerSample: Int
    ) {
        val byteRate = sampleRate * channels * (bitsPerSample / 8)
        val blockAlign = channels * (bitsPerSample / 8)
        val totalDataLen = pcmDataSize + 36
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray(Charsets.US_ASCII))
        header.putInt(totalDataLen)
        header.put("WAVE".toByteArray(Charsets.US_ASCII))
        header.put("fmt ".toByteArray(Charsets.US_ASCII))
        header.putInt(16)
        header.putShort(1.toShort())
        header.putShort(channels.toShort())
        header.putInt(sampleRate)
        header.putInt(byteRate)
        header.putShort(blockAlign.toShort())
        header.putShort(bitsPerSample.toShort())
        header.put("data".toByteArray(Charsets.US_ASCII))
        header.putInt(pcmDataSize)
        out.write(header.array())
    }

    private fun createSilentWavFile(outFile: File, durationMs: Long): Boolean {
        return try {
            val sampleRate = 22050
            val channels = 1
            val bitsPerSample = 16
            val bytesPerSec = sampleRate * channels * (bitsPerSample / 8)
            val totalSamples = ((durationMs.coerceAtLeast(200L) * sampleRate) / 1000L).toInt()
            val pcmSize = totalSamples * channels * (bitsPerSample / 8)
            if (outFile.exists()) outFile.delete()
            FileOutputStream(outFile).use { fos ->
                writeWavHeader(fos, pcmSize, sampleRate, channels, bitsPerSample)
                val zeroChunk = ByteArray(minOf(bytesPerSec, 16384))
                var remaining = pcmSize
                while (remaining > 0) {
                    val toWrite = minOf(remaining, zeroChunk.size)
                    fos.write(zeroChunk, 0, toWrite)
                    remaining -= toWrite
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun fitWavToDuration(srcWav: File, outWav: File, durationMs: Long): Boolean {
        return try {
            val bytes = srcWav.readBytes()
            if (bytes.size <= 44) return false
            val header = ByteBuffer.wrap(bytes, 0, 44).order(ByteOrder.LITTLE_ENDIAN)
            val channels = header.getShort(22).toInt().coerceAtLeast(1)
            val sampleRate = header.getInt(24).coerceAtLeast(8000)
            val bitsPerSample = header.getShort(34).toInt().coerceAtLeast(8)
            val bytesPerSample = channels * (bitsPerSample / 8)
            val targetFrames = ((durationMs.coerceAtLeast(200L) * sampleRate) / 1000L).toInt()
            val targetPcmBytes = targetFrames * bytesPerSample
            val srcPcmBytes = bytes.size - 44
            val copyBytes = minOf(srcPcmBytes, targetPcmBytes)

            if (outWav.exists()) outWav.delete()
            FileOutputStream(outWav).use { fos ->
                writeWavHeader(fos, targetPcmBytes, sampleRate, channels, bitsPerSample)
                fos.write(bytes, 44, copyBytes)
                var remaining = targetPcmBytes - copyBytes
                if (remaining > 0) {
                    val zeroChunk = ByteArray(16384)
                    while (remaining > 0) {
                        val toWrite = minOf(remaining, zeroChunk.size)
                        fos.write(zeroChunk, 0, toWrite)
                        remaining -= toWrite
                    }
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun buildSegmentVideoEffects(
        spec: KeepSegmentSpec,
        targetW: Int,
        targetH: Int,
        hasNextSegment: Boolean
    ): List<Effect> {
        val effects = mutableListOf<Effect>()
        val segRawDurUs = ((spec.endMs - spec.startMs) * 1000L).coerceAtLeast(200_000L)
        val transitionDurUs = minOf(450_000L, segRawDurUs / 3L)

        // 1. Efek Zoom & Transisi Slide via MatrixTransformation
        val needsMatrix = spec.zoomMode != "none" || (hasNextSegment && spec.transitionOut == "slide")
        if (needsMatrix) {
            var firstPtsUs = -1L
            effects.add(MatrixTransformation { presentationTimeUs ->
                if (firstPtsUs < 0L) firstPtsUs = presentationTimeUs
                val elapsedUs = (presentationTimeUs - firstPtsUs).coerceAtLeast(0L)
                val progress = (elapsedUs.toFloat() / segRawDurUs.toFloat()).coerceIn(0f, 1f)

                val matrix = Matrix()
                val scale = when (spec.zoomMode) {
                    "zoom_in" -> 1.0f + 0.22f * progress
                    "zoom_out" -> 1.22f - 0.22f * progress
                    "focus_center" -> 1.25f
                    else -> 1.0f
                }
                if (abs(scale - 1.0f) > 0.001f) {
                    matrix.postScale(scale, scale)
                }

                if (hasNextSegment && spec.transitionOut == "slide") {
                    val exitStartUs = (segRawDurUs - transitionDurUs).coerceAtLeast(0L)
                    if (elapsedUs > exitStartUs && transitionDurUs > 0L) {
                        val exitProgress =
                            ((elapsedUs - exitStartUs).toFloat() / transitionDurUs.toFloat())
                                .coerceIn(0f, 1f)
                        matrix.postTranslate(-2.0f * exitProgress, 0f)
                    }
                }
                matrix
            })
        }

        // 2. Transisi Fade Out via RgbMatrix
        if (hasNextSegment && spec.transitionOut == "fade") {
            var firstFadePtsUs = -1L
            effects.add(RgbMatrix { presentationTimeUs, _ ->
                if (firstFadePtsUs < 0L) firstFadePtsUs = presentationTimeUs
                val elapsedUs = (presentationTimeUs - firstFadePtsUs).coerceAtLeast(0L)
                val exitStartUs = (segRawDurUs - transitionDurUs).coerceAtLeast(0L)
                val factor = if (elapsedUs > exitStartUs && transitionDurUs > 0L) {
                    val exitProgress =
                        ((elapsedUs - exitStartUs).toFloat() / transitionDurUs.toFloat())
                            .coerceIn(0f, 1f)
                    (1.0f - exitProgress).coerceIn(0f, 1f)
                } else {
                    1.0f
                }
                floatArrayOf(
                    factor, 0f, 0f, 0f,
                    0f, factor, 0f, 0f,
                    0f, 0f, factor, 0f,
                    0f, 0f, 0f, 1f
                )
            })
        }

        // 3. Penyesuaian Kecepatan Video
        if (abs(spec.speed - 1.0f) > 0.01f) {
            val speedFactor = spec.speed
            val speedProvider = object : SpeedProvider {
                override fun getSpeed(presentationTimeUs: Long): Float = speedFactor
                override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
            }
            effects.add(SpeedChangeEffect(speedProvider))
        }

        // 4. Penyesuaian Rasio & Resolusi Output
        effects.add(
            Presentation.createForWidthAndHeight(
                targetW,
                targetH,
                Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
            )
        )
        return effects
    }

    private fun prepareAndRunMergedExport(
        call: PluginCall,
        specs: List<KeepSegmentSpec>,
        aspectRatio: String,
        resolution: String,
        outputFile: File,
        fileName: String
    ) {
        val tempFiles = mutableListOf<File>()
        try {
            notifyProgress("exportProgress", 8, "Menganalisis jalur audio & efek segmen...")
            val sourceAudioCache = HashMap<String, Boolean>()
            for (spec in specs) {
                val hasOrigAudio = sourceAudioCache.getOrPut(spec.originalUri) {
                    sourceHasAudioTrack(spec.originalUri) || spec.hasAudioHint
                }
                spec.sourceHasAudio = hasOrigAudio
                val ttsFile = spec.ttsAudioPath?.let { File(it) }
                spec.ttsExists = ttsFile != null && ttsFile.exists() && ttsFile.length() > 44L
            }

            val hasAnyAudio = specs.any { it.ttsExists || it.sourceHasAudio }
            val needsSeparateAudioTrack = hasAnyAudio && specs.any { it.ttsExists || !it.sourceHasAudio }
            val cacheDir = getProxyCacheDir()

            val (targetW, targetH) = resolveOutputDimensions(resolution, aspectRatio)
            val videoItems = mutableListOf<EditedMediaItem>()
            val audioItems = mutableListOf<EditedMediaItem>()
            var totalEffectiveMs = 0L

            for (i in specs.indices) {
                val spec = specs[i]
                val hasNext = i < specs.size - 1
                val effectiveDurMs =
                    ((spec.endMs - spec.startMs) / spec.speed).toLong().coerceAtLeast(250L)
                totalEffectiveMs += effectiveDurMs

                val mediaItem = MediaItem.Builder()
                    .setUri(parseSourceUri(spec.originalUri))
                    .setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs(spec.startMs)
                            .setEndPositionMs(spec.endMs)
                            .build()
                    )
                    .build()

                val videoEffects = buildSegmentVideoEffects(spec, targetW, targetH, hasNext)

                if (!hasAnyAudio) {
                    // Jalur silent murni
                    videoItems.add(
                        EditedMediaItem.Builder(mediaItem)
                            .setRemoveAudio(true)
                            .setEffects(Effects(emptyList(), videoEffects))
                            .build()
                    )
                } else if (!needsSeparateAudioTrack) {
                    // Semua segmen memakai audio asli masing-masing + penyesuaian kecepatan audio
                    val audioProcessors = mutableListOf<AudioProcessor>()
                    if (abs(spec.speed - 1.0f) > 0.01f) {
                        val speedFactor = spec.speed
                        audioProcessors.add(SpeedChangingAudioProcessor(object : SpeedProvider {
                            override fun getSpeed(presentationTimeUs: Long): Float = speedFactor
                            override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
                        }))
                    }
                    videoItems.add(
                        EditedMediaItem.Builder(mediaItem)
                            .setEffects(Effects(audioProcessors, videoEffects))
                            .build()
                    )
                } else {
                    // Campuran audio asli, TTS, dan/atau video bisu
                    videoItems.add(
                        EditedMediaItem.Builder(mediaItem)
                            .setRemoveAudio(true)
                            .setEffects(Effects(emptyList(), videoEffects))
                            .build()
                    )

                    if (spec.ttsExists && spec.ttsAudioPath != null) {
                        val paddedWav = File(cacheDir, "merge_tts_${System.currentTimeMillis()}_$i.wav")
                        val fitted = fitWavToDuration(File(spec.ttsAudioPath), paddedWav, effectiveDurMs)
                        val audioTarget = if (fitted) paddedWav else File(spec.ttsAudioPath)
                        if (fitted) tempFiles.add(paddedWav)
                        val ttsItem = MediaItem.fromUri(Uri.fromFile(audioTarget))
                        audioItems.add(
                            EditedMediaItem.Builder(ttsItem)
                                .setRemoveVideo(true)
                                .build()
                        )
                    } else if (spec.sourceHasAudio) {
                        val audioProcessors = mutableListOf<AudioProcessor>()
                        if (abs(spec.speed - 1.0f) > 0.01f) {
                            val speedFactor = spec.speed
                            audioProcessors.add(SpeedChangingAudioProcessor(object : SpeedProvider {
                                override fun getSpeed(presentationTimeUs: Long): Float = speedFactor
                                override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
                            }))
                        }
                        audioItems.add(
                            EditedMediaItem.Builder(mediaItem)
                                .setRemoveVideo(true)
                                .setEffects(Effects(audioProcessors, emptyList()))
                                .build()
                        )
                    } else {
                        val silentWav = File(cacheDir, "merge_silent_${System.currentTimeMillis()}_$i.wav")
                        if (createSilentWavFile(silentWav, effectiveDurMs)) {
                            tempFiles.add(silentWav)
                            audioItems.add(
                                EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(silentWav)))
                                    .setRemoveVideo(true)
                                    .build()
                            )
                        }
                    }
                }
            }

            if (videoItems.isEmpty()) {
                tempFiles.forEach { if (it.exists()) it.delete() }
                call.reject("Tidak ada item video yang dapat digabungkan.")
                return
            }

            val sequences = mutableListOf<EditedMediaItemSequence>()
            sequences.add(EditedMediaItemSequence(videoItems))
            if (needsSeparateAudioTrack && audioItems.size == videoItems.size) {
                sequences.add(EditedMediaItemSequence(audioItems))
            }

            mainHandler.post {
                try {
                    if (outputFile.exists()) outputFile.delete()
                    notifyProgress(
                        "exportProgress",
                        15,
                        "Menggabungkan ${specs.size} segmen Keep dari video asli..."
                    )

                    val composition = Composition.Builder(sequences).build()
                    val transformer = Transformer.Builder(context)
                        .addListener(object : Transformer.Listener {
                            override fun onCompleted(
                                composition: Composition,
                                exportResult: ExportResult
                            ) {
                                stopProgressPolling()
                                bgExecutor.execute {
                                    tempFiles.forEach { if (it.exists()) it.delete() }
                                    val publicUri = copyToGalleryMediaStore(outputFile, fileName)
                                    notifyProgress("exportProgress", 100, "Ekspor gabungan selesai")
                                    val resolvedUri: String =
                                        publicUri ?: Uri.fromFile(outputFile).toString()
                                    val resolvedPath: String = outputFile.absolutePath
                                    val resolvedSize: Long = outputFile.length()
                                    val resolvedDur: Long =
                                        if (exportResult.durationMs > 0L) exportResult.durationMs else totalEffectiveMs
                                    val res = JSObject().apply {
                                        put("outputUri", resolvedUri)
                                        put("outputPath", resolvedPath)
                                        put("fileName", fileName)
                                        put("sizeBytes", resolvedSize)
                                        put("durationMs", resolvedDur)
                                        put("modeUsed", "merged-$resolution-$aspectRatio")
                                    }
                                    call.resolve(res)
                                }
                            }

                            override fun onError(
                                composition: Composition,
                                exportResult: ExportResult,
                                exportException: ExportException
                            ) {
                                stopProgressPolling()
                                tempFiles.forEach { if (it.exists()) it.delete() }
                                if (outputFile.exists()) outputFile.delete()
                                call.reject(
                                    "Ekspor gabungan segmen Keep gagal: ${exportException.message}",
                                    exportException
                                )
                            }
                        })
                        .build()

                    activeTransformer = transformer
                    transformer.start(composition, outputFile.absolutePath)
                    startProgressPolling(
                        transformer,
                        "exportProgress",
                        "Merender gabungan multi-video & efek..."
                    )
                } catch (e: Exception) {
                    stopProgressPolling()
                    tempFiles.forEach { if (it.exists()) it.delete() }
                    call.reject("Gagal memulai Transformer gabungan: ${e.message}", e)
                }
            }
        } catch (e: Exception) {
            tempFiles.forEach { if (it.exists()) it.delete() }
            call.reject("Gagal menyiapkan ekspor gabungan multi-video: ${e.message}", e)
        }
    }

    override fun handleOnDestroy() {
        stopProgressPolling()
        try {
            ttsEngine?.stop()
            ttsEngine?.shutdown()
        } catch (_: Exception) {
        }
        ttsEngine = null
        isTtsReady = false
        super.handleOnDestroy()
    }

    private fun resolveOutputDimensions(resolution: String, aspectRatio: String): Pair<Int, Int> {
        val baseShort = if (resolution == "1080p") 1080 else 720
        val baseLong = if (resolution == "1080p") 1920 else 1280
        return when (aspectRatio) {
            "9:16" -> Pair(baseShort, baseLong)
            "1:1" -> Pair(baseShort, baseShort)
            "4:5" -> Pair(baseShort, ((baseShort * 5) / 4 / 2) * 2)
            else -> Pair(baseLong, baseShort)
        }
    }
}
