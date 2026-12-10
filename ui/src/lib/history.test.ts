/**
 * App-wide undo/redo through the real store and serializer. `npm test` from ui/.
 * Each step: do it, undo (state and md byte-equal to before), redo (byte-equal
 * to after, same ids), then optionally undo again to follow Berk's sequence.
 */
import { useStore } from "@/lib/store";
import { outlineToMarkdown } from "@/lib/outline-md";
import { parseSaveText } from "@/lib/save-io";
import { applyOutlineHardReplace } from "@/lib/outside-change-apply";
import {
  HISTORY_LIMIT,
  beginExternalEdit,
  canRedo,
  endExternalEdit,
  historyLabels,
  redo,
  setHistoryClock,
  setHistoryEnabled,
  sliceOf,
  undo,
  untracked,
} from "@/lib/history";
import { ACTION_LABELS } from "@/lib/history-actions";
import { isTextEditingTarget, undoChord } from "@/lib/use-undo-hotkey";

let clock = 1_000_000;
setHistoryClock(() => clock);
const tick = (ms = 1000) => {
  clock += ms;
};

function fail(msg: string): never {
  throw new Error(msg);
}
function ok(cond: unknown, msg: string) {
  if (!cond) fail(msg);
}
function eq<T>(a: T, b: T, msg: string) {
  const l = JSON.stringify(a);
  const r = JSON.stringify(b);
  if (l !== r) fail(`${msg}\n  got:  ${l}\n  want: ${r}`);
}

const S = () => useStore.getState();
let passed = 0;

// exportOutline stamps `_Exported:` with the current time on every call; drop that one line.
const mdOf = (pid: string) =>
  outlineToMarkdown(S().exportOutline(pid)).replace(/^_Exported: .*_\n/m, "");
const snap = (pid: string) => ({ slice: JSON.stringify(sliceOf(S(), pid)), md: mdOf(pid) });
const task = (id: string) => S().tasks.find((t) => t.id === id);
const note = (id: string) => S().notes.find((n) => n.id === id);
const undoDepth = (pid: string) => historyLabels(pid).undo.length;

/** Do → undo → redo, with exact state + md checks. `keepUndone` ends undone (Berk's "undo X"). */
function check<T>(
  pid: string,
  name: string,
  label: string,
  run: () => T,
  opts: { after?: (r: T) => void; undone?: (r: T) => void; keepUndone?: boolean } = {},
): T {
  tick();
  const before = snap(pid);
  const depth = undoDepth(pid);
  const result = run();
  const after = snap(pid);
  ok(after.slice !== before.slice, `${name}: action changed nothing`);
  eq(undoDepth(pid), depth + 1, `${name}: one undo step`);
  opts.after?.(result);
  tick();
  eq(undo(), label, `${name}: undo label`);
  eq(snap(pid).slice, before.slice, `${name}: undo restores state exactly`);
  eq(snap(pid).md, before.md, `${name}: undo restores md byte-for-byte`);
  opts.undone?.(result);
  ok(canRedo(pid), `${name}: redo available`);
  tick();
  eq(redo(), label, `${name}: redo label`);
  eq(snap(pid).slice, after.slice, `${name}: redo restores state with same ids`);
  eq(snap(pid).md, after.md, `${name}: redo restores md byte-for-byte`);
  opts.after?.(result);
  if (opts.keepUndone) {
    tick();
    undo();
    eq(snap(pid).slice, before.slice, `${name}: final undo`);
  }
  passed += 1;
  console.log(`  ok  ${name}${opts.keepUndone ? " (left undone)" : ""}`);
  return result;
}

// Optional: dump workspace payloads for the Rust save round-trip test (cargo test).
const fixtureDir: string | undefined =
  (globalThis as any).process?.env?.PROJENTIC_UNDO_FIXTURE_DIR ??
  (globalThis as any).process?.env?.BPP_UNDO_FIXTURE_DIR;
const nodeFs = "node:fs";
const fs: any = fixtureDir ? await import(nodeFs) : null;
function writeFixture(name: string) {
  if (!fixtureDir) return;
  fs.mkdirSync(fixtureDir, { recursive: true });
  const partialize = useStore.persist.getOptions().partialize!;
  fs.writeFileSync(
    `${fixtureDir}/${name}.json`,
    JSON.stringify({ state: partialize(S()), version: 0 }),
  );
}

