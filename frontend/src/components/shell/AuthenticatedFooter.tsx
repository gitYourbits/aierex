import { Link } from "react-router-dom";
import { PLATFORM_NAME } from "@/constants/branding";

export function AuthenticatedFooter() {
  return (
    <footer className="border-t bg-background/95 backdrop-blur-sm supports-[backdrop-filter]:bg-background/80 shrink-0">
      <div className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-xs">
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">{PLATFORM_NAME}</p>
          <p className="text-muted-foreground">
            Browse knowledge and experience desks, connect with publishers, and use {PLATFORM_NAME}&apos;s AI where it helps.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Product</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Home</Link>
          <Link to="/explore" className="block text-muted-foreground hover:text-foreground transition-colors">Explore</Link>
          <Link to="/knowledgebases" className="block text-muted-foreground hover:text-foreground transition-colors">Desks</Link>
          <Link to="/community" className="block text-muted-foreground hover:text-foreground transition-colors">Discussions</Link>
          <Link to="/chats" className="block text-muted-foreground hover:text-foreground transition-colors">Chats</Link>
          <Link to="/about" className="block text-muted-foreground hover:text-foreground transition-colors">About</Link>
          <Link to="/terms" className="block text-muted-foreground hover:text-foreground transition-colors">Terms</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">For you</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Feed</Link>
          <Link to="/assistant" className="block text-muted-foreground hover:text-foreground transition-colors">Assistant</Link>
          <Link to="/trust" className="block text-muted-foreground hover:text-foreground transition-colors">Trust & reputation</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Account</p>
          <Link to="/settings" className="block text-muted-foreground hover:text-foreground transition-colors">Settings</Link>
          <a href="mailto:hello@aierex.com" className="block text-muted-foreground hover:text-foreground transition-colors">Contact</a>
        </div>
      </div>
    </footer>
  );
}
