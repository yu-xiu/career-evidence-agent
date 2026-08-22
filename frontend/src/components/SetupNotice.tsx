import { Display, Mono } from "./Typography";

/** Shown when the Supabase env vars are missing, instead of failing to a blank page. */
export function SetupNotice() {
  return (
    <div className="min-h-dvh flex items-center justify-center p-6 bg-background">
      <div
        className="bg-card rounded-xl border border-border p-8 max-w-lg w-full"
        style={{ boxShadow: "0 2px 12px rgba(26,31,54,0.05)" }}
      >
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">SETUP</Mono>
        <Display className="text-2xl font-bold text-foreground block mb-3">
          Connect Supabase to continue
        </Display>
        <p className="text-sm text-muted-foreground leading-relaxed mb-5">
          Add your project URL and anon key to <code>frontend/.env</code>, then restart the dev
          server. You will find both under Project Settings → API in the Supabase dashboard.
        </p>
        <pre className="bg-muted/50 border border-border rounded-lg p-4 text-xs overflow-x-auto text-foreground">
          {`VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...`}
        </pre>
      </div>
    </div>
  );
}