// Every store action is classified (tsc enforces the Record; this catches extras).
{
  const actions = Object.keys(S()).filter((k) => typeof (S() as any)[k] === "function");
  const missing = actions.filter((a) => !(a in ACTION_LABELS));
  eq(missing, [], "store actions missing from ACTION_LABELS");
  eq(Object.keys(ACTION_LABELS).filter((a) => !actions.includes(a)), [], "stale ACTION_LABELS keys");
}

setHistoryEnabled(true);
const pid = S().createProject("Undo demo");
S().setActiveProject(pid);
eq(undoDepth(pid), 0, "creating a project is not a step");
untracked(() => S().updateProject(pid, { markdownExportedAt: "2026-12-06T12:00:00.000Z" }));
eq(undoDepth(pid), 0, "untracked writes are not steps");

console.log("berk's sequence:");
// 1. make group, undo group, make group
check(pid, "1a make group / undo group", "add process", () => S().createGroup(pid, "Group A")!, {
  after: (g) => ok(S().groups.some((x) => x.id === g) && mdOf(pid).includes("Group A"), "group present"),
  undone: (g) => ok(!S().groups.some((x) => x.id === g) && !mdOf(pid).includes("Group A"), "group gone"),
  keepUndone: true,
});
tick();
const gA = S().createGroup(pid, "Group A")!;
ok(!canRedo(pid), "1b new action clears redo");
ok(mdOf(pid).includes("Group A"), "1b group made again");
console.log("  ok  1b make group again (redo cleared)");

// 2. make task, undo task, make task
check(pid, "2a make task / undo task", "add step", () => S().createTask(pid, { name: "Task 1", groupId: gA })!, {
  after: (t) => ok(task(t) && mdOf(pid).includes("Task 1"), "task present"),
  undone: (t) => {
    ok(!task(t) && !mdOf(pid).includes("Task 1"), "task gone");
    eq(S().selectedTaskId, null, "selection of an undone task is cleared");
  },
  keepUndone: true,
});
tick();
const t1 = S().createTask(pid, { name: "Task 1", groupId: gA })!;
ok(!canRedo(pid), "2b redo cleared");

// 3. make tag, undo tag, make tag
check(pid, "3a make tag / undo tag", "add tag", () => S().createTag(pid, "urgent"), {
  after: (tag) => ok(S().tags.some((x) => x.id === tag), "tag present"),
  undone: (tag) => ok(!S().tags.some((x) => x.id === tag), "tag gone"),
  keepUndone: true,
});
tick();
const tagU = S().createTag(pid, "urgent");

// 4. add tag to task, undo
check(pid, "4 add tag to task / undo", "change step tags", () => S().updateTask(t1, { tagIds: [tagU] }), {
  after: () => ok(mdOf(pid).includes("`urgent`"), "tag on task in md"),
  undone: () => {
    eq(task(t1)!.tagIds, [], "tag detached");
    ok(S().tags.some((x) => x.id === tagU), "tag still exists");
    ok(!mdOf(pid).includes("`urgent`"), "tag name not on the task heading");
  },
  keepUndone: true,
});

// 5. make task 2
const t2 = check(pid, "5 make task 2", "add step", () => S().createTask(pid, { name: "Task 2", groupId: gA })!);

// 6. relationship task1 -> task2, undo
check(
  pid,
  "6 relationship task1->task2 / undo",
  "change relationship",
  () => S().updateTask(t2, { dependsOnIds: [t1], utilizeIds: [], mayUtilizeIds: [] }),
  {
    after: () => eq(task(t2)!.dependsOnIds, [t1], "edge present"),
    undone: () => eq(task(t2)!.dependsOnIds, [], "edge gone"),
    keepUndone: true,
  },
);

