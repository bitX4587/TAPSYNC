type TraceValue = boolean | number | string | null | undefined;

export function debugTrace(
  area: string,
  event: string,
  details: Record<string, TraceValue> = {},
): void {
  if (__DEV__ && process.env.NODE_ENV !== 'test') {
    console.info('[TapSyncDebug]', `${area}.${event}`, details);
  }
}
