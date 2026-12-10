import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useLayerGroups, useLayerTasks, useOnLayerProjects } from "@/lib/selectors";
import {
  getGraphFocus,
  getGraphGroupFocus,
} from "@/components/views/graph-focus";
import {
  applyQuickBuildLink,
  isQuickBuildBlocked,
  isSpaceKey,
  type QuickBuildRel,
} from "@/components/graph/quick-build";
import { QuickBuildRelMenu } from "@/components/graph/quick-build-rel-menu";
import { QuickBuildStepPopup } from "@/components/graph/quick-build-step-popup";

type RelOpen = {
  x: number;
  y: number;
  selectedId: string;
  projectId: string;
  groupId: string;
};

type StepOpen = {
  x: number;
  y: number;
  projectId: string | null;
  groupId: string | null;
  /** True only when no System is focused anywhere (sidebar or graph). */
  pickSystem: boolean;
  link: { kind: QuickBuildRel; selectedId: string } | null;
};

export function GraphQuickBuild({
  active,
  onCreated,
}: {
  active: boolean;
  onCreated: (id: string) => void;
}) {
  const activeProjectId = useStore((s) => s.activeProjectId);
  const layerProjects = useOnLayerProjects();
  const allTasks = useLayerTasks();
  const groups = useLayerGroups();
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);

  const [rel, setRel] = useState<RelOpen | null>(null);
  const [step, setStep] = useState<StepOpen | null>(null);

  const mouseRef = useRef({ x: 48, y: 96 });
  const selectedIdsRef = useRef(selectedTaskIds);
  selectedIdsRef.current = selectedTaskIds;
  const tasksRef = useRef(allTasks);
  tasksRef.current = allTasks;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const layerRef = useRef(layerProjects);
  layerRef.current = layerProjects;
  const activePidRef = useRef(activeProjectId);
  activePidRef.current = activeProjectId;
  const relRef = useRef(rel);
  relRef.current = rel;
  const stepRef = useRef(step);
  stepRef.current = step;

  const closeAll = useCallback(() => {
    setRel(null);
    setStep(null);
  }, []);

  useEffect(() => {
    if (active) return;
    closeAll();
  }, [active, closeAll]);

  useEffect(() => {
    if (!active) return;
    const move = (e: PointerEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (!isSpaceKey(e)) return;
      if (isQuickBuildBlocked(e.target)) return;
      const layer = layerRef.current;
      if (!layer.length) return;
      e.preventDefault();
      e.stopPropagation();

      const { x, y } = mouseRef.current;
      const ids = selectedIdsRef.current;
      if (ids.length === 1) {
        const task = tasksRef.current.find((t) => t.id === ids[0]);
        if (task && groupsRef.current.some((g) => g.id === task.groupId)) {
          setStep(null);
          setRel({
            x,
            y,
            selectedId: task.id,
            projectId: task.projectId,
            groupId: task.groupId,
          });
          return;
        }
      }

      const focused = getGraphFocus();
      const focusedGroup = getGraphGroupFocus();
      const groupProject = focusedGroup
        ? (groupsRef.current.find((g) => g.id === focusedGroup)?.projectId ??
          null)
        : null;
      const activeId = activePidRef.current;
      const inLayer = (id: string | null) =>
        !!id && layer.some((p) => p.id === id);
      const projectId =
        (inLayer(focused) ? focused : null) ??
        (inLayer(groupProject) ? groupProject : null) ??
        (inLayer(activeId) ? activeId : null) ??
        layer[0]?.id ??
        null;
      const anyFocus =
        inLayer(focused) || inLayer(groupProject) || inLayer(activeId);
      setRel(null);
      setStep({
        x,
        y,
        projectId,
        groupId: focusedGroup,
        pickSystem: !anyFocus,
        link: null,
      });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);

  const onPickRel = useCallback((kind: QuickBuildRel) => {
    const cur = relRef.current;
    if (!cur) return;
    setRel(null);
    setStep({
      x: cur.x,
      y: cur.y,
      projectId: cur.projectId,
      groupId: cur.groupId,
      pickSystem: false,
      link: { kind, selectedId: cur.selectedId },
    });
  }, []);

  const onStepCreated = useCallback(
    (id: string) => {
      const link = stepRef.current?.link;
      setStep(null);
      if (link) applyQuickBuildLink(link.kind, link.selectedId, id);
      onCreated(id);
    },
    [onCreated],
  );

  const showSystemPicker =
    layerProjects.length > 1 && !!step?.pickSystem && !step.link;

  return (
    <>
      <QuickBuildRelMenu
        open={!!rel}
        x={rel?.x ?? 0}
        y={rel?.y ?? 0}
        onPick={onPickRel}
        onClose={closeAll}
      />
      <QuickBuildStepPopup
        open={!!step}
        x={step?.x ?? 0}
        y={step?.y ?? 0}
        showSystemPicker={showSystemPicker}
        initialProjectId={step?.projectId ?? null}
        initialGroupId={step?.groupId ?? null}
        onClose={closeAll}
        onCreated={onStepCreated}
      />
    </>
  );
}
