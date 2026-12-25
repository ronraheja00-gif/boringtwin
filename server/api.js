import { getFund, getPrice, search, dataFile, HttpError } from './market.js'

// Returns true when the request was an API call.
export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost')
  if (!url.pathname.startsWith('/api/')) return false
  const send = (status, body) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', status === 200 ? 'private, max-age=300' : 'no-store')
    res.end(JSON.stringify(body))
  }
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'Only GET is supported')
    switch (url.pathname) {
      case '/api/fund': send(200, await getFund()); break
      case '/api/price': send(200, await getPrice(url.searchParams.get('symbol') || '')); break
      case '/api/search': send(200, await search(url.searchParams.get('q'))); break
      case '/api/ipos': send(200, (await dataFile('ipos.json')) || []); break
      case '/api/example': send(200, await dataFile('example.json')); break
      default: throw new HttpError(404, 'No such endpoint')
    }
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e)
    send(e.status || 502, { error: e instanceof HttpError ? e.message : 'The price source could not be reached' })
  }
  return true
}
