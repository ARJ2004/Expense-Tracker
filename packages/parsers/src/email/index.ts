import type { NormalizedTxn } from '@et/domain';
import { sha256Hex } from '../sms/message-key';
import { readAlert } from './read';
import { bankOfSender, isAuthenticated } from './sender';
import { alertPassage, htmlToText, plainToText } from './text';

export { BANK_EMAIL_DOMAINS, bankOfSender, isAuthenticated, senderDomain } from './sender';
export { alertPassage, htmlToText, plainToText } from './text';

/** One email as the phone reads it from Gmail. Used on the phone only; none of it is sent on. */
export interface BankEmail {
  /** The From header: 'HDFC Bank InstaAlerts <alerts@hdfcbank.bank.in>'. */
  from: string;
  subject: string;
  /** The HTML part when there is one, else the plain text. Banks often send HTML only. */
  html?: string;
  text?: string;
  receivedAt: Date;
  /** The first Authentication-Results header, which Gmail itself adds. */
  authenticationResults: string | undefined;
}

/** Subjects of bank mail that names an amount but reports no completed payment. "Without OTP" is a card charge. */
const NOT_AN_ALERT =
  /(?<!without )\bOTP\b|\b(one[- ]time password|statement|declined|failed|unsuccessful|due|overdue|reminder|upcoming|scheduled|offer|pre-?approved|reward)\b/i;

/**
 * The transaction in one bank email, or null. Only mail that Gmail confirmed came from a bank's own
 * domain is read. The result carries parsed fields and never the subject or the body.
 */
export function parseBankEmail(email: BankEmail): NormalizedTxn | null {
  const bank = bankOfSender(email.from);
  if (!bank || !isAuthenticated(email.authenticationResults, email.from) || NOT_AN_ALERT.test(email.subject)) return null;
  const passage = alertPassage(email.html ? htmlToText(email.html) : plainToText(email.text ?? ''));
  return passage ? readAlert(passage, email.receivedAt, bank, email.subject) : null;
}

/**
 * A stable fingerprint of one email, from its Message-ID header. The same mail read again, on
 * another phone or by a later version of this reader, gives the same key, so a re-read adds nothing.
 */
export function emailMessageKey(messageId: string): string {
  return sha256Hex(`email-v1\n${messageId.trim()}`);
}
