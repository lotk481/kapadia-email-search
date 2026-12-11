import {
  BASE_PATH,
  GRAPH_SCOPES,
  STORAGE,
  TENANT_FALLBACK,
  isGuid,
  redirectUri,
} from "@/lib/firm";
import { clearSearchCache } from "@/lib/graphSearch";

type PublicConfig = {
  clientId?: string;
  tenantId?: string;
};

type TokenResult = {
  accessToken: string;
  account?: { username?: string; name?: string } | null;
  expiresOn?: Date | null;
};

type MsalAccount = { username?: string; name?: string };

type MsalApp = {
  initialize?: () => Promise<void>;
  getAllAccounts: () => MsalAccount[];
  acquireTokenSilent: (request: {
    scopes: string[];
    account: MsalAccount;
  }) => Promise<TokenResult>;
  acquireTokenPopup: (request: { scopes: string[] }) => Promise<TokenResult>;
  loginRedirect: (request: { scopes: string[] }) => Promise<void>;
  handleRedirectPromise: () => Promise<TokenResult | null>;
  logoutPopup: (request: { account: MsalAccount }) => Promise<void>;
};

type MsalModule = {
  PublicClientApplication: new (config: unknown) => MsalApp;
  createNestablePublicClientApplication?: (config: unknown) => Promise<MsalApp>;
};

type OfficeDialog = {
  addEventHandler: (event: string, handler: (arg: { message?: string }) => void) => void;
  close: () => void;
};

type OfficeUi = {
  displayDialogAsync: (
    url: string,
    options: { height: number; width: number },
    callback: (result: {
      status: string;
      value?: OfficeDialog;
      error?: { message?: string };
    }) => void,
  ) => void;
  messageParent?: (message: string) => void;
};

let appPromise: Promise<MsalApp> | null = null;
let appClientId = "";
let configPromise: Promise<PublicConfig> | null = null;

export function loadPublicConfig(): Promise<PublicConfig> {
  if (typeof window === "undefined") return Promise.resolve({});
  if (!configPromise) {
    configPromise = fetch(`${BASE_PATH}/config.json`, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<PublicConfig>) : {}))
      .catch(() => ({}));
  }
  return configPromise;
}

export async function resolveClientId(): Promise<string> {
  if (typeof window === "undefined") return "";
  const stored = window.localStorage.getItem(STORAGE.clientId)?.trim() || "";
  if (isGuid(stored)) return stored;
  const fromEnv = process.env.NEXT_PUBLIC_AZURE_CLIENT_ID?.trim() || "";
  if (isGuid(fromEnv)) return fromEnv;
  const config = await loadPublicConfig();
  const fromFile = config.clientId?.trim() || "";
  return isGuid(fromFile) ? fromFile : "";
}

async function tenantId(): Promise<string> {
  const config = await loadPublicConfig();
  const tenant = config.tenantId?.trim() || "";
  return isGuid(tenant) ? tenant : TENANT_FALLBACK;
}

export function resetAuthClient(): void {
  appPromise = null;
  appClientId = "";
}

async function msalApp(clientId: string): Promise<MsalApp> {
  if (appPromise && appClientId === clientId) return appPromise;
  appClientId = clientId;
  appPromise = (async () => {
    const msal = (await import("@azure/msal-browser")) as unknown as MsalModule;
    const config = {
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${await tenantId()}`,
        redirectUri: redirectUri(),
      },
      cache: { cacheLocation: "localStorage" },
    };
    try {
      if (msal.createNestablePublicClientApplication) {
        return await msal.createNestablePublicClientApplication(config);
      }
    } catch {
      /* Fall back to the standard public client outside an Office dialog. */
    }
    const created = new msal.PublicClientApplication(config);
    await created.initialize?.();
    return created;
  })();
  return appPromise;
}

function accountLabel(result: TokenResult): string {
  return result.account?.username || result.account?.name || "Microsoft 365";
}

function storeToken(result: TokenResult): { account: string; accessToken: string } {
  const account = accountLabel(result);
  const expires = result.expiresOn?.getTime() ?? Date.now() + 45 * 60 * 1000;
  sessionStorage.setItem(STORAGE.token, result.accessToken);
  sessionStorage.setItem(STORAGE.expires, String(expires));
  sessionStorage.setItem(STORAGE.account, account);
  return { account, accessToken: result.accessToken };
}

export function storedAccount(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(STORAGE.account);
}

function officeUi(): OfficeUi | undefined {
  const office = (window as unknown as { Office?: { context?: { ui?: OfficeUi } } }).Office;
  return office?.context?.ui;
}

async function signInWithDialog(): Promise<{ account: string; accessToken: string }> {
  const ui = officeUi();
  if (!ui?.displayDialogAsync) {
    throw new Error("Outlook could not open the Microsoft sign-in window.");
  }
  const office = (
    window as unknown as {
      Office?: {
        EventType?: { DialogMessageReceived?: string; DialogEventReceived?: string };
        AsyncResultStatus?: { Succeeded?: string };
      };
    }
  ).Office;
  const messageEvent = office?.EventType?.DialogMessageReceived || "dialogMessageReceived";
  const closeEvent = office?.EventType?.DialogEventReceived || "dialogEventReceived";
  const succeeded = office?.AsyncResultStatus?.Succeeded || "succeeded";
  return new Promise((resolve, reject) => {
    ui.displayDialogAsync(`${redirectUri()}#start-auth`, { height: 60, width: 40 }, (result) => {
      if (result.status !== succeeded || !result.value) {
        reject(new Error(result.error?.message || "Outlook could not open the Microsoft sign-in window."));
        return;
      }
      const dialog = result.value;
      dialog.addEventHandler(messageEvent, (event) => {
        dialog.close();
        if (!event.message) {
          reject(new Error("Microsoft sign-in did not return an account."));
          return;
        }
        try {
          const payload = JSON.parse(event.message) as {
            account?: string;
            accessToken?: string;
            expiresOn?: number;
          };
          const accessToken = payload.accessToken || sessionStorage.getItem(STORAGE.token) || "";
          const account = payload.account || sessionStorage.getItem(STORAGE.account) || "";
          if (!accessToken) {
            reject(
              new Error(
                "Microsoft sign-in did not return a token. Confirm the redirect URI in Entra ID.",
              ),
            );
            return;
          }
          sessionStorage.setItem(STORAGE.token, accessToken);
          sessionStorage.setItem(STORAGE.account, account);
          if (payload.expiresOn) sessionStorage.setItem(STORAGE.expires, String(payload.expiresOn));
          resolve({ account, accessToken });
        } catch {
          reject(new Error("Microsoft sign-in returned an unreadable response."));
        }
      });
      dialog.addEventHandler(closeEvent, () => {
        reject(new Error("Microsoft sign-in was closed before it finished."));
      });
    });
  });
}

