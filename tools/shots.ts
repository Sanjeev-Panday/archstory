/**
 * Renders every story step and every view, on desktop and phone, and reports console errors.
 *   archstory shots [--diagram <id>] [--story <id>] [--size desktop|phone] [--target stage|canvas] [--out shots] [--channel msedge|chrome] [--json]
 *
 * The default target is the stage (canvas + step card) plus the live table if there is one.
 * --target canvas shoots only the diagram panel (no step card), e.g. to compare renders before and after a data change.
 *
 * Output: <out>/<diagram>/<story>-<step>-<size>.png, <out>/<diagram>/view-<view>-<size>.png,
 * and <out>/report.json: { files, consoleErrors, consoleWarnings }.
 * The page runs with ?instant, so each step is shown settled, with no animation.
 * --json prints the report plus { ok, problems }: each console error is a SHOTS_CONSOLE_ERROR problem.
 * The page is this package's viewer serving the project at --root (tools/vite-project.ts), so any project folder works.
 *
 * Screenshots are an optional add-on: `playwright-core` is an optional peer dependency, imported by this command only.
 * Without it, or without a browser for it, shots reports SHOTS_UNAVAILABLE. --channel msedge|chrome drives an installed browser.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import type { Browser, Page } from "playwright-core";
import type { ViteDevServer } from "vite";
import type { AnyDiagram } from "../engine/types";
import { problem, type Problem } from "../schema/problem";
import { option, type CommandContext, type CommandResult } from "./command";
import { PACKAGE_ROOT, projectPlugin } from "./vite-project";

const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 }
} as const;
type Size = keyof typeof SIZES;

interface Report {
  files: string[];
  consoleErrors: { diagram: string; size: Size; where: string; text: string }[];
  consoleWarnings: { diagram: string; size: Size; where: string; text: string }[];
}

const pad = (n: number) => String(n).padStart(2, "0");

async function settled(page: Page, key: string) {
  await page.waitForFunction(k => document.body.dataset.settled?.startsWith(k), key, { timeout: 10_000 });
  await page.locator(".react-flow__node").first().waitFor();
}

/** Each console error the page logged becomes a SHOTS_CONSOLE_ERROR problem. */
export const consoleProblems = (errors: Report["consoleErrors"]): Problem[] => errors.map(e => ({
  ...problem("SHOTS_CONSOLE_ERROR", "/", `${e.diagram} [${e.size}] ${e.where}: ${e.text}`, "Open that diagram and step with `npm run dev`, read the browser console, and fix the diagram or engine code that logs it."),
  file: `diagrams/${e.diagram}`
}));

const ENABLE_HINT = "Screenshots are optional; every other command works without them. To enable them, run `npm install --save-dev playwright-core`, then either `npx playwright-core install chromium` (downloads a browser) or pass `--channel msedge` or `--channel chrome` to use a browser already on this machine (a company browser policy can block that).";
const CHANNELS = ["msedge", "chrome"];

/** The SHOTS_UNAVAILABLE problem when `error` (from importing playwright-core or launching its browser) means the add-on is missing; else undefined. */
export function unavailable(error: unknown, channel?: string): Problem | undefined {
  const code = (error as { code?: string } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);
  // Only playwright-core itself missing: a module missing inside an installed playwright-core is a broken install, a crash.
  const what = (code === "ERR_MODULE_NOT_FOUND" || code === "MODULE_NOT_FOUND") && /Cannot find (package|module) 'playwright-core'/.test(message)
    ? "the playwright-core package is not installed"
    : /executable doesn't exist|distribution '.*' is not found/i.test(message)
      ? (channel ? `no ${channel} browser was found on this machine` : "playwright-core has no browser to run")
      : undefined;
  return what ? problem("SHOTS_UNAVAILABLE", "/", `Screenshots are not available: ${what}.`, ENABLE_HINT) : undefined;
}

