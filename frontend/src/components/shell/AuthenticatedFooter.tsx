import { Link } from "react-router-dom";

export function AuthenticatedFooter() {
  return (
    <footer className="border-t bg-background mt-auto">
      <div className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-xs">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">ExpertEase</p>
          <p className="text-muted-foreground">
            Trusted knowledge execution for authors, readers, and evidence-first collaboration.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">Product</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Home</Link>
          <Link to="/explore" className="block text-muted-foreground hover:text-foreground transition-colors">Explore</Link>
          <Link to="/knowledgebases" className="block text-muted-foreground hover:text-foreground transition-colors">Knowledge bases</Link>
          <Link to="/community" className="block text-muted-foreground hover:text-foreground transition-colors">Discussions</Link>
          <Link to="/chats" className="block text-muted-foreground hover:text-foreground transition-colors">Chats</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">For you</p>
          <Link to="/home" className="block text-muted-foreground hover:text-foreground transition-colors">Feed</Link>
          <Link to="/assistant" className="block text-muted-foreground hover:text-foreground transition-colors">Assistant</Link>
          <Link to="/trust" className="block text-muted-foreground hover:text-foreground transition-colors">Trust & reputation</Link>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">Account</p>
          <Link to="/settings" className="block text-muted-foreground hover:text-foreground transition-colors">Settings</Link>
          <a href="mailto:founders@expertease.app" className="block text-muted-foreground hover:text-foreground transition-colors">Contact</a>
        </div>
      </div>
    </footer>
  );
}
