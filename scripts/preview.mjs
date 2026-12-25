// Puts every saved price beside the preview build so it runs on any static host.
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
const root = new URL('../', import.meta.url), json = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'))
const saved = { '/api/ipos': await json('data/ipos.json'), '/api/example': await json('data/example.json'), '/api/fund': { ...(await json('data/fund.json')), origin: 'saved' } }
for (const f of await readdir(new URL('data/prices', root))) { const p = await json('data/prices/' + encodeURIComponent(f)); saved['/api/price?symbol=' + encodeURIComponent(p.symbol)] = p }
await writeFile(new URL('dist-preview/saved.json', root), JSON.stringify(saved))
const page = new URL('dist-preview/index.html', root)
const meta = '<meta name="claude:search" content="An investing dashboard that compares real trades with the same money in a Nifty 50 index fund. People import a tradebook or open an example, guess their result, then see the gap, F&amp;O, IPOs, risk and how confident they were. Dark dashboard with coral and lime lines.">'
await writeFile(page, (await readFile(page, 'utf8')).replace('</title>', '</title>\n' + meta))
