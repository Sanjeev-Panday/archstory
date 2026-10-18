/**
 * Writes JSON Schema for the diagram files into this package's schema/json/, for editor completion
 * and for the agent's prompts. Run after changing schema/*.ts: npm run schema:json (archstory schema:json).
 */
import { mkdir, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { DecisionsFile, DiagramDoc, ProjectInfo, Story } from "../schema";
import type { CommandResult } from "./command";

/** Writes every schema file and returns their absolute paths. Each file is replaced atomically, so readers never see it half-written. */
export async function exportSchema(): Promise<CommandResult & { written: string[] }> {
  const out = new URL("../schema/json/", import.meta.url);
  await mkdir(out, { recursive: true });
  const written: string[] = [];
  for (const [name, schema] of [["diagram", DiagramDoc], ["story", Story], ["decisions", DecisionsFile], ["project", ProjectInfo]] as const) {
    const json = z.toJSONSchema(schema, { target: "draft-2020-12" });
    const file = fileURLToPath(new URL(`${name}.schema.json`, out));
    await writeFile(`${file}.${process.pid}.tmp`, JSON.stringify(json, null, 2) + "\n");
    await rename(`${file}.${process.pid}.tmp`, file);
    written.push(file);
  }
  return { ok: true, problems: [], written, text: written.map(f => `✓ schema/json/${f.split(/[\\/]/).pop()}`) };
}
