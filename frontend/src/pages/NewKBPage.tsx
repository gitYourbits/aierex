import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Database } from "lucide-react";

const DOMAINS = ["Oncology", "Finance / Risk", "AI Safety", "Pharmacology", "Climate Science", "Legal", "Engineering", "Other"];

export default function NewKBPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const prefix = location.pathname.startsWith("/author") ? "/author" : "/reader";
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [domain, setDomain] = useState("");
  const [tags, setTags] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !domain) return;
    setCreating(true);
    try {
      const kb = await knowledgebaseService.create({
        name: name.trim(),
        description: description.trim(),
        domain,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      toast({ title: "Knowledgebase created", description: `"${kb.name}" is ready for documents.` });
      navigate(`${prefix}/knowledgebases/${kb.kb_id}`);
    } catch (err) {
      toast({
        title: "Create failed",
        description: err instanceof Error ? err.message : "Failed to create knowledgebase.",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <button onClick={() => navigate(`${prefix}/knowledgebases`)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          Back to Knowledgebases
        </button>
        <h1 className="text-2xl font-bold text-foreground">New Knowledgebase</h1>
        <p className="text-sm text-muted-foreground mt-1">Create a new knowledge repository and start uploading documents.</p>
      </div>

      <form onSubmit={handleCreate} className="rounded-xl border bg-card p-6 space-y-5">
        <div className="space-y-2">
          <label className="text-sm font-medium">Name <span className="text-confidence-low">*</span></label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Clinical Oncology Research 2025"
            required
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Briefly describe the knowledge domain, sources, and intended use..."
            rows={3}
            className="w-full p-3 rounded-lg bg-muted border-0 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Domain <span className="text-confidence-low">*</span></label>
          <div className="flex flex-wrap gap-2">
            {DOMAINS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDomain(d)}
                className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                  domain === d
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Tags <span className="text-muted-foreground text-xs font-normal">(comma-separated)</span></label>
          <Input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="e.g. immunotherapy, NSCLC, phase-iii"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <Button
            type="submit"
            disabled={!name.trim() || !domain || creating}
            className="gap-2"
          >
            {creating ? (
              <div className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            {creating ? "Creating..." : "Create Knowledgebase"}
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate(`${prefix}/knowledgebases`)}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
