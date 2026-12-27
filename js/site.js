const byId = id => document.getElementById(id);
for (const visual of document.querySelectorAll('[data-backdrop]')) {
  visual.style.backgroundImage = 'url("' + visual.dataset.backdrop + '")';
}
const albums = eventJournal.filter(album => album.media.length);
function shuffledHighlights(albums) {
  const reel = albums.filter(album => album.featured);
  for (let i = reel.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [reel[i], reel[j]] = [reel[j], reel[i]];
  }
  if (reel.length < 2) return reel;

  // Give each cover one opening turn before starting a fresh round.
  try {
    const key = 'isu-filmstrip-opening-history';
    const stored = JSON.parse(localStorage.getItem(key));
    let seen = Array.isArray(stored) ? stored : [];
    const coverPath = album => album.media[0].src;
    let first = reel.findIndex(album => !seen.includes(coverPath(album)));
    if (first === -1) {
      const previous = seen[seen.length - 1];
      first = reel.findIndex(album => coverPath(album) !== previous);
      seen = [];
    }
    if (first >= 0) [reel[0], reel[first]] = [reel[first], reel[0]];
    localStorage.setItem(key, JSON.stringify([...seen, coverPath(reel[0])]));
  } catch {
    // The shuffled reel also works when browser storage is unavailable.
  }
  return reel;
}
const featured = shuffledHighlights(albums);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const poster = item => item.type === 'video' ? item.poster : item.src;
const cover = item => item.thumbnail || poster(item);
const number = value => String(value).padStart(2, '0');

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function activateWhatsApp(value) {
  let url;
  try { url = new URL(value); } catch { return; }
  if (url.origin !== 'https://chat.whatsapp.com' || !/^\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) return;
  const link = byId('whatsapp-channel');
  link.href = url.href;
  link.removeAttribute('aria-disabled');
  link.querySelector('.invite-status')?.remove();
}
activateWhatsApp(document.getElementById('whatsapp-channel').dataset.inviteUrl);

const reel = document.querySelector('.film-reel');
const featuredLink = byId('featured-open');
const playButton = byId('reel-play');
let featuredIndex = 0;
let playback = null;

function stopHighlights() {
  clearInterval(playback);
  playback = null;
  playButton.setAttribute('aria-pressed', 'false');
  playButton.setAttribute('aria-label', 'Play highlights');
  playButton.querySelector('use').setAttribute('href', '#play');
  playButton.querySelector('span').textContent = 'Play';
}

function advanceFilm(photo, direction) {
  photo.getAnimations().forEach(animation => animation.cancel());
  const previous = photo.cloneNode(false);
  previous.removeAttribute('id');
  previous.className = 'frame-out';
  previous.alt = '';
  previous.setAttribute('aria-hidden', 'true');
  photo.after(previous);

  return async () => {
    try { await photo.decode(); } catch { /* The browser can still display the frame. */ }
    if (!previous.isConnected) return;
    if (reducedMotion.matches || !photo.animate) { previous.remove(); return; }

    const timing = {duration:420, easing:'cubic-bezier(.33,.02,.15,1)'};
    const travel = n => ({transform:'translate3d(' + n + '%,0,0) scale(1.015)'});
    photo.animate([travel(direction * 102), travel(0)], timing);
    const outgoing = previous.animate([travel(0), travel(-direction * 102)], timing);
    outgoing.onfinish = () => previous.remove();
    const distance = Math.max(26, Math.round(photo.clientWidth / 26) * 26);
    reel.animate([{backgroundPositionX:'0px'}, {backgroundPositionX:(-direction * distance) + 'px'}], timing);
    byId('album-caption').animate([{opacity:.45, transform:'translateY(3px)'}, {opacity:1, transform:'none'}],
      {duration:230, delay:90, fill:'backwards'});
  };
}

function showFeatured(index, announce = true, direction = 1) {
  featuredIndex = (index + featured.length) % featured.length;
  const album = featured[featuredIndex];
  const item = album.media[0];
  const photo = byId('album-image');
  featuredLink.querySelector('.frame-out')?.remove();
  const reveal = announce && !reducedMotion.matches ? advanceFilm(photo, direction) : null;
  reel.parentElement.style.setProperty('--photo-glow', item.glow || '#ad94db');
  photo.src = poster(item);
  photo.alt = item.alt;
  featuredLink.href = item.src;
  featuredLink.setAttribute('aria-label', 'Open ' + album.title);
  byId('album-caption').textContent = album.title;
  byId('album-category').textContent = albumMeta(album);
  byId('album-count').textContent = number(featuredIndex + 1) + ' / ' + number(featured.length);
  const following = featured[(featuredIndex + 1) % featured.length].media[0];
  byId('film-next').src = cover(following);
  if (reveal) reveal();
  if (announce && !playback) byId('album-status').textContent = album.title + ', ' + (featuredIndex + 1) + ' of ' + featured.length;
}

