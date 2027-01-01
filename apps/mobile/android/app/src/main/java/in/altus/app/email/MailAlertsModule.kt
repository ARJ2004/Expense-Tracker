package `in`.altus.app.email

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.module.annotations.ReactModule
import `in`.altus.app.specs.NativeMailAlertsSpec

/** Settings for [MailNotificationListener]: whether it may run, and what wakes it. Reads no mail. */
@ReactModule(name = MailAlertsModule.NAME)
class MailAlertsModule(context: ReactApplicationContext) : NativeMailAlertsSpec(context) {
  private val listener = ComponentName(context, MailNotificationListener::class.java)

  override fun getName() = NAME

  override fun isDeclared(): Boolean =
    try {
      reactApplicationContext.packageManager.getServiceInfo(listener, 0)
      true
    } catch (e: PackageManager.NameNotFoundException) {
      false
    }

  override fun hasAccess(): Boolean {
    val context = reactApplicationContext
    return NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
  }

  override fun openAccessSettings() {
    val context = reactApplicationContext
    val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
    // Android 11+ can open Altus's own switch instead of the list of every app.
    val own = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener.flattenToString())
    } else {
      list
    }
    for (intent in listOf(own, list)) {
      // A phone maker may leave a settings page out.
      if (runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess) return
    }
  }

  override fun setLiveCapture(enabled: Boolean, senders: ReadableArray) {
    MailCapture.save(reactApplicationContext, enabled, (0 until senders.size()).mapNotNull { senders.getString(it) })
  }

  companion object {
    const val NAME = "MailAlerts"
  }
}
