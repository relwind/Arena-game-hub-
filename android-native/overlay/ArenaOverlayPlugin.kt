package app.arena.overlay

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Pont JS <-> natif pour la bulle flottante Arena.
 * Côté JS : src/lib/overlay.ts (registerPlugin('ArenaOverlay')).
 * La bulle elle-même (fenêtre système, live, capture, chat) vit dans OverlayService,
 * qui continue de tourner même quand l'appli Arena passe en arrière-plan
 * (le joueur est dans le jeu de la compétition, eFootball par défaut).
 */
@CapacitorPlugin(
    name = "ArenaOverlay",
    // Micro = capture du son du jeu pendant le live (ScreenAudioCapturer a besoin de
    // RECORD_AUDIO, même pour l'audio système, pas seulement pour la voix du joueur).
    permissions = [Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone")]
)
class ArenaOverlayPlugin : Plugin() {

    override fun load() {
        super.load()
        OverlayService.pluginRef = this
    }

    @PluginMethod
    fun hasOverlayPermission(call: PluginCall) {
        val ret = JSObject()
        ret.put("granted", Settings.canDrawOverlays(context))
        call.resolve(ret)
    }

    @PluginMethod
    fun requestOverlayPermission(call: PluginCall) {
        if (Settings.canDrawOverlays(context)) {
            val ret = JSObject(); ret.put("granted", true); call.resolve(ret); return
        }
        val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.packageName))
        startActivityForResult(call, intent, "overlayPermissionResult")
    }

    @ActivityCallback
    private fun overlayPermissionResult(call: PluginCall?, result: ActivityResult?) {
        if (call == null) return
        val ret = JSObject(); ret.put("granted", Settings.canDrawOverlays(context)); call.resolve(ret)
    }

    /** Exemption d'optimisation de batterie : sans elle, beaucoup de surcouches constructeur
     *  (Huawei/EMUI, mais aussi Xiaomi/MIUI, Oppo/ColorOS…) tuent le service de la bulle dès
     *  qu'Arena passe en arrière-plan, ce qui coupe la bulle en plein match sans explication.
     *  Facultative : refusée, la bulle continue, juste plus vulnérable à ce genre de nettoyage. */
    @PluginMethod
    fun hasBatteryOptimizationExemption(call: PluginCall) {
        val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
        val ret = JSObject(); ret.put("granted", pm.isIgnoringBatteryOptimizations(context.packageName)); call.resolve(ret)
    }

    @PluginMethod
    fun requestBatteryOptimizationExemption(call: PluginCall) {
        val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
        if (pm.isIgnoringBatteryOptimizations(context.packageName)) {
            val ret = JSObject(); ret.put("granted", true); call.resolve(ret); return
        }
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.packageName))
        startActivityForResult(call, intent, "batteryOptimizationResult")
    }

    @ActivityCallback
    private fun batteryOptimizationResult(call: PluginCall?, result: ActivityResult?) {
        if (call == null) return
        val pm = context.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
        val ret = JSObject(); ret.put("granted", pm.isIgnoringBatteryOptimizations(context.packageName)); call.resolve(ret)
    }

    @PluginMethod
    fun requestProjectionPermission(call: PluginCall) {
        val mgr = context.getSystemService(android.content.Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(call, mgr.createScreenCaptureIntent(), "projectionPermissionResult")
    }

    @ActivityCallback
    private fun projectionPermissionResult(call: PluginCall?, result: ActivityResult?) {
        if (call == null) return
        val granted = result != null && result.resultCode == Activity.RESULT_OK && result.data != null
        if (granted) {
            OverlayService.pendingProjectionResultCode = result!!.resultCode
            OverlayService.pendingProjectionData = result.data
            // Nouveau jeton frais : la restriction « déjà utilisé » ne s'applique qu'à
            // l'ancien, sinon un live resterait bloqué à vie après le tout premier.
            OverlayService.projectionTokenUsed = false
        }
        val ret = JSObject(); ret.put("granted", granted); call.resolve(ret)
    }

    /** Son du jeu en direct : entièrement facultatif, ne bloque jamais la bulle si refusé. */
    @PluginMethod
    fun hasMicPermission(call: PluginCall) {
        val ret = JSObject(); ret.put("granted", getPermissionState("microphone") == PermissionState.GRANTED); call.resolve(ret)
    }

    @PluginMethod
    fun requestMicPermission(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            val ret = JSObject(); ret.put("granted", true); call.resolve(ret); return
        }
        requestPermissionForAlias("microphone", call, "micPermissionResult")
    }

    @PermissionCallback
    private fun micPermissionResult(call: PluginCall) {
        val ret = JSObject(); ret.put("granted", getPermissionState("microphone") == PermissionState.GRANTED); call.resolve(ret)
    }

    @PluginMethod
    fun showBubble(call: PluginCall) {
        if (!Settings.canDrawOverlays(context)) {
            call.reject("overlay_permission_missing"); return
        }
        // La bulle ne sert qu'à accompagner une partie du jeu de la compétition (eFootball par
        // défaut, pour les salles amicales et par rétrocompatibilité) : pas la peine de l'ouvrir
        // (et de demander des permissions) si ce jeu n'est même pas installé sur l'appareil.
        val gamePackage = call.getString("gamePackage", "jp.konami.pesam") ?: "jp.konami.pesam"
        val gameLabel = call.getString("gameLabel", "eFootball") ?: "eFootball"
        if (context.packageManager.getLaunchIntentForPackage(gamePackage) == null) {
            call.reject("efootball_not_installed"); return
        }
        val intent = Intent(context, OverlayService::class.java).apply {
            action = OverlayService.ACTION_START
            putExtra("sessionId", call.getString("sessionId", ""))
            putExtra("matchId", call.getString("matchId", ""))
            putExtra("roomId", call.getString("roomId", ""))
            putExtra("mode", call.getString("mode", "match"))
            putExtra("supabaseUrl", call.getString("supabaseUrl", ""))
            putExtra("supabaseKey", call.getString("supabaseKey", ""))
            putExtra("accessToken", call.getString("accessToken", ""))
            putExtra("userId", call.getString("userId", ""))
            putExtra("displayName", call.getString("displayName", "Joueur"))
            putExtra("audioAllowed", call.getBoolean("audioAllowed", false) ?: false)
            putExtra("gamePackage", gamePackage)
            putExtra("gameLabel", gameLabel)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
        call.resolve()
    }

    @PluginMethod
    fun hideBubble(call: PluginCall) {
        context.startService(Intent(context, OverlayService::class.java).apply { action = OverlayService.ACTION_STOP })
        call.resolve()
    }

    @PluginMethod
    fun isBubbleShown(call: PluginCall) {
        val ret = JSObject(); ret.put("shown", OverlayService.isRunning); ret.put("live", OverlayService.isLive)
        call.resolve(ret)
    }

    /**
     * Appelé par le JS une fois revenu au premier plan après que le joueur a tapé
     * « Démarrer le live » dans la bulle alors qu'aucune autorisation de capture d'écran
     * valide n'était disponible (voir requestLiveProjectionAndRetry côté OverlayService) :
     * relance simplement la tentative de démarrage du live, qui réussira cette fois si
     * requestProjectionPermission vient d'être accordée.
     */
    @PluginMethod
    fun retryStartLive(call: PluginCall) {
        OverlayService.instance?.retryLiveAfterProjectionGranted()
        call.resolve()
    }

    /** Appelé par OverlayService pour remonter un évènement au JS (liveStateChanged, screenshotTaken…). */
    fun emit(eventName: String, data: JSObject) {
        notifyListeners(eventName, data)
    }
}
