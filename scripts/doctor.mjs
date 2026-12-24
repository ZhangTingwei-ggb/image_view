import { build } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'

// A single local file avoids module fetches blocked under file://.
const outDir = 'dist/doctor'
await build({ configFile: false, base: './', define: { 'import.meta.env.DOCTOR': 'true' }, publicDir: false, plugins: [react()],
  build: { outDir, cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: false } } } })
const assets = fs.readdirSync(outDir + '/assets')
const read = suffix => fs.readFileSync(outDir + '/assets/' + assets.find(n => n.endsWith(suffix) && (suffix === '.css' || n.startsWith('index-'))), 'utf8')
let js = read('.js').replaceAll(/<\/script/gi, '<\\/script')
const asset0 = fs.readFileSync('public/favicon.svg').toString('base64')
js = js.replaceAll(/(?:\.\/)?\/?favicon[.]svg/g, 'data:image/svg+xml;base64,' + asset0)
fs.writeFileSync(outDir + '/doctor.html', '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>天津 IHC 标注</title><style>' + read('.css') + '</style><body><div id="root"></div><script type="module">' + js + '</script></body></html>')
