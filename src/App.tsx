import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { configured, getCatalog } from './api'
import { useDiscovery } from './useDiscovery'
import { categoryIcon, Icon, money, ProductCard, ProductImage } from './components'
import { visitFeed, dhakaDay, filterProducts, planText, productColors, productSizes } from './catalogLogic.mjs'
import defaults from './catalogCategories.json'
import { mergeCategories, normalizeCategory } from './categories.mjs'
import type { Catalog, Product } from './types'

const FACEBOOK = 'https://www.facebook.com/profile.php?id=61562364925221'
const INSTAGRAM = 'https://www.instagram.com/lunara_bd/'
const homeTitle = document.title
const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')!
const homeDescription = description.content

function readSaved(): string[] {
  try { const value = JSON.parse(localStorage.getItem('lunara-plan') ?? '[]'); return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [] } catch { return [] }
}
function readCachedCatalog(): Catalog | null {
  try {
    const value = JSON.parse(localStorage.getItem('lunara-public-catalog-v1') ?? 'null')
    return value && Array.isArray(value.products) && Array.isArray(value.categories) ? { ...value, products: value.products.map((p: Product) => ({ ...p, category: normalizeCategory(p.category), subcategory: p.category === 'Tote bags' ? p.subcategory || 'Tote bags' : p.subcategory })) } : null
  } catch { return null }
}

function Modal({ children, title, onClose }: { children: React.ReactNode; title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => { node.close(); document.body.style.overflow = '' }
  }, [])
  return <dialog ref={ref} className="dialog" aria-label={title} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="dialog-header"><span className="eyebrow">LUNARA · YOUR EVERYDAY EDIT</span><button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close"/></button></div>{children}
  </dialog>
}

const photoTypes = [['all', 'All photos'], ['variant', 'Colors & designs'], ['real', 'Real photos']] as const

function ProductGallery({ product }: { product: Product }) {
  const [kind, setKind] = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string>()
  const rail = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const photos = product.photos
  const tabs = photoTypes.filter(([type]) => type === 'all' || photos.some(p => p.kind === type))
  const activeKind = tabs.some(([type]) => type === kind) ? kind : 'all'
  const gallery = photos.map((photo, index) => ({ ...photo, index }))
    .filter(p => activeKind === 'all' || p.kind === activeKind)
  const position = Math.max(0, gallery.findIndex(p => p.id === selectedId))
  const current = gallery[position]
  const multiple = gallery.length > 1
  const caption = [current?.label, current?.color, current?.size, current?.design].filter(Boolean).join(' · ')

  function move(step: number) {
    if (multiple) setSelectedId(gallery[(position + step + gallery.length) % gallery.length].id)
  }

  // Reveal the selected thumbnail without scrolling the dialog or the page.
  useEffect(() => {
    const strip = rail.current
    const item = strip?.children[position]
    if (!strip || !item) return
    const reveal = () => {
      const { left, right } = strip.getBoundingClientRect()
      const rect = item.getBoundingClientRect()
      if (rect.left < left) strip.scrollLeft += rect.left - left
      else if (rect.right > right) strip.scrollLeft += rect.right - right
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(strip)
    return () => observer.disconnect()
  }, [position, activeKind, current?.id, multiple])

  return <div className="product-gallery" role="group" aria-label="Product photos" onKeyDown={event => {
    if (!multiple || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      move(event.key === 'ArrowLeft' ? -1 : 1)
    }
  }}>
    <div className="gallery-stage"
      onTouchStart={event => {
        const touch = event.touches[0]
        swipe.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
      }}
      onTouchCancel={() => { swipe.current = null }}
      onTouchEnd={event => {
        const start = swipe.current
        swipe.current = null
        if (!start || event.touches.length) return
        const dx = event.changedTouches[0].clientX - start.x
        const dy = event.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > 42 && Math.abs(dx) > 1.5 * Math.abs(dy)) move(dx < 0 ? 1 : -1)
      }}>
      <ProductImage product={product} full index={current?.index ?? 0}/>
    </div>
    {tabs.length > 1 && <div className="gallery-tabs" role="group" aria-label="Photo types">
      {tabs.map(([type, label]) => <button key={type} className={activeKind === type ? 'active' : ''}
        aria-pressed={activeKind === type} onClick={() => { setKind(type); setSelectedId(undefined) }}>{label}</button>)}
    </div>}
    {multiple && <div className="gallery-controls">
      <button className="gallery-arrow" aria-label="Previous photo" onClick={() => move(-1)}><Icon name="arrow" size={18}/></button>
      <div className="gallery-options" ref={rail}>
        {gallery.map((p, i) => <button key={p.id} aria-label={p.label || `Photo ${p.index + 1}`}
          title={p.label} aria-pressed={i === position} onClick={() => setSelectedId(p.id)}
          className={i === position ? 'active' : ''}><ProductImage product={product} index={p.index} thumbnail/></button>)}
      </div>
      <button className="gallery-arrow" aria-label="Next photo" onClick={() => move(1)}><Icon name="arrow" size={18}/></button>
    </div>}
    <div className="photo-caption" role="status">
      {multiple && <span>{position + 1} / {gallery.length}</span>}{caption}
    </div>
  </div>
}

