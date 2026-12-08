import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import * as Checkbox from "@radix-ui/react-checkbox";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import * as Switch from "@radix-ui/react-switch";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Bookmark, Check, ChevronDown, Search } from "lucide-react";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  accordionCopy,
  avatarsCopy,
  badgesCopy,
  people,
  statusPills,
  boardCopy,
  buttonsCopy,
  cardsCopy,
  chatCopy,
  checklistCopy,
  directoryCopy,
  emptyCopy,
  errorCopy,
  fieldsCopy,
  filesCopy,
  graphCopy,
  journal,
  marksCopy,
  metaCopy,
  overlaysCopy,
  progressCopy,
  segmentCopy,
  skeletonCopy,
  spinnerCopy,
  statusLabel,
  tableCopy,
  tabsCopy,
  type ChatLine,
  type DirNode,
  type PageTone,
  type PlateStatus,
} from "@/mocks/test-tab";
import { cn } from "@/lib/utils";

const PAN_BLOCK =
  "button, a, input, textarea, select, label, [role='slider'], [data-no-pan], p, h1, h2, h3, li, td, th";

function useStudioPan() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 36, y: 18 });
  const vel = useRef({ x: 0, y: 0 });
  const drag = useRef<null | {
    id: number;
    px: number;
    py: number;
    lx: number;
    ly: number;
    lt: number;
    vx: number;
    vy: number;
  }>(null);
  const [grabbing, setGrabbing] = useState(false);

  const paint = useCallback(() => {
    const el = worldRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
  }, []);

  useEffect(() => {
    paint();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(34, now - last);
      last = now;
      if (!drag.current && !reduce) {
        const v = vel.current;
        if (Math.hypot(v.x, v.y) > 0.004) {
          pos.current.x += v.x * dt;
          pos.current.y += v.y * dt;
          const decay = Math.exp(-dt / 280);
          v.x *= decay;
          v.y *= decay;
          if (Math.hypot(v.x, v.y) < 0.004) {
            v.x = 0;
            v.y = 0;
          }
          paint();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const node = viewportRef.current;
    const onWheel = (event: WheelEvent) => {
      if ((event.target as HTMLElement | null)?.closest("[data-scroll]")) return;
      event.preventDefault();
      pos.current.x -= event.deltaX;
      pos.current.y -= event.deltaY;
      if (!reduce) {
        const cap = 1.1;
        vel.current.x = Math.max(-cap, Math.min(cap, -event.deltaX / 48));
        vel.current.y = Math.max(-cap, Math.min(cap, -event.deltaY / 48));
      }
      paint();
    };
    node?.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      node?.removeEventListener("wheel", onWheel);
    };
  }, [paint]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.closest(PAN_BLOCK)) return;
    viewportRef.current?.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      px: event.clientX,
      py: event.clientY,
      lx: event.clientX,
      ly: event.clientY,
      lt: performance.now(),
      vx: 0,
      vy: 0,
    };
    vel.current.x = 0;
    vel.current.y = 0;
    setGrabbing(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const now = performance.now();
    pos.current.x += event.clientX - current.px;
    pos.current.y += event.clientY - current.py;
    const dt = Math.max(8, now - current.lt);
    current.vx = (event.clientX - current.lx) / dt;
    current.vy = (event.clientY - current.ly) / dt;
    current.px = event.clientX;
    current.py = event.clientY;
    current.lx = event.clientX;
    current.ly = event.clientY;
    current.lt = now;
    paint();
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    const cap = 2.4;
    vel.current.x = Math.max(-cap, Math.min(cap, current.vx));
    vel.current.y = Math.max(-cap, Math.min(cap, current.vy));
    setGrabbing(false);
  };

  return { viewportRef, worldRef, grabbing, onPointerDown, onPointerMove, onPointerUp: endDrag, onPointerCancel: endDrag };
}

