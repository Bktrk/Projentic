# Agent guide: Projentic outlines

Each project is one `bpmanager-outline v2` markdown file. The app reloads only after a finished, parseable write. Real files are in `examples/`. The parser and writer are `crates/projentic-markdown/src/parse.rs` and `serialize.rs`.

## Header

```
# Title

_Exported: 2026-12-06T22:58:52.202Z_
_Format: bpmanager-outline v2_
```

`# Title` is required. Always write `_Format: bpmanager-outline v2_`. `_Exported:`, `_Version:` and `_Mode:` are optional; the writer emits them only when set. Optional preamble paragraphs may sit between the header and the first heading.

`_Mode: review_` or `_Mode: build_` says what the project is for. Review: gather, read and report; do not create or edit files or code. Build: you may create and edit files for the project. No line means review. Jobs and messages from the app also start with `[Project: <file>.md · Mode: …]`.

## Groups and tasks

```
## Group name `g_abc`

Optional group body.

Depends: g_other

### Task name `active` · `tag name` `t_xyz`

Optional task body.

_Tags: tag_abc_

Depends: t_other
Uses: t_tool
May use: t_maybe
```

Root groups are `##`. Nested groups use one more `#` (capped at 6). A heading is a group if it has children or a `g_…` id, including a group with no tasks yet.

Task headings are `### Name `status` · `tag name` `t_id``. On write, status is `active`, `in_progress`, or `done` (the parser also accepts `todo`, `completed`, and `in progress`).

Heading ticks are tag names, in the same order as `_Tags:` ids. `_Tags:` is italic, comma-separated ids; omit it when there are no tags. The parser pairs name and id by index when the two lists are the same length. Never put a tag id in a heading tick.

Edges are `Depends:`, `Uses:`, and `May use:` with comma-separated ids. Groups only use `Depends:`. The parser also accepts `Depends on`, `Utilizes`, and `May utilize`.

## Notes

```
## Notes

### Note title `n_abc`

Body.

Linked groups: g_abc
Linked tasks: t_xyz
Linked tags: tag_abc
```

`## Notes` has no id. Only leaf `###` headings under it become notes.

## Ids

Ids use `(g_|t_|tag_|n_)[a-z0-9]+`, are unique in the file, and must stay stable. Never rename, reuse, or drop an existing id. The parser keeps a well-formed `g_`, `t_`, `tag_`, or `n_` id as written and mints one only when it is missing or malformed.

## Sidecar and writes

The app owns `name.md.projentic.json` (due dates, graph pins, colors, checklists, settings). Do not write it, except you may set `tags[].name` for a tag that never appears as a heading name (for example a tag only linked from a note).

Write the markdown atomically: write a temp file in the same directory, then rename it over the target, so the watcher refreshes once on the finished file.

## Agent chat files (projentic-chat v1)

The Agent jobs panel keeps one chat per connected bot at `~/.local/share/projentic/chats/<slug>.md` (`$XDG_DATA_HOME` if set). The webhook `message` body carries the exact path as `chat_path`.

```
# Chat with Org
_Format: projentic-chat v1_

### user · 2026-12-07T01:40:00Z `m_1a2b3c4d`

hello

### bot · 2026-12-07T01:41:05Z `m_9f8e7d6c`

hi, multi-line is fine
```

- Heading: `### <user|bot> · <ISO-8601 UTC> `m_<8+ hex>``. The body runs until the next `### ` line.
- A body line starting with `### ` is written as `\### ` (each extra leading backslash is doubled).
- To reply, append one `bot` entry with a fresh id and rewrite the whole file atomically (temp file in the same dir, then rename). Never edit or reorder existing entries.
- The webhook `compress` action (`{action: "compress", chat_path, connection_id, sent_at, max_words}`) asks the bot to rewrite the whole file atomically as the header plus one `bot` entry (a short summary, at most `max_words`). The app does not write the chat md itself; the existing watcher picks up the rewrite.

## Report files (projentic-reports v1)

Each project md can have a log of bug reports and change requests in a sibling file, `<name>.reports.md` (`letsgetrusty.md` → `letsgetrusty.reports.md`, same folder). The app creates it only when a report is first saved. It never writes the project md for this, and saving a report sends nothing to a bot.

```
# Reports for letsgetrusty
_Format: projentic-reports v1_

### bug · 2026-12-07T01:40:00Z `r_1a2b3c4d`

Status: open
Task: Fix the parser (`t_abc123`)

**Parser drops the last task**

Markdown body, any length.

### change · 2026-12-07T01:52:10Z `r_9f8e7d6c`

Status: sent

**Wider task cards**

Body.
```

- Heading: `### <bug|change> · <ISO-8601 UTC> `r_<8+ hex>``. The body runs until the next `### ` line (a body line starting with `### ` is written as `\### `, like chat files).
- `Status: open|sent|done`. New reports are `open`; the app sets `sent` when it hands them to a bot. `Task: <title> (`t_…`)` is optional and links the task that was selected when the report was written.
- The title is the bold line (`**Title**`). Everything after it is the markdown body.
- Write the file atomically (temp file in the same directory, then rename).

**Process requests.** The Process requests button (Agent jobs page and the bots popup) sends the selected bot a job through the normal send path, so the `[Project: … · Mode: …]` header is attached. The text names the project md and the reports file path and includes the open reports. Then the app marks those reports `Status: sent`, so pressing it twice does not resend them.

After you handle the reports, clear the processed entries from `<name>.reports.md`, leaving only the two header lines (`# Reports for <project>` and `_Format: projentic-reports v1_`). Do that even in review mode: clearing the reports file is the one file edit review mode allows. Do not touch the project md unless the mode allows it. The watcher refreshes the app's list when the file changes, so an emptied file empties the list.