function stepFeatured(amount) {
  stopHighlights();
  showFeatured(featuredIndex + amount, true, amount);
}
if (featured.length) {
  showFeatured(0, false);
  featuredLink.addEventListener('click', event => {
    const items = featured.map(album => ({ album, item: album.media[0] }));
    openViewer(event, items, featuredIndex);
  });
}
if (featured.length > 1) {
  document.querySelector('.album-controls').hidden = false;
  byId('album-count').hidden = false;
  byId('album-prev').addEventListener('click', () => stepFeatured(-1));
  byId('album-next').addEventListener('click', () => stepFeatured(1));
  function startHighlights() {
    if (playback) return;
    playButton.setAttribute('aria-pressed', 'true');
    playButton.setAttribute('aria-label', 'Pause highlights');
    playButton.querySelector('use').setAttribute('href', '#pause');
    playButton.querySelector('span').textContent = 'Pause';
    playback = setInterval(() => showFeatured(featuredIndex + 1), 3000);
  }
  playButton.addEventListener('click', () => {
    if (playback) stopHighlights();
    else startHighlights();
  });
  if (!reducedMotion.matches && !document.hidden) startHighlights();
  swipePhotos(featuredLink, stepFeatured);
}
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stopHighlights(); }).observe(reel);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopHighlights(); });
reducedMotion.addEventListener('change', stopHighlights);

const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
reel.addEventListener('pointermove', event => {
  if (!finePointer.matches || reducedMotion.matches) return;
  const bounds = reel.getBoundingClientRect();
  reel.style.setProperty('--tilt-x', ((event.clientX - bounds.left) / bounds.width - .5) * 5 + 'deg');
  reel.style.setProperty('--tilt-y', (.5 - (event.clientY - bounds.top) / bounds.height) * 4 + 'deg');
});
reel.addEventListener('pointerleave', () => {
  reel.style.removeProperty('--tilt-x');
  reel.style.removeProperty('--tilt-y');
});

