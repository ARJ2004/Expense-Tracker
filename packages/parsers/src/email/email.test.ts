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

interface Wording {
  name: string;
  from: string;
  subject: string;
  text: string;
  expected: { amountPaise: number; direction: string; last4?: string; kind?: string; counterparty?: string; referenceNo?: string; narration?: string; day?: string } | null;
}

const { cases: wordings } = JSON.parse(readFileSync(join(__dirname, '../../fixtures/email/wordings.json'), 'utf8')) as { cases: Wording[] };
const ARRIVED = new Date('2027-01-01T04:45:30Z');
const passes = (from: string) => `mx.google.com; spf=pass; dmarc=pass (p=REJECT) header.from=${senderDomain(from)}`;
const readWording = (w: Wording, text = w.text) => parseBankEmail({ from: w.from, subject: w.subject, text, receivedAt: ARRIVED, authenticationResults: passes(w.from) });

describe('alert wordings by bank', () => {
  it.each(wordings.map((w) => [w.name, w] as const))('%s', (_name, w) => {
    const txn = readWording(w);
    if (w.expected === null) {
      expect(txn).toBeNull();
      return;
    }
    expect(txn).not.toBeNull();
    const { last4, kind, day, ...fields } = w.expected;
    expect(txn).toMatchObject({ source: 'email', ...fields });
    expect({ last4: txn!.accountHint?.last4, kind: txn!.accountHint?.kind }).toEqual({ last4, kind });
    if (day) expect(new Date(txn!.occurredAt.getTime() + 330 * 60_000).toISOString().slice(0, 10)).toBe(day);
  });

  it('reads the same from HTML, with each line in its own block', () => {
    for (const w of wordings) {
      const html = `<html><body>${w.text.split('\n').map((line) => `<div>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('')}</body></html>`;
      const txn = parseBankEmail({ from: w.from, subject: w.subject, html, receivedAt: ARRIVED, authenticationResults: passes(w.from) });
      expect({ name: w.name, txn }).toEqual({ name: w.name, txn: readWording(w) });
    }
  });

  it('never takes a balance or limit for the payment when the payment’s own amount is missing', () => {
    for (const w of wordings) {
      if (!w.expected) continue;
      const words = w.text.split(' ');
      words.forEach((_word, i) => {
        const txn = readWording(w, words.filter((_w, j) => j !== i).join(' '));
        // The notice above this alert names ₹500; with the alert's own amount gone it is all that's left.
        if (txn && w.name !== 'hdfc: a policy date above the alert') expect({ name: w.name, without: words[i], paise: txn.amountPaise }).toEqual({ name: w.name, without: words[i], paise: w.expected!.amountPaise });
      });
    }
  });

  it('carries no personal details', () => {
    for (const w of wordings) {
      expect({ name: w.name, phone: /(?<!\d)(?:91)?[6-9]\d{9}(?!\d)/.test(w.text.replace(/\b7001\d{8}\b/g, '')) }).toEqual({ name: w.name, phone: false });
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
    const emailOnly = ['RBL Bank', 'DCB Bank', 'Bank of Maharashtra', 'HSBC', 'American Express'];
    const smsNames = new Set([...Object.values(BANK_HEADERS), ...emailOnly]);
    for (const name of Object.values(BANK_EMAIL_DOMAINS)) expect(smsNames).toContain(name);
  });

  const axis = 'Axis Bank <alerts@axis.bank.in>';

  it('takes the bank’s own DKIM signature when its domain has no DMARC policy', () => {
    expect(isAuthenticated('mx.google.com; dkim=pass header.i=@axis.bank.in header.s=s1 header.b=abc; spf=pass smtp.mailfrom=x@mailer.example', axis)).toBe(true);
    expect(isAuthenticated('mx.google.com; dkim=pass header.i=@mail.axis.bank.in header.s=s1', axis)).toBe(true);
    for (const results of [
      // Signed by someone else, by another bank, by a look-alike, or not validly.
      'mx.google.com; dkim=pass header.i=@example.com header.s=s1',
      'mx.google.com; dkim=pass header.i=@hdfcbank.bank.in header.s=s1',
      'mx.google.com; dkim=pass header.i=@notaxis.bank.in header.s=s1',
      'mx.google.com; dkim=pass header.i=@axis.bank.in.example.com header.s=s1',
      'mx.google.com; dkim=fail header.i=@axis.bank.in header.s=s1',
      // DMARC was checked and failed: the signature doesn't overrule it.
      'mx.google.com; dkim=pass header.i=@axis.bank.in header.s=s1; dmarc=fail header.from=axis.bank.in',
    ]) {
      expect(isAuthenticated(results, axis)).toBe(false);
    }
    expect(isAuthenticated('mx.google.com; dmarc=pass header.from=example.com', 'a@example.com')).toBe(false);
  });

  it('trusts only Gmail’s own result', () => {
    expect(isAuthenticated('mx.google.com; spf=pass; dmarc=pass (p=REJECT) header.from=axis.bank.in', axis)).toBe(true);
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
      expect(isAuthenticated(results, axis)).toBe(false);
    }
  });
});

describe('finding the alert', () => {
  it('drops markup, styles and hidden characters', () => {
    expect(htmlToText('<style>p{}</style><p>Rs.5&nbsp;paid &amp; done\u200b</p><div>Next</div>')).toBe('Rs.5 paid & done\nNext');
    expect(plainToText('*Rs. 5.00* paid to PAYU*ZOMATO today')).toBe('Rs. 5.00 paid to PAYU*ZOMATO today');
  });

  it('stops at the footer', () => {
    expect(alertPassage('Bank\nDear Customer,\nRs.5 debited from A/c XX1234.\nNever share your OTP.')).toBe('Dear Customer,\nRs.5 debited from A/c XX1234.');
    expect(alertPassage('Your monthly newsletter')).toBeNull();
  });

  it('stays quick on a huge or hostile mail', () => {
    const started = Date.now();
    for (const html of ['<'.repeat(200_000), '<style>'.repeat(30_000), '<!--'.repeat(50_000), 'Dear '.repeat(40_000), 'Dear Rs.5 '.repeat(20_000), `<p>Rs.5 ${'a '.repeat(90_000)}</p>`]) {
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
