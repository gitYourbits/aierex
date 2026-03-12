import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { authService } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SignupPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountType, setAccountType] = useState<"reader" | "author">("reader");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await authService.signup(name, email, password, accountType);
      navigate(user.role === "author" || user.role === "expert" ? "/author/dashboard" : "/reader/feed", {
        replace: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 font-semibold text-lg mb-2">
            <BookOpen className="h-5 w-5" />
            Expertease
          </Link>
          <h1 className="text-xl font-bold">Create your account</h1>
          <p className="text-sm text-muted-foreground">Get started with ExpertEase</p>
        </div>

        <form onSubmit={onSubmit} className="rounded-2xl border bg-card p-6 space-y-4 shadow-sm">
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
          <div className="space-y-2">
            <label className="block text-sm font-medium">Account Type</label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={accountType === "reader" ? "default" : "outline"}
                size="sm"
                onClick={() => setAccountType("reader")}
              >
                Reader
              </Button>
              <Button
                type="button"
                variant={accountType === "author" ? "default" : "outline"}
                size="sm"
                onClick={() => setAccountType("author")}
              >
                Author
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">A secure workspace is created automatically for your account.</p>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Creating account..." : "Sign Up"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground mt-4">
          Already have an account?{" "}
          <Link className="text-foreground hover:underline font-medium" to="/login">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

