import { useCallback, useMemo, useState, type ReactNode } from "react";
import { sidebarNavRowClass } from "@/components/layout/app-sidebar";
import { SectionHeader } from "@/components/ui/section-header";
import { colorChipStyle, displayColor } from "@/lib/color";
import { useStore } from "@/lib/store";
import { useVivid } from "@/lib/vivid";
import { cn } from "@/lib/utils";
import { parseStoredExpanded, toggleExpanded } from "@/lib/sidebar-tree";

/** Icon + gap on a nav row is 1.625rem, so child icons line up under the parent label. */

export type SidebarTreeItem = {
  id: string;
  label: string;
  icon?: React.ElementType;
  /** Project swatch, or a shade of it on a task group. */
  color?: string;
  /** Steps in this System/Process, or child rows under Graph. */
  count: number;
  /** Paint the name in the System color (project rows). */
  system?: boolean;
  children?: SidebarTreeItem[];
};

export function useStoredExpanded(key: string) {
  const [ids, setIds] = useState(() =>
    parseStoredExpanded(typeof localStorage === "undefined" ? null : localStorage.getItem(key)),
  );
  const expanded = useMemo(() => new Set(ids), [ids]);
  const toggle = useCallback(
    (id: string) => {
      setIds((prev) => {
        const next = toggleExpanded(prev, id);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* ignore quota / private mode */
        }
        return next;
      });
    },
    [key],
  );
  return { expanded, toggle };
}

export function SidebarTree({
  root,
  items,
  expanded,
  onToggle,
  activeId,
  rootActive,
  onSelectRoot,
  onSelect,
}: {
  root: { id: string; label: string; icon?: React.ElementType };
  items: SidebarTreeItem[];
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  activeId?: string | null;
  rootActive?: boolean;
  onSelectRoot: () => void;
  onSelect: (id: string) => void;
}) {
  const open = expanded.has(root.id);
  return (
    <div>
      <TreeRow
        label={root.label}
        icon={root.icon}
        count={items.length}
        depth={0}
        active={!!rootActive}
        expandable={items.length > 0}
        open={open}
        onSelect={onSelectRoot}
        onToggle={() => onToggle(root.id)}
      />
      {items.length > 0 ? (
        <Accordion open={open}>
          {items.map((item) => (
            <TreeBranch
              key={item.id}
              item={item}
              depth={1}
              expanded={expanded}
              onToggle={onToggle}
              activeId={activeId}
              onSelect={onSelect}
            />
          ))}
        </Accordion>
      ) : null}
    </div>
  );
}

function TreeBranch({
  item,
  depth,
  expanded,
  onToggle,
  activeId,
  onSelect,
}: {
  item: SidebarTreeItem;
  depth: number;
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  activeId?: string | null;
  onSelect: (id: string) => void;
}) {
  const kids = item.children ?? [];
  const open = expanded.has(item.id);
  return (
    <div>
      <TreeRow
        label={item.label}
        icon={item.icon}
        color={item.color}
        system={item.system}
        count={item.count}
        depth={depth}
        active={activeId === item.id}
        expandable={kids.length > 0}
        open={open}
        onSelect={() => onSelect(item.id)}
        onToggle={() => onToggle(item.id)}
      />
      {kids.length > 0 ? (
        <Accordion open={open}>
          {kids.map((child) => (
            <TreeBranch
              key={child.id}
              item={child}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              activeId={activeId}
              onSelect={onSelect}
            />
          ))}
        </Accordion>
      ) : null}
    </div>
  );
}

function TreeRow({
  label,
  icon: Icon,
  color,
  system,
  count,
  depth,
  active,
  expandable,
  open,
  onSelect,
  onToggle,
}: {
  label: string;
  icon?: React.ElementType;
  color?: string;
  system?: boolean;
  count: number;
  depth: number;
  active: boolean;
  expandable: boolean;
  open: boolean;
  onSelect: () => void;
  onToggle: () => void;
}) {
  const theme = useStore((s) => s.settings.theme);
  useVivid();
  const tint = color && active ? colorChipStyle(color, theme) : undefined;
  const painted = color ? displayColor(color, theme === "light" ? "light" : "dark") : undefined;
  return (
    <SectionHeader
      name={label}
      count={count}
      color={system ? undefined : color}
      systemColor={system ? color : undefined}
      collapsed={!open}
      canCollapse={expandable ? true : undefined}
      onToggle={expandable ? onToggle : undefined}
      onSelect={onSelect}
      onNameDoubleClick={
        expandable
          ? (e) => {
              e.preventDefault();
              onToggle();
            }
          : undefined
      }
      foldLabel={label}
      leading={Icon ? <Icon className="h-4 w-4 shrink-0 opacity-80" /> : undefined}
      className={cn(
        sidebarNavRowClass(active),
        "select-none px-2.5 py-2 transition-[background-color,color] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
        painted && "hover:bg-[color-mix(in_oklab,var(--project)_16%,transparent)]",
      )}
      nameClassName="text-sm font-medium normal-case tracking-normal text-inherit"
      style={{
        ...(depth > 0 ? { paddingLeft: `calc(0.625rem + ${depth * 1.625}rem)` } : {}),
        ...(painted ? { ["--project" as string]: painted } : {}),
        ...tint,
      }}
    />
  );
}

function Accordion({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className="grid transition-[grid-template-rows] duration-[280ms] ease-out"
      style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            "transition-[opacity,transform] duration-[280ms] ease-out",
            open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

