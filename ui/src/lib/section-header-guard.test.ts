/**
 * Guard: fold headers must use SectionHeader, not a handmade
 * Expand/Collapse chevron next to a name. Run with `npm test` from ui/.
 */
// @ts-nocheck — node:fs/path; this file is not a browser module.
import fs from "node:fs";
import path from "node:path";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

const SRC = path.join(process.cwd(), "src");
const SHARED = path.normalize("components/ui/section-header.tsx");

/** Genuine non-header chevrons. Keep short; each line needs a reason. */
const ALLOW: { file: string; reason: string }[] = [
  {
    file: "components/ui/select.tsx",
    reason: "Radix select trigger ChevronDown, not a fold header",
  },
  {
    file: "components/ui/hop-pager.tsx",
    reason: "Prev/next pager chevrons",
  },
  {
    file: "components/ui/hop-select.tsx",
    reason: "Prev/next hop chevrons",
  },
  {
    file: "components/groups/group-select.tsx",
    reason: "Popover trigger ChevronDown",
  },
  {
    file: "components/edit-panels-dialog.tsx",
    reason: "Systems rail show/hide (ChevronLeft/Right), not a list fold",
  },
  {
    file: "components/layout/project-switcher.tsx",
    reason: "Closed switcher trigger ChevronDown",
  },
  {
    file: "components/views/calendar-view.tsx",
    reason: "Month navigation chevrons",
  },
  {
    file: "components/views/planning-view.tsx",
    reason: "Checklist picker drill chevron and hop arrows",
  },
  {
    file: "components/views/notes-view.tsx",
    reason: "Link… popover trigger ChevronDown",
  },
  {
    file: "components/views/agent-bots-panel.tsx",
    reason: "Bot picker disclosure, not a System/Process header",
  },
  {
    file: "components/views/test-view.tsx",
    reason: "Studio accordion demo, not app data headers",
  },
  {
    file: "components/views/agent-checklist-creator.tsx",
    reason: "Move step up/down chevrons",
  },
  {
    file: "components/stories/story-switcher.tsx",
    reason: "Story dropdown trigger ChevronDown",
  },
  {
    file: "components/graph/quick-build-step-popup.tsx",
    reason: "System/Process select trigger ChevronDown",
  },
];

const allowSet = new Set(ALLOW.map((a) => path.normalize(a.file)));

function walk(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules") continue;
      walk(full, out);
    } else if (ent.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

const FOLD_ARIA =
  /aria-label=\{[^}]*\b(Expand|Collapse)\b|aria-label=["'`][^"'`]*\b(Expand|Collapse)\b/;
const FOLD_CHEVRON = /<(ChevronRight|ChevronDown)\b/;

const files = walk(SRC);
const offenders: string[] = [];

for (const full of files) {
  const rel = path.normalize(path.relative(SRC, full));
  if (rel === SHARED) continue;
  if (allowSet.has(rel)) continue;
  const src = fs.readFileSync(full, "utf8");
  if (FOLD_ARIA.test(src) && FOLD_CHEVRON.test(src)) {
    offenders.push(rel);
  }
}

assert(
  offenders.length === 0,
  `handmade fold header (Expand/Collapse aria + ChevronRight/Down). Use SectionHeader.\n  ${offenders.join("\n  ")}`,
);

const shared = path.join(SRC, SHARED);
assert(fs.existsSync(shared), "section-header.tsx must exist");
const sharedSrc = fs.readFileSync(shared, "utf8");
assert(
  /export function SectionHeader\b/.test(sharedSrc),
  "section-header.tsx must export SectionHeader",
);
assert(
  /export function SectionCount\b/.test(sharedSrc),
  "section-header.tsx must export SectionCount",
);

console.log("section-header-guard: ok");
