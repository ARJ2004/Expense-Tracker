import { TurboModuleRegistry, type TurboModule } from 'react-native';

/**
 * Codegen spec for the Android MailAlerts module (android/.../email/MailAlertsModule.kt): settings
 * for the notification listener that wakes an email sync. No mail or notification text passes here.
 */
export interface Spec extends TurboModule {
  /** True when this build declares the listener (debug and sideloaded builds; not Play builds yet). */
  isDeclared(): boolean;
  /** True when the person allowed Altus notification access in Android settings. */
  hasAccess(): boolean;
  /** Opens Android's notification access page, at Altus's own switch where Android has one. */
  openAccessSettings(): void;
  /**
   * Mirrors capture on/off and how bank senders are named (regex sources, case-insensitive) to
   * Android, where the listener reads them before any JavaScript runs.
   */
  setLiveCapture(enabled: boolean, senders: string[]): void;
}

/** Null where the module does not exist (iOS, tests): email capture is Android only. */
export default TurboModuleRegistry.get<Spec>('MailAlerts');
