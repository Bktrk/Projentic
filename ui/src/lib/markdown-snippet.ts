/** Strip markdown syntax for one-line snippets (search, cards). */
export function markdownStrip(src: string): string {
  if (!src) return "";
  let s = src;
  s = s.replace(/```[\s\S]*?```/g, " ");
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/^#{1,3}\s+/gm, "");
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/\*([^*]+)\*/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  s = s.replace(/^[-*]\s+/gm, "");
  s = s.replace(/\[x?\]\s+/gi, "");
  s = s.replace(/\s+/g, " ");
  return s.trim();
}

/** Plain-text excerpt for compact UI (lists, search hints). */
export function markdownSnippet(src: string, maxLen = 48): string {
  const plain = markdownStrip(src);
  if (!plain) return "";
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trimEnd()}…`;
}
