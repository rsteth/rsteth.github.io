// The clip on the rail slides to the article under the pointer or the keyboard, and otherwise to the one you have scrolled to.
const list = document.querySelector('.parts'), clip = list.querySelector('.part-clip'), sections = [...list.querySelectorAll('section')];
let held = null, queued = false;
function reading() {
  const room = document.documentElement.scrollHeight - innerHeight, along = room > 0 ? scrollY / room : 0;
  const line = innerHeight * (0.3 + 0.6 * along);   // further down the window as the page nears its end, so the last article gets its turn
  return sections.findLast(section => section.getBoundingClientRect().top <= line) ?? sections[0];
}
function move() { queued = false; clip.style.setProperty('--to', `${(held ?? reading()).offsetTop - sections[0].offsetTop}px`); }
function queue() { if (!queued) { queued = true; requestAnimationFrame(move); } }
for (const section of sections) {
  section.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { held = section; queue(); } });
  section.addEventListener('pointerleave', () => { held = null; queue(); });
  section.addEventListener('focusin', () => { held = section; queue(); });
  section.addEventListener('focusout', () => { held = null; queue(); });
}
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
move();
