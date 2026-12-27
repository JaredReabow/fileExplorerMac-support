/** Enhance ordinary image and MP4 links. The files still open without JavaScript. */
(() => {
  'use strict';
  const viewer = document.querySelector('#viewer');
  if (!viewer || typeof viewer.showModal !== 'function') return;

  const links = [...document.querySelectorAll('.views a')];
  const image = document.querySelector('#screen');
  const frame = document.querySelector('#screen-link');
  const caption = document.querySelector('#description');
  const heading = viewer.querySelector('#viewer-title');
  const original = viewer.querySelector('#original');
  const photos = viewer.querySelector('#photos');
  const large = photos.querySelector('img');
  const label = photos.querySelector('p');
  const player = viewer.querySelector('#player');
  const video = player.querySelector('video');
  const captions = video.querySelector('track');
  const play = document.querySelector('[data-play]');
  const failure = viewer.querySelector('#failure');
  let active = 0;
  let position = 0;
  let request = 0;

  /** Do not interfere with the browser's open-in-new-tab and download actions. */
  function tour_follow(event) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    event.preventDefault();
    return true;
  }

  /** Only swap the visible picture when the latest requested resource is ready. */
  async function tour_select(index) {
    const id = ++request;
    const link = links[index];
    const candidate = new Image();
    candidate.sizes = image.sizes;
    // Match the initial image candidates while leaving the full-size link intact.
    const stem = link.href.slice(0, -'.webp'.length);
    candidate.srcset = [
      stem + '-small.webp 960w',
      stem + '-medium.webp 1280w',
      link.href + ' ' + (link.dataset.width || 2560) + 'w'
    ].join(', ');
    candidate.src = link.href;
    frame.setAttribute('aria-busy', 'true');
    try {
      await candidate.decode();
      if (id !== request) return;
      image.srcset = candidate.srcset;
      image.src = link.href;
      image.alt = link.dataset.alt;
      frame.href = link.href;
      frame.setAttribute('aria-label', 'Enlarge ' + link.dataset.title + ' screenshot');
      links[active].removeAttribute('aria-current');
      link.setAttribute('aria-current', 'true');
      active = index;
      caption.textContent = link.dataset.caption;
    } catch {
      if (id === request) caption.textContent = 'Couldn’t load this view. Select it again to retry.';
    } finally {
      if (id === request) frame.removeAttribute('aria-busy');
    }
  }

  function tour_failure(href) {
    failure.querySelector('a').href = href;
    failure.hidden = false;
  }

  function tour_photo(index) {
    position = (index + links.length) % links.length;
    const link = links[position];
    failure.hidden = true;
    heading.textContent = link.dataset.title;
    label.textContent = (position + 1) + ' / ' + links.length + ' · ' + link.dataset.caption;
    // Full-size files may load slowly on mobile. Announce their progress.
    photos.setAttribute('aria-busy', 'true');
    large.alt = link.dataset.alt;
    large.src = original.href = link.href;
    if (large.complete && large.naturalWidth) photos.removeAttribute('aria-busy');
  }

  function tour_open(movie) {
    player.hidden = !movie;
    photos.hidden = original.hidden = movie;
    failure.hidden = true;
    if (movie) {
      heading.textContent = 'fileExplorerMac tour';
      if (!video.hasAttribute('src') || video.error) {
        captions.src = captions.dataset.src;
        video.src = play.href;
      }
      video.currentTime = 0;
    } else {
      tour_photo(active);
    }
    viewer.showModal();
    if (movie) {
      // Browser policies can require a second click. Leave native controls available.
      video.play().catch(() => { if (video.error) tour_failure(play.href); });
    }
  }

  links.forEach((link, i) => link.addEventListener('click', e => {
    if (tour_follow(e)) tour_select(i);
  }));
  frame.addEventListener('click', e => { if (tour_follow(e)) tour_open(false); });
  play.addEventListener('click', e => { if (tour_follow(e)) tour_open(true); });
  video.addEventListener('error', () => { if (!player.hidden) tour_failure(play.href); });
  large.addEventListener('load', () => photos.removeAttribute('aria-busy'));
  large.addEventListener('error', () => {
    photos.removeAttribute('aria-busy');
    if (!photos.hidden) tour_failure(original.href);
  });
  viewer.querySelector('#previous').addEventListener('click', () => tour_photo(position - 1));
  viewer.querySelector('#next').addEventListener('click', () => tour_photo(position + 1));
  viewer.addEventListener('keydown', event => {
    if (photos.hidden || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      tour_photo(position + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  viewer.querySelector('#close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const box = viewer.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) viewer.close();
  });
  viewer.addEventListener('close', () => {
    video.pause();
    if (!photos.hidden && failure.hidden && active !== position) tour_select(position);
  });
})();
