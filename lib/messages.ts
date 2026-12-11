import {
  cleanSubject,
  dateKeyET,
  dayLabel,
  directionOf,
  sortMessages,
  timestamp,
} from "@/lib/format";
import { normalizeText, stripHtml, wholeToken } from "@/lib/matterQuery";
import type {
  DayGroup,
  MailMessage,
  ResultFilters,
  ThreadGroup,
} from "@/lib/types";

export function dedupeMessages(messages: MailMessage[]): MailMessage[] {
  const byKey = new Map<string, MailMessage>();
  for (const message of messages) {
    const key =
      message.internetMessageId?.toLowerCase() ||
      `${message.mailbox.toLowerCase()}:${message.id}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...message,
        mailboxes:
          message.mailboxes.length > 0 ? [...message.mailboxes] : [message.mailbox],
      });
      continue;
    }
    const mailboxes = [...existing.mailboxes];
    for (const box of message.mailboxes.length > 0 ? message.mailboxes : [message.mailbox]) {
      if (!mailboxes.some((item) => item.toLowerCase() === box.toLowerCase())) {
        mailboxes.push(box);
      }
    }
    const attachments =
      existing.attachments.length >= message.attachments.length
        ? existing.attachments
        : message.attachments;
    byKey.set(key, {
      ...existing,
      mailboxes,
      attachments,
      hasAttachments: existing.hasAttachments || message.hasAttachments,
      body: existing.bodyLoaded ? existing.body : message.body,
      bodyLoaded: existing.bodyLoaded || message.bodyLoaded,
      bodyContentType: existing.bodyLoaded
        ? existing.bodyContentType
        : message.bodyContentType,
    });
  }
  return [...byKey.values()];
}

export function peopleBlob(message: MailMessage): string {
  return [message.from, ...message.to, ...message.cc]
    .map((person) => `${person.name} ${person.address}`)
    .join(" ");
}

export function messageContent(message: MailMessage): string {
  return normalizeText(
    stripHtml(
      [
        message.subject,
        message.bodyPreview,
        message.bodyLoaded ? message.body : "",
        message.attachments.map((item) => item.name).join(" "),
        peopleBlob(message),
      ].join(" "),
    ),
  );
}

export function passesTextFilter(message: MailMessage, text: string): boolean {
  const tokens = normalizeText(text)
    .split(" ")
    .filter((token) => token.length >= 2);
  if (tokens.length === 0) return true;
  const haystack = messageContent(message);
  return tokens.every((token) => wholeToken(haystack, token));
}

export function applyFilters(
  messages: MailMessage[],
  filters: ResultFilters,
  selectedMailboxes: string[],
  firmMailboxes: string[],
): MailMessage[] {
  const boxes = new Set(selectedMailboxes.map((box) => box.toLowerCase()));
  const directions = new Set(filters.directions);
  return messages.filter((message) => {
    const owned = (
      message.mailboxes.length > 0 ? message.mailboxes : [message.mailbox]
    ).some((box) => boxes.has(box.toLowerCase()));
    if (!owned) return false;
    if (!directions.has(directionOf(message, firmMailboxes))) return false;
    if (filters.attachmentsOnly && !message.hasAttachments) return false;
    const key = dateKeyET(message.receivedDateTime);
    if (filters.dateFrom && key < filters.dateFrom) return false;
    if (filters.dateTo && key > filters.dateTo) return false;
    return passesTextFilter(message, filters.text);
  });
}

function preferredMailboxes(mailboxes: string[], firmMailboxes: string[]): string[] {
  const rank = (box: string) => {
    const index = firmMailboxes.findIndex(
      (item) => item.toLowerCase() === box.toLowerCase(),
    );
    return index === -1 ? firmMailboxes.length : index;
  };
  return [...mailboxes].sort((left, right) => rank(left) - rank(right) || left.localeCompare(right));
}

export function groupThreads(
  messages: MailMessage[],
  order: "newest" | "oldest",
  firmMailboxes: string[],
): ThreadGroup[] {
  const unique = dedupeMessages(messages);
  const buckets = new Map<string, MailMessage[]>();
  for (const message of unique) {
    const key = message.conversationId || message.id;
    const list = buckets.get(key);
    if (list) list.push(message);
    else buckets.set(key, [message]);
  }
  const threads = [...buckets.entries()].map(([conversationId, items]) => {
    const newest = sortMessages(items, "newest");
    const oldest = sortMessages(items, "oldest");
    const latest = newest[0];
    const earliest = oldest[0];
    const people = new Map<string, MailMessage["from"]>();
    for (const item of items) {
      for (const person of [item.from, ...item.to, ...item.cc]) {
        const key = (person.address || person.name).toLowerCase();
        if (key && !people.has(key)) people.set(key, person);
      }
    }
    const participants = [...people.values()].sort((left, right) => {
      const leftFirm = firmMailboxes.some(
        (box) => box.toLowerCase() === left.address.toLowerCase(),
      );
      const rightFirm = firmMailboxes.some(
        (box) => box.toLowerCase() === right.address.toLowerCase(),
      );
      if (leftFirm !== rightFirm) return leftFirm ? 1 : -1;
      return (left.name || left.address).localeCompare(right.name || right.address);
    });
    return {
      conversationId,
      subject: cleanSubject(latest.subject || earliest.subject),
      participants,
      mailboxes: preferredMailboxes(
        [...new Set(items.flatMap((item) => item.mailboxes))],
        firmMailboxes,
      ),
      messageCount: items.length,
      hasAttachments: items.some((item) => item.hasAttachments),
      latestSnippet: (latest.bodyPreview || stripHtml(latest.body)).slice(0, 220),
      latestDateTime: latest.receivedDateTime,
      earliestDateTime: earliest.receivedDateTime,
      messages: sortMessages(items, order),
    };
  });
  threads.sort((left, right) => {
    if (order === "newest") {
      const delta = timestamp(right.latestDateTime) - timestamp(left.latestDateTime);
      return delta !== 0
        ? delta
        : left.conversationId.localeCompare(right.conversationId);
    }
    const delta = timestamp(left.earliestDateTime) - timestamp(right.earliestDateTime);
    return delta !== 0
      ? delta
      : left.conversationId.localeCompare(right.conversationId);
  });
  return threads;
}

export function groupDays(
  messages: MailMessage[],
  order: "newest" | "oldest",
  now: Date,
): DayGroup[] {
  const sorted = sortMessages(dedupeMessages(messages), order);
  const groups: DayGroup[] = [];
  for (const message of sorted) {
    const dateKey = dateKeyET(message.receivedDateTime);
    const last = groups[groups.length - 1];
    if (last && last.dateKey === dateKey) last.messages.push(message);
    else groups.push({ dateKey, label: dayLabel(dateKey, now), messages: [message] });
  }
  return groups;
}
