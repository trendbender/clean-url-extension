# Clean URL

Clean URL is a lightweight Chrome extension that removes tracking parameters from URLs in one click.

It helps you quickly clean links by removing UTM tags, click IDs, and other common tracking parameters before sharing.

📺 **Demo:** https://youtu.be/OWGdzUulJ-g · 🌐 **Site:** https://4queries.com/tools/clean-url-extension/ · 🧩 **Chrome Web Store:** https://chromewebstore.google.com/detail/bhapipgpnedlkjkfhgkhegjkfmhmicik

## Features

- Remove UTM parameters (`utm_*`)
- Remove click IDs (`gclid`, `fbclid`, etc.)
- Remove 50+ known ad / analytics parameters (`srsltid`, `igshid`, `mkt_tok`, HubSpot, Matomo, …)
- Site-specific cleanup (LinkedIn, Google, YouTube, Amazon, IMDb, AliExpress, X/Twitter, TikTok, Spotify, Reddit, eBay, Facebook, Mercado Livre/Libre, Shopee, Americanas, Magazine Luiza, Taobao, Baidu, Bilibili, Xiaohongshu, Weibo)
- Clean tracking that hides behind the `#` fragment, where query-string cleaners never look (Mercado Livre puts its whole search payload there)
- Strict mode, opt-in: keep only the parameters a page needs and drop every other one
- Strip text-fragment directives (`#:~:text=`)
- One-click clean & copy
- Available in 7 languages (English, Русский, Español, Deutsch, Français, Português BR, 简体中文)
- Works fully offline
- No tracking, no analytics, no data collection

## Design system

The full design system (tokens, components, guidelines, icon) lives in [`design-system/`](design-system/). The extension consumes its tokens directly from [`tokens/`](tokens/).

## Privacy

Clean URL does not collect, store, or transmit any user data.

All processing is done locally in the browser.  
No external services, servers, or third-party APIs are used.

Privacy policy:  
https://raw.githubusercontent.com/trendbender/clean-url-extension/main/privacy.md

## Requests and roadmap

Every request is a public issue, so you can see what was asked, what shipped and what we turned down:

- [Open a request](https://github.com/trendbender/clean-url-extension/issues/new/choose) — a bug, an idea, or a site whose links are not cleaned.
- [All requests](https://github.com/trendbender/clean-url-extension/issues) — add a 👍 to the one you need.
- The same list, grouped by status, is on the extension page: https://4queries.com/tools/clean-url-extension/#requests

A site rule is the most useful report: paste one or two links the site generated, and say which
parameters must stay. Parameters used by a single site need a rule for that site; global rules
(`utm_*`, `gclid`, `fbclid` and 50+ more) already work everywhere.

## Support

No GitHub account? There is a short form on the extension page:
https://4queries.com/tools/clean-url-extension/#feedback
