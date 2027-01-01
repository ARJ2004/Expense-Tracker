import type { AccountKind, Direction, NormalizedTxn } from '@et/domain';
import { parseNarration } from '../statement/narration';
import { isNotAPayment, payee, smsAmount, smsDay, smsTxn } from '../sms/helpers';
import { dayFirstDates, MONEY } from './text';

/**
 * Reads the alert passage of a bank email by its wording, not by a template per bank: banks reword their
 * mails often, and several wordings are in use at once. An alert is one of two shapes:
 *
 *   a sentence   Rs.232.00 is debited from your HDFC Bank Credit Card ending 5678 towards SWIGGY on 01 Jan, 2027
 *   a small form Amount Debited: INR 600.00 / Account Number: XX1234 / Transaction Info: UPI/P2A/…/KAVYA
 *
 * Each needs a word that says money moved, an amount, and something only a real alert carries (account or
 * card digits, or a bank reference). When a mail names a payment but any part of it is unclear, it is not
 * read: a missed row shows up when the statement is imported, a wrong one looks like a real expense.
 */
export function readAlert(passage: string, receivedAt: Date, bank: string, subject = ''): NormalizedTxn | null {
  const lines = dayFirstDates(passage);
  const text = lines
    .replace(/\s+/g, ' ')
    .replace(/\bgreetings from [^.!]{2,60}[.!]/gi, '')
    .replace(/\b(Mr|Mrs|Ms|Dr)\. /g, '$1 ');
  // "Credited … for failed UPI Ref …" is money back; "failed … debited … reversal is under process" isn't yet.
  if (isNotAPayment(GIVEN_BACK.test(text) ? text.replace(/\bfailed\b/gi, '') : text) || NOT_MINE.test(text) || paysCardBill(text)) return null;

  const moved = movement(text);
  if (!moved) return null;
  if (moved.direction === 'credit' && PROMOTION.test(text)) return null;
  const amountPaise = amountNear(text, moved.at);
  if (!amountPaise) return null;

  const { last4, kind, card } = accountOf(text, bank, subject);
  // Money into a credit card that isn't a refund is its bill being paid (see paysCardBill).
  if (kind === 'credit_card' && moved.direction === 'credit' && !moved.refund) return null;
  const detail = detailOf(lines);
  const referenceNo = detail.referenceNo ?? referenceOf(text);
  if (!last4 && !card && !referenceNo) return null;

  const atm = /\bATM\b|\bcash withdrawal\b/i.test(text);
  const channel = /\b(UPI|NEFT|IMPS|RTGS)\b/i.exec(text)?.[1]?.toUpperCase() ?? (/\bVPA\b/.test(text) ? 'UPI' : undefined);
  const byCard = card || /\busing your [^.]{0,30}\b(debit|credit) card\b/i.test(text);
  const counterparty = atm
    ? 'ATM withdrawal'
    : (labelledName(lines) ?? detail.counterparty ?? namedInSentence(text, moved.direction) ?? payee(upiId(text)));

  const txn = smsTxn({
    bank,
    amountPaise,
    direction: moved.direction,
    receivedAt,
    bodyDay: dayOf(text, receivedAt),
    ...(last4 ? { last4 } : {}),
    ...(kind ? { kind } : {}),
    ...(counterparty ? { counterparty } : {}),
    ...(referenceNo ? { referenceNo } : {}),
    narration: atm ? 'ATM WITHDRAWAL' : moved.refund ? 'REFUND' : moved.direction === 'credit' ? 'CREDIT' : byCard ? 'CARD' : (channel ?? 'DEBIT'),
  });
  return { ...txn, source: 'email' };
}

/**
 * Mail about money that didn't move in or out of the person's own account just now: the second mail that
 * says a transfer reached the other side (the debit has its own), a loan's ledger, a payment that will
 * happen or never did, and a changed limit.
 */
