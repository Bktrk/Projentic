import * as Accordion from "@radix-ui/react-accordion";
import * as Checkbox from "@radix-ui/react-checkbox";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Popover from "@radix-ui/react-popover";
import * as RadioGroup from "@radix-ui/react-radio-group";
import * as Slider from "@radix-ui/react-slider";
import * as Switch from "@radix-ui/react-switch";
import * as Tabs from "@radix-ui/react-tabs";
import { Check, ChevronDown, Pin, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  boardCards,
  chatReplies,
  chatSeed,
  checklistSteps,
  directory,
  files,
  galleryCopy as copy,
  mapEdges,
  mapNodes,
  mapSize,
  moves,
  notes,
  people,
  posterCount,
  prepChecks,
  rooms,
  segments,
  statusLabel,
  statuses,
  tableRows,
  weeks,
  type StatusId,
} from "@/mocks/test-tab";
import { cn } from "@/lib/utils";
import { PannableCanvas } from "./test-canvas";

function Section({
  id,
  title,
  children,
  wide,
}: {
  id: string;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <section className={cn(wide && "g-span-2")} data-section={id}>
      <h2 className="g-title">{title}</h2>
      <div className="g-panel">{children}</div>
    </section>
  );
}

function Count({ n }: { n: number }) {
  return <span className="g-count">{n}</span>;
}

function Tick({ on }: { on: boolean }) {
  return (
    <span className={cn("g-tick", on && "is-on")} aria-hidden>
      <svg viewBox="0 0 16 16">
        <path d="M3.5 8.5 L6.5 11.5 L12.5 4.5" />
      </svg>
    </span>
  );
}

function ButtonsSection() {
  const [busy, setBusy] = useState(false);

  return (
    <Section id="buttons" title={copy.sections.buttons}>
      <div className="g-wrap">
        <button
          type="button"
          className="g-btn g-btn-primary"
          onClick={() => toast(copy.savedTitle, { description: copy.savedBody })}
        >
          {copy.save}
        </button>
        <button type="button" className="g-btn g-btn-secondary">
          {copy.share}
        </button>
        <button type="button" className="g-btn g-btn-ghost">
          {copy.skip}
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="g-btn g-btn-icon g-btn-ghost" aria-label={copy.pin}>
              <Pin size={16} />
            </button>
          </TooltipTrigger>
          <TooltipContent className="shadow-none">{copy.pin}</TooltipContent>
        </Tooltip>
        <button
          type="button"
          className="g-btn g-btn-danger"
          onClick={() => toast(copy.holdTitle, { description: copy.holdBody })}
        >
          {copy.cancelHold}
        </button>
        <button
          type="button"
          className="g-btn g-btn-secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            window.setTimeout(() => {
              setBusy(false);
              toast(copy.callTitle, { description: copy.callBody });
            }, 900);
          }}
        >
          {busy ? <span className="g-spin" /> : null}
          {busy ? copy.sending : copy.sendCall}
        </button>
        <button type="button" className="g-btn g-btn-primary" disabled>
          {copy.publish}
        </button>
      </div>
      <p className="g-meta" style={{ marginTop: 12 }}>
        {copy.publishWait}
      </p>
    </Section>
  );
}

