// Pulls the framework-free part of index.html (data model, parser, matcher, layout, timing, drawing)
// out of the page's inline <script> and returns the named symbols, so Node can check it without a browser.
import fs from 'node:fs';

export function loadCore(file, names) {
  const html = fs.readFileSync(file, 'utf8');
  const open = '<script>\n{\n';
  const a = html.indexOf(open);
  const b = html.indexOf('const {createApp');
  if (a < 0 || b < 0) throw new Error(`${file}: inline script markers not found`);
  const core = html.slice(a + open.length, b);
  return new Function(`${core}\nreturn {${names.join(',')}};`)();
}