function ProductDetail({ product, saved, onSave, onClose }: { product: Product; saved: boolean; onSave: () => void; onClose: () => void }) {
  const [notice, setNotice] = useState('')
  const share = async () => {
    const url = `${location.origin}/?product=${encodeURIComponent(product.id)}`
    try { await navigator.clipboard.writeText(url); setNotice('Product link copied') } catch { setNotice(url) }
  }
  return <Modal title={product.name} onClose={onClose}><div className="detail-layout">
    <ProductGallery product={product}/>
    <div className="detail-info"><span className="eyebrow">{product.category}{product.subcategory ? ` / ${product.subcategory}` : ''}</span><h2>{product.name}</h2><p className="detail-price">{money(product.sell_price)}</p><p className="availability">{product.available ? 'Available to enquire' : 'Currently sold out'}</p>
    {product.description && <p className="description">{product.description}</p>}
    {productColors(product).length > 0 && <div className="detail-colors"><span className="eyebrow">COLORS</span><div>{productColors(product).map(color => <span key={color}>{color}</span>)}</div></div>}
    {productSizes(product).length > 0 && <div className="detail-colors"><span className="eyebrow">SIZES</span><div>{productSizes(product).map(size => <span key={size}>{size}</span>)}</div></div>}
    <button className={`primary-button ${saved ? 'is-saved' : ''}`} onClick={onSave}><Icon name={saved ? 'check' : 'heart'} size={18}/>{saved ? 'Saved to my plan' : 'Save to my plan'}</button>
    <button className="secondary-button" onClick={share}>Copy product link <Icon name="arrow" size={18}/></button>
    <p className="small-note">Love it? Save it, then chat with us to confirm availability and delivery.</p><div className="social-links"><a href={FACEBOOK} target="_blank" rel="noreferrer">Facebook ↗</a><a href={INSTAGRAM} target="_blank" rel="noreferrer">Instagram ↗</a></div><p role="status">{notice}</p>
  </div></div></Modal>
}

