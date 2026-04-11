import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { knowledgebaseService } from "@/services/knowledgebaseService";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import type { CategoryOption } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Database, ImagePlus, Plus } from "lucide-react";

const DOMAINS = ["Oncology", "Finance / Risk", "AI Safety", "Pharmacology", "Climate Science", "Legal", "Engineering", "Other"];

export default function NewKBPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [domain, setDomain] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [categorySuggestions, setCategorySuggestions] = useState<CategoryOption[]>([]);
  const [coverFile, setCoverFile] = useState<File | null>(null);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategorySuggestions)
      .catch(() => setCategorySuggestions(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  const addTag = () => {
    const next = tagInput.trim().replace(/^#+/u, "").trim();
    if (!next) return;
    const dup = tags.some((t) => t.trim().toLowerCase() === next.toLowerCase());
    if (dup) return;
    setTags((prev) => [...prev, next]);
    setTagInput("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !domain) return;
    setCreating(true);
    try {
      const kb = await knowledgebaseService.create({
        name: name.trim(),
        description: description.trim(),
        domain,
        tags,
      });
      let coverNote = "";
      if (coverFile) {
        try {
          await knowledgebaseService.uploadThumbnail(kb.kb_id, coverFile);
        } catch {
          coverNote = " Cover image did not upload — you can add one from the KB management page.";
        }
      }
      toast({
        title: "Knowledge base created",
        description: `"${kb.name}" is ready for documents.${coverNote}`,
      });
      navigate(`/knowledgebases/${kb.kb_id}/manage`);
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
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">
      <div>
        <button onClick={() => navigate("/knowledgebases")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          Back to Knowledgebases
        </button>
        <h1 className="text-2xl font-medium text-foreground">New Knowledgebase</h1>
        <p className="text-sm text-muted-foreground mt-1">Create a new knowledge repository and start uploading documents.</p>
      </div>

      <form onSubmit={handleCreate} className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
        <div className="space-y-2">
          <Label>Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Clinical Oncology Research 2025"
            required
          />
        </div>

        <div className="space-y-2">
          <Label>Description</Label>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Briefly describe the knowledge domain, sources, and intended use..."
            rows={3}
          />
        </div>

        <div className="space-y-2">
          <Label className="inline-flex items-center gap-2">
            <ImagePlus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            Cover image (optional)
          </Label>
          <p className="text-xs text-muted-foreground">
            Shown on your KB card in feeds and on the public detail page. You can change it later under Manage.
          </p>
          <Input
            type="file"
            accept="image/*"
            className="cursor-pointer text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium"
            onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
          />
          {coverFile ? (
            <p className="text-xs text-muted-foreground">
              Selected: <span className="text-foreground font-medium">{coverFile.name}</span>
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label>Domain</Label>
          <div className="flex flex-wrap gap-2">
            {DOMAINS.map((d) => (
              <Button
                key={d}
                type="button"
                onClick={() => setDomain(d)}
                variant={domain === d ? "default" : "outline"}
                size="sm"
              >
                {d}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Tags / categories</Label>
          <p className="text-xs text-muted-foreground">
            Optional hashtags. Similar spellings and casing merge into one category for the whole platform (e.g.{" "}
            <span className="font-medium text-foreground">#Career</span>, <span className="font-medium text-foreground">career</span>).
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(categorySuggestions.length ? categorySuggestions : BUILTIN_CATEGORY_FALLBACK).map((c) => {
              const taken = tags.some((t) => t.trim().toLowerCase() === c.label.toLowerCase());
              return (
                <Button
                  key={c.slug}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={taken}
                  onClick={() => setTags((prev) => [...prev, c.label])}
                >
                  + {c.label}
                </Button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="e.g. immunotherapy"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={addTag}>
              <Plus className="h-4 w-4 mr-1" />
              Add
            </Button>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="outline"
                  className="cursor-pointer"
                  onClick={() => setTags((prev) => prev.filter((value) => value !== tag))}
                >
                  {tag} x
                </Badge>
              ))}
            </div>
          )}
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
          <Button type="button" variant="outline" onClick={() => navigate("/knowledgebases")}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
