import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { getAccount, type AccountSnapshot } from "../lib/account";
import { quotaBlockFrom, quotaBlockFromAccount, type QuotaBlock } from "../lib/billing";
import { readScreenshots, type MemoryDraft } from "../lib/memory";
import { QuotaWall } from "./QuotaWall";
import { Mono } from "./Typography";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";
/** Same ceiling the route enforces. Checked here so a fifth image is a note, not a 400. */
const MAX_IMAGES = 4;

/**
 * Turn a screenshot of the person's own work into entries they can save.
 *
 * Paste is the first class way in, because that is where a screenshot already is: on
 * macOS a region capture goes to the clipboard, and on Windows so does a Snip. Asking
 * someone to save the image to disk first only to browse back to it is a detour.
 *
 * The images never reach the database. They are read once and dropped, and what comes
 * back is a draft the person checks before anything is filed.
 */
export function ScreenshotImport({
  onDrafts,
  onCancel,
}: {
  onDrafts: (drafts: MemoryDraft[]) => void;
  onCancel: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<QuotaBlock | null>(null);
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wall = blocked ?? quotaBlockFromAccount(account, "screenshot_read");

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  // Read once when the importer opens, so a plan already at zero shows the wall before
  // anyone picks four images and waits on a read that is going to be refused.
  useEffect(() => {
    void getAccount()
      .then(setAccount)
      .catch(() => setAccount(null));
  }, []);

  function add(incoming: File[]) {
    const images = incoming.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) {
      setError("That was not an image. Screenshots only here.");
      return;
    }
    setError(null);
    setFiles((current) => {
      const room = MAX_IMAGES - current.length;
      setNote(images.length > room ? `Up to ${MAX_IMAGES} screenshots at a time.` : null);
      return [...current, ...images.slice(0, room)];
    });
  }

  // Window level, not on the drop zone, because a pasted screenshot has no focused
  // element behind it and nobody clicks the box first.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (pasted.length === 0) return;
      e.preventDefault();
      add(pasted);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  async function read() {
    setReading(true);
    setError(null);
    try {
      const drafts = await readScreenshots(files);
      if (drafts.length === 0) {
        setError("No work history in that screenshot. Try one that shows a role and its bullets.");
        return;
      }
      onDrafts(drafts);
    } catch (err) {
      const refused = quotaBlockFrom(err);
      if (refused) setBlocked(refused);
      else setError(err instanceof Error ? err.message : "Could not read that screenshot.");
    } finally {
      setReading(false);
    }
  }

  // Nothing on this card can be done until the plan changes, so the wall stands in for the
  // whole importer rather than sitting inside it. Close stays, because the button that opens
  // the importer is hidden while it is open.
  if (wall) {
    return (
      <div className="mb-4">
        <QuotaWall block={wall} action="read this screenshot" />
        <button
          type="button"
          onClick={onCancel}
          className="mt-3 px-4 py-2 text-sm rounded-lg border border-border text-muted-foreground hover:text-foreground transition-colors"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div
      className="bg-card rounded-xl border border-border p-5 sm:p-6 mb-4"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <div className="flex items-start justify-between gap-3 mb-1">
        <Mono className="label-xs text-muted-foreground tracking-widest block">
          READ A SCREENSHOT
        </Mono>
        <button
          type="button"
          onClick={onCancel}
          className="text-muted-foreground/60 hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <X size={14} />
        </button>
      </div>
      <p className="text-sm text-muted-foreground mb-4 max-w-2xl">
        Screenshot a role from your resume, a profile page, or a review, then paste it here. The
        text comes back as entries you can correct before saving. The image itself is not stored.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(Array.from(e.dataTransfer.files));
        }}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-lg p-8 text-center transition-all cursor-pointer ${
          dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/40 hover:bg-muted/30"
        }`}
      >
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3 transition-colors ${
            dragging ? "bg-primary/10" : "bg-muted"
          }`}
        >
          <ImagePlus size={18} className={dragging ? "text-primary" : "text-muted-foreground"} />
        </div>
        <p className="text-sm text-foreground font-medium mb-1">Paste or drop a screenshot</p>
        <Mono className="label-sm text-muted-foreground">or click to browse images</Mono>
      </div>

      {previews.length > 0 && (
        <div className="flex flex-wrap gap-3 mt-4">
          {previews.map((url, i) => (
            <div key={url} className="relative">
              <img
                src={url}
                alt={files[i]?.name || `Screenshot ${i + 1}`}
                className="h-24 w-32 object-cover rounded-lg border border-border bg-muted"
              />
              <button
                type="button"
                onClick={() => setFiles((current) => current.filter((_, at) => at !== i))}
                className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-card border border-border text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                aria-label={`Remove screenshot ${i + 1}`}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {note && <p className="text-sm text-muted-foreground mt-3">{note}</p>}
      {error && <p className="text-sm text-destructive mt-3">{error}</p>}

      <div className="flex items-center gap-2 mt-4">
        <button
          type="button"
          onClick={() => void read()}
          disabled={files.length === 0 || reading}
          className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {reading && <Loader2 size={13} className="animate-spin" />}
          {reading ? "Reading…" : "Read screenshot"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg border border-border text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
