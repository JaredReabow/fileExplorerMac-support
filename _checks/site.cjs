/** Run with a local static server or the public Pages URL. No account or writes required. */
'use strict';
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:8080/');
const movie = 'media/fileexplorermac-tour.mp4';
const views = ['prints', 'details', 'filter', 'project'];
const absolute = file => new URL(file, base).href;

/** Verify all public media independently, including images not selected by this viewport. */
async function site_assets(page) {
  const files = [...views.flatMap(v => ['media/' + v + '.webp', 'media/' + v + '-small.webp', 'media/' + v + '-medium.webp']),
    'media/prints.jpg', 'assets/app-icon.png'];
  const sizes = await page.evaluate(async urls => {
    // Decode one full-resolution image at a time, just as the gallery does.
    const sizes = [];
    for (const url of urls) {
      const img = new Image();
      img.src = url;
      try { await img.decode(); } catch { throw new Error('Cannot decode ' + url); }
      sizes.push([img.naturalWidth, img.naturalHeight]);
    }
    return sizes;
  }, files.map(absolute));
  const icon = sizes.pop();
  assert.deepEqual(sizes, [...views.flatMap(() => [
    [2560,1600], [960,600], [1280,800]
  ]), [1440,900]]);
  assert.ok(icon[0] > 0 && icon[0] === icon[1]);
}

/** Check responsive layout and accessibility with the page and each dialog open. */
async function site_layout(page, widths) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    const overflow = await page.evaluate(() => {
      const body = document.querySelector('dialog[open]') || document.documentElement;
      return body.scrollWidth - body.clientWidth;
    });
    assert.ok(overflow <= 1, width + 'px layout overflowed by ' + overflow);
  }
  if (process.env.CHECK_AXE) {
    if (!await page.evaluate(() => Boolean(window.axe))) {
      await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    }
    const violations = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    })).violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]));
    assert.deepEqual(violations, []);
  }
}

/** Use fresh contexts so a previously enlarged image cannot mask an oversized request. */
async function site_resolutions(browser) {
  for (const [width, scale, suffix] of [[390, 2, '-small'], [1440, 1, '-medium'], [1440, 2, '']]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 }, deviceScaleFactor: scale, reducedMotion: 'reduce'
    });
    try {
      const images = [];
      page.on('request', r => { if (r.url().endsWith('.webp')) images.push(r.url()); });
      await page.goto(base.href);
      for (const [i, name] of views.entries()) {
        if (i) await page.locator('.views a').nth(i).click();
        await page.waitForFunction(() => !document.querySelector('#screen-link').hasAttribute('aria-busy'));
        const image = await page.locator('#screen').evaluate(async img => {
          await img.decode();
          return img.currentSrc;
        });
        assert.equal(image, absolute('media/' + name + suffix + '.webp'));
        assert.equal(await page.locator('#screen-link').evaluate(a => a.href), absolute('media/' + name + '.webp'));
      }
      assert.deepEqual([...new Set(images)], views.map(name => absolute('media/' + name + suffix + '.webp')));
    } finally {
      await page.close();
    }
  }
}

