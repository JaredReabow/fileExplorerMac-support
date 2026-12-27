# fileExplorerMac for macOS

[Explore fileExplorerMac](https://jaredreabow.github.io/fileExplorerMac-support/) · [Watch the tour](https://jaredreabow.github.io/fileExplorerMac-support/media/fileexplorermac-tour.mp4) · [Get support](https://github.com/JaredReabow/fileExplorerMac-support/issues) · [Privacy policy](https://jaredreabow.github.io/fileExplorerMac-support/privacy.html)

This repository contains the Mac product, support and privacy pages. GitHub Pages serves the root of `main`. Keep both `index.html` and `privacy.html` available at their current addresses. The pages use system fonts and local media, with no analytics or external scripts.

The 18-second silent tour and four views use a development build from version 1.0.1 build 201 source on an M2 MacBook Air. The capture uses sample project files and original artwork. The video shortens pauses and adds focus highlights. Each gallery view comes from a separate 2,560 × 1,600 window capture. The Icons view shows the light appearance. Details, Search and Documents show the dark appearance. Visitors can turn on English captions, open full-resolution images and follow the media links with JavaScript disabled.

## Check the site

Use Node.js with Playwright, Google Chrome and Playwright WebKit installed. For a local check, serve the repository root with a static server that supports HTTP byte ranges, then pass the root URL with a trailing slash. The second command checks the deployed site.

```sh
node _checks/site.cjs http://127.0.0.1:8080/
node _checks/site.cjs https://jaredreabow.github.io/fileExplorerMac-support/
```

Set `CHECK_AXE=1` with `axe-core` installed to run automated accessibility checks as well. The checks run in isolated browser contexts. They never post a support request or change a subscription.

Each run verifies the responsive layouts, image requests at three screen densities, screenshots and their descriptions, keyboard controls, full-size links, video playback, seeking, timed captions, support answers, privacy navigation and media fallbacks. Also review the images and the complete video visually when replacing media.
