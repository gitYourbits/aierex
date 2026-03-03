import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authService } from "@/services/authService";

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
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-lg border bg-card p-6 space-y-4">
        <h1 className="text-xl font-semibold">Create your account</h1>
        <div>
          <label className="block text-sm mb-1">Name</label>
          <input
            required
            className="w-full border rounded px-3 py-2 bg-background"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm mb-1">Email</label>
          <input
            type="email"
            required
            className="w-full border rounded px-3 py-2 bg-background"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm mb-1">Password</label>
          <input
            type="password"
            minLength={8}
            required
            className="w-full border rounded px-3 py-2 bg-background"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="mt-1 text-xs text-muted-foreground">Use at least 8 characters.</p>
        </div>
        <div>
          <label className="block text-sm mb-1">Account Type</label>
          <select
            className="w-full border rounded px-3 py-2 bg-background"
            value={accountType}
            onChange={(e) => setAccountType(e.target.value as "reader" | "author")}
          >
            <option value="reader">Reader</option>
            <option value="author">Author</option>
          </select>
          <p className="mt-1 text-xs text-muted-foreground">A secure workspace is created automatically for your account.</p>
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-primary text-primary-foreground px-3 py-2 disabled:opacity-60"
        >
          {loading ? "Creating account..." : "Sign up"}
        </button>
        <p className="text-sm text-muted-foreground">
          Already have an account? <Link className="text-primary underline" to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}

