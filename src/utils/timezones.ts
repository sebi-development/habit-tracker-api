// Turns a timezone name into its canonical IANA spelling, or undefined if it isn't a real zone.
//   'Europe/Bratislava'  ->  'Europe/Bratislava'
//   'europe/bratislava'  ->  'Europe/Bratislava'   (case is fixed)
//   'UTC'                ->  'UTC'
//   'Mars/Phobos', 'GMT+2', ''  ->  undefined
//
// Intl.DateTimeFormat throws a RangeError for unknown zones, which is the validation.
// (Don't use Intl.supportedValuesOf('timeZone') for this: it doesn't contain 'UTC'.)
export const canonicalTimeZone = (value: string): string | undefined => {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone
  } catch {
    return undefined
  }
}
