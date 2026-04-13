import { FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authService } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeBlendPageShell, authFormCard } from "@/components/layout/ThemeBlendPageShell";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await authService.login(email, password);
      const nextPath = (location.state as { from?: string } | null)?.from;
      if (authService.getActiveRole() === "admin") {
        navigate("/admin", { replace: true });
      } else {
        navigate(nextPath || "/home", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ThemeBlendPageShell>
      <div className="w-full max-w-sm text-center">
        <div className="mb-8">
          <h1 className="text-xl font-medium tracking-tight text-foreground">Welcome back</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to your account</p>
        </div>

        <form onSubmit={onSubmit} className={`${authFormCard} space-y-4 text-left`}>
          {error && <p className="text-sm text-destructive bg-destructive/10 rounded-lg p-2.5">{error}</p>}
          <div className="space-y-2">
            <label className="block text-sm font-medium">Email</label>
            <Input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium">Password</label>
            <Input
              type="password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link className="tb-inline-link font-medium text-foreground/90" to="/signup">
            Sign up
          </Link>
        </p>
      </div>
    </ThemeBlendPageShell>
  );
}
