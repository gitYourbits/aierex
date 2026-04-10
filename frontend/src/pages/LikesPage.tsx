import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { likesService } from "@/services/likesService";
import type { Knowledgebase } from "@/types";
import { KnowledgebaseListCard } from "@/components/shared/KnowledgebaseListCard";
import { SkeletonList, EmptyState } from "@/components/shared/StateComponents";
import { Button } from "@/components/ui/button";
import { Heart } from "lucide-react";

export default function LikesPage() {
  const [kbs, setKbs] = useState<Knowledgebase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    setError(null);
    likesService
      .list()
      .then(setKbs)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load likes."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleUnlike = async (kbId: string) => {
    if (removingId) return;
    setRemovingId(kbId);
    try {
      await likesService.unlike(kbId);
      setKbs((prev) => prev.filter((kb) => kb.kb_id !== kbId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove like.");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-medium text-foreground">Likes</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Knowledge bases you’ve liked. Like any KB from its detail page or from the Home feed.
        </p>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <SkeletonList count={4} />
      ) : kbs.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No likes yet"
          description="Like knowledge bases from their detail page or from the Home feed to see them here."
          action={{
            label: "Go to Home",
            onClick: () => navigate("/home"),
          }}
        />
      ) : (
        <div className="space-y-3">
          {kbs.map((kb) => (
            <KnowledgebaseListCard
              key={kb.kb_id}
              kb={kb}
              onClick={() => navigate(`/knowledgebases/${kb.kb_id}`)}
              leftIcon={
                <Heart className="h-5 w-5 fill-destructive/80 text-destructive" aria-hidden />
              }
              rightSlot={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleUnlike(kb.kb_id)}
                  disabled={removingId === kb.kb_id}
                >
                  {removingId === kb.kb_id ? "Removing…" : "Unlike"}
                </Button>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
