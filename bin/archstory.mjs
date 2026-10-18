#!/usr/bin/env node
// The `archstory` command. Plain JS so Node can run it from node_modules, where it refuses to strip
// TypeScript types; tsx compiles the TypeScript tools from here on.
import { register } from "tsx/esm/api";

register();
const { main } = await import("../tools/cli.ts");
try {
  process.exitCode = await main();
} catch (e) {
  console.error(e instanceof Error ? e.stack : e);
  process.exitCode = 2;
}
