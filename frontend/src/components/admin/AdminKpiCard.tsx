import { Card } from "@/components/ui/card";

export function AdminKpiCard({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold mt-1">{value}</p>
      {sublabel ? <p className="text-xs text-muted-foreground mt-1">{sublabel}</p> : null}
    </Card>
  );
}

