"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, LogOut } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { usePortfolio } from "@/components/portfolio-provider";
import { isSupabaseConfigured, createClient } from "@/lib/supabase/client";
import { toast } from "sonner";

export function ProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, isAnonymous, storageMode, upgradeAccount, signIn, signOut } =
    usePortfolio();
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    (user?.user_metadata?.avatar_url as string | undefined) ?? null,
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const isFullAccount = user && !isAnonymous;
  const supabaseReady = isSupabaseConfigured();

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") await upgradeAccount(email, password);
      else await signIn(email, password);
      onOpenChange(false);
    } catch {
      /* toast handled in provider */
    } finally {
      setBusy(false);
    }
  }

  async function handleAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    const supabase = createClient();
    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true });
    if (error) { toast.error("Avatar upload failed"); return; }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    await supabase.auth.updateUser({ data: { avatar_url: data.publicUrl } });
    await supabase
      .from("profiles")
      .update({ photo_url: data.publicUrl })
      .eq("id", user.id);
    setAvatarUrl(data.publicUrl);
    toast.success("Avatar updated");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader className="items-center text-center">
          <div className="group relative mx-auto">
            <Avatar className="size-16">
              {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
              <AvatarFallback className="bg-gradient-brand text-lg text-white">
                {(user?.email?.[0] ?? "G").toUpperCase()}
              </AvatarFallback>
            </Avatar>
            {isFullAccount && (
              <button
                onClick={() => fileRef.current?.click()}
                className="absolute inset-0 grid place-items-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100"
                aria-label="Change avatar"
              >
                <Camera className="size-5 text-white" />
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleAvatar}
            />
          </div>

          <DialogTitle>
            {isFullAccount ? user.email : "Your portfolio"}
          </DialogTitle>

          <DialogDescription>
            {isFullAccount
              ? "Your account is secured. Your portfolio syncs across devices."
              : storageMode === "local"
              ? "Your data is saved in this browser only. Create an account to keep it permanently — your current assets will carry over."
              : "You're in a guest session. Create an account to save your portfolio across devices — your assets carry over automatically."}
          </DialogDescription>
        </DialogHeader>

        {isFullAccount ? (
          <Button variant="outline" onClick={() => signOut()} className="w-full">
            <LogOut className="size-4" /> Sign out
          </Button>
        ) : !supabaseReady ? (
          /* No Supabase configured — show a helpful setup note */
          <div className="rounded-xl border border-dashed border-border bg-muted/40 p-4 text-center text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Cloud sync not configured</p>
            <p className="mt-1">
              Add your Supabase keys to{" "}
              <code className="rounded bg-secondary px-1 text-xs">.env.local</code>{" "}
              to enable account creation and cross-device sync. See{" "}
              <span className="font-medium text-foreground">README.md</span> for
              setup instructions.
            </p>
          </div>
        ) : (
          <>
            {/* Tab: Create account / Sign in */}
            <div className="flex rounded-lg bg-secondary p-1 text-sm">
              <button
                onClick={() => setMode("signup")}
                className={`flex-1 rounded-md py-1.5 transition-colors ${
                  mode === "signup"
                    ? "bg-background font-medium"
                    : "text-muted-foreground"
                }`}
              >
                Create account
              </button>
              <button
                onClick={() => setMode("signin")}
                className={`flex-1 rounded-md py-1.5 transition-colors ${
                  mode === "signin"
                    ? "bg-background font-medium"
                    : "text-muted-foreground"
                }`}
              >
                Sign in
              </button>
            </div>

            <form onSubmit={handleAuth} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-email">Email</Label>
                <Input
                  id="p-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-password">Password</Label>
                <Input
                  id="p-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full">
                {busy && <Loader2 className="size-4 animate-spin" />}
                {mode === "signup" ? "Create account & save portfolio" : "Sign in"}
              </Button>
              {mode === "signup" && (
                <p className="text-center text-xs text-muted-foreground">
                  Your {storageMode === "local" ? "local" : "existing"} assets will
                  carry over automatically.
                </p>
              )}
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
