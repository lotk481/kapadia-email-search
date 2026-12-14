import { buildKql, isSpecificQuery, isStrongMatch, matchText, parseMatterQuery, vagueQueryMessage } from "@/lib/matterQuery";
import { dedupeMessages, peopleBlob } from "@/lib/messages";
import type { MailMessage, Person, SearchOutcome } from "@/lib/types";

const GRAPH_ORIGIN = "https://graph.microsoft.com";
const BLOCKED_PATH =
  /\/(sendmail|send|reply|replyall|forward|move|copy|createforward|createreply)(\/|\?|$)/i;

export const SEARCH_SELECT = [
  "id",
  "conversationId",
  "internetMessageId",
  "subject",
  "from",
  "toRecipients",
  "ccRecipients",
  "receivedDateTime",
  "sentDateTime",
  "createdDateTime",
  "isDraft",
  "hasAttachments",
  "bodyPreview",
  "webLink",
].join(",");

export const BODY_SELECT = `${SEARCH_SELECT},body`;

const SEARCH_TOP = 25;
const MATTER_TOP = 40;
const MAX_PAGES = 2;
const MAX_THREADS = 12;
const CACHE_TTL_MS = 10 * 60 * 1000;

type CacheEntry = { at: number; outcome: SearchOutcome };

const cache = new Map<string, CacheEntry>();

export function clearSearchCache(): void {
  cache.clear();
}

export class GraphError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "GraphError";
    this.status = status;
    this.code = code;
  }
}

export function assertGraphReadUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Blocked a malformed Microsoft Graph URL.");
  }
  if (parsed.origin !== GRAPH_ORIGIN) {
    throw new Error("Blocked a request that was not aimed at Microsoft Graph.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Blocked a non-HTTPS Graph URL.");
  }
  if (BLOCKED_PATH.test(parsed.pathname)) {
    throw new Error(
      "Blocked a Graph path that would send, reply, forward, or move mail.",
    );
  }
  return parsed;
}

type GraphList<T> = { value?: T[]; "@odata.nextLink"?: string };

type GraphRecipient = {
  emailAddress?: { name?: string; address?: string };
};

type GraphAttachment = {
  id?: string;
  name?: string;
  contentType?: string;
  size?: number;
};

type GraphMessage = {
  id?: string;
  internetMessageId?: string;
  conversationId?: string;
  subject?: string;
  from?: GraphRecipient;
  toRecipients?: GraphRecipient[];
  ccRecipients?: GraphRecipient[];
  receivedDateTime?: string;
  sentDateTime?: string;
  createdDateTime?: string;
  isDraft?: boolean;
  hasAttachments?: boolean;
  bodyPreview?: string;
  webLink?: string;
  body?: { contentType?: string; content?: string };
  attachments?: GraphAttachment[];
};

function person(value: GraphRecipient | undefined): Person {
  const name = value?.emailAddress?.name?.trim() || "";
  const address = value?.emailAddress?.address?.trim() || "";
  return { name: name || address || "Unknown", address };
}

export function toMailMessage(raw: GraphMessage, mailbox: string): MailMessage | null {
  if (!raw.id) return null;
  const contentType = raw.body?.contentType?.toLowerCase() === "text" ? "text" : "html";
  const attachments = (raw.attachments || [])
    .filter((item) => item.name || item.id)
    .map((item, index) => ({
      id: item.id || `attachment-${index}`,
      name: item.name || "attachment",
      contentType: item.contentType || "application/octet-stream",
      size: item.size || 0,
    }));
  const body = raw.body?.content || "";
  return {
    id: raw.id,
    internetMessageId: raw.internetMessageId,
    conversationId: raw.conversationId || raw.id,
    mailbox,
    mailboxes: [mailbox],
    subject: raw.subject?.trim() || "(No subject)",
    from: person(raw.from),
    to: (raw.toRecipients || []).map((item) => person(item)),
    cc: (raw.ccRecipients || []).map((item) => person(item)),
    receivedDateTime:
      raw.receivedDateTime ||
      raw.sentDateTime ||
      raw.createdDateTime ||
      new Date(0).toISOString(),
    sentDateTime: raw.sentDateTime,
    isDraft: !!raw.isDraft,
    hasAttachments: !!raw.hasAttachments || attachments.length > 0,
    attachments,
    bodyPreview: raw.bodyPreview?.trim() || "",
    webLink: raw.webLink?.trim() || undefined,
    bodyContentType: contentType,
    body,
    bodyLoaded: body.length > 0,
  };
}

function messageText(message: MailMessage) {
  return matchText({
    subject: message.subject,
    bodyPreview: message.bodyPreview,
    body: message.body,
    attachmentNames: message.attachments.map((item) => item.name),
    people: peopleBlob(message),
  });
}

