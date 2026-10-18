import { useEffect, useRef, useState } from "react";
import { DiagramCanvas } from "../engine/DiagramCanvas";
import { RuntimeContext, type Runtime } from "../engine/runtime";
import type { AnyDiagram } from "../engine/types";
import { INSTANT, usePlayer } from "../engine/usePlayer";
import { DetailPanel } from "../ui/DetailPanel";
import { Legend } from "../ui/Legend";
import { Sections } from "../ui/Sections";
import { StepPanel } from "../ui/StepPanel";
import { useCompact } from "./useCompact";

interface Props {
  diagram: AnyDiagram;
  initialStory?: string;
  /** Zero-based. */
  initialStep?: number;
  /** Show a link back to the index (hidden in single-file builds). */
  showHome: boolean;
  onStoryChange?: (storyId: string) => void;
}

export function DiagramPage({ diagram, initialStory, initialStep = 0, showHome, onStoryChange }: Props) {
  const player = usePlayer(diagram, initialStory, initialStep);
  const compact = useCompact();
  const [selected, setSelected] = useState<string | null>(null);
  const [present, setPresent] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const hasDetails = Object.values(diagram.nodes).some(n => n.details);
  const State = diagram.state;

  useEffect(() => { onStoryChange?.(player.storyId); }, [player.storyId, onStoryChange]);
  useEffect(() => { setSelected(null); }, [player.view]);

  // Screenshot mode: tell the shots tool when this step has rendered (two frames lets React Flow fit the view).
  useEffect(() => {
    if (!INSTANT) return;
    delete document.body.dataset.settled;
    const key = `${player.storyId}/${player.index}/${player.view}`;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => { document.body.dataset.settled = key; }); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [player.storyId, player.index, player.view]);

  // Keyboard: arrows step, space plays, Escape leaves presentation mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea")) return;
      if (e.key === "ArrowRight") player.goTo(player.index + 1);
      else if (e.key === "ArrowLeft") player.goTo(player.index - 1);
      else if (e.key === " " && present) { e.preventDefault(); player.togglePlay(); }
      else if (e.key === "Escape" && present) togglePresent(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function togglePresent(on: boolean) {
    setPresent(on);
    try {
      if (on && !document.fullscreenElement) pageRef.current?.requestFullscreen?.().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    } catch { /* fullscreen is optional */ }
  }
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setPresent(false); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const runtime: Runtime = {
    diagram, state: player.state, focus: player.focus, notes: player.notes,
    packets: player.packets, selected, showTags: !compact
  };
  const view = diagram.views.find(v => v.id === player.view)!;

  const openLink = (story: string, step: number) => {
    player.selectStory(story, step);
    pageRef.current?.querySelector(".stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div ref={pageRef} className={`page${present ? " presenting" : ""}`}>
      <header className="top">
        <div className="top-row">
          {diagram.eyebrow && <span className="eyebrow">{diagram.eyebrow}</span>}
          <div className="top-actions">
            {showHome && <a className="btn ghost" href="#/">All diagrams</a>}
            <button className="btn" type="button" onClick={() => togglePresent(!present)}>{present ? "Exit presentation" : "Present"}</button>
          </div>
        </div>
        <h1>{diagram.title}</h1>
        <p className="lede">{diagram.description}</p>
      </header>

      {diagram.views.length > 1 && (
        <nav className="tabs" role="tablist" aria-label="Views">
          {diagram.views.map(v => (
            <button key={v.id} role="tab" type="button" className="tab" aria-selected={v.id === player.view} onClick={() => player.showView(v.id)}>
              {v.title}{v.level && <span className="lvl">{v.level}</span>}
            </button>
          ))}
        </nav>
      )}

      <div className="story-bar">
        <span className="label">{diagram.storiesLabel ?? "Scenario"}</span>
        <nav className="tabs" role="tablist" aria-label={diagram.storiesLabel ?? "Scenarios"}>
          {diagram.stories.map(s => (
            <button key={s.id} role="tab" type="button" className="tab small" aria-selected={s.id === player.storyId} onClick={() => player.selectStory(s.id)}>{s.name}</button>
          ))}
        </nav>
      </div>
      {player.story.summary && <p className="summary muted">{player.story.summary}</p>}

      <RuntimeContext.Provider value={runtime}>
        <section className="stage">
          <div className="panel diagram-panel">
            {State?.Strip && <State.Strip state={player.state} />}
            {view.description && diagram.views.length > 1 && <p className="muted small">{view.description}</p>}
            <div className="canvas">
              <DiagramCanvas diagram={diagram} viewId={player.view} compact={compact} onBoxClick={id => setSelected(s => (s === id ? null : id))} />
            </div>
            {diagram.legend && <Legend items={diagram.legend} />}
          </div>
          <div className="side">
            <StepPanel diagram={diagram} player={player} />
            {hasDetails && <DetailPanel diagram={diagram} viewId={player.view} selected={selected} onOpenView={v => player.showView(v)} />}
          </div>
        </section>
      </RuntimeContext.Provider>

      {State?.Panel && <State.Panel state={player.state} />}
      <Sections diagram={diagram} onLink={openLink} />
    </div>
  );
}
