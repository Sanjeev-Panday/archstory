/**
 * The agent skill a project uses, installed into the project so it matches the archstory that runs it.
 * The package ships the skill source (skills/architecture-story-diagrams/, unstamped); `installSkill`
 * copies it to <root>/.claude/skills/architecture-story-diagrams/ and stamps the package version into the
 * SKILL.md front matter (`metadata: archstory-version: "x.y.z"`), so the dispatcher can tell a stale copy.
 */
import { existsSync, readFileSync } from "node:fs";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PACKAGE_ROOT } from "./vite-project";

export const PACKAGE_VERSION: string = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;
export const SKILL_DIR = ".claude/skills/architecture-story-diagrams";
export const SKILL_SOURCE = join(PACKAGE_ROOT, "skills/architecture-story-diagrams");
const STAMP = /^\s+archstory-version:\s*["']?([^"'\s]+)["']?\s*$/m;

/** Index of the line closing the front matter, or -1 when there is none. Tolerates CRLF line endings and trailing spaces. */
const frontMatterEnd = (lines: string[]) => (lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") : -1);

/** Adds `metadata: archstory-version` to a SKILL.md's front matter (replacing an existing stamp). */
export function stampSkill(text: string, version = PACKAGE_VERSION): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const end = frontMatterEnd(lines);
  if (end < 0) throw new Error("The skill's SKILL.md has no front matter to stamp.");
  const front = lines.slice(1, end).filter(l => !STAMP.test(l));
  const entry = `  archstory-version: "${version}"`;
  const meta = front.findIndex(l => /^metadata:\s*$/.test(l));
  if (meta >= 0) front.splice(meta + 1, 0, entry);
  else front.push("metadata:", entry);
  return ["---", ...front, ...lines.slice(end)].join(eol);
}

/** The version stamped in a SKILL.md's front matter, or null when it has none. */
export function skillStamp(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const end = frontMatterEnd(lines);
  if (end < 0) return null;
  return lines.slice(1, end).join("\n").match(STAMP)?.[1] ?? null;
}

/** Replaces <root>/.claude/skills/architecture-story-diagrams/ with this package's skill, stamped. Returns the SKILL.md path, relative to root. */
export async function installSkill(root: string): Promise<string> {
  const dir = join(root, SKILL_DIR);
  await rm(dir, { recursive: true, force: true });
  await cp(SKILL_SOURCE, dir, { recursive: true, dereference: true });
  const skill = join(dir, "SKILL.md");
  await writeFile(skill, stampSkill(await readFile(skill, "utf8")));
  return `${SKILL_DIR}/SKILL.md`;
}

/** The archstory version the project's installed skill was stamped with: `undefined` when no skill is installed, `null` when it is not stamped. */
export function installedSkillVersion(root: string): string | null | undefined {
  const skill = join(root, SKILL_DIR, "SKILL.md");
  if (!existsSync(skill)) return undefined;
  return skillStamp(readFileSync(skill, "utf8"));
}
