/**
 * Helpers the test files share. Vitest evaluates this module once per test file, so `tempDir`'s cleanup
 * runs after that file's tests.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll } from "vitest";
import type { Problem } from "../schema/problem";

export const root = resolve(import.meta.dirname, "..");
export const example = join(root, "examples/order-notifications");

const temps: string[] = [];
afterAll(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
/** A new empty temp folder, removed after the file's tests. */
export const tempDir = () => { const d = mkdtempSync(join(tmpdir(), "archstory-test-")); temps.push(d); return d; };

/** The distinct problem codes, sorted. */
export const codes = (problems: Problem[]) => [...new Set(problems.map(p => p.code))].sort();
export const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** A temp project holding a copy of the example project, without any run log a local command left in it. */
export function copyOfExample(): string {
  const dir = tempDir();
  const runLog = (src: string) => /[\\/]work[\\/](state\.json|runs)$/.test(src);
  for (const p of ["project.json", "decisions.json", "work", "source", "diagrams"]) cpSync(join(example, p), join(dir, p), { recursive: true, filter: src => !runLog(src) });
  return dir;
}
