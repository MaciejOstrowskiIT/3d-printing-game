import { useEffect, useState } from 'preact/hooks';
import { buyPrinter, load, save, sellAll, tick, State } from '../game';
import { PRINTER_PRICE } from '../balance';

export function App() {
  const [s, setS] = useState<State>(load);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { const id = setInterval(() => setS((x) => tick(x, 0.1)), 100); return () => clearInterval(id); }, []);
  useEffect(() => { const id = setInterval(() => save(s), 5000); return () => clearInterval(id); }, [s]);

  const sell = () => { const earned = s.widgets * 4; setS(sellAll(s)); setToast(`Sold for $${earned}`); setTimeout(() => setToast(null), 2000); };

  return (
    <main class="game">
      <header class="hud"><span>${s.money.toFixed(0)}</span><span>{s.filament} g</span><span>{s.widgets} widgets</span></header>
      {toast && <div class="toast">{toast}</div>}
      <section class="actions">
        <button onClick={() => setS(buyPrinter(s))} disabled={s.money < PRINTER_PRICE}>Buy printer (${PRINTER_PRICE})</button>
        <button onClick={sell}>Sell all</button>
        <div class="icon-btn" onClick={() => setS(load())}>⟳</div>
      </section>
      <ul class="printers">{s.printers.map((p, i) => <li key={i}><progress value={p.progress} max={1} /></li>)}</ul>
    </main>
  );
}
