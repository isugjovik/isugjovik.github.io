# Updating the Photo Journal

Double-click `Preview website.cmd` in the website folder. It opens the local site at
http://127.0.0.1:8765. Keep the window open while you edit. The launcher uses Python 3.10 or later and installs Pillow if needed.
For a manual setup, run `python -m pip install Pillow==12.3.0` once.

Add or remove photos in `assets/photos` in the project folder. The preview refreshes
automatically after the files finish copying. Opening the source `index.html` directly
shows the saved catalogue. Use the launcher to see folder changes as you make them.

- Use JPG, JPEG, PNG, WebP, AVIF or GIF. Convert HEIC and camera RAW files first.
- Drop photos into an existing event folder. The original order stays first, followed by
  new photos in natural filename order. The first surviving image becomes the cover.
- Delete a photo to remove it from the journal. Albums appear once they have at least two photos.
  If a featured album drops below two photos, another available album takes its place.
- For a new event, create a folder such as `assets/photos/2026-autumn/welcome-bbq`.
  The folder names provide the title and date. New albums start under Campus-Student life.

The build creates 640 px album covers and 1440 px filmstrip images in
`_site/assets/previews`. The viewer uses the original photos. The build reuses
the previews until the photo changes. Share an album using **Copy link** in
the viewer. The link uses the album folder, so keep that folder name stable.

## Publishing

Commit the project changes, including `.github/workflows/pages.yml` and
`scripts/gallery.py`, and push to GitHub. In the repository's Settings → Pages,
select GitHub Actions as the publishing source once. If the first push happened
before switching sources, run the workflow manually from Actions.

Future pushes to master automatically build the site from the photo folders and publish
it. Additions and deletions both need to be included in the commit. The workflow reads
the existing captions and featured selections from `js/journal.js`. New photos get
a label based on the album name and photo number.

You can also run `python scripts/gallery.py` for a one-time build. The generated site
is in `_site`. The build stops if the entire archive is empty.

## Web analytics

For internal website statistics, log in at [ISU Gjøvik on GoatCounter](https://isugjovik.goatcounter.com/).
Keep dashboard access restricted to logged-in users. Use the dashboard to review daily
visits, page views, traffic sources, album openings and clicks on Connect and social links.
WhatsApp clicks are counted once the invite is active. Local previews are excluded.
