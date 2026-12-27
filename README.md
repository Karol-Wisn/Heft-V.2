# Heft

A note app for school: handwriting, typed notes, worksheets, courses, deadlines and linked notes.
Works offline, without an account or subscription. Plain HTML, CSS and JavaScript, no build step.

**On this PC:** double-click `Start Heft.bat`.

**On a tablet or phone:** the folder has to be on an https web address (for example GitHub Pages).
Open that address in Chrome and choose "Install app". Notes never go to that address; they stay on the device.

**Between devices:** Settings > Save backup, then Load backup on the other device. Backups are merged;
for each page the newer version wins.

**After changing the code:** raise `VERSION` in `sw.js`, otherwise devices keep showing the old version.

| File | What it does |
| --- | --- |
| `js/editor.js` | Handwriting editor |
| `js/render.js` | Draws pages and ink |
| `js/scan.js` | Worksheet photos: corners, perspective, split, shadows |
| `js/pdf.js` | PDF import and export |
| `js/typed.js`, `js/richtext.js` | Typed notes and formatting |
| `js/home.js` | Home screen, courses, deadlines, links |
| `js/backup.js`, `js/db.js` | Backup and storage |

PDF reading uses Mozilla PDF.js (Apache 2.0, see `vendor/PDFJS-LICENSE`).
