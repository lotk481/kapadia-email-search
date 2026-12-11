"use client";

import { FIRM } from "@/lib/firm";
import {
  directionLabel,
  directionOf,
  formatPeople,
  formatStampET,
  sortMessages,
} from "@/lib/format";
import { emailHtml } from "@/lib/html";
import type { MailMessage } from "@/lib/types";

export function PrintLog(props: {
  messages: MailMessage[];
  query: string;
  order: "newest" | "oldest";
  firmMailboxes: string[];
  now: Date;
}) {
  const messages = sortMessages(props.messages, props.order);
  return (
    <section className="print-only print-log">
      <p className="text-xs tracking-[0.16em] uppercase">{FIRM.legalName}</p>
      <h1>Matter email log — {props.query || "matter"}</h1>
      <p>
        {props.order === "newest" ? "Most recent first" : "Oldest first"} ·{" "}
        {formatStampET(props.now.toISOString())} · {messages.length} messages
      </p>
      <p>Read-only export from Microsoft 365.</p>
      {messages.map((message, index) => (
        <article key={`${message.id}-${index}`}>
          <h2>
            {index + 1}. {message.subject || "(No subject)"}
          </h2>
          <p>
            {formatStampET(message.receivedDateTime)} · {directionLabel(directionOf(message, props.firmMailboxes))} ·{" "}
            {message.mailboxes.join(", ")}
          </p>
          <p>From: {formatPeople([message.from])}</p>
          <p>To: {formatPeople(message.to)}</p>
          {message.cc.length > 0 ? <p>Cc: {formatPeople(message.cc)}</p> : null}
          {message.attachments.length > 0 ? (
            <p>Attachments: {message.attachments.map((item) => item.name).join(", ")}</p>
          ) : null}
          <div dangerouslySetInnerHTML={{ __html: emailHtml(message.body || message.bodyPreview, message.body ? message.bodyContentType : "text") }} />
        </article>
      ))}
    </section>
  );
}
