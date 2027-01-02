import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { GmailMessage } from '../src/features/email/gmail';
import type { MailSyncDeps } from '../src/features/email/sync';

const { Buffer } = require('buffer') as { Buffer: { from(data: string | number[], encoding?: string): { toString(encoding: string): string } } };

const T0 = Date.parse('2027-01-01T04:45:30Z');
const ADDRESS = 'someone@example.com';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/[=]+$/, '');
const alert = (n: number) => `Dear Customer, Rs.${100 + n}.00 has been debited from account **1234 to VPA teashop@ybl TEA SHOP on 01-01-27. Your UPI transaction reference number is 7001000${String(n).padStart(5, '0')}.`;

/** A mailbox as the Gmail API serves it, newest first, and an API that records what it was sent. */
interface Mail {
  id: string;
  at: number;
  from?: string;
  subject?: string;
  body: string;
}
let mailbox: Mail[] = [];
/** Access tokens Gmail accepts. */
let goodTokens = new Set(['test-access-token']);
/** Ids Gmail fails on, once each. */
let failOnce = new Set<string>();
/** Sources the API lists: one from before email capture doesn't know "email". */
let sources = ['sms'];
const posts: { items: Record<string, unknown>[] }[] = [];
const gmailCalls: string[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

(globalThis as { fetch: unknown }).fetch = jest.fn(async (input: Request | string, init?: { headers?: Record<string, string> }) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.hostname === 'gmail.googleapis.com') {
    gmailCalls.push(url.pathname);
    if (!goodTokens.has((init?.headers?.Authorization ?? '').replace('Bearer ', ''))) return json({ error: { code: 401 } }, 401);
    const id = url.pathname.split('/messages/')[1];
    if (!id) {
      const after = Number((url.searchParams.get('q') ?? '').match(/after:(-?\d+)/)?.[1]) * 1000;
      const messages = [...mailbox].sort((a, b) => b.at - a.at).filter((m) => m.at >= after);
      return json(messages.length > 0 ? { messages: messages.map((m) => ({ id: m.id })) } : {});
    }
    if (failOnce.delete(id)) return json({ error: { code: 503 } }, 503);
    const mail = mailbox.find((m) => m.id === id);
    if (!mail) return json({ error: { code: 404 } }, 404);
    return json({
      id,
      internalDate: String(mail.at),
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass (p=REJECT) header.from=hdfcbank.bank.in' },
          { name: 'From', value: mail.from ?? 'HDFC Bank InstaAlerts <alerts@hdfcbank.bank.in>' },
          { name: 'Subject', value: mail.subject ?? 'You have done a UPI txn. Check details!' },
          { name: 'Message-ID', value: `<${id}@hdfcbank.bank.in>` },
        ],
        parts: [
          { mimeType: 'text/plain', filename: 'terms.txt', body: { data: b64('An attached file, not the mail') } },
          { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', filename: '', body: { data: b64(`<p>${mail.body}</p>`) } }] },
        ],
      },
    });
  }
  if (url.pathname === '/v1/ingest/batch') {
    const body = (await (input as Request).json()) as { items: Record<string, unknown>[] };
    posts.push(body);
    return json({ created: body.items.length, merged: 0, skipped: 0, rejected: 0 });
  }
  if (url.pathname === '/v1/ingest/sources') return json({ items: sources.map((kind) => ({ kind, transactions: 7, lastAt: null })) });
  return json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404);
});

// Loaded after the fake fetch is in place: the API client keeps the fetch it finds when it is created.
const { bankMailQuery, decodeBase64Url, listBankMail, readMail, TokenRefused } = require('../src/features/email/gmail') as typeof import('../src/features/email/gmail');
const { MAIL_PAGE, OVERLAP_MS, syncMail, toCapturedEmail } = require('../src/features/email/sync') as typeof import('../src/features/email/sync');
const { mailSummary } = require('../src/features/email/labels') as typeof import('../src/features/email/labels');