function InputsSection() {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [room, setRoom] = useState<string>(rooms[0].id);
  const [query, setQuery] = useState("");
  const invalid = title.trim().length === 0;
  const found = files.filter((file) => file.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Section id="inputs" title={copy.sections.inputs}>
      <div className="g-stack">
        <label>
          <span className="g-label">{copy.posterTitle}</span>
          <input
            className="g-field"
            value={title}
            placeholder={copy.posterPlaceholder}
            data-invalid={invalid ? "true" : "false"}
            aria-invalid={invalid}
            onChange={(event) => setTitle(event.target.value)}
          />
          <div className={cn("g-reveal", invalid && "is-open")}>
            <div>
              <p className="g-error">{copy.posterError}</p>
            </div>
          </div>
        </label>
        <label>
          <span className="g-label">{copy.crewNote}</span>
          <textarea
            className="g-field g-textarea"
            value={note}
            placeholder={copy.crewPlaceholder}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <label>
          <span className="g-label">{copy.room}</span>
          <Select value={room} onValueChange={setRoom}>
            <SelectTrigger className="shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="shadow-none">
              {rooms.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div>
          <span className="g-label">{copy.search}</span>
          <div className="g-search">
            <Search />
            <input
              className="g-field"
              value={query}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.search}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="g-stack" style={{ marginTop: 8, gap: 4 }}>
            {query.trim() && found.length === 0 ? <p className="g-quiet">{copy.searchEmpty}</p> : null}
            {(query.trim() ? found : files.slice(0, 2)).map((file) => (
              <div key={file.id} className="g-meta" style={{ minWidth: 0 }}>
                <MiddleTruncate>{file.name}</MiddleTruncate>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

function ChoicesSection() {
  const [checked, setChecked] = useState<string[]>(["type"]);
  const [lead, setLead] = useState<string>(people[0].id);
  const [notify, setNotify] = useState(true);
  const [count, setCount] = useState<number>(posterCount.start);

  return (
    <Section id="choices" title={copy.sections.choices}>
      <div className="g-stack">
        <div className="g-stack" style={{ gap: 6 }}>
          {prepChecks.map((item) => {
            const on = checked.includes(item.id);
            return (
              <label key={item.id} className="g-choice">
                <Checkbox.Root
                  className="g-check"
                  checked={on}
                  onCheckedChange={(value) =>
                    setChecked((prev) =>
                      value === true ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                    )
                  }
                >
                  <Checkbox.Indicator>
                    <Check strokeWidth={2.5} />
                  </Checkbox.Indicator>
                </Checkbox.Root>
                {item.label}
              </label>
            );
          })}
        </div>
        <div>
          <span className="g-label">{copy.leads}</span>
          <RadioGroup.Root value={lead} onValueChange={setLead} className="g-stack" style={{ gap: 6 }}>
            {people.slice(0, 3).map((person) => (
              <label key={person.id} className="g-choice">
                <RadioGroup.Item value={person.id} className="g-radio">
                  <RadioGroup.Indicator className="g-radio-dot" />
                </RadioGroup.Item>
                <span>{person.name}</span>
                <span className="g-meta">{person.role}</span>
              </label>
            ))}
          </RadioGroup.Root>
        </div>
        <label className="g-choice">
          <Switch.Root className="g-switch" checked={notify} onCheckedChange={setNotify}>
            <Switch.Thumb className="g-switch-thumb" />
          </Switch.Root>
          {copy.notify}
        </label>
        <div data-no-pan>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <span className="g-label" style={{ margin: 0 }}>
              {copy.posters}
            </span>
            <span className="g-meta">{count}</span>
          </div>
          <Slider.Root
            className="g-slider"
            min={posterCount.min}
            max={posterCount.max}
            step={1}
            value={[count]}
            onValueChange={(value) => setCount(value[0] ?? posterCount.start)}
          >
            <Slider.Track className="g-slider-track">
              <Slider.Range className="g-slider-range" />
            </Slider.Track>
            <Slider.Thumb className="g-slider-thumb" aria-label={copy.posters} />
          </Slider.Root>
        </div>
      </div>
    </Section>
  );
}

function TabsSection() {
  const [week, setWeek] = useState("this");
  const [segment, setSegment] = useState("poster");
  const weekIndex = Math.max(0, weeks.findIndex((item) => item.id === week));
  const segmentIndex = Math.max(0, segments.findIndex((item) => item.id === segment));
  const weekBody = weeks.find((item) => item.id === week)?.body;
  const segmentBody = segments.find((item) => item.id === segment)?.body;

  return (
    <Section id="tabs" title={copy.sections.tabs}>
      <div className="g-stack">
        <Tabs.Root value={week} onValueChange={setWeek} className="g-tabs">
          <Tabs.List className="g-tablist">
            <span
              className="g-tab-pill"
              style={{
                width: "calc((100% - 6px) / 3)",
                transform: `translateX(${weekIndex * 100}%)`,
              }}
            />
            {weeks.map((item) => (
              <Tabs.Trigger key={item.id} value={item.id} className="g-tab">
                {item.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <p className="g-quiet" key={week}>
            {weekBody}
          </p>
        </Tabs.Root>
        <div>
          <span className="g-label">{copy.weekHint}</span>
          <div className="g-seg" role="radiogroup" aria-label={copy.weekHint}>
            <span
              className="g-seg-pill"
              style={{
                width: "calc((100% - 6px) / 3)",
                transform: `translateX(${segmentIndex * 100}%)`,
              }}
            />
            {segments.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={segment === item.id}
                className="g-seg-btn"
                data-active={segment === item.id}
                onClick={() => setSegment(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="g-quiet" style={{ marginTop: 12 }}>
            {segmentBody}
          </p>
        </div>
      </div>
    </Section>
  );
}

function MenusSection() {
  const [moved, setMoved] = useState<string>(moves[0].label);
  const [assignee, setAssignee] = useState<string>(people[0].id);
  const [open, setOpen] = useState(false);
  const [dialogNote, setDialogNote] = useState("");
  const person = people.find((item) => item.id === assignee) ?? people[0];

  return (
    <Section id="menus" title={copy.sections.menus}>
      <div className="g-wrap">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="g-btn g-btn-secondary">{copy.moveTo}</DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="g-menu" sideOffset={8} align="start">
              {moves.map((item) => (
                <DropdownMenu.Item
                  key={item.id}
                  className="g-menu-item"
                  onSelect={() => setMoved(item.label)}
                >
                  {item.label}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <Popover.Root>
          <Popover.Trigger className="g-btn g-btn-secondary">
            {copy.assign}
            <span className="g-meta">{person.name.split(" ")[0]}</span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="g-pop" sideOffset={8} align="start">
              {people.map((item) => (
                <Popover.Close key={item.id} asChild>
                  <button
                    type="button"
                    className="g-pop-item"
                    data-active={assignee === item.id}
                    onClick={() => setAssignee(item.id)}
                  >
                    <span>{item.name}</span>
                    <span className="g-meta">{item.role}</span>
                  </button>
                </Popover.Close>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger className="g-btn g-btn-primary" data-open-dialog>
            {copy.schedule}
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="g-overlay" />
            <Dialog.Content className="g-dialog">
              <Dialog.Close className="g-btn g-btn-icon g-btn-ghost g-dialog-close" aria-label={copy.close}>
                <X size={16} />
              </Dialog.Close>
              <Dialog.Title asChild>
                <h3>{copy.dialogTitle}</h3>
              </Dialog.Title>
              <Dialog.Description className="g-quiet" style={{ marginTop: 6 }}>
                {copy.dialogBody}
              </Dialog.Description>
              <label style={{ display: "block", marginTop: 16 }}>
                <span className="g-label">{copy.dialogNote}</span>
                <textarea
                  className="g-field g-textarea"
                  value={dialogNote}
                  placeholder={copy.dialogPlaceholder}
                  onChange={(event) => setDialogNote(event.target.value)}
                />
              </label>
              <div className="g-wrap" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="g-btn g-btn-primary"
                  onClick={() => {
                    setOpen(false);
                    toast(copy.dialogToast, { description: copy.dialogToastBody });
                  }}
                >
                  {copy.dialogConfirm}
                </button>
                <Dialog.Close className="g-btn g-btn-ghost">{copy.dialogDismiss}</Dialog.Close>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <button
          type="button"
          className="g-btn g-btn-ghost"
          onClick={() => toast(copy.noteTitle, { description: copy.noteBody })}
        >
          {copy.leaveNote}
        </button>
      </div>
      <p className="g-meta" style={{ marginTop: 14 }}>
        {copy.moved} {moved}
      </p>
    </Section>
  );
}

function StatusSection() {
  const [status, setStatus] = useState<StatusId>("review");
  const [person, setPerson] = useState<string>(people[0].id);

  return (
    <Section id="status" title={copy.sections.status}>
      <div className="g-stack">
        <div className="g-wrap">
          {statuses.map((item) => (
            <button
              key={item.id}
              type="button"
              className="g-pill"
              data-tone={item.id}
              data-active={status === item.id}
              style={{ ["--dot" as string]: `var(--g-status-${item.id})` }}
              onClick={() => setStatus(item.id)}
            >
              <i />
              {item.label}
            </button>
          ))}
        </div>
        <p className="g-quiet">
          {copy.statusLine} {statusLabel(status).toLowerCase()}.
        </p>
        <div>
          <span className="g-label">{copy.people}</span>
          <div className="g-people">
            {people.map((item) => (
              <button
                key={item.id}
                type="button"
                className="g-person"
                data-active={person === item.id}
                onClick={() => setPerson(item.id)}
              >
                <span className="g-avatar" style={{ background: item.color, color: item.ink }}>
                  {item.initials}
                </span>
                {item.name.split(" ")[0]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

function CardsSection() {
  return (
    <Section id="cards" title={copy.sections.cards}>
      <div className="g-stack">
        <article className="g-card">
          <div className="g-kicker">{copy.cardKicker}</div>
          <h3 style={{ margin: "8px 0 6px", fontSize: 18, fontWeight: 500, letterSpacing: "-0.02em" }}>
            {copy.cardTitle}
          </h3>
          <p className="g-quiet">{copy.cardBody}</p>
          <p className="g-meta" style={{ marginTop: 12 }}>
            {copy.cardMeta}
          </p>
        </article>
        <article className="g-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div>
            <div className="g-kicker">{copy.cardStat}</div>
            <div style={{ marginTop: 6, fontWeight: 300, fontSize: 32, letterSpacing: "-0.03em" }}>
              {copy.cardStatValue}
            </div>
          </div>
          <span className="g-meta">{copy.cardStatNote}</span>
        </article>
        <Accordion.Root type="single" collapsible defaultValue="venue" className="g-acc">
          {notes.map((note) => (
            <Accordion.Item key={note.id} value={note.id} className="g-acc-item">
              <Accordion.Header>
                <Accordion.Trigger className="g-acc-trigger">
                  <span>{note.title}</span>
                  <ChevronDown className="g-acc-chevron" />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="g-acc-content" forceMount>
                <div>
                  <p className="g-acc-body">{note.body}</p>
                </div>
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      </div>
    </Section>
  );
}

function ListsSection() {
  const [selected, setSelected] = useState<string>(files[0].id);
  return (
    <Section id="lists" title={copy.sections.lists}>
      <span className="g-label">{copy.listHint}</span>
      <div className="g-stack" style={{ gap: 4 }}>
        {files.map((file) => (
          <button
            key={file.id}
            type="button"
            className="g-file"
            data-selected={selected === file.id}
            onClick={() => setSelected(file.id)}
          >
            <MiddleTruncate className="min-w-0 flex-1">{file.name}</MiddleTruncate>
            <span className="g-meta">{file.kind}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function DirectorySection() {
  const [selected, setSelected] = useState("print");
  return (
    <Section id="directory" title={copy.sections.directory}>
      {directory.map((section) => (
        <div key={section.id}>
          <div className="g-kicker g-tree-label">
            <span>{section.label}</span>
            <Count n={section.count} />
          </div>
          <ul className="g-tree-list">
            {section.groups.map((group) => (
              <li key={group.id}>
                <button
                  type="button"
                  className="g-tree-row"
                  data-selected={selected === group.id}
                  onClick={() => setSelected(group.id)}
                >
                  <span>{group.name}</span>
                  <Count n={group.count} />
                </button>
                <ul className="g-tree-children">
                  {group.children.map((child) => (
                    <li key={child.id}>
                      <button
                        type="button"
                        className="g-tree-row"
                        data-selected={selected === child.id}
                        onClick={() => setSelected(child.id)}
                      >
                        <MiddleTruncate className="min-w-0 flex-1">{child.name}</MiddleTruncate>
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Section>
  );
}

const BOARD_STRIDE = 84;

function BoardSection() {
  const [order, setOrder] = useState<string[]>(() => boardCards.map((card) => card.id));
  const drag = useRef<{
    id: string;
    origin: number;
    pointer: number;
    slot: number;
    startY: number;
    settling: boolean;
  } | null>(null);
  const [, setFrame] = useState(0);
  const byId = useMemo(
    () => new Map<string, (typeof boardCards)[number]>(boardCards.map((card) => [card.id, card])),
    [],
  );

  const offsetFor = (index: number) => {
    const current = drag.current;
    if (!current) return 0;
    if (order[index] === current.id) return current.pointer;
    if (current.slot > current.origin && index > current.origin && index <= current.slot) return -BOARD_STRIDE;
    if (current.slot < current.origin && index < current.origin && index >= current.slot) return BOARD_STRIDE;
    return 0;
  };

  return (
    <Section id="board" title={copy.sections.board}>
      <div className="g-board-head">
        <span className="g-kicker">{copy.boardColumn}</span>
        <Count n={order.length} />
      </div>
      <p className="g-meta" style={{ marginBottom: 12 }}>
        {copy.boardHint}
      </p>
      <div className="g-board">
        {order.map((id, index) => {
          const card = byId.get(id);
          if (!card) return null;
          const active = drag.current?.id === id;
          const settling = active && drag.current?.settling;
          return (
            <article
              key={id}
              data-no-pan
              className={cn("g-card g-board-card", active && !settling && "is-dragging")}
              style={{
                transform: `translate3d(0, ${offsetFor(index)}px, 0)`,
                transition: active && !settling ? "none" : "transform var(--g-duration) var(--g-ease)",
                zIndex: active ? 2 : 1,
                position: "relative",
              }}
              onPointerDown={(event) => {
                if (event.button !== 0 || drag.current?.settling) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                  id,
                  origin: index,
                  pointer: 0,
                  slot: index,
                  startY: event.clientY,
                  settling: false,
                };
                setFrame((frame) => frame + 1);
              }}
              onPointerMove={(event) => {
                const current = drag.current;
                if (!current || current.id !== id || current.settling) return;
                const pointer = event.clientY - current.startY;
                const raw = current.origin + Math.round(pointer / BOARD_STRIDE);
                current.pointer = pointer;
                current.slot = Math.max(0, Math.min(order.length - 1, raw));
                setFrame((frame) => frame + 1);
              }}
              onPointerUp={(event) => {
                const current = drag.current;
                if (!current || current.id !== id || current.settling) return;
                current.pointer = (current.slot - current.origin) * BOARD_STRIDE;
                current.settling = true;
                setFrame((frame) => frame + 1);
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                window.setTimeout(() => {
                  const latest = drag.current;
                  if (!latest) return;
                  setOrder((prev) => {
                    const next = prev.slice();
                    const from = next.indexOf(latest.id);
                    if (from < 0) return prev;
                    const [moved] = next.splice(from, 1);
                    if (!moved) return prev;
                    next.splice(latest.slot, 0, moved);
                    return next;
                  });
                  drag.current = null;
                  setFrame((frame) => frame + 1);
                }, 240);
              }}
            >
              <strong>{card.title}</strong>
              <span>
                <span className="g-meta">{card.owner}</span>
                <span className="g-meta">{card.tag}</span>
              </span>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

function ChecklistSection() {
  const [done, setDone] = useState<string[]>([]);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const walk = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setDone([]);
    checklistSteps.forEach((step, index) => {
      const timer = window.setTimeout(() => {
        setDone((prev) => (prev.includes(step.id) ? prev : [...prev, step.id]));
      }, 260 + index * 420);
      timers.current.push(timer);
    });
  };

  const pct = Math.round((done.length / checklistSteps.length) * 100);

  return (
    <Section id="checklist" title={copy.sections.checklist}>
      <div className="g-board-head">
        <span className="g-kicker">{copy.checklistTitle}</span>
        <span className="g-meta">
          {done.length}/{checklistSteps.length}
        </span>
      </div>
      <div className="g-bar" style={{ marginBottom: 12 }} aria-hidden>
        <div className="g-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="g-steps">
        {checklistSteps.map((step) => {
          const on = done.includes(step.id);
          return (
            <button
              key={step.id}
              type="button"
              className="g-step"
              data-done={on}
              onClick={() =>
                setDone((prev) => (prev.includes(step.id) ? prev.filter((id) => id !== step.id) : [...prev, step.id]))
              }
            >
              <Tick on={on} />
              {step.label}
            </button>
          );
        })}
      </div>
      <button type="button" className="g-btn g-btn-secondary" style={{ marginTop: 12 }} onClick={walk}>
        {copy.walk}
      </button>
    </Section>
  );
}

function pathFor(target: string | null) {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  if (!target) return { nodes, edges };
  const incoming = new Map<string, string[]>();
  for (const edge of mapEdges) {
    const list = incoming.get(edge.to) ?? [];
    list.push(edge.from);
    incoming.set(edge.to, list);
  }
  const stack = [target];
  while (stack.length) {
    const id = stack.pop();
    if (!id || nodes.has(id)) continue;
    nodes.add(id);
    for (const from of incoming.get(id) ?? []) {
      edges.add(`${from}|${id}`);
      stack.push(from);
    }
  }
  return { nodes, edges };
}

function MapSection() {
  const [selected, setSelected] = useState<string | null>("night");
  const lit = pathFor(selected);
  return (
    <Section id="map" title={copy.sections.map}>
      <div className="g-map" data-section-map>
        <svg viewBox={`0 0 ${mapSize.width} ${mapSize.height}`} preserveAspectRatio="none">
          {mapEdges.map((edge) => {
            const from = mapNodes.find((node) => node.id === edge.from);
            const to = mapNodes.find((node) => node.id === edge.to);
            if (!from || !to) return null;
            const on = lit.edges.has(`${edge.from}|${edge.to}`);
            return (
              <line
                key={`${edge.from}-${edge.to}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={on ? "var(--g-accent)" : "var(--g-border)"}
                strokeWidth={on ? 1.75 : 1}
                style={{ transition: "stroke var(--g-duration) var(--g-ease)" }}
              />
            );
          })}
        </svg>
        {mapNodes.map((node) => (
          <button
            key={node.id}
            type="button"
            className={cn("g-node", lit.nodes.has(node.id) && "is-lit")}
            style={{ left: `${(node.x / mapSize.width) * 100}%`, top: `${(node.y / mapSize.height) * 100}%` }}
            onClick={() => setSelected((current) => (current === node.id ? null : node.id))}
          >
            {node.label}
          </button>
        ))}
      </div>
      <p className="g-meta" style={{ marginTop: 10 }}>
        {copy.mapHint}
      </p>
    </Section>
  );
}

function TableSection() {
  const [key, setKey] = useState<"task" | "owner" | "due">("due");
  const [dir, setDir] = useState<1 | -1>(1);
  const [selected, setSelected] = useState<string>(tableRows[1].id);
  const rows = useMemo(() => {
    const next = [...tableRows];
    next.sort((a, b) => {
      const left = key === "due" ? a.due : key === "owner" ? a.owner : a.task;
      const right = key === "due" ? b.due : key === "owner" ? b.owner : b.task;
      return left.localeCompare(right) * dir;
    });
    return next;
  }, [key, dir]);

  const sortBy = (next: "task" | "owner" | "due") => {
    if (next === key) setDir((current) => (current === 1 ? -1 : 1));
    else {
      setKey(next);
      setDir(1);
    }
  };

  return (
    <Section id="table" title={copy.sections.table} wide>
      <table className="g-table">
        <thead>
          <tr>
            <th onClick={() => sortBy("task")}>Task</th>
            <th onClick={() => sortBy("owner")}>Owner</th>
            <th>Status</th>
            <th onClick={() => sortBy("due")}>Due</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-selected={selected === row.id} onClick={() => setSelected(row.id)}>
              <td>{row.task}</td>
              <td>{row.owner}</td>
              <td>
                <span className="g-pill" data-tone={row.status} style={{ ["--dot" as string]: `var(--g-status-${row.status})` }}>
                  <i />
                  {statusLabel(row.status)}
                </span>
              </td>
              <td className="g-meta">{row.dueLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function ProgressSection() {
  const [value, setValue] = useState(42);
  const [ready, setReady] = useState(false);
  return (
    <Section id="progress" title={copy.sections.progress}>
      <div className="g-stack">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="g-label" style={{ margin: 0 }}>
            {copy.progressLabel}
          </span>
          <span className="g-meta">{value}%</span>
        </div>
        <div className="g-bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
          <div className="g-bar-fill" style={{ width: `${value}%` }} />
        </div>
        <div className="g-wrap">
          <button
            type="button"
            className="g-btn g-btn-secondary"
            onClick={() => setValue((current) => (current >= 90 ? 36 : current + 18))}
          >
            {copy.progressAction}
          </button>
          <span className="g-spin g-spin-lg" aria-hidden />
        </div>
        <div className="g-cross">
          <div style={{ opacity: ready ? 0 : 1, pointerEvents: ready ? "none" : "auto" }} aria-hidden={ready}>
            <div className="g-skel" style={{ height: 14, width: "46%", marginBottom: 10 }} />
            <div className="g-skel" style={{ height: 12, width: "92%", marginBottom: 8 }} />
            <div className="g-skel" style={{ height: 12, width: "70%" }} />
          </div>
          <div style={{ opacity: ready ? 1 : 0, pointerEvents: ready ? "auto" : "none" }} aria-hidden={!ready}>
            <div className="g-kicker">{copy.skeletonTitle}</div>
            <p className="g-quiet" style={{ marginTop: 8 }}>
              {copy.skeletonBody}
            </p>
          </div>
        </div>
        <button type="button" className="g-btn g-btn-ghost" onClick={() => setReady((current) => !current)}>
          {ready ? copy.skeletonHide : copy.skeletonShow}
        </button>
      </div>
    </Section>
  );
}

function StatesSection() {
  const [noted, setNoted] = useState(false);
  const [phase, setPhase] = useState<"error" | "trying" | "back">("error");

  return (
    <Section id="states" title={copy.sections.states}>
      <div className="g-stack">
        <div className="g-empty">
          <h3>{copy.emptyTitle}</h3>
          <p className="g-quiet">{copy.emptyBody}</p>
          <div className={cn("g-reveal", noted && "is-open")}>
            <div>
              <p className="g-quiet" style={{ paddingTop: 4 }}>
                {copy.emptyNote}
              </p>
            </div>
          </div>
          <button type="button" className="g-btn g-btn-secondary" onClick={() => setNoted((current) => !current)}>
            {copy.emptyAction}
          </button>
        </div>
        <div className="g-error-state" style={{ borderTop: "1px solid var(--g-border)", paddingTop: 16 }}>
          <h3>{phase === "back" ? copy.errorBack : copy.errorTitle}</h3>
          <p className="g-quiet">{phase === "back" ? copy.cardStatNote : copy.errorBody}</p>
          <button
            type="button"
            className="g-btn g-btn-secondary"
            disabled={phase === "trying"}
            onClick={() => {
              setPhase("trying");
              window.setTimeout(() => setPhase("back"), 700);
            }}
          >
            {phase === "trying" ? <span className="g-spin" /> : null}
            {copy.errorAction}
          </button>
        </div>
      </div>
    </Section>
  );
}

function ConversationSection() {
  const [messages, setMessages] = useState(chatSeed.map((item) => ({ ...item })));
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const reply = useRef(0);

  useEffect(() => {
    const node = thread.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const send = () => {
    const value = text.trim();
    if (!value || typing) return;
    setText("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: value }]);
    setTyping(true);
    const answer = chatReplies[reply.current % chatReplies.length] ?? chatReplies[0];
    reply.current += 1;
    window.setTimeout(() => {
      setTyping(false);
      setMessages((prev) => [...prev, { id: `h-${Date.now()}`, role: "harbor", text: answer }]);
    }, 700);
  };

  return (
    <Section id="conversation" title={copy.sections.conversation} wide>
      <div className="g-chat">
        <div
          ref={thread}
          className="g-thread"
          data-scroll
          data-no-pan
          onWheel={(event) => event.stopPropagation()}
        >
          {messages.map((message) => (
            <article key={message.id} className={cn("g-bubble", message.role === "user" ? "g-bubble-user" : "g-bubble-bot")}>
              <header>
                <span className="g-meta">{message.role === "user" ? copy.you : copy.harbor}</span>
              </header>
              <p>{message.text}</p>
            </article>
          ))}
          {typing ? (
            <article className="g-bubble g-bubble-bot">
              <header>
                <span className="g-meta">{copy.harbor}</span>
              </header>
              <span className="g-typing" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </article>
          ) : null}
        </div>
        <form
          className="g-composer"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <input
            className="g-field"
            value={text}
            placeholder={copy.composerPlaceholder}
            aria-label={copy.composerPlaceholder}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" className="g-btn g-btn-primary" disabled={typing || text.trim().length === 0}>
            {copy.send}
          </button>
        </form>
      </div>
    </Section>
  );
}

export function TestView() {
  return (
    <PannableCanvas>
      <div className="g-layout">
        <header className="g-intro">
          <h1 className="g-display">{copy.title}</h1>
          <p className="g-meta">{copy.meta}</p>
        </header>
        <ButtonsSection />
        <InputsSection />
        <ChoicesSection />
        <StatusSection />
        <TabsSection />
        <MenusSection />
        <CardsSection />
        <DirectorySection />
        <ListsSection />
        <BoardSection />
        <ChecklistSection />
        <MapSection />
        <TableSection />
        <ProgressSection />
        <StatesSection />
        <ConversationSection />
      </div>
    </PannableCanvas>
  );
}