function swipePhotos(surface, step) {
  let start = null;
  let suppressClickUntil = 0;
  surface.addEventListener('touchstart', event => {
    start = event.touches.length === 1 && event.target.tagName !== 'VIDEO' ? event.touches[0] : null;
  }, { passive: true });
  surface.addEventListener('touchcancel', () => { start = null; });
  surface.addEventListener('touchend', event => {
    if (!start || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    suppressClickUntil = performance.now() + 450;
    step(dx < 0 ? 1 : -1);
  }, { passive: true });
  surface.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

const tools = document.querySelector('.journal-tools');
const filters = document.querySelector('.filters');
const yearFilter = byId('year-filter');
const semesterFilter = byId('semester-filter');
const grid = byId('journal-grid');
const viewer = byId('viewer');
let category = '';
let visibleMedia = [];
let viewerIndex = 0;
let viewerItems = [];

function albumMeta(album) {
  return [album.category, [album.semester, album.year].filter(Boolean).join(' ')].filter(Boolean).join(' / ');
}

function fitArchivePhoto(image) {
  image.addEventListener('load', () => {
    // Small originals keep their native size. Only the backdrop fills the frame.
    if (image.naturalWidth >= 480 && image.naturalHeight >= 480) return;
    image.style.setProperty('--photo-width', image.naturalWidth + 'px');
    image.style.setProperty('--photo-height', image.naturalHeight + 'px');
    image.parentElement.style.setProperty('--photo-backdrop', 'url("' + image.src + '")');
    image.classList.add('small-photo');
  }, {once:true});
}

function cardFor(album, startIndex) {
  const first = album.media[0];
  const card = element('a', 'entry');
  card.href = first.src;
  card.setAttribute('aria-label', 'Open ' + album.title);
  card.addEventListener('click', event => openViewer(event, visibleMedia, startIndex));

  const frame = element('div', 'entry-image');
  const img = element('img');
  fitArchivePhoto(img);
  img.src = cover(first);
  img.alt = first.alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  frame.append(img, element('span', 'entry-open', '↗'));
  if (album.media.length > 1 || album.media.some(item => item.type === 'video')) {
    const hasVideo = album.media.some(item => item.type === 'video');
    const label = album.media.length === 1 ? 'Video' : album.media.length + ' items' + (hasVideo ? ' · includes video' : '');
    frame.append(element('span', 'media-badge', label));
  }
  const info = element('div', 'entry-info');
  info.append(element('p', 'entry-meta micro', albumMeta(album)), element('h3', '', album.title));
  card.append(frame, info);
  return card;
}

const pageSize = 12;
let matchingAlbums = [];
let shown = 0;

function appendPage(moveFocus = false) {
  const next = matchingAlbums.slice(shown, shown + pageSize);
  const fragment = document.createDocumentFragment();
  const firstNewIndex = shown;
  for (const album of next) {
    const card = cardFor(album, visibleMedia.length);
    if (moveFocus) card.classList.add('is-new');
    fragment.append(card);
    for (const item of album.media) visibleMedia.push({ album, item });
  }
  grid.append(fragment);
  shown += next.length;
  document.querySelector('.more-albums').hidden = shown >= matchingAlbums.length;
  if (window.ScrollTrigger) ScrollTrigger.refresh();
  byId('filter-status').textContent = shown + ' of ' + matchingAlbums.length + ' albums · ' + matchingAlbums.reduce((sum, album) => sum + album.media.length, 0) + ' photos in this selection';
  if (moveFocus && next.length) grid.children[firstNewIndex].focus();
}

function renderJournal() {
  // Measure before changing the grid, including any in-progress motion.
  const positions = new Map();
  if (!reducedMotion.matches && grid.animate) {
    for (const card of grid.children) positions.set(card.href, card.getBoundingClientRect());
  }
  matchingAlbums = albums.filter(album =>
    (!category || category === album.category) && (!yearFilter.value || yearFilter.value === String(album.year)) &&
    (!semesterFilter.value || semesterFilter.value === album.semester)
  );
  grid.replaceChildren();
  visibleMedia = [];
  shown = 0;
  appendPage();
  if (positions.size) {
    const cards = [...grid.children];
    const bounds = cards.map(card => card.getBoundingClientRect());
    cards.forEach((card, index) => {
      const box = bounds[index];
      if (box.bottom < 0 || box.top > innerHeight + 240) return;
      const old = positions.get(card.href);
      const x = old ? old.left - box.left : 0;
      const y = old ? old.top - box.top : 16;
      if (old && !x && !y) return;
      card.animate([
        {transform:'translate3d(' + x + 'px,' + y + 'px,0)', opacity:old ? 1 : 0},
        {transform:'none', opacity:1}
      ], {duration:old ? 390 : 300, easing:'cubic-bezier(.22,.8,.25,1)'});
    });
  }
  document.querySelector('.empty-state').hidden = matchingAlbums.length > 0;
  for (const button of filters.children) button.setAttribute('aria-pressed', String(button.value === category));
}

byId('load-more').addEventListener('click', () => appendPage(true));

let sourcePhoto = null;
let photoTransition = null;
let fallbackMotion = null;
let closingViewer = false;

// Transfer one shared image between the thumbnail and the native modal.
function movePhoto(from, update, destination, closing) {
  photoTransition?.skipTransition();
  fallbackMotion?.cancel();
  if (!from || reducedMotion.matches) { update(); return; }

  if (document.startViewTransition) {
    const root = document.documentElement;
    let next;
    from.style.viewTransitionName = 'isu-photo';
    root.classList.add('photo-transition');
    const transition = document.startViewTransition(() => {
      from.style.removeProperty('view-transition-name');
      update();
      next = destination();
      if (next) next.style.viewTransitionName = 'isu-photo';
    });
    photoTransition = transition;
    transition.finished.finally(() => {
      if (photoTransition !== transition) return;
      from.style.removeProperty('view-transition-name');
      next?.style.removeProperty('view-transition-name');
      root.classList.remove('photo-transition');
      photoTransition = null;
    });
    return;
  }

  // Older browsers can animate the modal using compositor transforms.
  const thumb = sourcePhoto?.getBoundingClientRect();
  if (!closing) update();
  if (!thumb || !viewer.animate) { if (closing) update(); return; }
  const box = viewer.getBoundingClientRect();
  const x = thumb.left + thumb.width / 2 - box.left - box.width / 2;
  const y = thumb.top + thumb.height / 2 - box.top - box.height / 2;
  const scale = Math.min(1, thumb.width / box.width, thumb.height / box.height);
  const small = {transform:'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')', opacity:.25};
  const large = {transform:'none', opacity:1};
  fallbackMotion = viewer.animate(closing ? [large,small] : [small,large],
    {duration:closing ? 240 : 350, easing:'cubic-bezier(.22,.8,.25,1)'});
  if (closing) fallbackMotion.onfinish = update;
}

function closeViewer() {
  if (!viewer.open || closingViewer) return;
  closingViewer = true;
  movePhoto(byId('viewer-media').querySelector('img'), () => viewer.close(),
    () => sourcePhoto, true);
}

function openViewer(event, items, index) {
  if (typeof viewer.showModal !== 'function' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  stopHighlights();
  viewerItems = items;
  sourcePhoto = event.currentTarget.querySelector('img');
  closingViewer = false;
  movePhoto(sourcePhoto, () => {
    showMedia(index);
    viewer.showModal();
  }, () => byId('viewer-media').querySelector('img'), false);
}


for (const name of ['', 'Seasonal', 'Outdoors', 'Campus-Student life', 'International Nights', 'Celebrations']) {
  const button = element('button', 'filter-chip', name || 'All moments');
  button.type = 'button';
  button.value = name;
  button.addEventListener('click', () => { category = name; renderJournal(); });
  filters.append(button);
}
const years = [...new Set(albums.map(album => album.year).filter(Boolean))].sort((a, b) => b - a);
yearFilter.add(new Option('All years', ''));
for (const year of years) yearFilter.add(new Option(String(year), String(year)));
yearFilter.addEventListener('change', renderJournal);
semesterFilter.addEventListener('change', renderJournal);
byId('clear-archive').addEventListener('click', () => {
  category = '';
  yearFilter.value = semesterFilter.value = '';
  renderJournal();
  filters.firstElementChild.focus();
});
yearFilter.parentElement.hidden = !years.length;
tools.hidden = !albums.length;
renderJournal();

function clearMedia() {
  const player = byId('viewer-media').querySelector('video');
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  byId('viewer-media').replaceChildren();
}

function showMedia(index) {
  viewerIndex = (index + viewerItems.length) % viewerItems.length;
  const { album, item } = viewerItems[viewerIndex];
  clearMedia();
  let media;
  if (item.type === 'video') {
    media = element('video');
    media.controls = true;
    media.playsInline = true;
    media.preload = 'metadata';
    media.poster = item.poster;
    media.setAttribute('aria-label', item.caption || album.title);
    if (item.captions) {
      const track = element('track');
      track.kind = 'captions';
      track.src = item.captions;
      track.srclang = item.language || 'en';
      track.label = item.languageLabel || 'English';
      media.append(track);
    }
  } else {
    media = element('img');
    media.alt = item.alt;
    fitArchivePhoto(media);
  }
  media.src = item.src;
  byId('viewer-media').append(media);
  byId('viewer-meta').textContent = albumMeta(album);
  byId('viewer-title').textContent = album.title;
  byId('viewer-notes').textContent = album.description;
  byId('viewer-caption').textContent = item.caption || '';
  byId('viewer-count').textContent = number(viewerIndex + 1) + ' / ' + number(viewerItems.length);
  byId('viewer-prev').hidden = byId('viewer-next').hidden = viewerItems.length < 2;
  byId('viewer-status').textContent = album.title + '. Item ' + (viewerIndex + 1) + ' of ' + viewerItems.length + '.';
}

swipePhotos(byId('viewer-media'), amount => showMedia(viewerIndex + amount));
byId('viewer-close').addEventListener('click', closeViewer);
byId('viewer-prev').addEventListener('click', () => showMedia(viewerIndex - 1));
byId('viewer-next').addEventListener('click', () => showMedia(viewerIndex + 1));
viewer.addEventListener('cancel', event => { event.preventDefault(); closeViewer(); });
viewer.addEventListener('close', () => { if (!viewer.open) clearMedia(); });
viewer.addEventListener('click', event => {
  if (event.target !== viewer) return;
  const bounds = viewer.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeViewer();
});
viewer.addEventListener('keydown', event => {
  if (event.target.tagName === 'VIDEO') return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showMedia(viewerIndex + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});

const menu = document.querySelector('.menu-toggle');
const navigation = byId('navigation');
const mobileNav = matchMedia('(max-width: 720px)');
menu.hidden = false;
function closeMenu() { menu.setAttribute('aria-expanded', 'false'); }
menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') === 'false')));
navigation.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || !mobileNav.matches) return;
  closeMenu();
  const target = document.querySelector(link.hash);
  target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
});
document.addEventListener('click', event => {
  if (!event.target.closest('.header-inner') || event.target.closest('.header-join, .brand')) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); }
});
mobileNav.addEventListener('change', closeMenu);


