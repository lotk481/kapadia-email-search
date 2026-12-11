"use client";

import { FIRM } from "@/lib/firm";
import { mailboxShort } from "@/lib/format";
import type { AuthStatus, RecentSearch } from "@/lib/types";
import { JusticeSearchIcon, LockIcon } from "@/components/icons";

export function Sidebar(props: {
  query: string;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  status: AuthStatus | null;
  mailboxes: string[];
  selected: string[];
  onToggleMailbox: (mailbox: string) => void;
  onOpenSettings: () => void;
  recent: RecentSearch[];
  onOpenRecent: (query: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const configured = Boolean(props.status?.graphConfigured);
  return (
    <>
      <button
        type="button"
        className={`fixed inset-0 z-20 bg-navy-950/40 lg:hidden ${props.mobileOpen ? "block" : "hidden"}`}
        aria-label="Close navigation"
        onClick={props.onCloseMobile}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[min(19.5rem,100vw)] flex-col bg-navy-950 text-white transition-transform lg:static lg:w-[19.5rem] lg:translate-x-0 ${
          props.mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="border-b border-white/10 px-5 py-6">
          <div className="flex items-center gap-3">
            <JusticeSearchIcon
              className="h-10 w-10 shrink-0 text-brass-300"
              title="Scales of justice"
            />
            <div>
              <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-brass-300">
                LAW OFFICES
              </p>
              <p className="mt-1 font-serif text-[1.7rem] leading-none">Kapadia Law</p>
            </div>
          </div>
          <p className="mt-3 text-sm text-white/70">Matter Mail</p>
        </div>
        <form
          className="px-4 pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSearch();
            props.onCloseMobile();
          }}
        >
          <label
            htmlFor="matter-search"
            className="text-xs font-semibold tracking-wide text-white/60 uppercase"
          >
            Search a matter
          </label>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3">
            <JusticeSearchIcon className="h-5 w-5 shrink-0 text-brass-300" />
            <input
              id="matter-search"
              value={props.query}
              onChange={(event) => props.onQueryChange(event.target.value)}
              placeholder="Number, client, address"
              className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/40"
              autoComplete="off"
            />
          </div>
          <button
            type="submit"
            className="mt-3 w-full rounded-xl bg-brass-300 py-2.5 text-sm font-semibold text-navy-950"
          >
            Search
          </button>
        </form>
        <div className="px-4 pt-5">
          <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">
            Microsoft 365
          </p>
          <p className="mt-2 text-xs leading-5 text-white/55">
            {props.status === null
              ? "Checking Microsoft 365…"
              : configured
                ? props.status?.signedIn
                  ? `Signed in as ${props.status.account}`
                  : "Sign in to read mail with Mail.Read and Mail.Read.Shared."
                : "Paste the Entra client ID in Settings, or in config.json, to search Microsoft 365."}
          </p>
          {configured && !props.status?.signedIn ? (
            <button
              type="button"
              onClick={props.onSignIn}
              className="mt-2 text-sm font-semibold text-brass-300 underline-offset-2 hover:underline"
            >
              Sign in with Microsoft
            </button>
          ) : null}
          {configured && props.status?.signedIn ? (
            <button
              type="button"
              onClick={props.onSignOut}
              className="mt-2 text-sm font-semibold text-brass-300"
            >
              Sign out
            </button>
          ) : null}
        </div>
        <div className="px-4 pt-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">
              Mailboxes
            </p>
            <button
              type="button"
              onClick={props.onOpenSettings}
              className="text-xs font-semibold text-brass-300"
            >
              Edit
            </button>
          </div>
          <ul className="mt-2 space-y-1">
            {props.mailboxes.map((mailbox) => {
              const checked = props.selected.some(
                (item) => item.toLowerCase() === mailbox.toLowerCase(),
              );
              return (
                <li key={mailbox}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/10">
                    <input
                      type="checkbox"
                      className="accent-brass-300"
                      checked={checked}
                      onChange={() => props.onToggleMailbox(mailbox)}
                    />
                    <span className="truncate text-sm">{mailboxShort(mailbox)}</span>
                    <span className="truncate text-xs text-white/40">{mailbox}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-4">
          <p className="text-xs font-semibold tracking-wide text-white/60 uppercase">Recent</p>
          {props.recent.length === 0 ? (
            <p className="mt-2 text-sm text-white/50">Searches you run will stay here.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {props.recent.map((item) => (
                <li key={`${item.query}-${item.at}`}>
                  <button
                    type="button"
                    onClick={() => {
                      props.onOpenRecent(item.query);
                      props.onCloseMobile();
                    }}
                    className="w-full rounded-xl px-2 py-2 text-left hover:bg-white/10"
                  >
                    <span className="block truncate text-sm font-semibold">{item.label}</span>
                    <span className="block truncate text-xs text-white/45">{item.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border-t border-white/10 px-5 py-4">
          <p className="flex items-start gap-2 text-xs leading-5 text-white/60">
            <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass-300" />
            <span>
              Read-only. {FIRM.shortName} never sends mail, never marks a message read, and never
              changes a mailbox.
            </span>
          </p>
        </div>
      </aside>
    </>
  );
}
