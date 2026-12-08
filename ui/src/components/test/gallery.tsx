import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Inbox,
  Info,
  Search,
  Star,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ACCORDION,
  BOARD_CARDS,
  CHAT_REPLIES,
  CHAT_THREAD,
  CHECKLIST,
  DESTINATIONS,
  DIRECTORY,
  FILES,
  MAP_EDGES,
  MAP_NODES,
  NOTE_CARDS,
  PEOPLE,
  PRIORITIES,
  READY_TASKS,
  SEARCH_ITEMS,
  SHARE_NOTE,
  TAB_PANELS,
  TABLE_ROWS,
  WHEN_OPTIONS,
  personById,
  statusLabel,
  type FolderNode,
  type StatusId,
} from "@/mocks/test-tab";
import { cn } from "@/lib/utils";

function Column({
  kicker,
  title,
  width,
  testId,
  children,
}: {
  kicker: string;
  title: string;
  width: number;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="frost-col" data-frost-column="" data-testid={testId} style={{ width }}>
      <header className="frost-col-head">
        <p className="frost-kicker">{kicker}</p>
        <h2 className="frost-title">{title}</h2>
      </header>
      <div className="frost-col-body">{children}</div>
    </section>
  );
}

function Pill({ status }: { status: StatusId }) {
  return <span className={cn("frost-pill", `is-${status}`)}>{statusLabel(status)}</span>;
}

function Avatar({ id, size = 28 }: { id: string; size?: number }) {
  const person = personById(id);
  return (
    <span
      className="frost-avatar"
      title={person.name}
      style={{
        width: size,
        height: size,
        background: `color-mix(in oklab, ${person.tint} 78%, var(--frost-panel-solid))`,
      }}
    >
      {person.initials}
    </span>
  );
}

function ButtonsColumn() {
  const [busy, setBusy] = useState(false);
  const [starred, setStarred] = useState(false);
  const [bell, setBell] = useState(true);

  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => setBusy(false), 900);
    return () => window.clearTimeout(id);
  }, [busy]);

  return (
    <Column kicker="Buttons" title="Send work on" width={300} testId="col-buttons">
      <div className="frost-btn-row">
        <button type="button" className="frost-btn is-primary">
          Send to review
        </button>
        <button type="button" className="frost-btn is-secondary">
          Save draft
        </button>
        <button type="button" className="frost-btn is-ghost">
          Not now
        </button>
        <button
          type="button"
          className="frost-btn is-icon"
          aria-pressed={starred}
          aria-label={starred ? "Unstar the packet" : "Star the packet"}
          onClick={() => setStarred((value) => !value)}
        >
          <Star className="h-4 w-4" fill={starred ? "currentColor" : "none"} />
        </button>
        <button
          type="button"
          className="frost-btn is-icon"
          aria-pressed={bell}
          aria-label={bell ? "Mute reminders" : "Remind the team"}
          onClick={() => setBell((value) => !value)}
        >
          <Bell className="h-4 w-4" />
        </button>
        <button type="button" className="frost-btn is-danger">
          Remove from the board
        </button>
        <button
          type="button"
          className="frost-btn is-secondary"
          disabled={busy}
          onClick={() => setBusy(true)}
        >
          {busy ? <span className="frost-spinner" aria-hidden /> : null}
          {busy ? "Saving draft" : "Save and close"}
        </button>
        <button type="button" className="frost-btn is-secondary" disabled>
          Archive the packet
        </button>
      </div>
    </Column>
  );
}

