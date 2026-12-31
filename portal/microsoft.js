// Back from Microsoft's sign-in: keep the one-time code for this tab only,
// take it out of the address, and hand over to the Review page, which is
// signed in and finishes the connection (views/work-microsoft.js).
const q = new URLSearchParams(location.search);
try { sessionStorage.setItem('work-ms', JSON.stringify({ code: q.get('code') || '', state: q.get('state') || '', error: q.get('error') || '' })); } catch { /* the Review page will say it didn't finish */ }
location.replace('/portal/#/work/review');
