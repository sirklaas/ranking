"""Build review sheets from the current show-pack defaults without changing content."""
import base64, html, json, pathlib, re
root=pathlib.Path(__file__).resolve().parents[1]
style=re.search(r'<style>(.*?)</style>',(root/'docs/top3-review/standard.html').read_text(),re.S)[1]
script="""document.querySelectorAll('textarea').forEach(t=>{try{t.value=localStorage.getItem('ranking-review-'+t.dataset.key)||'';t.oninput=()=>localStorage.setItem('ranking-review-'+t.dataset.key,t.value)}catch{}});"""
for ident,label,prefix in [('standard','RankingNW / Standard','S'),('halloween','Halloween','H'),('christmas','Kerst','K')]:
 pack=json.loads((root/f'public/shows/{ident}/show.json').read_text())
 cards=[]
 for i in range(10):
  phase=f'17/{i+5:02}'; item=pack['headings'][phase];ref=f'{prefix}-T{i+1:02}'
  asset=root/f"public/shows/{ident}/media/{item['image']}"
  mime='image/png' if asset.suffix=='.png' else 'image/webp'
  src=f'data:{mime};base64,'+base64.b64encode(asset.read_bytes()).decode()
  q=html.escape(item['heading']).replace('/n','<br>')
  cards.append(f'<article class="card"><div class="label">{ref} · {phase}</div><div class="screen"><img src="{src}"><div class="shade"></div><div class="question">{q}</div></div><div class="caption">{q}</div><textarea data-key="{ref}" placeholder="Comment on {ref}…"></textarea></article>')
 out=root/'docs/top10-review';out.mkdir(exist_ok=True)
 (out/f'{ident}.html').write_text(f'<!doctype html><meta charset="utf-8"><title>Top 10 · {label}</title><style>{style}</style><h1>Top 10 · {label}</h1><p>10 questions · References {prefix}-T01 to {prefix}-T10</p><main class="grid">{"".join(cards)}</main><footer>Current pack defaults · Compact display approximations · Comments stay in this browser</footer><script>{script}</script>')
 cols=[]
 for polarity,title,sign in [('positive','Positief','+'),('negative','Negatief','−')]:
  rows=[]
  for i,t in enumerate(pack['krakende'][polarity],1):
   ref=f'{prefix}{sign}{i:02}'
   wording=html.escape(t.get('line1') or t['nl'])+(' / '+html.escape(t['line2']) if t.get('line2') else '')
   rows.append(f'<div class="trait"><b>{ref}</b><span>{wording}</span><textarea data-key="{ref}" placeholder="Comment on {ref}…"></textarea></div>')
  cols.append(f'<section class="{polarity}"><h2>{sign} {title} · 24</h2>{"".join(rows)}</section>')
 extra='.traits{display:grid;grid-template-columns:1fr 1fr;gap:24px}.trait{display:grid;grid-template-columns:70px 1fr;align-items:center;gap:8px;padding:12px 14px;margin:6px 0;background:#20293b;border-radius:6px;min-height:48px;font-size:18px}.trait b{color:#a9c4ff;font-size:15px}.positive h2{color:#69dfb8}.negative h2{color:#ff939e}.trait textarea{grid-column:1/-1;margin:4px 0;width:100%}h2{font-size:23px}'
 out=root/'docs/krakende-review';out.mkdir(exist_ok=True)
 (out/f'{ident}.html').write_text(f'<!doctype html><meta charset="utf-8"><title>Krakende Karakters · {label}</title><style>{style}{extra}</style><h1>Krakende Karakters · {label}</h1><p>24 positive + 24 negative traits · Exact current Dutch wording · / marks the display line break</p><main class="traits">{"".join(cols)}</main><footer>Current pack defaults · Text review, not a live display screenshot · Comments stay in this browser</footer><script>{script}</script>')
