package expo.modules.backgroundcalls

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicReference

class BackgroundCallsModule : Module() {
  private val pendingAnswer = AtomicReference<CallAnswer?>()

  override fun definition() = ModuleDefinition {
    Name("LitsearchBackgroundCalls")
    Events("onAnswer")

    AsyncFunction("startActiveCall") { caller: String, video: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      check(appContext.currentActivity != null &&
        androidx.lifecycle.ProcessLifecycleOwner.get().lifecycle.currentState
          .isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
        "Return to LitLoop to start the call."
      }
      ContextCompat.startForegroundService(context, Intent(context, ActiveCallService::class.java)
        .putExtra("caller", caller).putExtra("video", video))
      Unit
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopActiveCall") {
      appContext.reactContext?.let { it.stopService(Intent(it, ActiveCallService::class.java)) }
      Unit
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      appContext.reactContext?.let { it.stopService(Intent(it, ActiveCallService::class.java)) }
    }

    Function("configure") { accountId: String?, accessToken: String?, refreshToken: String? ->
      appContext.reactContext?.let { context ->
        val session = if (accountId != null && accessToken != null) {
          CallSession(accountId, accessToken, refreshToken)
        } else {
          null
        }
        IncomingCallService.configure(context, session)
      }
      Unit
    }

    Function("isEnabled") {
      appContext.reactContext?.let(IncomingCallService::isEnabled) ?: false
    }

    Function("notificationIssue") {
      appContext.reactContext?.let(IncomingCallService::notificationIssue)
    }

    Function("fullScreenAllowed") {
      appContext.reactContext?.let(IncomingCallService::fullScreenAllowed) ?: false
    }

    Function("openFullScreenSettings") {
      appContext.reactContext?.let(IncomingCallService::openFullScreenSettings)
      Unit
    }

    Function("openListenerSettings") {
      appContext.reactContext?.let(IncomingCallService::openListenerSettings)
      Unit
    }

    Function("openNotificationSettings") {
      appContext.reactContext?.let(IncomingCallService::openNotificationSettings)
      Unit
    }

    Function("setEnabled") { enabled: Boolean ->
      val context = appContext.reactContext
      context != null && IncomingCallService.setEnabled(context, enabled)
    }

    Function("dismiss") { callId: Double ->
      IncomingCallService.dismiss(callId.toLong())
    }

    Function("takeAnswer") {
      val answer = pendingAnswer.getAndSet(null) ?: readAnswer(appContext.currentActivity?.intent)
      answer?.let { mapOf("accountId" to it.accountId, "callId" to it.callId.toDouble()) }
    }

    OnNewIntent { intent ->
      readAnswer(intent)?.let {
        pendingAnswer.set(it)
        sendEvent("onAnswer")
      }
    }

    OnActivityEntersForeground {
      appContext.reactContext?.let(IncomingCallService::sync)
    }
  }

  private fun readAnswer(intent: Intent?): CallAnswer? {
    if (intent?.action != IncomingCallService.ANSWER) return null
    val nonce = intent.getStringExtra(IncomingCallService.NONCE) ?: return null
    return IncomingCallService.takeAnswer(nonce)
  }
}
