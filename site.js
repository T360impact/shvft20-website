// Links to the old single-page sections land on the page that now holds them.
const moved = { about: '/about/', team: '/about/', services: '/services/', who: '/services/#who', how: '/how-we-work/', 'youth-voice': '/how-we-work/#youth-voice', training: '/training/', business: '/for-businesses/', contact: '/contact/', governance: '/governance/', privacy: '/governance/#privacy' };
if (location.pathname === '/' && moved[location.hash.slice(1)]) location.replace(moved[location.hash.slice(1)]);

const toggle = document.querySelector('.menu-toggle');
const nav = document.getElementById('nav');
toggle.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', open);
});
nav.addEventListener('click', e => {
  if (e.target.tagName === 'A') { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', false); }
});
// Easy read: a clearer typeface (Atkinson Hyperlegible), bigger text and more
// spacing for readers with SEND or reading difficulties. The <head> applies a
// saved choice before first paint; this keeps the button and the font in step.
const readToggle = document.querySelector('.read-toggle');
const setEasyRead = on => {
  document.documentElement.classList.toggle('easy-read', on);
  readToggle?.setAttribute('aria-pressed', on);
  if (on && !document.getElementById('easy-read-font')) {
    const font = document.createElement('link');
    font.id = 'easy-read-font';
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap';
    document.head.appendChild(font);
  }
  try { on ? localStorage.setItem('shvft-easy-read', '1') : localStorage.removeItem('shvft-easy-read'); } catch { /* storage blocked */ }
};
setEasyRead(document.documentElement.classList.contains('easy-read'));
readToggle?.addEventListener('click', () => setEasyRead(!document.documentElement.classList.contains('easy-read')));

// Count the headline figure up from zero the first time it scrolls into view.
const counts = document.querySelectorAll('.count');
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('easy-read')) {
  const io = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    io.unobserve(entry.target);
    const el = entry.target, to = +el.dataset.to, start = performance.now(), duration = 2000;
    const tick = now => {
      const t = Math.min((now - start) / duration, 1);
      el.textContent = t < 1 ? '£' + (to * (1 - Math.pow(1 - t, 3))).toFixed(1) + 'm' : el.dataset.final;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { threshold: 0.6 });
  counts.forEach(el => { el.dataset.final = el.textContent; el.textContent = '£0.0m'; io.observe(el); });
}
// Newsletter sign-ups are sent to info@grow4mation.com, like enquiries.
const newsletter = document.getElementById('newsletter');
newsletter?.addEventListener('submit', async e => {
  e.preventDefault();
  const msg = document.getElementById('newsletter-msg');
  const button = newsletter.querySelector('button[type="submit"]');
  const field = newsletter.querySelector('input[type="email"]');
  msg.hidden = false;
  msg.className = 'msg';
  if (!field.checkValidity()) {
    field.setAttribute('aria-invalid', 'true');
    msg.textContent = 'Please add a valid email address.';
    msg.classList.add('err');
    field.focus();
    return;
  }
  field.setAttribute('aria-invalid', 'false');
  button.disabled = true;
  msg.textContent = 'Sending…';
  try {
    const res = await fetch(newsletter.action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new FormData(newsletter)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || String(data.success) !== 'true') throw new Error(data.message);
    newsletter.reset();
    msg.textContent = 'Thank you. You are signed up for updates.';
    msg.classList.add('ok');
  } catch {
    msg.textContent = 'Sorry, that did not send. Please email us at info@grow4mation.com.';
    msg.classList.add('err');
  } finally {
    button.disabled = false;
  }
});

const enquiry = document.getElementById('enquiry');
enquiry?.addEventListener('submit', async e => {
  e.preventDefault();
  const msg = document.getElementById('enquiry-msg');
  const button = enquiry.querySelector('button[type="submit"]');
  msg.className = 'msg';
  let firstInvalid = null;
  enquiry.querySelectorAll('[required]').forEach(field => {
    const bad = !field.checkValidity();
    field.setAttribute('aria-invalid', bad);
    if (bad && !firstInvalid) firstInvalid = field;
  });
  if (firstInvalid) {
    msg.textContent = 'Please add your name, a valid email address and a short message.';
    msg.classList.add('err');
    firstInvalid.focus();
    return;
  }
  button.disabled = true;
  msg.textContent = 'Sending…';
  try {
    const res = await fetch(enquiry.action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new FormData(enquiry)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || String(data.success) !== 'true') throw new Error(data.message);
    enquiry.reset();
    msg.textContent = 'Thank you. Your enquiry has been sent and we will be in touch soon.';
    msg.classList.add('ok');
  } catch {
    msg.textContent = 'Sorry, that did not send. Please email us at info@grow4mation.com.';
    msg.classList.add('err');
  } finally {
    button.disabled = false;
  }
});

// Fonts and the count-up can shift the layout after the browser's own jump to
// a #section, so settle on it again once everything has loaded.
window.addEventListener('load', () => {
  const target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) target.scrollIntoView();
});

// Pause and play the moving partner logos (WCAG 2.2.2: moving content can be stopped).
const marqueeToggle = document.querySelector('.marquee-toggle');
marqueeToggle?.addEventListener('click', () => {
  const paused = document.querySelector('.marquee').classList.toggle('paused');
  marqueeToggle.textContent = paused ? 'Play' : 'Pause';
  marqueeToggle.setAttribute('aria-label', paused ? 'Play the moving logos' : 'Pause the moving logos');
});
