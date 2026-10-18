/**
 * Serves a project's diagrams with live reload.
 *   archstory dev [--port 5173] [--root <project>] [--json]
 *
 * The viewer (this package's index.html and app/) gets the project from projectPlugin; saving a file under
 * diagrams/, or project.json or decisions.json, reloads the page. A taken port moves to the next free one.
 * The command returns once the server listens and leaves it running; --json prints { ok, problems, url }.
 */
import type { ViteDevServer } from "vite";
import { problem } from "../schema/problem";
import { option, type CommandContext, type CommandResult } from "./command";
import { PACKAGE_ROOT, projectPlugin } from "./vite-project";

export async function devCommand({ root, args, json }: CommandContext): Promise<CommandResult> {
  const portArg = option(args, "port");
  const port = portArg === undefined ? 5173 : Number(portArg);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    return { ok: false, problems: [problem("COMMAND_USAGE", "/", `--port needs a port number, not "${portArg ?? ""}".`, "Pass a number such as `--port 5173`, or leave --port out.")] };
  }
  // With --json stdout carries only the result object, so Vite logs nothing but warnings (to stderr).
  const server = await startDev(root, port, json ? "warn" : "info");
  const url = server.resolvedUrls?.local[0] ?? `http://localhost:${port}/`;
  return { ok: true, problems: [], url, text: [`archstory dev: serving ${root} at ${url} (Ctrl+C to stop)`] };
}

/** Starts the viewer for the project at `root` on `port`, or the next free one. The caller owns the server. */
export async function startDev(root: string, port: number, logLevel: "warn" | "info" | "silent" = "info"): Promise<ViteDevServer> {
  const { createServer } = await import("vite");
  const server = await createServer({ root: PACKAGE_ROOT, logLevel, plugins: [projectPlugin(root)], server: { port, strictPort: false } });
  await server.listen();
  return server;
}