const mockSetLiveCapture = jest.fn();
const mockOpenAccessSettings = jest.fn();
const mockHasAccess = jest.fn(() => false);
jest.mock('../src/native/NativeMailAlerts', () => ({
  __esModule: true,
  default: {
    isDeclared: () => true,
    hasAccess: () => mockHasAccess(),
    openAccessSettings: () => mockOpenAccessSettings(),
    setLiveCapture: (...args: unknown[]) => mockSetLiveCapture(...args),
  },
}));

const google = GoogleSignin as unknown as Record<'configure' | 'signIn' | 'signInSilently' | 'getTokens' | 'clearCachedAccessToken' | 'revokeAccess', jest.Mock>;
const account = (email = ADDRESS, scopes = [SCOPE]) => ({ type: 'success', data: { user: { email }, scopes } });

beforeEach(() => {
  mailbox = [];
  goodTokens = new Set(['test-access-token']);
  failOnce = new Set();
  posts.length = 0;
  gmailCalls.length = 0;
  for (const mock of Object.values(google)) mock.mockClear();
  google.signIn.mockResolvedValue(account());
  google.signInSilently.mockResolvedValue(account());
  google.getTokens.mockResolvedValue({ idToken: '', accessToken: 'test-access-token' });
  mockHasAccess.mockReturnValue(false);
});