export default function App() {
  const cached = useMemo(readCachedCatalog, [])
  const [catalog, setCatalog] = useState<Catalog>(cached ?? { products: [], categories: defaults })
  const [loading, setLoading] = useState(configured && !cached)
  const [error, setError] = useState(cached ? 'Showing your saved collection while we check for updates.' : '')
  const [loaded, setLoaded] = useState(Boolean(cached))
  const [view, setView] = useState<'feed' | 'catalog' | 'plan'>('feed')
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recommended')
  const [available, setAvailable] = useState(false)
  const [color, setColor] = useState('')
  const [budget, setBudget] = useState('')
  const [savedIds, setSavedIds] = useState<string[]>(readSaved)
  const [selectedId, setSelectedId] = useState(new URLSearchParams(location.search).get('product'))
  const { visit, newVisit, remember } = useDiscovery(Boolean(selectedId))
  const visitSeed = visit.seed
  const [size, setSize] = useState('')
  const [visibleCount, setVisibleCount] = useState(24)
  const moreProducts = useRef<HTMLDivElement>(null)
  const [day, setDay] = useState(dhakaDay())
  const [notice, setNotice] = useState('')
  const activeRequest = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    if (!configured || activeRequest.current) return
    const controller = new AbortController(); activeRequest.current = controller
    const timeout = setTimeout(() => controller.abort(), 20000)
    try {
      const data = await getCatalog(controller.signal)
      setCatalog({ products: data.products, categories: data.categories.length ? data.categories : defaults })
      setError(''); setLoaded(true)
      try { localStorage.setItem('lunara-public-catalog-v1', JSON.stringify(data)) } catch { /* Optional offline copy; browsing still works. */ }
    } catch {
      setError(navigator.onLine ? 'The catalog is temporarily unavailable. Please try again, or visit us on Facebook.' : 'You’re offline. Reconnect to see the latest products.')
    } finally { clearTimeout(timeout); activeRequest.current = null; setLoading(false) }
  }, [])
  useEffect(() => {
    refresh()
    const tick = () => { setDay(dhakaDay()); if (!document.hidden) refresh() }
    const interval = setInterval(tick, 60000)
    window.addEventListener('online', tick); window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(interval); window.removeEventListener('online', tick); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick) }
  }, [refresh])
  useEffect(() => { try { localStorage.setItem('lunara-plan', JSON.stringify(savedIds)) } catch { setNotice('Your browser could not save this list. Keep this page open to retain it.') } }, [savedIds])
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === 'lunara-plan') setSavedIds(readSaved()) }
    const onPop = () => setSelectedId(new URLSearchParams(location.search).get('product'))
    window.addEventListener('storage', onStorage); window.addEventListener('popstate', onPop)
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('popstate', onPop) }
  }, [])
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(t) }, [notice])

  const categories = useMemo(() => {
    const result = mergeCategories(defaults, catalog.categories, catalog.products) as Catalog['categories']
    for (const p of catalog.products) {
      if (!p.category) continue
      let c = result.find(c => c.name === p.category)
      if (!c) { c = { name: p.category, subcategories: [] }; result.push(c) }
      if (p.subcategory && !c.subcategories.includes(p.subcategory)) c.subcategories.push(p.subcategory)
    }
    return result
  }, [catalog])
  const savedProducts = catalog.products.filter(p => savedIds.includes(p.id))
  const homeCollections = useMemo(() => {
    const latest = [...catalog.products].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 12)
    const groups = [
      { title: 'New arrivals', description: 'Recently added to Lunara', category: '', items: visitFeed(latest, visitSeed + ':new', visit.previous['home:new']) as Product[], key: 'home:new' },
      ...categories.map(c => ({ title: c.name === 'Bags' ? 'Bags to love' : c.name === 'Shoes' ? 'Shoes for every day' : c.name, description: 'A few favourites to explore', category: c.name, key: `home:${c.name}`, items: visitFeed(catalog.products.filter(p => p.category === c.name), visitSeed + c.name, visit.previous[`home:${c.name}`]) as Product[] })),
    ]
    return groups.filter(g => g.items.length).slice(0, 5)
  }, [catalog.products, categories, visit])
  const unavailableCount = savedIds.filter(id => !catalog.products.some(p => p.id === id)).length
  const selected = catalog.products.find(p => p.id === selectedId)
  useEffect(() => {
    document.title = selected ? `${selected.name} | Lunara Bangladesh` : homeTitle
    description.content = selected
      ? [selected.name, selected.sell_price > 0 && money(selected.sell_price), selected.description || selected.subcategory, 'Lunara Bangladesh'].filter(Boolean).join(' · ')
      : homeDescription
  }, [selected])
  const browseKey = JSON.stringify(['browse', category, subcategory, query, available, color, budget, size])
  const products = useMemo(() => {
    const source = view === 'plan' ? savedProducts : catalog.products
    let result = filterProducts(source, { category: view === 'plan' ? '' : category, subcategory: view === 'plan' ? '' : subcategory, query, available, color, budget, size }) as Product[]
    if (view !== 'plan' && sort === 'recommended') result = visitFeed(result, visitSeed + browseKey, visit.previous[browseKey])
    if (sort === 'low') result.sort((a, b) => a.sell_price - b.sell_price)
    if (sort === 'high') result.sort((a, b) => b.sell_price - a.sell_price)
    if (sort === 'new') result.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    return result
  }, [view, savedProducts, catalog.products, day, category, subcategory, query, available, sort, color, budget, size, visit, browseKey])
  useEffect(() => {
    const entries: Record<string, string> = {}
    if (view === 'feed' && !query && !category && !color && !size && !budget && !available) {
      for (const group of homeCollections) if (group.items[0]) entries[group.key] = group.items[0].id
    }
    if (view !== 'plan' && sort === 'recommended' && products[0]) entries[browseKey] = products[0].id
    if (Object.keys(entries).length) remember(entries)
  }, [homeCollections, products, view, query, category, color, size, budget, available, sort, browseKey, remember])
  useEffect(() => { setVisibleCount(24) }, [view, category, subcategory, query, available, sort, color, budget, size, visitSeed])
  useEffect(() => {
    const target = moreProducts.current
    if (!target || loading || selectedId || visibleCount >= products.length) return
    // Older browsers can show the whole list; product photos still load lazily.
    if (!('IntersectionObserver' in window)) { setVisibleCount(products.length); return }
    let active = true
    const observer = new IntersectionObserver(entries => {
      if (!active || !entries.some(entry => entry.isIntersecting)) return
      active = false
      observer.disconnect()
      setVisibleCount(count => Math.min(count + 24, products.length))
    }, { rootMargin: '400px 0px' })
    observer.observe(target)
    return () => { active = false; observer.disconnect() }
  }, [visibleCount, products.length, loading, selectedId])
  function navigate(next: typeof view, cat = '') {
    setView(next); setCategory(cat); setSubcategory(''); setQuery(''); setSort('recommended'); setAvailable(false); setColor(''); setBudget(''); setSize('')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }
  function toggleSave(id: string) {
    const exists = savedIds.includes(id)
    setSavedIds(ids => exists ? ids.filter(i => i !== id) : [...ids, id])
    setNotice(exists ? 'Removed from your plan' : 'Saved to your plan ♡')
  }
  function openProduct(id: string) { history.pushState(null, '', `?product=${encodeURIComponent(id)}`); setSelectedId(id) }
  function closeProduct() { history.replaceState(null, '', location.pathname); setSelectedId(null) }
  async function copyPlan() {
    const text = planText(savedProducts, location.origin)
    try { await navigator.clipboard.writeText(text); setNotice('List copied. Paste it in your chat with Lunara.'); }
    catch { setNotice('Copy is unavailable in this browser. Open each product and copy its link.'); }
  }

  return <>
    <link rel="canonical" href={selectedId ? `https://lunarabd.online/?product=${encodeURIComponent(selectedId)}` : 'https://lunarabd.online/'} />
    {selectedId && loaded && !error && !selected && <meta name="robots" content="noindex" />}
    <div className="announcement"><span>A little lovely, every day.</span><span>CURATED IN BANGLADESH <span aria-hidden="true">✧</span></span></div>
    <header className="header"><div className="header-inner"><button className="wordmark" onClick={() => navigate('feed')} aria-label="Lunara home">lunara<span>✧</span></button>
      <nav className="main-nav" aria-label="Main navigation"><button className={view === 'feed' ? 'active' : ''} onClick={() => navigate('feed')}>Discover</button><button className={view === 'catalog' ? 'active' : ''} onClick={() => navigate('catalog')}>Explore collection</button><a href={INSTAGRAM} target="_blank" rel="noreferrer">Our Instagram ↗</a></nav>
      <button className={`plan-button ${view === 'plan' ? 'active' : ''}`} onClick={() => navigate('plan')}><Icon name="heart" size={19}/><span>My plan</span><b>{savedIds.length}</b></button></div></header>
    <main>
      {view === 'feed' && !query && !catalog.products.length && <section className="hero"><div className="hero-copy"><span className="eyebrow"><i/> THE LUNARA EDIT</span><h1>Little things.<br/><em>Lovely days.</em></h1><p>Your next favourite bag. A touch of beauty.<br/>Everyday pieces, picked with you in mind.</p><button className="primary-button" onClick={() => navigate('catalog')}>Find your favourites <Icon name="arrow" size={19}/></button><div className="hero-footnote"><span>Made for your wish list</span><span aria-hidden="true">✧</span><span>Prices in BDT</span></div></div><div className="hero-art">{catalog.products.some(p => p.photos.length) ? <div className="hero-products">{visitFeed(catalog.products.filter(p => p.photos.length), visitSeed).slice(0, 3).map(p => <button key={p.id} onClick={() => openProduct(p.id)} aria-label={`View ${p.name}`}><ProductImage product={p}/><span>{p.name} · {money(p.sell_price)}</span></button>)}</div> : <img className="editorial-banner" src="/images/lunara-editorial.jpg" alt="Fashion inspiration: bags, shoes, scarves and beauty essentials"/>}<span className="art-caption">the everyday essentials</span><div className="hero-stamp">A LITTLE<br/><em>lovely</em><br/>FOR YOU</div></div></section>}
      <div className="content-wrap">
        {view !== 'plan' && <div className="discovery-top"><div><span className="eyebrow">LUNARA · JUST FOR YOU</span><h1>{view === 'feed' ? 'Find your next favourite.' : 'Explore the collection.'}</h1></div><label className="search"><Icon name="search" size={19}/><input type="search" aria-label="Search all products" placeholder="Search bags, shoes, colors, sizes…" value={query} onChange={e => setQuery(e.target.value)}/></label></div>}
        {view !== 'plan' && <section className="category-section" aria-label="Browse categories"><div className="section-kicker">SHOP BY DEPARTMENT</div><div className="category-row"><button className={!category ? 'category active' : 'category'} onClick={() => { setCategory(''); setSubcategory('') }}><span className="category-icon"><Icon name="grid" size={27}/></span><span>Everything</span></button>{categories.map(c => <button key={c.name} className={category === c.name ? 'category active' : 'category'} onClick={() => { setCategory(c.name); setSubcategory(''); setView('catalog') }}><span className="category-icon"><Icon name={categoryIcon(c.name)} size={29}/></span><span>{c.name}</span></button>)}</div></section>}
        {view === 'feed' && !query && !category && !color && !size && !budget && !available && homeCollections.map(group => <section className="home-collection" key={group.title} aria-label={group.title}><div className="collection-heading"><div><span className="eyebrow">{group.description}</span><h2>{group.title}</h2></div><button className="secondary-button" onClick={() => { navigate('catalog', group.category); if (!group.category) setSort('new') }}>View all ↗</button></div><div className="collection-rail">{group.items.slice(0, 6).map(p => <ProductCard key={p.id} product={p} saved={savedIds.includes(p.id)} onSave={() => toggleSave(p.id)} onOpen={() => openProduct(p.id)}/>)}</div></section>)}
        <section className="collection-section" id="collection"><div className="collection-heading"><div><span className="eyebrow">{view === 'plan' ? 'YOUR LITTLE WISH LIST' : view === 'feed' ? `FRESH PERSPECTIVE · ${new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka' }).format(new Date())}` : 'FIND SOMETHING YOU LOVE'}</span><h2>{view === 'plan' ? 'Your plan to order' : category || (view === 'feed' ? 'More to fall in love with' : 'Explore the collection')}<span className="heading-sparkle">✧</span></h2><p>{view === 'plan' ? 'Keep your favourites together. Send us your list whenever you’re ready.' : view === 'feed' ? 'A fresh mix each visit. Keep scrolling to find your favourites.' : 'Thoughtfully picked pieces for every kind of day.'}</p></div>{view !== 'plan' && <button className="secondary-button" onClick={() => { setSort('recommended'); newVisit(); setNotice('A fresh mix, just for you.') }}>Shuffle collection ↻</button>}</div>
          {category && view !== 'plan' && <div className="subcategories" aria-label="Subcategories"><button className={!subcategory ? 'active' : ''} onClick={() => setSubcategory('')}>All {category.toLowerCase()}</button>{categories.find(c => c.name === category)?.subcategories.map(s => <button key={s} className={subcategory === s ? 'active' : ''} onClick={() => setSubcategory(s)}>{s}</button>)}</div>}
          <div className="toolbar"><label className="search"><Icon name="search" size={19}/><input type="search" placeholder="Search for something lovely…" aria-label="Search products" value={query} onChange={e => setQuery(e.target.value)}/></label><div className="filters"><label className="available-filter"><input type="checkbox" checked={available} onChange={e => setAvailable(e.target.checked)}/> Available only</label><label className="sort"><span>Sort:</span><select aria-label="Sort products" value={sort} onChange={e => setSort(e.target.value)}><option value="recommended">{view === 'feed' ? 'For this visit' : 'Recommended'}</option><option value="new">Newest first</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></label></div></div>
          <div className="extra-filters"><label>Department<select aria-label="Filter by department" value={category} onChange={e => { setCategory(e.target.value); setSubcategory(''); setView('catalog') }}><option value="">All departments</option>{categories.map(c => <option key={c.name}>{c.name}</option>)}</select></label><label>Color<select aria-label="Filter by color" value={color} onChange={e => setColor(e.target.value)}><option value="">Every color</option>{([...new Set(catalog.products.flatMap(productColors))] as string[]).sort().map(c => <option key={c} value={c}>{c}</option>)}</select></label><label>Size<select aria-label="Filter by size" value={size} onChange={e => setSize(e.target.value)}><option value="">Every size</option>{(Array.from(new Set(catalog.products.flatMap(productSizes))) as string[]).sort().map(s => <option key={s} value={s}>{s}</option>)}</select></label><label>Budget<select aria-label="Filter by budget" value={budget} onChange={e => setBudget(e.target.value)}><option value="">Any price</option><option value="500">Up to ৳500</option><option value="1000">Up to ৳1,000</option><option value="2000">Up to ৳2,000</option><option value="5000">Up to ৳5,000</option></select></label>{(color || budget || query || available || size) && <button onClick={() => { setColor(''); setBudget(''); setSize(''); setQuery(''); setAvailable(false); setSize('') }}>Clear filters</button>}</div>
          {error && <div className="connection-notice" role="status"><span>{error}{loaded ? ' Showing the last loaded collection; prices and availability may have changed.' : ''}</span><button onClick={refresh}>Try again</button></div>}
          {selectedId && loaded && !selected && <div className="connection-notice" role="status">This product is no longer in the catalog.<button onClick={closeProduct}>Dismiss</button></div>}
          {view === 'plan' && unavailableCount > 0 && loaded && <div className="connection-notice">{unavailableCount} saved {unavailableCount === 1 ? 'item is' : 'items are'} no longer published.<button onClick={() => setSavedIds(savedProducts.map(p => p.id))}>Clear unavailable items</button></div>}
          {loading ? <div className="product-grid" aria-label="Loading products" aria-busy="true">{[1,2,3,4].map(i => <div className="skeleton" key={i}/>)}</div> : products.length ? <><div className="result-count">{products.length} {products.length === 1 ? 'little favourite' : 'little favourites'}</div><div className="product-grid">{products.slice(0, visibleCount).map(p => <ProductCard key={p.id} product={p} saved={savedIds.includes(p.id)} onSave={() => toggleSave(p.id)} onOpen={() => openProduct(p.id)}/>)}</div>{visibleCount < products.length && <div ref={moreProducts} style={{ height: 1 }} aria-hidden="true"/>}</> : <div className="empty-state"><span className="empty-icon"><Icon name={view === 'plan' ? 'heart' : 'bag'} size={36}/></span><h3>{view === 'plan' ? 'A little room for your favourites' : query || category || available ? 'Still looking for your lovely?' : 'Something lovely is on its way'}</h3><p>{view === 'plan' ? 'Tap the heart on any product to keep it here.' : query || category || available ? 'Try another search or explore the whole collection.' : 'We’re preparing our collection. Follow Lunara for the latest finds.'}</p><button className="secondary-button" onClick={() => navigate('catalog')}>{view === 'plan' ? 'Explore the collection' : 'Show all products'}<Icon name="arrow" size={18}/></button></div>}
          {view === 'plan' && savedProducts.length > 0 && <div className="plan-summary"><div><span className="eyebrow">YOUR SAVED SELECTION</span><h3>{savedProducts.length} favourites · {money(savedProducts.reduce((total, p) => total + p.sell_price, 0))}</h3><p>Product prices only. Chat with us to confirm stock and delivery.</p></div><div className="plan-actions"><button className="primary-button" onClick={copyPlan}>Copy my list <Icon name="arrow" size={18}/></button><a className="secondary-button" href={FACEBOOK} target="_blank" rel="noreferrer">Chat on Facebook ↗</a></div></div>}
        </section>
        <section className="social-banner"><div className="social-decoration" aria-hidden="true">✧</div><div><span className="eyebrow">LET’S KEEP IN TOUCH</span><h2>Found your kind of lovely?</h2><p>Save your favourites and say hello. We’re just a message away.</p></div><div className="social-cta"><a href={FACEBOOK} target="_blank" rel="noreferrer">Find us on Facebook <Icon name="arrow" size={18}/></a><a href={INSTAGRAM} target="_blank" rel="noreferrer">@lunara_bd on Instagram ↗</a></div></section>
      </div>
    </main>
    <footer><div><button className="wordmark" onClick={() => navigate('feed')}>lunara<span>✧</span></button><p>A little lovely, every day.</p></div><span>Curated with love in Bangladesh</span><span>© {new Date().getFullYear()} Lunara</span></footer>
    <nav className="mobile-nav" aria-label="Mobile navigation"><button className={view === 'feed' ? 'active' : ''} onClick={() => navigate('feed')}><Icon name="sun" size={20}/>Discover</button><button className={view === 'catalog' ? 'active' : ''} onClick={() => navigate('catalog')}><Icon name="grid" size={20}/>Explore</button><button className={view === 'plan' ? 'active' : ''} onClick={() => navigate('plan')}><Icon name="heart" size={20}/>My plan {savedIds.length ? `(${savedIds.length})` : ''}</button></nav>
    {selected && <ProductDetail key={selected.id} product={selected} saved={savedIds.includes(selected.id)} onSave={() => toggleSave(selected.id)} onClose={closeProduct}/>}
    {notice && <div className="toast" role="status">{notice}</div>}
  </>
}
