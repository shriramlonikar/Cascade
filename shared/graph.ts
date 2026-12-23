import { z } from "zod";
const label = z.string().trim().min(1).max(80);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,50}$/);
export const graph = z
  .object({
    name: label,
    nodes: z
      .array(
        z.object({
          id,
          name: label,
          type: label,
          x: z.number().optional(),
          y: z.number().optional(),
        }),
      )
      .min(1)
      .max(50),
    edges: z
      .array(
        z.object({
          source: id,
          target: id,
          optional: z.boolean().default(false),
        }),
      )
      .max(200),
  })
  .refine((g) => {
    const ids = new Set(g.nodes.map((n) => n.id));
    return (
      ids.size === g.nodes.length &&
      new Set(g.edges.map((e) => e.source + ":" + e.target)).size ===
        g.edges.length &&
      g.edges.every(
        (e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target,
      )
    );
  }, "Check for duplicate IDs, missing endpoints, self-links or repeated connections.");
export type Graph = z.infer<typeof graph>;
