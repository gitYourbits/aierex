import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { authService } from "@/services/authService";
import { categoryService } from "@/services/categoryService";
import { BUILTIN_CATEGORY_FALLBACK } from "@/constants/categories";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import type { CategoryOption } from "@/types";
import { cn } from "@/lib/utils";
import { PLATFORM_NAME } from "@/constants/branding";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

export function ReaderPreferencesForm() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [interests, setInterests] = useState("");
  const [goals, setGoals] = useState("");
  const [slugs, setSlugs] = useState<string[]>([]);
  const [tone, setTone] = useState<string>("");
  const [stepByStep, setStepByStep] = useState(false);
  const [opposingViews, setOpposingViews] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    categoryService
      .list()
      .then(setCategories)
      .catch(() => setCategories(BUILTIN_CATEGORY_FALLBACK));
  }, []);

  useEffect(() => {
    setInterests(user.reader_interests_narrative ?? "");
    setGoals(user.reader_platform_goals ?? "");
    setSlugs([...(user.reader_preferred_category_slugs ?? [])]);
    const rp = user.reader_rag_preferences ?? {};
    setTone(typeof rp.tone === "string" ? rp.tone : "");
    setStepByStep(Boolean(rp.step_by_step));
    setOpposingViews(Boolean(rp.opposing_views));
  }, [
    user.user_id,
    user.reader_interests_narrative,
    user.reader_platform_goals,
    user.reader_preferred_category_slugs,
    user.reader_rag_preferences,
  ]);

  const toggleSlug = (slug: string) => {
    setSlugs((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await authService.updateProfile({
        reader_interests_narrative: interests.trim(),
        reader_platform_goals: goals.trim(),
        reader_preferred_category_slugs: slugs,
        reader_rag_preferences: {
          tone: tone ? (tone as "beginner" | "concise" | "expert") : null,
          step_by_step: stepByStep,
          opposing_views: opposingViews,
        },
      });
      toast({ title: "Preferences saved", description: "Your feed and KB Q&A defaults are updated." });
    } catch (e) {
      toast({
        title: "Could not save",
        description: e instanceof Error ? e.message : "Update failed.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const catList = categories.length ? categories : BUILTIN_CATEGORY_FALLBACK;

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h2 className="text-lg font-medium text-foreground">Reader personalization</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Shapes your <span className="text-foreground font-medium">Home feed</span> together with likes and saves.
          Same preferences apply whether or not you use publisher workspace — reader flows are shared.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="rp-interests">What should we know about your interests?</Label>
        <Textarea
          id="rp-interests"
          value={interests}
          onChange={(e) => setInterests(e.target.value)}
          placeholder="Topics you care about, domains you follow, what you want to learn…"
          rows={5}
          className="resize-y min-h-[120px]"
        />
        <p className="text-xs text-muted-foreground">
          Used deterministically to infer category affinity (keywords matched to platform categories). Not sent to an LLM in this build.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="rp-goals">Why are you on {PLATFORM_NAME}?</Label>
        <Textarea
          id="rp-goals"
          value={goals}
          onChange={(e) => setGoals(e.target.value)}
          placeholder="e.g. career decisions, health research, immigration prep…"
          rows={4}
          className="resize-y min-h-[96px]"
        />
      </div>

      <div className="space-y-2">
        <Label>Preferred categories</Label>
        <p className="text-xs text-muted-foreground mb-2">
          Explicit boosts for the feed (in addition to inferred interests and your liked/saved desks).
        </p>
        <div className="flex flex-wrap gap-2">
          {catList.map((c) => {
            const on = slugs.includes(c.slug);
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => toggleSlug(c.slug)}
                className={cn(
                  "text-xs rounded-full border px-3 py-1.5 transition-colors",
                  on
                    ? "border-primary bg-primary/10 text-foreground font-medium"
                    : "border-border bg-background text-muted-foreground hover:bg-muted",
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-4">
        <div>
          <h3 className="text-sm font-medium text-foreground">Desk Q&amp;A (core RAG) defaults</h3>
          <p className="text-xs text-muted-foreground mt-1">
            Applied when you ask questions unless you override options in the query UI.
          </p>
        </div>
        <div className="space-y-2">
          <Label>Default tone</Label>
          <Select value={tone || "none"} onValueChange={(v) => setTone(v === "none" ? "" : v)}>
            <SelectTrigger className="max-w-xs">
              <SelectValue placeholder="Use query UI default" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No default (use query UI)</SelectItem>
              <SelectItem value="beginner">Beginner</SelectItem>
              <SelectItem value="concise">Concise</SelectItem>
              <SelectItem value="expert">Expert</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-4 max-w-md">
          <div>
            <Label htmlFor="rp-step">Step-by-step answers</Label>
            <p className="text-xs text-muted-foreground">Adds structured reasoning hints to queries.</p>
          </div>
          <Switch id="rp-step" checked={stepByStep} onCheckedChange={setStepByStep} />
        </div>
        <div className="flex items-center justify-between gap-4 max-w-md">
          <div>
            <Label htmlFor="rp-opp">Opposing views</Label>
            <p className="text-xs text-muted-foreground">Surfaces contrasting perspectives when relevant.</p>
          </div>
          <Switch id="rp-opp" checked={opposingViews} onCheckedChange={setOpposingViews} />
        </div>
      </div>

      <Button type="button" onClick={handleSave} disabled={saving}>
        {saving ? "Saving…" : "Save reader preferences"}
      </Button>
    </div>
  );
}
