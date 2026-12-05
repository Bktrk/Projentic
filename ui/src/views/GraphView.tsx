import { useMemo } from "react";
import type { Outline } from "../types";
import { groupOf } from "../types";

interface GraphViewProps {
  outline: Outline;
  selectedTaskId: string | null;
  onSelect: (taskId: string) => void;
}

interface LaidOutNode {
  id: string;
  name: string;
  groupName: string;
  color: string;
  done: boolean;
  x: number;
  y: number;
}

interface LaidOutEdge {
  from: string;
  to: string;
  kind: "depends" | "uses" | "may";
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 58;

export function GraphView({ outline, selectedTaskId, onSelect }: GraphViewProps) {
  const layout = useMemo(() => layOut(outline), [outline]);
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const width = Math.max(layout.width, 640);
  const height = Math.max(layout.height, 420);

  return (
    <div className="graph">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Task graph">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#e2a15a" />
          </marker>
        </defs>
        {layout.edges.map((edge, index) => {
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.x + NODE_WIDTH / 2;
          const y1 = from.y + NODE_HEIGHT / 2;
          const x2 = to.x + NODE_WIDTH / 2;
          const y2 = to.y + NODE_HEIGHT / 2;
          return (
            <line
              key={`${edge.kind}-${edge.from}-${edge.to}-${index}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className={`edge ${edge.kind}`}
              markerEnd="url(#arrow)"
            />
          );
        })}
        {layout.nodes.map((node) => (
          <g
            key={node.id}
            transform={`translate(${node.x} ${node.y})`}
            className={node.id === selectedTaskId ? "node selected" : "node"}
            onClick={() => onSelect(node.id)}
          >
            <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="10" />
            <rect width="5" height={NODE_HEIGHT} rx="2" fill={node.color} />
            <text x="16" y="24" className={node.done ? "node-title done" : "node-title"}>
              {truncate(node.name, 24)}
            </text>
            <text x="16" y="42" className="node-group">
              {truncate(node.groupName, 26)}
            </text>
          </g>
        ))}
      </svg>
      <div className="legend">
        <span><i className="swatch depends" /> Depends</span>
        <span><i className="swatch uses" /> Uses</span>
        <span><i className="swatch may" /> May use</span>
      </div>
    </div>
  );
}

function layOut(outline: Outline): { nodes: LaidOutNode[]; edges: LaidOutEdge[]; width: number; height: number } {
  const ordered = [...outline.tasks].sort((left, right) => {
    const leftGroup = groupOf(outline, left.groupId)?.order ?? 0;
    const rightGroup = groupOf(outline, right.groupId)?.order ?? 0;
    return leftGroup - rightGroup || left.order - right.order;
  });
  const columns = Math.max(3, Math.round(Math.sqrt(Math.max(ordered.length, 1))));
  const gapX = 214;
  const gapY = 86;
  const nodes: LaidOutNode[] = ordered.map((task, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const group = groupOf(outline, task.groupId);
    return {
      id: task.id,
      name: task.name,
      groupName: group?.name ?? "",
      color: group?.color ?? "#8d6e63",
      done: task.status === "completed",
      x: 28 + column * gapX,
      y: 28 + row * gapY,
    };
  });
  const edges: LaidOutEdge[] = [];
  const known = new Set(nodes.map((node) => node.id));
  for (const task of ordered) {
    for (const id of task.dependsOnIds) {
      if (known.has(id)) edges.push({ from: task.id, to: id, kind: "depends" });
    }
    for (const id of task.utilizeIds) {
      if (known.has(id)) edges.push({ from: task.id, to: id, kind: "uses" });
    }
    for (const id of task.mayUtilizeIds) {
      if (known.has(id)) edges.push({ from: task.id, to: id, kind: "may" });
    }
  }
  const width = 28 + columns * gapX + 20;
  const rows = Math.max(1, Math.ceil(ordered.length / columns));
  const height = 28 + rows * gapY + 36;
  return { nodes, edges, width, height };
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}
