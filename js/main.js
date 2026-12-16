(() => {
  'use strict';
  const config = window.FROLYMO_CONFIG || {};
  const topics = document.querySelector('#guide-topics');
  if (topics && matchMedia('(max-width: 760px)').matches) topics.open = false;
  const menuButton = document.querySelector('[data-menu-toggle]');
  const menu = document.querySelector('#primary-navigation');
  const closeMenu = () => {
    if (!menuButton || !menu) return;
    menuButton.setAttribute('aria-expanded', 'false');
    menu.dataset.open = 'false';
  };
  menuButton?.addEventListener('click', () => {
    const opening = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(opening));
    menu.dataset.open = String(opening);
  });
  menu?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuButton?.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menuButton.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!menu?.contains(event.target) && !menuButton?.contains(event.target)) closeMenu();
  });
  // Demonstrate one hide/reveal cycle on entry. A tap always takes control.
  const demo = document.querySelector('.pay-example');
  if (demo) {
    const toggle = demo.querySelector('button');
    const amount = demo.querySelector('.amount');
    const visibleAmount = amount.textContent;
    let concealed = false;
    let manual = false;
    let timer;
    const setHidden = value => {
      concealed = value;
      amount.textContent = value ? '••••원' : visibleAmount;
      toggle.classList.toggle('concealed', value);
      toggle.querySelector('span').textContent = value ? '금액 보이기' : '금액 숨기기';
    };
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      manual = true;
      clearTimeout(timer);
      setHidden(!concealed);
    });
    if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.intersectionRatio >= 0.5)) return;
        observer.disconnect();
        if (manual) return;
        timer = setTimeout(() => {
          setHidden(true);
          timer = setTimeout(() => setHidden(false), 2400);
        }, 1800);
      }, { threshold: 0.5 });
      observer.observe(demo);
    }
  }
  const preview = document.querySelector('#app-preview');
  const previewOptions = preview?.querySelector('.mag-preview-options');
  const previewLink = preview?.querySelector('.mag-preview-enlarge');
  const previewImage = previewLink?.querySelector('img');
  if (previewOptions && previewImage) {
    const buttons = previewOptions.querySelectorAll('button');
    buttons.forEach(button => button.addEventListener('click', () => {
      const { previewSrc, previewAlt } = button.dataset;
      previewImage.alt = previewAlt;
      previewImage.src = previewSrc;
      previewLink.href = button.dataset.previewHref || previewSrc;
      previewLink.setAttribute('aria-label', `${previewAlt} 크게 보기`);
      buttons.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
    }));
    previewOptions.hidden = false;
  }
  const safeUrl = (value, domains) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password &&
        (!domains || domains.includes(url.hostname)) ? url.href : null;
    } catch { return null; }
  };
  const release = config.release || {};
  const links = {
    android: release.status === 'released' ? safeUrl(release.androidUrl, ['play.google.com']) : null,
    ios: release.status === 'released' ? safeUrl(release.iosUrl, ['apps.apple.com']) : null
  };
  for (const [platform, url] of Object.entries(links)) {
    if (!url) continue;
    const slot = document.querySelector(`[data-download="${platform}"]`);
    if (!slot) continue;
    const link = document.createElement('a');
    link.className = 'store-link is-available';
    link.href = url;
    link.textContent = platform === 'android' ? 'Google Play에서 다운로드 ↗' : 'App Store에서 다운로드 ↗';
    slot.replaceChildren(link);
  }
  if (links.android || links.ios) {
    document.querySelectorAll('[data-release-label]').forEach(node => { node.textContent = '앱 출시 안내'; });
    document.querySelectorAll('[data-release-description]').forEach(node => {
      node.textContent = '공식 스토어에서 FROLYMO를 만나보세요. 다운로드 가능한 플랫폼은 아래에서 확인하실 수 있어요.';
    });
    document.querySelectorAll('[data-prelaunch-only]').forEach(node => { node.hidden = true; });
  }
  const contact = config.contact || {};
  const email = typeof contact.email === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact.email) ? contact.email : null;
  const contactUrl = safeUrl(contact.url);
  const target = document.querySelector('[data-contact-target]');
  if (target && (email || contactUrl)) {
    const link = document.createElement('a');
    link.className = 'text-link';
    link.href = email ? `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}` : contactUrl;
    link.textContent = email || '공식 문의하기 ↗';
    target.replaceChildren(link);
    const notice = document.querySelector('[data-contact-notice]');
    if (notice) notice.textContent = '현장에서 쓰며 불편했던 점이나 바라는 기능을 들려주세요. 다음 업데이트를 준비할 때 살펴볼게요.';
  }
})();
