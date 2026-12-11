import { describe, expect, it } from "vitest";
import {
  buildKql,
  isStrongMatch,
  matchText,
  parseMatterQuery,
  vagueQueryMessage,
} from "@/lib/matterQuery";
import { selectMatterMessages } from "@/lib/graphSearch";
import { sortMessages } from "@/lib/format";
import type { MailMessage } from "@/lib/types";

function message(partial: Partial<MailMessage> & Pick<MailMessage, "id" | "subject">): MailMessage {
  return {
    internetMessageId: partial.internetMessageId,
    conversationId: partial.conversationId || partial.id,
    mailbox: partial.mailbox || "Tejas@kapadialaw.com",
    mailboxes: partial.mailboxes || [partial.mailbox || "Tejas@kapadialaw.com"],
    from: partial.from || { name: "Jordan Hale", address: "support@kapadialaw.com" },
    to: partial.to || [],
    cc: partial.cc || [],
    receivedDateTime: partial.receivedDateTime || "2026-12-02T15:00:00.000Z",
    isDraft: partial.isDraft || false,
    hasAttachments: partial.hasAttachments || false,
    attachments: partial.attachments || [],
    bodyPreview: partial.bodyPreview || "",
    bodyContentType: partial.bodyContentType || "text",
    body: partial.body || "",
    bodyLoaded: partial.bodyLoaded || false,
    ...partial,
  };
}

describe("parseMatterQuery", () => {
  it("treats a matter number as the anchor and ignores a street number", () => {
    expect(parseMatterQuery("Matter 4783")).toMatchObject({
      matterNumbers: ["4783"],
      addresses: [],
      terms: [],
    });
    expect(parseMatterQuery("1200 Broad Street")).toMatchObject({
      matterNumbers: [],
      addresses: [{ number: "1200", street: "broad" }],
    });
    expect(parseMatterQuery("42 Maple Avenue")).toMatchObject({
      matterNumbers: [],
      addresses: [{ number: "42", street: "maple" }],
    });
  });

  it("does not treat a calendar year as a matter number", () => {
    expect(parseMatterQuery("closing 2026")).toMatchObject({ matterNumbers: [] });
    expect(parseMatterQuery("Matter 2024")).toMatchObject({ matterNumbers: ["2024"] });
  });

  it("keeps a client name and drops generic filing words", () => {
    expect(parseMatterQuery("Mehta closing")).toMatchObject({ terms: ["mehta"] });
    expect(parseMatterQuery("Anjali Mehta")).toMatchObject({
      terms: ["anjali", "mehta"],
    });
  });
});

describe("buildKql", () => {
  it("searches a matter number in subject or body and does not OR in the client name", () => {
    expect(buildKql(parseMatterQuery("4783 Mehta"))).toBe("(subject:4783 OR body:4783)");
  });

  it("keeps a single surname out of the message body", () => {
    const kql = buildKql(parseMatterQuery("Mehta"));
    expect(kql).toContain("subject:mehta");
    expect(kql).toContain("participants:mehta");
    expect(kql).not.toContain("body:mehta");
  });

  it("requires the street number and street name together", () => {
    expect(buildKql(parseMatterQuery("42 Maple"))).toBe('"42 maple"');
  });

  it("refuses a generic word that would scatter across the firm", () => {
    expect(buildKql(parseMatterQuery("closing"))).toBeNull();
    expect(vagueQueryMessage()).toMatch(/matter number/i);
  });
});

describe("isStrongMatch", () => {
  it("accepts a standalone matter number and rejects numbers embedded in longer values", () => {
    const query = parseMatterQuery("4783");
    expect(
      isStrongMatch(matchText({ subject: "Matter 4783 — contract" }), query),
    ).toBe(true);
    expect(
      isStrongMatch(
        matchText({ subject: "Invoice 14783", bodyPreview: "unrelated vendor" }),
        query,
      ),
    ).toBe(false);
    expect(
      isStrongMatch(matchText({ subject: "Call 201-478-3011" }), query),
    ).toBe(false);
  });

  it("keeps a surname on the subject or participants and drops a body-only mention", () => {
    const query = parseMatterQuery("Mehta");
    expect(
      isStrongMatch(
        matchText({
          subject: "Question",
          people: "Anjali Mehta anjali@example.com",
        }),
        query,
      ),
    ).toBe(true);
    expect(
      isStrongMatch(
        matchText({
          subject: "Newsletter",
          body: "Mehta was mentioned in passing",
          people: "News Desk news@example.com",
        }),
        query,
      ),
    ).toBe(false);
  });

  it("requires every part of a street address", () => {
    const query = parseMatterQuery("42 Maple");
    expect(isStrongMatch(matchText({ subject: "42 Maple Avenue" }), query)).toBe(true);
    expect(isStrongMatch(matchText({ subject: "42 Oak Avenue" }), query)).toBe(false);
    expect(isStrongMatch(matchText({ subject: "9 Maple Avenue" }), query)).toBe(false);
  });

  it("does not let a different matter for the same client through", () => {
    const query = parseMatterQuery("4783 Mehta");
    expect(isStrongMatch(matchText({ subject: "Matter 4783 update" }), query)).toBe(true);
    expect(
      isStrongMatch(
        matchText({ subject: "Matter 4778", body: "Mehta asked a question" }),
        query,
      ),
    ).toBe(false);
  });
});

describe("selectMatterMessages", () => {
  it("keeps the whole matching thread and drops unrelated messages, newest first", () => {
    const messages = [
      message({
        id: "early",
        conversationId: "thread-a",
        subject: "Matter 4783 contract",
        receivedDateTime: "2026-12-01T15:00:00.000Z",
      }),
      message({
        id: "reply",
        conversationId: "thread-a",
        subject: "Re: scheduling",
        bodyPreview: "See you at the closing.",
        receivedDateTime: "2026-12-04T15:00:00.000Z",
      }),
      message({
        id: "other",
        conversationId: "thread-b",
        subject: "Maple syrup order",
        receivedDateTime: "2026-12-05T15:00:00.000Z",
      }),
    ];
    const selected = sortMessages(selectMatterMessages(messages, "4783"), "newest");
    expect(selected.map((item) => item.id)).toEqual(["reply", "early"]);
  });
});
