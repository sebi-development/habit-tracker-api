export const OSES = ['iOS', 'Android', 'macOS', 'Windows', 'ChromeOS', 'Linux', 'Unknown'] as const
export const BROWSERS = ['Edge', 'Opera', 'Samsung Internet', 'Firefox', 'Chrome', 'Safari', 'Unknown'] as const
export const DEVICE_TYPES = ['mobile', 'tablet', 'desktop', 'unknown'] as const

export type Os = (typeof OSES)[number]
export type Browser = (typeof BROWSERS)[number]
export type DeviceType = (typeof DEVICE_TYPES)[number]

export interface ParsedDevice {
  os: Os
  browser: Browser
  type: DeviceType
}

type Rule<T> = [pattern: RegExp, name: T]

// Browsers copy each other's names, so the most specific rule comes first.
const OS_RULES: Rule<Os>[] = [
  [/\b(?:iPhone|iPad|iPod)\b/, 'iOS'],    // iPhones also say "Mac OS X"
  [/\bAndroid\b/, 'Android'],             // Android also says "Linux"
  [/\bCrOS\b/, 'ChromeOS'],               // ChromeOS also says "X11"
  [/\bWindows\b/, 'Windows'],
  [/\bMac(?:intosh| OS X)\b/, 'macOS'],
  [/\b(?:Linux|X11)\b/, 'Linux'],
]

const BROWSER_RULES: Rule<Browser>[] = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\bOPR\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
]

const firstMatch = <T>(rules: Rule<T>[], text: string, fallback: T): T =>
  rules.find(([pattern]) => pattern.test(text))?.[1] ?? fallback

const detectType = (userAgent: string, os: Os): DeviceType => {
  switch (os) {
    case 'iOS':
      return /\biPad\b/.test(userAgent) ? 'tablet' : 'mobile'
    case 'Android':
      // Phones say "Mobile"; tablets leave it out
      return /\bMobile\b/.test(userAgent) ? 'mobile' : 'tablet'
    case 'Unknown':
      return 'unknown'
    default:
      return 'desktop'
  }
}

// The header is whatever the client chose to send: for display only, never for security decisions.
export const parseDevice = (userAgent: string): ParsedDevice => {
  const os = firstMatch(OS_RULES, userAgent, 'Unknown')

  return {
    os,
    browser: firstMatch(BROWSER_RULES, userAgent, 'Unknown'),
    type: detectType(userAgent, os),
  }
}
