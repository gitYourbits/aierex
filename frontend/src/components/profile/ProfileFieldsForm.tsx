import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { authService } from "@/services/authService";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { resolveMediaUrl } from "@/utils/mediaUrl";

type Props = {
  title?: string;
  onSaved?: () => void;
};

export function ProfileFieldsForm({ title = "Profile", onSaved }: Props) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [name, setName] = useState(user.name ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [location, setLocation] = useState(user.location ?? "");
  const [avatarUrlInput, setAvatarUrlInput] = useState(user.avatar_url ?? "");
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(user.name ?? "");
    setBio(user.bio ?? "");
    setLocation(user.location ?? "");
    setAvatarUrlInput(user.avatar_url ?? "");
  }, [user.name, user.bio, user.location, user.avatar_url, user.user_id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await authService.updateProfile({
        name: name.trim(),
        bio: bio.trim(),
        location: location.trim(),
        avatar_url: avatarUrlInput.trim() || "",
      });
      toast({ title: "Saved", description: "Your profile was updated." });
      onSaved?.();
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

  const avatarSrc = resolveMediaUrl(user.avatar_url);
  const initial = (user.name ?? "U").trim().charAt(0).toUpperCase() || "U";

  const onPickAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarBusy(true);
    try {
      await authService.uploadProfileAvatar(file);
      setAvatarUrlInput(authService.getCurrentUser().avatar_url ?? "");
      toast({ title: "Photo updated", description: "Your profile picture was saved." });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Could not upload image.",
        variant: "destructive",
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  const clearAvatar = async () => {
    setAvatarBusy(true);
    try {
      await authService.updateProfile({ avatar_url: "" });
      setAvatarUrlInput("");
      toast({ title: "Photo removed", description: "Your profile picture was cleared." });
    } catch (err) {
      toast({
        title: "Could not remove",
        description: err instanceof Error ? err.message : "Update failed.",
        variant: "destructive",
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {title && <h2 className="text-lg font-medium text-foreground">{title}</h2>}
      <div className="space-y-4 max-w-xl">
        <div className="flex items-start gap-4">
          <div
            className="h-16 w-16 shrink-0 rounded-full border border-border bg-muted/40 overflow-hidden flex items-center justify-center text-lg font-medium text-muted-foreground"
            aria-hidden={Boolean(avatarSrc)}
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </div>
          <div className="space-y-2 min-w-0">
            <Label>Profile photo</Label>
            <p className="text-xs text-muted-foreground">PNG, JPEG, WebP, or GIF — max 2MB. Stored with your account.</p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={avatarFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={onPickAvatar}
              />
              <Button type="button" variant="secondary" size="sm" disabled={avatarBusy} onClick={() => avatarFileRef.current?.click()}>
                {avatarBusy ? "Working…" : "Upload photo"}
              </Button>
              {(user.avatar_url ?? "").trim() !== "" && (
                <Button type="button" variant="ghost" size="sm" disabled={avatarBusy} onClick={() => void clearAvatar()}>
                  Remove
                </Button>
              )}
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-avatar-url">Or image URL (https only)</Label>
          <Input
            id="pf-avatar-url"
            value={avatarUrlInput}
            onChange={(e) => setAvatarUrlInput(e.target.value)}
            placeholder="https://…"
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">Saved with &quot;Save changes&quot; below. Uploads set this automatically.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-name">Display name</Label>
          <Input
            id="pf-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            autoComplete="name"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-bio">Bio</Label>
          <Textarea
            id="pf-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A short introduction"
            rows={4}
            className="resize-y min-h-[100px]"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pf-location">Location</Label>
          <Input
            id="pf-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, region"
            autoComplete="address-level1"
          />
        </div>
        <Button type="button" onClick={handleSave} disabled={saving || !name.trim()}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}