console.log("tasks:");
check(pid, "rename task (typing burst = one step)", "rename step", () => {
  for (const name of ["T", "Ta", "Tas", "Task", "Task one"]) {
    S().updateTask(t1, { name });
    tick(120);
  }
}, {
  after: () => eq(task(t1)!.name, "Task one", "renamed"),
  undone: () => eq(task(t1)!.name, "Task 1", "name back"),
});
check(pid, "edit description", "edit description", () => S().updateTask(t1, { description: "body text" }));
check(pid, "status toggle", "change status", () => S().setTaskStatus(t1, "completed"), {
  after: () => eq(task(t1)!.status, "completed", "done"),
  undone: () => eq(task(t1)!.status, "active", "active again"),
});
check(pid, "kanban column move", "move card", () => S().moveTaskKanban(t1, "in_progress"), {
  after: () => eq(task(t1)!.kanbanColumn, "in_progress", "moved"),
  undone: () => eq(task(t1)!.kanbanColumn, "done", "back in done (task was completed)"),
});
check(pid, "due date", "set due date", () => S().updateTask(t1, { dueDate: "2026-12-24" }), {
  undone: () => eq(task(t1)!.dueDate, null, "no due date"),
});
check(pid, "gallery image", "change image", () => S().attachCompletionImage(t1, "data:image/png;base64,AAAA"), {
  undone: () => eq(task(t1)!.completionImage, null, "no image"),
});
const gB = check(pid, "make group B", "add process", () => S().createGroup(pid, "Group B")!);
check(pid, "move task between groups (regroup)", "move step", () => S().updateTask(t1, { groupId: gB }), {
  after: () => eq(task(t1)!.groupId, gB, "in B"),
  undone: () => eq(task(t1)!.groupId, gA, "back in A"),
});
check(pid, "reorder tasks", "reorder steps", () => S().reorderTasks([t2, t1]));
check(pid, "uses link", "change relationship", () => S().updateTask(t1, { utilizeIds: [t2] }));
check(pid, "may-use link", "change relationship", () => S().updateTask(t1, { mayUtilizeIds: [t2] }));

console.log("delete task with edges, tags and note links:");
tick();
S().updateTask(t2, { dependsOnIds: [t1] });
tick();
S().updateTask(t1, { tagIds: [tagU] });
tick();
const nLink = S().createNote(pid, "Linked note");
tick();
S().updateNote(nLink, { taskIds: [t1] });
check(pid, "delete task", "delete step", () => S().deleteTask(t1), {
  after: () => {
    ok(!task(t1), "task gone");
    eq(task(t2)!.dependsOnIds, [], "edge dropped");
    eq(note(nLink)!.taskIds, [], "note link dropped");
    ok(S().deletedTasks.some((d) => d.id === t1), "in trash");
  },
  undone: () => {
    eq(task(t1)!.id, t1, "same task id back");
    eq(task(t1)!.tagIds, [tagU], "tags back");
    eq(task(t2)!.dependsOnIds, [t1], "edge back");
    eq(note(nLink)!.taskIds, [t1], "note link back");
    ok(!S().deletedTasks.some((d) => d.id === t1), "trash empty");
  },
});
writeFixture("after-delete-redo");
tick();
undo(); // bring t1 back for the rest
ok(task(t1), "t1 restored");
writeFixture("after-delete-undo");
const t3 = check(pid, "make task 3", "add step", () => S().createTask(pid, { name: "Task 3", groupId: gA })!);
check(pid, "delete tasks (multi)", "delete steps", () => S().deleteTasks([t3]));
tick();
S().deleteTask(t3);
check(pid, "recover task from trash", "recover step", () => S().recoverTask(t3));
tick();
S().deleteTask(t3);
check(pid, "empty trash item", "empty trash item", () => S().permanentlyDeleteTask(t3), {
  undone: () => ok(S().deletedTasks.some((d) => d.id === t3), "back in trash"),
});
tick();
S().permanentlyDeleteTask(t3);
const t4 = S().createTask(pid, { name: "Task 4", groupId: gA })!;
tick();
S().deleteTask(t4);
check(pid, "recover all", "recover all", () => S().recoverAllDeleted(pid));
tick();
S().deleteTask(t4);
check(pid, "empty trash", "empty trash", () => S().permanentlyDeleteAll(pid));
check(pid, "multi-select status", "change status", () => S().setTasksStatus([t1, t2], "completed"));
check(pid, "multi-select edit", "change step tags", () => S().updateTasks([t1, t2], { tagIds: [] }));

