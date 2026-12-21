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
// The enquiry form and newsletter sign-up are emailed to info@grow4mation.com
// by the grow4mation-contact function (Refuse the Box Supabase project, with
// the readiness check's functions). _honey is a trap for bots.
const FORMS_API = 'https://axlkftquhlsinibkxivc.supabase.co/functions/v1/grow4mation-contact';
const FORMS_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bGtmdHF1aGxzaW5pYmt4aXZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk3MDY3NzQsImV4cCI6MjEwNTI4Mjc3NH0.34wA5oBuHq9k9DNIzLm-9ypzyTXIKDvOdQSm2ywRX0w';
async function sendForm(kind, form) {
  const fields = Object.fromEntries(new FormData(form).entries());
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 20000);
  try {
    const res = await fetch(FORMS_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: FORMS_KEY, authorization: `Bearer ${FORMS_KEY}` },
      body: JSON.stringify({ ...fields, kind, website: fields._honey || '' }),
      signal: timeout.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok !== true) throw new Error(data.error || 'not sent');
  } finally {
    clearTimeout(timer);
  }
}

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
    await sendForm('newsletter', newsletter);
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
    await sendForm('enquiry', enquiry);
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
