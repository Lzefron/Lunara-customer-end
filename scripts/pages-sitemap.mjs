import { readFile, writeFile } from 'node:fs/promises'
import { loadEnv } from 'vite'

// Add the Pages function after Vite builds so the PWA never precaches its source.
const { vars } = JSON.parse(await readFile('wrangler.json', 'utf8'))
const env = loadEnv('production', process.cwd(), 'VITE_')
const endpoint = (env.VITE_SUPABASE_URL ?? vars.SUPABASE_URL).replace(/\/$/, '')
const key = env.VITE_SUPABASE_ANON_KEY ?? vars.SUPABASE_PUBLISHABLE_KEY
if (!key.startsWith('sb_publishable_')) throw new Error('Pages needs a public Supabase publishable key.')
const source = await readFile('worker/pages-sitemap.js', 'utf8')
await writeFile('dist/_worker.js', [
  `const endpoint = ${JSON.stringify(endpoint)}`,
  `const key = ${JSON.stringify(key)}`,
  source,
].join('\n'))
await writeFile('dist/_routes.json', JSON.stringify({
  version: 1, include: ['/sitemap.xml'], exclude: [],
}))