const NOT_MINE = new RegExp(
  [
    String.raw`\bcredited to (the |your )?beneficiary\b`,
    String.raw`\byour beneficiary\b.{0,80}\breceived\b`,
    String.raw`\b(NEFT|RTGS|IMPS)\b.{0,80}\bcredited to (?!your\b|.{0,40}(\ba\/c|\bacct|\baccount|card)\b)`,
    String.raw`\bloan (account|a\/c)\b.{0,60}\bcredited\b|\bcredited\b.{0,20}\bloan (account|a\/c)\b`,
    String.raw`\b(will|shall|to|would|may) be (debited|credited|charged|deducted|refunded)\b`,
    String.raw`\bcould not be\b|\bwas not (debited|charged)\b|\bnot been (debited|charged)\b`,
    String.raw`\bget (Rs\.?|INR|₹)`,
    String.raw`\blimit\b.{0,60}\b(increased|enhanced|changed|revised|upgraded)\b`,
    String.raw`\b(convert(ed)?|eligible) .{0,30}\bEMIs?\b`,
  ].join('|'),
  'i',
);

/** A card bill being paid. The bank account's own debit is the spend; this mail would count it twice. */
function paysCardBill(text: string): boolean {
  if (!/\bcard\b/i.test(text)) return false;
  return (
    /\bpayment\b.{0,80}\b(received|credited)\b|\breceived\b.{0,40}\bpayment\b/i.test(text) ||
    /\bpayment of [^.]{1,20}(\.\d{1,2})? (towards|for) your\b[^.]{0,40}\bcard\b/i.test(text) ||
    /\bcard bill was paid\b/i.test(text)
  );
}

/** A failed or cancelled payment whose money is back in the account. */
const GIVEN_BACK = /\breversal\b.{0,50}\bcredited\b|\breversed and credited\b|\bcredited\b.{0,40}\b(reversal|compensation)\b/i;

const PROMOTION = /\b(win|won|winner|claim|congrat\w*|lucky|pre-?approved|eligible|bonus|voucher|up ?to|T&C|kyc)\b/i;

const REFUND = /\b(has|have) been (reversed|refunded)\b|\b(transaction reversal|credit refund|reversal|refund) of\b|\bmerchant credit refund\b|\btransaction status:? (reversed|refunded)\b|\breversed and credited\b|\bcredited\b.{0,80}\bagainst your recent (debit|credit) card transaction\b/i;
const CREDIT = /\b(credited|deposited|added to your|received|has credit)\b/i;
const DEBIT = /\b(debited|deducted|spent|withdrawn|has a debit|purchase of|transaction type:? purchase|used for|(made|initiated) an? |processed your payment|paid|sent|transaction amount)\b/i;
/**
 * Card alerts with no such word. Each pattern stays inside one sentence, so a "Thank you for using your card"
 * above a refund doesn't turn it into a spend:
 *   Thank you for using your … Card ending 5678 for Rs 349.00 at …
 *   Your transaction of Rs.711.00 on … using … Card …          The transaction on your … Card ending 5678 for INR 226.80 … is Approved
 *   A transaction has been initiated on your Card.              transaction initiated via your … Card … is successful
 */
const SAME_SENTENCE = String.raw`(?:[^.]|\bno\.|\bRs\.|\.\d)`;
const CARD_USED = new RegExp(
  [
    String.raw`\busing (?:your )?${SAME_SENTENCE}{0,50}card\b${SAME_SENTENCE}{0,60}\b(?:for|of) (?:a transaction of )?(?:Rs|INR|₹)`,
    String.raw`\btransaction on your ${SAME_SENTENCE}{0,40}card\b${SAME_SENTENCE}{0,40} for (?:Rs|INR|₹)`,
    String.raw`\btransaction of (?:Rs|INR|₹)${SAME_SENTENCE}{0,120}\b(?:using|from your)\b`,
    String.raw`\btransaction initiated via your ${SAME_SENTENCE}{0,40}card\b`,
    String.raw`\btransaction has been initiated on your card\b`,
  ].join('|'),
  'i',
);

interface Movement {
  direction: Direction;
  refund: boolean;
  /** Where in the text it says so. */
  at: number;
}

