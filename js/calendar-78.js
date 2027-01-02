document.querySelectorAll('.calendar78').forEach(box => {
  const image = box.querySelector('img');
  const link = box.querySelector('a');
  const controls = box.querySelector('[role=group]');
  const buttons = [...controls.querySelectorAll('button')];
  const captions = {
    units: ['공수 보기', '1월 12일 · 2공수'],
    pay: ['금액 보기', '1월 12일 · 세전 360,000원']
  };
  controls.hidden = false;
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const mode = button.dataset.view;
      const [title, detail] = captions[mode];
      const path = '../assets/guide/calendar-' + mode + '-91.png';
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
      image.src = path;
      link.href = path;
      image.alt = '1월 ' + title + ' · ' + detail;
      link.setAttribute('aria-label', image.alt + ' 크게 보기');
      box.querySelector('output').textContent = detail;
    });
  }
});
