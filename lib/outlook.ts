import { matterNumberFromSubject } from "@/lib/format";

const OFFICE_JS = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";

type OfficeItem = {
  subject?:
    | string
    | {
        getAsync?: (callback: (result: { status?: string; value?: string }) => void) => void;
      };
};

type OfficeApi = {
  onReady?: (callback: (info?: { host?: string } | null) => void) => void;
  context?: { mailbox?: { item?: OfficeItem } };
  AsyncResultStatus?: { Succeeded?: string };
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

export async function detectOutlookMessage(): Promise<{
  host: string;
  subject: string;
  matterNumber: string | null;
} | null> {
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
  const item = office.context?.mailbox?.item;
  if (!item) return null;
  const subject = await withTimeout(readSubject(item, office), 1500, "");
  return { host, subject, matterNumber: matterNumberFromSubject(subject) };
}
