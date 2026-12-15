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
  const selected = nav.querySelector('[aria-current="page"]');
  if (nav.hasAttribute('data-showcase-static-catalog')) {
    // Server markup exposes every destination if the enhancement fails to start. Once connected,
    // let NavMenu close each inactive branch so its own classes and ARIA stay in sync.
    // The synthetic startup clicks belong to the catalog. Document-level outside-click handlers
    // must only see real interaction with the surrounding examples.
    const containClick = (event) => event.stopPropagation();
    nav.addEventListener('click', containClick);
    try {
      for (const branch of nav.querySelectorAll('[data-cm-nav-menu-branch][aria-expanded="true"]')) {
        if (!branch.parentElement.contains(selected)) branch.click();
      }
    } finally {
      nav.removeEventListener('click', containClick);
    }
  }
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
        // Keep the main element attached so responsive layout changes preserve its live previews.
        if (media.matches) {
          if (content.nextElementSibling !== aside) content.after(aside);
        } else if (aside.nextElementSibling !== content) {
          content.before(aside);
        }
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

  let pendingHash;
  let explicitSection;

  function atFragmentLanding({ target, scrollY }, scrollHeight) {
    if (!target) return false;
    if (Math.abs(view.scrollY - scrollY) <= 1) return true;
    // The document end can shift as fonts and content settle after the native fragment scroll.
    const margin = Number.parseFloat(view.getComputedStyle(target).scrollMarginBlockStart) || 0;
    const destination = view.scrollY + target.getBoundingClientRect().top - margin;
    const clamped = Math.max(0, Math.min(scrollHeight - view.innerHeight, destination));
    return Math.abs(view.scrollY - clamped) <= 1;
  }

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
    const atDocumentEnd = view.scrollY > 0 && Math.ceil(view.scrollY + view.innerHeight) >= root.scrollHeight - 1;
    if (atDocumentEnd) current = entries.at(-1);
    if (pendingHash !== undefined) {
      explicitSection = { target: sectionTarget(main, pendingHash), scrollY: view.scrollY };
      pendingHash = undefined;
    } else if (explicitSection && !atFragmentLanding(explicitSection, root.scrollHeight)) {
      explicitSection = undefined;
    }
    if (explicitSection) current = entries.find(({ target }) => target === explicitSection.target) ?? current;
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

  function captureHash() {
    pendingHash = view.location.hash;
    schedule();
  }

  function captureSectionLink(event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    const link = event.target.closest('.cm-table-of-contents__link');
    if (!link || !sections.contains(link)) return;
    // Following the same fragment can scroll the page without dispatching a new hashchange.
    pendingHash = link.hash;
    schedule();
  }

  // Vue renders its page after the browser resolves an initial fragment. Only replay that first
  // visit; clicks and history traversal retain their native fragment and focus behavior.
  const initialHash = view.location.hash;
  let fragmentObserver;
  function revealInitialFragment() {
    const target = sectionTarget(main, initialHash);
    if (!target) return false;
    target.scrollIntoView();
    captureHash();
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
  view.addEventListener('hashchange', captureHash);
  sections.addEventListener('click', captureSectionLink);
  schedule();
  return () => {
    states.forEach((disconnect) => disconnect());
    fragmentObserver?.disconnect();
    view.cancelAnimationFrame(updateFrame);
    view.removeEventListener('scroll', schedule);
    view.removeEventListener('resize', schedule);
    view.removeEventListener('hashchange', captureHash);
    sections.removeEventListener('click', captureSectionLink);
  };
}
