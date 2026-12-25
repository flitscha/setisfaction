export type Platform = "ios" | "android";

// Browser only. Null = neither, so most likely a computer.
export function detectPlatform(): Platform | null {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support tells them apart.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/android/i.test(ua)) return "android";
  return null;
}
