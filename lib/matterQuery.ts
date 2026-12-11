import type { MatterQuery } from "@/lib/types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "our",
  "file",
  "matter",
  "email",
  "mail",
  "message",
  "messages",
  "from",
  "with",
  "this",
  "that",
  "please",
  "attached",
  "attachment",
  "attachments",
  "regarding",
  "about",
  "client",
  "property",
  "address",
  "street",
  "st",
  "avenue",
  "ave",
  "road",
  "rd",
  "drive",
  "dr",
  "lane",
  "ln",
  "court",
  "ct",
  "place",
  "pl",
  "boulevard",
  "blvd",
  "way",
  "terrace",
  "ter",
  "circle",
  "cir",
  "suite",
  "unit",
  "apt",
  "apartment",
  "new",
  "jersey",
  "nj",
  "closing",
  "contract",
  "title",
  "lease",
  "draft",
  "rider",
  "review",
  "thanks",
  "thank",
  "hello",
  "update",
  "question",
  "insurance",
  "mortgage",
  "refinance",
  "trust",
  "will",
  "re",
  "fw",
  "fwd",
  "number",
  "no",
  "esq",
  "attorney",
  "counsel",
  "law",
  "office",
  "offices",
  "kapadia",
  "subject",
  "inbox",
]);

const STREET_SUFFIX =
  "(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|place|pl|way|terrace|ter|circle|cir)";

const ADDRESS_WITH_SUFFIX = new RegExp(
  `\\b(\\d{1,6})\\s+([A-Za-z][A-Za-z0-9.'-]{2,})(?:\\s+[A-Za-z][A-Za-z0-9.'-]{2,})?\\s+${STREET_SUFFIX}\\b`,
  "gi",
);

const SHORT_ADDRESS = /\b(\d{1,3})\s+([A-Za-z][A-Za-z0-9.'-]{2,})\b/gi;

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " ")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, " ")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function wholeToken(haystack: string, token: string): boolean {
  if (!token) return false;
  return ` ${haystack} `.includes(` ${token} `);
}

function isYear(value: string): boolean {
  const year = Number(value);
  return year >= 1900 && year <= 2099;
}

function kqlWord(value: string): string {
  return value.replace(/[^a-z0-9]/gi, "");
}

