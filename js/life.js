(() => {
  'use strict';
  const appAnchors = new Set(['#service','#launch','#tester-help','#play-help','#app-preview','#demo-amount',
    '#launch-title','#play-heading','#app-preview-title','#brand-logo-title']);
  function navigate() {
    if (appAnchors.has(location.hash)) {
      location.replace('./app/' + location.search + location.hash);
      return true;
    }
    return false;
  }
  if (navigate()) return;
  window.addEventListener('hashchange', navigate);

  const top = document.querySelector('.top');
  const links = Array.from(top.querySelectorAll('nav a[href^="#"]'));
  const targets = links.map(link => document.querySelector(link.hash));
  let requested = false;
  function highlight() {
    requested = false;
    const cut = top.getBoundingClientRect().bottom + 64;
    let current = 0;
    targets.forEach((section, i) => { if (section.getBoundingClientRect().top <= cut) current = i; });
    links.forEach((link,i) => {
      if (i === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  function schedule() {
    if (!requested) requestAnimationFrame(highlight);
    requested = true;
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
  highlight();

  const slides = [...document.querySelectorAll('.slide')];
  const pager = document.querySelector('.paging');
  let active = 0;
  function change(by) {
    active = (active + by + slides.length) % slides.length;
    slides.forEach((slide,i) => {slide.hidden = i !== active;});
    pager.querySelector('strong').textContent = String(active + 1).padStart(2,'0');
    pager.style.setProperty('--current',100 * (active + 1) / slides.length + '%');
  }
  pager.querySelectorAll('button').forEach((btn,i) => btn.addEventListener('click', () => change(i ? 1 : -1)));
  pager.hidden = false;
  links[0].addEventListener('click', () => change(-active));

  const filters = document.querySelector('.filters');
  const stories = [...document.querySelectorAll('.story')];
  filters.addEventListener('click',e=>{
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    const group = btn.dataset.category;
    filters.querySelectorAll('button').forEach(option => option.setAttribute('aria-pressed',String(option === btn)));
    stories.forEach(item => {
      item.hidden = group === 'all' ? item.classList.contains('extra') : item.dataset.kind !== group;
    });
    document.querySelector('#selection').textContent = btn.textContent + ' 이야기 ' + stories.filter(el=>!el.hidden).length + '건';
  });
  filters.hidden = false;

  const dialog = document.querySelector('dialog');
  const player = dialog.querySelector('video');
  const fallback = dialog.querySelector('.fallback');
  if (!dialog.showModal) return;
  document.querySelectorAll('[data-film]').forEach(link => link.addEventListener('click', event => {
    if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    fallback.hidden = true;
    player.poster = './assets/films/gongsu.png';
    if (player.src !== link.href) player.src = link.href;
    dialog.showModal();
    player.play().catch(error => {
      if (dialog.open && error.name !== 'AbortError') fallback.hidden = false;
    });
  }));
  player.addEventListener('error', () => {fallback.hidden = false;});
  dialog.addEventListener('close', () => {
    player.pause();
    if (player.readyState) player.currentTime = 0;
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  window.addEventListener('pagehide',() => {if (dialog.open) dialog.close();});
})();
