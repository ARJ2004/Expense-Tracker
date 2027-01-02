package `in`.altus.app.email

import android.content.Context

/**
 * What the notification listener needs before any JavaScript runs: whether email capture is on and
 * how bank senders are named. JavaScript mirrors both here (MailAlerts.setLiveCapture) whenever
 * they change. [lastWake] is kept too, because Android can restart the listener at any time.
 */
object MailCapture {
  private const val PREFS = "altus_email_live"
  private const val ENABLED = "enabled"
  private const val SENDERS = "senders"
  private const val LAST_WAKE = "lastWakeMs"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(context: Context, enabled: Boolean, senders: List<String>) {
    prefs(context).edit().putBoolean(ENABLED, enabled).putStringSet(SENDERS, senders.toSet()).apply()
  }

  fun enabled(context: Context): Boolean = prefs(context).getBoolean(ENABLED, false)

  /** Patterns for a bank's sender name; one that Kotlin can't compile is dropped. */
  fun senders(context: Context): List<Regex> =
    prefs(context).getStringSet(SENDERS, emptySet())
      .orEmpty()
      .mapNotNull { runCatching { Regex(it, RegexOption.IGNORE_CASE) }.getOrNull() }

  fun lastWake(context: Context): Long = prefs(context).getLong(LAST_WAKE, 0L)

  fun setLastWake(context: Context, ms: Long) {
    prefs(context).edit().putLong(LAST_WAKE, ms).apply()
  }
}
