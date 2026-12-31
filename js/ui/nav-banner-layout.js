// ViaPeak — Active Navigation Banner Clearance Layout (Touch Field)
// Computes exact banner bottom offset (--vp-nav-banner-h) so #tLayersBtn and
// #gScaleBar sit cleanly below #nav during all navigation modes and reset on stop.

export function computeNavBannerLayout(input = {}) {
  const touchMode = Boolean(input.touchMode);
  const glove = Boolean(input.glove);
  const navOn = Boolean(input.navOn);
  const navVisible = Boolean(input.navVisible);
  const navTop = Number.isFinite(input.navTop) ? Math.max(0, input.navTop) : 0;
  const navHeight = Number.isFinite(input.navHeight) ? Math.max(0, input.navHeight) : 0;
  if (!touchMode || glove || !navOn || !navVisible || navHeight <= 0) {
    return { active: false, bannerH: 0 };
  }
  return { active: true, bannerH: Math.ceil(navTop + navHeight) };
}

let _inited = false;

export function initNavBannerLayout() {
  if (_inited || typeof document === 'undefined') return;
  const navEl = document.getElementById('nav');
  if (!navEl) return;
  _inited = true;

  const root = document.documentElement;
  let lastBannerH = -1;

  const sync = () => {
    const body = document.body;
    const cs = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(navEl)
      : null;
    const navVisible = Boolean(
      navEl.style.display !== 'none' && (!cs || cs.display !== 'none')
    );
    const rect = navVisible ? navEl.getBoundingClientRect() : null;
    const navHeight = rect && rect.height > 0 ? rect.height : (navVisible ? navEl.offsetHeight : 0);
    const navTop = navVisible ? Math.max(0, navEl.offsetTop || 0) : 0;
    const res = computeNavBannerLayout({
      touchMode: Boolean(body && body.classList.contains('g-touch')),
      glove: Boolean(body && body.classList.contains('g-glove')),
      navOn: Boolean(body && body.classList.contains('nav-on')),
      navVisible,
      navTop,
      navHeight
    });
    if (res.bannerH !== lastBannerH) {
      lastBannerH = res.bannerH;
      root.style.setProperty('--vp-nav-banner-h', res.bannerH + 'px');
    }
  };

  sync();
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => sync());
    ro.observe(navEl);
  }
  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver(() => sync());
    mo.observe(navEl, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true });
    if (document.body) {
      mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', sync, { passive: true });
  }
}
