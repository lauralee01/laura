/** Set `DEBUG_CALENDAR=1` in env to log calendar list tooling (noisy otherwise). */
export function debugCalendarLog(...args: unknown[]): void {
  if (process.env.DEBUG_CALENDAR === '1') {
    console.log(...args);
  }
}
