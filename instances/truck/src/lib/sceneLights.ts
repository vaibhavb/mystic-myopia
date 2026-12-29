import { api } from "./api";
import type { Experience } from "../../shared/types";

/** Turn the lights to this experience's scene right now (manual host control). Returns a message for a toast. */
export async function setSceneLights(printerId: string | undefined, e: Experience): Promise<string> {
  if (!e.lightColor) return `${e.name} has no light color yet. Tap Edit to pick one.`;
  try { await api.testLights(printerId ?? "truck", { experienceId: e.id }); return `Lights: ${e.name}`; }
  catch (x) { return (x as Error).message; }
}
