import { escapeHtml } from "@/lib/format";
import { normalizeText, stripHtml } from "@/lib/matterQuery";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "div",
  "span",
  "a",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "ul",
  "ol",
  "li",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "h1",
  "h2",
  "h3",
  "h4",
  "pre",
  "code",
  "hr",
]);

function sanitize(html: string): string {
  const document = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType !== 1) continue;
      const element = child as HTMLElement;
      const tag = element.tagName.toLowerCase();
      if (
        tag === "script" ||
        tag === "style" ||
        tag === "iframe" ||
        tag === "object" ||
        tag === "noscript"
      ) {
        element.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        walk(element);
        const parent = element.parentNode;
        while (element.firstChild) parent?.insertBefore(element.firstChild, element);
        element.remove();
        continue;
      }
      for (const attr of [...element.attributes]) {
        const name = attr.name.toLowerCase();
        const keepLink = tag === "a" && (name === "href" || name === "title");
        const keepCell = (tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan");
        if (!keepLink && !keepCell) element.removeAttribute(attr.name);
      }
      if (tag === "a") {
        const href = element.getAttribute("href") || "";
        if (!/^(https?:|mailto:)/i.test(href)) element.removeAttribute("href");
        element.setAttribute("rel", "noopener noreferrer");
        element.setAttribute("target", "_blank");
      }
      walk(element);
    }
  };
  walk(document.body);
  return document.body.innerHTML;
}

export function emailHtml(body: string, contentType: "html" | "text"): string {
  const source =
    contentType === "text" ? escapeHtml(body).replace(/\r\n|\n|\r/g, "<br>") : body;
  const clipped =
    source.length > 200_000
      ? `${source.slice(0, 200_000)}<p><em>Message truncated for display.</em></p>`
      : source;
  if (typeof DOMParser === "undefined") {
    return contentType === "text" ? clipped : escapeHtml(stripHtml(clipped));
  }
  try {
    return sanitize(clipped);
  } catch {
    return escapeHtml(stripHtml(clipped));
  }
}

export function highlightPlain(value: string, query: string): string {
  const escaped = escapeHtml(value);
  const tokens = [...new Set(normalizeText(query).split(" ").filter((token) => token.length >= 2))].sort(
    (left, right) => right.length - left.length,
  );
  if (tokens.length === 0) return escaped;
  const pattern = tokens.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return escaped.replace(new RegExp(pattern, "gi"), (match) => `<mark>${match}</mark>`);
}
