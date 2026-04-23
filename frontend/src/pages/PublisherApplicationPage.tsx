import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { publisherApplicationService } from "@/services/publisherApplicationService";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, HelpCircle, Info, MessageSquareText, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

function prefillFromAnswers(a: Record<string, unknown>) {
  return {
    professionalTitle: String(a.professional_title ?? ""),
    yearsExperience: String(a.years_experience ?? ""),
    primaryDomain: String(a.primary_domain ?? ""),
    rolesAndImpact: String(a.roles_and_impact ?? ""),
    credentialsOrProof: String(a.credentials_or_proof ?? ""),
    motivation: String(a.motivation ?? ""),
    briefSelfDescription: String(a.brief_self_description ?? ""),
    personalLearning: String(a.personal_learning ?? ""),
    problemSolvingApproach: String(a.problem_solving_approach ?? ""),
    integrityRating:
      typeof a.integrity_self_rating === "number" && a.integrity_self_rating >= 1 && a.integrity_self_rating <= 5
        ? String(a.integrity_self_rating)
        : "",
    additionalNotes: String(a.additional_notes ?? ""),
  };
}

export default function PublisherApplicationPage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [existingStatus, setExistingStatus] = useState<string | null>(null);
  const [adminRemarks, setAdminRemarks] = useState<string | null>(null);

  const [professionalTitle, setProfessionalTitle] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");
  const [primaryDomain, setPrimaryDomain] = useState("");
  const [rolesAndImpact, setRolesAndImpact] = useState("");
  const [credentialsOrProof, setCredentialsOrProof] = useState("");
  const [motivation, setMotivation] = useState("");
  const [briefSelfDescription, setBriefSelfDescription] = useState("");
  const [personalLearning, setPersonalLearning] = useState("");
  const [problemSolvingApproach, setProblemSolvingApproach] = useState("");
  const [integrityRating, setIntegrityRating] = useState<string>("");
  const [additionalNotes, setAdditionalNotes] = useState("");

  useEffect(() => {
    if (user.author_opted_in) {
      navigate("/knowledgebases", { replace: true });
      return;
    }
    if (isAdmin) {
      navigate("/admin", { replace: true });
      return;
    }
    publisherApplicationService
      .getMine()
      .then((r) => {
        const app = r.application;
        if (!app) {
          setExistingStatus(null);
          return;
        }
        const st = app.status;
        setExistingStatus(st);
        setAdminRemarks(app.admin_remarks ?? null);

        if (st === "pending" || st === "approved") {
          navigate("/publisher", { replace: true });
          return;
        }

        if (st === "clarification_requested" || st === "rejected") {
          const p = prefillFromAnswers((app.answers ?? {}) as Record<string, unknown>);
          setProfessionalTitle(p.professionalTitle);
          setYearsExperience(p.yearsExperience);
          setPrimaryDomain(p.primaryDomain);
          setRolesAndImpact(p.rolesAndImpact);
          setCredentialsOrProof(p.credentialsOrProof);
          setMotivation(p.motivation);
          setBriefSelfDescription(p.briefSelfDescription);
          setPersonalLearning(p.personalLearning);
          setProblemSolvingApproach(p.problemSolvingApproach);
          setIntegrityRating(p.integrityRating);
          setAdditionalNotes(p.additionalNotes);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user.author_opted_in, isAdmin, navigate]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const rating = Number(integrityRating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      toast({ title: "Integrity rating", description: "Choose a rating from 1 to 5.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      await publisherApplicationService.submit({
        professional_title: professionalTitle.trim(),
        years_experience: yearsExperience.trim(),
        primary_domain: primaryDomain.trim(),
        roles_and_impact: rolesAndImpact.trim(),
        credentials_or_proof: credentialsOrProof.trim(),
        motivation: motivation.trim(),
        brief_self_description: briefSelfDescription.trim(),
        personal_learning: personalLearning.trim(),
        problem_solving_approach: problemSolvingApproach.trim(),
        integrity_self_rating: rating,
        additional_notes: additionalNotes.trim(),
      });
      toast({
        title: existingStatus === "clarification_requested" || existingStatus === "rejected" ? "Application updated" : "Application submitted",
        description:
          existingStatus === "clarification_requested" || existingStatus === "rejected"
            ? "Your responses are back in the review queue."
            : "We’ll email you when your request has been reviewed.",
      });
      navigate("/publisher", { replace: true });
    } catch (err) {
      toast({
        title: "Could not submit",
        description: err instanceof Error ? err.message : "Try again later.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  const isResubmit = existingStatus === "clarification_requested" || existingStatus === "rejected";

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:py-10">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mb-8 space-y-2">
        <h1 className="text-2xl font-medium tracking-tight text-foreground">
          {isResubmit ? "Update your publisher application" : "Apply to publish"}
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {isResubmit
            ? "Review your previous answers, make updates, and submit again for another review."
            : "A short qualification questionnaire helps us keep quality high and understand how you'll show up as a publisher."}
        </p>
      </div>

      {existingStatus === "clarification_requested" ? (
        <Alert className="mb-6 border-sky-500/30 bg-sky-500/5">
          <HelpCircle className="h-4 w-4 text-sky-700 dark:text-sky-300" />
          <AlertTitle className="text-foreground">Clarification requested</AlertTitle>
          <AlertDescription className="space-y-3 text-muted-foreground leading-relaxed">
            <p>
              The team needs more detail before they can approve your application. Address the points below in your
              answers, then resubmit.
            </p>
            {adminRemarks ? (
              <div className="rounded-lg border border-sky-500/20 bg-background/80 p-3 text-sm text-foreground">
                <span className="flex items-center gap-1.5 text-xs font-medium text-sky-900 dark:text-sky-100 mb-1">
                  <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
                  From the review team
                </span>
                <p className="whitespace-pre-wrap">{adminRemarks}</p>
              </div>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {existingStatus === "rejected" ? (
        <Alert className="mb-6 border-border bg-muted/20">
          <Sparkles className="h-4 w-4 text-primary" />
          <AlertTitle className="text-foreground">New application</AlertTitle>
          <AlertDescription className="text-muted-foreground leading-relaxed">
            Your previous request was not approved. You can submit a fresh application below. Consider the prior feedback
            {adminRemarks ? " in the note" : ""} when you revise your answers.
          </AlertDescription>
        </Alert>
      ) : null}

      {existingStatus === "rejected" && adminRemarks ? (
        <div className="mb-6 rounded-lg border border-border/80 bg-muted/15 p-3 text-sm space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Previous note</p>
          <p className="whitespace-pre-wrap leading-relaxed">{adminRemarks}</p>
        </div>
      ) : null}

      <Alert className="mb-8 border-border/80 bg-muted/25 dark:bg-muted/15">
        <Info className="h-4 w-4 text-primary" />
        <AlertTitle className="text-foreground">How we think about qualification</AlertTitle>
        <AlertDescription className="text-sm leading-relaxed text-muted-foreground">
          Our standards are strict but not rigid. If you are early in your career with limited on-paper experience, you can
          still become a publisher—and sometimes a stronger one—depending on how you approach challenges and how you
          think. We care about a leader mindset; this questionnaire is designed to surface that. Please answer with care
          and honesty: integrity checks and review processes are taken seriously. We welcome ambitious people with modest
          formal credentials, but we reject dishonesty. This is only a sanitary check to protect the platform from misleading
          or low-quality information, and our team replies at the earliest.
        </AlertDescription>
      </Alert>

      <form onSubmit={onSubmit} className="space-y-6 rounded-2xl border border-border bg-card/80 p-5 md:p-8 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="pt">Professional title or role you identify with</Label>
            <Input
              id="pt"
              required
              value={professionalTitle}
              onChange={(e) => setProfessionalTitle(e.target.value)}
              placeholder="e.g. Oncology researcher, independent analyst, student builder"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="yrs">Years of relevant experience (approximate)</Label>
            <Input
              id="yrs"
              required
              value={yearsExperience}
              onChange={(e) => setYearsExperience(e.target.value)}
              placeholder="e.g. 0–1, 3–5, 10+"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dom">Primary domain or focus</Label>
            <Input
              id="dom"
              required
              value={primaryDomain}
              onChange={(e) => setPrimaryDomain(e.target.value)}
              placeholder="e.g. Climate policy, software architecture"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="roles">Official experience & impact</Label>
          <p className="text-xs text-muted-foreground">
            Roles, organizations, or projects—what you did, with what scope, and what changed because of your work.
          </p>
          <Textarea
            id="roles"
            required
            minLength={30}
            rows={5}
            className="resize-y min-h-[120px]"
            value={rolesAndImpact}
            onChange={(e) => setRolesAndImpact(e.target.value)}
            placeholder="Be specific. Metrics, timelines, and references help."
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="proof">Proof or verification you can share</Label>
          <p className="text-xs text-muted-foreground">
            Links, public profiles, certifications, portfolios, or how we could reasonably verify your background.
          </p>
          <Textarea
            id="proof"
            required
            minLength={10}
            rows={4}
            value={credentialsOrProof}
            onChange={(e) => setCredentialsOrProof(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="why">What do you want to publish on this platform?</Label>
          <p className="text-xs text-muted-foreground">
            Topics, formats, and who you hope to help—place this before the reflective questions below.
          </p>
          <Textarea
            id="why"
            required
            minLength={20}
            rows={4}
            value={motivation}
            onChange={(e) => setMotivation(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="brief">Describe yourself briefly</Label>
          <p className="text-xs text-muted-foreground">A short snapshot of who you are beyond titles and credentials.</p>
          <Textarea
            id="brief"
            required
            minLength={10}
            rows={3}
            value={briefSelfDescription}
            onChange={(e) => setBriefSelfDescription(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="learn">Expertise beyond formal jobs</Label>
          <p className="text-xs text-muted-foreground">Self-directed learning, communities, side projects, teaching.</p>
          <Textarea
            id="learn"
            required
            minLength={10}
            rows={4}
            value={personalLearning}
            onChange={(e) => setPersonalLearning(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="problems">How do you approach problems in life?</Label>
          <p className="text-xs text-muted-foreground">
            Explain with specific examples—real situations beat abstract slogans.
          </p>
          <Textarea
            id="problems"
            required
            minLength={20}
            rows={5}
            className="resize-y min-h-[120px]"
            value={problemSolvingApproach}
            onChange={(e) => setProblemSolvingApproach(e.target.value)}
          />
        </div>

        <div className="space-y-2 max-w-xs">
          <Label>Self-assessment: integrity and consistency (1 = lowest, 5 = highest)</Label>
          <Select value={integrityRating} onValueChange={setIntegrityRating} required>
            <SelectTrigger className={cn(!integrityRating && "text-muted-foreground")}>
              <SelectValue placeholder="Select 1–5" />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="more">Anything else we should know? (optional)</Label>
          <Textarea id="more" rows={3} value={additionalNotes} onChange={(e) => setAdditionalNotes(e.target.value)} />
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Button type="submit" disabled={submitting}>
            {submitting ? "Submitting…" : isResubmit ? "Resubmit application" : "Submit application"}
          </Button>
          <Button type="button" variant="ghost" asChild>
            <Link to="/publisher">Application status</Link>
          </Button>
          <Button type="button" variant="ghost" asChild>
            <Link to="/settings?section=authorship">Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
