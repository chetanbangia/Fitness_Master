/**
 * The tab bar's "+" button can be pressed on any screen. It asks the Today screen to open a log
 * sheet: directly with an event when Today is already open, or through "/?log=<kind>" otherwise.
 */
export const QUICK_LOG_EVENT = "vitals:quick-log";

/** A log sheet kind, or "water" for one glass of water (250 ml) without a sheet. */
export type QuickLog = "food" | "drink" | "alcohol" | "smoking" | "exercise" | "other" | "checkin" | "water";

export function requestQuickLog(kind: QuickLog) {
  window.dispatchEvent(new CustomEvent<QuickLog>(QUICK_LOG_EVENT, { detail: kind }));
}
