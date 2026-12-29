import { useState } from "react";
import { draftStore } from "./hooks";

const KEY = "mm:autoLights";
/** Does the host want the lights to follow the session automatically? Per device, default yes. */
export const getAutoLights = () => draftStore.get<boolean>(KEY) !== false;
export function useAutoLights(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(getAutoLights);
  return [v, (x) => { draftStore.set(KEY, x); setV(x); }];
}
