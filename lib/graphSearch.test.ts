import { afterEach, describe, expect, it } from "vitest";
import { SEARCH_SELECT, clearSearchCache, searchMatterMail } from "@/lib/graphSearch";

afterEach(() => {
  clearSearchCache();
});

type Raw = {
  id: string;
  conversationId: string;
  subject: string;
  bodyPreview?: string;
  fromName?: string;
  from?: string;
  receivedDateTime: string;
};

function raw(message: Raw) {
  return {
    id: message.id,
    internetMessageId: `<${message.id}@example>`,
    conversationId: message.conversationId,
    subject: message.subject,
    bodyPreview: message.bodyPreview || "",
    from: {
      emailAddress: {
        name: message.fromName || "Jordan Hale",
        address: message.from || "support@kapadialaw.com",
      },
    },
    toRecipients: [],
    ccRecipients: [],
    receivedDateTime: message.receivedDateTime,
    isDraft: false,
    hasAttachments: false,
  };
}

const hits = [
  raw({
    id: "m1",
    conversationId: "c1",
    subject: "Matter 4783 — contract",
    bodyPreview: "Purchaser deposit received.",
    receivedDateTime: "2026-12-02T15:00:00.000Z",
  }),
  raw({
    id: "m2",
    conversationId: "c2",
    subject: "Invoice 14783",
    bodyPreview: "Unrelated vendor bill.",
    receivedDateTime: "2026-12-03T15:00:00.000Z",
  }),
];

const sibling = raw({
  id: "m3",
  conversationId: "c1",
  subject: "Re: scheduling",
  bodyPreview: "See you then.",
  receivedDateTime: "2026-12-04T15:00:00.000Z",
});

function selectFields(url: string): string[] {
  return (new URL(url).searchParams.get("$select") || "").split(",");
}

describe("searchMatterMail", () => {
  it("queries every mailbox at once, skips bodies and loose hits, then fills the matching thread", async () => {
    const urls: string[] = [];
    let active = 0;
    let maxActive = 0;
    let expanded = false;
    const partials: string[][] = [];

    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
      const parsed = new URL(url);
      if (parsed.searchParams.has("$filter")) expanded = true;
      const value = parsed.searchParams.has("$filter")
        ? [hits[0], sibling]
        : url.includes("/drafts/")
          ? []
          : hits;
      return new Response(JSON.stringify({ value }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const outcome = await searchMatterMail({
      token: "token",
      query: "4783",
      mailboxes: [
        "Tejas@kapadialaw.com",
        "support@kapadialaw.com",
        "attorney@kapadialaw.com",
      ],
      fetchImpl,
      onPartial: (messages) => {
        if (!expanded) partials.push(messages.map((message) => message.id));
      },
    });

    expect(maxActive).toBeGreaterThanOrEqual(6);
    const decoded = urls.map((url) => decodeURIComponent(url));
    const searches = decoded.filter((url) => url.includes("$search="));
    expect(searches).toHaveLength(6);
    expect(urls.some((url) => url.includes("/attachments"))).toBe(false);
    for (const url of searches) {
      expect(url).not.toContain("$count");
      expect(selectFields(url)).not.toContain("body");
      expect(selectFields(url)).toContain("bodyPreview");
      expect(selectFields(url).join(",")).toBe(SEARCH_SELECT);
      const expression = new URL(url).searchParams.get("$search") || "";
      expect(expression).toContain("subject:4783");
      expect(expression).not.toContain("Mehta");
    }
    expect(partials[0]).toEqual(["m1"]);
    expect(outcome.messages.map((message) => message.id).sort()).toEqual(["m1", "m3"]);
    expect(outcome.messages.some((message) => message.id === "m2")).toBe(false);
    expect(outcome.messages.every((message) => message.bodyLoaded)).toBe(false);

    const callsBeforeCache = urls.length;
    await searchMatterMail({
      token: "token",
      query: "4783",
      mailboxes: [
        "attorney@kapadialaw.com",
        "Tejas@kapadialaw.com",
        "support@kapadialaw.com",
      ],
      fetchImpl,
    });
    expect(urls).toHaveLength(callsBeforeCache);
  });

  it("does not call Graph for a vague query", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ value: [] }), { status: 200 });
    };
    const outcome = await searchMatterMail({
      token: "token",
      query: "closing",
      mailboxes: ["Tejas@kapadialaw.com"],
      fetchImpl,
    });
    expect(calls).toBe(0);
    expect(outcome.messages).toEqual([]);
    expect(outcome.warning).toMatch(/matter number/i);
  });
});