/** `archstory shots`: screenshots every step and view and reports console errors. */
export async function shotsCommand({ root, args, cwd, project }: CommandContext): Promise<CommandResult> {
  const size = option(args, "size");
  const opt = {
    diagram: option(args, "diagram"),
    story: option(args, "story"),
    sizes: (size ? [size] : Object.keys(SIZES)) as Size[],
    target: option(args, "target") === "canvas" ? ".diagram-panel" : ".stage",
    out: resolve(cwd, option(args, "out") ?? "shots")
  };
  const channel = option(args, "channel");
  if (args.includes("--channel") && !CHANNELS.includes(channel!)) {
    return { ok: false, problems: [problem("COMMAND_USAGE", "/", `--channel needs msedge or chrome${channel ? `, not "${channel}"` : ""}.`, "Pass `--channel msedge` or `--channel chrome`, or leave it out to use the browser playwright-core downloaded.")] };
  }
  // Input errors before any browser starts.
  const dirs = project!.diagrams.map(d => d.dir);
  if (opt.diagram && !dirs.includes(opt.diagram)) throw new Error(`No diagram "${opt.diagram}". Known: ${dirs.join(", ")}`);
  // Before Vite starts: a missing add-on is reported, not a crash.
  let browser: Browser;
  try {
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch(channel ? { channel } : {});
  } catch (e) {
    const missing = unavailable(e, channel);
    if (missing) return { ok: false, problems: [missing] };
    throw e;
  }
  const text: string[] = [];
  const report: Report = { files: [], consoleErrors: [], consoleWarnings: [] };
  let server: ViteDevServer | undefined;
  try { // an open browser or server would keep the process alive
    const { createServer } = await import("vite");
    server = await createServer({ root: PACKAGE_ROOT, logLevel: "error", plugins: [projectPlugin(root)], server: { port: 0, strictPort: false } });
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    const { diagrams } = await server.ssrLoadModule("/app/registry.ts") as { diagrams: AnyDiagram[] };
    const selected = diagrams.filter(d => !opt.diagram || d.id === opt.diagram);
    if (!selected.length) throw new Error(`No diagram "${opt.diagram}". Known: ${diagrams.map(d => d.id).join(", ")}`);
    for (const d of selected) {
      const dir = join(opt.out, d.id);
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
      for (const size of opt.sizes) {
        const context = await browser.newContext({ viewport: SIZES[size], reducedMotion: "reduce", deviceScaleFactor: 1 });
        const page = await context.newPage();
        let where = "load";
        page.on("console", m => {
          if (m.type() === "error") report.consoleErrors.push({ diagram: d.id, size, where, text: m.text() });
          if (m.type() === "warning") report.consoleWarnings.push({ diagram: d.id, size, where, text: m.text() });
        });
        page.on("pageerror", e => report.consoleErrors.push({ diagram: d.id, size, where, text: e.message }));
        const shoot = async (name: string) => {
          const file = join(dir, `${name}-${size}.png`);
          // The stage, plus the live table under it when the diagram has one: that is what stories change.
          const parts = [opt.target, ...(opt.target === ".stage" ? [".state-panel"] : [])];
          const boxes = (await Promise.all(parts.map(async sel => (await page.locator(sel).count()) ? page.locator(sel).first().boundingBox() : null))).filter(b => !!b);
          const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
          const clip = { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y };
          await page.screenshot({ path: file, clip, fullPage: true, animations: "disabled" });
          report.files.push(relative(cwd, file));
        };

        const shownViews = new Set<string>();
        for (const story of d.stories.filter(s => !opt.story || s.id === opt.story)) {
          where = story.id;
          await page.goto(`${base}?instant&load=${story.id}#/${d.id}/${story.id}/1`); // distinct query: a hash-only change would not reload
          for (let i = 0; i < story.steps.length; i++) {
            where = `${story.id} step ${i + 1}`;
            if (i > 0) await page.keyboard.press("ArrowRight");
            await settled(page, `${story.id}/${i}/`);
            shownViews.add((await page.evaluate(() => document.body.dataset.settled!)).split("/")[2]);
            await shoot(`${story.id}-${pad(i + 1)}`);
          }
        }
        // Views no step shows still get a picture, opened from their tab.
        if (!opt.story) for (const v of d.views.filter(v => !shownViews.has(v.id))) {
          where = `view ${v.id}`;
          await page.goto(`${base}?instant&load=view-${v.id}#/${d.id}`);
          await settled(page, `${d.stories[0].id}/0/`);
          await page.getByRole("tab", { name: v.title, exact: false }).first().click();
          await settled(page, `${d.stories[0].id}/0/${v.id}`);
          await shoot(`view-${v.id}`);
        }
        await context.close();
      }
      text.push(`✓ ${d.id}`);
    }
  } finally {
    await browser.close();
    await server?.close();
  }

  await mkdir(opt.out, { recursive: true });
  await writeFile(join(opt.out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  text.push(`${report.files.length} screenshot(s) in ${relative(cwd, opt.out) || "."}/, ${report.consoleErrors.length} console error(s).`);
  return { ok: true, ...report, problems: consoleProblems(report.consoleErrors), text };
}
