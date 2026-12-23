package expo.modules.backgroundcalls

import android.app.Activity
import android.graphics.Color
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class IncomingCallActivity : Activity() {
  private val main = Handler(Looper.getMainLooper())
  private val check = object : Runnable {
    override fun run() {
      if (IncomingCallService.windowDetails(nonce) == null) finish()
      else main.postDelayed(this, 500)
    }
  }
  private val nonce get() = intent.getStringExtra(IncomingCallService.NONCE).orEmpty()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val details = IncomingCallService.windowDetails(nonce)
    if (details == null) {
      finish()
      return
    }
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(48, 64, 48, 64)
      setBackgroundColor(Color.rgb(18, 24, 32))
    }
    fun label(value: String, size: Float) {
      layout.addView(TextView(this).apply {
        text = value
        textSize = size
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        setPadding(0, 16, 0, 16)
      })
    }
    label(details.first, 28f)
    label(if (details.second) "Incoming video call" else "Incoming voice call", 18f)
    layout.addView(Button(this).apply {
      text = "Answer"
      setOnClickListener {
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        if (launch != null) {
          startActivity(launch.setAction(IncomingCallService.ANSWER)
            .putExtra(IncomingCallService.NONCE, nonce))
        }
        finish()
      }
    }, LinearLayout.LayoutParams(-1, -2))
    layout.addView(Button(this).apply {
      text = "Decline"
      setOnClickListener {
        IncomingCallService.rejectFromWindow(this@IncomingCallActivity, nonce)
        finish()
      }
    }, LinearLayout.LayoutParams(-1, -2))
    setContentView(layout)
    main.post(check)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    recreate()
  }

  override fun onResume() {
    IncomingCallService.callWindowVisible = true
    super.onResume()
  }

  override fun onPause() {
    IncomingCallService.callWindowVisible = false
    super.onPause()
  }

  override fun onDestroy() {
    main.removeCallbacks(check)
    super.onDestroy()
  }
}
