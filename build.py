"""Build the site pages from src/.

Run from anywhere:  python3 build.py

- site/index.html is edited by hand. It is the template: every other page
  takes its header and footer from it.
- src/*.html hold the other pages, with <!--HEAD-->, <!--HEADER--> and
  <!--FOOTER--> placeholders. This script fills them and writes site/<page>.html.
- The ?v= asset version is read from site/index.html, so a CSS or JS change
  needs the version bumped in that one file only.
- artifact/ is a preview copy for Claude's artifact viewer. It is git-ignored.
"""
import glob, os, re, shutil, sys

root = os.path.dirname(os.path.abspath(__file__))
site = os.path.join(root, 'site')


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def write(path, text):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


index = read(os.path.join(site, 'index.html'))
found = set(re.findall(r'assets/styles\.css\?v=([0-9A-Za-z]+)', index))
if len(found) != 1:
    sys.exit('build.py: site/index.html needs exactly one styles.css?v= version, found %s' % (sorted(found) or 'none'))
version = found.pop()
stale = set(re.findall(r'\?v=([0-9A-Za-z]+)', index)) - {version}
if stale:
    sys.exit('build.py: site/index.html mixes asset versions %s and %s. Bump every ?v= to the same value.' % (version, ', '.join(sorted(stale))))

header = index[index.index('<a class="skip-link"'):index.index('</header>') + len('</header>')]
footer = index[index.index('<footer'):index.index('</footer>') + len('</footer>')] + f'\n<script src="assets/site.js?v={version}" defer></script>\n<script src="assets/testimonials.js?v={version}" defer></script>'
head = f'''<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ajené Livingston">
<!--OGIMAGE-->
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F5EEE3">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&amp;family=Instrument+Serif:ital@0;1&amp;display=swap">
<link rel="stylesheet" href="assets/styles.css?v={version}">'''

for name in sorted(os.listdir(os.path.join(root, 'src'))):
    if not name.endswith('.html'):
        continue
    s = read(os.path.join(root, 'src', name))
    current = 'services.html' if name in ('partnerships.html', 'board-leadership.html', 'community-engagement.html') else name
    h = header.replace(f'<a href="{current}">', f'<a href="{current}" aria-current="{"page" if current == name else "true"}">')
    if name == 'contact.html':
        h = h.replace('<a class="btn btn--small" href="contact.html">', '<a class="btn btn--small" href="contact.html" aria-current="page">')
    stem = name[:-5]
    og = f'<meta property="og:image" content="https://ajenelivingston.com/assets/og/{stem}.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">'
    t = re.search(r'og:title" content="([^"]*)"', s)
    if t:
        og += f'\n<meta property="og:image:alt" content="{t.group(1)}">'
    if not os.path.exists(os.path.join(root, 'site', 'assets', 'og', stem + '.jpg')):
        sys.exit(f'build.py: site/assets/og/{stem}.jpg is missing. Every page needs its link preview image.')
    s = s.replace('<!--HEAD-->', head.replace('<!--OGIMAGE-->', og)).replace('<!--HEADER-->', h).replace('<!--FOOTER-->', footer)
    if '<!--HEAD-->' in s or '<!--HEADER-->' in s or '<!--FOOTER-->' in s:
        sys.exit(f'build.py: src/{name} has a placeholder that was not filled')
    write(os.path.join(site, name), s)

# Artifact copy: same files; the page itself loses its document wrapper and takes a short name.
art = os.path.join(root, 'artifact')
if os.path.exists(art):
    shutil.rmtree(art)
shutil.copytree(site, art)
p = os.path.join(art, 'index.html')
s = read(p)
s = re.sub(r'^<!doctype html>\s*<html lang="en">\s*<head>\s*', '', s)
s = s.replace('</head>\n<body>\n', '').replace('</body>\n</html>\n', '')
s = re.sub(r'<title>.*?</title>', '<title>Ajené Livingston Site</title>', s, count=1)
s = s.replace('<meta charset="utf-8">\n', '')
write(p, s)

# The preview frame drops query strings, so preview links skip ?topic= (the live site keeps it)
for f in glob.glob(os.path.join(art, '*.html')):
    write(f, re.sub(r'contact\.html\?topic=[a-z]+', 'contact.html', read(f)))

print(f'built {len(os.listdir(os.path.join(root, "src")))} pages into site/ with asset version {version}')
