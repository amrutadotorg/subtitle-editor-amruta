import { useSyncExternalStore } from "react";
import { isApplePlatformUserAgent } from "@/lib/platform";

// The user agent never changes during a session, so there is nothing to subscribe to.
const subscribe = () => () => {};

const isApplePlatform = () =>
  isApplePlatformUserAgent(
    typeof navigator === "undefined" ? undefined : navigator.userAgent,
  );

const isApplePlatformOnServer = () => false;

/**
 * Whether the current device is an Apple one, so shortcut hints can show ⌘/⌥
 * instead of Ctrl/Alt. Reading it through `useSyncExternalStore` keeps the
 * server render (which has no user agent) and hydration consistent: React uses
 * the server snapshot first and re-renders once the real value is known.
 */
export function useIsApplePlatform(): boolean {
  return useSyncExternalStore(
    subscribe,
    isApplePlatform,
    isApplePlatformOnServer,
  );
}
