"""Cuts the icon font down to the icons the app uses (3.4 MB to a few KB).

Run after adding an icon:  pip install fonttools brotli  then  python scripts/subset-icons.py
"""
import pathlib
import re

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'node_modules/material-symbols/material-symbols-outlined.woff2'
TARGET = ROOT / 'client/src/assets/icons.woff2'

font = TTFont(SOURCE)
cmap = font.getBestCmap()
letters = {name: chr(code) for code, name in cmap.items()}
ligatures = {}
for lookup in font['GSUB'].table.LookupList.Lookup:
    for table in lookup.SubTable:
        table = getattr(table, 'ExtSubTable', table)
        if getattr(table, 'ligatures', None) is None:
            continue
        for first, options in table.ligatures.items():
            for option in options:
                word = ''.join(letters.get(g, '?') for g in [first, *option.Component])
                ligatures[word] = option.LigGlyph

# Any word in the source that is also an icon name. A few extra icons cost almost nothing.
source = ' '.join(p.read_text('utf8') for p in (ROOT / 'client/src').rglob('*.jsx'))
source += (ROOT / 'client/src/lib/format.js').read_text('utf8')
quoted = set(re.findall(r"""['"]([a-z0-9_]+)['"]""", source))
between_tags = set(re.findall(r'>\s*([a-z0-9_]+)\s*<', source))
names = sorted((quoted | between_tags) & set(ligatures))

options = subset.Options(flavor='woff2', layout_closure=False, notdef_outline=True)
options.layout_features = ['*']
subsetter = subset.Subsetter(options)
text = 'abcdefghijklmnopqrstuvwxyz0123456789_'
subsetter.populate(glyphs=[ligatures[n] for n in names], text=text)
subsetter.subset(font)
TARGET.parent.mkdir(exist_ok=True)
subset.save_font(font, TARGET, options)
print(len(names), 'icons,', TARGET.stat().st_size // 1024, 'KB:', ' '.join(names))
