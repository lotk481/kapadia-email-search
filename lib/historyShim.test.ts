import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { HISTORY_SHIM } from "@/lib/historyShim";

describe("Office.js history guard", () => {
  it("keeps replaceState callable after Office assigns null", () => {
    const calls: string[] = [];
    const sandbox = {
      window: {} as {
        History?: { prototype: { pushState: unknown; replaceState: unknown } };
        __kapadiaNativeHistory?: { replaceState: (...args: unknown[]) => unknown };
      },
      history: {
        pushState() {
          calls.push("push");
        },
        replaceState() {
          calls.push("replace");
          return "replaced";
        },
      },
    };
    sandbox.window.History = {
      prototype: {
        pushState: sandbox.history.pushState,
        replaceState: sandbox.history.replaceState,
      },
    };
    runInNewContext(HISTORY_SHIM, sandbox);
    sandbox.history.pushState = null as unknown as typeof sandbox.history.pushState;
    sandbox.history.replaceState = null as unknown as typeof sandbox.history.replaceState;
    expect(typeof sandbox.history.pushState).toBe("function");
    expect(typeof sandbox.history.replaceState).toBe("function");
    expect(sandbox.history.replaceState()).toBe("replaced");
    expect(calls).toContain("replace");
    expect(typeof sandbox.window.__kapadiaNativeHistory?.replaceState).toBe("function");
  });
});
