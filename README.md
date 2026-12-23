# Ways of Seeing — Ankara

A growing public map of images in Ankara, photographed and read by students of
FA 171 Introduction to Art, Design and Culture I at Bilkent University.

Live at https://waysofseeing.efealpay.com

## How the site is built

Plain static files, no build step. GitHub Pages serves them as they are.

- `index.html`, `style.css`, `app.js`: the page
- `vendor/`: MapLibre GL JS and supercluster (copied in, no CDN)
- `tools/prepare_semester.py`: records photo sizes and makes missing thumbnails
- `data/semesters.json`: the list of semesters shown in the filter
- `data/<semester>.json`: one file per semester, one entry per place
- `img/<semester>/`: photos (`<id>-1.jpg`, `<id>-2.jpg`, …) and `thumb/<id>.jpg` (160 px, used on the map pins)

## Two views

- **Map** (the opening view): photo pins, stacks that show their contents when you point at or tap them, and a side list.
- **Contact sheet**: every photo in its own proportions with title, opening lines and place.
  Direct link: `waysofseeing.efealpay.com/#contact-sheet`

Semester, idea and search apply to both. Search covers titles, places, ideas and full texts, and ignores
Turkish accents (`kavaklidere` finds Kavaklıdere).

## Colours

The palette follows the course presentations: black ground, white type and yellow `#FFD400` for whatever is
active or highlighted. The page opens dark; the sun/moon button switches to light, and the browser remembers
the choice. Yellow is never used for an idea. All colours are at the top of `style.css`, once for each mode.

When `style.css` or `app.js` changes, raise the `?v=` number in `index.html` so returning visitors get the new files.

## Adding a new semester

1. Collect that semester's submission PDFs in one folder.
2. For each submission, leave out anyone who wrote "Not for the map".
3. Remove names, student IDs and course headers from the texts.
4. Strip photo metadata and blur recognisable people.
5. Add `data/<semester>.json` and `img/<semester>/` (photos at about 900 px on the long side, a 160 px square `thumb/<id>.jpg` per place, and optional sharper copies up to 1800 px in `full/` for the full-screen view; without one, full screen uses the 900 px photo), then add the semester to `data/semesters.json`:

```json
[
  {"id": "2026-fall",   "label": "Fall 2026",   "file": "data/2026-fall.json"},
  {"id": "2027-spring", "label": "Spring 2027", "file": "data/2027-spring.json"}
]
```

6. Run `python3 tools/prepare_semester.py <semester>`. It adds each photo's pixel size (`sizes`) to the data file, which the contact sheet needs for its layout.

## One place in a semester file

```json
{
  "id": "fa171-f26-01",
  "semester": "2026-fall",
  "course": "FA 171",
  "concept": "CM",
  "title": "Street direction signs covered in stickers",
  "place": "John F. Kennedy Street, Kavaklıdere",
  "lat": 39.9086,
  "lng": 32.8567,
  "loc": "gps",
  "photos": ["fa171-f26-01-1.jpg"],
  "sizes": [[506, 900]],
  "text": "Paragraph one.\n\nParagraph two."
}
```

- `concept`: `WS` ways of seeing, `CM` context and meaning, `GZ` the gaze,
  `MON` monument / counter-monument, `OT` another lens
- `loc`: `gps` (student's coordinates), `approx` (student said approximate),
  `landmark` (placed at the named landmark), `campus` (no coordinates; approximate spot on campus)
- `id`: unique across all semesters; it is also the shareable link, e.g. `waysofseeing.efealpay.com/#fa171-f26-01`

Texts are the students' own writing, published without names. Base map: OpenFreeMap, © OpenMapTiles, data © OpenStreetMap contributors.
