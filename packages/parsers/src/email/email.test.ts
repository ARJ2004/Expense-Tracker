import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BANK_HEADERS } from '../sms/sender';
import { alertPassage, BANK_EMAIL_DOMAINS, bankOfSender, emailMessageKey, htmlToText, isAuthenticated, parseBankEmail, plainToText, senderDomain } from './index';

interface EmailCase {
  name: string;
  from: string;
  subject: string;
  html?: string;
  text?: string;
  receivedAt: string;
  authenticationResults: string;
  expected: Record<string, unknown> | null;
}

const { cases } = JSON.parse(readFileSync(join(__dirname, '../../fixtures/email/messages.json'), 'utf8')) as { cases: EmailCase[] };
const parse = (c: EmailCase) => parseBankEmail({ ...c, receivedAt: new Date(c.receivedAt) });

describe('bank email fixtures', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const txn = parse(c);
    if (c.expected === null) {
      expect(txn).toBeNull();
      return;
    }
    expect(txn).not.toBeNull();
    expect({ ...txn!, occurredAt: txn!.occurredAt.toISOString() }).toMatchObject({ source: 'email', ...c.expected });
  });

  it('never keeps the message text, and never sends a debit card number as an account', () => {
    for (const c of cases) {
      const txn = parse(c);
      if (!txn) continue;
      expect(txn.rawText).toBeUndefined();
      expect(txn.narration).toMatch(/^[A-Z ]{1,24}$/);
      if (/debit card/i.test(c.html ?? '')) expect(txn.accountHint?.last4).toBeUndefined();
    }
  });

  it('carry no personal phone numbers or full account numbers', () => {
    for (const c of cases) {
      const body = `${c.html ?? ''}${c.text ?? ''}`;
      expect({ name: c.name, phone: /(?<!\d)(?:91)?[6-9]\d{9}(?!\d)/.test(body) }).toEqual({ name: c.name, phone: false });
      expect({ name: c.name, longNumber: /\d{13,}/.test(body) }).toEqual({ name: c.name, longNumber: false });
    }
  });
});

describe('who sent it', () => {
  it('reads the address, never the name beside it', () => {
    expect(senderDomain('HDFC Bank <alerts@hdfcbank.bank.in>')).toBe('hdfcbank.bank.in');
    expect(senderDomain('alerts@AXIS.bank.in')).toBe('axis.bank.in');
    expect(senderDomain('"alerts@axis.bank.in" <x@example.com>')).toBe('example.com');
    expect(senderDomain('alerts@axis.bank.in, x@example.com')).toBeNull();
    expect(senderDomain('Mom')).toBeNull();
  });

  it('takes a bank’s subdomains and no look-alikes', () => {
    expect(bankOfSender('a@mail.icici.bank.in')).toBe('ICICI Bank');
    for (const from of ['a@nothdfcbank.com', 'a@hdfcbank.com.example.org', 'a@hdfcbank-alerts.com', 'a@bank.in']) expect(bankOfSender(from)).toBeNull();
  });

  it('uses the same bank names as SMS, so both reach one account', () => {
    const smsNames = new Set(Object.values(BANK_HEADERS));
    for (const name of Object.values(BANK_EMAIL_DOMAINS)) expect(smsNames).toContain(name);
  });

  it('trusts only Gmail’s own DMARC pass', () => {
    expect(isAuthenticated('mx.google.com; spf=pass; dmarc=pass (p=REJECT) header.from=axis.bank.in')).toBe(true);
    for (const results of [
      undefined,
      '',
      'mx.google.com; spf=pass smtp.mailfrom=x@example.com',
      'mx.example.com; dmarc=pass header.from=axis.bank.in',
      // Text the sender controls, placed where a careless reader would find it.
      'mx.google.com; spf=pass (domain of x; dmarc=pass y) smtp.mailfrom=x@example.com; dmarc=fail',
      'mx.google.com; spf=pass (domain of (x); dmarc=pass (y) z) smtp.mailfrom=x@example.com; dmarc=fail',
      'mx.google.com; spf=pass smtp.mailfrom="x; dmarc=pass "@example.com; dmarc=none',
      'mx.google.com; spf=pass (domain of x; dmarc=pass y',
    ]) {
      expect(isAuthenticated(results)).toBe(false);
    }
  });
});

describe('finding the alert', () => {
  it('drops markup, styles and hidden characters', () => {
    expect(htmlToText('<style>p{}</style><p>Rs.5&nbsp;paid &amp; done\u200b</p><div>Next</div>')).toBe('Rs.5 paid & done\nNext');
    expect(plainToText('*Rs. 5.00* paid to PAYU*ZOMATO today')).toBe('Rs. 5.00 paid to PAYU*ZOMATO today');
  });

  it('stops at the footer', () => {
    expect(alertPassage('Bank\nDear Customer,\nRs.5 debited from A/c XX1234.\nNever share your OTP.')).toBe('Dear Customer, Rs.5 debited from A/c XX1234.');
    expect(alertPassage('Your monthly newsletter')).toBeNull();
  });

  it('stays quick on a huge or hostile mail', () => {
    const started = Date.now();
    for (const html of ['<'.repeat(200_000), '<style>'.repeat(30_000), '<!--'.repeat(50_000), `<p>Rs.5 ${'a '.repeat(90_000)}</p>`]) {
      parse({ ...cases[0]!, html });
    }
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe('message key', () => {
  it('depends on the Message-ID alone', () => {
    const key = emailMessageKey('<abc@hdfcbank.bank.in>');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(emailMessageKey(' <abc@hdfcbank.bank.in> ')).toBe(key);
    expect(emailMessageKey('<abd@hdfcbank.bank.in>')).not.toBe(key);
  });
});