export function parseMatterQuery(raw: string): MatterQuery {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  const addresses: MatterQuery["addresses"] = [];
  let masked = trimmed;
  ADDRESS_WITH_SUFFIX.lastIndex = 0;
  SHORT_ADDRESS.lastIndex = 0;

  const takeAddress = (match: RegExpMatchArray) => {
    const number = match[1];
    const street = (match[2] || "").replace(/[^A-Za-z0-9]/g, "");
    if (!number || street.length < 3 || STOPWORDS.has(street.toLowerCase())) return;
    addresses.push({ number, street: street.toLowerCase() });
    masked = masked.replace(match[0], " ");
  };

  for (const match of trimmed.matchAll(ADDRESS_WITH_SUFFIX)) takeAddress(match);
  for (const match of masked.matchAll(SHORT_ADDRESS)) takeAddress(match);

  const matterNumbers: string[] = [];
  const seenNumbers = new Set<string>();
  const explicit =
    /\b(?:matter|file|our file|no\.?|#)\s*[:#-]?\s*(\d{3,6})\b/gi;
  for (const match of trimmed.matchAll(explicit)) {
    const value = match[1];
    if (value && !seenNumbers.has(value)) {
      seenNumbers.add(value);
      matterNumbers.push(value);
    }
  }
  for (const match of masked.matchAll(/\b(\d{3,6})\b/g)) {
    const value = match[1];
    if (!value || seenNumbers.has(value) || isYear(value)) continue;
    seenNumbers.add(value);
    matterNumbers.push(value);
  }

  const withoutNumbers = masked
    .replace(/\b(?:matter|file|our file|no\.?|#)\s*[:#-]?\s*\d{3,6}\b/gi, " ")
    .replace(/\b\d{3,6}\b/g, " ");
  const terms: string[] = [];
  const seenTerms = new Set<string>();
  for (const token of normalizeText(withoutNumbers).split(" ")) {
    if (token.length < 4 || STOPWORDS.has(token) || seenTerms.has(token)) {
      continue;
    }
    const cleaned = kqlWord(token);
    if (cleaned.length < 4) continue;
    seenTerms.add(cleaned);
    terms.push(cleaned);
    if (terms.length >= 4) break;
  }

  return {
    raw: trimmed,
    matterNumbers,
    addresses,
    terms,
  };
}

export function isSpecificQuery(query: MatterQuery): boolean {
  if (query.matterNumbers.length > 0 || query.addresses.length > 0) return true;
  if (query.terms.length >= 2) return true;
  if (query.terms.length === 1 && query.terms[0].length >= 4) return true;
  return false;
}

export function vagueQueryMessage(): string {
  return "Add a matter number, client name, or street address. A general word such as “closing” matches too widely to search.";
}

function quotePhrase(words: string[]): string {
  return `"${words.map(kqlWord).filter(Boolean).join(" ")}"`;
}

export function buildKql(query: MatterQuery): string | null {
  if (!isSpecificQuery(query)) return null;
  const parts: string[] = [];

  if (query.matterNumbers.length > 0) {
    const clauses = query.matterNumbers.map(
      (number) => `(subject:${number} OR body:${number})`,
    );
    parts.push(clauses.join(" AND "));
    return parts.join(" AND ");
  }

  for (const address of query.addresses) {
    parts.push(quotePhrase([address.number, address.street]));
  }

  if (query.terms.length >= 2) {
    parts.push(quotePhrase(query.terms));
  } else if (query.terms.length === 1) {
    const term = query.terms[0];
    if (term.length >= 8) {
      parts.push(`(subject:${term} OR body:${term})`);
    } else {
      parts.push(
        `(subject:${term} OR from:${term} OR to:${term} OR cc:${term} OR participants:${term})`,
      );
    }
  }

  return parts.length > 0 ? parts.join(" AND ") : null;
}

export type MatchText = {
  subject: string;
  content: string;
  people: string;
};

export function matchText(parts: {
  subject?: string;
  bodyPreview?: string;
  body?: string;
  attachmentNames?: string[];
  people?: string;
}): MatchText {
  const subject = normalizeText(stripHtml(parts.subject || ""));
  const content = normalizeText(
    stripHtml(
      [
        parts.subject || "",
        parts.bodyPreview || "",
        parts.body || "",
        (parts.attachmentNames || []).join(" "),
      ].join(" "),
    ),
  );
  const people = normalizeText(parts.people || "");
  return { subject, content, people };
}

export function isStrongMatch(text: MatchText, query: MatterQuery): boolean {
  if (!isSpecificQuery(query)) return false;

  if (query.matterNumbers.length > 0) {
    return query.matterNumbers.every((number) =>
      wholeToken(text.content, number),
    );
  }

  if (query.addresses.length > 0) {
    const addressOk = query.addresses.every(
      (address) =>
        wholeToken(text.content, address.number) &&
        wholeToken(text.content, address.street),
    );
    if (!addressOk) return false;
    if (query.terms.length === 0) return true;
    return query.terms.every((term) => wholeToken(text.content, term));
  }

  if (query.terms.length >= 2) {
    const all = query.terms.every(
      (term) => wholeToken(text.content, term) || wholeToken(text.people, term),
    );
    const anchored = query.terms.some(
      (term) => wholeToken(text.subject, term) || wholeToken(text.people, term),
    );
    return all && anchored;
  }

  const term = query.terms[0];
  if (!term) return false;
  if (term.length >= 8) {
    return (
      wholeToken(text.subject, term) ||
      wholeToken(text.people, term) ||
      wholeToken(text.content, term)
    );
  }
  return wholeToken(text.subject, term) || wholeToken(text.people, term);
}
