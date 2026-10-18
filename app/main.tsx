import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "../ui/theme/tokens.css";
import "../ui/theme/app.css";
import "../ui/theme/diagram.css";
import { App } from "./App";
import { diagrams } from "./registry";
import { validateDiagram } from "../engine/validate";
import { formatProblem } from "../schema/problem";
import { INSTANT } from "../engine/usePlayer";

// In development, report authoring mistakes in the browser console.
if (import.meta.env.DEV) {
  for (const d of diagrams) {
    const problems = validateDiagram(d);
    if (problems.length) console.warn(`[${d.id}] ${problems.length} problem(s):\n` + problems.map(formatProblem).join("\n"));
  }
}

if (INSTANT) document.body.classList.add("instant");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
