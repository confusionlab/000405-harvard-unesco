// Keep the ordinary Vite output for hosting and produce a portable single file
// for local studios. Never package anything from the reference directory.
import { readFile, writeFile } from 'node:fs/promises'
const read = async (name) => readFile('dist/' + name, 'utf8')
const data = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile('dist/' + name)).toString('base64')
let html = await read('index.html')
const [, js] = html.match(/<script [^>]*src="\/([^"]+)"/)
const [, style] = html.match(/<link rel="stylesheet" [^>]*href="\/([^"]+)"/)
const logo = await data('flower.svg', 'image/svg+xml')
let css = await read(style)
for (const match of css.matchAll(/url\(\s*["']?\/([^"')]+\.woff2)["']?\s*\)/g)) {
  css = css.replace(match[0], 'url(' + (await data(match[1], 'font/woff2')) + ')')
}
const app = (await read(js)).replaceAll('/flower.svg', logo).replace(/<\/script/gi, '<\\/script')
html = html
  .replace('/flower.svg', logo)
  .replace(/<link rel="stylesheet" [^>]+>/, () => '<style>' + css + '</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">' + app + '</script>')
await writeFile('dist/Fieldwork.html', html)
await writeFile(
  'dist/Flock-and-Flowers.html',
  html.replace('<html lang="en">', '<html lang="en" data-study="Flock &amp; Flowers">'),
)
