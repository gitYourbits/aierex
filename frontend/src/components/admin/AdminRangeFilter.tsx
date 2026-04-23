import { Button } from "@/components/ui/button";

const PRESETS = [7, 30, 90];

export function AdminRangeFilter({
  days,
  onChange,
}: {
  days: number;
  onChange: (days: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {PRESETS.map((d) => (
        <Button key={d} type="button" variant={days === d ? "default" : "outline"} size="sm" onClick={() => onChange(d)}>
          {d}d
        </Button>
      ))}
    </div>
  );
}

