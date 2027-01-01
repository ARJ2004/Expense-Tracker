/**
 * Who sent an email, and whether it really came from a bank. Anyone can write a bank's name as the
 * sender, so a mail is read only when its address is on a bank's own domain and Gmail confirmed
 * that the domain sent it. Everything else is ignored: unlike SMS there is no "Is this your bank?"
 * question, because a mailbox is full of companies that aren't.
 */

/**
 * Bank domains by name. Most banks have two: the old one, and the .bank.in one that RBI had banks move to
 * in 2025 and that only a licensed bank can register. A bank that also sends SMS has the same name here
 * as in BANK_HEADERS (../sms/sender), so both land in one account. A subdomain counts as its parent
 * ("alerts.sbi.bank.in").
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
  'kotak811.bank.in': 'Kotak Mahindra Bank',
  'kotak.com': 'Kotak Mahindra Bank',
  'idfcfirst.bank.in': 'IDFC FIRST Bank',
  'idfcfirstbank.com': 'IDFC FIRST Bank',
  'svc.bank.in': 'SVC Bank',
  'svcbank.com': 'SVC Bank',
  'indusind.bank.in': 'IndusInd Bank',
  'indusind.com': 'IndusInd Bank',
  'yes.bank.in': 'Yes Bank',
  'yesbank.in': 'Yes Bank',
  'federal.bank.in': 'Federal Bank',
  'federalbank.co.in': 'Federal Bank',
  'bankofbaroda.bank.in': 'Bank of Baroda',
  'bankofbaroda.com': 'Bank of Baroda',
  'bankofbaroda.co.in': 'Bank of Baroda',
  'bobcard.in': 'Bank of Baroda',
  'pnb.bank.in': 'Punjab National Bank',
  'pnb.co.in': 'Punjab National Bank',
  'canarabank.bank.in': 'Canara Bank',
  'canarabank.com': 'Canara Bank',
  'unionbankofindia.bank.in': 'Union Bank of India',
  'unionbankofindia.com': 'Union Bank of India',
  'au.bank.in': 'AU Small Finance Bank',
  'aubank.in': 'AU Small Finance Bank',
  'rbl.bank.in': 'RBL Bank',
  'rblbank.com': 'RBL Bank',
  'dcb.bank.in': 'DCB Bank',
  'dcbbank.com': 'DCB Bank',
  'mahabank.co.in': 'Bank of Maharashtra',
  'hsbc.co.in': 'HSBC',
  'americanexpress.co.in': 'American Express',
};

const ADDRESS = /^[a-z0-9._%+-]{1,64}@((?:[a-z0-9-]{1,63}\.){1,6}[a-z]{2,24})$/;

/** The domain of a From header, or null unless it holds exactly one plain address. */
export function senderDomain(from: string): string | null {
  // The name part is the sender's own text: "alerts@axis.bank.in <someone@else.com>" is else.com.
  const angled = /<([^<>]{3,320})>\s*$/.exec(from);
  const address = (angled ? angled[1]! : from).trim().toLowerCase();
  return ADDRESS.exec(address)?.[1] ?? null;
}

/** The entry of BANK_EMAIL_DOMAINS that a domain is, or is under. */
function bankDomain(domain: string): string | null {
  return Object.keys(BANK_EMAIL_DOMAINS).find((known) => domain === known || domain.endsWith(`.${known}`)) ?? null;
}

/** The bank whose domain sent this, or null. */
export function bankOfSender(from: string): string | null {
  const domain = bankDomain(senderDomain(from) ?? '');
  return domain ? BANK_EMAIL_DOMAINS[domain]! : null;
}

/**
 * True when Gmail found that the bank in the From header really sent the mail: the domain's DMARC check
 * passed, or the domain publishes no DMARC policy and its own DKIM signature passed (the same proof,
 * one header earlier). Pass the FIRST Authentication-Results header: Gmail adds its own on top, and any
 * below it came with the mail.
 */
export function isAuthenticated(authenticationResults: string | undefined, from: string): boolean {
  const bank = bankDomain(senderDomain(from) ?? '');
  // Gmail's header is a few hundred characters; one this long isn't its own.
  if (!bank || !authenticationResults || authenticationResults.length > 4_000) return false;
  // Quoted strings and (comments) can carry text the sender chose, such as "dmarc=pass": take them
  // out, nested ones too, and trust nothing whose quotes or brackets don't add up.
  let plain = authenticationResults.replace(/"[^"]*"/g, '');
  for (let before = ''; before !== plain; ) {
    before = plain;
    plain = plain.replace(/\([^()]*\)/g, '');
  }
  if (/["()\\]/.test(plain)) return false;
  const [server, ...results] = plain.split(';').map((part) => part.trim().toLowerCase());
  if (server !== 'mx.google.com') return false;
  const dmarc = results.filter((r) => r.startsWith('dmarc='));
  if (dmarc.length > 0) return dmarc.every((r) => /^dmarc=pass(\s|$)/.test(r));
  return results.some((r) => {
    const signer = /^dkim=pass\s(?:.*\s)?header\.i=[^\s@]*@([a-z0-9.-]+)(?:\s|$)/.exec(r)?.[1];
    return signer !== undefined && bankDomain(signer) === bank;
  });
}
