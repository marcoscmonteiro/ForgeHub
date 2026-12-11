// Mirror of forgehub_backend/param_roles.py. Keep both in sync.
import type { ParamRole, WorkflowParam } from "./api";

export const SCHEMA_VERSION = 2;

export const PARAM_ROLES: ParamRole[] = [
  "none",
  "primary_prompt",
  "prompt_modifier",
  "random_seed",
  "enhancer_toggle",
  "bypass_toggle",
  "media_image",
  "media_video",
  "media_audio",
  "resolution_split",
];

const VALID = new Set<string>(PARAM_ROLES);
const MEDIA: Record<string, ParamRole> = {
  images: "media_image",
  video: "media_video",
  audio: "media_audio",
};

export function isSeedName(...candidates: Array<string | undefined | null>): boolean {
  for (const c of candidates) {
    const s = String(c ?? "").trim().toLowerCase();
    if (!s) continue;
    if (s === "seed" || s === "noise_seed" || s.endsWith(":seed") || s.endsWith(":noise_seed") || s.endsWith(".seed")) {
      return true;
    }
  }
  return false;
}

/** `<node_id>:<widget>` of a node-bound param, or null. */
export function nodeAddress(p: WorkflowParam): string | null {
  const target = String(p.target || "job");
  if (target.startsWith("node:")) return target.slice(5) || null;
  if (target === "node" && p.key.includes(":")) return p.key;
  return null;
}

export function inferLegacyRole(p: WorkflowParam, bypassGroups: string[] = []): ParamRole {
  const target = String(p.target || "job");
  if (p.key === "prompt") return "primary_prompt";
  if (target === "prompt") return "prompt_modifier";
  if (p.key === "enhance") return "enhancer_toggle";
  if (p.key.startsWith("enable_") && bypassGroups.includes(p.key.slice(7))) return "bypass_toggle";
  if (p.type && MEDIA[p.type]) return MEDIA[p.type];
  if (p.splits && p.splits.length) return "resolution_split";
  const addr = nodeAddress(p);
  if (addr && isSeedName(p.key, addr)) return "random_seed";
  return "none";
}

/** Explicit valid `role` wins; otherwise infer from legacy conventions. */
export function effectiveRole(p: WorkflowParam, bypassGroups: string[] = []): ParamRole {
  const explicit = String(p.role || "").trim();
  if (VALID.has(explicit)) return explicit as ParamRole;
  return inferLegacyRole(p, bypassGroups);
}

export function firstWithRole(
  params: WorkflowParam[] | undefined,
  role: ParamRole,
  bypassGroups: string[] = [],
): WorkflowParam | undefined {
  return (params || []).find((p) => effectiveRole(p, bypassGroups) === role);
}

export function hasRole(params: WorkflowParam[] | undefined, role: ParamRole, bypassGroups: string[] = []): boolean {
  return firstWithRole(params, role, bypassGroups) !== undefined;
}

/** Form-state key of the primary prompt (falls back to the legacy "prompt"). */
export function primaryPromptKey(params: WorkflowParam[] | undefined, bypassGroups: string[] = []): string {
  return firstWithRole(params, "primary_prompt", bypassGroups)?.key || "prompt";
}

/** Client-side twin of backend `migrate_parameters_to_v2` (idempotent). */
export function migrateParamsToV2(params: WorkflowParam[], bypassGroups: string[] = []): WorkflowParam[] {
  return params.map((p) => {
    const q: WorkflowParam = { ...p };
    if (q.target === "node" && q.key.includes(":")) q.target = `node:${q.key}`;
    q.role = effectiveRole(q, bypassGroups);
    return q;
  });
}
