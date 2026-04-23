import { Card } from "@/components/ui/card";
import type { AdminAnalyticsRevenueTopPublisher } from "@/types";

export function AdminTopEntitiesTable({
  rows,
}: {
  rows: AdminAnalyticsRevenueTopPublisher[];
}) {
  return (
    <Card className="p-4">
      <p className="text-sm font-medium mb-3">Top publishers by payout</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payout data in this range.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.publisher_user_id} className="flex items-center justify-between rounded-md border px-3 py-2">
              <span className="text-sm">{row.publisher_name}</span>
              <span className="text-sm font-medium">${row.payout_usd.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