const navLinks = [...document.querySelectorAll('.main-nav a, .header-join')];
const sections = [...document.querySelectorAll('main > section')];
let scheduled = false;
function updateNavigation() {
  const remaining = document.documentElement.scrollHeight - window.innerHeight;
  const progress = remaining > 0 ? Math.min(1, Math.max(0, window.scrollY / remaining)) : 0;
  document.documentElement.style.setProperty('--read', progress);
  const line = window.innerHeight * 0.35;
  const section = sections.filter(item => item.getBoundingClientRect().top <= line).pop() || sections[0];
  for (const link of navLinks) {
    if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  scheduled = false;
}
function scheduleNavigation() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(updateNavigation);
}
window.addEventListener('scroll', scheduleNavigation, { passive: true });
window.addEventListener('resize', scheduleNavigation);
updateNavigation();


const header = document.querySelector('.site-header');
function reflectHeader() { header.classList.toggle('is-scrolled', scrollY > 32); }
window.addEventListener('scroll', reflectHeader, {passive:true});
reflectHeader();

const joinButton = document.querySelector('.header-join');
joinButton.addEventListener('pointermove', event => {
  if (reducedMotion.matches || !finePointer.matches) return;
  const box = joinButton.getBoundingClientRect();
  joinButton.style.setProperty('--mx', ((event.clientX - box.left) / box.width - .5) * 9 + 'px');
  joinButton.style.setProperty('--my', ((event.clientY - box.top) / box.height - .5) * 7 + 'px');
});
joinButton.addEventListener('pointerleave', () => {
  joinButton.style.removeProperty('--mx');
  joinButton.style.removeProperty('--my');
});

