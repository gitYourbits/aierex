import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authService } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeBlendPageShell, authFormCard } from "@/components/layout/ThemeBlendPageShell";

export default function SignupPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await authService.signup(name, email, password);
      navigate("/home", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ThemeBlendPageShell>
      <div className="w-full max-w-sm text-center">
        <div className="mb-8">
          <h1 className="text-xl font-medium tracking-tight text-foreground">Create your account</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            New accounts are readers by default. You can apply to become a publisher from Settings when you&apos;re
            ready—reviewed by our team.
          </p>
          <p className="mt-3 text-xs text-muted-foreground leading-relaxed">
            After you sign in, you can try desk Q&amp;A with a daily allowance on information desks before buying credits; experience-desk
            posts do not use those credits in the current phase.{" "}
            <Link className="tb-inline-link font-medium text-foreground/90" to="/about#desks">
              Desks and trials in plain language
            </Link>
            .
          </p>
        </div>

        <form onSubmit={onSubmit} className={`${authFormCard} space-y-4 text-left`}>
          {error && <p className="text-sm text-destructive bg-destructive/10 rounded-lg p-2.5">{error}</p>}
          <div className="space-y-2">
            <label className="block text-sm font-medium">Name</label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium">Email</label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium">Password</label>
            <Input
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <p className="text-xs text-muted-foreground">Use at least 8 characters.</p>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Creating account..." : "Sign Up"}
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link className="tb-inline-link font-medium text-foreground/90" to="/login">
            Log in
          </Link>
        </p>
      </div>
    </ThemeBlendPageShell>
  );
}
