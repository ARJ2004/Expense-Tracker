/**
 * Who sent an email, and whether it really came from a bank. Anyone can write a bank's name as the
 * sender, so a mail is read only when its address is on a bank's own domain and Gmail confirmed
 * that the domain sent it (DMARC). Everything else is ignored: unlike SMS there is no "Is this
 * your bank?" question, because a mailbox is full of companies that aren't.
 */

/**
 * Bank domains by name, so an email and an SMS from one bank land in one account: these names
 * match BANK_HEADERS in ../sms/sender. A subdomain counts as its parent ("alerts.hdfcbank.bank.in").
 */
export const BANK_EMAIL_DOMAINS: Readonly<Record<string, string>> = {
  'hdfcbank.bank.in': 'HDFC Bank',
  'hdfc.bank.in': 'HDFC Bank',
  'hdfcbank.net': 'HDFC Bank',
  'hdfcbank.com': 'HDFC Bank',
  'icici.bank.in': 'ICICI Bank',
  'icicibank.com': 'ICICI Bank',
  'axis.bank.in': 'Axis Bank',
  'axisbank.com': 'Axis Bank',
  'sbi.bank.in': 'SBI',
  'sbi.co.in': 'SBI',
  'sbicard.com': 'SBI',
  'kotak.bank.in': 'Kotak Mahindra Bank',
  'kotak.com': 'Kotak Mahindra Bank',
  'idfcfirst.bank.in': 'IDFC FIRST Bank',
  'idfcfirstbank.com': 'IDFC FIRST Bank',
};

const ADDRESS = /^[a-z0-9._%+-]{1,64}@((?:[a-z0-9-]{1,63}\.){1,6}[a-z]{2,24})$/;

/** The domain of a From header, or null unless it holds exactly one plain address. */
export function senderDomain(from: string): string | null {
  // The name part is the sender's own text: "alerts@axis.bank.in <someone@else.com>" is else.com.
  const angled = /<([^<>]{3,320})>\s*$/.exec(from);
  const address = (angled ? angled[1]! : from).trim().toLowerCase();
  return ADDRESS.exec(address)?.[1] ?? null;
}

/** The bank whose domain sent this, or null. */
export function bankOfSender(from: string): string | null {
  const domain = senderDomain(from);
  if (!domain) return null;
  for (const [known, bank] of Object.entries(BANK_EMAIL_DOMAINS)) {
    if (domain === known || domain.endsWith(`.${known}`)) return bank;
  }
  return null;
}

/**
 * True when Gmail found that the From domain really sent the mail. Pass the FIRST
 * Authentication-Results header: Gmail adds its own on top, and any below it came with the mail.
 */
export function isAuthenticated(authenticationResults: string | undefined): boolean {
  // Gmail's header is a few hundred characters; one this long isn't its own.
  if (!authenticationResults || authenticationResults.length > 4_000) return false;
  // Quoted strings and (comments) can carry text the sender chose, such as "dmarc=pass": take them
  // out, nested ones too, and trust nothing whose quotes or brackets don't add up.
  let plain = authenticationResults.replace(/"[^"]*"/g, '');
  for (let before = ''; before !== plain; ) {
    before = plain;
    plain = plain.replace(/\([^()]*\)/g, '');
  }
  if (/["()\\]/.test(plain)) return false;
  const [server, ...results] = plain.split(';').map((part) => part.trim().toLowerCase());
  return server === 'mx.google.com' && results.some((r) => /^dmarc=pass(\s|$)/.test(r));
}
