import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import type { Knowledgebase } from "@/types";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

export default function ReaderFeedPage() {
  const [items, setItems] = useState<Knowledgebase[]>([]);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    knowledgebaseService.feed().then(setItems).catch(() => setItems([]));
  }, []);

  const filtered = items.filter((kb) =>
    `${kb.name} ${kb.description} ${kb.domain}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Personalized Knowledge Feed</h1>
        <p className="text-sm text-muted-foreground mt-1">Trending and relevance-ranked knowledgebases for you.</p>
      </div>
      <div className="relative max-w-lg">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search knowledgebases..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((kb) => (
          <button
            key={kb.kb_id}
            onClick={() => navigate(`/reader/knowledgebases/${kb.kb_id}`)}
            className="rounded-xl border bg-card text-left p-5 card-hover"
          >
            <p className="font-semibold">{kb.name}</p>
            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{kb.description}</p>
            <p className="text-xs text-muted-foreground mt-3">{kb.domain}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
