/**
 * Reference checks on a loaded diagram: every id a view, step or section uses must exist where it is used.
 * Used by the tests, the `validate` CLI and the browser console in dev mode.
 * Schema and provenance checks on the JSON files live in tools/validate.ts.
 *
 * Paths address views and stories by id: /views/<view>/edges/2, /stories/<story>/steps/3/actions/0.
 */
import { problem, type Problem } from "../schema/problem";
import { cellOf, isEngineAction, type Action, type AnyDiagram, type ViewDef } from "./types";
import { applyInstant, initialState, viewForStep } from "./usePlayer";

function cellsOf(view: ViewDef, compact = false) {
  const rows = compact ? view.compactRows ?? [] : view.rows;
  return rows.flat().map(cellOf).filter((c): c is NonNullable<typeof c> => !!c);
}

const dupes = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);

export function validateDiagram(d: AnyDiagram): Problem[] {
  const out: Problem[] = [];
  const viewIds = new Set(d.views.map(v => v.id));

  for (const id of dupes(d.views.map(v => v.id))) out.push(problem("VIEW_DUPLICATE", `/views/${id}`, `View id "${id}" is used twice.`, "Rename one of the views."));
  for (const id of dupes(d.stories.map(s => s.id))) out.push(problem("STORY_DUPLICATE", `/stories/${id}`, `Story id "${id}" is used twice.`, "Rename one of the stories."));

  for (const v of d.views) {
    for (const compact of [false, true]) {
      if (compact && !v.compactRows) continue;
      const base = `/views/${v.id}/${compact ? "compactRows" : "rows"}`;
      const grid = compact ? "compactRows" : "rows";
      const cells = cellsOf(v, compact);
      const ids = new Set<string>();
      for (const c of cells) {
        if (ids.has(c.id)) out.push(problem("CELL_DUPLICATE", `${base}/${c.id}`, `Cell "${c.id}" appears twice in ${grid} of view "${v.id}".`, `To show the same node twice, give the second cell its own id: { "id": "${c.id}2", "node": "${c.node ?? c.id}" }.`));
        ids.add(c.id);
        const nodeId = c.node ?? c.id;
        if (!d.nodes[nodeId]) out.push(problem("CELL_UNKNOWN_NODE", `${base}/${c.id}`, `Cell "${c.id}" refers to node "${nodeId}", which is not in the node catalogue.`, `Add "${nodeId}" to nodes, or set "node" to an existing node id. Known: ${Object.keys(d.nodes).join(", ")}.`));
      }
      v.edges.forEach((e, i) => {
        for (const end of [e.from, e.to]) if (!ids.has(end))
          out.push(problem("EDGE_UNKNOWN_END", `/views/${v.id}/edges/${i}`, `Edge ${e.from} → ${e.to} uses "${end}", which is not a cell in ${grid} of view "${v.id}".`, `Place "${end}" in ${grid}, or remove the edge.`));
      });
      const zoneIds = new Set<string>();
      for (const z of v.zones ?? []) {
        for (const m of z.contains) if (!ids.has(m) && !zoneIds.has(m)) {
          const later = (v.zones ?? []).some(o => o.id === m);
          out.push(later
            ? problem("ZONE_ORDER", `/views/${v.id}/zones/${z.id}`, `Zone "${z.id}" contains zone "${m}", which is listed after it.`, `Move zone "${m}" before "${z.id}" in zones (inner zones first).`)
            : problem("ZONE_UNKNOWN_MEMBER", `/views/${v.id}/zones/${z.id}`, `Zone "${z.id}" contains "${m}", which is not a cell in ${grid} of view "${v.id}" or an earlier zone.`, `Place "${m}" in ${grid}, or remove it from the zone.`));
        }
        zoneIds.add(z.id);
      }
    }
  }

  for (const [id, n] of Object.entries(d.nodes)) {
    if (n.drill && !viewIds.has(n.drill)) out.push(problem("DRILL_UNKNOWN_VIEW", `/nodes/${id}/drill`, `Node "${id}" drills down to view "${n.drill}", which does not exist.`, `Use one of: ${[...viewIds].join(", ")}.`));
  }

  for (const story of d.stories) {
    const sp = `/stories/${story.id}`;
    if (!story.steps.length) { out.push(problem("STORY_EMPTY", sp, `Story "${story.id}" has no steps.`, "Add at least one step, or remove the story.")); continue; }
    story.steps.forEach((step, i) => {
      const where = `${sp}/steps/${i}`;
      if (step.view && !viewIds.has(step.view)) {
        out.push(problem("STEP_UNKNOWN_VIEW", `${where}/view`, `Step ${i + 1} ("${step.title}") shows view "${step.view}", which does not exist.`, `Use one of: ${[...viewIds].join(", ")}.`));
        return;
      }
      const view = d.views.find(v => v.id === viewForStep(d, story, i))!;
      const viewNote = step.view ? "" : ` (the step inherits view "${view.id}" from an earlier step)`;
      for (const compact of view.compactRows ? [false, true] : [false]) {
        const grid = compact ? "compactRows" : "rows";
        const ids = new Set(cellsOf(view, compact).map(c => c.id));
        const edgeOk = (a: string, b: string) => view.edges.some(e => (e.from === a && e.to === b) || (e.from === b && e.to === a));
        const walk = (acts: Action<unknown>[], path: string) => acts.forEach((a, j) => {
          if (!isEngineAction(a)) return;
          const ap = `${path}/${j}`;
          if (a.type === "send") {
            const missing = [a.from, a.to].filter(x => !ids.has(x));
            if (missing.length) out.push(problem("SEND_NOT_IN_VIEW", ap, `send ${a.from} → ${a.to}: ${missing.map(m => `"${m}"`).join(" and ")} not in ${grid} of view "${view.id}"${viewNote}.`, `Place ${missing.join(" and ")} in ${grid} of view "${view.id}", or set "view" on this step to a view that has them.`));
            else if (!edgeOk(a.from, a.to)) out.push(problem("SEND_NO_EDGE", ap, `send ${a.from} → ${a.to}: view "${view.id}" has no edge between them${viewNote}.`, `Add { "from": "${a.from}", "to": "${a.to}" } to view "${view.id}" edges (with "hidden": true if it should only show while used).`));
          }
          if (a.type === "note" && !ids.has(a.node)) out.push(problem("NOTE_NOT_IN_VIEW", ap, `note on "${a.node}", which is not in ${grid} of view "${view.id}"${viewNote}.`, `Use a cell in view "${view.id}", or place "${a.node}" there.`));
          if (a.type === "parallel") walk(a.actions, `${ap}/actions`);
        });
        walk(step.actions, `${where}/actions`);
        (step.focus ?? []).forEach((f, k) => {
          if (!ids.has(f)) out.push(problem("FOCUS_NOT_IN_VIEW", `${where}/focus/${k}`, `focus "${f}" is not in ${grid} of view "${view.id}"${viewNote}.`, `Remove it from focus, or use a cell in view "${view.id}".`));
        });
      }
    });
    try {
      applyInstant(d, initialState(d, story), story.steps.flatMap(s => s.actions));
    } catch (e) {
      out.push(problem("STORY_REPLAY_ERROR", sp, `Replaying story "${story.id}" threw: ${(e as Error).message}`, "Check the story's state actions and init."));
    }
  }

  for (const sec of d.sections ?? []) sec.items.forEach((item, i) => {
    if (!item.link) return;
    const st = d.stories.find(s => s.id === item.link!.story);
    const p = `/sections/${sec.id}/items/${i}/link`;
    if (!st) out.push(problem("LINK_MISSING_STEP", p, `"${item.title}" links to story "${item.link.story}", which does not exist.`, `Use one of: ${d.stories.map(s => s.id).join(", ")}.`));
    else if (!st.steps[item.link.step]) out.push(problem("LINK_MISSING_STEP", p, `"${item.title}" links to step ${item.link.step} of "${st.id}", which has ${st.steps.length} steps (numbered from 0).`, `Use a step from 0 to ${st.steps.length - 1}.`));
  });

  return out;
}
