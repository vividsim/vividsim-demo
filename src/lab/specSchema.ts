import { z } from "zod";

/**
 * Component spec: what the AI generates, what the database stores, and what the
 * Three.js builders turn into a 3D part at run time. Specs are JSON, never code.
 */
export const LAB_TYPE = z.enum(["electronics", "structural", "mechanical"]);

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "colour must be #rrggbb");
const safeText = (max: number) =>
  z.string().max(max).refine((s) => !/<\s*script|javascript:|https?:\/\/|data:/i.test(s), "no scripts or URLs in text");

export const SHAPES = ["box", "cylinder", "sphere", "cone", "lathe", "torus", "gear", "plate"] as const;

export const ShapePart = z.object({
  name: safeText(60),
  shape: z.enum(SHAPES),
  /** box/plate: [w,h,d]. */
  size: vec3.optional(),
  radius: z.number().positive().optional(),
  height: z.number().positive().optional(),
  /** torus tube radius, gear tooth depth etc. */
  tube: z.number().positive().optional(),
  teeth: z.number().int().min(6).max(200).optional(),
  /** lathe profile: [radius, y] points from bottom to top. */
  profile: z.array(z.tuple([z.number().min(0), z.number()])).min(2).max(24).optional(),
  at: vec3.default([0, 0, 0]),
  rotate: vec3.optional(),
  color: hexColor.default("#cccccc"),
  metal: z.number().min(0).max(1).optional(),
  opacity: z.number().min(0.05).max(1).optional(),
  /** Exploded-view layer, 0 = base. Parts explode apart along y in layer order. */
  layer: z.number().int().min(0).max(12).default(0),
  /** One-sentence explanation shown when the learner taps this layer in take-apart view. */
  description: safeText(240).optional(),
});

export const Pin = z.object({
  name: safeText(16),
  at: vec3,
  /** Marks polarity for display and for faults (reverse-biased electrolytics...). */
  polarity: z.enum(["+", "-", "none"]).optional(),
});

/** A value the learner may edit in the inspector. */
export const Editable = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/),
  label: safeText(32),
  unit: z.string().max(8).default(""),
  min: z.number(),
  max: z.number(),
  step: z.number().positive().optional(),
  /** Snap points: "E12", "E24" or "none". */
  series: z.enum(["E6", "E12", "E24", "none"]).default("none"),
  /** Log scale slider for values spanning decades. */
  log: z.boolean().default(false),
  /** Multiplier from stored units to display units, e.g. A -> mA. Default 1. */
  displayScale: z.number().positive().default(1),
});

/** Behaviour parameters. `type` must exist in the lab type's engine. */
export const Model = z
  .object({ type: z.string().regex(/^[a-z][a-z0-9_-]{1,31}$/) })
  .catchall(z.union([z.number(), z.string().max(40), z.boolean()]));

export const ComponentSpec = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/),
  kind: z.enum(["component", "instrument"]),
  labType: LAB_TYPE,
  schemaVersion: z.literal(1),
  name: safeText(60),
  category: safeText(32).optional(),
  /** Short label under the icon in the drawer, e.g. "470 Ω". */
  subtitle: safeText(32).optional(),
  parts: z.array(ShapePart).min(1).max(24),
  pins: z.array(Pin).max(16),
  model: Model,
  editable: z.array(Editable).max(8).default([]),
  info: z.object({
    summary: safeText(400),
    uses: z.array(safeText(120)).max(6).default([]),
    howItWorks: safeText(600).optional(),
    howToUse: safeText(400).optional(),
  }),
  status: z.enum(["unverified", "community", "verified", "rejected"]).default("unverified"),
});

export type ComponentSpecT = z.infer<typeof ComponentSpec>;
export type ShapePartT = z.infer<typeof ShapePart>;
export type EditableT = z.infer<typeof Editable>;
