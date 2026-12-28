import { Component, type ReactNode } from 'react'
import type { Item, Sale } from './types'

/** Stürzt die Seite ab, bleibt wenigstens eine einfache Artikelliste statt einer leeren Seite. */
export class Safe extends Component<{ sale: Sale; items: Item[]; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  override render() {
    if (!this.state.broken) return this.props.children
    return <div className="boot"><h1>{this.props.sale.title}</h1><p>Something went wrong on this page.</p><button className="btn main" onClick={() => { location.hash = ''; location.reload() }}>Reload the page</button>
      <ul>{this.props.items.filter(i => i?.status !== 'sold').map((i, k) => <li key={k}>{String(i?.title ?? '')}{typeof i?.price === 'number' && `, ${i.price ? `$${i.price}` : 'Free'}`}</li>)}</ul></div>
  }
}
