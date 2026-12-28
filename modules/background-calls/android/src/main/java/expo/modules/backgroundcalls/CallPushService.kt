package expo.modules.backgroundcalls

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class CallPushService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val account = message.data["account_id"] ?: return
    if (!isRegistered(this, account)) return
    if (message.data["type"] == "new_message") {
      MessageNotifications.show(this, message.data)
      return
    }
    val callId = message.data["call_id"]?.toLongOrNull()?.takeIf { it > 0 } ?: return
    val expires = message.data["expires_at"]?.toLongOrNull() ?: return
    val remaining = expires - System.currentTimeMillis()
    if (!isRegistered(this, account) || remaining !in 1L..60_000L) return
    val prefs = preferences(this)
    when (message.data["type"]) {
      "call_closed" -> {
        prefs.edit().putLong(CLOSED_CALL, maxOf(callId, prefs.getLong(CLOSED_CALL, 0))).apply()
        dismiss(this, callId)
      }
      "incoming_call" -> {
        if (!IncomingCallService.isEnabled(this) ||
          !NotificationManagerCompat.from(this).areNotificationsEnabled() ||
          ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) ||
          callId <= prefs.getLong(CLOSED_CALL, 0)
        ) return
        showCall(callId, message.data["call_type"] == "video", remaining)
      }
    }
  }

  private fun showCall(callId: Long, video: Boolean, remaining: Long) {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    val open = PendingIntent.getActivity(this, callId.hashCode(), launch,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    IncomingCallService.ensureIncomingChannel(this)
    val notification = NotificationCompat.Builder(this, IncomingCallService.INCOMING_CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(if (video) "Incoming video call" else "Incoming voice call")
      .setContentText("Tap to open LitLoop")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
      .setTimeoutAfter(remaining)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    getSystemService(NotificationManager::class.java).notify(tag(callId), NOTIFICATION_ID, notification)
  }

  companion object {
    private const val NOTIFICATION_ID = 4004
    private const val ACCOUNT = "account-id"
    private const val REGISTERED = "registered"
    private const val CLOSED_CALL = "closed-call-id"

    private fun preferences(context: Context) =
      context.getSharedPreferences("litloop-call-push", Context.MODE_PRIVATE)

    private fun tag(callId: Long) = "litloop-call-" + callId

    internal fun selectAccount(context: Context, account: String?) {
      val prefs = preferences(context)
      if (prefs.getString(ACCOUNT, null) == account) return
      prefs.edit().clear().putString(ACCOUNT, account).apply()
      clearNotifications(context)
      MessageNotifications.clear(context)
    }

    internal fun setRegistered(context: Context, account: String, ready: Boolean): Boolean {
      val prefs = preferences(context)
      if (account != prefs.getString(ACCOUNT, null)) return false
      prefs.edit().putBoolean(REGISTERED, ready).apply()
      return true
    }

    internal fun isRegistered(context: Context, account: String?): Boolean {
      val prefs = preferences(context)
      return account != null && account == prefs.getString(ACCOUNT, null) && prefs.getBoolean(REGISTERED, false)
    }

    internal fun dismiss(context: Context, callId: Long) {
      context.getSystemService(NotificationManager::class.java).cancel(tag(callId), NOTIFICATION_ID)
    }

    internal fun clearNotifications(context: Context) {
      val notifications = context.getSystemService(NotificationManager::class.java)
      notifications.activeNotifications.filter { it.id == NOTIFICATION_ID && it.tag?.startsWith("litloop-call-") == true }
        .forEach { notifications.cancel(it.tag, it.id) }
    }
  }
}
