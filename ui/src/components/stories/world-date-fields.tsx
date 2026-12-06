import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { StoryEvent } from "@/lib/types";

function parseOptionalInt(
  raw: string,
  min: number,
  max: number,
): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function WorldDateFields({
  event,
  eras,
  onChange,
}: {
  event: StoryEvent;
  eras: string[];
  onChange: (partial: Partial<StoryEvent>) => void;
}) {
  const listId = `eras-${event.storyId}`;
  return (
    <div className="space-y-3">
      <Field
        label="Era"
        hint="Name of the age. Doesn’t sort — year / month / day does."
      >
        <Input
          value={event.era}
          list={listId}
          onChange={(e) => onChange({ era: e.target.value })}
          placeholder="Third Age"
        />
        <datalist id={listId}>
          {eras.map((era) => (
            <option key={era} value={era} />
          ))}
        </datalist>
      </Field>
      <Field label="Date">
        <div className="grid grid-cols-3 gap-2">
          <Input
            type="text"
            inputMode="numeric"
            value={event.year ?? ""}
            onChange={(e) =>
              onChange({
                year: parseOptionalInt(e.target.value, -999999, 999999),
              })
            }
            placeholder="Year"
            aria-label="Year"
          />
          <Select
            value={event.month == null ? "none" : String(event.month)}
            onValueChange={(v) => {
              if (v === "none") onChange({ month: null, day: null });
              else onChange({ month: Number(v) });
            }}
          >
            <SelectTrigger aria-label="Month">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Month</SelectItem>
              {Array.from({ length: 12 }, (_, i) => (
                <SelectItem key={i + 1} value={String(i + 1)}>
                  {i + 1}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="text"
            inputMode="numeric"
            value={event.day ?? ""}
            disabled={event.month == null}
            onChange={(e) =>
              onChange({
                day: parseOptionalInt(e.target.value, 1, 31),
              })
            }
            placeholder="Day"
            aria-label="Day"
          />
        </div>
      </Field>
    </div>
  );
}
