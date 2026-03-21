import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { authService } from "@/services/authService";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";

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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user.name ?? "");
    setBio(user.bio ?? "");
    setLocation(user.location ?? "");
  }, [user.name, user.bio, user.location, user.user_id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await authService.updateProfile({
        name: name.trim(),
        bio: bio.trim(),
        location: location.trim(),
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

  return (
    <div className="space-y-6">
      {title && <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
      <div className="space-y-4 max-w-xl">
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
