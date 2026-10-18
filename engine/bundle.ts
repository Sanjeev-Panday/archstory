/** Joins diagram.json with its story files, in the order diagram.json lists them. */
import type { DiagramBundle, DiagramDoc, StoryDoc } from "../schema";

export function bundle(doc: DiagramDoc, stories: Record<string, StoryDoc>): { bundle: DiagramBundle; missing: string[] } {
  const missing = doc.stories.filter(id => !stories[id]);
  const { $schema: _, ...rest } = doc;
  return {
    bundle: { ...rest, stories: doc.stories.filter(id => stories[id]).map(id => stories[id]) },
    missing
  };
}
