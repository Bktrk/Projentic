const AMP = String.fromCharCode(38);

/** Escape text so it is safe to embed in HTML. */
export function escapeHtml(src: string): string {
  return src
    .replace(/&/g, AMP + "amp;")
    .replace(/</g, AMP + "lt;")
    .replace(/>/g, AMP + "gt;")
    .replace(/"/g, AMP + "quot;")
    .replace(/'/g, AMP + "#39;");
}

function safeHref(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

function inlineFormat(s: string): string {
  let out = s;
  out = out.replace(/`([^`]+)`/g, '<code class="md-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
    const decoded = String(href)
      .replaceAll(AMP + "amp;", AMP)
      .replaceAll(AMP + "quot;", '"')
      .replaceAll(AMP + "#39;", "'")
      .replaceAll(AMP + "lt;", "<")
      .replaceAll(AMP + "gt;", ">");
    const url = safeHref(decoded);
    if (!url) return String(label);
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="md-link">${label}</a>`;
  });
  out = out.replace(/\[ \] /g, '<span class="md-check">☐ </span>');
  out = out.replace(/\[x\] /gi, '<span class="md-check">☑ </span>');
  return out;
}

type ListStackItem = { type: "ul" | "ol"; depth: number };

/**
 * Markdown → safe HTML with nested lists (2 spaces per indent level).
 * No raw HTML pass-through.
 */
export function renderMarkdown(src: string): string {
  if (!src) return "";

  const fences: string[] = [];
  let text = src.replace(/```([\s\S]*?)```/g, (_m, code) => {
    const i = fences.length;
    fences.push(
      `<pre class="md-pre"><code>${escapeHtml(String(code).trim())}</code></pre>`,
    );
    return `\n\n%%FENCE${i}%%\n\n`;
  });

  text = escapeHtml(text);

  const lines = text.split("\n");
  const out: string[] = [];
  const listStack: ListStackItem[] = [];
  let para: string[] = [];

  const flushPara = () => {
    if (!para.length) return;
    out.push(`<p class="md-p">${inlineFormat(para.join("<br/>"))}</p>`);
    para = [];
  };

  const closeAllLists = () => {
    while (listStack.length) {
      const top = listStack.pop()!;
      out.push(top.type === "ul" ? "</ul>" : "</ol>");
    }
  };

  const listMatch = (line: string) => {
    const m = line.match(/^(\s*)([-+*]|\d+[.)])\s+(.*)$/);
    if (!m) return null;
    const depth = Math.floor(m[1].length / 2);
    const ordered = /^\d+[.)]$/.test(m[2]);
    return { depth, ordered, body: m[3] };
  };

  for (const line of lines) {
    const fence = line.match(/^%%FENCE(\d+)%%$/);
    if (fence) {
      flushPara();
      closeAllLists();
      out.push(fences[Number(fence[1])] ?? "");
      continue;
    }

    if (/^### (.+)$/.test(line)) {
      flushPara();
      closeAllLists();
      out.push(`<h3 class="md-h3">${inlineFormat(line.replace(/^### /, ""))}</h3>`);
      continue;
    }
    if (/^## (.+)$/.test(line)) {
      flushPara();
      closeAllLists();
      out.push(`<h2 class="md-h2">${inlineFormat(line.replace(/^## /, ""))}</h2>`);
      continue;
    }
    if (/^# (.+)$/.test(line)) {
      flushPara();
      closeAllLists();
      out.push(`<h1 class="md-h1">${inlineFormat(line.replace(/^# /, ""))}</h1>`);
      continue;
    }
    if (line.startsWith("&gt;")) {
      flushPara();
      closeAllLists();
      const body = line.replace(/^(&gt;\s?)+/, "");
      out.push(
        `<blockquote class="md-blockquote">${inlineFormat(body)}</blockquote>`,
      );
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushPara();
      closeAllLists();
      out.push('<hr class="md-hr"/>');
      continue;
    }

    const lm = listMatch(line);
    if (lm) {
      flushPara();
      const want: "ul" | "ol" = lm.ordered ? "ol" : "ul";
      while (
        listStack.length &&
        (listStack[listStack.length - 1].depth > lm.depth ||
          (listStack[listStack.length - 1].depth === lm.depth &&
            listStack[listStack.length - 1].type !== want))
      ) {
        const top = listStack.pop()!;
        out.push(top.type === "ul" ? "</ul>" : "</ol>");
      }
      if (
        !listStack.length ||
        listStack[listStack.length - 1].depth < lm.depth
      ) {
        out.push(want === "ul" ? '<ul class="md-ul">' : '<ol class="md-ol">');
        listStack.push({ type: want, depth: lm.depth });
      }
      out.push(`<li class="md-li">${inlineFormat(lm.body)}</li>`);
      continue;
    }

    if (line.trim() === "") {
      flushPara();
      closeAllLists();
      continue;
    }

    closeAllLists();
    para.push(line);
  }

  flushPara();
  closeAllLists();
  return out.join("");
}