export function selectMatterMessages(
  messages: MailMessage[],
  rawQuery: string,
): MailMessage[] {
  const query = parseMatterQuery(rawQuery);
  const unique = dedupeMessages(messages);
  const strong = new Set<string>();
  for (const message of unique) {
    if (isStrongMatch(messageText(message), query)) {
      strong.add(message.conversationId);
    }
  }
  return unique.filter((message) => strong.has(message.conversationId));
}

function graphSearchExpression(kql: string): string {
  return `"${kql.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function searchUrl(mailbox: string, kql: string, drafts: boolean, top: number): string {
  const params = new URLSearchParams({
    $search: graphSearchExpression(kql),
    $select: SEARCH_SELECT,
    $top: String(top),
  });
  const folder = drafts ? "/mailFolders/drafts/messages" : "/messages";
  return `${GRAPH_ORIGIN}/v1.0/users/${encodeURIComponent(mailbox)}${folder}?${params.toString()}`;
}

function conversationUrl(mailbox: string, conversationId: string, withBody: boolean): string {
  const params = new URLSearchParams({
    $filter: `conversationId eq '${conversationId.replace(/'/g, "''")}'`,
    $select: withBody ? BODY_SELECT : SEARCH_SELECT,
    $top: "50",
  });
  return `${GRAPH_ORIGIN}/v1.0/users/${encodeURIComponent(mailbox)}/messages?${params.toString()}`;
}

function attachmentUrl(mailbox: string, messageId: string): string {
  const params = new URLSearchParams({
    $select: "id,name,contentType,size",
  });
  return `${GRAPH_ORIGIN}/v1.0/users/${encodeURIComponent(mailbox)}/messages/${encodeURIComponent(messageId)}/attachments?${params.toString()}`;
}

async function graphGet<T>(
  url: string,
  token: string,
  fetchImpl: typeof fetch,
  preferHtml = false,
): Promise<T> {
  assertGraphReadUrl(url);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ConsistencyLevel: "eventual",
  };
  if (preferHtml) headers.Prefer = 'outlook.body-content-type="html"';
  const response = await fetchImpl(url, { method: "GET", headers, cache: "no-store" });
  if (!response.ok) {
    let code: string | undefined;
    let detail = "";
    try {
      const body = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      code = body.error?.code;
      const message = body.error?.message || "";
      if (message && !/bearer|secret|token/i.test(message)) detail = message.slice(0, 180);
    } catch {
      detail = "";
    }
    const suffix = [code, detail].filter(Boolean).join(": ");
    throw new GraphError(
      suffix
        ? `Microsoft Graph returned ${response.status} (${suffix}).`
        : `Microsoft Graph returned ${response.status}.`,
      response.status,
      code,
    );
  }
  return (await response.json()) as T;
}

