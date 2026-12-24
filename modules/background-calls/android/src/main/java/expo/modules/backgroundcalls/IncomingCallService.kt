package expo.modules.backgroundcalls

import android.app.NotificationChannel
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

internal data class CallSession(val accountId: String, val access: String, val refresh: String?)
internal data class CallAnswer(val accountId: String, val callId: Long)

class IncomingCallService : Service(), DefaultLifecycleObserver {
  private data class Ring(
    val id: Long,
    val chatId: Long,
    val caller: String,
    val video: Boolean,
    val expiresAt: Long,
    val accountId: String,
    val nonce: String = UUID.randomUUID().toString(),
    val answered: AtomicBoolean = AtomicBoolean(false),
  )

  private val main = Handler(Looper.getMainLooper())
  private val client = OkHttpClient.Builder().callTimeout(7, TimeUnit.SECONDS)
    .pingInterval(30, TimeUnit.SECONDS).build()
  private val notifications by lazy { getSystemService(NOTIFICATION_SERVICE) as NotificationManager }
  private var configured: CallSession? = null
  private var auth: CallSession? = null
  private var socket: WebSocket? = null
  private var incomingCheck: CallSession? = null
  private var refreshing = false
  private var lastCallId = 0L
  private var shownCallId = 0L
  @Volatile private var ring: Ring? = null
  private val lifecycle get() = ProcessLifecycleOwner.get().lifecycle
  private val inForeground get() = !callWindowVisible && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
  private val expire = Runnable { clearRing() }
  private val listen = object : Runnable {
    override fun run() {
      if (auth == null) return
      if (!refreshing) {
        connectSocket()
        val current = ring
        if (current != null) checkRing(current)
        else if (!inForeground) checkIncoming()
      }
      main.postDelayed(this, 8_000)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super<Service>.onCreate()
    createChannels()
    startForeground(SERVICE_NOTIFICATION, NotificationCompat.Builder(this, LISTENER_CHANNEL)
      .setSmallIcon(R.drawable.ic_litloop_call_service)
      .setContentTitle("Background calls")
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setContentIntent(appIntent())
      .setSilent(true)
      .build())
    instance = this
    lifecycle.addObserver(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val session = currentSession
    if (session == null || !isEnabled(this) || !NotificationManagerCompat.from(this).areNotificationsEnabled()) {
      stopSelf(startId)
      return START_NOT_STICKY
    }
    if (session != configured) {
      if (session.accountId != configured?.accountId) {
        clearRing()
        lastCallId = 0
        refreshing = false
        disconnect()
      }
      configured = session
      auth = session
      main.removeCallbacks(listen)
      listen.run()
    }
    if (intent?.action == DECLINE) decline(intent.getStringExtra(NONCE))
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    auth = null
    disconnect()
    client.dispatcher.cancelAll()
    main.removeCallbacksAndMessages(null)
    lifecycle.removeObserver(this)
    clearRing()
    super<Service>.onDestroy()
  }

  override fun onResume(owner: LifecycleOwner) = updateNotification()

  override fun onPause(owner: LifecycleOwner) {
    updateNotification()
    // A socket can upgrade successfully without being subscribed to this user's calls.
    if (ring == null) checkIncoming()
  }

  private fun connectSocket() {
    val session = auth ?: return
    if (socket != null) return
    socket = client.newWebSocket(
      Request.Builder().url("$API_ORIGIN/ws/notifications".toHttpUrl().newBuilder()
        .addQueryParameter("token", session.access).build()).build(),
      object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
          main.post {
            if (socket !== webSocket) return@post
            checkIncoming()
          }
        }
        override fun onMessage(webSocket: WebSocket, text: String) {
          main.post {
            if (socket !== webSocket || currentSession?.accountId != session.accountId) return@post
            val event = runCatching { JSONObject(text) }.getOrNull() ?: return@post
            when (event.optString("type")) {
              "incoming_call" -> receive(event)
              "call_closed" -> {
                val id = event.optLong("call_id")
                if (ring?.id == id) clearRing()
                lastCallId = maxOf(lastCallId, id)
              }
            }
          }
        }
        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
          main.post { if (socket === webSocket) disconnect() }
        }
        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
          webSocket.close(1000, null)
        }
        override fun onFailure(webSocket: WebSocket, error: Throwable, response: Response?) {
          main.post {
            if (socket !== webSocket) return@post
            disconnect()
            if (response?.code == 401) refresh(session)
          }
        }
      },
    )
  }

  private fun disconnect() {
    val previous = socket
    socket = null
    previous?.cancel()
  }

  private fun checkIncoming() {
    val session = auth ?: return
    if (incomingCheck === session || refreshing) return
    incomingCheck = session
    request("/chats/calls/incoming", session) { code, data ->
      incomingCheck = null
      if (code == 401) refresh(session)
      data?.optJSONObject("incoming_call")?.let(::receive)
    }
  }

  private fun checkRing(current: Ring) {
    val session = auth ?: return
    request("/chats/${current.chatId}/call?call_id=${current.id}", session) { code, data ->
      if (code == 401) refresh(session)
      if (ring === current && (code == 404 || data?.optString("status")?.let { it != "initiated" } == true)) {
        clearRing()
      }
    }
  }

  private fun receive(data: JSONObject) {
    val session = auth ?: return
    val id = data.optLong("call_id")
    val chatId = data.optLong("chat_id")
    if (id <= lastCallId || chatId <= 0) return
    val date = data.optString("expires_at").replace(Regex("\\.\\d+(?=Z|[+-]\\d\\d:\\d\\d$)"), "")
    val expiresAt = runCatching {
      SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).parse(date)?.time
    }.getOrNull() ?: return
    val remaining = expiresAt - System.currentTimeMillis()
    if (remaining <= 0) return

    lastCallId = id
    ring = Ring(id, chatId, data.optString("caller_name").ifBlank { "Incoming caller" },
      data.optString("call_type") == "video", expiresAt, session.accountId)
    main.removeCallbacks(expire)
    main.postDelayed(expire, remaining)
    updateNotification()
  }

  private fun decline(nonce: String?) {
    val session = auth ?: return
    val current = ring?.takeIf { it.nonce == nonce && it.accountId == session.accountId } ?: return
    if (!current.answered.compareAndSet(false, true)) return
    clearRing()
    val body = JSONObject().put("type", "voip_call_reject").put("call_id", current.id)
    request("/chats/${current.chatId}/call", session, body) { _, _ -> }
  }

  private fun refresh(session: CallSession) {
    val token = session.refresh ?: return
    if (auth != session || refreshing) return
    refreshing = true
    request("/auth/refresh", session, JSONObject().put("refresh", token), authenticated = false) { code, data ->
      refreshing = false
      if (code == 401 || code == 403) {
        stopSelf()
        return@request
      }
      val result = data ?: return@request
      if (result.optJSONObject("user")?.optString("id") != session.accountId) return@request
      val access = result.optString("access").ifBlank { result.optString("token") }
      if (access.isBlank()) return@request
      auth = session.copy(access = access, refresh = result.optString("refresh").ifBlank { token })
      disconnect()
      connectSocket()
    }
  }

  private fun request(
    path: String,
    session: CallSession,
    body: JSONObject? = null,
    authenticated: Boolean = true,
    callback: (Int, JSONObject?) -> Unit,
  ) {
    val request = Request.Builder().url("$API_ORIGIN$path")
    if (authenticated) request.header("Authorization", "Bearer ${session.access}")
    if (body != null) request.post(body.toString().toRequestBody("application/json".toMediaType()))
    client.newCall(request.build()).enqueue(object : Callback {
      override fun onFailure(call: Call, error: IOException) {
        main.post { if (session == auth) callback(0, null) }
      }
      override fun onResponse(call: Call, response: Response) {
        response.use {
          val data = if (it.isSuccessful) runCatching { JSONObject(it.body?.string().orEmpty()) }.getOrNull() else null
          main.post {
            if (session == auth && currentSession?.accountId == session.accountId) callback(it.code, data)
          }
        }
      }
    })
  }

  private fun clearRing() {
    ring = null
    main.removeCallbacks(expire)
    updateNotification()
  }

  private fun updateNotification() {
    val current = ring?.takeIf { !it.answered.get() && it.accountId == currentSession?.accountId }
    if (current == null || inForeground) {
      notifications.cancel(CALL_NOTIFICATION)
      shownCallId = 0
      return
    }
    val remaining = current.expiresAt - System.currentTimeMillis()
    if (remaining <= 0 || current.id == shownCallId || !NotificationManagerCompat.from(this).areNotificationsEnabled()) return

    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    val answer = PendingIntent.getActivity(this, 2, launch.setAction(ANSWER).putExtra(NONCE, current.nonce),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)
    val decline = PendingIntent.getService(this, 3, Intent(this, IncomingCallService::class.java)
      .setAction(DECLINE).putExtra(NONCE, current.nonce), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)
    val window = PendingIntent.getActivity(this, 4, Intent(this, IncomingCallActivity::class.java)
      .putExtra(NONCE, current.nonce).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)
    val notification = NotificationCompat.Builder(this, INCOMING_CHANNEL)
      .setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(current.caller)
      .setContentText(if (current.video) "Incoming video call" else "Incoming voice call")
      .setContentIntent(appIntent())
      .setFullScreenIntent(window, true)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Decline", decline)
      .addAction(android.R.drawable.sym_action_call, "Answer", answer)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setDefaults(NotificationCompat.DEFAULT_VIBRATE)
      .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setOngoing(true)
      .setTimeoutAfter(remaining)
      .build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    notifications.notify(CALL_NOTIFICATION, notification)
    shownCallId = current.id
  }

  private fun appIntent(): PendingIntent? =
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 1, it, PendingIntent.FLAG_IMMUTABLE)
    }

  private fun createChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    notifications.createNotificationChannel(NotificationChannel(
      LISTENER_CHANNEL, "Background calls", NotificationManager.IMPORTANCE_LOW,
    ))
    ensureIncomingChannel(this)
  }

  companion object {
    internal fun ensureIncomingChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(
        INCOMING_CHANNEL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH,
      ).apply {
        enableVibration(true)
        setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build())
      })
    }

    internal const val ANSWER = "expo.modules.backgroundcalls.ANSWER"
    internal const val NONCE = "callNonce"
    private const val DECLINE = "expo.modules.backgroundcalls.DECLINE"
    private const val API_ORIGIN = "https://litloop.duckdns.org"
    private const val LISTENER_CHANNEL = "background-call-listener"
    internal const val INCOMING_CHANNEL = "incoming-calls"
    private const val SERVICE_NOTIFICATION = 4001
    private const val CALL_NOTIFICATION = 4002
    private const val ENABLED = "enabled"
    @Volatile private var instance: IncomingCallService? = null
    @Volatile private var currentSession: CallSession? = null
    @Volatile internal var callWindowVisible = false

    internal fun windowDetails(nonce: String): Pair<String, Boolean>? {
      val current = instance?.ring?.takeIf {
        it.nonce == nonce && !it.answered.get() && it.accountId == currentSession?.accountId &&
          it.expiresAt > System.currentTimeMillis()
      } ?: return null
      return current.caller to current.video
    }

    internal fun rejectFromWindow(context: Context, nonce: String) {
      context.startService(Intent(context, IncomingCallService::class.java).setAction(DECLINE).putExtra(NONCE, nonce))
    }

    internal fun fullScreenAllowed(context: Context): Boolean =
      Build.VERSION.SDK_INT < 34 || context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()

    internal fun openFullScreenSettings(context: Context) {
      if (Build.VERSION.SDK_INT >= 34) {
        context.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
          Uri.fromParts("package", context.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    private fun preferences(context: Context) = context.getSharedPreferences("background-calls", MODE_PRIVATE)

    internal fun isEnabled(context: Context): Boolean =
      preferences(context).getBoolean(ENABLED, true)

    private fun incomingChannel(context: Context): NotificationChannel? {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
      return context.getSystemService(NotificationManager::class.java)?.getNotificationChannel(INCOMING_CHANNEL)
    }

    internal fun notificationIssue(context: Context): String? {
      if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return "permission"
      val importance = incomingChannel(context)?.importance ?: return null
      return when {
        importance == NotificationManager.IMPORTANCE_NONE -> "blocked"
        importance < NotificationManager.IMPORTANCE_HIGH -> "silent"
        incomingChannel(context)?.sound == null -> "silent"
        context.getSystemService(NotificationManager::class.java).currentInterruptionFilter !=
          NotificationManager.INTERRUPTION_FILTER_ALL -> "dnd"
        else -> null
      }
    }

    internal fun openListenerSettings(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      context.startActivity(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        .putExtra(Settings.EXTRA_CHANNEL_ID, LISTENER_CHANNEL)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    internal fun openNotificationSettings(context: Context) {
      val intent = when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationIssue(context) != "permission" &&
          incomingChannel(context) != null -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, INCOMING_CHANNEL)
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    internal fun setEnabled(context: Context, enabled: Boolean): Boolean {
      preferences(context).edit().putBoolean(ENABLED, enabled).apply()
      if (!enabled) CallPushService.clearNotifications(context)
      return sync(context)
    }

    internal fun configure(context: Context, session: CallSession?) {
      if (currentSession == session) return
      currentSession = session
      sync(context)
    }

    internal fun sync(context: Context): Boolean {
      val intent = Intent(context, IncomingCallService::class.java)
      if (!isEnabled(context) || currentSession == null || !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
        context.stopService(intent)
        return false
      }
      if (CallPushService.isRegistered(context, currentSession?.accountId)) {
        ensureIncomingChannel(context)
        context.stopService(intent)
        return true
      }
      return try {
        if (instance == null) ContextCompat.startForegroundService(context, intent)
        else context.startService(intent)
        true
      } catch (_: IllegalStateException) {
        false
      } catch (_: SecurityException) {
        false
      }
    }

    internal fun takeAnswer(nonce: String): CallAnswer? {
      val current = instance?.ring?.takeIf {
        it.nonce == nonce && it.accountId == currentSession?.accountId && it.expiresAt > System.currentTimeMillis()
      } ?: return null
      if (!current.answered.compareAndSet(false, true)) return null
      return CallAnswer(current.accountId, current.id)
    }

    internal fun dismiss(callId: Long) {
      val service = instance ?: return
      service.main.post {
        service.lastCallId = maxOf(service.lastCallId, callId)
        if (service.ring?.id == callId) service.clearRing()
      }
    }
  }
}
