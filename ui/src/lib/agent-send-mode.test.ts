/**
 * Send-as state + currentSendContext tests. Run with `npm test` from ui/.
 */
import { useStore } from "@/lib/store";
import { currentSendContext, useSendAs } from "./agent-send-mode";

function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

const S = () => useStore.getState();
const pid = S().createProject("Send-as test");
S().updateProject(pid, { sourcePath: "/tmp/send-as-test.md" });
eq(S().activeProjectId, pid, "focused the new project");

const send = (as: "project" | "review" | "build") => useSendAs.getState().setSendAs(as);
const mode = () => currentSendContext().mode;

eq(useSendAs.getState().sendAs, "project", "starts on project");
eq(mode(), "review", "project mode defaults to review");
eq(currentSendContext().project, "/tmp/send-as-test.md", "project path");

send("build");
eq(mode(), "build", "override build");
send("review");
eq(mode(), "review", "override review");
send("project");
eq(useSendAs.getState().sendAs, "project", "clicking project returns sendAs to project");
eq(mode(), "review", "back to project follows the project mode");

S().updateProject(pid, { markdownMode: "build" });
eq(useSendAs.getState().sendAs, "project", "settings change does not move sendAs");
eq(mode(), "build", "project follows settings");
send("review");
eq(mode(), "review", "override beats project build");
send("project");
eq(mode(), "build", "project build again");

console.log("agent-send-mode tests passed");
