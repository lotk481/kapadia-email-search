"use client";

import { useEffect, useId, useState } from "react";
import { isEmail, isGuid } from "@/lib/firm";
import { CloseIcon } from "@/components/icons";

export function SettingsDialog(props: {
  open: boolean;
  mailboxes: string[];
  clientId: string;
  redirectUri: string;
  onClose: () => void;
  onSave: (value: { mailboxes: string[]; clientId: string }) => void;
  onReset: () => string[];
}) {
  const titleId = useId();
  const [mailboxes, setMailboxes] = useState(props.mailboxes);
  const [clientId, setClientId] = useState(props.clientId);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!props.open) return;
    setMailboxes(props.mailboxes);
    setClientId(props.clientId);
    setEntry("");
    setError("");
  }, [props.open, props.mailboxes, props.clientId]);

  useEffect(() => {
    if (!props.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open, props.onClose]);

  if (!props.open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-navy-950/50 p-4 sm:items-center"
      role="presentation"
    >
      <button
        className="absolute inset-0 cursor-default"
        aria-label="Close settings"
        onClick={props.onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-line bg-card p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="font-serif text-2xl text-navy-900">
              Mailboxes
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted">
              Search any combination of these Microsoft 365 mailboxes. The workspace only reads mail.
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded-full p-2 text-muted hover:bg-paper"
            aria-label="Close"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
        <label className="mt-5 block text-sm" htmlFor="entra-client-id">
          Entra application (client) ID
          <input
            id="entra-client-id"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            placeholder="00000000-0000-0000-0000-000000000000"
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 font-mono text-sm outline-none"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="mt-2 text-xs leading-5 text-muted">
          Saved in this browser. You can also set <span className="font-mono">clientId</span> in{" "}
          <span className="font-mono">config.json</span> or{" "}
          <span className="font-mono">NEXT_PUBLIC_AZURE_CLIENT_ID</span> at build time. Redirect URI
          to register: <span className="font-mono break-all">{props.redirectUri}</span>
        </p>
        {clientId.trim() && !isGuid(clientId) ? (
          <p className="mt-2 text-sm text-draft">
            Enter the client ID as a GUID from the Entra app registration.
          </p>
        ) : null}
        <ul className="mt-5 divide-y divide-line rounded-xl border border-line">
          {mailboxes.map((mailbox) => (
            <li key={mailbox} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="truncate text-sm font-medium text-ink">{mailbox}</span>
              <button
                type="button"
                className="text-sm text-brass-700 hover:underline disabled:text-muted"
                disabled={mailboxes.length === 1}
                onClick={() => setMailboxes(mailboxes.filter((item) => item !== mailbox))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            const next = entry.trim();
            if (!isEmail(next)) {
              setError("Enter a full email address.");
              return;
            }
            if (mailboxes.some((item) => item.toLowerCase() === next.toLowerCase())) {
              setError("That mailbox is already listed.");
              return;
            }
            if (mailboxes.length >= 8) {
              setError("Eight mailboxes is the limit for one search.");
              return;
            }
            setMailboxes([...mailboxes, next]);
            setEntry("");
            setError("");
          }}
        >
          <label className="sr-only" htmlFor="mailbox-entry">
            Add mailbox
          </label>
          <input
            id="mailbox-entry"
            value={entry}
            onChange={(event) => setEntry(event.target.value)}
            placeholder="name@kapadialaw.com"
            className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none"
            autoComplete="off"
          />
          <button
            type="submit"
            className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Add
          </button>
        </form>
        {error ? <p className="mt-2 text-sm text-draft">{error}</p> : null}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            className="text-sm font-medium text-navy-800 underline-offset-2 hover:underline"
            onClick={() => {
              setMailboxes(props.onReset());
              setError("");
            }}
          >
            Reset to firm mailboxes
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-navy-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (clientId.trim() && !isGuid(clientId)) {
                  setError("The Entra client ID must be a GUID.");
                  return;
                }
                props.onSave({ mailboxes, clientId: clientId.trim() });
              }}
              className="rounded-lg bg-brass-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Save settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