/** Which way the money went. The first word decides: "debited from your account … and credited to VPA …". */
function movement(text: string): Movement | null {
  const debit = DEBIT.exec(text);
  const credit = CREDIT.exec(text);
  const refund = REFUND.exec(text);
  if (refund && (GIVEN_BACK.test(text) || !/\bdebited\b/i.test(text.slice(0, refund.index)))) return { direction: 'credit', refund: true, at: refund.index };
  const out = [debit, CARD_USED.exec(text)].flatMap((m) => (m ? [m.index] : []));
  const debitAt = out.length > 0 ? Math.min(...out) : null;
  if (debitAt !== null && (!credit || debitAt < credit.index)) return { direction: 'debit', refund: false, at: debitAt };
  return credit ? { direction: 'credit', refund: false, at: credit.index } : null;
}

/** Words that make the amount after them a balance or limit, never the payment: "Available Balance on 01-JAN-27 is INR 8,765.43". */
const NOT_THE_PAYMENT = /\b(bal(ance)?|avl|avail(able)?|limit|lmt|due|outstanding|min(imum)?)\b(?:[^\d.]|\d{1,2}[/-](?:[a-z]{3}|\d{1,2})[/-]\d{2,4}){0,45}$/i;

/** The amount nearest the movement, in paise. Null when it is foreign: what it cost in rupees isn't in the mail. */
function amountNear(text: string, at: number): number | null {
  let best: { currency: string; figure: string; distance: number } | null = null;
  for (const m of text.matchAll(MONEY)) {
    if (NOT_THE_PAYMENT.test(text.slice(Math.max(0, m.index - 60), m.index))) continue;
    const distance = Math.abs(m.index - at);
    if (!best || distance < best.distance) best = { currency: m[1]!, figure: m[2]!, distance };
  }
  if (!best || !/^(₹|Rs\.?|INR)$/i.test(best.currency)) return null;
  // "1,23" is a figure cut short; "2,00000.00" is how HDFC writes two lakh.
  if (/,\d{0,2}(\.|$)/.test(best.figure)) return null;
  return smsAmount(best.figure.startsWith('.') ? `0${best.figure}` : best.figure);
}

/** Digits after a name: "ending in XX1234", "no. XX421234", "(ending 5678)", "15XXXXXX1234", "**1234", "XX 1234". */
const DIGITS = String.raw`[\s(:.]{0,3}(?:no|number)?[\s:.]{0,3}(?:ending)?[\s:]{0,3}(?:with|in)?[\s:(]{0,3}(\d{0,6}[X*x]{1,20} ?\d{3,6}|\d{4})\b`;
const ACCOUNT = new RegExp(String.raw`(?:\ba\/c|\bacct|\baccount)\b${DIGITS}`, 'i');
const CARD = new RegExp(String.raw`\b(?:(credit|debit) ?|bob|bank |canara )card\b${DIGITS}`, 'i');

/**
 * The account or credit card the alert is about. A debit card's digits are not the account's, so they are
 * never returned as one (see smsTxn); `card` only says that the mail named a card.
 */
function accountOf(text: string, bank: string, subject: string): { last4?: string; kind?: AccountKind; card: boolean } {
  const card = CARD.exec(text);
  const account = ACCOUNT.exec(text);
  if (bank === 'American Express' && account) return { last4: account[1]!.slice(-4), kind: 'credit_card', card: true };
  const mentioned = `${subject} ${text}`;
  const named = card?.[1]?.toLowerCase();
  const isCredit = card !== null && (named ? named === 'credit' : /\bbobcard\b|\bcredit ?card\b/i.test(mentioned) && !/\bdebit ?card\b/i.test(mentioned));
  if (isCredit && (!account || card.index < account.index)) return { last4: lastFour(card[2]!), kind: 'credit_card', card: true };
  const last4 = account ? lastFour(account[1]!) : undefined;
  return { ...(last4 ? { last4 } : {}), card: card !== null };
}

function lastFour(masked: string): string | undefined {
  return /(\d{3,4})$/.exec(masked)?.[1];
}

