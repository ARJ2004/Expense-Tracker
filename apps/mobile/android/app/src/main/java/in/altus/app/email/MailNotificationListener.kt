package `in`.altus.app.email

import android.app.Notification
import android.content.ComponentName
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.facebook.react.HeadlessJsTaskService

/**
 * The doorbell for bank email, as SmsReceivedReceiver is for bank SMS. When Gmail shows a
 * notification from a bank's sender, it wakes a sync, and the sync reads the mail itself through the
 * Gmail API. So the payment is never read from a notification, which can be cut short, grouped or hidden.
 *
 * Android hands a listener every app's notifications. Anything that isn't Gmail's is dropped on its
 * package name alone, and from Gmail's only the sender line is looked at. Nothing is kept, logged or sent.
 *
 * Gmail shows no notification for mail it files under Updates unless the person turns that on, so a
 * sync also runs when none has for [OVERDUE_MS]; any notification serves as the clock for that.
 */
class MailNotificationListener : NotificationListenerService() {
  /** Gmail posts the same notification again when it changes; one ring is enough. */
  private var lastRung: String? = null

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (!MailCapture.enabled(this)) return
    val now = System.currentTimeMillis()
    // A clock set back would otherwise hold the overdue sync off until it caught up.
    val sinceWake = now - MailCapture.lastWake(this)
    if (isNewBankMail(sbn) || sinceWake !in 0 until OVERDUE_MS) wake(now)
  }

  private fun isNewBankMail(sbn: StatusBarNotification): Boolean {
    if (sbn.packageName != GMAIL) return false
    val stamp = "${sbn.key}|${sbn.notification.`when`}"
    if (stamp == lastRung) return false
    val extras = sbn.notification.extras ?: return false
    val from = listOfNotNull(extras.getCharSequence(Notification.EXTRA_TITLE)) +
      extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES).orEmpty().filterNotNull()
    val senders = MailCapture.senders(this)
    if (from.none { line -> senders.any { it.containsMatchIn(line.take(SENDER_LENGTH)) } }) return false
    lastRung = stamp
    return true
  }

  private fun wake(now: Long) {
    try {
      // The system keeps a listener bound, which allows this app to start a service from the background.
      startService(Intent(this, EmailSyncTaskService::class.java))
      HeadlessJsTaskService.acquireWakeLockNow(this)
      MailCapture.setLastWake(this, now)
    } catch (e: RuntimeException) {
      // Not allowed right now: the next notification or app open syncs instead. Class only, never content.
      Log.w(TAG, "Couldn't start the email sync: ${e.javaClass.simpleName}")
    }
  }

  override fun onListenerDisconnected() {
    // Android drops a listener now and then (an app update, low memory); ask for it back.
    requestRebind(ComponentName(this, MailNotificationListener::class.java))
  }

  private companion object {
    const val TAG = "AltusEmail"
    const val GMAIL = "com.google.android.gm"
    const val OVERDUE_MS = 3 * 60 * 60 * 1000L
    /** A grouped line is "Sender  Subject": the sender is at its start. */
    const val SENDER_LENGTH = 40
  }
}
