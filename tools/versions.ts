/**
 * The version gate the dispatcher runs before every project command except `migrate`: the project's
 * files must be at this archstory's SCHEMA_VERSION, and an installed skill must carry this package's version.
 */
import { SCHEMA_VERSION } from "../schema/project";
import { problem, type Problem } from "../schema/problem";
import type { RawProject } from "./project";
import { installedSkillVersion, PACKAGE_VERSION, SKILL_DIR } from "./skill";

const MIGRATE = "Run `npx archstory migrate` in the project (or `archstory migrate --root <project>`).";

/** project.json's schemaVersion: 0 when it has none (written before versions existed), NaN when it is not a non-negative integer. */
export function projectVersion(json: unknown): number {
  const v = json && typeof json === "object" ? (json as Record<string, unknown>).schemaVersion : undefined;
  return v === undefined ? 0 : Number.isInteger(v) && (v as number) >= 0 ? (v as number) : NaN;
}

export function versionProblems(root: string, project: RawProject): Problem[] {
  const problems: Problem[] = [];
  const file = project.project;
  if (file && file.parseError === undefined) { // an unparsable project.json is reported by validate
    const v = projectVersion(file.json);
    if (v !== SCHEMA_VERSION) {
      const newer = v > SCHEMA_VERSION;
      const message = Number.isNaN(v) ? `project.json has schemaVersion ${JSON.stringify((file.json as Record<string, unknown>).schemaVersion)}, not a whole number; this archstory reads version ${SCHEMA_VERSION}.`
        : newer ? `project.json is at version ${v}, written by a newer archstory; this one (${PACKAGE_VERSION}) reads version ${SCHEMA_VERSION}.`
        : `project.json is at version ${v}${v === 0 ? " (no schemaVersion)" : ""}; this archstory reads version ${SCHEMA_VERSION}.`;
      const hint = newer ? `Upgrade archstory in this project (\`npm install archstory@latest\`) to one that reads version ${v}.`
        : Number.isNaN(v) ? "Set \"schemaVersion\" to the whole-number version the project was written for, then run `npx archstory migrate`." : MIGRATE;
      problems.push({ ...problem("PROJECT_VERSION_MISMATCH", "/schemaVersion", message, hint), file: file.file });
    }
  }
  const skill = installedSkillVersion(root);
  if (skill !== undefined && skill !== PACKAGE_VERSION) {
    const message = skill === null ? `The installed skill has no archstory version; this is archstory ${PACKAGE_VERSION}.`
      : `The installed skill is for archstory ${skill}; this is archstory ${PACKAGE_VERSION}.`;
    problems.push({ ...problem("SKILL_VERSION_MISMATCH", "/", message, `${MIGRATE} It reinstalls the skill that matches this archstory.`), file: `${SKILL_DIR}/SKILL.md` });
  }
  return problems;
}