function FieldsColumn() {
  const [name, setName] = useState("Spring school packet");
  const [notes, setNotes] = useState("Lead with the reading list. Keep the partner line short.");
  const [owner, setOwner] = useState("maya");
  const [query, setQuery] = useState("");
  const [audience, setAudience] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? SEARCH_ITEMS.filter((item) => item.toLowerCase().includes(needle))
    : [];

  return (
    <Column kicker="Fields" title="Notes for the packet" width={320} testId="col-fields">
      <label className="frost-label">
        Project name
        <input
          className="frost-field"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="frost-label">
        What changed
        <textarea
          className="frost-textarea"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </label>
      <label className="frost-label">
        Owner
        <Select value={owner} onValueChange={setOwner}>
          <SelectTrigger className="frost-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="frost-menu">
            {PEOPLE.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="frost-label">
        Find a task
        <span className="frost-search">
          <Search className="h-4 w-4" />
          <input
            className="frost-field"
            value={query}
            placeholder="Search the packet"
            onChange={(event) => setQuery(event.target.value)}
          />
        </span>
      </label>
      {needle ? (
        <div className="frost-suggest" role="listbox" aria-label="Matching tasks">
          {matches.length === 0 ? (
            <p className="frost-copy" style={{ padding: "6px 8px" }}>
              Nothing in the packet matches that.
            </p>
          ) : (
            matches.map((item) => (
              <button key={item} type="button" onClick={() => setQuery(item)}>
                {item}
              </button>
            ))
          )}
        </div>
      ) : null}
      <label className="frost-label">
        Audience
        <input
          className="frost-field"
          value={audience}
          aria-invalid={audience.trim().length === 0}
          placeholder="Who is this for?"
          onChange={(event) => setAudience(event.target.value)}
        />
      </label>
      {audience.trim().length === 0 ? (
        <p className="frost-error">Name the audience so the draft has a reader.</p>
      ) : null}
    </Column>
  );
}

function ChoicesColumn() {
  const [flags, setFlags] = useState({ list: true, partners: false, pricing: true });
  const [priority, setPriority] = useState("normal");
  const [notify, setNotify] = useState(true);
  const [done, setDone] = useState(false);
  const [ready, setReady] = useState(62);

  return (
    <Column kicker="Choices" title="How this goes out" width={300} testId="col-choices">
      <div className="frost-choice-list">
        <label className="frost-choice">
          <Checkbox
            className="frost-check"
            checked={flags.list}
            onCheckedChange={(value) => setFlags((prev) => ({ ...prev, list: value === true }))}
          />
          Include the reading list
        </label>
        <label className="frost-choice">
          <Checkbox
            className="frost-check"
            checked={flags.partners}
            onCheckedChange={(value) => setFlags((prev) => ({ ...prev, partners: value === true }))}
          />
          Share with the school partners
        </label>
        <label className="frost-choice">
          <Checkbox
            className="frost-check"
            checked={flags.pricing}
            onCheckedChange={(value) => setFlags((prev) => ({ ...prev, pricing: value === true }))}
          />
          Keep the old pricing page up
        </label>
      </div>
      <div>
        <p className="frost-kicker" style={{ marginBottom: 6 }}>
          Priority
        </p>
        <div className="frost-radio" role="radiogroup" aria-label="Priority">
          {PRIORITIES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={priority === item.id}
              onClick={() => setPriority(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="frost-switch-row">
        <span>Notify the team</span>
        <Switch className="frost-switch" checked={notify} onCheckedChange={setNotify} aria-label="Notify the team" />
      </div>
      <div className="frost-switch-row">
        <span>Show completed work</span>
        <Switch className="frost-switch" checked={done} onCheckedChange={setDone} aria-label="Show completed work" />
      </div>
      <div>
        <div className="frost-slider-meta">
          <span>Draft ready</span>
          <span>{ready}%</span>
        </div>
        <input
          className="frost-slider"
          type="range"
          min={0}
          max={100}
          value={ready}
          aria-label="How much of the draft is ready"
          onChange={(event) => setReady(Number(event.target.value))}
        />
      </div>
    </Column>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  compact?: boolean;
}) {
  const index = Math.max(0, options.findIndex((option) => option.id === value));
  return (
    <div
      className={cn("frost-segment", compact && "is-compact")}
      role="radiogroup"
      aria-label={label}
    >
      <span
        className="frost-segment-thumb"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function MenusColumn() {
  const [tab, setTab] = useState(TAB_PANELS[0]!.id);
  const [when, setWhen] = useState(WHEN_OPTIONS[0]!.id);
  const [dest, setDest] = useState(DESTINATIONS[1]!.id);
  const [menuOpen, setMenuOpen] = useState(false);
  const panel = TAB_PANELS.find((item) => item.id === tab) ?? TAB_PANELS[0]!;
  const current = DESTINATIONS.find((item) => item.id === dest) ?? DESTINATIONS[0]!;
  const tabIndex = Math.max(0, TAB_PANELS.findIndex((item) => item.id === tab));

  return (
    <Column kicker="Menus" title="Move around the work" width={320} testId="col-menus">
      <div>
        <div className="frost-tabs" role="tablist" aria-label="Packet sections">
          {TAB_PANELS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="frost-tab"
              aria-selected={item.id === tab}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
          <span
            className="frost-tab-bar"
            style={{
              width: `${100 / TAB_PANELS.length}%`,
              transform: `translateX(${tabIndex * 100}%)`,
            }}
          />
        </div>
        <p className="frost-copy frost-fade" key={panel.id} style={{ marginTop: 10 }}>
          {panel.body}
        </p>
      </div>
      <Segmented label="When" value={when} options={WHEN_OPTIONS} onChange={setWhen} />
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="frost-btn is-secondary frost-btn-block">
            Move to {current.label}
            <ChevronDown className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="frost-menu" align="start">
          {DESTINATIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn("frost-menu-item", item.id === dest && "is-selected")}
              onClick={() => {
                setDest(item.id);
                setMenuOpen(false);
              }}
            >
              {item.label}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <div className="frost-btn-row">
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="frost-btn is-icon" aria-label="About sharing">
              <Info className="h-4 w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="frost-tooltip">
            The team sees this when the notes are shared.
          </TooltipContent>
        </Tooltip>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="frost-btn is-secondary">
              Who's reading
            </button>
          </PopoverTrigger>
          <PopoverContent className="frost-menu" align="start">
            {PEOPLE.slice(0, 4).map((person) => (
              <div key={person.id} className="frost-person">
                <Avatar id={person.id} size={24} />
                <span>
                  {person.name}
                  <span className="frost-meta" style={{ display: "block" }}>
                    {person.role}
                  </span>
                </span>
              </div>
            ))}
          </PopoverContent>
        </Popover>
      </div>
    </Column>
  );
}

function StatusColumn() {
  return (
    <Column kicker="Status" title="Where things stand" width={300} testId="col-status">
      <div className="frost-pill-row">
        <Pill status="pending" />
        <Pill status="review" />
        <Pill status="progress" />
        <Pill status="done" />
        <Pill status="cancelled" />
      </div>
      <div className="frost-avatar-stack" aria-label="People on the packet">
        {PEOPLE.slice(0, 4).map((person) => (
          <Avatar key={person.id} id={person.id} />
        ))}
        <span className="frost-avatar is-more">+{PEOPLE.length - 4}</span>
      </div>
      <div className="frost-stack">
        {PEOPLE.slice(0, 3).map((person) => (
          <div key={person.id} className="frost-person" style={{ paddingLeft: 0 }}>
            <Avatar id={person.id} />
            <span>
              {person.name}
              <span className="frost-meta" style={{ display: "block" }}>
                {person.role}
              </span>
            </span>
          </div>
        ))}
      </div>
    </Column>
  );
}

function CardsColumn() {
  const [open, setOpen] = useState<string>("draft");
  return (
    <Column kicker="Cards" title="Open a section" width={340} testId="col-cards">
      {NOTE_CARDS.map((card) => (
        <article key={card.id} className="frost-card">
          <h3>{card.title}</h3>
          <p>{card.body}</p>
        </article>
      ))}
      <div>
        {ACCORDION.map((item) => {
          const isOpen = open === item.id;
          return (
            <article key={item.id} className="frost-card frost-acc" data-open={isOpen}>
              <button
                type="button"
                className="frost-acc-btn"
                aria-expanded={isOpen}
                data-testid={`acc-${item.id}`}
                onClick={() => setOpen(isOpen ? "" : item.id)}
              >
                {item.title}
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="frost-acc-body">
                <div className="frost-acc-inner">
                  <p>{item.body}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </Column>
  );
}

function FilesColumn() {
  const [selected, setSelected] = useState(FILES[1]!.id);
  return (
    <Column kicker="Files" title="Packet files" width={340} testId="col-files">
      {FILES.map((file) => (
        <button
          key={file.id}
          type="button"
          className={cn("frost-row", selected === file.id && "is-selected")}
          aria-pressed={selected === file.id}
          onClick={() => setSelected(file.id)}
        >
          <span className="min-w-0 flex-1">
            <MiddleTruncate>{file.name}</MiddleTruncate>
          </span>
          <span className="frost-meta">{file.meta}</span>
        </button>
      ))}
    </Column>
  );
}

function Tree({
  nodes,
  selected,
  onSelect,
}: {
  nodes: FolderNode[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="frost-tree">
      {nodes.map((node) => (
        <li key={node.id}>
          <button
            type="button"
            className={cn(
              "frost-tree-row",
              node.kind === "section" && "is-section",
              selected === node.id && "is-selected",
            )}
            onClick={() => onSelect(node.id)}
          >
            <span className="min-w-0 flex-1">
              <MiddleTruncate>{node.label}</MiddleTruncate>
            </span>
            {typeof node.count === "number" ? <span className="frost-count">{node.count}</span> : null}
          </button>
          {node.children ? (
            <Tree nodes={node.children} selected={selected} onSelect={onSelect} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DirectoryColumn() {
  const [selected, setSelected] = useState("d1");
  return (
    <Column kicker="Directory" title="Launch folder" width={280} testId="col-directory">
      <Tree nodes={DIRECTORY} selected={selected} onSelect={setSelected} />
    </Column>
  );
}

function BoardColumn() {
  const [selected, setSelected] = useState(BOARD_CARDS[0]!.id);
  return (
    <Column kicker="Board" title="In progress" width={300} testId="col-board">
      <div className="frost-kanban-head">
        <span className="frost-kicker">This week</span>
        <span className="frost-count">{BOARD_CARDS.length}</span>
      </div>
      {BOARD_CARDS.map((card) => (
        <button
          key={card.id}
          type="button"
          className={cn("frost-task", selected === card.id && "is-selected")}
          aria-pressed={selected === card.id}
          onClick={() => setSelected(card.id)}
        >
          <h3>{card.title}</h3>
          <p>{card.note}</p>
          <span className="frost-task-foot">
            <Pill status="progress" />
            <Avatar id={card.owner} size={22} />
          </span>
        </button>
      ))}
    </Column>
  );
}

function HoverCard({
  anchor,
  kicker,
  title,
  body,
}: {
  anchor: HTMLElement;
  kicker: string;
  title: string;
  body: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const card = ref.current;
    if (!card) return;
    let frame = 0;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const width = 228;
      const flip = rect.right + 14 + width > window.innerWidth - 12;
      const x = flip ? rect.left - 14 - width : rect.right + 14;
      const y = rect.top + rect.height / 2;
      card.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translateY(-50%)`;
      frame = requestAnimationFrame(place);
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [anchor]);

  return createPortal(
    <div ref={ref} className={cn("frost-preview", open && "is-open")} role="tooltip">
      <div className="frost-preview-inner">
        <p className="frost-kicker">{kicker}</p>
        <p className="frost-preview-title">{title}</p>
        <p className="frost-preview-body">{body}</p>
      </div>
    </div>,
    document.body,
  );
}

function ChecklistColumn() {
  const [done, setDone] = useState<string[]>(["s1", "s2"]);
  const [hover, setHover] = useState<{
    id: string;
    el: HTMLElement;
    title: string;
    owner: string;
    detail: string;
  } | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const id of timers.current) window.clearTimeout(id);
    };
  }, []);

  const walk = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
    setDone([]);
    CHECKLIST.forEach((step, index) => {
      const id = window.setTimeout(() => {
        setDone((prev) => (prev.includes(step.id) ? prev : [...prev, step.id]));
      }, 380 * (index + 1));
      timers.current.push(id);
    });
  };

  return (
    <Column kicker="Checklist" title="Ready to send" width={340} testId="col-checklist">
      <button type="button" className="frost-btn is-secondary" data-testid="step-through" onClick={walk}>
        Step through
      </button>
      <div onMouseLeave={() => setHover(null)}>
        {CHECKLIST.map((step) => {
          const on = done.includes(step.id);
          return (
            <button
              key={step.id}
              type="button"
              className={cn("frost-step", on && "is-done")}
              onMouseEnter={(event) =>
                setHover({
                  id: step.id,
                  el: event.currentTarget,
                  title: step.title,
                  owner: step.owner,
                  detail: step.detail,
                })
              }
              onClick={() =>
                setDone((prev) =>
                  prev.includes(step.id) ? prev.filter((id) => id !== step.id) : [...prev, step.id],
                )
              }
            >
              <span className={cn("frost-tick", on && "is-on")} aria-hidden>
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span>
                <span className="frost-step-title">{step.title}</span>
                <span className="frost-step-owner">{step.owner}</span>
              </span>
            </button>
          );
        })}
      </div>
      {hover ? (
        <HoverCard
          key={hover.id}
          anchor={hover.el}
          kicker={hover.owner}
          title={hover.title}
          body={hover.detail}
        />
      ) : null}
    </Column>
  );
}

function pathTo(id: string): Set<string> {
  const incoming = new Map<string, string[]>();
  for (const [from, to] of MAP_EDGES) {
    const list = incoming.get(to) ?? [];
    list.push(from);
    incoming.set(to, list);
  }
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const prev of incoming.get(current) ?? []) stack.push(prev);
  }
  return seen;
}

function MapColumn() {
  const [selected, setSelected] = useState("pricing");
  const lit = pathTo(selected);
  const byId = new Map(MAP_NODES.map((node) => [node.id, node]));

  return (
    <Column kicker="Map" title="How the work connects" width={480} testId="col-map">
      <p className="frost-copy">Click a name to light the path back to the brief.</p>
      <div className="frost-graph">
        <svg className="frost-graph-svg" viewBox="0 0 460 240" aria-hidden>
          {MAP_EDGES.map(([from, to]) => {
            const a = byId.get(from);
            const b = byId.get(to);
            if (!a || !b) return null;
            const mid = (a.x + b.x) / 2;
            const on = lit.has(from) && lit.has(to);
            const d = `M ${a.x} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`;
            return (
              <path key={`${from}-${to}`} d={d} className={cn("frost-edge", on && "is-lit")} />
            );
          })}
        </svg>
        {MAP_NODES.map((node) => (
          <button
            key={node.id}
            type="button"
            className={cn(
              "frost-node",
              lit.has(node.id) && "is-lit",
              selected === node.id && "is-current",
            )}
            data-testid={`map-${node.id}`}
            style={{ left: `${(node.x / 460) * 100}%`, top: `${(node.y / 240) * 100}%` }}
            onClick={() => setSelected(node.id)}
          >
            <span className="frost-node-dot" />
            {node.label}
          </button>
        ))}
      </div>
    </Column>
  );
}

function TableColumn() {
  const [selected, setSelected] = useState(TABLE_ROWS[0]!.id);
  return (
    <Column kicker="Table" title="This week's tasks" width={560} testId="col-table">
      <table className="frost-table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Owner</th>
            <th>Status</th>
            <th>Due</th>
          </tr>
        </thead>
        <tbody>
          {TABLE_ROWS.map((row) => (
            <tr
              key={row.id}
              data-selected={selected === row.id}
              tabIndex={0}
              onClick={() => setSelected(row.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelected(row.id);
                }
              }}
            >
              <td>{row.task}</td>
              <td>{row.owner}</td>
              <td>
                <Pill status={row.status} />
              </td>
              <td>{row.due}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Column>
  );
}

function FeedbackColumn() {
  const [pct, setPct] = useState(48);
  const [loading, setLoading] = useState(true);
  const [empty, setEmpty] = useState(true);
  const [failed, setFailed] = useState(true);

  return (
    <Column kicker="Feedback" title="While it loads" width={320} testId="col-feedback">
      <div>
        <div className="frost-slider-meta">
          <span>Packet ready</span>
          <span>{pct}%</span>
        </div>
        <Progress className="frost-progress" value={pct} />
      </div>
      <button
        type="button"
        className="frost-btn is-secondary"
        onClick={() => setPct((value) => Math.min(100, value + 16))}
      >
        Log a section
      </button>
      <div className="frost-inline">
        <span className="frost-spinner" aria-hidden />
        <span>Refreshing the board</span>
      </div>
      {loading ? (
        <div className="frost-skeleton-list" aria-hidden>
          <span className="frost-skeleton" style={{ width: "78%" }} />
          <span className="frost-skeleton" style={{ width: "52%" }} />
          <span className="frost-skeleton" style={{ width: "66%" }} />
        </div>
      ) : (
        <div className="frost-stack">
          {READY_TASKS.map((task) => (
            <div key={task} className="frost-row" style={{ cursor: "default" }}>
              {task}
            </div>
          ))}
        </div>
      )}
      <button type="button" className="frost-btn is-ghost" onClick={() => setLoading((value) => !value)}>
        {loading ? "Show the tasks" : "Show placeholders"}
      </button>
      <div className="frost-state">
        <Inbox className="h-4 w-4" />
        {empty ? (
          <>
            <h3>No notes for this week yet</h3>
            <p>Start one for the homepage intro and the reading list.</p>
            <button type="button" className="frost-btn is-primary" onClick={() => setEmpty(false)}>
              Start a note
            </button>
          </>
        ) : (
          <>
            <h3>A note is open</h3>
            <p>Homepage intro, for the Thursday read.</p>
          </>
        )}
      </div>
      <div className="frost-state is-error">
        <TriangleAlert className="h-4 w-4" />
        {failed ? (
          <>
            <h3>The draft didn't open</h3>
            <p>The homepage intro is still in the folder. Try it once more.</p>
            <button type="button" className="frost-btn is-secondary" onClick={() => setFailed(false)}>
              Try again
            </button>
          </>
        ) : (
          <>
            <h3>The homepage intro is open</h3>
            <p>Third pass, with the reading list at the top.</p>
          </>
        )}
      </div>
    </Column>
  );
}

function ChatColumn() {
  const [messages, setMessages] = useState(CHAT_THREAD);
  const [text, setText] = useState("");
  const replies = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const reply = CHAT_REPLIES[replies.current % CHAT_REPLIES.length] ?? CHAT_REPLIES[0]!;
    replies.current += 1;
    setMessages((prev) => [
      ...prev,
      { id: `you-${Date.now()}`, role: "user", author: "You", text: trimmed },
    ]);
    setText("");
    window.setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        { id: `ada-${Date.now()}`, role: "bot", author: "Ada", text: reply },
      ]);
    }, 420);
  };

  return (
    <Column kicker="Conversation" title="Notes with the team" width={360} testId="col-chat">
      <div className="frost-chat-log" ref={logRef} data-frost-scroll="">
        {messages.map((message) => (
          <div key={message.id} className={cn("frost-bubble", message.role === "user" ? "is-user" : "is-bot")}>
            <span className="frost-bubble-name">{message.author}</span>
            {message.text}
          </div>
        ))}
      </div>
      <form
        className="frost-composer"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          className="frost-field"
          value={text}
          placeholder="Write a note"
          aria-label="Write a note"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="frost-btn is-primary">
          Send
        </button>
      </form>
    </Column>
  );
}

function OverlaysColumn() {
  const [open, setOpen] = useState(false);
  const [shareWith, setShareWith] = useState("maya");
  const [note, setNote] = useState(SHARE_NOTE);

  return (
    <Column kicker="Overlays" title="Share the notes" width={300} testId="col-overlays">
      <button
        type="button"
        className="frost-btn is-primary"
        data-testid="open-share"
        onClick={() => setOpen(true)}
      >
        Share the notes
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="frost-dialog">
          <DialogHeader>
            <DialogTitle>Share the launch notes</DialogTitle>
            <DialogDescription>
              The Thursday readers get a copy of the homepage intro.
            </DialogDescription>
          </DialogHeader>
          <label className="frost-label">
            Share with
            <Select value={shareWith} onValueChange={setShareWith}>
              <SelectTrigger className="frost-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="frost-menu">
                {PEOPLE.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="frost-label">
            Note
            <textarea className="frost-textarea" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <button
            type="button"
            className="frost-btn is-primary"
            onClick={() => {
              const person = personById(shareWith);
              setOpen(false);
              toast("Notes shared", { description: `${person.name} has the homepage intro.` });
            }}
          >
            Share
          </button>
        </DialogContent>
      </Dialog>
      <button
        type="button"
        className="frost-btn is-secondary"
        data-testid="fire-toast"
        onClick={() =>
          toast("Ready for a read", {
            description: "The homepage intro is with the team for Thursday.",
          })
        }
      >
        Tell the team
      </button>
      <p className="frost-copy">
        Sharing opens a note you can edit. Telling the team leaves a short confirmation.
      </p>
    </Column>
  );
}

export function GalleryStrip() {
  return (
    <>
      <ButtonsColumn />
      <FieldsColumn />
      <ChoicesColumn />
      <MenusColumn />
      <OverlaysColumn />
      <StatusColumn />
      <CardsColumn />
      <ChecklistColumn />
      <FilesColumn />
      <DirectoryColumn />
      <BoardColumn />
      <MapColumn />
      <TableColumn />
      <FeedbackColumn />
      <ChatColumn />
    </>
  );
}

export function AppearanceToggle({
  theme,
  onChange,
}: {
  theme: "light" | "dark";
  onChange: (theme: "light" | "dark") => void;
}) {
  return (
    <Segmented
      compact
      label="Appearance"
      value={theme}
      options={[
        { id: "light", label: "Light" },
        { id: "dark", label: "Dark" },
      ]}
      onChange={(id) => onChange(id === "dark" ? "dark" : "light")}
    />
  );
}
