// The Pages build supplies endpoint and key from the same public config as the catalog.
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/sitemap.xml') return env.ASSETS.fetch(request)
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
    try {
      const result = await fetch(endpoint + '/rest/v1/rpc/customer_catalog', {
        method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(8000),
      })
      if (!result.ok) throw new Error('Catalog unavailable')
      const { products } = await result.json()
      const urls = ['https://lunarabd.online/']
      for (const { id } of products) {
        if (typeof id === 'string' && id) urls.push('https://lunarabd.online/?product=' + encodeURIComponent(id))
      }
      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map(url => `  <url><loc>${url}</loc></url>`),
        '</urlset>',
      ].join('\n')
      return new Response(request.method === 'HEAD' ? null : xml, {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      })
    } catch {
      return env.ASSETS.fetch(request)
    }
  },
}
