import { invoke, isTauri } from "@tauri-apps/api/core";
import { renderMarkdown, cn } from "@/lib/utils";

export const markdownBodyClassName = cn(
  "markdown-body text-sm text-foreground/90 leading-relaxed",
  "[&_.md-h1]:text-lg [&_.md-h1]:font-semibold [&_.md-h1]:mb-2 [&_.md-h1]:mt-3",
  "[&_.md-h2]:text-base [&_.md-h2]:font-semibold [&_.md-h2]:mb-2 [&_.md-h2]:mt-3",
  "[&_.md-h3]:text-sm [&_.md-h3]:font-semibold [&_.md-h3]:mb-1.5 [&_.md-h3]:mt-2",
  "[&_.md-p]:mb-2",
  "[&_.md-ul]:mb-2 [&_.md-ul]:pl-5 [&_.md-ul]:list-disc",
  "[&_.md-ol]:mb-2 [&_.md-ol]:pl-5 [&_.md-ol]:list-decimal",
  "[&_.md-ul_.md-ul]:mt-0.5 [&_.md-ul_.md-ul]:mb-0.5",
  "[&_.md-ol_.md-ol]:mt-0.5 [&_.md-ol_.md-ol]:mb-0.5",
  "[&_.md-ul_.md-ol]:mt-0.5 [&_.md-ol_.md-ul]:mt-0.5",
  "[&_.md-li]:mb-0.5",
  "[&_.md-blockquote]:mb-2 [&_.md-blockquote]:border-l-2 [&_.md-blockquote]:border-border [&_.md-blockquote]:pl-3 [&_.md-blockquote]:text-muted-foreground",
  "[&_.md-hr]:my-3 [&_.md-hr]:border-border",
  "[&_.md-code]:rounded [&_.md-code]:bg-secondary [&_.md-code]:px-1 [&_.md-code]:py-0.5 [&_.md-code]:text-xs [&_.md-code]:font-mono",
  "[&_.md-pre]:rounded-lg [&_.md-pre]:bg-secondary [&_.md-pre]:p-3 [&_.md-pre]:mb-2 [&_.md-pre]:overflow-x-auto [&_.md-pre]:text-xs [&_.md-pre]:font-mono",
  "[&_.md-link]:text-primary [&_.md-link]:underline [&_.md-link]:underline-offset-2 [&_.md-link]:cursor-pointer",
  "[&_del]:opacity-80",
);

export async function openMarkdownHref(href: string) {
  const url = href.trim();
  if (!/^https?:\/\//i.test(url)) return;
  if (typeof window !== "undefined" && isTauri()) {
    try {
      await invoke("open_external_url", { url });
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Read-only rendered markdown (snippets, static previews, reading mode). */
export function Markdown({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  return (
    <div
      className={cn(markdownBodyClassName, className)}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
      onClick={(e) => {
        const a = (e.target as HTMLElement | null)?.closest?.("a.md-link");
        if (!(a instanceof HTMLAnchorElement)) return;
        const href = a.getAttribute("href");
        if (!href) return;
        e.preventDefault();
        e.stopPropagation();
        void openMarkdownHref(href);
      }}
    />
  );
}
