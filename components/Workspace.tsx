"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  completeRedirectSignIn,
  getAccessToken,
  resetAuthClient,
  resolveClientId,
  signIn,
  signOut,
  storedAccount,
} from "@/lib/auth";
import {
  DEFAULT_MAILBOXES,
  STORAGE,
  normalizeMailboxes,
  redirectUri,
} from "@/lib/firm";
import { clearSearchCache, hydrateConversation, mergeHydrated, searchMatterMail } from "@/lib/graphSearch";
import { applyFilters } from "@/lib/messages";
import { watchOutlookItem } from "@/lib/outlook";
import type { AuthStatus, MailMessage, RecentSearch, ResultFilters } from "@/lib/types";
import { ExportMenu } from "@/components/ExportMenu";
import { JusticeSearchIcon } from "@/components/icons";
import { PrintLog } from "@/components/PrintLog";
import { Results } from "@/components/Results";
import { SettingsDialog } from "@/components/SettingsDialog";
import { Sidebar } from "@/components/Sidebar";

const EMPTY_FILTERS: ResultFilters = {
  directions: ["inbound", "outbound", "draft"],
  attachmentsOnly: false,
  dateFrom: "",
  dateTo: "",
  text: "",
};

function readRecent(): RecentSearch[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE.recent) || "[]") as Array<
      RecentSearch & { sample?: boolean }
    >;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.query === "string" && item.sample !== true)
      .slice(0, 6)
      .map(({ query, label, at }) => ({
        query,
        label: label || query,
        detail: "Microsoft 365",
        at: at || new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

function replaceQuery(params: URLSearchParams) {
  if (typeof window === "undefined") return;
  const qs = params.toString();
  const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  const native = (window as unknown as { __kapadiaNativeHistory?: { replaceState?: (state: unknown, title: string, url: string) => void } })
    .__kapadiaNativeHistory?.replaceState;
  try {
    if (typeof native === "function") native.call(window.history, window.history.state, "", next);
    else if (typeof window.history.replaceState === "function") {
      window.history.replaceState(window.history.state, "", next);
    }
  } catch {
    /* Outlook can block history updates. The search itself still stays on screen. */
  }
}

export function Workspace() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [ready, setReady] = useState(false);
  const [firmMailboxes, setFirmMailboxes] = useState<string[]>([...DEFAULT_MAILBOXES]);
  const [selected, setSelected] = useState<string[]>([...DEFAULT_MAILBOXES]);
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [activeQuery, setActiveQuery] = useState("");
  const [view, setView] = useState<"threads" | "timeline">(
    searchParams.get("view") === "timeline" ? "timeline" : "threads",
  );
  const [order, setOrder] = useState<"newest" | "oldest">(
    searchParams.get("order") === "oldest" ? "oldest" : "newest",
  );
  const [filters, setFilters] = useState<ResultFilters>(EMPTY_FILTERS);
  const [messages, setMessages] = useState<MailMessage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(searchParams.get("thread"));
  const [hydrating, setHydrating] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [outlookMatter, setOutlookMatter] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [now] = useState(() => new Date());
  const requestRef = useRef(0);
  const tokenRef = useRef("");
  const urlSearchStarted = useRef(false);
  const lastOutlookItemRef = useRef("");
  const activeQueryRef = useRef("");
  const selectedRef = useRef(selected);
  const viewRef = useRef(view);
  const orderRef = useRef(order);
  selectedRef.current = selected;
  viewRef.current = view;
  orderRef.current = order;
  activeQueryRef.current = activeQuery;
  const paramsRef = useRef(new URLSearchParams(searchParams.toString()));

  const writeUrl = useCallback(
    (next: { q?: string; view?: "threads" | "timeline"; order?: "newest" | "oldest"; thread?: string | null }) => {
      const params = paramsRef.current;
      if (next.q !== undefined) {
        if (next.q) params.set("q", next.q);
        else params.delete("q");
      }
      params.set("view", next.view || viewRef.current);
      params.set("order", next.order || orderRef.current);
      if (next.thread !== undefined) {
        if (next.thread) params.set("thread", next.thread);
        else params.delete("thread");
      }
      replaceQuery(params);
    },
    [],
  );

  const remember = useCallback((value: string) => {
    const entry: RecentSearch = {
      query: value,
      label: value,
      detail: "Microsoft 365",
      at: new Date().toISOString(),
    };
    setRecent((current) => {
      const next = [entry, ...current.filter((item) => item.query.toLowerCase() !== value.toLowerCase())].slice(0, 6);
      localStorage.setItem(STORAGE.recent, JSON.stringify(next));
      return next;
    });
  }, []);

  const runSearch = useCallback(
    async (raw: string, boxes: string[], keepThread = false) => {
      const value = raw.trim();
      if (value.length < 2) {
        setError("Enter at least two characters — a matter number, name, address, or keyword.");
        return;
      }
      if (boxes.length === 0) {
        setError("Select at least one mailbox.");
        return;
      }
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setLoading(true);
      setFilling(false);
      setError(null);
      setWarning(null);
      setQuery(value);
      try {
        const token = await getAccessToken();
        if (requestId !== requestRef.current) return;
        tokenRef.current = token;
        let sawPartial = false;
        const outcome = await searchMatterMail({
          token,
          query: value,
          mailboxes: boxes,
          onPartial: (partial) => {
            if (requestId !== requestRef.current) return;
            setMessages(partial);
            setActiveQuery(value);
            setLoading(false);
            setFilling(!sawPartial);
            sawPartial = true;
          },
        });
        if (requestId !== requestRef.current) return;
        setMessages(outcome.messages);
        setActiveQuery(value);
        setWarning(outcome.warning ?? null);
        setTruncated(outcome.truncated);
        setFilling(false);
        remember(value);
        if (!keepThread) {
          setExpanded(null);
          writeUrl({ q: value, thread: null });
        } else {
          writeUrl({ q: value });
        }
      } catch (caught) {
        if (requestId !== requestRef.current) return;
        setError(caught instanceof Error ? caught.message : "The search could not be completed.");
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setFilling(false);
        }
      }
    },
    [remember, writeUrl],
  );

  const hydrateThread = useCallback(async (conversationId: string, current: MailMessage[]) => {
    const token = tokenRef.current;
    const thread = current.filter((message) => message.conversationId === conversationId);
    if (!token || thread.length === 0 || thread.every((message) => message.bodyLoaded)) return;
    setHydrating(conversationId);
    try {
      const detailed = await hydrateConversation({ token, messages: thread });
      setMessages((existing) => (existing ? mergeHydrated(existing, detailed) : existing));
    } catch {
      /* The preview remains if the body request fails. */
    } finally {
      setHydrating((currentId) => (currentId === conversationId ? null : currentId));
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    (async () => {
      let mailboxes = [...DEFAULT_MAILBOXES];
      try {
        const stored = localStorage.getItem(STORAGE.mailboxes);
        if (stored) mailboxes = normalizeMailboxes(JSON.parse(stored));
      } catch {
        mailboxes = [...DEFAULT_MAILBOXES];
      }
      const id = await resolveClientId();
      let account: string | null = storedAccount();
      if (id) {
        try {
          account = await completeRedirectSignIn();
        } catch {
          account = storedAccount();
        }
      }
      if (cancel) return;
      setFirmMailboxes(mailboxes);
      setSelected(mailboxes);
      setClientId(id);
      setStatus({
        graphConfigured: Boolean(id),
        signedIn: Boolean(account),
        account,
        clientId: id,
      });
      setRecent(readRecent());
      setReady(true);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || urlSearchStarted.current) return;
    urlSearchStarted.current = true;
    const initial = searchParams.get("q")?.trim() || "";
    if (initial.length < 2) return;
    void runSearch(initial, selectedRef.current, true);
  }, [ready, searchParams, runSearch]);

  useEffect(() => {
    if (searchParams.get("auth") === "error") {
      setError(searchParams.get("reason") || "Microsoft sign-in failed.");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!ready) return;
    return watchOutlookItem((found) => {
      document.documentElement.dataset.outlook = "true";
      const itemKey = found.itemId || found.subject;
      if (itemKey && itemKey === lastOutlookItemRef.current) return;
      const previous = lastOutlookItemRef.current;
      lastOutlookItemRef.current = itemKey;
      setOutlookMatter(found.matterNumber);
      if (!found.matterNumber) return;
      const urlQuery = new URLSearchParams(window.location.search).get("q")?.trim() || "";
      if (!previous && (urlQuery.length >= 2 || activeQueryRef.current)) return;
      void runSearch(found.matterNumber, selectedRef.current, true);
    });
  }, [ready, runSearch]);

  useEffect(() => {
    document.title = activeQuery
      ? outlookMatter
        ? `Matter ${activeQuery} · Email Search`
        : `Matter ${activeQuery} · Kapadia Law`
      : outlookMatter
        ? "Email Search"
        : "Kapadia Law — Matter Mail";
  }, [activeQuery, outlookMatter]);

  const filtered = useMemo(
    () => (messages ? applyFilters(messages, filters, selected, firmMailboxes) : []),
    [messages, filters, selected, firmMailboxes],
  );

  return (
    <div className="min-h-screen max-w-[100vw] bg-paper text-on-blue">
      <div className="no-print lg:grid lg:min-h-screen lg:grid-cols-[19.5rem_minmax(0,1fr)]">
        <Sidebar
          query={query}
          onQueryChange={setQuery}
          onSearch={() => void runSearch(query, selected)}
          status={status}
          mailboxes={firmMailboxes}
          selected={selected}
          onToggleMailbox={(mailbox) => {
            const next = selected.some((item) => item.toLowerCase() === mailbox.toLowerCase())
              ? selected.filter((item) => item.toLowerCase() !== mailbox.toLowerCase())
              : [...selected, mailbox];
            setSelected(next);
            if (activeQuery) void runSearch(activeQuery, next, true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          recent={recent}
          onOpenRecent={(value) => void runSearch(value, selected)}
          onSignIn={() => {
            signIn()
              .then((session) => {
                tokenRef.current = session.accessToken;
                setStatus((current) =>
                  current
                    ? { ...current, graphConfigured: true, signedIn: true, account: session.account }
                    : current,
                );
                setError(null);
              })
              .catch((caught) => {
                setError(caught instanceof Error ? caught.message : "Microsoft sign-in failed.");
              });
          }}
          onSignOut={() => {
            signOut().then(() => {
              tokenRef.current = "";
              setStatus((current) => (current ? { ...current, signedIn: false, account: null } : current));
            });
          }}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-paper px-3 py-3 lg:px-6">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-navy-900 lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <JusticeSearchIcon className="h-4 w-4" />
              Search
            </button>
            <p className="hidden text-sm text-on-blue-muted lg:block">
              {ready ? "Microsoft 365 workspace" : "Opening the workspace…"}
            </p>
            <ExportMenu
              messages={filtered}
              query={activeQuery}
              order={order}
              firmMailboxes={firmMailboxes}
              now={now}
              disabled={!activeQuery || filtered.length === 0}
            />
          </div>
          {outlookMatter ? (
            <div className="mx-auto mt-4 max-w-5xl px-3 sm:px-6">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-navy-900/15 bg-card px-4 py-3 text-sm text-navy-900" data-testid="outlook-matter">
                <span>From this Outlook message · matter {outlookMatter}</span>
                {activeQuery !== outlookMatter ? (
                  <button type="button" className="font-semibold text-navy-800 underline-offset-2 hover:underline" onClick={() => void runSearch(outlookMatter, selected)}>
                    Search {outlookMatter}
                  </button>
                ) : null}
              </p>
            </div>
          ) : null}
          {error ? (
            <div className="mx-auto mt-4 max-w-5xl px-4 sm:px-6" role="alert">
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-draft">
                {error}{" "}
                {status?.graphConfigured && !status.signedIn ? (
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => {
                      signIn()
                        .then((session) => {
                          tokenRef.current = session.accessToken;
                          setStatus((current) =>
                            current ? { ...current, signedIn: true, account: session.account } : current,
                          );
                          setError(null);
                        })
                        .catch((caught) => {
                          setError(caught instanceof Error ? caught.message : "Microsoft sign-in failed.");
                        });
                    }}
                  >
                    Sign in with Microsoft
                  </button>
                ) : null}
              </p>
            </div>
          ) : null}
          {warning ? (
            <div className="mx-auto mt-4 max-w-5xl px-4 sm:px-6">
              <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm text-navy-800">{warning}</p>
            </div>
          ) : null}
          {truncated ? (
            <div className="mx-auto mt-4 max-w-5xl px-4 sm:px-6">
              <p className="rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted">
                Showing the closest matching threads. Narrow the matter terms if a message is missing.
              </p>
            </div>
          ) : null}
          <Results
            query={query}
            activeQuery={activeQuery}
            messages={messages}
            filtered={filtered}
            view={view}
            order={order}
            filters={filters}
            firmMailboxes={firmMailboxes}
            selectedMailboxes={selected}
            expanded={expanded}
            hydrating={hydrating}
            loading={loading}
            filling={filling}
            now={now}
            onView={(next) => {
              setView(next);
              writeUrl({ view: next });
            }}
            onOrder={(next) => {
              setOrder(next);
              writeUrl({ order: next });
            }}
            onFilters={setFilters}
            onToggleThread={(conversationId) => {
              const next = expanded === conversationId ? null : conversationId;
              setExpanded(next);
              writeUrl({ thread: next });
              if (next && messages) void hydrateThread(next, messages);
            }}
            onOpenThread={(conversationId) => {
              setView("threads");
              setExpanded(conversationId);
              writeUrl({ view: "threads", thread: conversationId });
              if (messages) void hydrateThread(conversationId, messages);
              requestAnimationFrame(() => {
                document.getElementById(`thread-${conversationId}`)?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              });
            }}
          />
        </div>
      </div>
      {activeQuery && filtered.length > 0 ? (
        <PrintLog messages={filtered} query={activeQuery} order={order} firmMailboxes={firmMailboxes} now={now} />
      ) : null}
      <SettingsDialog
        open={settingsOpen}
        mailboxes={firmMailboxes}
        clientId={clientId}
        redirectUri={redirectUri()}
        onClose={() => setSettingsOpen(false)}
        onReset={() => [...DEFAULT_MAILBOXES]}
        onSave={(value) => {
          const mailboxes = normalizeMailboxes(value.mailboxes);
          setFirmMailboxes(mailboxes);
          setSelected(mailboxes);
          localStorage.setItem(STORAGE.mailboxes, JSON.stringify(mailboxes));
          if (value.clientId) {
            localStorage.setItem(STORAGE.clientId, value.clientId);
            setClientId(value.clientId);
            resetAuthClient();
            clearSearchCache();
            setStatus((current) =>
              current ? { ...current, graphConfigured: true, clientId: value.clientId } : current,
            );
          } else {
            localStorage.removeItem(STORAGE.clientId);
            resetAuthClient();
            clearSearchCache();
            resolveClientId().then((id) => {
              setClientId(id);
              setStatus((current) =>
                current ? { ...current, graphConfigured: Boolean(id), clientId: id } : current,
              );
            });
          }
          setSettingsOpen(false);
          if (activeQuery) void runSearch(activeQuery, mailboxes, true);
        }}
      />
    </div>
  );
}