for (const card of document.querySelectorAll('.feature-card, .glass-panel')) {
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  card.addEventListener('pointermove', event => {
    if (!finePointer.matches || reducedMotion.matches) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      const box = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', pointerX - box.left + 'px');
      card.style.setProperty('--spot-y', pointerY - box.top + 'px');
      frame = 0;
    });
  }, {passive:true});
  card.addEventListener('pointerleave', () => {
    cancelAnimationFrame(frame);
    frame = 0;
  });
}

// Keep the final values in the HTML for screen readers, reduced motion and no-JS visitors.
function watchCounts() {
  const numbers = Array.from(document.querySelectorAll('[data-count]'));
  const frames = new Map();
  let observer;

  function finish(output) {
    cancelAnimationFrame(frames.get(output));
    frames.delete(output);
    output.textContent = output.dataset.count;
  }

  function countUp(output) {
    const target = Number(output.dataset.count);
    const start = performance.now();
    const duration = 2100;
    output.textContent = '0';
    function draw(now) {
      const progress = Math.min(1, (now - start) / duration);
      const value = Math.floor(target * (1 - (1 - progress) ** 1.45));
      if (progress < 1) {
        output.textContent = String(value);
        frames.set(output, requestAnimationFrame(draw));
      } else {
        finish(output);
      }
    }
    frames.set(output, requestAnimationFrame(draw));
  }

  function configure() {
    observer?.disconnect();
    numbers.forEach(finish);
    if (reducedMotion.matches || !('IntersectionObserver' in window)) return;
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const output = entry.target;
        if (!entry.isIntersecting) {
          finish(output);
          delete output.dataset.played;
        } else if (entry.intersectionRatio >= .8 && !output.dataset.played) {
          output.dataset.played = 'true';
          countUp(output);
        }
      }
    }, {threshold:[0, .8]});
    numbers.forEach(output => {
      delete output.dataset.played;
      observer.observe(output);
    });
  }

  reducedMotion.addEventListener('change', configure);
  configure();
}
watchCounts();

for (const button of document.querySelectorAll('[data-copy-email]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const address = button.querySelector('.address');
    const feedback = byId(button.getAttribute('aria-describedby'));
    let copied = false;
    try {
      await navigator.clipboard.writeText(address.textContent);
      copied = true;
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(address);
      selection.removeAllRanges();
      selection.addRange(range);
      try { copied = document.execCommand('copy'); } catch { /* Keep the address selected. */ }
      if (copied) selection.removeAllRanges();
    }
    feedback.textContent = copied ? 'Email address copied.' : 'Address selected. Use your device’s Copy command.';
  });
}


function startScrollEffects() {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const mediaQuery = gsap.matchMedia();
  mediaQuery.add('(prefers-reduced-motion: no-preference)', () => {
    for (const card of document.querySelectorAll('.feature-card')) {
      gsap.from(card, {y:30, opacity:0, duration:.7, delay:card.matches(':nth-child(even)') ? .06 : 0, ease:'power3.out', clearProps:'opacity,transform',
        scrollTrigger:{trigger:card, start:'top 97%', once:true}
      });
    }

  });
  document.querySelectorAll('.feature-card details').forEach(d => d.addEventListener('toggle', () => ScrollTrigger.refresh()));
  if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startScrollEffects, {once:true});
else startScrollEffects();
