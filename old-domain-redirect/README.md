# Old domain redirect

Shvft2.0 is now Grow4mation. These files keep every old shvft20.org link working.

## Best: real 301 redirects (recommended)

Move the DNS for shvft20.org and shvft20.com to Cloudflare (free plan) and add one
Redirect Rule on each zone:

- When: all incoming requests
- Then: Dynamic redirect, status 301
- Expression: `concat("https://www.grow4mation.com", http.request.uri.path)`
- Preserve query string: on

Keep a proxied (orange cloud) record for `@` and `www` on each zone so the rule runs,
for example `A @ 192.0.2.1` and `CNAME www @`. Nothing is served from them.

## Fallback: GitHub Pages (not a true 301)

GitHub Pages cannot send 301s. If the DNS stays where it is, publish this folder from
its own repository with GitHub Pages and keep shvft20.org's DNS pointing at GitHub Pages.
Every page (index.html, and 404.html for every other path) sends the visitor on to the
same path, query and #link on www.grow4mation.com straight away. Search engines treat it
as a soft redirect, so do the Cloudflare step when you can.

One Pages site holds one custom domain (CNAME here is www.shvft20.org; GitHub also
redirects the bare shvft20.org to it). shvft20.com needs its own copy with its own CNAME,
or a forward set at its registrar.

This folder is never published with the main site: both deploy workflows exclude it.
