// Athlete Lab's menu: one button for each kind of thing, with the pages that
// belong together in a second row. Every page keeps its own address.

/** @param {any} w who is looking @param {string} view the page that is open */
export function menuFor(w, view) {
  const leads = w.leads.length > 0;
  /** @type {any[]} */ const all = [
    ['home', 'Home'], ['day', 'My day'], ['review', 'Suggested'],
    ['tasks', 'Tasks', [['list', 'List'], ['board', 'Board'], ['calendar', 'Calendar'], ...(w.manages ? [['team', 'By person']] : []), ['import', 'Import']]],
    ['routines', 'Routines'], ['performance', 'Performance'],
    leads ? ['people', 'People', [['people', 'Profiles'], ['leave', 'Time off']]] : ['profile', 'My profile', [['profile', 'My profile'], ['leave', 'Time off']]],
    ...(w.lead ? [['settings', 'Settings']] : [])];
  const at = leads && view === 'profile' ? 'people' : view;
  const link = ([k, label]) => ({ key: k, label, href: k === 'home' ? '#/work' : `#/work/${k}`, on: k === at });
  const tabs = all.map(([k, label, sub]) => {
    const pages = sub?.map(link);
    return pages ? { key: k, label, href: pages[0].href, on: pages.some((p) => p.on), pages } : { ...link([k, label]), pages: undefined };
  });
  return { tabs, label: tabs.find((t) => t.on)?.label || '', pages: tabs.find((t) => t.on)?.pages || [] };
}
