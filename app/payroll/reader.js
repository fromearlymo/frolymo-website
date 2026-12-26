(() => {
  const controls = document.getElementById('controls');
  const modes = [...controls.querySelectorAll('[data-mode]')];
  const pages = [...controls.querySelectorAll('[aria-controls]')];
  const next = document.getElementById('next');
  let page = 0;
  function showPage(index) {
    page = index;
    pages.forEach((button, i) => {
      const active = index === i;
      button.setAttribute('aria-pressed', String(active));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    });
    next.textContent = page ? '← 1쪽 급여정산표 보기' : '2쪽 날짜별 공수 보기 →';
  }
  function showMode(mode) {
    modes.forEach(button => button.setAttribute('aria-pressed', String(mode === button.dataset.mode)));
    document.querySelectorAll('.readable').forEach(el => el.hidden = mode !== 'large');
    document.querySelectorAll('.printed').forEach(el => el.hidden = mode !== 'print');
  }
  modes.forEach(button => button.addEventListener('click', () => showMode(button.dataset.mode)));
  pages.forEach((button, index) => button.addEventListener('click', () => showPage(index)));
  next.addEventListener('click', () => {
    showPage(1 - page);
    pages[page].focus({preventScroll:true});
    controls.scrollIntoView({block:'start'});
  });
  showPage(0);
  showMode(matchMedia('(max-width: 760px)').matches ? 'large' : 'print');
  controls.hidden = next.hidden = false;
})();
