export const STYLE = `
:root {
  --bg: #f5f6f8; --surface: #fff; --text: #1b1f24; --muted: #525d69; --line: #d8dde3;
  --bad: #9f0d1d; --bad-bg: #fdebed; --good: #116329;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #111417; --surface: #1a1e23; --text: #e6e9ed; --muted: #a8b2bd; --line: #343b43;
    --bad: #ffa0a4; --bad-bg: #401c21; --good: #7fdc9b;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0 auto; padding: 1.5rem 1rem 3rem; max-width: 100rem;
  background: var(--bg); color: var(--text);
  font: 0.875rem/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
h1 { margin: 0; font-size: 1.5rem; line-height: 1.25; }
header p, .note, .path, dt { color: var(--muted); }
header p { margin: 0.25rem 0 1.25rem; }
.summary { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 0; }
.summary div { flex: 1 1 9rem; display: flex; flex-direction: column; justify-content: space-between; padding: 0.75rem 1rem; background: var(--surface); border: 1px solid var(--line); border-radius: 0.5rem; }
dd { margin: 0; font-size: 1.5rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.note { margin: 0.75rem 0 1.5rem; }
.scroll { overflow-x: auto; margin-bottom: 1.5rem; background: var(--surface); border: 1px solid var(--line); border-radius: 0.5rem; }
.scroll:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
caption { text-align: left; font-weight: 600; border-bottom: 1px solid var(--line); }
caption > span { display: inline-block; position: sticky; left: 0; max-width: calc(100vw - 2.5rem); padding: 0.75rem; overflow-wrap: anywhere; }
.path { font-weight: 400; margin-left: 0.5rem; }
th, td { padding: 0.5rem 0.75rem; text-align: right; vertical-align: top; white-space: nowrap; border-bottom: 1px solid var(--line); }
thead th { vertical-align: bottom; white-space: normal; color: var(--muted); font-weight: 600; }
tbody tr:last-child > * { border-bottom: 0; }
.name { text-align: left; white-space: normal; overflow-wrap: break-word; max-width: 20rem; }
/* The function name stays visible while the numbers scroll, unless a class column precedes it. */
tbody th:first-child, thead th:first-child:not(:has(+ .name)) { position: sticky; left: 0; background: var(--surface); }
@media screen and (max-width: 40rem) {
  .name { overflow-wrap: anywhere; min-width: 11rem; }
}
tbody th { font-weight: 500; }
.over { font-weight: 700; color: var(--bad); background: var(--bad-bg); }
.delta { display: block; font-size: 0.93em; font-weight: 400; }
.up { color: var(--bad); }
.down { color: var(--good); }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media print {
  @page { size: landscape; margin: 1cm; }
  :root { --bg: #fff; --surface: #fff; --text: #000; --muted: #333; --line: #999; --bad: #8a0012; --bad-bg: #fbe4e6; --good: #0d4f20; }
  body { max-width: none; padding: 0; font-size: 7.5pt; }
  * { print-color-adjust: exact; }
  .scroll { overflow: visible; border-radius: 0; }
  caption > span { position: static; max-width: none; }
  th, td { padding: 0.2rem 0.3rem; }
  tbody th:first-child, thead th:first-child { position: static; }
  tr { break-inside: avoid; }
}
`;