const REFERENCE = new RegExp(
  String.raw`\b(?:(?:UPI|IMPS|NEFT|RTGS) )?(?:(?:transaction |payment )?ref(?:erence)?\.?|RRN|UTR|transaction (?:id|number)|(?:reversal of )?UPI transaction)` +
    String.raw`(?: ?(?:no|number|id)\b\.?)?(?: ?\((?:RRN|UTR)\))?(?: is)?[ :.#-]{1,4}([A-Z0-9]{8,22})\b`,
  'gi',
);

/** The bank's reference: eight characters or more with digits in it, so a word or a short counter never passes. */
function referenceOf(text: string): string | undefined {
  for (const m of text.matchAll(REFERENCE)) if ((m[1]!.match(/\d/g) ?? []).length >= 4) return m[1]!.toUpperCase();
  return /\bUPI:? ?(\d{12})\b/.exec(text)?.[1];
}

/** "UPI/P2A/700112345601/NAME", "UPI/700112345601/DR/Name/ICIC/…", "NEFT:UTIBN52027…/From:NAME", "ECOM PUR/SHOP/CITY". */
function detailOf(lines: string): { counterparty?: string; referenceNo?: string } {
  const shop = /\b(?:ECOM PUR|POS)\/([^/\n]{2,40})\//i.exec(lines)?.[1];
  if (shop) return { counterparty: payee(shop) };
  const raw = /\b(?:UPI|NEFT|IMPS|RTGS)[/:](?=[^\n]{0,40}\/)([^\n]{6,140})/.exec(lines)?.[0];
  if (!raw) return {};
  // The narration ends with its sentence; a UPI ID's own dots don't end one.
  const narration = raw.split(/\.(?=\s|$)|\s(?=-\s|for\b|not\b)/i)[0]!;
  const parts = narration.split(/[/:]/).map((p) => p.trim());
  const referenceNo = parts.find((p) => /^[A-Z0-9]{8,22}$/i.test(p) && /\d{6}/.test(p))?.toUpperCase();
  // The shared reader drops channel words, bank codes and UPI IDs; masked numbers and one-letter notes aren't names.
  const names = parts.slice(1).filter((p) => p && p.toUpperCase() !== 'FROM' && p.toUpperCase() !== referenceNo && !/^X{2,}/i.test(p));
  const name = parseNarration([parts[0], ...names].join('/')).counterparty;
  return { ...(name && name.length > 2 ? { counterparty: name } : {}), ...(referenceNo ? { referenceNo } : {}) };
}

/**
 * Form labels that hold the other side's name, and where the value ends when the mail has no line breaks.
 * A label is followed by a colon, or stands on a line of its own; the same word in a sentence isn't one.
 */
const LABEL = String.raw`(?:Merchant Name|Terminal Owner Name|From Merchant|Merchant|Sender Name|Sent by|Sender|Beneficiary(?: Name)?)`;
const LABEL_VALUE = String.raw`([A-Z0-9][^\n:()]{1,59}?)(?=\s*(?:\n|\(|$|Date\b|Amount\b|UMRN\b|UPI Ref|IMPS Ref|Terminal Id|Sender (?:Mobile|Bank)|View\b|Axis Bank\b))`;
const LABELLED = new RegExp(String.raw`\b${LABEL} ?:\s{0,3}${LABEL_VALUE}|(?:^|\n)${LABEL}[ \n]{1,3}${LABEL_VALUE}`);

function labelledName(lines: string): string | undefined {
  const m = LABELLED.exec(lines);
  const name = m?.[1] ?? m?.[2];
  return name && !/^(UPI|IMPS|NEFT|Date|Amount)\b/i.test(name) ? shopName(name) : undefined;
}

