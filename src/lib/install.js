// تثبيت التطبيق مباشرة (PWA)
let deferred = null
const subs = new Set()
const waiters = new Set()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    subs.forEach((f) => f(true))
    waiters.forEach((f) => f(true))
    waiters.clear()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    try { localStorage.setItem('pf-installed', '1') } catch { /* ignore */ }
    subs.forEach((f) => f(false))
  })
}

export const canPrompt = () => !!deferred
export const onPromptChange = (f) => { subs.add(f); return () => subs.delete(f) }

/** ينتظر حتى يجهز المتصفح نافذة التثبيت (قد يتأخر بضع ثوانٍ في أول زيارة) */
const waitForPrompt = (ms) => (deferred ? Promise.resolve(true) : new Promise((res) => {
  const done = (v) => { waiters.delete(done); res(v) }
  waiters.add(done)
  setTimeout(() => done(!!deferred), ms)
}))

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isAndroid = () => /android/i.test(navigator.userAgent)
export const isWindows = () => /windows/i.test(navigator.userAgent)
export const isMac = () => /macintosh/i.test(navigator.userAgent) && !isIOS()
/** متصفحات داخل التطبيقات (فيسبوك، إنستغرام، تيك توك…) لا تسمح بالتثبيت */
export const isInAppBrowser = () => /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|; wv\)/i.test(navigator.userAgent)
/** 'edge' | 'chrome' | 'samsung' | 'firefox' | 'safari' | 'other' */
export const browser = () => {
  const u = navigator.userAgent
  if (/Edg\//.test(u) || /EdgA\//.test(u)) return 'edge'
  if (/SamsungBrowser/.test(u)) return 'samsung'
  if (/Firefox\/|FxiOS/.test(u)) return 'firefox'
  if (/Chrome\//.test(u)) return 'chrome'
  if (/Safari\//.test(u)) return 'safari'
  return 'other'
}
export const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || isIOS()

/** رابط يفتح الصفحة نفسها في Chrome على Android */
export const chromeIntentUrl = () => {
  const u = new URL(location.href)
  return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=https;package=com.android.chrome;end`
}

async function alreadyInstalled() {
  try {
    if (navigator.getInstalledRelatedApps) {
      const apps = await navigator.getInstalledRelatedApps()
      if (apps?.length) return true
    }
  } catch { /* ignore */ }
  try { return localStorage.getItem('pf-installed') === '1' } catch { return false }
}

/**
 * يثبّت مباشرة عندما يسمح المتصفح.
 * يعيد: 'installed' | 'dismissed' | 'already' | 'ios' | 'open-chrome' | 'desktop' | 'manual'
 */
export async function installApp() {
  if (isStandalone()) return 'installed'
  if (!deferred && !isIOS()) await waitForPrompt(isMobile() ? 4500 : 2500)
  if (deferred) {
    const ev = deferred
    deferred = null
    ev.prompt()
    const { outcome } = await ev.userChoice
    return outcome === 'accepted' ? 'installed' : 'dismissed'
  }
  if (isIOS()) return 'ios'
  if (await alreadyInstalled()) return 'already'
  if (isAndroid() && (isInAppBrowser() || !['chrome', 'samsung', 'edge'].includes(browser()))) return 'open-chrome'
  if (!isMobile()) return 'desktop'
  return 'manual'
}

export function registerSW() {
  if (!('serviceWorker' in navigator)) return
  // التسجيل فوراً (وليس بعد تحميل الصفحة) حتى يجهز التثبيت أسرع
  try { navigator.serviceWorker.register('./sw.js').catch(() => {}) } catch { /* sandboxed */ }
}
