"use client";

import { openMessageInOutlook } from "@/lib/outlook";
import type { MailMessage } from "@/lib/types";

export function OpenInOutlook(props: { message: MailMessage; className?: string }) {
  if (!props.message.webLink && !props.message.id) return null;
  return (
    <a
      href={props.message.webLink}
      data-testid={`open-message-${props.message.id}`}
      className={props.className}
      onClick={(event) => {
        if (openMessageInOutlook(props.message)) event.preventDefault();
      }}
    >
      Open in Outlook
    </a>
  );
}
