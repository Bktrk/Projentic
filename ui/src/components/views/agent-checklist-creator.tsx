import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ListChecks, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { walkBackFromGoal } from "@/lib/checklists";
import { useChecklistPrep } from "@/lib/checklist-prep";
import { useLayerTasks } from "@/lib/selectors";
import { useStore } from "@/lib/store";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Mini checklist creator. Steps are the existing backward walk (`walkBackFromGoal`, as in the
 * Checklists view) from each selected task; Create uses the same store action as the dialog.
 */
export function AgentChecklistCreator() {
  const tasks = useLayerTasks();
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const projectId = useStore((s) => s.activeProjectId);
  const createCustomChecklist = useStore((s) => s.createCustomChecklist);
  const prepNonce = useChecklistPrep((s) => s.nonce);

  const { chain, walked } = useMemo(() => {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const picked = selectedTaskIds.map((id) => byId.get(id)).filter((t): t is Task => !!t);
    const seen = new Set<string>();
    const out: Task[] = [];
    for (const goal of picked)
      for (const t of walkBackFromGoal(goal, tasks)) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
      }
    return { chain: out, walked: picked };
  }, [tasks, selectedTaskIds]);

  const chainKey = chain.map((t) => t.id).join(",");
  const [ids, setIds] = useState<string[]>([]);
  const [name, setName] = useState("Checklist");
  const [nameTouched, setNameTouched] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setIds(chainKey ? chainKey.split(",") : []);
    if (!nameTouched) setName(walked[0]?.name ?? "Checklist");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chainKey, prepNonce]);

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const steps = ids.map((id) => byId.get(id)).filter((t): t is Task => !!t);
  const canCreate = steps.length > 0 && name.trim().length > 0 && !!projectId;

  const move = (i: number, d: -1 | 1) =>
    setIds((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  const create = () => {
    if (!canCreate || !projectId) return;
    const id = createCustomChecklist(projectId, name, ids);
    setNote(
      id
        ? { ok: true, text: `Created "${name.trim()}". Send job will include it.` }
        : { ok: false, text: "Could not create it. Select tasks from the active project." },
    );
  };

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Checklist creator">
      <div className="flex items-center gap-1.5 text-xs font-medium">
        <ListChecks className="h-3.5 w-3.5" />
        New checklist
      </div>
      {steps.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Select tasks in the graph or board.
        </p>
      ) : (
        <>
          <Input
            size="sm"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            placeholder="Checklist name"
            autoComplete="off"
            aria-label="Checklist name"
          />
          <ol className="space-y-1">
            {steps.map((t, i) => (
              <li
                key={t.id}
                className="flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-1"
              >
                <span className="w-4 shrink-0 text-right font-mono text-[11px] tabular text-muted-foreground">
                  {i + 1}.
                </span>
                <MiddleTruncate className="min-w-0 flex-1 text-xs">{t.name}</MiddleTruncate>
                <IconButton size="icon-xs" aria-label={`Move ${t.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ChevronUp />
                </IconButton>
                <IconButton
                  size="icon-xs"
                  aria-label={`Move ${t.name} down`}
                  disabled={i === steps.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown />
                </IconButton>
                <IconButton
                  size="icon-xs"
                  aria-label={`Remove ${t.name}`}
                  onClick={() => setIds((cur) => cur.filter((x) => x !== t.id))}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ol>
        </>
      )}
      <Button type="button" size="sm" className="w-full" disabled={!canCreate} onClick={create}>
        Create checklist
      </Button>
      {note ? (
        <p role={note.ok ? "status" : "alert"} className={cn("text-xs", note.ok ? "text-emerald-500" : "text-destructive")}>
          {note.text}
        </p>
      ) : null}
    </section>
  );
}
