// CSV text for every download in the portal. Pure, so it is unit tested
// (portal/tests/csv.test.mjs); lib.js's downloadCsv turns it into a file.
//
// A spreadsheet runs a cell that starts with = + - @ (or a tab or carriage
// return before one of them) as a formula, so text from a form could reach
// out or change other cells when someone opens the file. Such a cell gets a
// leading apostrophe, which Excel, Numbers and Sheets show as plain text.
// Plain numbers, negatives included, are left alone.

const NUMBER = /^-?\d+(\.\d+)?$/;
const RISKY = /^[=+\-@\t\r]/;

/** One cell, made safe and quoted when it needs to be. @param {unknown} v */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (RISKY.test(s) && !NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows of objects to CSV, with the first row's keys as the header.
 * @param {Array<Record<string, unknown>>} rows */
export function csvText(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}
