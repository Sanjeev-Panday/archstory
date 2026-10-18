/**
 * Turns a schema-valid JSON diagram (a DiagramBundle) into the runtime Diagram the engine plays.
 * The JSON is declarative; this is where its few bindings become code:
 * sub bindings become functions, `state` becomes the live model (chips and table),
 * legend presets become lists, and decision references become the decision's why.
 */
import type { Decision, DiagramBundle, ResolvedWhy, StateAction, Why } from "../schema";
import { LEGENDS } from "./legends";
import { bindSub, liveModel, type LiveState } from "./models/live";
import type { Diagram, NodeDef } from "./types";

export function resolveWhy(why: Why | undefined, decisions: ReadonlyMap<string, Decision>): ResolvedWhy | undefined {
  if (!why) return undefined;
  if (!("decision" in why)) return why;
  const d = decisions.get(why.decision);
  // An unknown decision is reported by the validator; show it as an open question rather than failing to render.
  return d ? { ...d.why, decision: d.id } : { provenance: "missing", question: `Decision "${why.decision}" is not in decisions.json.`, decision: why.decision };
}

export function fromJson(b: DiagramBundle, decisions: readonly Decision[] = []): Diagram<LiveState, StateAction> {
  const byId = new Map(decisions.map(d => [d.id, d]));
  const nodes: Record<string, NodeDef<LiveState>> = {};
  for (const [id, n] of Object.entries(b.nodes)) {
    nodes[id] = { ...n, sub: typeof n.sub === "object" ? bindSub(n.sub) : n.sub };
  }
  return {
    id: b.id,
    title: b.title,
    group: b.group,
    eyebrow: b.eyebrow,
    description: b.description,
    nodes,
    views: b.views,
    storiesLabel: b.storiesLabel,
    stories: b.stories.map(s => ({
      id: s.id, name: s.name, summary: s.summary,
      init: s.init,
      steps: s.steps.map(st => ({ ...st, why: resolveWhy(st.why, byId) }))
    })),
    state: b.state ? liveModel(b.state) : undefined,
    sections: b.sections,
    legend: typeof b.legend === "string" ? LEGENDS[b.legend] : b.legend,
    lintIgnore: b.lintIgnore
  };
}