console.log("tags:");
check(pid, "rename tag", "edit tag", () => S().updateTag(tagU, { name: "hot" }));
const tagB = check(pid, "make tag 2", "add tag", () => S().createTag(pid, "later"));
check(pid, "reorder tags", "reorder tags", () => S().reorderTags(pid, [tagB, tagU]));
tick();
S().updateTask(t2, { tagIds: [tagU] });
check(pid, "delete tag (detaches from tasks)", "delete tag", () => S().deleteTag(tagU), {
  undone: () => {
    ok(S().tags.some((t) => t.id === tagU), "tag back, same id");
    eq(task(t2)!.tagIds, [tagU], "task tag back");
  },
});

console.log("groups:");
check(pid, "rename group", "edit process", () => S().updateGroup(gB, { name: "Group Bee" }));
const gSub = check(pid, "make subgroup", "add process", () => S().createGroup(pid, "Sub", gA)!);
check(pid, "move group (nest)", "move process", () => S().moveGroup(gSub, gB));
check(pid, "group relink (group depends on group)", "edit process", () => S().updateGroup(gB, { dependsOnIds: [gA] }));
check(pid, "delete group", "delete process", () => S().deleteGroup(gB), {
  undone: () => {
    ok(S().groups.some((g) => g.id === gB), "group back, same id");
    eq(task(t1)!.groupId, gB, "its tasks back in it");
  },
});

tick();
undo(); // keep Group B and its tasks for the rest
ok(task(t1), "t1 back with its group");

console.log("graph:");
check(pid, "node drag (60 moves = one step)", "move node", () => {
  for (let i = 0; i < 60; i += 1) {
    S().setTaskGraphPos(t1, 100 + i, 50 + i);
    tick(16);
  }
}, {
  after: () => eq([task(t1)!.graphX, task(t1)!.graphY], [159, 109], "final pos"),
  undone: () => eq([task(t1)!.graphX, task(t1)!.graphY], [null, null], "unpinned"),
});
tick();
S().setTaskGraphPos(t1, 10, 10);
check(pid, "unpin node", "unpin node", () => S().setTaskGraphPos(t1, null, null));
check(pid, "group node drag", "move process node", () => {
  for (let i = 0; i < 10; i += 1) {
    S().setGroupGraphPos(gB, i, i);
    tick(16);
  }
});
tick();
const twoDrags = undoDepth(pid);
S().setTaskGraphPos(t2, 1, 1);
tick(16);
S().setTaskGraphPos(t2, 2, 2);
tick(1000);
S().setTaskGraphPos(t2, 3, 3);
eq(undoDepth(pid), twoDrags + 2, "drags separated by a pause are two steps");
console.log("  ok  separate drags stay separate steps");

console.log("notes:");
const n1 = check(pid, "create note", "add note", () => S().createNote(pid, "Idea"), {
  after: (n) => ok(mdOf(pid).includes("Idea"), "note in md"),
  undone: (n) => {
    ok(!note(n), "note gone");
    eq(S().selectedNoteId, null, "note selection cleared");
  },
});
check(pid, "rename note", "edit note", () => {
  for (const title of ["I", "Id", "Ide", "Idea two"]) {
    S().updateNote(n1, { title });
    tick(100);
  }
}, { undone: () => eq(note(n1)!.title, "Idea", "title back") });
check(pid, "edit note body (typing burst = one step)", "edit note", () => {
  let body = "";
  for (const ch of "hello world") {
    body += ch;
    S().updateNote(n1, { content: body });
    tick(80);
  }
}, {
  after: () => ok(mdOf(pid).includes("hello world"), "body in md"),
  undone: () => eq(note(n1)!.content, "", "body back"),
});
check(pid, "link note to task", "edit note", () => S().updateNote(n1, { taskIds: [t1] }));
check(pid, "link note to group", "edit note", () => S().updateNote(n1, { groupIds: [gA] }));
check(pid, "link note to tag", "edit note", () => S().updateNote(n1, { tagIds: [tagB] }));
tick();
S().updateNote(n1, { taskIds: [t1], groupIds: [gA], tagIds: [tagB] });
check(pid, "unlink note", "edit note", () => S().updateNote(n1, { taskIds: [], groupIds: [], tagIds: [] }));
tick();
S().updateNote(n1, { taskIds: [t1], groupIds: [gA], tagIds: [tagB] });
S().selectNote(n1);
check(pid, "delete note", "delete note", () => S().deleteNote(n1), {
  undone: () => {
    eq(note(n1)!.id, n1, "same n_ id back");
    eq([note(n1)!.taskIds, note(n1)!.groupIds, note(n1)!.tagIds], [[t1], [gA], [tagB]], "links back");
  },
});

