// Fertige Texte zum Einfügen bei Facebook Marketplace, Craigslist und Nextdoor.  Aufruf: npm run listings -- https://adresse-der-seite/
import { readFileSync } from 'node:fs'
const json = f => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8')), url = (process.argv[2] ?? 'https://LINK/').replace(/\/?$/, '/')
const items = json('items').filter(i => i.status === 'available').sort((a, b) => b.price - a.price), sale = json('sale')
const pay = sale.payment.join(', ')
console.log(`=== Whole sale ===\n${sale.title}\n\n${sale.intro}\n${items.length} items, for example: ${items.slice(0, 5).map(i => `${i.title} ($${i.price})`).join(', ')}.\nSee everything room by room: ${url}\nLocal pickup only. Pay when you collect (${pay}).\n`)
for (const i of items.filter(i => i.price > 0)) console.log(`=== #${i.id} ===\nTitle: ${i.title}\nPrice: ${i.price}\n${[i.condition, i.size, i.dims && ['w', 'd', 'h'].filter(k => i.dims[k]).map(k => `${i.dims[k]} ${k.toUpperCase()}`).join(' x ') + ' in', i.note].filter(Boolean).join('. ')}.\nMoving sale, local pickup in ${sale.area}. Pay when you collect (${pay}).\nMore photos and everything else we are selling: ${url}#item-${i.id}\n`)
