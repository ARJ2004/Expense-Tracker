import type { MailSyncResult } from './sync';

/** Copy for the disclosure shown before Google's own consent page, in one place so the two stay in step. */
export const EMAIL_DISCLOSURE = {
  title: 'Read bank emails to add spends for you',
  points: [
    'Altus looks only for mail from banks’ own addresses, in the Gmail account you choose.',
    'Each email is read on this phone. Only the amount, date, merchant, bank and last 4 digits are sent to your ledger.',
    'A payment that also came by SMS or is in your statement shows once, not twice.',
    'The access is read only: Altus can’t send, change or delete mail.',
  ],
  never: 'Altus never sends the text of any email to its server, and never opens mail from anyone who isn’t a bank. You can disconnect it any time.',
} as const;

/** "Reading 60 of 340 bank emails" while a long sync runs. */
export function mailProgressLabel(p: { read: number; total: number }): string {
  return `Reading ${p.read.toLocaleString('en-IN')} of ${p.total.toLocaleString('en-IN')} bank emails`;
}

/** "Added 4 · 2 already in your ledger" after a sync, or what an empty one means. */
export function mailSummary(r: MailSyncResult): string {
  if (r.read === 0) return 'No new bank emails.';
  if (r.found === 0) return `Read ${r.read.toLocaleString('en-IN')} bank email${r.read === 1 ? '' : 's'}, no payments in ${r.read === 1 ? 'it' : 'them'}.`;
  const parts = [`Added ${r.created}`];
  const known = r.merged + r.skipped;
  if (known > 0) parts.push(`${known} already in your ledger`);
  if (r.rejected > 0) parts.push(`${r.rejected} skipped (date looked wrong)`);
  return parts.join(' · ');
}

/** Debug builds: how much of the bank mail was payments, to spot a wording the reader misses. */
export function mailCoverageLabel(r: Pick<MailSyncResult, 'read' | 'found'>): string {
  return `${r.read} bank emails · ${r.found} payments`;
}
