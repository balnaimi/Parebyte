import { useCallback, useEffect, useRef, useState } from "react";
import type { ClipSegment, RemovalSegment } from "../../shared/types";

export interface WorkspaceSnapshot {
  clips: ClipSegment[];
  removals: RemovalSegment[];
  clipName: string;
}

interface UseWorkspaceHistoryArgs {
  mediaId: string | null;
  clips: ClipSegment[];
  removals: RemovalSegment[];
  clipName: string;
  onRestore: (snapshot: WorkspaceSnapshot) => void;
}

const MAX_HISTORY = 100;
const HISTORY_DELAY_MS = 300;

function cloneSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return {
    clips: snapshot.clips.map((clip) => ({ ...clip })),
    removals: snapshot.removals.map((removal) => ({ ...removal })),
    clipName: snapshot.clipName,
  };
}

function sameClip(a: ClipSegment, b: ClipSegment): boolean {
  return a.id === b.id && a.name === b.name && a.start === b.start && a.end === b.end;
}

function sameRemoval(a: RemovalSegment, b: RemovalSegment): boolean {
  return a.id === b.id && a.start === b.start && a.end === b.end;
}

export function sameWorkspaceSnapshot(a: WorkspaceSnapshot, b: WorkspaceSnapshot): boolean {
  if (a.clipName !== b.clipName) return false;
  if (a.clips.length !== b.clips.length || a.removals.length !== b.removals.length) return false;
  return (
    a.clips.every((clip, index) => sameClip(clip, b.clips[index])) &&
    a.removals.every((removal, index) => sameRemoval(removal, b.removals[index]))
  );
}

export function useWorkspaceHistory({
  mediaId,
  clips,
  removals,
  clipName,
  onRestore,
}: UseWorkspaceHistoryArgs) {
  const [, setRevision] = useState(0);
  const currentRef = useRef<WorkspaceSnapshot>({ clips, removals, clipName });
  const pastRef = useRef<WorkspaceSnapshot[]>([]);
  const futureRef = useRef<WorkspaceSnapshot[]>([]);
  const presentRef = useRef<WorkspaceSnapshot | null>(null);
  const mediaIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const onRestoreRef = useRef(onRestore);
  currentRef.current = { clips, removals, clipName };
  onRestoreRef.current = onRestore;
  const bump = useCallback(() => setRevision((value) => value + 1), []);

  // A different media starts a fresh history with the restored workspace as its baseline.
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pastRef.current = [];
    futureRef.current = [];
    presentRef.current = mediaId ? cloneSnapshot(currentRef.current) : null;
    mediaIdRef.current = mediaId;
    bump();
  }, [mediaId, bump]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  // Coalesce rapid edits (dragging ranges or typing a name) into one history entry.
  useEffect(() => {
    if (!mediaId || mediaIdRef.current !== mediaId) return;
    const present = presentRef.current;
    if (!present) {
      presentRef.current = cloneSnapshot(currentRef.current);
      return;
    }
    if (sameWorkspaceSnapshot(currentRef.current, present)) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (mediaIdRef.current !== mediaId) return;
      const latest = currentRef.current;
      const base = presentRef.current;
      if (!base || sameWorkspaceSnapshot(latest, base)) return;
      pastRef.current.push(cloneSnapshot(base));
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
      futureRef.current = [];
      presentRef.current = cloneSnapshot(latest);
      bump();
    }, HISTORY_DELAY_MS);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [clips, removals, clipName, mediaId, bump]);

  const flushPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!mediaIdRef.current) return;
    const present = presentRef.current;
    if (!present || sameWorkspaceSnapshot(currentRef.current, present)) return;
    pastRef.current.push(cloneSnapshot(present));
    if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
    futureRef.current = [];
    presentRef.current = cloneSnapshot(currentRef.current);
    bump();
  }, [bump]);

  const undo = useCallback(() => {
    flushPending();
    if (!mediaIdRef.current) return;
    const previous = pastRef.current.pop();
    if (!previous || !presentRef.current) return;
    futureRef.current.push(cloneSnapshot(presentRef.current));
    const snapshot = cloneSnapshot(previous);
    presentRef.current = cloneSnapshot(snapshot);
    onRestoreRef.current(snapshot);
    bump();
  }, [bump, flushPending]);

  const redo = useCallback(() => {
    flushPending();
    if (!mediaIdRef.current) return;
    const next = futureRef.current.pop();
    if (!next || !presentRef.current) return;
    pastRef.current.push(cloneSnapshot(presentRef.current));
    if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
    const snapshot = cloneSnapshot(next);
    presentRef.current = cloneSnapshot(snapshot);
    onRestoreRef.current(snapshot);
    bump();
  }, [bump, flushPending]);

  const ready = Boolean(mediaId) && mediaIdRef.current === mediaId;
  const present = presentRef.current;
  const pending = ready && present !== null && !sameWorkspaceSnapshot(currentRef.current, present);
  return {
    canUndo: ready && (pastRef.current.length > 0 || pending),
    canRedo: ready && futureRef.current.length > 0,
    undo,
    redo,
  };
}
