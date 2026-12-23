#!/usr/bin/env python3
"""Finish a semester after its photos and data file are in place.

    python3 tools/prepare_semester.py 2026-fall

For every place in data/<semester>.json it
  - writes "sizes", the pixel size of each photo, so the contact sheet can lay
    the photos out in their own proportions before they load
  - makes img/<semester>/thumb/<id>.jpg (160 px square) if it is missing
  - reports any photo that is missing
Needs Pillow (pip install pillow).
"""
import json, os, sys
from PIL import Image, ImageOps

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sem = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
data_path = os.path.join(root, 'data', sem + '.json')
img = os.path.join(root, 'img', sem)
data = json.load(open(data_path, encoding='utf-8'))
missing = 0
for it in data['items']:
    sizes = []
    for name in it['photos']:
        p = os.path.join(img, name)
        if not os.path.exists(p):
            print('missing photo:', p); missing += 1; continue
        with Image.open(p) as im:
            sizes.append(list(im.size))
    it['sizes'] = sizes
    thumb = os.path.join(img, 'thumb', it['id'] + '.jpg')
    if sizes and not os.path.exists(thumb):
        os.makedirs(os.path.dirname(thumb), exist_ok=True)
        with Image.open(os.path.join(img, it['photos'][0])) as im:
            ImageOps.fit(im.convert('RGB'), (160, 160), Image.LANCZOS).save(thumb, quality=82)
        print('made', thumb)

text = json.dumps(data, ensure_ascii=False, indent=1)
# keep each [width, height] pair on one line
import re
text = re.sub(r'\[\s+(\d+),\s+(\d+)\s+\]', r'[\1, \2]', text)
open(data_path, 'w', encoding='utf-8').write(text + '\n')
print(len(data['items']), 'places,', missing, 'photos missing')
