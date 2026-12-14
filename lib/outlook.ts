import { matterNumberFromSubject } from "@/lib/format";

const OFFICE_JS = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";

type OfficeItem = {
  itemId?: string;
  subject?:
    | string
    | {
        getAsync?: (callback: (result: { status?: string; value?: string }) => void) => void;
      };
};

type MailboxApi = {
  item?: OfficeItem;
  addHandlerAsync?: (eventType: string, handler: () => void) => void;
  removeHandlerAsync?: (eventType: string, handler: () => void) => void;
  displayMessageForm?: (itemId: string) => void;
  convertToEwsId?: (id: string, restVersion: string) => string;
};

type OfficeApi = {
  onReady?: (callback: (info?: { host?: string } | null) => void) => void;
  context?: { mailbox?: MailboxApi };
  AsyncResultStatus?: { Succeeded?: string };
  EventType?: { ItemChanged?: string };
  MailboxEnums?: { RestVersion?: { v2_0?: string } };
};

export type OutlookMessageInfo = {
  host: string;
  subject: string;
  matterNumber: string | null;
  itemId: string;
};

function officeApi(): OfficeApi | undefined {
  return (window as unknown as { Office?: OfficeApi }).Office;
}

function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    work.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

function loadOffice(): Promise<void> {
  const existing = officeApi();
  if (existing?.onReady) return Promise.resolve();
  const present = document.querySelector(`script[src="${OFFICE_JS}"]`);
  return new Promise((resolve) => {
    if (present) {
      if (officeApi()?.onReady) {
        resolve();
        return;
      }
      const done = () => resolve();
      present.addEventListener("load", done, { once: true });
      present.addEventListener("error", done, { once: true });
      window.setTimeout(done, 2000);
      return;
    }
    const script = document.createElement("script");
    script.src = OFFICE_JS;
    script.async = true;
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => resolve(), { once: true });
    document.head.appendChild(script);
  });
}

async function readSubject(item: OfficeItem, office: OfficeApi): Promise<string> {
  const subject = item.subject;
  if (typeof subject === "string") return subject;
  if (!subject || typeof subject.getAsync !== "function") return "";
  const succeeded = office.AsyncResultStatus?.Succeeded ?? "succeeded";
  return new Promise((resolve) => {
    try {
      subject.getAsync?.((result) => {
        resolve((result?.status === succeeded && result.value) || "");
      });
    } catch {
      resolve("");
    }
  });
}

function itemIdOf(item: OfficeItem | undefined): string {
  if (!item) return "";
  try {
    return typeof item.itemId === "string" ? item.itemId : "";
  } catch {
    return "";
  }
}

async function readCurrentItem(office: OfficeApi, host: string): Promise<OutlookMessageInfo | null> {
  const item = office.context?.mailbox?.item;
  if (!item) return null;
  const subject = await withTimeout(readSubject(item, office), 1500, "");
  return {
    host,
    subject,
    matterNumber: matterNumberFromSubject(subject),
    itemId: itemIdOf(item),
  };
}

export async function detectOutlookMessage(): Promise<OutlookMessageInfo | null> {
  await withTimeout(loadOffice(), 2500, undefined);
  const office = officeApi();
  if (!office?.onReady) return null;
  const info = await withTimeout(
    new Promise<{ host?: string } | null>((resolve) => {
      try {
        office.onReady?.((value) => resolve(value ?? null));
      } catch {
        resolve(null);
      }
    }),
    2500,
    null,
  );
  const host = info?.host || "";
  if (!host || !/outlook/i.test(host)) return null;
  return readCurrentItem(office, host);
}

export function watchOutlookItem(onItem: (info: OutlookMessageInfo) => void): () => void {
  let cancel = false;
  let handler: (() => void) | null = null;
  let eventType = "itemChanged";
  detectOutlookMessage()
    .then((found) => {
      if (cancel || !found) return;
      onItem(found);
      const office = officeApi();
      const mailbox = office?.context?.mailbox;
      if (!mailbox?.addHandlerAsync) return;
      eventType = office?.EventType?.ItemChanged || "itemChanged";
      handler = () => {
        const current = officeApi();
        if (!current) return;
        readCurrentItem(current, found.host)
          .then((next) => {
            if (!cancel && next) onItem(next);
          })
          .catch(() => undefined);
      };
      try {
        mailbox.addHandlerAsync(eventType, handler);
      } catch {
        handler = null;
      }
    })
    .catch(() => undefined);
  return () => {
    cancel = true;
    const mailbox = officeApi()?.context?.mailbox;
    if (handler && mailbox?.removeHandlerAsync) {
      try {
        mailbox.removeHandlerAsync(eventType, handler);
      } catch {
        /* The pane is already going away. */
      }
    }
  };
}

type MessageLink = { id: string; webLink?: string };

export function openMessageInOutlook(
  message: MessageLink,
  office: OfficeApi | undefined = officeApi(),
  openWindow: (url: string) => void = (url) => window.open(url, "_blank", "noopener,noreferrer"),
): boolean {
  const mailbox = office?.context?.mailbox;
  if (message.id && mailbox && typeof mailbox.displayMessageForm === "function") {
    try {
      let itemId = message.id;
      if (typeof mailbox.convertToEwsId === "function") {
        const restVersion = office?.MailboxEnums?.RestVersion?.v2_0 || "v2.0";
        itemId = mailbox.convertToEwsId(message.id, restVersion);
      }
      mailbox.displayMessageForm(itemId);
      return true;
    } catch {
      /* The web link still opens this exact message. */
    }
  }
  if (message.webLink) {
    openWindow(message.webLink);
    return true;
  }
  return false;
}
