import type { NormalizedTxn } from '@et/domain';
import { readTransactionSms } from '../sms/generic';
import { isNotAPayment, payee, smsAmount, smsDay, smsTxn } from '../sms/helpers';
import { sha256Hex } from '../sms/message-key';
import { bankOfSender, isAuthenticated } from './sender';
import { alertPassage, dayFirstDates, htmlToText, plainToText } from './text';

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

/** Subjects of bank mail that names an amount but reports no completed payment. */
const NOT_AN_ALERT =
  /\b(OTP|one[- ]time password|statement|declined|failed|unsuccessful|due|overdue|reminder|upcoming|scheduled|e-?mandate|offer|pre-?approved|reward)\b/i;

/** Body wording of the same: an OTP sent for a payment, or an offer to split one into EMIs. */
const NOT_A_PAYMENT = /\b(OTP (is|for)|is your OTP|convert(ed)? (it |this |them )?(in)?to (easy )?EMIs?|will be (debited|charged|deducted))\b/i;

/**
 * The transaction in one bank email, or null. Only mail that Gmail confirmed came from a bank's own
 * domain is read. The result carries parsed fields and never the subject or the body.
 */
export function parseBankEmail(email: BankEmail): NormalizedTxn | null {
  const bank = bankOfSender(email.from);
  if (!bank || !isAuthenticated(email.authenticationResults) || NOT_AN_ALERT.test(email.subject)) return null;
  const body = email.html ? htmlToText(email.html) : plainToText(email.text ?? '');
  const passage = alertPassage(body);
  if (!passage || NOT_A_PAYMENT.test(passage) || isNotAPayment(passage)) return null;
  const alert = dayFirstDates(passage);
  const txn = cardUsed(alert, email.receivedAt, bank) ?? readTransactionSms(alert, email.receivedAt, bank);
  if (!txn) return null;
  const name = namedPayee(alert);
  return { ...txn, source: 'email', ...(name && txn.narration !== 'ATM WITHDRAWAL' ? { counterparty: name } : {}) };
}

/**
 * Card alerts with no debit word, which the shared reader needs:
 *   Thank you for using your HDFC Bank Credit Card ending 5678 for Rs 349.00 at SWIGGY on 01-01-2027
 *   Your ICICI Bank Credit Card XX5678 has been used for a transaction of INR 349.00 on 01 Jan 2027 at 10:15:22. Info: SWIGGY.
 */
function cardUsed(text: string, receivedAt: Date, bank: string): NormalizedTxn | null {
  const m =
    /\b(?:using|used)\b/i.test(text) &&
    /\b(credit|debit) card\b[^.\d]{0,40}?(\d{4})\b.{0,60}?\b(?:for|of) ((?:Rs\.?|INR|₹)\s*[\d,]+(?:\.\d{1,2})?)(.{0,200})/i.exec(text);
  if (!m) return null;
  const amountPaise = smsAmount(m[3]);
  if (!amountPaise) return null;
  const rest = m[4]!;
  const credit = m[1]!.toLowerCase() === 'credit';
  const atm = /\bATM\b/.test(rest) || /\bcash withdrawal\b/i.test(text);
  const merchant = /\bInfo:\s*([^.;]{2,60})/i.exec(rest)?.[1] ?? /\bat (?!\d)(.{2,60}?)(?= on \d|[.;]|$)/i.exec(rest)?.[1];
  const day = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}[ -][A-Z]{3}[ -]\d{2,4})\b/i.exec(rest)?.[1];
  return smsTxn({
    bank,
    amountPaise,
    direction: 'debit',
    receivedAt,
    bodyDay: recentDay(day, receivedAt),
    // A debit card's number isn't the account's: the account stays unknown (see smsTxn).
    ...(credit ? { last4: m[2], kind: 'credit_card' as const } : {}),
    counterparty: atm ? 'ATM withdrawal' : payee(merchant),
    narration: atm ? 'ATM WITHDRAWAL' : 'CARD',
  });
}

/** The day the mail names, when it is one of the seven before it arrived; otherwise null. */
function recentDay(raw: string | undefined, receivedAt: Date): string | null {
  const day = smsDay(raw);
  if (!day) return null;
  const age = receivedAt.getTime() - Date.parse(`${day}T12:00:00+05:30`);
  return age >= -86_400_000 && age <= 7 * 86_400_000 ? day : null;
}

/**
 * The payee's own name where the mail gives one beside the UPI ID, which an SMS rarely does:
 *   towards VPA chaipoint@okaxis (CHAI POINT) on …      Sender: RAVI KUMAR (VPA: ravi@okicici)
 */
function namedPayee(text: string): string | undefined {
  const beside = /\bVPA:? [\w.-]{2,60}@[\w.-]{2,30} ?\(([A-Z][^()@\d]{1,59})\)/i.exec(text)?.[1];
  const sender = /\bSender: ?([A-Z][^()@:\d]{1,59}?) ?\(VPA\b/i.exec(text)?.[1];
  return payee(beside ?? sender);
}

/**
 * A stable fingerprint of one email, from its Message-ID header. The same mail read again, on
 * another phone or by a later version of this reader, gives the same key, so a re-read adds nothing.
 */
export function emailMessageKey(messageId: string): string {
  return sha256Hex(`email-v1\n${messageId.trim()}`);
}