console.log("checklists:");
const cl = check(pid, "create checklist", "add checklist", () => S().createCustomChecklist(pid, "Ship", [t1, t2]), {
  undone: (id) => ok(!S().customChecklists.some((c) => c.id === id), "gone"),
});
tick();
S().setTaskStatus(t1, "active");
eq(task(t1)!.status, "active", "item unchecked");
check(pid, "check a checklist item", "change status", () => S().setTaskStatus(t1, "completed"), {
  after: () => eq(task(t1)!.status, "completed", "checked"),
  undone: () => eq(task(t1)!.status, "active", "unchecked"),
});
check(pid, "delete checklist", "delete checklist", () => S().deleteCustomChecklist(cl), {
  undone: () => ok(S().customChecklists.some((c) => c.id === cl), "same id back"),
});

console.log("project:");
check(pid, "rename project", "rename system", () => S().renameProject(pid, "Undo demo 2"), {
  undone: () => ok(mdOf(pid).startsWith("# Undo demo\n"), "md title back"),
});
check(pid, "edit project description", "edit system", () => S().updateProject(pid, { description: "about" }));
check(pid, "set project mode", "edit system", () => S().updateProject(pid, { markdownMode: "build" }));

console.log("not recorded:");
{
  const depth = undoDepth(pid);
  tick();
  S().updateSettings({ theme: "light" });
  S().setTheme("dark");
  S().setAccent("rose" as any);
  S().toggleCollapsedGroup(gA);
  S().setView("graph");
  S().selectTask(t1);
  S().setSidebarOpen(false);
  S().setGraphShowAll(false);
  S().updateProject(pid, { sourcePath: "/tmp/projentic-undo-test/undo-demo.md" });
  S().setProjectLayerOn(pid, true);
  eq(undoDepth(pid), depth, "settings, view, selection and binding are not steps");
  console.log("  ok  settings/view/selection not recorded");
}

console.log("per-project isolation:");
const pB = S().createProject("Other", "", { focus: false, layerOn: false });
tick();
const gOther = S().createGroup(pB, "Other group")!;
eq(historyLabels(pB).undo, ["add process"], "other project has its own step");
tick();
S().updateTask(t1, { name: "Task 1b" });
tick();
eq(undo(), "rename step", "undo hits the on-screen project only");
ok(S().groups.some((g) => g.id === gOther), "hidden project untouched by Ctrl+Z");
eq(historyLabels(pB).undo, ["add process"], "hidden project's stack intact");
tick();
eq(redo(), "rename step", "redo on the on-screen project");
tick();
S().setActiveProject(pB);
S().setProjectLayerOn(pid, false);
eq(undo(), "add process", "switching projects undoes that project's history");
ok(!S().groups.some((g) => g.id === gOther), "other group undone");
ok(task(t1), "first project untouched");
redo();
S().setActiveProject(pid);
S().setProjectLayerOn(pB, false);
console.log("  ok  separate stacks per project");

console.log("cross-project move:");
check(pid, "move task to another project", "move step", () => S().updateTask(t2, { groupId: gOther }), {
  after: () => eq(task(t2)!.projectId, pB, "now in B"),
  undone: () => {
    eq(task(t2)!.projectId, pid, "back in A");
    eq(S().tasks.filter((t) => t.id === t2).length, 1, "no duplicate");
  },
});

