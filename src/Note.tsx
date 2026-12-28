/** Zettel: erste Zeile groß, darunter Anzahl und Countdown. */
export function Note({ lines }: { lines: string[] }) { return <span className={`postit ${lines[2] ? 'two three' : lines[1] ? 'two' : ''}`}>{lines[0]}{lines.slice(1).map(l => <small key={l}>{l}</small>)}</span> }
