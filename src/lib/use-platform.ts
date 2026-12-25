import { useSyncExternalStore } from "react";
import { detectPlatform } from "./platform";

const subscribeNever = () => () => {};

// "server" until hydrated, since the server can't know the device.
export function usePlatform() {
  return useSyncExternalStore(subscribeNever, detectPlatform, () => "server" as const);
}
