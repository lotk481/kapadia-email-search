export const FIRM = {
  legalName: "Law Offices of Tejas S. Kapadia, PC",
  shortName: "Kapadia Law",
};

export const DEFAULT_MAILBOXES = [
  "Tejas@kapadialaw.com",
  "support@kapadialaw.com",
  "attorney@kapadialaw.com",
];

export const TIME_ZONE = "America/New_York";

export const BASE_PATH = "/kapadia-email-search";

export const TENANT_FALLBACK = "7b34d04d-542a-4091-b880-d17f7750dea9";

export const GRAPH_SCOPES = [
  "https://graph.microsoft.com/User.Read",
  "https://graph.microsoft.com/Mail.Read",
  "https://graph.microsoft.com/Mail.Read.Shared",
];

export const STORAGE = {
  mailboxes: "kapadia.mailboxes.v1",
  recent: "kapadia.recent.v1",
  clientId: "kapadia.azureClientId.v1",
  token: "kapadia.graphAccessToken",
  expires: "kapadia.graphExpiresOn",
  account: "kapadia.graphAccount",
  authDialog: "kapadia.authDialog",
} as const;

export const EMAIL_RE = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
export const GUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value) && value.length <= 200;
}

export function isGuid(value: string): boolean {
  return GUID_RE.test(value.trim());
}

export function normalizeMailboxes(
  value: unknown,
  fallback: string[] = DEFAULT_MAILBOXES,
): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const seen = new Map<string, string>();
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!isEmail(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) seen.set(key, trimmed);
    if (seen.size >= 8) break;
  }
  return seen.size > 0 ? [...seen.values()] : [...fallback];
}

export function redirectUri(): string {
  if (typeof window === "undefined") {
    return "https://lotk481.github.io/kapadia-email-search/";
  }
  const origin = window.location.origin.replace(/\/$/, "");
  return `${origin}${BASE_PATH}/`;
}
