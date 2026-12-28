package expo.modules.backgroundcalls

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner

internal object MessageNotifications {
  private const val CHANNEL = "litloop_messages"
  private const val ID = 4010
  @Volatile var activeChat: Long = 0

  fun show(context: Context, data: Map<String, String>) {
    val chat = data["chat_id"]?.toLongOrNull()?.takeIf { it > 0 } ?: return
    val message = data["message_id"]?.toLongOrNull()?.takeIf { it > 0 } ?: return
    val expires = data["expires_at"]?.toLongOrNull() ?: return
    if (expires <= System.currentTimeMillis() || !NotificationManagerCompat.from(context).areNotificationsEnabled()) return
    if (activeChat == chat && ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return
    val manager = context.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "New chat messages"
        enableVibration(true)
      })
    }
    val preferences = context.getSharedPreferences("litloop-message-notifications", Context.MODE_PRIVATE)
    if (message <= preferences.getLong("chat-$chat", 0)) return
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    intent.action = Intent.ACTION_VIEW
    intent.data = Uri.parse("litsearch:///chat/$chat")
    intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val open = PendingIntent.getActivity(context, chat.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val title = data["title"]?.takeIf { it.isNotBlank() } ?: "New message"
    val text = data["body"] ?: ""
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_notify_chat)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setDefaults(NotificationCompat.DEFAULT_ALL)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    try {
      manager.notify("litloop-message-$chat", ID, notification)
      preferences.edit().putLong("chat-$chat", message).apply()
    } catch (_: SecurityException) { /* Notifications were disabled while the message arrived. */ }
  }

  fun openChat(context: Context, id: Long) {
    activeChat = id
    if (id > 0) context.getSystemService(NotificationManager::class.java).cancel("litloop-message-$id", ID)
  }

  fun clear(context: Context) {
    activeChat = 0
    context.getSharedPreferences("litloop-message-notifications", Context.MODE_PRIVATE).edit().clear().apply()
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.activeNotifications.filter { it.tag?.startsWith("litloop-message-") == true }.forEach { manager.cancel(it.tag, it.id) }
  }
}
