// Marks, in the section links, the section being read. Shared by every Learning Machines page.
const links = [...document.querySelectorAll('.study-nav a')];
const sections = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1)))?.closest('section'));
if (links.length && sections.every(Boolean)) {
  let queued = false;
  const mark = () => {
    queued = false;
    let at = -1;
    sections.forEach((section, i) => { if (section.getBoundingClientRect().top <= innerHeight * 0.4) at = i; });
    if (at >= 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) at = links.length - 1;
    links.forEach((link, i) => link.toggleAttribute('aria-current', i === at));
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask);
  mark();
}
