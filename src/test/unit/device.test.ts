import { parseDevice } from '../../utils/device.ts'

// Real User-Agent strings, as browsers sent them in late 2026
const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphoneFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsOpera: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0',
  iphoneEdge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15',
  androidEdge: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  androidFirefoxTablet: 'Mozilla/5.0 (Android 14; Tablet; rv:133.0) Gecko/133.0 Firefox/133.0',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 660012345)',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  curl: 'curl/8.7.1',
}

describe('parseDevice: os', () => {
  it.each([
    ['an iPhone', UA.iphoneSafari, 'iOS'],
    ['an iPad', UA.ipad, 'iOS'],
    ['Chrome on an iPhone is still iOS', UA.iphoneChrome, 'iOS'],
    ['an Android phone', UA.androidChrome, 'Android'],
    ['Android also says "Linux": Android wins', UA.androidSamsung, 'Android'],
    ['a Mac', UA.macSafari, 'macOS'],
    ['an iPhone also says "Mac OS X": iOS wins', UA.iphoneFirefox, 'iOS'],
    ['a Windows PC', UA.windowsEdge, 'Windows'],
    ['a Linux desktop', UA.linuxFirefox, 'Linux'],
    ['a Chromebook', UA.chromebook, 'ChromeOS'],
    ['Firefox on Android has no "Linux" at all', UA.androidFirefox, 'Android'],
    ['an in-app browser on an iPhone', UA.iphoneInstagram, 'iOS'],
  ])('%s', (_, userAgent, os) => {
    expect(parseDevice(userAgent).os).toBe(os)
  })
})

describe('parseDevice: browser', () => {
  it.each([
    ['Safari on an iPhone', UA.iphoneSafari, 'Safari'],
    ['Safari on a Mac', UA.macSafari, 'Safari'],
    ['Chrome also says "Safari": Chrome wins', UA.windowsChrome, 'Chrome'],
    ['Chrome on an iPhone calls itself CriOS', UA.iphoneChrome, 'Chrome'],
    ['Edge also says "Chrome" and "Safari": Edge wins', UA.windowsEdge, 'Edge'],
    ['Samsung Internet also says "Chrome": Samsung wins', UA.androidSamsung, 'Samsung Internet'],
    ['Firefox on a PC', UA.windowsFirefox, 'Firefox'],
    ['Firefox on an iPhone calls itself FxiOS', UA.iphoneFirefox, 'Firefox'],
    ['Firefox on Android', UA.androidFirefox, 'Firefox'],
    ['Opera also says "Chrome" and "Safari": Opera wins', UA.windowsOpera, 'Opera'],
    ['Edge on an iPhone calls itself EdgiOS and also says "Version/ Safari"', UA.iphoneEdge, 'Edge'],
    ['Edge on Android calls itself EdgA', UA.androidEdge, 'Edge'],
    ['an in-app browser (Instagram) is not Safari', UA.iphoneInstagram, 'Unknown'],
  ])('%s', (_, userAgent, browser) => {
    expect(parseDevice(userAgent).browser).toBe(browser)
  })
})

describe('parseDevice: type', () => {
  it.each([
    ['an iPhone is mobile', UA.iphoneSafari, 'mobile'],
    ['an Android phone says "Mobile"', UA.androidChrome, 'mobile'],
    ['an iPad is a tablet, although it also says "Mobile"', UA.ipad, 'tablet'],
    ['an Android without "Mobile" is a tablet', UA.androidTablet, 'tablet'],
    ['a Mac is a desktop', UA.macChrome, 'desktop'],
    ['a Windows PC is a desktop', UA.windowsFirefox, 'desktop'],
    ['a Chromebook is a desktop', UA.chromebook, 'desktop'],
    ['Firefox on an Android phone says "Mobile"', UA.androidFirefox, 'mobile'],
    ['Firefox on an Android tablet says "Tablet"', UA.androidFirefoxTablet, 'tablet'],
    ['an in-app browser on an iPhone is mobile', UA.iphoneInstagram, 'mobile'],
  ])('%s', (_, userAgent, type) => {
    expect(parseDevice(userAgent).type).toBe(type)
  })
})

describe('parseDevice: anything else', () => {
  const unknown = { os: 'Unknown', browser: 'Unknown', type: 'unknown' }

  it.each([
    ["our own fallback 'unknown'", 'unknown'],
    ['a script such as curl', UA.curl],
    ['a search engine bot', UA.googlebot],
    ['an empty string', ''],
    ['made-up text', 'hello (not a browser) 🙂'],
  ])('%s gives Unknown everywhere', (_, userAgent) => {
    expect(parseDevice(userAgent)).toEqual(unknown)
  })

  it.each([
    ['repeated openers', 'Mozilla/5.0 ('.repeat(40)],
    ['a near-Safari match', 'Version/1'.repeat(56)],
    ['one long word', 'a'.repeat(512)],
  ])('is fast even for the longest text we store: %s', (_, userAgent) => {
    const start = performance.now()
    parseDevice(userAgent.slice(0, 512))
    expect(performance.now() - start).toBeLessThan(5)
  })
})
