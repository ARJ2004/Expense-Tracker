/* eslint-disable no-bitwise -- base64 and UTF-8 are bit formats (the end of this file) */
import { BANK_EMAIL_DOMAINS, type BankEmail } from '@et/parsers';
import { ApiError } from '../../lib';

/**
 * The two Gmail calls email capture needs: which mails came from a bank, and one of those mails.
 * Called from the phone straight to Google; no mail ever goes through Altus's server.
 */
const MESSAGES = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const TIMEOUT_MS = 20_000;
const LIST_PAGE = 500;
/** 20 pages of 500: far more bank mail than 90 days holds, and a stop if Gmail's paging ever loops. */
const MAX_LIST_PAGES = 20;

export interface GmailMessage extends BankEmail {
  id: string;
  /** The Message-ID header, or Gmail's own id for the rare mail without one. */
  messageId: string;
}

/** Gmail refused the access token. */
export class TokenRefused extends Error {}

/** Mail from banks' own domains since `sinceMs`. Everything else stays unlisted and unread. */
export function bankMailQuery(sinceMs: number): string {
  return `from:(${Object.keys(BANK_EMAIL_DOMAINS).join(' OR ')}) after:${Math.floor(sinceMs / 1000)}`;
}

async function get<T>(url: string, token: string): Promise<T | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: abort.signal });
    body = await response.json().catch(() => null);
  } catch {
    throw new ApiError('GMAIL_NETWORK', "Can't reach Gmail. Check your connection.");
  } finally {
    clearTimeout(timer);
  }
  if (response.ok) return body as T;
  // Deleted between the list and the read.
  if (response.status === 404) return null;
  if (response.status === 401) throw new TokenRefused();
  const reason = errorReason(body);
  if (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED') {
    throw new ApiError('GMAIL_API_OFF', __DEV__ ? 'Turn on the Gmail API in the Google Cloud project Altus signs in with.' : "Reading Gmail isn't available in this version of the app.");
  }
  // The access was given without the mail permission, or taken away: the same fix as a refused token.
  if (reason === 'insufficientPermissions' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') throw new TokenRefused();
  throw new ApiError('GMAIL_FAILED', 'Gmail is busy right now. Altus will try again later.');
}

function errorReason(body: unknown): string | undefined {
  const error = (body as { error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] } } | null)?.error;
  return error?.details?.find((d) => d.reason)?.reason ?? error?.errors?.[0]?.reason;
}

/** Ids of bank mail since `sinceMs`, oldest first. */
export async function listBankMail(token: string, sinceMs: number): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const query = [`q=${encodeURIComponent(bankMailQuery(sinceMs))}`, `maxResults=${LIST_PAGE}`, 'fields=messages/id,nextPageToken', ...(pageToken ? [`pageToken=${encodeURIComponent(pageToken)}`] : [])];
    const result = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(`${MESSAGES}?${query.join('&')}`, token);
    ids.push(...(result?.messages ?? []).map((m) => m.id));
    pageToken = result?.nextPageToken;
    if (!pageToken) break;
  }
  // Gmail lists newest first.
  return ids.reverse();
}

interface Part {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: Part[];
}

/** One mail as the parser takes it, or null if it has gone. Attachments are not downloaded. */
export async function readMail(token: string, id: string): Promise<GmailMessage | null> {
  const raw = await get<{ id: string; internalDate?: string; payload?: Part }>(`${MESSAGES}/${encodeURIComponent(id)}?format=full&fields=id,internalDate,payload`, token);
  const receivedMs = Number(raw?.internalDate);
  if (!raw?.payload || !Number.isFinite(receivedMs)) return null;
  const payload = raw.payload;
  const header = (name: string) => payload.headers?.find((h) => h.name.toLowerCase() === name)?.value;
  const html = bodyOf(payload, 'text/html');
  const text = bodyOf(payload, 'text/plain');
  return {
    id,
    messageId: header('message-id') ?? id,
    from: header('from') ?? '',
    subject: header('subject') ?? '',
    receivedAt: new Date(receivedMs),
    // Gmail lists headers top first, and its own result is the topmost one.
    authenticationResults: header('authentication-results'),
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
  };
}

/** The first part of this type that is the mail itself, not an attached file. */
function bodyOf(part: Part, mimeType: string): string | undefined {
  if (part.mimeType === mimeType && !part.filename && part.body?.data) return decodeBase64Url(part.body.data);
  for (const child of part.parts ?? []) {
    const found = bodyOf(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUES = new Map([...ALPHABET].map((c, i) => [c.charCodeAt(0), i] as const));
VALUES.set('+'.charCodeAt(0), 62).set('/'.charCodeAt(0), 63);

/** Gmail's base64url body → text (UTF-8). Hermes has no Buffer, and not every version has TextDecoder. */
export function decodeBase64Url(data: string): string {
  const bytes: number[] = [];
  let bits = 0;
  let held = 0;
  for (let i = 0; i < data.length; i++) {
    const value = VALUES.get(data.charCodeAt(i));
    if (value === undefined) continue;
    held = ((held << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((held >> bits) & 0xff);
    }
  }
  return utf8(bytes);
}

function utf8(bytes: readonly number[]): string {
  const out: string[] = [];
  let chunk: number[] = [];
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i]!;
    const length = first < 0x80 ? 1 : first >= 0xc2 && first < 0xe0 ? 2 : first >= 0xe0 && first < 0xf0 ? 3 : first >= 0xf0 && first < 0xf5 ? 4 : 0;
    const rest = length > 1 ? bytes.slice(i + 1, i + length) : [];
    const valid = length === 1 || (length > 1 && rest.length === length - 1 && rest.every((b) => (b & 0xc0) === 0x80));
    // A byte that isn't UTF-8 (a mail in an older encoding): mark it and read on.
    const code = valid ? rest.reduce((sum, b) => (sum << 6) | (b & 0x3f), length === 1 ? first : first & (0xff >> (length + 1))) : 0xfffd;
    chunk.push(code > 0x10ffff ? 0xfffd : code);
    i += valid ? length : 1;
    if (chunk.length === 4_096) {
      out.push(String.fromCodePoint(...chunk));
      chunk = [];
    }
  }
  out.push(String.fromCodePoint(...chunk));
  return out.join('');
}
