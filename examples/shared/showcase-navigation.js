function sectionTarget(main, hash) {
  if (!hash) return null;
  try {
    const target = main.ownerDocument.getElementById(decodeURIComponent(hash.slice(1)));
    return main.contains(target) ? target : null;
  } catch {
    return null;
  }
}

export function mountShowcaseNavigation(shell) {
  const document = shell.ownerDocument;
  const view = document.defaultView;
  const main = shell.querySelector('#showcase-main');
  const header = shell.querySelector('.cm-app-shell__header');
  const sidebar = shell.querySelector('.cm-app-shell__sidebar');
  const nav = shell.querySelector('#showcase-navigation');
  const sections = shell.querySelector('.showcase-sections');
  const links = [...sections.querySelectorAll('.cm-table-of-contents__link')];
  const content = main.closest('.cm-app-shell__content');
  const aside = sections.closest('.cm-app-shell__aside');
  const states = [
    ['(width >= 64em)', shell.querySelector('.showcase-navigation-disclosure')],
    ['(width >= 80em)', shell.querySelector('.showcase-sections-disclosure')],
  ].map(([query, details]) => {
    const media = view.matchMedia(query);
    const sync = () => {
      const focused = details.contains(document.activeElement) ? document.activeElement : null;
      details.open = media.matches || Boolean(focused && !focused.matches('summary'));
      if (details.contains(sections)) {
        const before = media.matches ? aside : content;
        const after = media.matches ? content : aside;
        if (after.nextElementSibling !== before) content.parentElement.insertBefore(after, before);
        shell.toggleAttribute('data-showcase-compact-aside', !media.matches);
      }
      if (media.matches && focused?.matches('summary')) {
        details.querySelector('a')?.focus();
      } else if (focused && focused !== document.activeElement) {
        focused.focus({ preventScroll: true });
      }
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  });

  if (view.matchMedia('(width >= 64em)').matches) {
    const selected = nav.querySelector('[aria-current="page"]');
    if (selected && selected.getBoundingClientRect().bottom > sidebar.getBoundingClientRect().bottom) {
      sidebar.scrollTop +=
        selected.getBoundingClientRect().top - sidebar.getBoundingClientRect().top - sidebar.clientHeight / 2;
    }
  }

  const targets = () =>
    links.flatMap((link) => {
      const target = sectionTarget(main, link.hash);
      return target ? [{ link, target }] : [];
    });

  function updateCurrentSection() {
    const entries = targets();
    if (!entries.length) return;
    const margin = Number.parseFloat(view.getComputedStyle(main).scrollMarginBlockStart) || 0;
    const offset = Math.max(header.getBoundingClientRect().bottom, margin) + 2;
    let current = entries[0];
    for (const entry of entries) {
      if (entry.target.getBoundingClientRect().top > offset) break;
      current = entry;
    }
    const root = document.documentElement;
    const atDocumentEnd = view.scrollY > 0 && Math.ceil(view.scrollY + view.innerHeight) >= root.scrollHeight;
    if (atDocumentEnd) current = entries.at(-1);
    if (view.scrollY === 0 && view.location.hash) {
      current = entries.find(({ target }) => target === sectionTarget(main, view.location.hash)) ?? current;
    }
    for (const link of links) {
      link.classList.toggle('cm-table-of-contents__link--active', link === current.link);
      if (link === current.link) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  let updateFrame = 0;
  function schedule() {
    if (updateFrame) return;
    updateFrame = view.requestAnimationFrame(() => {
      updateFrame = 0;
      updateCurrentSection();
    });
  }

  // Vue renders its page after the browser resolves an initial fragment. Only replay that first
  // visit; clicks and history traversal retain their native fragment and focus behavior.
  const initialHash = view.location.hash;
  let fragmentObserver;
  function revealInitialFragment() {
    const target = sectionTarget(main, initialHash);
    if (!target) return false;
    target.scrollIntoView();
    schedule();
    return true;
  }
  if (initialHash && !revealInitialFragment()) {
    fragmentObserver = new MutationObserver(() => {
      if (view.location.hash !== initialHash || revealInitialFragment()) fragmentObserver.disconnect();
    });
    fragmentObserver.observe(main, { subtree: true, childList: true });
  }
  view.addEventListener('scroll', schedule, { passive: true });
  view.addEventListener('resize', schedule);
  view.addEventListener('hashchange', schedule);
  schedule();
  return () => {
    states.forEach((disconnect) => disconnect());
    fragmentObserver?.disconnect();
    view.cancelAnimationFrame(updateFrame);
    view.removeEventListener('scroll', schedule);
    view.removeEventListener('resize', schedule);
    view.removeEventListener('hashchange', schedule);
  };
}
