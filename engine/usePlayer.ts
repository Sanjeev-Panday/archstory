/**
 * Plays a story step by step.
 *
 * Going to step N replays steps 0..N-1 instantly (state only, no animation)
 * and then animates step N. That makes Back, jumping to any step and
 * deep links all behave the same way.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isEngineAction, type Action, type AnyDiagram, type StepDef, type StoryDef } from "./types";
import type { Packet } from "./runtime";

/**
 * `?instant` in the page URL: each step is applied at once with no animation, and notes stay visible.
 * Used by the screenshot tool; the page sets body[data-settled] when a step has rendered.
 */
export const INSTANT = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("instant");

const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export const BASE_PACKET_MS = 950;
const GAP_BETWEEN_STEPS_MS = 1500;

/** The view a step shows: its own, else the nearest earlier step's, else the first view. */
export function viewForStep(d: AnyDiagram, story: StoryDef<unknown, unknown>, index: number): string {
  for (let i = index; i >= 0; i--) { const v = story.steps[i]?.view; if (v) return v; }
  return d.views[0].id;
}

/** Boxes to highlight: explicit focus, else every box a send touches. */
export function focusForStep(step: StepDef<unknown>): string[] {
  if (step.focus) return step.focus;
  const ids = new Set<string>();
  const walk = (acts: Action<unknown>[]) => acts.forEach(a => {
    if (!isEngineAction(a)) return;
    if (a.type === "send") { ids.add(a.from); ids.add(a.to); }
    if (a.type === "parallel") walk(a.actions);
  });
  walk(step.actions);
  return [...ids];
}

/** Apply a list of actions to state instantly. */
export function applyInstant(d: AnyDiagram, state: unknown, actions: Action<unknown>[]): unknown {
  let s = state;
  for (const a of actions) {
    if (isEngineAction(a)) { if (a.type === "parallel") s = applyInstant(d, s, a.actions); }
    else if (d.state) s = d.state.reduce(s, a);
  }
  return s;
}

/** The notes a step shows, keyed by box. */
function notesOf(actions: Action<unknown>[], out: Record<string, string> = {}): Record<string, string> {
  for (const a of actions) {
    if (!isEngineAction(a)) continue;
    if (a.type === "note") out[a.node] = a.text;
    if (a.type === "parallel") notesOf(a.actions, out);
  }
  return out;
}

export function initialState(d: AnyDiagram, story: StoryDef<unknown, unknown>): unknown {
  return d.state ? d.state.initial(story.init) : undefined;
}

export function usePlayer(diagram: AnyDiagram, initialStory?: string, initialStep = 0) {
  const firstStory = diagram.stories.find(s => s.id === initialStory) ?? diagram.stories[0];
  const [storyId, setStoryId] = useState(firstStory.id);
  const [index, setIndex] = useState(Math.min(initialStep, firstStory.steps.length - 1));
  const [state, setState] = useState<unknown>(() => applyInstant(diagram, initialState(diagram, firstStory), firstStory.steps.slice(0, initialStep).flatMap(s => s.actions)));
  const [packets, setPackets] = useState<Packet[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [view, setView] = useState(() => viewForStep(diagram, firstStory, initialStep));
  const [playing, setPlayingState] = useState(false);
  const [speed, setSpeed] = useState(1);

  const runRef = useRef(0);
  const stateRef = useRef<unknown>(state);
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  const packetId = useRef(0);
  speedRef.current = speed;

  const story = diagram.stories.find(s => s.id === storyId)!;

  const setPlaying = useCallback((on: boolean) => { playingRef.current = on; setPlayingState(on); }, []);

  const perform = useCallback(async (a: Action<unknown>, token: number): Promise<void> => {
    const alive = () => token === runRef.current;
    if (!alive()) return;
    const sp = speedRef.current;
    if (!isEngineAction(a)) {
      if (diagram.state) { stateRef.current = diagram.state.reduce(stateRef.current, a); setState(stateRef.current); }
      return;
    }
    switch (a.type) {
      case "send": {
        if (reduceMotion) { await sleep(150); return; }
        const pk: Packet = { id: ++packetId.current, from: a.from, to: a.to, label: a.label, kind: a.kind, drop: a.drop, start: performance.now(), duration: BASE_PACKET_MS / sp };
        setPackets(p => [...p, pk]);
        await sleep(pk.duration + 150);
        setPackets(p => p.filter(x => x.id !== pk.id));
        return;
      }
      case "note": {
        setNotes(n => ({ ...n, [a.node]: a.text }));
        setTimeout(() => { if (alive()) setNotes(n => { const c = { ...n }; if (c[a.node] === a.text) delete c[a.node]; return c; }); }, 2800 / sp);
        await sleep(reduceMotion ? 150 : 700 / sp);
        return;
      }
      case "wait": await sleep(a.ms / sp); return;
      case "parallel": await Promise.all(a.actions.map(x => perform(x, token))); return;
    }
  }, [diagram]);

  const goTo = useCallback(async (sid: string, i: number) => {
    const st = diagram.stories.find(s => s.id === sid);
    if (!st) return;
    const token = ++runRef.current;
    const idx = Math.max(0, Math.min(i, st.steps.length - 1));
    const base = applyInstant(diagram, initialState(diagram, st), st.steps.slice(0, idx).flatMap(s => s.actions));
    stateRef.current = base;
    setStoryId(sid); setIndex(idx); setState(base); setPackets([]); setNotes({});
    setView(viewForStep(diagram, st, idx));
    if (INSTANT) {
      const end = applyInstant(diagram, base, st.steps[idx].actions);
      stateRef.current = end;
      setState(end);
      setNotes(notesOf(st.steps[idx].actions));
      setPlaying(false);
      return;
    }
    for (const a of st.steps[idx].actions) {
      await perform(a, token);
      if (token !== runRef.current) return;
    }
    if (!playingRef.current) return;
    await sleep(GAP_BETWEEN_STEPS_MS / speedRef.current);
    if (token !== runRef.current || !playingRef.current) return;
    if (idx < st.steps.length - 1) goTo(sid, idx + 1); else setPlaying(false);
  }, [diagram, perform, setPlaying]);

  // Play the opening step once on load; stop any running animation on unmount.
  useEffect(() => {
    goTo(firstStory.id, Math.min(initialStep, firstStory.steps.length - 1));
    return () => { runRef.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = story.steps[index];
  return {
    story, storyId, index, step, state, packets, notes, view, playing, speed,
    focus: new Set(focusForStep(step)),
    alerts: diagram.state?.alerts?.(state) ?? [],
    goTo: (i: number) => { setPlaying(false); goTo(storyId, i); },
    selectStory: (sid: string, i = 0) => { setPlaying(false); goTo(sid, i); },
    replay: () => { setPlaying(false); goTo(storyId, index); },
    togglePlay: () => {
      if (playingRef.current) { setPlaying(false); return; }
      setPlaying(true);
      goTo(storyId, index >= story.steps.length - 1 ? 0 : index + 1);
    },
    setSpeed,
    /** Switch view manually (stops playback, keeps the step). */
    showView: (v: string) => { runRef.current++; setPlaying(false); setPackets([]); setView(v); }
  };
}

export type Player = ReturnType<typeof usePlayer>;
