export type Direction = "inbound" | "outbound" | "draft";

export type Person = {
  name: string;
  address: string;
};

export type Attachment = {
  id: string;
  name: string;
  contentType: string;
  size: number;
};

export type MailMessage = {
  id: string;
  internetMessageId?: string;
  conversationId: string;
  mailbox: string;
  mailboxes: string[];
  subject: string;
  from: Person;
  to: Person[];
  cc: Person[];
  receivedDateTime: string;
  sentDateTime?: string;
  isDraft: boolean;
  hasAttachments: boolean;
  attachments: Attachment[];
  bodyPreview: string;
  bodyContentType: "html" | "text";
  body: string;
  bodyLoaded: boolean;
  webLink?: string;
};

export type ThreadGroup = {
  conversationId: string;
  subject: string;
  participants: Person[];
  mailboxes: string[];
  messageCount: number;
  hasAttachments: boolean;
  latestSnippet: string;
  latestDateTime: string;
  earliestDateTime: string;
  messages: MailMessage[];
};

export type DayGroup = {
  dateKey: string;
  label: string;
  messages: MailMessage[];
};

export type ResultFilters = {
  directions: Direction[];
  attachmentsOnly: boolean;
  dateFrom: string;
  dateTo: string;
  text: string;
};

export type RecentSearch = {
  query: string;
  label: string;
  detail: string;
  at: string;
};

export type AuthStatus = {
  graphConfigured: boolean;
  signedIn: boolean;
  account: string | null;
  clientId: string;
};

export type MatterQuery = {
  raw: string;
  matterNumbers: string[];
  addresses: { number: string; street: string }[];
  terms: string[];
};

export type SearchOutcome = {
  messages: MailMessage[];
  truncated: boolean;
  warning?: string;
};
