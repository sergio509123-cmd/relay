"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ConnectionPublic,
  TargetPlatform,
  UploadPublic,
} from "@/lib/types";
import { PLATFORM_LABELS, TARGET_LABELS } from "@/lib/types";

type StatusPayload = {
  viewer: { name: string; email: string; simulated: boolean };
  platforms: Record<string, { configured: boolean }>;
};

const TARGETS: TargetPlatform[] = [
  "youtube",
  "facebook_feed",
  "facebook_reels",
  "tiktok",
];

function statusTone(status: string): string {
  if (status === "success") return "text-[var(--ok)]";
  if (status === "failed") return "text-[var(--danger)]";
  if (status === "uploading") return "text-[var(--mint)]";
  return "text-[var(--muted)]";
}

export default function AppShell() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [connections, setConnections] = useState<ConnectionPublic[]>([]);
  const [uploads, setUploads] = useState<UploadPublic[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [selected, setSelected] = useState<TargetPlatform[]>([
    "youtube",
    "tiktok",
  ]);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connBusy, setConnBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const [s, c, u] = await Promise.all([
      fetch("/api/status").then((r) => r.json()),
      fetch("/api/connections").then((r) => r.json()),
      fetch("/api/uploads").then((r) => r.json()),
    ]);
    setStatus(s);
    setConnections(c.connections || []);
    setUploads(u.uploads || []);
  }, []);

  useEffect(() => {
    void refresh().catch(() =>
      setError("Could not load workspace. Refresh and try again."),
    );
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get("oauth");
    const platform = params.get("platform");
    if (oauth === "connected" && platform) {
      setMessage(`${PLATFORM_LABELS[platform as keyof typeof PLATFORM_LABELS] || platform} connected.`);
      window.history.replaceState({}, "", "/");
    } else if (oauth === "error") {
      setError(params.get("message") || "OAuth failed");
      window.history.replaceState({}, "", "/");
    }
  }, [refresh]);

  const connectedMap = useMemo(() => {
    const map = new Map(connections.map((c) => [c.platform, c]));
    return map;
  }, [connections]);

  const anyDemo = connections.some((c) => c.connected && c.demo);
  const allLiveConfigured =
    Boolean(status?.platforms?.youtube?.configured) &&
    Boolean(status?.platforms?.facebook?.configured) &&
    Boolean(status?.platforms?.tiktok?.configured);

  function acceptVideoFile(next: File | null) {
    if (!next) {
      setFile(null);
      return;
    }
    const ok =
      next.type.startsWith("video/") ||
      /\.(mp4|mov|m4v|webm|mkv)$/i.test(next.name);
    if (!ok) {
      setError(
        "Pick a video file (MP4/MOV). Photos like JPG/PNG cannot be posted.",
      );
      setFile(null);
      return;
    }
    setError(null);
    setFile(next);
  }

  function toggleTarget(t: TargetPlatform) {
    setSelected((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
  }

  async function connect(platform: "youtube" | "facebook" | "tiktok") {
    setConnBusy(platform);
    setError(null);
    try {
      const res = await fetch(`/api/oauth/${platform}/start`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Connect failed");
      if (json.mode === "demo") {
        setMessage(
          `${PLATFORM_LABELS[platform]} connected in demo mode (no API secrets).`,
        );
        await refresh();
      } else if (json.url) {
        window.location.href = json.url as string;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connect failed");
    } finally {
      setConnBusy(null);
    }
  }

  async function disconnect(platform: "youtube" | "facebook" | "tiktok") {
    setConnBusy(platform);
    setError(null);
    try {
      const res = await fetch(`/api/oauth/${platform}/disconnect`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Disconnect failed");
      setMessage(`${PLATFORM_LABELS[platform]} disconnected.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Disconnect failed");
    } finally {
      setConnBusy(null);
    }
  }

  async function submit() {
    setError(null);
    setMessage(null);
    if (!file) {
      setError("Choose a video file first.");
      return;
    }
    if (!title.trim()) {
      setError("Add a title.");
      return;
    }
    if (selected.length === 0) {
      setError("Pick at least one destination.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("title", title.trim());
      form.set("description", description.trim());
      form.set("tags", tags);
      form.set("scheduledAt", scheduledAt);
      form.set("targets", JSON.stringify(selected));
      form.set("video", file);
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");
      const usedDemo = connections.some(
        (c) =>
          c.connected &&
          c.demo &&
          selected.some((t) =>
            t.startsWith("facebook")
              ? c.platform === "facebook"
              : c.platform === t,
          ),
      );
      setMessage(
        usedDemo
          ? "Demo fan-out finished. These are simulated posts — nothing was sent to real YouTube/Facebook/TikTok until you add API secrets."
          : "Upload fan-out finished. Check the queue for per-platform status.",
      );
      setFile(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-5 pb-20 pt-8 sm:px-8">
      <header className="mb-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="brand-mark" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <div className="font-display text-lg font-bold tracking-wide text-sand sm:text-xl">
            Ripple
          </div>
        </div>
        <div className="text-right text-sm text-[var(--muted)]">
          {status?.viewer?.simulated ? (
            <span>Local preview viewer</span>
          ) : (
            <span>{status?.viewer?.name || "Signed in"}</span>
          )}
        </div>
      </header>

      {(anyDemo || !allLiveConfigured) && (
        <div className="mb-8 rounded-xl border border-[rgba(240,195,90,0.35)] bg-[rgba(240,195,90,0.1)] px-4 py-3 text-sm text-[var(--warn)]">
          <strong className="font-semibold text-sand">Demo mode.</strong>{" "}
          Connect demo posts are simulated. Nothing goes to your real YouTube,
          Facebook, or TikTok until those API secrets are added and you Connect
          for real.
        </div>
      )}

      <section className="mb-14 grid items-end gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <div>
          <p className="rise font-display text-5xl font-extrabold leading-[0.95] tracking-tight text-sand sm:text-6xl md:text-7xl">
            Ripple
          </p>
          <h1 className="rise rise-delay-1 mt-4 max-w-xl font-display text-2xl font-semibold leading-snug text-sand/90 sm:text-3xl">
            One upload. Every feed.
          </h1>
          <p className="rise rise-delay-2 mt-4 max-w-lg text-base leading-relaxed text-[var(--muted)] sm:text-lg">
            Drop a video once, choose YouTube, Facebook Feed, Reels, and TikTok,
            and Ripple fans the post out for you.
          </p>
          <div className="rise rise-delay-3 mt-7">
            <a href="#workspace" className="btn btn-primary">
              Open upload workspace
            </a>
          </div>
        </div>
        <div className="panel rise rise-delay-2 p-5 sm:p-6">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--mint)]">
            Connections
          </p>
          <ul className="space-y-3">
            {(["youtube", "facebook", "tiktok"] as const).map((platform) => {
              const conn = connectedMap.get(platform);
              const configured = conn?.configured ?? false;
              return (
                <li
                  key={platform}
                  className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-3 last:border-0 last:pb-0"
                >
                  <div>
                    <div className="font-medium text-sand">
                      {PLATFORM_LABELS[platform]}
                    </div>
                    <div className="text-xs text-[var(--muted)]">
                      {conn?.connected
                        ? `${conn.demo ? "Demo · " : ""}${conn.accountName}`
                        : configured
                          ? "Not connected"
                          : "Demo mode ready"}
                    </div>
                  </div>
                  {conn?.connected ? (
                    <button
                      className="btn btn-ghost text-sm"
                      disabled={connBusy === platform}
                      onClick={() => void disconnect(platform)}
                    >
                      Disconnect
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost text-sm"
                      disabled={connBusy === platform}
                      onClick={() => void connect(platform)}
                    >
                      {configured ? "Connect" : "Connect demo"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section id="workspace" className="panel p-5 sm:p-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-sand">
              Upload workspace
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Title, optional schedule/tags, destinations, then publish once.
            </p>
          </div>
          {(message || error) && (
            <p
              className={`max-w-md text-sm ${error ? "text-[var(--danger)]" : "text-[var(--mint)]"}`}
            >
              {error || message}
            </p>
          )}
        </div>

        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <div
              className={`dropzone flex min-h-44 cursor-pointer flex-col items-center justify-center px-4 py-8 text-center ${dragging ? "is-active" : ""}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const next = e.dataTransfer.files?.[0];
                if (next) acceptVideoFile(next);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                className="hidden"
                onChange={(e) => acceptVideoFile(e.target.files?.[0] || null)}
              />
              <p className="font-display text-lg font-semibold text-sand">
                {file ? file.name : "Drop a video here"}
              </p>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {file
                  ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
                  : "MP4 or MOV · up to 200 MB"}
              </p>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm text-[var(--muted)]">Title</span>
              <input
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Launch teaser"
                maxLength={100}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm text-[var(--muted)]">Description</span>
              <textarea
                className="field min-h-24 resize-y"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Caption shared across platforms"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-sm text-[var(--muted)]">Tags</span>
                <input
                  className="field"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="product, launch"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm text-[var(--muted)]">
                  Schedule (optional)
                </span>
                <input
                  className="field"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <p className="mb-3 text-sm text-[var(--muted)]">Destinations</p>
              <div className="grid gap-2">
                {TARGETS.map((t) => {
                  const on = selected.includes(t);
                  const needs =
                    t === "facebook_feed" || t === "facebook_reels"
                      ? "facebook"
                      : t;
                  const ready = connectedMap.get(needs)?.connected;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTarget(t)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                        on
                          ? "border-[var(--mint)] bg-[rgba(126,239,212,0.08)]"
                          : "border-[var(--line)] bg-transparent"
                      }`}
                    >
                      <span>
                        <span className="block font-medium text-sand">
                          {TARGET_LABELS[t]}
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {t === "facebook_reels"
                            ? "Facebook Reels; Instagram when linked"
                            : t === "youtube"
                              ? "Shorts-friendly when vertical"
                              : ready
                                ? "Ready"
                                : "Connect first"}
                        </span>
                      </span>
                      <span
                        className={`h-3 w-3 rounded-full ${on ? "bg-[var(--mint)]" : "bg-[rgba(142,174,166,0.35)]"}`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              className="btn btn-primary w-full"
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy ? "Publishing…" : "Publish to selected platforms"}
            </button>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl font-bold text-sand">Upload queue</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Per-platform status for your recent posts.
        </p>
        <div className="mt-5 space-y-4">
          {uploads.length === 0 && (
            <p className="text-sm text-[var(--muted)]">No uploads yet.</p>
          )}
          {uploads.map((upload) => (
            <article key={upload.id} className="panel p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-sand">
                  {upload.title}
                </h3>
                <time className="text-xs text-[var(--muted)]">
                  {new Date(upload.createdAt).toLocaleString()}
                </time>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {upload.targets.map((t) => (
                  <li
                    key={t.id}
                    className={`rounded-lg border border-[var(--line)] px-3 py-2 ${
                      t.status === "uploading" ? "status-uploading" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-sand">
                        {TARGET_LABELS[t.platform]}
                      </span>
                      <span
                        className={`text-xs font-semibold uppercase tracking-wide ${statusTone(t.status)}`}
                      >
                        {t.status}
                      </span>
                    </div>
                    {t.errorMessage && (
                      <p className="mt-1 text-xs text-[var(--danger)]">
                        {t.errorMessage}
                      </p>
                    )}
                    {t.externalUrl &&
                      (t.externalId?.startsWith("demo_") ? (
                        <p className="mt-1 text-xs text-[var(--warn)]">
                          Demo link only — not a real post
                        </p>
                      ) : (
                        <a
                          className="mt-1 inline-block text-xs text-[var(--mint)] underline-offset-2 hover:underline"
                          href={t.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open post
                        </a>
                      ))}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
