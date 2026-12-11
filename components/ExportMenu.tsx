"use client";

import { useEffect, useRef, useState } from "react";
import { FIRM } from "@/lib/firm";
import {
  csvCell,
  dateKeyET,
  directionLabel,
  directionOf,
  formatDateET,
  formatPeople,
  formatStampET,
  formatTimeET,
  sortMessages,
} from "@/lib/format";
import { stripHtml } from "@/lib/matterQuery";
import type { MailMessage } from "@/lib/types";

function download(name: string, contents: string, type: string) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function fileSlug(query: string, now: Date): string {
  const slug = (query || "matter")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `kapadia-law-${slug || "matter"}-email-log-${dateKeyET(now.toISOString())}`;
}

function toCsv(messages: MailMessage[], order: "newest" | "oldest", firmMailboxes: string[]) {
  const rows = sortMessages(messages, order).map((message) => [
    formatDateET(message.receivedDateTime),
    formatTimeET(message.receivedDateTime),
    message.mailboxes.join("; "),
    directionLabel(directionOf(message, firmMailboxes)),
    formatPeople([message.from]),
    formatPeople(message.to),
    formatPeople(message.cc),
    message.subject,
    message.attachments.map((item) => item.name).join("; "),
    message.conversationId,
    message.bodyPreview || stripHtml(message.body).slice(0, 280),
  ]);
  return `\uFEFF${[
    ["Date (ET)", "Time (ET)", "Mailbox", "Direction", "From", "To", "Cc", "Subject", "Attachments", "Conversation", "Preview"],
    ...rows,
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n")}\r\n`;
}

function toMarkdown(
  messages: MailMessage[],
  query: string,
  order: "newest" | "oldest",
  firmMailboxes: string[],
  now: Date,
) {
  const sorted = sortMessages(messages, order);
  const lines = [
    `# Matter email log — ${query || "matter"}`,
    "",
    FIRM.legalName,
    "",
    `Order: ${order === "newest" ? "most recent first" : "oldest first"}`,
    `Generated: ${formatStampET(now.toISOString())}`,
    `Messages: ${sorted.length}`,
    "",
    "This export is a read-only log. It does not change the mailbox.",
    "",
  ];
  sorted.forEach((message, index) => {
    lines.push(`## ${index + 1}. ${message.subject || "(No subject)"}`, "");
    lines.push(`- When: ${formatStampET(message.receivedDateTime)}`);
    lines.push(`- Direction: ${directionLabel(directionOf(message, firmMailboxes))}`);
    lines.push(`- Mailbox: ${message.mailboxes.join(", ")}`);
    lines.push(`- From: ${formatPeople([message.from])}`);
    lines.push(`- To: ${formatPeople(message.to)}`);
    if (message.cc.length > 0) lines.push(`- Cc: ${formatPeople(message.cc)}`);
    if (message.attachments.length > 0) {
      lines.push(`- Attachments: ${message.attachments.map((item) => item.name).join(", ")}`);
    }
    lines.push("", stripHtml(message.body) || message.bodyPreview, "");
  });
  return lines.join("\n");
}

export function ExportMenu(props: {
  messages: MailMessage[];
  query: string;
  order: "newest" | "oldest";
  firmMailboxes: string[];
  now: Date;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const slug = fileSlug(props.query, props.now);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-navy-900 disabled:opacity-40"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={props.disabled}
        onClick={() => setOpen((value) => !value)}
      >
        Export
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-line bg-card p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
            onClick={() => {
              setOpen(false);
              window.print();
            }}
          >
            Print chronological log
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
            onClick={() => {
              download(`${slug}.csv`, toCsv(props.messages, props.order, props.firmMailboxes), "text/csv;charset=utf-8");
              setOpen(false);
            }}
          >
            Download CSV
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
            onClick={() => {
              download(
                `${slug}.md`,
                toMarkdown(props.messages, props.query, props.order, props.firmMailboxes, props.now),
                "text/markdown;charset=utf-8",
              );
              setOpen(false);
            }}
          >
            Download Markdown
          </button>
          <p className="px-3 py-2 text-xs leading-5 text-muted">
            {FIRM.shortName} exports the messages currently on screen, in the selected order.
          </p>
        </div>
      ) : null}
    </div>
  );
}
