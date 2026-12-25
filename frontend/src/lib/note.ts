import DOMPurify from "dompurify";
import { marked } from "marked";
import type { Evidence } from "./api";

export interface NoteSource { n: number; id: string; evidence: Evidence }
export interface BuiltNote { html: string; sources: NoteSource[] }

const CITE = /\[((?:[EM]\d+)(?:\s*,\s*[EM]\d+)*)\]/g;

let hooked = false;
function ensureHook() {
  if (hooked) return;
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A") {
      node.setAttribute("rel", "noopener noreferrer");
      node.setAttribute("target", "_blank");
    }
  });
  hooked = true;
}

export function sanitizeMarkdown(markdown: string): string {
  ensureHook();
  return DOMPurify.sanitize(marked.parse(markdown, { gfm: true }) as string, {
    FORBID_TAGS: ["img", "style", "form", "input", "iframe", "button"],
    USE_PROFILES: { html: true },
  });
}

/**
 * Renders the note and turns [E3] / [M1] markers into numbered source links, in order of first use.
 * A marker whose id is not in the evidence list is shown as a red "?" instead of being trusted.
 */
export function buildNote(markdown: string, evidence: Record<string, Evidence>): BuiltNote {
  const tpl = document.createElement("template");
  tpl.innerHTML = sanitizeMarkdown(markdown);
  const numbering = new Map<string, number>();

  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  for (const node of nodes) {
    const text = node.nodeValue ?? "";
    CITE.lastIndex = 0;
    if (!CITE.test(text)) continue;
    CITE.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = CITE.exec(text))) {
      frag.append(text.slice(last, m.index));
      frag.append(citeElement(m[1].split(/\s*,\s*/), numbering, evidence));
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }

  const div = document.createElement("div");
  div.append(tpl.content);
  const sources = [...numbering.entries()].sort((a, b) => a[1] - b[1])
    .map(([id, n]) => ({ n, id, evidence: evidence[id] }));
  return { html: div.innerHTML, sources };
}

function citeElement(ids: string[], numbering: Map<string, number>, evidence: Record<string, Evidence>): HTMLElement {
  const nums: number[] = [];
  let missing = false;
  for (const id of ids) {
    if (!evidence[id]) { missing = true; continue; }
    if (!numbering.has(id)) numbering.set(id, numbering.size + 1);
    nums.push(numbering.get(id)!);
  }
  nums.sort((a, b) => a - b);
  const sup = document.createElement("sup");
  sup.className = "cite";
  nums.forEach((n, i) => {
    if (i) sup.append(",");
    const b = document.createElement("a");
    b.href = `#src-${n}`;
    b.className = "cite-link";
    b.dataset.src = String(n);
    b.setAttribute("aria-label", `Source ${n}`);
    b.textContent = String(n);
    sup.append(b);
  });
  if (missing) {
    if (nums.length) sup.append(",");
    const q = document.createElement("span");
    q.className = "cite-link unresolved";
    q.title = "The writer cited a source that is not in the evidence list.";
    q.textContent = "?";
    sup.append(q);
  }
  return sup;
}