console.log("external (bot) md edit:");
{
  tick();
  const before = snap(pid);
  const beforeB = snap(pB);
  const depthB = undoDepth(pB);
  const lines = before.md.split("\n");
  const at = lines.findIndex((l) => l.startsWith("## Group A"));
  ok(at >= 0, "group heading in md");
  lines.splice(at + 2, 0, "### Bot added task `active` `t_botadd`", "");
  const botMd = lines.join("\n");
  const path = "/tmp/projentic-undo-test/undo-demo.md";
  beginExternalEdit(path);
  const parsed = parseSaveText(botMd);
  ok(parsed.ok, "bot md parses");
  applyOutlineHardReplace(pid, (parsed as { data: unknown }).data);
  // A reload re-reads every file: other projects get fresh, equal objects.
  useStore.setState((s) => ({
    tasks: s.tasks.map((t) => (t.projectId === pB ? { ...t } : t)),
    groups: s.groups.map((g) => (g.projectId === pB ? { ...g } : g)),
  }));
  endExternalEdit(path);
  ok(task("t_botadd"), "bot task loaded");
  const after = snap(pid);
  eq(historyLabels(pid).undo.slice(-1), ["bot edit"], "reload is one bot-edit step");
  eq(undoDepth(pB), depthB, "unchanged files are not steps");
  tick();
  eq(undo(), "bot edit", "undo bot edit");
  eq(snap(pid).md, before.md, "md back to before the bot edit");
  eq(snap(pid).slice, before.slice, "state back to before the bot edit");
  eq(snap(pB).md, beforeB.md, "other project untouched");
  writeFixture("after-bot-undo");
  tick();
  eq(redo(), "bot edit", "redo bot edit");
  eq(snap(pid).md, after.md, "redo brings the bot edit back");
  tick();
  undo();
  console.log("  ok  bot edit recorded, undone, redone");
}

console.log("uncomplete warning, import, merge:");
{
  tick();
  const a = S().createTask(pid, { name: "Upstream", groupId: gA })!;
  tick();
  const b = S().createTask(pid, { name: "Downstream", groupId: gA, dependsOnIds: [a] })!;
  tick();
  S().setTaskStatus(a, "completed");
  tick();
  S().moveTaskKanban(b, "in_progress");
  tick();
  S().setTaskStatus(a, "active");
  ok(S().uncompleteWarning, "warning raised (not a step by itself)");
  check(pid, "confirm uncomplete warning", "change status", () => S().confirmUncompleteWarning(), {
    undone: () => eq(task(a)!.status, "completed", "completed again"),
  });
  const pC = S().createProject("Source", "", { focus: false, layerOn: false });
  tick();
  const gC = S().createGroup(pC, "Imported group")!;
  tick();
  S().createTask(pC, { name: "Imported task", groupId: gC });
  const payload = S().exportOutline(pC);
  check(pid, "import outline into project", "import outline", () =>
    S().applyOutlineImportBase(S().analyzeOutlineImport(pid, payload)), {
    after: () => ok(mdOf(pid).includes("Imported task"), "imported"),
    undone: () => ok(!mdOf(pid).includes("Imported task"), "import undone"),
  });
  check(pid, "merge layers into focused project", "merge systems", () =>
    S().mergeOnLayers({ keepFocused: true, projectIds: [pid, pC] }), {
    after: (id) => eq(id, pid, "merged into the focused project"),
  });
  tick();
  S().deleteProject(pC);
}

console.log("limits:");
{
  for (let i = 0; i < HISTORY_LIMIT + 20; i += 1) {
    tick();
    S().updateTask(t1, { name: `n${i}` });
  }
  eq(undoDepth(pid), HISTORY_LIMIT, "history capped");
  console.log(`  ok  capped at ${HISTORY_LIMIT}`);
}

{
  tick();
  const depth = undoDepth(pid);
  S().deleteProject(pB);
  eq(historyLabels(pB).undo, [], "deleted project drops its history");
  eq(undoDepth(pid), depth, "deleting another project is not a step here");
}
writeFixture("final");

{
  const key = (code: string, mods: Partial<KeyboardEvent> = {}) =>
    ({ code, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...mods }) as KeyboardEvent;
  eq(undoChord(key("KeyZ")), "undo", "Ctrl+Z");
  eq(undoChord(key("KeyZ", { shiftKey: true })), "redo", "Ctrl+Shift+Z");
  eq(undoChord(key("KeyY")), "redo", "Ctrl+Y");
  eq(undoChord(key("KeyZ", { ctrlKey: false })), null, "plain z");
  eq(undoChord(key("KeyZ", { altKey: true })), null, "Ctrl+Alt+Z");
  const fakeEl = (match: boolean) => ({ closest: () => (match ? {} : null) }) as unknown as EventTarget;
  eq(isTextEditingTarget(fakeEl(true)), true, "inputs keep native undo");
  eq(isTextEditingTarget(fakeEl(false)), false, "canvas/body gets app undo");
  eq(isTextEditingTarget(null), false, "no target");
  console.log("  ok  hotkeys");
}

console.log(`history: ok (${passed} undo/redo checks)`);
