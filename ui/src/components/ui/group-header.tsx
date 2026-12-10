import type { ReactNode } from "react";
import { SectionHeader } from "@/components/ui/section-header";

export function GroupHeader({
  name,
  color,
  count,
  collapsed,
  canCollapse,
  onToggle,
  onSelect,
  children,
  className,
}: {
  name: string;
  color: string;
  count: number;
  collapsed?: boolean;
  canCollapse?: boolean;
  onToggle?: () => void;
  /** Name click selects this process. Chevron still folds when `onToggle` is set. */
  onSelect?: () => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <SectionHeader
      name={name}
      color={color}
      count={count}
      collapsed={collapsed}
      canCollapse={canCollapse}
      onToggle={onToggle}
      onSelect={onSelect}
      foldLabel="process"
      className={className}
    >
      {children}
    </SectionHeader>
  );
}