async function site_gallery(page) {
  const links = page.locator('.views a');
  assert.equal(await links.count(), views.length);
  for (const [index, name] of views.entries()) {
    await links.nth(index).click();
    await page.waitForFunction(url =>
      document.querySelector('#screen-link').href === url &&
      !document.querySelector('#screen-link').hasAttribute('aria-busy'), absolute('media/' + name + '.webp'));
    assert.equal(await links.nth(index).getAttribute('aria-current'), 'true');
    assert.equal(await page.locator('#screen').getAttribute('alt'), await links.nth(index).getAttribute('data-alt'));
    assert.equal(await page.locator('#description').innerText(), await links.nth(index).getAttribute('data-caption'));
  }
  await page.locator('#screen-link').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#viewer[open] #photos img');
  await site_layout(page, [[320,568],[844,390],[1440,900]]);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('#viewer-title').textContent === 'Icons');
  await page.locator('#previous').click();
  assert.equal(await page.locator('#viewer-title').textContent(), 'Documents');
  await page.locator('#next').click();
  assert.equal(await page.locator('#original').getAttribute('href').then(h => new URL(h, base).href), absolute('media/prints.webp'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#viewer', { state: 'hidden' });
  assert.ok(await page.locator('#screen-link').evaluate(e => e === document.activeElement));
  await page.waitForSelector('.views a:first-child[aria-current]');
}

async function site_movie(page) {
  await page.locator('[data-play]').click();
  await page.waitForSelector('#viewer[open] video');
  await page.waitForFunction(() => {
    const v = document.querySelector('video');
    return v.error || v.currentTime > 0.1;
  });
  const video = page.locator('video');
  const info = await video.evaluate(v => {
    v.pause();
    if (v.error) return [v.error.code, v.error.message];
    v.textTracks[0].mode = 'showing';
    v.currentTime = 12.5;
    return [v.videoWidth, v.videoHeight, v.duration];
  });
  assert.deepEqual(info, [1920,1200,18]);
  await page.waitForFunction(() => {
    const v = document.querySelector('video');
    return !v.seeking && v.readyState >= 2 && v.textTracks[0].activeCues?.[0]?.text.includes('Glass Bay');
  });
  const cues = await video.evaluate(v => Array.from(v.textTracks[0].cues, c => [c.startTime, c.endTime]));
  assert.equal(cues.length, 7);
  assert.equal(cues.at(-1)[1], info[2]);
  cues.forEach(([start,end], i) => assert.ok(start === (i ? cues[i-1][1] : 0) && end > start));
  await site_layout(page, [[390,844],[844,390],[1366,768]]);
  await page.locator('#close').click();
  await page.waitForSelector('#viewer', { state: 'hidden' });
  await page.locator('[data-play]').click();
  await page.waitForFunction(() => {
    const v = document.querySelector('video');
    return !v.paused && v.currentTime < 4;
  });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#viewer').open && document.querySelector('video').paused);
}

/** Simulate delivery failures within this browser context only. */
async function site_fallbacks(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const blockedWebp = /\/media\/details(-(small|medium))?\.webp$/;
  await page.route(blockedWebp, r => r.abort());
  await page.route(/\/media\/fileexplorermac-tour\.mp4$/, r => r.abort());
  await page.goto(base.href);
  await page.locator('[data-title="Details"]').click();
  await page.waitForSelector('#description:text("retry")');
  assert.equal(await page.locator('#screen-link').getAttribute('href'), 'media/prints.webp');
  await page.locator('#screen-link').click();
  await page.waitForSelector('#viewer[open] #photos img');
  await page.locator('#next').click();
  await page.waitForFunction(() => document.querySelector('#viewer-title').textContent === 'Details' &&
    !document.querySelector('#photos').hasAttribute('aria-busy'));
  assert.equal(await page.locator('#failure').isVisible(), true);
  assert.equal(await page.locator('#failure a').evaluate(a => a.href), absolute('media/details.webp'));
  await page.unroute(blockedWebp);
  await page.locator('#next').click();
  await page.waitForFunction(() => document.querySelector('#viewer-title').textContent === 'Search');
  await page.locator('#previous').click();
  await page.waitForFunction(() => document.querySelector('#viewer-title').textContent === 'Details' &&
    !document.querySelector('#photos').hasAttribute('aria-busy') &&
    document.querySelector('#photos img').complete && document.querySelector('#photos img').naturalWidth > 0);
  assert.equal(await page.locator('#original').evaluate(a => a.href), absolute('media/details.webp'));
  assert.equal(await page.locator('#failure').isHidden(), true);
  await page.locator('#close').click();
  await page.waitForFunction(() => document.querySelector('#screen-link').href === new URL('media/details.webp', location.href).href &&
    !document.querySelector('#screen-link').hasAttribute('aria-busy'));
  assert.equal(await page.locator('[data-title="Details"]').getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('#description').innerText(), await page.locator('[data-title="Details"]').getAttribute('data-caption'));
  await page.locator('[data-play]').click();
  await page.waitForSelector('#failure');
  assert.equal(await page.locator('#failure a').evaluate(a => a.href), absolute(movie));
  await page.unroute(/\/media\/fileexplorermac-tour\.mp4$/);
  await page.locator('#close').click();
  await page.waitForSelector('#viewer', { state: 'hidden' });
  await page.locator('[data-play]').click();
  await page.waitForFunction(() => {
    const video = document.querySelector('#player video');
    return !video.paused && video.readyState >= 2 && video.currentTime > 0;
  });
  assert.equal(await page.locator('#failure').isHidden(), true);
  assert.equal(await page.locator('#player video').evaluate(video => video.currentSrc), absolute(movie));
  await page.locator('#close').click();
  await page.waitForFunction(() => !document.querySelector('#viewer').open &&
    document.querySelector('#player video').paused);
  await page.close();
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(base.href);
  assert.equal(await plain.locator('[data-play]').getAttribute('href'), movie);
  assert.deepEqual(await plain.locator('.views a').evaluateAll(links => links.map(a => a.href)),
    views.map(v => absolute('media/' + v + '.webp')));
  await plain.close();
}

/** Check the Direct guide and each disclosure with the keyboard, including narrow screens. */
async function site_guide(page) {
  const guide = page.locator('#getting-started');
  assert.equal(await guide.getByRole('heading', { level: 2 }).isVisible(), true);
  assert.match(await guide.locator('.kicker').textContent(), /macOS.*Direct edition/);
  assert.match(await guide.innerText(), /Set up your shortcuts.*Mac App Store edition is coming later/);
  assert.equal(await guide.locator('a, button').count(), 0, 'Guide has no sales or download actions');
  const tips = guide.locator('details');
  const topics = [
    ['Help → Show Setup Guide', 'three-step', 'optional permissions'],
    ['Reset Approval', 'clears the existing approval'],
    ['Help → Mac Checkup', 'thermal state', 'Low Power Mode', 'estimated free space', 'local storage', 'temporary 4 KB file', 'generated data',
      'Preview the summary', 'Copy Support Summary', 'free space estimate stays out of the summary', 'Nothing is sent automatically'],
    ['off by default', 'Settings → Launch & Finder → Finder Handoff', 'Control–Option–Command–E',
      'Finder’s current folder', 'local folder', 'new standard Finder window gains focus', 'Finder stays available']
  ];
  assert.equal(await tips.count(), topics.length);
  for (const [index, phrases] of topics.entries()) {
    const tip = tips.nth(index);
    assert.equal(await tip.evaluate(el => el.open), index === 0);
    await tip.locator('summary').focus();
    if (index === 0) {
      await page.keyboard.press('Enter');
      assert.equal(await tip.evaluate(el => el.open), false, 'Guide tip did not close from the keyboard');
    }
    await page.keyboard.press('Enter');
    assert.equal(await tip.evaluate(el => el.open), true, 'Guide tip did not open from the keyboard');
    const text = await tip.textContent();
    for (const phrase of phrases) assert.ok(text.includes(phrase), 'Missing guide detail: ' + phrase);
  }
  await site_layout(page, [[320,568],[840,1024],[841,1024],[1440,960]]);
}

async function site_test(engine, options) {
  const browser = await engine.launch(options);
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [], requests = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push([r.status(), r.url()]); });
    page.on('request', r => requests.push(r.url()));
    page.on('requestfailed', r => console.warn('Request interrupted', r.url(), r.failure().errorText));
    assert.equal((await page.goto(base.href)).status(), 200);
    await page.locator('#screen').evaluate(img => img.decode());
    assert.ok(!requests.some(u => /\.(mp4|vtt)$/.test(u)), 'Video was fetched before playback');
    assert.deepEqual(requests.filter(u => /^https?:/.test(u) && !u.startsWith(base.href)), []);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
    await site_layout(page, [[320,568],[375,667],[390,844],[740,720],[768,1024],[1280,720],[1440,960]]);

    await site_guide(page);
    const direct = page.locator('#direct');
    assert.equal(await direct.locator('.kicker').textContent(), 'fileExplorerMac Direct');
    assert.equal(await direct.locator('a').count(), 1);
    assert.equal(await direct.locator('.direct-status').textContent(), 'Licences coming soon');
    assert.equal(await direct.locator('.direct-status').evaluate(el => el.matches('a, button, [role=button]') || el.tabIndex >= 0), false);
    assert.equal(await page.locator('a[href*="licenses.reabow.co"]').count(), 0);
    assert.equal(await direct.getByRole('link', { name: 'Download Direct', exact: true }).getAttribute('href'),
      'https://github.com/JaredReabow/fileExplorerMac-support/releases/download/direct-1.0.3-220/fileExplorerMac-Direct-1.0.3-220.dmg');
    const directText = await direct.innerText();
    for (const phrase of ['not yet available to purchase', 'planned offer', 'A$5/year', 'one Mac', 'automatic annual renewal',
      'confirmed at checkout when sales open',
      'macOS 26+', 'Intel and Apple silicon']) {
      assert.ok(directText.includes(phrase), 'Missing Direct offer detail: ' + phrase);
    }
    assert.match(await page.locator('#apple-pricing').innerText(), /Coming to the Mac App Store/);
    assert.equal(await page.locator('#pricing > section:first-child').getAttribute('id'), 'direct');
    assert.equal(await page.getByRole('link', { name: 'Get Direct', exact: true }).getAttribute('href'), '#direct');
    assert.equal(await direct.locator('.key-art span').count(), 4);
    const about = direct.locator('summary');
    await about.focus();
    await page.keyboard.press('Enter');
    assert.ok(await direct.locator('details').evaluate(el => el.open));
    assert.match(await direct.innerText(), /Open & Save assistant/);
    await page.keyboard.press('Enter');
    assert.ok(!await direct.locator('details').evaluate(el => el.open));
    for (const [width, height, sideBySide] of [[390,844,false],[840,1024,false],[1440,960,true]]) {
      await page.setViewportSize({ width, height });
      const [copy, art] = await direct.locator(':scope > div').evaluateAll(elements => elements.map(element => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom };
      }));
      if (sideBySide) assert.ok(art.left >= copy.right - 1, width + 'px Direct columns overlap');
      else assert.ok(art.top >= copy.bottom - 1, width + 'px Direct art overlaps the copy');
    }
    await site_assets(page);
    for (const id of ['screenshots','features','pricing','getting-started','support']) {
      await page.locator('nav a[href="#' + id + '"]').click();
      assert.equal(new URL(page.url()).hash, '#' + id);
      assert.ok(await page.locator('#' + id).evaluate(e => e.getBoundingClientRect().top >= document.querySelector('header').offsetHeight - 1));
    }
    const support = page.locator('#support');
    assert.equal(await support.locator('summary').filter({ hasText: /^How do I manage my Mac App Store subscription\?$/ }).count(), 1);
    for (const summary of await support.locator('summary').all()) {
      await summary.click();
      assert.ok(await summary.evaluate(s => s.parentElement.open));
    }
    const supportText = await support.innerText();
    for (const phrase of ['Open the downloaded disk image and move fileExplorerMac Direct to Applications',
      'complete licence key', 'including the prefix and hyphens', 'Activate This Mac',
      'Key not recognised', 'This licence is already in use', 'Activation on this Mac is on hold',
      'Get help with activation', 'contact support to ask how to share the support code privately',
      'Finish Activation', 'Never post your licence key, activation ID or support code in public issues',
      'Settings → Direct Licence → Deactivate This Mac', 'to free this Mac’s Direct licence',
      'Deactivation does not cancel a Direct subscription', 'Apple subscriptions are managed separately in your Apple Account']) {
      assert.ok(supportText.includes(phrase), 'Missing Direct support detail: ' + phrase);
    }
    assert.ok(!supportText.includes('Recover Activation'), 'Interrupted activation must direct users to support');
    console.log(engine.name(), 'layout, assets and support passed');
    await site_gallery(page);
    console.log(engine.name(), 'gallery passed');
    await site_movie(page);
    console.log(engine.name(), 'playback, captions and seeking passed');
    const requestsBeforePrivacy = requests.length;
    await page.locator('footer a[href="privacy.html"]').click();
    await page.waitForURL(absolute('privacy.html'));
    for (const heading of ['Files and folders', 'Mac App Store subscriptions',
      'Optional sharing on this Mac', 'Direct purchases', 'Direct licence keys', 'Website and support', 'Contact']) {
      assert.equal(await page.getByRole('heading', { name: heading, exact: true }).isVisible(), true,
        'Missing privacy heading: ' + heading);
    }
    const privacyText = await page.locator('#main').innerText();
    for (const phrase of ['Restore Purchases', 'Stop Using Mac App Store Subscription',
      'Stripe Checkout', 'Deactivate This Mac', 'installation ID']) {
      assert.ok(privacyText.includes(phrase), 'Missing privacy disclosure: ' + phrase);
    }
    for (const url of ['https://www.apple.com/legal/privacy/data/en/app-store/', 'https://stripe.com/privacy',
      'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages']) {
      assert.equal(await page.locator('a[href="' + url + '"]').count(), 1, 'Missing or duplicate link: ' + url);
    }
    await site_layout(page, [[320,568],[1440,960]]);
    assert.deepEqual(requests.slice(requestsBeforePrivacy)
      .filter(u => /^https?:/.test(u) && !u.startsWith(base.href)), [],
      'Privacy page requested a third-party resource');
    await page.locator('nav a[href="./#support"]').click();
    await page.waitForURL(absolute('#support'));
    assert.deepEqual(errors, []);
    await page.close();
    await site_resolutions(browser);
    console.log(engine.name(), 'responsive media requests passed');
    await site_fallbacks(browser);
    console.log(engine.name(), 'privacy and fallbacks passed');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const [engine, options] of [[chromium,{channel:'chrome'}],[webkit,{}]]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    try { await site_test(engine, options); }
    catch (error) { console.error(engine.name(), error); process.exitCode = 1; }
  }
})();
