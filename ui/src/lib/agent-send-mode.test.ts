/**
 * Send-as state + currentSendContext tests. Run with `npm test` from ui/.
 */
import { useStore } from "@/lib/store";
import { sendAsLine } from "./agent-mode";
import { currentSendContext, useSendAs } from "./agent-send-mode";

function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

const S = () => useStore.getState();
const pid = S().createProject("Send-as test");
S().updateProject(pid, { sourcePath: "/tmp/send-as-test.md" });
eq(S().activeProjectId, pid, "focused the new project");

const modeOf = () => S().projects.find((p) => p.id === pid)?.markdownMode;
const labelOf = () => sendAsLine(modeOf(), useSendAs.getState().sendAs);

/** The mode passed to agent_send_message / agent_send_job is the one the label names. */
function assertCtxMatchesLabel(msg: string) {
  const sendAs = useSendAs.getState().sendAs;
  const ctx = currentSendContext();
  const label = labelOf();
  const expected = sendAs === "project" ? (modeOf() ?? "review") : sendAs;
  eq(ctx.project, "/tmp/send-as-test.md", `${msg}: project path`);
  eq(ctx.mode, expected, `${msg}: ctx mode`);
  eq(label.startsWith(`Sends go out as ${ctx.mode}`), true, `${msg}: label names ctx mode (${label})`);
  eq(
    label,
    sendAs === "project" ? `Sends go out as ${ctx.mode} (project)` : `Sends go out as ${ctx.mode}`,
    `${msg}: label format`,
  );
}

eq(useSendAs.getState().sendAs, "project", "starts on project");
eq(labelOf(), "Sends go out as review (project)", "default label");
assertCtxMatchesLabel("default");

useSendAs.getState().setSendAs("review");
eq(useSendAs.getState().sendAs, "review", "override to review");
eq(labelOf(), "Sends go out as review", "review override label");
assertCtxMatchesLabel("override review");

useSendAs.getState().setSendAs("project");
eq(useSendAs.getState().sendAs, "project", "clicking project returns sendAs to project");
eq(labelOf(), "Sends go out as review (project)", "back to project is labeled, not a stuck review override");
assertCtxMatchesLabel("back to project");

useSendAs.getState().setSendAs("build");
eq(useSendAs.getState().sendAs, "build", "override to build");
eq(labelOf(), "Sends go out as build", "build override label");
assertCtxMatchesLabel("override build");

useSendAs.getState().setSendAs("project");
S().updateProject(pid, { markdownMode: "build" });
eq(useSendAs.getState().sendAs, "project", "settings change does not move sendAs");
eq(labelOf(), "Sends go out as build (project)", "settings build updates the label immediately");
assertCtxMatchesLabel("settings build");

console.log("agent-send-mode tests passed");
