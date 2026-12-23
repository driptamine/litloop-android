package expo.modules.callaudio

import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CallAudioModule : Module() {
  private var callAudioManager: AudioManager? = null
  private var previousSpeakerphone = false

  override fun definition() = ModuleDefinition {
    Name("LitsearchCallAudio")

    Function("start") { start() }
    Function("setSpeaker") { enabled: Boolean -> setSpeaker(enabled) }
    Function("stop") { stop() }
    OnDestroy { stop() }
  }

  @Suppress("DEPRECATION")
  @Synchronized
  private fun start(): Boolean {
    if (callAudioManager != null) return true
    val manager = appContext.reactContext?.getSystemService(AudioManager::class.java) ?: return false

    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
      previousSpeakerphone = manager.isSpeakerphoneOn
    }
    manager.mode = AudioManager.MODE_IN_COMMUNICATION
    callAudioManager = manager
    return true
  }

  @Suppress("DEPRECATION")
  @Synchronized
  private fun setSpeaker(enabled: Boolean): Boolean {
    val manager = callAudioManager ?: return false
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
      manager.isSpeakerphoneOn = enabled
      return true
    }
    if (!enabled) {
      manager.clearCommunicationDevice()
      return true
    }
    val speaker = manager.availableCommunicationDevices.firstOrNull {
      it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
    } ?: return false
    return manager.setCommunicationDevice(speaker)
  }

  @Suppress("DEPRECATION")
  @Synchronized
  private fun stop() {
    val manager = callAudioManager ?: return
    callAudioManager = null
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        manager.clearCommunicationDevice()
      } else {
        manager.isSpeakerphoneOn = previousSpeakerphone
      }
    } finally {
      manager.mode = AudioManager.MODE_NORMAL
    }
  }
}
