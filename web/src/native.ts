/**
 * Brug naar de iPhone-app. Die toont deze webapp in een WKWebView en
 * regelt zelf wat alleen native kan: Apple Health lezen en de Watch koppelen.
 * In een gewone browser doen deze functies niets.
 */
type NativeMessage =
  | { type: "token"; token: string; userId: string }
  | { type: "logout" }
  | { type: "sessionSaved"; id: string; startedAt: string; endedAt: string };

interface NativeInfo {
  platform: "ios";
  hasToken: boolean;
  userId: string | null;
}

declare global {
  interface Window {
    opbouwNative?: NativeInfo;
    webkit?: { messageHandlers?: { opbouw?: { postMessage: (msg: NativeMessage) => void } } };
  }
}

export const nativeInfo = (): NativeInfo | null => window.opbouwNative ?? null;

export function postNative(msg: NativeMessage): void {
  window.webkit?.messageHandlers?.opbouw?.postMessage(msg);
}

/** Luistert naar berichten van de iPhone-app, bv. als Health-data is toegevoegd. */
export function onNative(handler: (detail: { type: string; id?: string }) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent).detail ?? {});
  window.addEventListener("opbouw-native", listener);
  return () => window.removeEventListener("opbouw-native", listener);
}
