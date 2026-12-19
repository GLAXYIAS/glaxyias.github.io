import json
from pathlib import Path

# --- JS/main.js ---
p = Path('JS/main.js')
s = p.read_text(encoding='utf-8')
orig_len = len(s)

old_ssc = '"id":"super-star-car","title":"Super Star Car","url":"../Games/super-star-car/index.html"'
new_ssc = '"id":"super-star-car","title":"Super Star Car","url":"https://glaeesas.github.io/superstar-car/index.html"'
assert s.count(old_ssc) == 1, ('ssc entry', s.count(old_ssc))
s = s.replace(old_ssc, new_ssc, 1)

old_dd = '{"id":"dr-does-chemistry-quiz","title":"Dr. Doe\'s Chemistry Quiz","url":"../Games/dr-does-chemistry-quiz/index.html","image":"../Games/_covers/actual/dr-does-chemistry-quiz.jpg","desc":"Test your chemistry knowledge with Dr. Doe. Answer the quiz questions correctly and see how far you can get.","popular":false,"tags":["Puzzle","Casual"]}'
new_dd = '{"id":"dr-does-chemistry-quiz","title":"Dr. Doe\'s Chemistry Quiz","url":"https://glaeesas.github.io/dr-does-chemistry-quiz/index.html","image":"../Games/_covers/actual/dr-does-chemistry-quiz.jpg","desc":"Test your chemistry knowledge with Dr. Doe. Answer the quiz questions correctly and see how far you can get.","popular":false,"tags":["Puzzle","Casual"],"age":"18+"}'
assert s.count(old_dd) == 1, ('drdoe entry', s.count(old_dd))
s = s.replace(old_dd, new_dd, 1)

old_aria = 'card.setAttribute("aria-label", (game.linkOnly ? "Open " : "Play ") + title);'
new_aria = 'card.setAttribute("aria-label", (game.linkOnly ? "Open " : "Play ") + title + (game.age ? " (" + game.age + ")" : ""));'
assert s.count(old_aria) == 1, ('aria', s.count(old_aria))
s = s.replace(old_aria, new_aria, 1)

old_h3 = '''    card.appendChild(h3);
    const desc = document.createElement("div");'''
new_h3 = '''    card.appendChild(h3);
    if (game.age) {
      const age = document.createElement("span");
      age.className = "game-card-age";
      age.textContent = String(game.age);
      card.appendChild(age);
    }
    const desc = document.createElement("div");'''
assert s.count(old_h3) == 1, ('h3', s.count(old_h3))
s = s.replace(old_h3, new_h3, 1)

old_fav = '''        card.innerHTML = `
          ${imgHTML}
          <h3>${game.title}</h3>
          <div class="game-desc-overlay">${game.desc}</div>
        `;'''
new_fav = '''        const ageBadgeHTML = game.age
          ? `<span class="game-card-age">${game.age}</span>`
          : '';
        card.innerHTML = `
          ${imgHTML}
          <h3>${game.title}</h3>
          ${ageBadgeHTML}
          <div class="game-desc-overlay">${game.desc}</div>
        `;'''
assert s.count(old_fav) == 1, ('fav', s.count(old_fav))
s = s.replace(old_fav, new_fav, 1)

old_css = '''    .game-card h3 {
      margin-top: 4px;
    }
  `;'''
new_css = '''    .game-card h3 {
      margin-top: 4px;
    }
    .game-card-age {
      position: absolute;
      top: 6px;
      right: 6px;
      z-index: 4;
      padding: 2px 6px;
      border-radius: 6px;
      background: #c62828;
      color: #fff;
      font: 800 10px/1.2 system-ui, -apple-system, sans-serif;
      letter-spacing: 0.02em;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
      pointer-events: none;
    }
  `;'''
assert s.count(old_css) == 1, ('css', s.count(old_css))
s = s.replace(old_css, new_css, 1)

assert len(s) > orig_len
p.write_text(s, encoding='utf-8')

# --- index.html ---
h = Path('index.html')
hs = h.read_text(encoding='utf-8')
old_tag = 'JS/main.js?v=20261219games1'
new_tag = 'JS/main.js?v=20261219games2'
assert hs.count(old_tag) == 1, ('index tag', hs.count(old_tag))
hs = hs.replace(old_tag, new_tag, 1)
h.write_text(hs, encoding='utf-8')

# --- favorites/favorites.js ---
f = Path('favorites/favorites.js')
fs = f.read_text(encoding='utf-8')
old_card = "        card.innerHTML = `<h3>${gameTitle}</h3><p>Saved Game</p>`;\n        favoritesGrid.appendChild(card);"
new_card = """        card.innerHTML = `<h3>${gameTitle}</h3><p>Saved Game</p>`;
        if (String(gameTitle).trim().toLowerCase() === "dr. doe's chemistry quiz") {
          const age = document.createElement('span');
          age.className = 'game-card-age';
          age.textContent = '18+';
          age.style.cssText = 'position:absolute;top:6px;right:6px;z-index:4;padding:2px 6px;border-radius:6px;background:#c62828;color:#fff;font:800 10px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none;';
          card.appendChild(age);
        }
        favoritesGrid.appendChild(card);"""
assert fs.count(old_card) == 1, ('fav card', fs.count(old_card))
fs = fs.replace(old_card, new_card, 1)
f.write_text(fs, encoding='utf-8')

# --- verify data ---
s = Path('JS/main.js').read_text(encoding='utf-8')
d = json.loads(s.split('\n')[3][len('let _0xData = '):].rstrip()[:-1])
assert len(d) == 1343, len(d)
g = [x for x in d if x.get('id') == 'dr-does-chemistry-quiz']
assert len(g) == 1 and g[0].get('url') == 'https://glaeesas.github.io/dr-does-chemistry-quiz/index.html' and g[0].get('age') == '18+', g
g2 = [x for x in d if x.get('id') == 'super-star-car']
assert len(g2) == 1 and g2[0].get('url') == 'https://glaeesas.github.io/superstar-car/index.html', g2
age_count = sum(1 for x in d if x.get('age') == '18+')
assert age_count == 1, age_count
print('patched OK; games', len(d), '18+ cards', age_count)