export async function completeRedirectSignIn(): Promise<string | null> {
  const clientId = await resolveClientId();
  if (!clientId) return storedAccount();
  if (window.location.hash.startsWith("#start-auth")) {
    sessionStorage.setItem(STORAGE.authDialog, "1");
    const app = await msalApp(clientId);
    await app.loginRedirect({ scopes: [...GRAPH_SCOPES] });
    return null;
  }
  const app = await msalApp(clientId);
  const result = await app.handleRedirectPromise();
  if (result?.accessToken) {
    const stored = storeToken(result);
    if (sessionStorage.getItem(STORAGE.authDialog) === "1") {
      sessionStorage.removeItem(STORAGE.authDialog);
      try {
        officeUi()?.messageParent?.(
          JSON.stringify({
            account: stored.account,
            accessToken: stored.accessToken,
            expiresOn: Number(sessionStorage.getItem(STORAGE.expires) || "0"),
          }),
        );
      } catch {
        /* The dialog host may already be closing. */
      }
    }
    return stored.account;
  }
  return storedAccount();
}

export async function signIn(): Promise<{ account: string; accessToken: string }> {
  const clientId = await resolveClientId();
  if (!clientId) {
    throw new Error("Add the Entra application client ID in Settings or config.json.");
  }
  const app = await msalApp(clientId);
  const existing = app.getAllAccounts()[0];
  if (existing) {
    try {
      return storeToken(await app.acquireTokenSilent({ scopes: [...GRAPH_SCOPES], account: existing }));
    } catch {
      /* Interactive sign-in is still required. */
    }
  }
  try {
    return storeToken(await app.acquireTokenPopup({ scopes: [...GRAPH_SCOPES] }));
  } catch (error) {
    if (officeUi()?.displayDialogAsync) return signInWithDialog();
    throw error instanceof Error ? error : new Error("Microsoft sign-in failed.");
  }
}

export async function getAccessToken(): Promise<string> {
  const expires = Number(sessionStorage.getItem(STORAGE.expires) || "0");
  const cached = sessionStorage.getItem(STORAGE.token);
  if (cached && expires > Date.now() + 60_000) return cached;
  const clientId = await resolveClientId();
  if (!clientId) {
    throw new Error("Add the Entra application client ID in Settings or config.json.");
  }
  const app = await msalApp(clientId);
  const account = app.getAllAccounts()[0];
  if (!account) throw new Error("Sign in to Microsoft 365 to search these mailboxes.");
  return storeToken(await app.acquireTokenSilent({ scopes: [...GRAPH_SCOPES], account })).accessToken;
}

export async function signOut(): Promise<void> {
  sessionStorage.removeItem(STORAGE.token);
  sessionStorage.removeItem(STORAGE.expires);
  sessionStorage.removeItem(STORAGE.account);
  clearSearchCache();
  try {
    const clientId = await resolveClientId();
    if (clientId) {
      const app = await msalApp(clientId);
      const account = app.getAllAccounts()[0];
      if (account) await app.logoutPopup({ account });
    }
  } catch {
    /* Local sign-out still stands if the popup is dismissed. */
  }
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("msal.")) localStorage.removeItem(key);
  }
  resetAuthClient();
}
