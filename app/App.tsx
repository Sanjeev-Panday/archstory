/**
 * Hash routes: #/            → index
 *              #/<diagram>   → diagram page
 *              #/<diagram>/<story> → diagram page opened on a story
 *              #/<diagram>/<story>/<step> → opened on a step (1-based)
 * Add ?instant to the page URL for still, unanimated steps (screenshots).
 * Single-file builds set VITE_DIAGRAM and render only that diagram.
 */
import { useCallback, useEffect, useState } from "react";
import { diagrams, findDiagram, project } from "./registry";
import { DiagramPage } from "./DiagramPage";
import { Home } from "./Home";

const SINGLE = import.meta.env.VITE_DIAGRAM as string | undefined;

function parseHash() {
  const [, id, story, step] = window.location.hash.replace(/^#/, "").split("/");
  const n = parseInt(step ?? "", 10);
  return { id: id || "", story: story || undefined, step: n > 0 ? n - 1 : 0 };
}

export function App() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const id = SINGLE ?? route.id;
  const diagram = id ? findDiagram(id) : undefined;

  const onStoryChange = useCallback((story: string) => {
    if (!diagram) return;
    const target = SINGLE ? `#/${diagram.id}/${story}` : `#/${diagram.id}/${story}`;
    if (window.location.hash !== target) history.replaceState(null, "", target);
  }, [diagram]);

  useEffect(() => { document.title = diagram ? diagram.title : project.title; }, [diagram]);

  if (!diagram) return SINGLE || !route.id ? <Home /> : <NotFound id={route.id} />;
  return <DiagramPage key={diagram.id} diagram={diagram} initialStory={route.story} initialStep={route.step} showHome={!SINGLE && diagrams.length > 1} onStoryChange={onStoryChange} />;
}

function NotFound({ id }: { id: string }) {
  return (
    <div className="page">
      <h1>Diagram not found</h1>
      <p className="muted">There is no diagram called "{id}". <a href="#/">See all diagrams</a>.</p>
    </div>
  );
}
