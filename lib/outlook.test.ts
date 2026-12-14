import { describe, expect, it, vi } from "vitest";
import { openMessageInOutlook } from "@/lib/outlook";

describe("openMessageInOutlook", () => {
  it("opens the Exchange item itself when the add-in can display a message form", () => {
    const displayMessageForm = vi.fn();
    const convertToEwsId = vi.fn(() => "ews-id");
    const openWindow = vi.fn();
    const opened = openMessageInOutlook(
      { id: "graph-id", webLink: "https://outlook.office365.com/mail/id/graph-id" },
      {
        context: { mailbox: { displayMessageForm, convertToEwsId } },
        MailboxEnums: { RestVersion: { v2_0: "v2.0" } },
      },
      openWindow,
    );
    expect(opened).toBe(true);
    expect(convertToEwsId).toHaveBeenCalledWith("graph-id", "v2.0");
    expect(displayMessageForm).toHaveBeenCalledWith("ews-id");
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("uses the Graph webLink when the add-in cannot open the form", () => {
    const openWindow = vi.fn();
    const opened = openMessageInOutlook(
      { id: "graph-id", webLink: "https://outlook.office365.com/mail/deeplink" },
      {},
      openWindow,
    );
    expect(opened).toBe(true);
    expect(openWindow).toHaveBeenCalledWith("https://outlook.office365.com/mail/deeplink");
  });
});
