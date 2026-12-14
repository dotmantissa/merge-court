const PLACEHOLDER_PRIVY_APP_ID = /^cl0+$/i;

export function hasConfiguredPrivyAppId(
  value: string | null | undefined = process.env.NEXT_PUBLIC_PRIVY_APP_ID,
) {
  const appId = value?.trim() ?? "";
  return appId.length > 0 && !PLACEHOLDER_PRIVY_APP_ID.test(appId);
}
