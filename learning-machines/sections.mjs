// Keep the generated section links and the visual/accessible reading position in sync.
const nav = document.querySelector('.study-nav');
const links = [...(nav?.querySelectorAll('a') ?? [])];
const sections = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1)))?.closest('section'));
if (links.length && sections.every(Boolean)) {
  const phone = matchMedia('(max-width: 700px)');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rail = document.createElement('div');
  rail.className = 'study-nav-links';
  rail.append(...links);
  const hint = document.createElement('button');
  hint.className = 'study-nav-more';
  hint.type = 'button';
  hint.hidden = true;
  hint.append(Object.assign(document.createElement('span'), { ariaHidden: 'true' }));
  nav.append(rail, hint);
  nav.classList.add('study-nav-enhanced');

  const edge = () => {
    hint.hidden = !phone.matches || rail.scrollWidth <= nav.clientWidth + 1;
    const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
    hint.dataset.direction = atEnd ? 'back' : 'forward';
    hint.setAttribute('aria-label', atEnd ? 'Scroll chapters left' : 'Scroll chapters right');
  };
  const reveal = (link, immediate = false) => {
    if (!phone.matches || !link) return;
    const view = rail.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    const inset = 4;
    let move = 0;
    if (rect.left < view.left + inset) move = rect.left - view.left - inset;
    else if (rect.right > view.right - inset) move = rect.right - view.right + inset;
    if (move) rail.scrollBy({left: move, behavior: immediate || reduceMotion.matches ? 'instant' : 'smooth'});
  };
  hint.addEventListener('click', () => {
    const direction = hint.dataset.direction === 'back' ? -1 : 1;
    rail.scrollBy({left: direction * Math.max(44, rail.clientWidth - 28), behavior: reduceMotion.matches ? 'instant' : 'smooth'});
  });
  rail.addEventListener('scroll', edge, {passive:true});
  rail.addEventListener('focusin', event => reveal(event.target.closest('a'), true));

  let queued = false;
  let active = -1;
  const mark = () => {
    queued = false;
    const top = parseFloat(getComputedStyle(nav).top);
    nav.toggleAttribute('data-pinned', phone.matches && nav.getBoundingClientRect().top <= top + 1);
    let at = -1;
    sections.forEach((section, i) => { if (section.getBoundingClientRect().top <= innerHeight * 0.4) at = i; });
    if (at >= 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) at = links.length - 1;
    if (at !== active) {
      links.forEach((link, i) => {
        if (i === at) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
      active = at;
      reveal(links[at]);
    }
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  const reflow = () => { edge(); mark(); reveal(links[active], true); };
  addEventListener('scroll', ask, {passive:true});
  addEventListener('resize', reflow);
  phone.addEventListener('change', reflow);
  document.fonts?.ready.then(reflow);
  reflow();
}
