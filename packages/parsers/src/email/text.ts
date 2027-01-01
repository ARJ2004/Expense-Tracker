/**
 * Email → the one passage that states the transaction. Pure string work with no DOM, because it
 * runs on the phone (Hermes) as well as in Node. Nothing here logs or keeps the text.
 */

/** Alerts are a few KB; anything past this is a newsletter and isn't worth the phone's time. */
const MAX_LENGTH = 200_000;
/** Longest passage kept after the amount: room for payee and reference lines, not for a footer. */
const MAX_PASSAGE = 600;

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ndash: '-', mdash: '-', rupee: '₹' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
}

/** Elements whose content is never shown. */
const HIDDEN = new Set(['style', 'script', 'head', 'title']);
/** Tags that start a new line. */
const BLOCKS = new Set(['br', '/p', '/div', '/tr', '/table', '/li', '/h1', '/h2', '/h3', '/h4', '/h5', '/h6']);

/**
 * Visible text of an HTML email, one line per block. One pass from tag to tag rather than regular
 * expressions over the whole mail, which take minutes on a page of unclosed tags.
 */
export function htmlToText(html: string): string {
  const source = html.slice(0, MAX_LENGTH);
  const lower = source.toLowerCase();
  const out: string[] = [];
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      out.push(source.slice(at));
      break;
    }
    out.push(source.slice(at, open));
    const comment = source.startsWith('<!--', open);
    const close = source.indexOf(comment ? '-->' : '>', open);
    // Nothing closes it, so nothing after it can be told from markup.
    if (close < 0) break;
    at = close + (comment ? 3 : 1);
    const name = comment ? '' : (/^[/]?[a-z0-9]+/.exec(lower.slice(open + 1, open + 12))?.[0] ?? '');
    out.push(BLOCKS.has(name) ? '\n' : ' ');
    if (HIDDEN.has(name)) {
      const end = lower.indexOf(`</${name}`, at);
      if (end < 0) break;
      at = end;
    }
  }
  return tidy(decodeEntities(out.join('')));
}

/** Plain-text emails: drops the *bold* marks mail apps add and invisible characters. */
export function plainToText(text: string): string {
  // Only marks around a span: a merchant such as "PAYU*ZOMATO" keeps its asterisk.
  return tidy(text.slice(0, MAX_LENGTH).replace(/(^|[\s(])\*([^*\n]{1,200})\*(?=$|[\s).,:;])/gm, '$1$2'));
}

function tidy(text: string): string {
  return text
    .replace(/[\u034f\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const AMOUNT = /(?:\bRs\.?|\bINR|₹)\s*[\d,]*\d/i;

/** Where the alert ends: help lines, safety advice, sign-offs and limits every bank adds below it. */
const FOOTER =
  /\b(if (this|you|the)\b|in case (you|of)\b|not you\b|not done by you|did(n't| not) (authori[sz]e|do|make|initiate)|(never|do not|don't) (share|disclose)|please (do not|note|call|contact|visit)|(warm |best )?regards\b|sincerely\b|thank you for banking|this is (a|an) (auto|system|computer)|disclaimer\b|for (any|more|further) |to (know more|report|block|dispute)|call (us|on)\b|click\b|download\b|terms (and|&) conditions|(the )?(available|avl\.?) (credit )?(limit|lmt|balance|bal)\b|©)/i;

/**
 * The passage with the transaction: from the greeting (or the line that holds the first amount) to
 * the footer. Without the cut a footer's "never share your OTP" makes the whole mail look like an
 * OTP message, and its links make a credit look like a promotion. Null when no amount is named.
 */
export function alertPassage(text: string): string | null {
  const amount = AMOUNT.exec(text);
  if (!amount) return null;
  const before = text.slice(0, amount.index);
  const greeting = before.toLowerCase().lastIndexOf('dear ');
  const start = greeting >= 0 ? greeting : before.lastIndexOf('\n') + 1;
  const amountEnd = amount.index + amount[0].length;
  const rest = text.slice(amountEnd, amountEnd + MAX_PASSAGE);
  const footer = FOOTER.exec(rest);
  return text.slice(start, amountEnd + (footer ? footer.index : rest.length)).replace(/\s+/g, ' ').trim();
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)';

/** "Jan 01, 2027" and "01 Jan, 2027" → "01 Jan 2027", the order the shared date reader knows. */
export function dayFirstDates(text: string): string {
  return text
    .replace(new RegExp(String.raw`\b(${MONTH})[a-z]{0,6} (\d{1,2}),? (\d{4})\b`, 'gi'), '$2 $1 $3')
    .replace(new RegExp(String.raw`\b(\d{1,2}) (${MONTH})[a-z]{0,6},? (\d{4})\b`, 'gi'), '$1 $2 $3');
}
