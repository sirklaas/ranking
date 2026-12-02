"""Refresh the local Top 3 review sheets from show-pack defaults."""
import base64
import html
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
out = root / 'docs/top3-review'
for name in ['standard', 'halloween', 'christmas']:
    path = out / f'{name}.html'
    page = path.read_text()
    pack = json.loads((root / f'public/shows/{name}/show.json').read_text())
    questions = [v for k, v in pack['headings'].items() if k.startswith('10/') and k != '10/01']
    cards = re.findall(r'<article class="card">.*?</article>', page, re.S)
    for card, item in zip(cards, questions):
        asset = root / f"public/shows/{name}/media/{item['image']}"
        mime = 'image/png' if asset.suffix == '.png' else 'image/webp'
        image = f'data:{mime};base64,' + base64.b64encode(asset.read_bytes()).decode()
        question = html.escape(item['heading']).replace('/n', '<br>')
        new = re.sub(r'<img src="[^"]*">', lambda _: f'<img src="{image}">', card)
        new = re.sub(r'<div class="question">.*?</div>', lambda _: f'<div class="question">{question}</div>', new, flags=re.S)
        new = re.sub(r'<div class="caption">.*?</div>', lambda _: f'<div class="caption">{question}</div>', new, flags=re.S)
        page = page.replace(card, new)
    path.write_text(page)
