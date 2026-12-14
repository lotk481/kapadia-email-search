"use client";

import { FIRM } from "@/lib/firm";
import {
  directionLabel,
  directionOf,
  formatBytes,
  formatPeople,
  formatStampET,
} from "@/lib/format";
import { emailHtml, highlightPlain } from "@/lib/html";
import { groupDays, groupThreads } from "@/lib/messages";
import type { Direction, MailMessage, ResultFilters } from "@/lib/types";
import { AttachmentIcon, ChevronIcon } from "@/components/icons";
import { OpenInOutlook } from "@/components/OpenInOutlook";

const DIRECTIONS: Direction[] = ["inbound", "outbound", "draft"];

function directionClass(direction: Direction): string {
  if (direction === "inbound") return "bg-blue-50 text-inbound";
  if (direction === "outbound") return "bg-emerald-50 text-outbound";
  return "bg-amber-50 text-draft";
}

function participantLine(people: { name: string; address: string }[]): string {
  const names = people.map((person) => person.name || person.address).filter(Boolean);
  if (names.length === 0) return "No participants";
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

function MessageCard(props: {
  message: MailMessage;
  firmMailboxes: string[];
  selectedMailboxes: string[];
  hydrating: boolean;
}) {
  const direction = directionOf(props.message, props.firmMailboxes);
  const boxes = (props.message.mailboxes.length > 0 ? props.message.mailboxes : [props.message.mailbox]).filter(
    (box) => props.selectedMailboxes.some((item) => item.toLowerCase() === box.toLowerCase()),
  );
  const shown = boxes.length > 0 ? boxes : props.message.mailboxes;
  return (
    <article className="border-t border-line px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[0.7rem] font-semibold tracking-wide uppercase ${directionClass(direction)}`}>
          {directionLabel(direction)}
        </span>
        <span className="flex flex-wrap gap-1">
          {shown.map((box) => (
            <span key={box} className="rounded-full bg-navy-900/5 px-2 py-0.5 text-[0.7rem] font-semibold text-navy-800">
              {box.split("@")[0]}@
            </span>
          ))}
        </span>
        <time className="text-xs text-muted" dateTime={props.message.receivedDateTime} title={formatStampET(props.message.receivedDateTime)}>
          {formatStampET(props.message.receivedDateTime)}
        </time>
        <OpenInOutlook
          message={props.message}
          className="text-sm font-semibold text-navy-800 underline-offset-2 hover:underline"
        />
      </div>
      <dl className="mt-3 grid gap-1 text-sm">
        <div className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-2">
          <dt className="text-muted">From</dt>
          <dd className="min-w-0 break-all">{formatPeople([props.message.from])}</dd>
        </div>
        <div className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-2">
          <dt className="text-muted">To</dt>
          <dd className="min-w-0 break-all">{formatPeople(props.message.to)}</dd>
        </div>
        {props.message.cc.length > 0 ? (
          <div className="grid grid-cols-[3.4rem_minmax(0,1fr)] gap-2">
            <dt className="text-muted">Cc</dt>
            <dd className="min-w-0 break-all">{formatPeople(props.message.cc)}</dd>
          </div>
        ) : null}
      </dl>
      {props.message.hasAttachments ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {(props.message.attachments.length > 0
            ? props.message.attachments
            : [{ id: "unknown", name: "Attachment", contentType: "", size: 0 }]
          ).map((item) => (
            <li key={item.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-xs text-navy-900">
              <AttachmentIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-all font-medium">{item.name}</span>
              {item.size > 0 ? <span className="text-muted">{formatBytes(item.size)}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {props.message.bodyLoaded ? (
        <div
          className="email-body mt-4"
          dangerouslySetInnerHTML={{ __html: emailHtml(props.message.body, props.message.bodyContentType) }}
        />
      ) : (
        <p className="mt-4 text-sm leading-6 text-muted">
          {props.hydrating ? "Opening this message…" : props.message.bodyPreview || "Message preview"}
        </p>
      )}
    </article>
  );
}

export function Results(props: {
  query: string;
  activeQuery: string;
  messages: MailMessage[] | null;
  filtered: MailMessage[];
  view: "threads" | "timeline";
  order: "newest" | "oldest";
  filters: ResultFilters;
  firmMailboxes: string[];
  selectedMailboxes: string[];
  expanded: string | null;
  hydrating: string | null;
  loading: boolean;
  filling: boolean;
  now: Date;
  onView: (view: "threads" | "timeline") => void;
  onOrder: (order: "newest" | "oldest") => void;
  onFilters: (filters: ResultFilters) => void;
  onToggleThread: (conversationId: string) => void;
  onOpenThread: (conversationId: string) => void;
}) {
  if (!props.activeQuery || props.messages === null) {
    return (
      <section className="mx-auto max-w-4xl px-3 py-6 sm:px-8 sm:py-14">
        <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-brass-300 uppercase sm:tracking-[0.18em]">
          {FIRM.legalName}
        </p>
        <h1 className="mt-3 max-w-xl font-serif text-3xl leading-tight text-on-blue sm:text-5xl">
          Matter mail, most recent first.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-on-blue-muted">
          Search a matter number, client surname, or property address across the firm mailboxes.
          Results stay on that matter, with the newest message first.
        </p>
      </section>
    );
  }

  const threads = groupThreads(props.filtered, props.order, props.firmMailboxes);
  const days = groupDays(props.filtered, props.order, props.now);
  const highlightQuery = `${props.activeQuery} ${props.filters.text}`.trim();

  return (
    <section className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-7">
      <p className="mb-4 rounded-xl border border-line bg-card px-4 py-3 text-sm text-navy-800">
        Microsoft 365 · read-only search. Messages are not marked read.
      </p>
      <header>
        <h1 className="font-serif text-3xl text-on-blue">Results for “{props.activeQuery}”</h1>
        <p className="mt-1 text-sm text-on-blue-muted">Microsoft 365 · {FIRM.shortName}</p>
      </header>
      <div className="mt-4 flex max-w-full flex-wrap items-center gap-2">
        <div className="flex max-w-full flex-wrap rounded-xl border border-line bg-card p-1" role="group" aria-label="View">
          <button type="button" data-testid="view-threads" aria-pressed={props.view === "threads"} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${props.view === "threads" ? "bg-navy-900 text-white" : "text-navy-900"}`} onClick={() => props.onView("threads")}>
            Threads
          </button>
          <button type="button" data-testid="view-timeline" aria-pressed={props.view === "timeline"} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${props.view === "timeline" ? "bg-navy-900 text-white" : "text-navy-900"}`} onClick={() => props.onView("timeline")}>
            Chronological
          </button>
        </div>
        <div className="flex max-w-full flex-wrap rounded-xl border border-line bg-card p-1" role="group" aria-label="Order">
          <button type="button" data-testid="order-newest" aria-pressed={props.order === "newest"} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${props.order === "newest" ? "bg-navy-900 text-white" : "text-navy-900"}`} onClick={() => props.onOrder("newest")}>
            Most recent first
          </button>
          <button type="button" data-testid="order-oldest" aria-pressed={props.order === "oldest"} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${props.order === "oldest" ? "bg-navy-900 text-white" : "text-navy-900"}`} onClick={() => props.onOrder("oldest")}>
            Oldest first
          </button>
        </div>
        <p className="text-sm text-on-blue-muted" aria-live="polite">
          {props.loading
            ? "Searching…"
            : `${props.filtered.length} messages · ${threads.length} threads${props.filling ? " · filling in replies" : ""}`}
        </p>
      </div>
      <div className="mt-4 rounded-2xl border border-line bg-card p-3 text-ink">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {DIRECTIONS.map((direction) => (
            <label key={direction} className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={props.filters.directions.includes(direction)}
                onChange={() => {
                  const has = props.filters.directions.includes(direction);
                  props.onFilters({
                    ...props.filters,
                    directions: has
                      ? props.filters.directions.filter((item) => item !== direction)
                      : [...props.filters.directions, direction],
                  });
                }}
              />
              {directionLabel(direction)}
            </label>
          ))}
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={props.filters.attachmentsOnly}
              onChange={() => props.onFilters({ ...props.filters, attachmentsOnly: !props.filters.attachmentsOnly })}
            />
            Has attachments
          </label>
          <label className="inline-flex w-full min-w-0 items-center gap-2 text-sm sm:w-auto">
            From
            <input type="date" value={props.filters.dateFrom} onChange={(event) => props.onFilters({ ...props.filters, dateFrom: event.target.value })} className="min-w-0 flex-1 rounded-md border border-line bg-white px-2 py-1 sm:w-36 sm:flex-none" />
          </label>
          <label className="inline-flex w-full min-w-0 items-center gap-2 text-sm sm:w-auto">
            To
            <input type="date" value={props.filters.dateTo} onChange={(event) => props.onFilters({ ...props.filters, dateTo: event.target.value })} className="min-w-0 flex-1 rounded-md border border-line bg-white px-2 py-1 sm:w-36 sm:flex-none" />
          </label>
          <button type="button" className="text-sm font-semibold text-navy-800 underline-offset-2 hover:underline" onClick={() => props.onFilters({ directions: [...DIRECTIONS], attachmentsOnly: false, dateFrom: "", dateTo: "", text: "" })}>
            Clear filters
          </button>
        </div>
        <label className="mt-3 block text-sm">
          <span className="text-muted">Text in these results</span>
          <input
            value={props.filters.text}
            onChange={(event) => props.onFilters({ ...props.filters, text: event.target.value })}
            placeholder="Filter by a word in the subject or preview"
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 outline-none"
          />
        </label>
      </div>
      {props.loading ? (
        <div className="mt-4 space-y-3" aria-hidden>
          <div className="h-28 animate-pulse rounded-2xl bg-white" />
          <div className="h-28 animate-pulse rounded-2xl bg-white" />
        </div>
      ) : props.filtered.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-line bg-card px-5 py-10 text-center">
          <p className="font-serif text-2xl text-navy-900">Nothing matches</p>
          <p className="mt-2 text-sm text-muted">
            {props.messages.length === 0
              ? `No mail in the selected mailboxes matched “${props.activeQuery}”.`
              : "No messages match these filters. Clear them to see the full matter."}
          </p>
        </div>
      ) : props.view === "threads" ? (
        <div className="mt-4 space-y-3" data-testid="thread-list">
          {threads.map((thread) => {
            const open = props.expanded === thread.conversationId;
            const latest = thread.messages.reduce((best, message) =>
              Date.parse(message.receivedDateTime) > Date.parse(best.receivedDateTime) ? message : best,
            );
            return (
              <article
                key={thread.conversationId}
                id={`thread-${thread.conversationId}`}
                data-testid={`thread-${thread.conversationId}`}
                className={`overflow-hidden rounded-2xl border bg-card text-ink shadow-sm ${open ? "border-brass-500" : "border-line"}`}
              >
                <div className="flex items-start">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-1 px-3 py-3 text-left sm:px-5 sm:py-4"
                  aria-expanded={open}
                  onClick={() => props.onToggleThread(thread.conversationId)}
                >
                  <ChevronIcon className={`mt-1 h-4 w-4 shrink-0 text-navy-800 transition ${open ? "rotate-180" : ""}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words text-navy-950">{thread.subject}</span>
                      {thread.hasAttachments ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brass-700">
                          <AttachmentIcon className="h-3.5 w-3.5" />
                          Attachment
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-1 block text-sm text-muted">{participantLine(thread.participants)}</span>
                    <span className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-navy-800">{thread.messageCount} messages</span>
                      <time className="text-xs text-muted" dateTime={thread.latestDateTime}>
                        {formatStampET(thread.latestDateTime)}
                      </time>
                    </span>
                    <span
                      className="mt-2 block text-sm leading-6 text-ink/80"
                      dangerouslySetInnerHTML={{ __html: highlightPlain(thread.latestSnippet, highlightQuery) }}
                    />
                  </span>
                </button>
                <OpenInOutlook
                  message={latest}
                  className="mt-4 mr-4 shrink-0 text-sm font-semibold text-navy-800 underline-offset-2 hover:underline"
                />
                </div>
                {open
                  ? thread.messages.map((message) => (
                      <MessageCard
                        key={`${message.mailbox}-${message.id}`}
                        message={message}
                        firmMailboxes={props.firmMailboxes}
                        selectedMailboxes={props.selectedMailboxes}
                        hydrating={props.hydrating === thread.conversationId}
                      />
                    ))
                  : null}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          {days.map((day) => (
            <section key={day.dateKey}>
              <h2 className="font-serif text-xl text-on-blue">{day.label}</h2>
              <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-card text-ink">
                {day.messages.map((message) => (
                  <div key={`${message.mailbox}-${message.id}`} className="flex items-start border-t border-line first:border-t-0">
                  <button
                    type="button"
                    className="block min-w-0 flex-1 px-4 py-3 text-left hover:bg-brass-100"
                    onClick={() => props.onOpenThread(message.conversationId)}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[0.7rem] font-semibold tracking-wide uppercase ${directionClass(directionOf(message, props.firmMailboxes))}`}>
                        {directionLabel(directionOf(message, props.firmMailboxes))}
                      </span>
                      <span className="font-semibold text-navy-950">{message.subject}</span>
                    </span>
                    <span className="mt-1 block text-xs text-muted">{formatStampET(message.receivedDateTime)}</span>
                    <span
                      className="mt-1 block text-sm text-ink/80"
                      dangerouslySetInnerHTML={{ __html: highlightPlain(message.bodyPreview, highlightQuery) }}
                    />
                  </button>
                  <OpenInOutlook
                    message={message}
                    className="mt-3 mr-4 shrink-0 text-sm font-semibold text-navy-800 underline-offset-2 hover:underline"
                  />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
