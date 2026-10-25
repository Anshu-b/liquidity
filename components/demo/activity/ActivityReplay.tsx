/**
 * @module
 * Live activity feed and a local replay of those recorded events.
 *
 * Replay copies the fetched page and steps through it. Play, pause, and
 * restart do not call the server. Polling stops while replay is on.
 */
"use client";

import { useEffect, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { eyebrowClass, panelClass } from "@/components/demo/chrome";
import {
  nextReplayIndex,
  prefersReducedMotion,
  visibleReplayEvents,
} from "@/components/demo/activity/replay";
import { fetchActivity } from "@/lib/api/client";
import type { ActivityEvent, ActivityTone } from "@/lib/contracts";

const POLL_MS = 8_000;

const TONE_BADGE: Record<ActivityTone, { label: string; tone: "neutral" | "risk" | "danger" }> = {
  recorded: { label: "Recorded", tone: "neutral" },
  pending: { label: "Pending", tone: "risk" },
  failed: { label: "Failed", tone: "danger" },
  denied: { label: "Denied", tone: "danger" },
};

/**
 * Activity feed.
 *
 * @param props.enabled - When false, the panel is not mounted by the caller. This component always fetches.
 * @returns The recorded events, or the replay prefix. Pending and failed rows keep those words.
 * Side effects: `GET /api/activity` while the mode is live. Replay does not fetch.
 */
export function ActivityReplay() {
  const [liveEvents, setLiveEvents] = useState<ActivityEvent[]>([]);
  const [recorded, setRecorded] = useState<ActivityEvent[]>([]);
  const [mode, setMode] = useState<"live" | "replay">("live");
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshotVersion, setSnapshotVersion] = useState<number | null>(null);

  useEffect(() => {
    if (mode !== "live") return;
    let cancelled = false;
    const load = () => {
      void fetchActivity({ limit: 100 })
        .then((page) => {
          if (cancelled) return;
          setLiveEvents(page.events);
          setSnapshotVersion(page.snapshotVersion);
          setError(null);
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setError(caught instanceof Error ? caught.message : "Activity could not be loaded.");
        });
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [mode]);

  useEffect(() => {
    if (!playing || mode !== "replay") return;
    const timer = window.setInterval(() => {
      if (prefersReducedMotion()) {
        setIndex(recorded.length - 1);
        setPlaying(false);
        return;
      }
      setIndex((current) => {
        const next = nextReplayIndex(recorded.length, current);
        if (next === current) setPlaying(false);
        return next;
      });
    }, 900);
    return () => window.clearInterval(timer);
  }, [playing, mode, recorded.length]);

  const shown = mode === "replay" ? visibleReplayEvents(recorded, index) : liveEvents;

  return (
    <section
      className={`${panelClass} p-4 sm:p-5`}
      aria-labelledby="activity-replay-heading"
      data-testid="activity-replay"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={eyebrowClass}>
            {mode === "replay" ? "Replay · recorded events" : "Live · stored events"}
          </p>
          <h3 id="activity-replay-heading" className="mt-1 text-base font-semibold text-ink">
            Agent activity
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {mode === "replay"
              ? "Playback of events already loaded. Nothing is sent, approved, or executed."
              : "Read from the session audit, provider runs, and plan transitions. Pending and failed stay labeled."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mode === "live" ? (
            <Button
              variant="secondary"
              disabled={liveEvents.length === 0}
              onClick={() => {
                setRecorded(liveEvents);
                setIndex(-1);
                setPlaying(false);
                setMode("replay");
              }}
            >
              Replay
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  if (!playing && prefersReducedMotion()) {
                    setIndex(recorded.length - 1);
                    setPlaying(false);
                    return;
                  }
                  setPlaying((value) => !value);
                }}
              >
                {playing ? "Pause" : "Play"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setIndex(-1);
                  setPlaying(false);
                }}
              >
                Restart
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setPlaying(false);
                  setMode("live");
                }}
              >
                Back to live
              </Button>
            </>
          )}
        </div>
      </div>
      {snapshotVersion !== null ? (
        <p className="mt-3 font-mono text-xs text-muted">Snapshot version {snapshotVersion}</p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-copper" role="alert">
          {error}
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-muted" role="status">
          {mode === "replay"
            ? "Press play to step through the recorded events."
            : "No stored events yet."}
        </p>
      ) : (
        <ol className="mt-4 space-y-3">
          {shown.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </ol>
      )}
    </section>
  );
}

function EventRow({ event }: { event: ActivityEvent }) {
  const badge = TONE_BADGE[event.tone];
  const entries = Object.entries(event.details);
  return (
    <li className="rounded-xl border border-line bg-canvas px-3 py-3" data-tone={event.tone}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <p className="text-sm font-medium text-ink">{event.title}</p>
      </div>
      <p className="mt-1 font-mono text-[11px] text-muted">
        {event.timestamp} · {event.actor} · {event.eventType} · {event.id}
      </p>
      <p className="mt-1 text-sm text-muted">
        {event.reasonCode}
        {event.planId ? ` · plan ${event.planId}` : ""}
        {event.planVersion ? ` v${event.planVersion}` : ""}
        {event.snapshotVersion !== undefined ? ` · snapshot ${event.snapshotVersion}` : ""}
      </p>
      {event.provider === "creao" ? (
        <p className="mt-1 text-sm text-ink">
          CREAO {event.providerStatus ?? "status unavailable"}
          {event.externalReference ? ` · run ${event.externalReference}` : ""}
        </p>
      ) : null}
      {event.provider === "nessie" && event.providerStatus ? (
        <p className="mt-1 text-sm text-ink">Nessie {event.providerStatus}</p>
      ) : null}
      {entries.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-ink">Details</summary>
          <dl className="mt-2 space-y-1">
            {entries.map(([key, value]) => (
              <div key={key} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 text-sm">
                <dt className="text-muted">{key}</dt>
                <dd className="break-all font-mono text-xs text-ink">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </li>
  );
}
