/**
 * Tag names and ids survive open → save → open. Run with `npm test` from ui/.
 */
import { markdownToOutline, outlineToMarkdown } from "./outline-md";

function fail(msg: string): never {
  throw new Error(msg);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  if (left !== right) fail(`${msg}: ${left} vs ${right}`);
}

const SOURCE = `# Rusty notes

_Format: bpmanager-outline v2_

## Cache \`g_cache\`

### Pad counters \`active\` · \`thinkboard\` · \`cache\` \`t_pad\`

Keep counters apart.

_Tags: tag_thinkboard, tag_cache_

May use: t_measure

### Measure waits \`done\` · \`cache\` \`t_measure\`

_Tags: tag_cache_

## Notes

### Most useful \`n_useful\`

Read this first.

Linked tasks: t_pad
Linked tags: tag_cache
`;

const first = markdownToOutline(SOURCE);
const md1 = outlineToMarkdown(first);
const second = markdownToOutline(md1);
const md2 = outlineToMarkdown(second);

assertEqual(md2, md1, "markdown changed on resave");
assertEqual(
  second.tags.map((t) => [t.id, t.name]),
  [
    ["tag_thinkboard", "thinkboard"],
    ["tag_cache", "cache"],
  ],
  "tag names",
);
assertEqual(
  second.tasks.map((t) => [t.id, t.groupId, t.tagIds]),
  [
    ["t_pad", "g_cache", ["tag_thinkboard", "tag_cache"]],
    ["t_measure", "g_cache", ["tag_cache"]],
  ],
  "task ids",
);
assertEqual(second.notes?.map((n) => [n.id, n.tagIds]), [["n_useful", ["tag_cache"]]], "note ids");
for (const line of md2.split("\n").filter((l) => l.startsWith("#"))) {
  const ticks = line.split("`").filter((_, i) => i % 2 === 1);
  if (ticks.some((t) => t.startsWith("tag_"))) fail(`tag id written as a name: ${line}`);
}

console.log("outline-tags: ok");