function Section({
  kicker,
  title,
  lede,
  children,
  className,
  shot,
}: {
  kicker: string;
  title: string;
  lede?: string;
  children: ReactNode;
  className?: string;
  shot?: string;
}) {
  return (
    <section className={cn("studio-section", className)} data-shot={shot}>
      <header>
        <p className="studio-kicker">{kicker}</p>
        <h2>{title}</h2>
        {lede ? <p className="studio-section-lede">{lede}</p> : null}
      </header>
      <div className="studio-section-body">{children}</div>
    </section>
  );
}

function Btn({
  kind = "secondary",
  busy = false,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "secondary" | "ghost" | "icon" | "destructive";
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn("studio-btn", `studio-btn-${kind}`, busy && "is-busy", className)}
      {...props}
    >
      {children}
    </button>
  );
}

function StatusPill({ status }: { status: PlateStatus }) {
  return (
    <span className={cn("studio-pill", `is-${status.replace(" ", "-")}`)}>
      <i />
      {statusLabel(status)}
    </span>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
  label: string;
}) {
  const index = Math.max(0, options.findIndex((option) => option.id === value));
  return (
    <div
      className="studio-seg"
      role="group"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        className="studio-seg-thumb"
        aria-hidden
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function ButtonsBlock({ onToast }: { onToast: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [pulled, setPulled] = useState(false);
  return (
    <Section className="studio-span-2" kicker={buttonsCopy.kicker} title={buttonsCopy.title} lede={buttonsCopy.lede} shot="buttons">
      <div className="studio-btn-row">
        <Btn
          kind="primary"
          busy={busy}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            window.setTimeout(() => setBusy(false), 1400);
          }}
        >
          {busy ? <span className="studio-spin" /> : null}
          {busy ? buttonsCopy.primaryBusy : buttonsCopy.primary}
        </Btn>
        <Btn kind="secondary">{buttonsCopy.secondary}</Btn>
        <Btn kind="ghost">{buttonsCopy.ghost}</Btn>
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <Btn kind="icon" aria-label={buttonsCopy.iconLabel}>
              <Bookmark size={15} />
            </Btn>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content className="studio-tip" sideOffset={6}>
              {buttonsCopy.tooltip}
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
        <Btn kind="destructive" aria-pressed={pulled} onClick={() => setPulled(true)}>
          {buttonsCopy.destructive}
        </Btn>
        <Btn disabled>{buttonsCopy.disabled}</Btn>
        <Btn kind="secondary" onClick={() => onToast(overlaysCopy.toast)}>
          {overlaysCopy.toastLabel}
        </Btn>
      </div>
      {pulled ? <p className="studio-note">{buttonsCopy.destructiveNote}</p> : null}
    </Section>
  );
}

function InputsBlock() {
  const titleId = useId();
  const captionId = useId();
  const searchId = useId();
  const dateId = useId();
  const [title, setTitle] = useState(fieldsCopy.titleValue);
  const [caption, setCaption] = useState(fieldsCopy.captionValue);
  const [keeper, setKeeper] = useState(fieldsCopy.keepers[0] ?? "");
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(fieldsCopy.dateValue);
  const places = fieldsCopy.places.filter((place) =>
    place.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const dateBad = date.trim().length > 0 && date.trim() !== fieldsCopy.dateClear;
  return (
    <Section className="studio-span-2" kicker={fieldsCopy.kicker} title={fieldsCopy.title} shot="inputs">
      <div className="studio-fields">
        <div>
          <label className="studio-label" htmlFor={titleId}>{fieldsCopy.titleLabel}</label>
          <input id={titleId} className="studio-input" value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="is-wide">
          <label className="studio-label" htmlFor={captionId}>{fieldsCopy.captionLabel}</label>
          <textarea id={captionId} className="studio-textarea" value={caption} onChange={(event) => setCaption(event.target.value)} />
        </div>
        <div>
          <span className="studio-label">{fieldsCopy.keeperLabel}</span>
          <Popover.Root>
            <Popover.Trigger asChild>
              <button type="button" className="studio-select-btn">
                {keeper}
                <ChevronDown size={14} />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content className="studio-pop" sideOffset={6} align="start">
                {fieldsCopy.keepers.map((name) => (
                  <Popover.Close asChild key={name}>
                    <button
                      type="button"
                      className="studio-menu-item"
                      data-on={name === keeper}
                      onClick={() => setKeeper(name)}
                    >
                      {name}
                    </button>
                  </Popover.Close>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
        <div>
          <label className="studio-label" htmlFor={searchId}>{fieldsCopy.searchLabel}</label>
          <div className="studio-search">
            <Search size={14} />
            <input
              id={searchId}
              className="studio-input"
              placeholder={fieldsCopy.searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <ul className="studio-places">
            {(query.trim() ? places : fieldsCopy.places).length === 0 ? (
              <li>{fieldsCopy.searchEmpty}</li>
            ) : (
              (query.trim() ? places : fieldsCopy.places).map((place) => <li key={place}>{place}</li>)
            )}
          </ul>
        </div>
        <div className={cn("studio-field", dateBad && "is-error")}>
          <label className="studio-label" htmlFor={dateId}>{fieldsCopy.dateLabel}</label>
          <input
            id={dateId}
            className="studio-input"
            value={date}
            aria-invalid={dateBad}
            onChange={(event) => setDate(event.target.value)}
          />
          {dateBad ? <p className="studio-error">{fieldsCopy.dateError}</p> : null}
        </div>
      </div>
    </Section>
  );
}

function MarksBlock() {
  const [checks, setChecks] = useState<Record<string, boolean>>({ spare: true, crew: false });
  const [reading, setReading] = useState(marksCopy.readings[0]?.id ?? "field");
  const [margin, setMargin] = useState(false);
  const [sky, setSky] = useState(42);
  return (
    <Section className="studio-span-2" kicker={marksCopy.kicker} title={marksCopy.title} shot="marks">
      <div className="studio-fields">
        <div className="studio-stack">
        {marksCopy.checks.map((item) => (
          <label key={item.id} className="studio-choice">
            <Checkbox.Root
              className="studio-check"
              checked={!!checks[item.id]}
              onCheckedChange={(value) => setChecks((prev) => ({ ...prev, [item.id]: value === true }))}
            >
              <Checkbox.Indicator>
                <Check strokeWidth={2.5} />
              </Checkbox.Indicator>
            </Checkbox.Root>
            {item.label}
          </label>
        ))}
        <div className="studio-stack" role="radiogroup" aria-label={marksCopy.radioLabel}>
          <span className="studio-label">{marksCopy.radioLabel}</span>
          {marksCopy.readings.map((item) => (
            <label key={item.id} className={cn("studio-choice", reading === item.id && "is-on")}>
              <input
                className="sr-only"
                type="radio"
                name="reading"
                checked={reading === item.id}
                onChange={() => setReading(item.id)}
              />
              <span className="studio-dot" aria-hidden><i /></span>
              {item.label}
            </label>
          ))}
        </div>
        </div>
        <div className="studio-stack">
          <div className="studio-switch-row">
            <span>{marksCopy.switchLabel}</span>
            <Switch.Root className="studio-switch" checked={margin} onCheckedChange={setMargin}>
              <Switch.Thumb className="studio-switch-thumb" />
            </Switch.Root>
          </div>
          <div className="studio-collapse" data-open={margin}>
            <div>
              <p className="studio-margin">{marksCopy.margin}</p>
            </div>
          </div>
          <div>
            <div className="studio-switch-row">
              <label className="studio-label" htmlFor="sky" style={{ margin: 0 }}>{marksCopy.sliderLabel}</label>
              <span className="studio-mono">{sky}</span>
            </div>
            <input
              id="sky"
              className="studio-range"
              type="range"
              min={0}
              max={100}
              value={sky}
              onChange={(event) => setSky(Number(event.target.value))}
            />
          </div>
        </div>
      </div>
    </Section>
  );
}

function DaysBlock() {
  const [day, setDay] = useState(tabsCopy.days[0]?.id ?? "morning");
  const [reading, setReading] = useState(segmentCopy.options[0]?.id ?? "journal");
  const current = tabsCopy.days.find((item) => item.id === day) ?? tabsCopy.days[0];
  return (
    <Section className="studio-span-2" kicker={tabsCopy.kicker} title={tabsCopy.title} shot="days">
      <div className="studio-tabs" role="tablist" aria-label={tabsCopy.title}>
        {tabsCopy.days.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === day}
            onClick={() => setDay(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="studio-tab-panel" role="tabpanel">{current?.body}</p>
      <div style={{ marginTop: 18 }}>
        <p className="studio-kicker">{segmentCopy.kicker}</p>
        <h2 style={{ marginBottom: 12 }}>{segmentCopy.title}</h2>
        <Segmented
          label={segmentCopy.title}
          value={reading}
          options={segmentCopy.options}
          onChange={setReading}
        />
        <p className="studio-tab-panel" key={reading}>{segmentCopy.bodies[reading]}</p>
      </div>
    </Section>
  );
}

function OverlaysBlock({ onToast }: { onToast: (text: string) => void }) {
  const [folio, setFolio] = useState(overlaysCopy.folios[0]?.id ?? "wash");
  const [open, setOpen] = useState(false);
  const current = overlaysCopy.folios.find((item) => item.id === folio);
  return (
    <Section
      className="studio-span-2"
      kicker={overlaysCopy.kicker}
      title={overlaysCopy.title}
      shot="overlays"
    >
      <div className="studio-btn-row">
        <Popover.Root>
          <Popover.Trigger asChild>
            <Btn kind="secondary">
              {current?.label ?? overlaysCopy.folioLabel}
              <ChevronDown size={14} />
            </Btn>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="studio-pop" sideOffset={6} align="start">
              {overlaysCopy.folios.map((item) => (
                <Popover.Close asChild key={item.id}>
                  <button
                    type="button"
                    className="studio-menu-item"
                    data-on={item.id === folio}
                    onClick={() => setFolio(item.id)}
                  >
                    {item.label}
                  </button>
                </Popover.Close>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <Popover.Root>
          <Popover.Trigger asChild>
            <Btn kind="ghost">{overlaysCopy.popoverLabel}</Btn>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="studio-pop" sideOffset={8}>
              <p className="studio-kicker">{overlaysCopy.popoverTitle}</p>
              <p>{overlaysCopy.popoverBody}</p>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <Btn kind="primary" onClick={() => setOpen(true)}>{overlaysCopy.dialogLabel}</Btn>
        <Btn kind="secondary" onClick={() => onToast(overlaysCopy.toast)}>{overlaysCopy.toastLabel}</Btn>
      </div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="studio-overlay" />
          <Dialog.Content className="studio-dialog" aria-describedby="night-log-desc">
            <p className="studio-kicker">{journal.kicker}</p>
            <Dialog.Title asChild>
              <h2>{overlaysCopy.dialogTitle}</h2>
            </Dialog.Title>
            <Dialog.Description id="night-log-desc">{overlaysCopy.dialogBody}</Dialog.Description>
            <div className="studio-btn-row">
              <Dialog.Close asChild>
                <Btn kind="ghost">{overlaysCopy.dialogStay}</Btn>
              </Dialog.Close>
              <Dialog.Close asChild>
                <Btn kind="primary" onClick={() => onToast(overlaysCopy.toast)}>
                  {overlaysCopy.dialogSend}
                </Btn>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Section>
  );
}

function PeopleBlock() {
  const [who, setWho] = useState(people[0]?.id ?? "mara");
  const person = people.find((item) => item.id === who) ?? people[0];
  return (
    <>
      <Section kicker={badgesCopy.kicker} title={badgesCopy.title} shot="badges">
        <div className="studio-pills">
          {statusPills.map((item) => (
            <StatusPill key={item.id} status={item.id} />
          ))}
        </div>
      </Section>
      <Section kicker={avatarsCopy.kicker} title={avatarsCopy.title} shot="avatars">
        <div className="studio-avatars">
          {people.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn("studio-avatar", who === item.id && "is-on")}
              aria-pressed={who === item.id}
              onClick={() => setWho(item.id)}
            >
              {item.initials}
            </button>
          ))}
        </div>
        {person ? (
          <p className="studio-person">
            {person.name}
            <span>{person.role}</span>
          </p>
        ) : null}
      </Section>
    </>
  );
}

function CardsBlock() {
  const [kept, setKept] = useState<string | null>(cardsCopy.items[0]?.id ?? null);
  const [open, setOpen] = useState<string | null>(accordionCopy.items[0]?.id ?? null);
  return (
    <>
      <Section className="studio-span-2" kicker={cardsCopy.kicker} title={cardsCopy.title} shot="cards">
        <div className="studio-cards">
          {cardsCopy.items.map((card) => (
            <button
              key={card.id}
              type="button"
              className={cn("studio-card", kept === card.id && "is-on")}
              onClick={() => setKept(card.id)}
            >
              <span className="studio-kicker">{card.kicker}</span>
              <strong>{card.title}</strong>
              <p>{card.body}</p>
              <p className="studio-mono" style={{ marginTop: 8 }}>
                {kept === card.id ? cardsCopy.kept : card.meta}
              </p>
            </button>
          ))}
        </div>
      </Section>
      <Section className="studio-span-2" kicker={accordionCopy.kicker} title={accordionCopy.title} shot="accordion">
        <div className="studio-acc">
          {accordionCopy.items.map((item) => {
            const isOpen = open === item.id;
            return (
              <div key={item.id} className="studio-acc-item" data-open={isOpen}>
                <button type="button" className="head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : item.id)}>
                  {item.title}
                  <ChevronDown
                    size={16}
                    style={{
                      transform: isOpen ? "rotate(180deg)" : "none",
                      transition: "transform 260ms cubic-bezier(0.22, 0.61, 0.36, 1)",
                    }}
                  />
                </button>
                <div className="studio-collapse" data-open={isOpen}>
                  <div>
                    <p className="body">{item.body}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </>
  );
}

function FilesBlock() {
  const [selected, setSelected] = useState(filesCopy.rows[0]?.id ?? "");
  return (
    <Section className="studio-span-2" kicker={filesCopy.kicker} title={filesCopy.title} shot="files">
      <div className="studio-rows">
        {filesCopy.rows.map((row) => (
          <button
            key={row.id}
            type="button"
            className={cn("studio-row", selected === row.id && "is-on")}
            onClick={() => setSelected(row.id)}
          >
            <span className="studio-row-name">
              <MiddleTruncate className="block w-full">{row.name}</MiddleTruncate>
            </span>
            <span className="studio-mono">{row.meta}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function DirBranch({ node, startOpen = false }: { node: DirNode; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const hasChildren = (node.children?.length ?? 0) > 0;
  return (
    <li>
      <button
        type="button"
        className={cn("studio-dir-row", open && hasChildren && "is-on")}
        aria-expanded={hasChildren ? open : undefined}
        onClick={() => {
          if (hasChildren) setOpen((value) => !value);
        }}
      >
        <span>{node.label}</span>
        {node.count != null ? <span className="studio-count">{node.count}</span> : null}
      </button>
      {hasChildren ? (
        <div className="studio-collapse" data-open={open}>
          <div>
            <ul className="studio-tree">
              {node.children?.map((child) => (
                <DirBranch key={child.id} node={child} />
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function DirectoryBlock() {
  const [wide, setWide] = useState(false);
  return (
    <>
      <div className="studio-dir studio-span-2" data-wide={wide} data-shot="directory">
        <div className="studio-dir-head">
          <div>
            <p className="studio-kicker">{directoryCopy.kicker}</p>
            <h2>{directoryCopy.title}</h2>
          </div>
          <Btn kind="ghost" onClick={() => setWide((value) => !value)}>
            {wide ? directoryCopy.close : directoryCopy.open}
          </Btn>
        </div>
        <div className="studio-dir-cols">
        {directoryCopy.groups.map((group) => (
          <div key={group.id}>
            <div className="studio-dir-label">
              <span className="studio-kicker">{group.label}</span>
              <span className="studio-count">{group.count}</span>
            </div>
            <ul className="studio-tree">
              {group.items.map((item) => (
                <DirBranch key={item.id} node={item} startOpen={item.id === "wash"} />
              ))}
            </ul>
          </div>
        ))}
        </div>
      </div>
      <div className="studio-meta-card studio-span-2" data-shot="meta">
        <p className="studio-kicker">{metaCopy.kicker}</p>
        <h2>{metaCopy.title}</h2>
        <div style={{ marginTop: 8 }}>
          {metaCopy.rows.map((row) => (
            <div key={row.label} className="studio-meta-row">
              <span>{row.label}</span>
              <span>{row.value}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function BoardBlock() {
  const [selected, setSelected] = useState(boardCopy.cards[0]?.id ?? "");
  return (
    <Section className="studio-span-2" kicker={boardCopy.kicker} title={boardCopy.title} shot="board">
      <div className="studio-column">
        <header>
          <span className="studio-kicker">{boardCopy.title}</span>
          <span className="studio-count">{boardCopy.cards.length}</span>
        </header>
        {boardCopy.cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={cn("studio-kcard", selected === card.id && "is-on")}
            onClick={() => setSelected(card.id)}
          >
            <StatusPill status={card.status} />
            <strong>{card.title}</strong>
            <span className="studio-mono">{card.owner}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function WalkBlock() {
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const steps = checklistCopy.steps;

  useEffect(() => {
    if (!running) return;
    if (done >= steps.length) {
      setRunning(false);
      return;
    }
    const timer = window.setTimeout(() => setDone((count) => count + 1), 680);
    return () => window.clearTimeout(timer);
  }, [running, done, steps.length]);

  return (
    <Section className="studio-span-2" kicker={checklistCopy.kicker} title={checklistCopy.title} shot="checklist">
      <Btn
        kind="primary"
        busy={running}
        disabled={running}
        onClick={() => {
          setDone(0);
          setRunning(true);
        }}
      >
        {running ? <span className="studio-spin" /> : null}
        {running ? checklistCopy.walking : checklistCopy.begin}
      </Btn>
      <ol className="studio-steps">
        {steps.map((step, index) => {
          const on = index < done;
          return (
            <li key={step.id}>
              <button
                type="button"
                className="studio-step"
                data-on={on}
                onClick={() => {
                  if (running) return;
                  setDone((count) => {
                    if (index < count) return index;
                    if (index === count) return count + 1;
                    return count;
                  });
                }}
              >
                <span className="studio-tick" data-on={on} aria-hidden>
                  <Check strokeWidth={2.5} />
                </span>
                <span className="label">{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function ancestorPath(id: string): Set<string> {
  const byId = new Map(graphCopy.nodes.map((node) => [node.id, node]));
  const path = new Set<string>();
  let current: string | null = id;
  while (current) {
    path.add(current);
    current = byId.get(current)?.parent ?? null;
  }
  return path;
}

function MapBlock() {
  const [active, setActive] = useState("ridge");
  const lit = useMemo(() => ancestorPath(active), [active]);
  const byId = useMemo(() => new Map(graphCopy.nodes.map((node) => [node.id, node])), []);
  return (
    <Section className="studio-span-2" kicker={graphCopy.kicker} title={graphCopy.title} lede={graphCopy.lede} shot="graph">
      <div className="studio-graph">
        <svg aria-hidden>
          {graphCopy.nodes.map((node) => {
            if (!node.parent) return null;
            const from = byId.get(node.parent);
            if (!from) return null;
            const on = lit.has(node.id) && lit.has(from.id);
            return (
              <line
                key={`${from.id}-${node.id}`}
                x1={`${from.x}%`}
                y1={`${from.y}%`}
                x2={`${node.x}%`}
                y2={`${node.y}%`}
                className={on ? "is-lit" : undefined}
              />
            );
          })}
        </svg>
        {graphCopy.nodes.map((node) => (
          <button
            key={node.id}
            type="button"
            className={cn("studio-node", lit.has(node.id) && "is-lit")}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
            aria-pressed={node.id === active}
            onClick={() => setActive(node.id)}
          >
            {node.label}
          </button>
        ))}
      </div>
    </Section>
  );
}

function TableBlock() {
  type Key = (typeof tableCopy.columns)[number]["id"];
  const [sort, setSort] = useState<Key>("when");
  const [selected, setSelected] = useState(tableCopy.rows[0]?.id ?? "");
  const rows = [...tableCopy.rows].sort((a, b) => a[sort].localeCompare(b[sort]));
  return (
    <Section className="studio-span-2" kicker={tableCopy.kicker} title={tableCopy.title} shot="table">
      <div className="studio-table-wrap" data-scroll>
        <table className="studio-table">
          <thead>
            <tr>
              {tableCopy.columns.map((column) => (
                <th key={column.id}>
                  <button
                    type="button"
                    className={cn(sort === column.id && "is-sort")}
                    onClick={() => setSort(column.id)}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "inherit",
                      font: "inherit",
                      letterSpacing: "inherit",
                      textTransform: "inherit",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    {column.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={selected === row.id ? "is-on" : undefined}
                onClick={() => setSelected(row.id)}
              >
                <td>{row.title}</td>
                <td>{row.keeper}</td>
                <td className="studio-mono">{row.when}</td>
                <td>
                  <StatusPill status={row.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function QuietBlock() {
  const [count, setCount] = useState(progressCopy.start);
  const [added, setAdded] = useState(false);
  const [phase, setPhase] = useState<"error" | "trying" | "ok">("error");
  const width = Math.round((count / progressCopy.total) * 100);
  return (
    <>
      <Section className="studio-span-2" kicker={progressCopy.kicker} title={progressCopy.title} shot="progress">
        <div className="studio-quiet-row">
          <div>
            <div className="studio-switch-row">
              <span className="studio-mono">
                {count} / {progressCopy.total}
              </span>
              <Btn
                kind="secondary"
                disabled={count >= progressCopy.total}
                onClick={() => setCount((value) => Math.min(progressCopy.total, value + 1))}
              >
                {count >= progressCopy.total ? progressCopy.done : progressCopy.next}
              </Btn>
            </div>
            <div className="studio-bar" role="progressbar" aria-valuenow={count} aria-valuemin={0} aria-valuemax={progressCopy.total}>
              <span style={{ width: `${width}%` }} />
            </div>
          </div>
          <div>
            <p className="studio-kicker">{spinnerCopy.kicker}</p>
            <p className="studio-quiet" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="studio-spin" />
              {spinnerCopy.body}
            </p>
          </div>
          <div>
            <p className="studio-kicker">{skeletonCopy.kicker}</p>
            <div className="studio-skel" />
            <div className="studio-skel" />
            <div className="studio-skel" />
          </div>
        </div>
      </Section>
      <Section className="studio-state" kicker={emptyCopy.kicker} title={emptyCopy.title} shot="empty">
          <p>{emptyCopy.body}</p>
          {added ? <p className="studio-added">{emptyCopy.added}</p> : (
            <Btn kind="primary" onClick={() => setAdded(true)}>{emptyCopy.action}</Btn>
          )}
      </Section>
      <Section className="studio-state" kicker={errorCopy.kicker} title={errorCopy.title} shot="error">
          <p>{phase === "ok" ? errorCopy.ok : errorCopy.body}</p>
          {phase === "error" ? (
            <Btn
              kind="secondary"
              onClick={() => {
                setPhase("trying");
                window.setTimeout(() => setPhase("ok"), 900);
              }}
            >
              {errorCopy.action}
            </Btn>
          ) : null}
          {phase === "trying" ? (
            <p className="studio-quiet" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="studio-spin" />
              {errorCopy.trying}
            </p>
          ) : null}
      </Section>
    </>
  );
}

function ChatBlock() {
  const [lines, setLines] = useState<ChatLine[]>(chatCopy.lines);
  const [draft, setDraft] = useState("");
  const replies = useRef(0);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [lines]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const reply = chatCopy.replies[replies.current % chatCopy.replies.length] ?? chatCopy.replies[0];
    replies.current += 1;
    const stamp = "Just now";
    setLines((prev) => [
      ...prev,
      { id: `u-${prev.length}`, role: "user", name: "Mara Ellison", time: stamp, text },
    ]);
    setDraft("");
    window.setTimeout(() => {
      setLines((prev) => [
        ...prev,
        {
          id: `b-${prev.length}`,
          role: "bot",
          name: "Atlas",
          time: stamp,
          text: reply ?? "",
        },
      ]);
    }, 700);
  };

  return (
    <Section className="studio-span" kicker={chatCopy.kicker} title={chatCopy.title} shot="chat">
      <div className="studio-chat">
        <ol ref={listRef} data-scroll>
          {lines.map((line) => (
            <li key={line.id} className={line.role === "bot" ? "is-bot" : undefined}>
              <header>
                <strong>{line.name}</strong>
                <time className="studio-mono">{line.time}</time>
              </header>
              <p>{line.text}</p>
            </li>
          ))}
        </ol>
        <form onSubmit={send}>
          <input
            className="studio-input"
            value={draft}
            placeholder={chatCopy.placeholder}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Btn kind="primary" type="submit" disabled={draft.trim().length === 0}>
            {chatCopy.send}
          </Btn>
        </form>
      </div>
    </Section>
  );
}

export function TestView({
  mode,
  onMode,
}: {
  mode: PageTone;
  onMode: (mode: PageTone) => void;
}) {
  const pan = useStudioPan();
  const [toasts, setToasts] = useState<{ id: number; text: string; leaving: boolean }[]>([]);
  const toastId = useRef(1);

  const pushToast = useCallback((text: string) => {
    const id = toastId.current++;
    setToasts((prev) => [...prev, { id, text, leaving: false }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    }, 2800);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3080);
  }, []);

  return (
    <Tooltip.Provider delayDuration={280}>
      <div className="studio-frame" data-studio={mode}>
        <div
          ref={pan.viewportRef}
          className={cn("studio-viewport", pan.grabbing && "is-panning")}
          data-studio-pan=""
          onPointerDown={pan.onPointerDown}
          onPointerMove={pan.onPointerMove}
          onPointerUp={pan.onPointerUp}
          onPointerCancel={pan.onPointerCancel}
        >
          <div ref={pan.worldRef} className="studio-world" data-world>
            <header className="studio-mast studio-span" data-shot="mast">
              <div>
                <div className="studio-mast-top">
                  <p className="studio-kicker">{journal.kicker}</p>
                  <p className="studio-live">
                    <i />
                    {journal.live}
                  </p>
                </div>
                <h1 className="studio-display">{journal.title}</h1>
                <p className="studio-lede">{journal.lede}</p>
              </div>
            </header>
            <ButtonsBlock onToast={pushToast} />
            <InputsBlock />
            <MarksBlock />
            <DaysBlock />
            <OverlaysBlock onToast={pushToast} />
            <PeopleBlock />
            <CardsBlock />
            <FilesBlock />
            <DirectoryBlock />
            <BoardBlock />
            <WalkBlock />
            <MapBlock />
            <TableBlock />
            <QuietBlock />
            <ChatBlock />
          </div>
        </div>
        <div className="studio-mode">
          <Segmented
            label={journal.toneLabel}
            value={mode}
            options={journal.tones}
            onChange={onMode}
          />
        </div>
        <div className="studio-toasts" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={cn("studio-toast", toast.leaving && "is-leaving")}>
              {toast.text}
            </div>
          ))}
        </div>
      </div>
    </Tooltip.Provider>
  );
}