describe('reading Gmail', () => {
  it('asks only for mail from banks’ own domains', () => {
    const query = bankMailQuery(T0);
    expect(query).toContain('from:(hdfcbank.bank.in OR ');
    expect(query).toContain(' OR svc.bank.in OR ');
    expect(query).toMatch(new RegExp(`\\) after:${T0 / 1000}$`));
  });

  it('decodes a body as UTF-8 and survives one that is not', () => {
    for (const text of ['Rs.5 to Café', '₹ 1,200 · यूपीआई · 😀', 'a', 'ab', 'abc', '₹'.repeat(5_000)]) expect(decodeBase64Url(b64(text))).toBe(text);
    expect(decodeBase64Url(Buffer.from([0x52, 0x73, 0xa0, 0x35]).toString('base64'))).toBe('Rs\ufffd5');
    expect(decodeBase64Url('')).toBe('');
  });

  it('lists oldest first, page by page', async () => {
    const fetchMock = globalThis.fetch as unknown as jest.Mock;
    fetchMock.mockImplementationOnce(async () => json({ messages: [{ id: 'd' }, { id: 'c' }], nextPageToken: 'p 2' }));
    fetchMock.mockImplementationOnce(async (url: string) => {
      expect(new URL(url).searchParams.get('pageToken')).toBe('p 2');
      return json({ messages: [{ id: 'b' }, { id: 'a' }] });
    });
    expect(await listBankMail('test-access-token', T0)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('takes the mail’s own text, not an attached file, and says when a mail has gone', async () => {
    mailbox = [{ id: 'm1', at: T0, body: alert(1) }];
    const mail = await readMail('test-access-token', 'm1');
    expect(mail).toMatchObject({ messageId: '<m1@hdfcbank.bank.in>', html: `<p>${alert(1)}</p>`, receivedAt: new Date(T0) });
    expect(mail).not.toHaveProperty('text');
    expect(await readMail('test-access-token', 'gone')).toBeNull();
    await expect(readMail('old-token', 'm1')).rejects.toBeInstanceOf(TokenRefused);
  });

  it('sends parsed fields and a fingerprint, never the subject or the text', async () => {
    mailbox = [{ id: 'm1', at: T0, body: alert(1) }];
    const item = toCapturedEmail((await readMail('test-access-token', 'm1'))!);
    expect(item).toEqual({
      source: 'email',
      messageKey: expect.stringMatching(/^[0-9a-f]{64}$/),
      amountPaise: 10_100,
      direction: 'debit',
      occurredAt: '2027-01-01T04:45:30.000Z',
      timePrecision: 'minute',
      bank: 'HDFC Bank',
      last4: '1234',
      counterparty: 'TEA Shop',
      referenceNo: '700100000001',
      narration: 'UPI',
    });
  });
});

describe('syncMail', () => {
  function fake(count: number, opts: { failSend?: number } = {}) {
    const mails = new Map(Array.from({ length: count }, (_, n) => [`m${n}`, { id: `m${n}`, messageId: `<m${n}>`, from: 'alerts@hdfcbank.bank.in', subject: '', text: alert(n), receivedAt: new Date(T0 - 100_000 + n), authenticationResults: 'mx.google.com; dmarc=pass' } satisfies GmailMessage]));
    let watermark: number | null = null;
    let recent: string[] = [];
    let sends = 0;
    const sent: number[] = [];
    const deps: MailSyncDeps = {
      list: jest.fn(async (since) => [...mails.values()].filter((m) => m.receivedAt.getTime() >= since).map((m) => m.id)),
      read: jest.fn(async (id) => mails.get(id) ?? null),
      send: jest.fn(async (items) => {
        if (++sends === opts.failSend) throw new Error('offline');
        sent.push(items.length);
        return { created: items.length, merged: 0, skipped: 0, rejected: 0 };
      }),
      watermark: () => watermark,
      recentIds: () => recent,
      setHandled: (ms, ids) => {
        watermark = ms;
        recent = [...recent, ...ids];
      },
      active: () => true,
      now: () => T0,
    };
    return { deps, mails, sent, watermark: () => watermark };
  }

  it('reads the last 90 days first, then only what is new', async () => {
    const f = fake(MAIL_PAGE + 5);
    expect(await syncMail(f.deps)).toMatchObject({ read: MAIL_PAGE + 5, found: MAIL_PAGE + 5, created: MAIL_PAGE + 5 });
    expect(f.deps.list).toHaveBeenCalledWith(T0 - 90 * 86_400_000);
    expect(f.sent).toEqual([MAIL_PAGE, 5]);

    (f.deps.read as jest.Mock).mockClear();
    expect(await syncMail(f.deps)).toMatchObject({ read: 0, found: 0 });
    expect(f.deps.list).toHaveBeenLastCalledWith(f.watermark()! - OVERLAP_MS);
    // The overlap is listed again, but not downloaded again.
    expect(f.deps.read).not.toHaveBeenCalled();
  });

  it('carries on at the page that failed', async () => {
    const f = fake(MAIL_PAGE * 2, { failSend: 2 });
    await expect(syncMail(f.deps)).rejects.toThrow('offline');
    expect(f.watermark()).toBe(f.mails.get(`m${MAIL_PAGE - 1}`)!.receivedAt.getTime());
    expect(await syncMail(f.deps)).toMatchObject({ read: MAIL_PAGE, created: MAIL_PAGE });
  });

  it('stops before sending once it is turned off', async () => {
    const f = fake(3);
    let on = true;
    f.deps.active = () => on;
    f.deps.read = async (id) => {
      on = false;
      return f.mails.get(id) ?? null;
    };
    expect(await syncMail(f.deps)).toMatchObject({ created: 0 });
    expect(f.deps.send).not.toHaveBeenCalled();
    expect(f.watermark()).toBeNull();
  });

  it('does not start from 1970 when every first mail had been deleted', async () => {
    const f = fake(2);
    f.deps.read = async () => null;
    await syncMail(f.deps);
    expect(f.watermark()).toBeNull();
  });
});

describe('a connected mailbox', () => {
  const { useEmailCapture } = require('../src/features/email') as typeof import('../src/features/email');
  const { runEmailSync, runFreshEmailSync } = require('../src/features/email/run') as typeof import('../src/features/email/run');
  const { onBankMail } = require('../src/features/email/task') as typeof import('../src/features/email/task');
  const { connectGmail } = require('../src/features/email/google') as typeof import('../src/features/email/google');
  const { secureStore } = require('../src/lib') as typeof import('../src/lib');
  const recent = () => Date.now() - 60_000;

  beforeEach(() => {
    useEmailCapture.getState().reset();
    mockSetLiveCapture.mockClear();
    useEmailCapture.getState().connect(ADDRESS);
  });

  it('wakes the listener only while connected', () => {
    expect(mockSetLiveCapture).toHaveBeenLastCalledWith(true, [expect.any(String)]);
    const pattern = new RegExp((mockSetLiveCapture.mock.lastCall as [boolean, string[]])[1][0]!, 'i');
    for (const name of ['HDFC Bank InstaAlerts', 'ICICI Bank', 'YES BANK', 'onlinesbicard', 'American Express', 'alerts@svc.bank.in']) expect(name).toMatch(pattern);
    for (const name of ['Mom', 'GitHub', 'Swiggy']) expect(name).not.toMatch(pattern);
    useEmailCapture.getState().reset();
    expect(mockSetLiveCapture).toHaveBeenLastCalledWith(false, [expect.any(String)]);
  });

  it('keeps its place when the server is too old to take email', async () => {
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    await expect(runEmailSync()).rejects.toMatchObject({ code: 'EMAIL_NOT_SUPPORTED', message: expect.stringContaining('1 payment read so far') });
    expect(posts).toHaveLength(0);
    expect(useEmailCapture.getState().watermarkMs).toBeNull();
    sources = ['sms', 'email'];
    expect(await runEmailSync()).toMatchObject({ created: 1 });
  });

  it('asks Google for the connected mailbox by name, not the Altus account', async () => {
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    expect(await runEmailSync()).toMatchObject({ read: 1, created: 1 });
    expect(google.configure).toHaveBeenLastCalledWith(expect.objectContaining({ accountName: ADDRESS, scopes: [SCOPE] }));
    expect(posts).toHaveLength(1);
    expect(JSON.stringify(posts)).not.toContain('Dear Customer');
    expect(useEmailCapture.getState().lastSyncMs).not.toBeNull();
  });

  it('never reads another mailbox, and asks to connect again instead', async () => {
    google.signInSilently.mockResolvedValue(account('other@example.com'));
    await expect(runEmailSync()).rejects.toMatchObject({ code: 'GMAIL_RECONNECT' });
    expect(gmailCalls).toHaveLength(0);
    expect(useEmailCapture.getState()).toMatchObject({ needsReconnect: true, address: ADDRESS });
    // Connecting the same mailbox again clears it and keeps the place.
    useEmailCapture.getState().setHandled(T0, ['m1']);
    useEmailCapture.getState().connect(ADDRESS);
    expect(useEmailCapture.getState()).toMatchObject({ needsReconnect: false, watermarkMs: T0 });
    useEmailCapture.getState().connect('other@example.com');
    expect(useEmailCapture.getState()).toMatchObject({ address: 'other@example.com', watermarkMs: null, recentIds: [] });
  });

  it('swaps an expired token once, and gives up when the new one is refused too', async () => {
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    google.getTokens.mockResolvedValueOnce({ idToken: '', accessToken: 'expired' });
    expect(await runEmailSync()).toMatchObject({ created: 1 });
    expect(google.clearCachedAccessToken).toHaveBeenCalledWith('expired');
    expect(useEmailCapture.getState().needsReconnect).toBe(false);

    goodTokens = new Set();
    await expect(runEmailSync()).rejects.toMatchObject({ code: 'GMAIL_RECONNECT' });
    expect(useEmailCapture.getState().needsReconnect).toBe(true);
  });

  it('keeps the connection through a network failure', async () => {
    google.getTokens.mockRejectedValueOnce(Object.assign(new Error('x'), { code: '7' }));
    await expect(runEmailSync()).rejects.toMatchObject({ code: 'AUTH_GOOGLE_NETWORK' });
    expect(useEmailCapture.getState().needsReconnect).toBe(false);
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    failOnce = new Set(['m1']);
    await expect(runEmailSync()).rejects.toMatchObject({ code: 'GMAIL_FAILED' });
    expect(useEmailCapture.getState().watermarkMs).toBeNull();
    expect(await runEmailSync()).toMatchObject({ created: 1 });
  });

  it('looks again for mail that arrived while a sync was running', async () => {
    const first = runEmailSync();
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    const fresh = runFreshEmailSync();
    await first;
    await fresh;
    expect(posts).toHaveLength(1);
  });

  it('syncs when the listener wakes it, only for someone signed in', async () => {
    mailbox = [{ id: 'm1', at: recent(), body: alert(1) }];
    await secureStore.clearRefreshToken();
    await onBankMail();
    expect(gmailCalls).toHaveLength(0);
    await secureStore.setRefreshToken('r');
    await onBankMail();
    expect(posts).toHaveLength(1);
    useEmailCapture.getState().setNeedsReconnect(true);
    gmailCalls.length = 0;
    await onBankMail();
    expect(gmailCalls).toHaveLength(0);
    await secureStore.clearRefreshToken();
  });

  it('starts off for another person signing in on this phone', () => {
    useEmailCapture.getState().claim('user-a');
    useEmailCapture.getState().connect(ADDRESS);
    useEmailCapture.getState().claim('user-a');
    expect(useEmailCapture.getState().address).toBe(ADDRESS);
    useEmailCapture.getState().claim('user-b');
    expect(useEmailCapture.getState().address).toBeNull();
  });

  it('refuses a sign-in that left the mail permission unticked', async () => {
    google.signIn.mockResolvedValue(account(ADDRESS, ['email']));
    await expect(connectGmail()).rejects.toMatchObject({ code: 'GMAIL_SCOPE' });
    google.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    expect(await connectGmail()).toBeNull();
  });
});

describe('Data sources', () => {
  const { useEmailCapture } = require('../src/features/email') as typeof import('../src/features/email');
  const { DataSourcesScreen } = require('../src/features/sms') as typeof import('../src/features/sms');
  const { Platform } = require('react-native') as typeof import('react-native');
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');
  const { NavigationContainer } = require('@react-navigation/native') as typeof import('@react-navigation/native');
  const { ThemeProvider } = require('../src/theme') as typeof import('../src/theme');
  const os = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'android';
    useEmailCapture.getState().reset();
  });
  afterEach(() => {
    Platform.OS = os;
  });

  const open = () =>
    render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
          <ThemeProvider>
            <NavigationContainer>
              <DataSourcesScreen navigation={{ goBack: jest.fn() } as never} route={{ key: 'sources', name: 'DataSources', params: undefined } as never} />
            </NavigationContainer>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>,
    );

  it('explains first, connects, reads the mailbox, and disconnects', async () => {
    mailbox = [{ id: 'm1', at: Date.now() - 60_000, body: alert(1) }];
    await open();
    expect(google.signIn).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Connect Gmail'));
    expect(screen.getByText(/never opens mail from anyone who isn’t a bank/)).toBeTruthy();
    expect(google.signIn).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Choose a Gmail account'));
    await waitFor(() => expect(screen.getByText('Reading bank emails')).toBeTruthy());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(useEmailCapture.getState().address).toBe(ADDRESS);

    await fireEvent.press(screen.getByText('Allow notification access'));
    expect(mockOpenAccessSettings).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Disconnect Gmail'));
    await waitFor(() => expect(google.revokeAccess).toHaveBeenCalledTimes(1));
    expect(useEmailCapture.getState().address).toBeNull();
    expect(screen.getByText('Connect Gmail')).toBeTruthy();
  });

  it('says so when Google wants the person again', async () => {
    useEmailCapture.getState().connect(ADDRESS);
    useEmailCapture.getState().setNeedsReconnect(true);
    await open();
    expect(screen.getByText('Connect Gmail again')).toBeTruthy();
    await fireEvent.press(screen.getByText('Connect again'));
    await waitFor(() => expect(useEmailCapture.getState().needsReconnect).toBe(false));
  });
});

describe('labels', () => {
  const r = { read: 0, found: 0, created: 0, merged: 0, skipped: 0, rejected: 0 };
  it('say what a sync did', () => {
    expect(mailSummary(r)).toBe('No new bank emails.');
    expect(mailSummary({ ...r, read: 1 })).toBe('Read 1 bank email, no payments in it.');
    expect(mailSummary({ ...r, read: 9, found: 6, created: 3, merged: 2, skipped: 1 })).toBe('Added 3 · 3 already in your ledger');
  });
});