const STOP = String.raw`(?= on (?:\d|[A-Z][a-z]{2} \d)| via | using | through | from (?:your|the)\b| against | is (?:approved|successful)| has been| at \d| on [^.]{0,30}card\b| ref\b| DT:|,? with standing|, on |[.;,](?:\s|$)|$)`;
const NAME = String.raw`([A-Z0-9][^@\n]{1,59}?)`;
/** A lead that is not followed by a name: "towards your card", "at ATM", "to the account ending". */
const NOT_A_NAME = String.raw`(?!your\b|the\b|a\/c\b|account\b|acct\b|VPA\b|UPI\b|NEFT\b|IMPS\b|RTGS\b|inform\b|payee\b|on\b|a\b|NACH\b|ECS\b|ACH\b|credit card\b|\d{1,2}[:/-])`;
const SHOP_AFTER_CARD = new RegExp(String.raw`\bcard [X*x]*\d{4}: ${NAME}${STOP}`, 'i');
const DEBIT_LEADS = [String.raw`\bto payee `, String.raw`\bpaid to `, String.raw`\bpayment to `, String.raw`\bInfo: ?`, String.raw`\btowards `, String.raw`\bat `, String.raw`\btransfer(?:red)? to `, String.raw`\bspent on `, String.raw`\d{2} on (?=[^.]{2,60}\.)`, String.raw`\d on (?=[^.]{2,60} using )`];
const CREDIT_LEADS = [String.raw`\breceived from `, String.raw`\btransaction from `, String.raw`\bfrom `, String.raw`\bat `];
const leads = (list: string[]) => list.map((lead) => new RegExp(`${lead}${NOT_A_NAME}${NAME}${STOP}`, 'i'));
const PATTERNS = { debit: [SHOP_AFTER_CARD, ...leads(DEBIT_LEADS)], credit: leads(CREDIT_LEADS) };

/** The name in the sentence. Beside a UPI ID first: that is the person's or shop's own name, which an SMS rarely gives. */
function namedInSentence(text: string, direction: Direction): string | undefined {
  const beside =
    /[\w.*-]{2,60}@[\w.-]{2,30} ?\((?!UPI\b|Ref\b|IMPS\b)([A-Z0-9](?:[^()@]|\([^()]{1,10}\)){1,59})\)/i.exec(text)?.[1] ?? /[\w.*-]{2,60}@[\w.-]{2,30} ([A-Z][^()@]{1,59}?) on \d/i.exec(text)?.[1];
  if (beside) return shopName(beside);
  for (const pattern of PATTERNS[direction]) {
    const name = pattern.exec(text)?.[1];
    if (name && /[A-Z]{2}/i.test(name) && !name.includes(':')) return shopName(name);
  }
  return undefined;
}

/** Drops what a payment company puts before the shop: "PAYU*ZOMATO", "RAZ*SWIGGY", "UPI_CHAI POINT". */
function shopName(raw: string | undefined): string | undefined {
  const name = raw
    ?.replace(/^(?:[A-Z]{2,8}\*|UPI_)\s?(?=[A-Z0-9]{2})/i, '')
    .replace(/^(?:Mr|Mrs|Ms|Shri|Smt) /i, '')
    // A long number beside a name is a phone, account or order number.
    .replace(/\s*\d{6,}/g, '');
  return payee(name);
}

function upiId(text: string): string | undefined {
  const id = /(?<![\w.*-])([\w-][\w.-]{1,59}@[a-z][\w-]{1,29})(?![\w-]*\.[a-z])/i.exec(text)?.[1];
  return id && !/^x+@/i.test(id) ? id : undefined;
}

/** The day the mail gives for the payment, when it is one of the seven before it arrived; otherwise null. */
function dayOf(text: string, receivedAt: Date): string | null {
  const dates = String.raw`(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2})|\d{1,2}[ -]?[A-Z]{3}[ -]?(?:\d{4}|\d{2}))\b`;
  // The date after "on" or a "Date" label is the payment's; a mail can also name its own day or an original payment's.
  for (const lead of [String.raw`\bon `, String.raw`\bDate(?: & Time)? ?:? ?`, String.raw`\b(?<!dated )`]) {
    const day = smsDay(new RegExp(lead + dates, 'i').exec(text)?.[1]);
    if (!day) continue;
    const age = receivedAt.getTime() - Date.parse(`${day}T12:00:00+05:30`);
    return age >= -86_400_000 && age <= 7 * 86_400_000 ? day : null;
  }
  return null;
}