async function collectPages(
  url: string,
  token: string,
  fetchImpl: typeof fetch,
  pages: number,
  preferHtml = false,
): Promise<{ items: GraphMessage[]; truncated: boolean }> {
  const items: GraphMessage[] = [];
  let next: string | undefined = url;
  let page = 0;
  while (next && page < pages) {
    const payload: GraphList<GraphMessage> = await graphGet<GraphList<GraphMessage>>(
      next,
      token,
      fetchImpl,
      preferHtml,
    );
    items.push(...(payload.value || []));
    next = payload["@odata.nextLink"];
    page += 1;
  }
  return { items, truncated: Boolean(next) };
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function cacheKey(query: string, mailboxes: string[]): string {
  return `${query.trim().toLowerCase()}|${mailboxes
    .map((box) => box.toLowerCase())
    .sort()
    .join(",")}`;
}

export async function searchMatterMail(options: {
  token: string;
  query: string;
  mailboxes: string[];
  fetchImpl?: typeof fetch;
  onPartial?: (messages: MailMessage[]) => void;
}): Promise<SearchOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const parsed = parseMatterQuery(options.query);
  const kql = buildKql(parsed);
  if (!kql || !isSpecificQuery(parsed)) {
    return { messages: [], truncated: false, warning: vagueQueryMessage() };
  }

  const key = cacheKey(options.query, options.mailboxes);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    options.onPartial?.(cached.outcome.messages);
    return cached.outcome;
  }

  const top = parsed.matterNumbers.length > 0 ? MATTER_TOP : SEARCH_TOP;
  const pages = parsed.matterNumbers.length > 0 ? MAX_PAGES : 1;
  const warnings: string[] = [];
  let truncated = false;

  const folderResults = await Promise.all(
    options.mailboxes.flatMap((mailbox) =>
      [false, true].map(async (drafts) => {
        try {
          const page = await collectPages(
            searchUrl(mailbox, kql, drafts, top),
            options.token,
            fetchImpl,
            pages,
          );
          if (page.truncated) truncated = true;
          return page.items
            .map((item) => toMailMessage(item, mailbox))
            .filter((item): item is MailMessage => item !== null);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Search failed.";
          warnings.push(`${mailbox}: ${message}`);
          return [] as MailMessage[];
        }
      }),
    ),
  );

  const hits = selectMatterMessages(folderResults.flat(), options.query);
  options.onPartial?.(hits);

  const newestFirst = [...hits].sort(
    (left, right) =>
      Date.parse(right.receivedDateTime) - Date.parse(left.receivedDateTime),
  );
  const threadKeys: { conversationId: string; mailbox: string }[] = [];
  const seenConversations = new Set<string>();
  for (const hit of newestFirst) {
    if (seenConversations.has(hit.conversationId)) continue;
    if (seenConversations.size >= MAX_THREADS) {
      truncated = true;
      continue;
    }
    seenConversations.add(hit.conversationId);
    const boxes = hit.mailboxes.length > 0 ? hit.mailboxes : [hit.mailbox];
    for (const mailbox of boxes) {
      threadKeys.push({ conversationId: hit.conversationId, mailbox });
    }
  }

  const expansions = await mapPool(threadKeys, 6, async (thread) => {
    try {
      const page = await collectPages(
        conversationUrl(thread.mailbox, thread.conversationId, false),
        options.token,
        fetchImpl,
        1,
      );
      return page.items
        .map((item) => toMailMessage(item, thread.mailbox))
        .filter((item): item is MailMessage => item !== null);
    } catch {
      return hits.filter(
        (item) =>
          item.mailbox.toLowerCase() === thread.mailbox.toLowerCase() &&
          item.conversationId === thread.conversationId,
      );
    }
  });

  const merged = selectMatterMessages([...hits, ...expansions.flat()], options.query);
  options.onPartial?.(merged);

  const outcome: SearchOutcome = {
    messages: merged,
    truncated,
    warning: warnings.length > 0 ? warnings.join(" ") : undefined,
  };
  if (!outcome.warning) cache.set(key, { at: Date.now(), outcome });
  return outcome;
}

export async function hydrateConversation(options: {
  token: string;
  messages: MailMessage[];
  fetchImpl?: typeof fetch;
}): Promise<MailMessage[]> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const groups = new Map<string, { mailbox: string; conversationId: string }>();
  for (const message of options.messages) {
    groups.set(`${message.mailbox.toLowerCase()}|${message.conversationId}`, {
      mailbox: message.mailbox,
      conversationId: message.conversationId,
    });
  }
  const loaded = await mapPool([...groups.values()], 4, async (group) => {
    try {
      const page = await collectPages(
        conversationUrl(group.mailbox, group.conversationId, true),
        options.token,
        fetchImpl,
        1,
        true,
      );
      return page.items
        .map((item) => toMailMessage(item, group.mailbox))
        .filter((item): item is MailMessage => item !== null);
    } catch {
      return options.messages.filter(
        (item) =>
          item.mailbox.toLowerCase() === group.mailbox.toLowerCase() &&
          item.conversationId === group.conversationId,
      );
    }
  });
  const withBodies = dedupeMessages(loaded.flat());
  const needingAttachments = withBodies.filter(
    (item) => item.hasAttachments && item.attachments.length === 0,
  );
  await mapPool(needingAttachments, 4, async (message) => {
    try {
      const payload = await graphGet<GraphList<GraphAttachment>>(
        attachmentUrl(message.mailbox, message.id),
        options.token,
        fetchImpl,
      );
      message.attachments = (payload.value || [])
        .filter((item) => item.name || item.id)
        .map((item, index) => ({
          id: item.id || `attachment-${index}`,
          name: item.name || "attachment",
          contentType: item.contentType || "application/octet-stream",
          size: item.size || 0,
        }));
      message.hasAttachments = message.attachments.length > 0 || message.hasAttachments;
    } catch {
      message.attachments = message.attachments || [];
    }
  });
  return withBodies;
}

export function mergeHydrated(
  current: MailMessage[],
  hydrated: MailMessage[],
): MailMessage[] {
  const updates = new Map<string, MailMessage>();
  for (const message of hydrated) {
    updates.set(`${message.mailbox.toLowerCase()}:${message.id}`, message);
    if (message.internetMessageId) {
      updates.set(message.internetMessageId.toLowerCase(), message);
    }
  }
  return current.map((message) => {
    const match =
      updates.get(`${message.mailbox.toLowerCase()}:${message.id}`) ||
      (message.internetMessageId
        ? updates.get(message.internetMessageId.toLowerCase())
        : undefined);
    if (!match) return message;
    return {
      ...message,
      ...match,
      mailboxes: message.mailboxes,
    };
  });
}
