const APPLE_PLATFORM_PATTERN = /Mac|iPhone|iPad|iPod/i;

export const isApplePlatformUserAgent = (
  userAgent: string | null | undefined,
): boolean => APPLE_PLATFORM_PATTERN.test(userAgent ?? "");
