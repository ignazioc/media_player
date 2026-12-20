# Media Player

A personal self-hosted video player built as a vibe coding exercise with [Claude](https://claude.ai). The entire app — frontend, backend API, and database — lives in a single [Astro](https://astro.build) SSR project.

## Screenshots

**Browse**
![Browse view](docs/SCR-20260314-hgja.png)

**Bookmarks**
![Bookmarks view](docs/SCR-20260314-hgma.png)

## Features

- Browse your video library through a card-based grid UI
- Folder poster images (`poster.png`) shown as thumbnails
- Video thumbnails auto-generated via a script (FFmpeg)
- Bookmark folders for quick access
- Video playback with HTTP range request support (seeking works)
- Watch progress saved every 5 seconds — resume from where you left off
- "Continue Watching" section on the homepage
- Dark theme
- Save selected lessons for offline playback, with a Downloads page and local watch progress

## Offline viewing on iPhone (prototype)

Serve the app over trusted HTTPS. In Safari, use **Share → Add to Home Screen**,
then open that Home Screen app before downloading. Browser and installed-app storage
can differ, so use the same app to download and watch.

Open a lesson and tap **Save offline**. Keep the app open until it says **Saved offline**.
The **Downloads** page lists saved lessons with their course name, thumbnail (or app
icon when unavailable), size, and watch progress. It opens offline and plays local
copies with seeking and resume. Downloads start from their own local watch history;
progress is not synchronized to the server in this first version. **Remove download**
keeps that history; **Mark as never watched** resets it on this device.

Only selected lessons are downloaded, never the full library. Downloads stream into
the browser's private filesystem. Missing, canceled, or incomplete downloads are not
marked ready; a force-quit can leave an incomplete entry that can be removed or retried.
Storage persistence is requested but not guaranteed. Clearing website data removes
both downloads and local history. Test the desired lessons in airplane mode before travel.

The service worker caches only the offline interface and its assets. When changing
those assets, bump `SHELL_CACHE` in `public/sw.js` so installed apps receive the new
version; updating the interface does not delete downloaded videos or watch history.

Validation: `npm test` checks download integrity, cancellation, failure cleanup,
local thumbnails, and history preservation. `npm run build` builds the offline pages.
Local browser testing also verified playback and reopening after stopping an isolated
server. Actual iPhone Home Screen installation, storage persistence, and airplane-mode
reopening still require device testing.

## Tech stack

- [Astro](https://astro.build) SSR with the Node adapter
- JSON file for persistence (`data/data.json`)
- Node.js built-ins for filesystem access and video streaming
- FFmpeg for thumbnail generation (external, run manually)

## Project structure

```
media_player/
├── library/          # Put your videos here (subdirectories supported)
├── thumbs/           # Generated thumbnails (mirrors library/ structure)
├── data/             # JSON data store (auto-created on first run)
├── scripts/
│   └── generate_thumbnails.py
├── src/
│   ├── lib/db.ts
│   ├── pages/
│   │   ├── index.astro         # Homepage: Continue Watching + Bookmarks
│   │   ├── browse.astro        # Filesystem browser
│   │   ├── bookmarks.astro     # Bookmarked folders
│   │   ├── watch.astro         # Video player
│   │   └── api/                # REST API routes
│   └── components/
└── public/
    └── styles/global.css
```

## Docker

The easiest way to run the media player. The image includes FFmpeg and Python so thumbnail generation works out of the box.

### Quick start

```bash
# Create the folders Docker will mount
mkdir -p library thumbs data

# Copy your videos into library/
# Then start the container
docker compose up -d
# → http://localhost:3000
```

### Generate thumbnails

```bash
# Thumbnails (one frame per video, stored in thumbs/)
docker compose exec media-player python3 scripts/generate_thumbnails.py

# Poster images (auto-generated cover art for each folder)
docker compose exec media-player python3 scripts/generate_posters.py
```

Re-run these whenever you add new videos. Existing files are skipped automatically.

The `library/`, `thumbs/`, and `data/` directories are mounted from the host, so thumbnails and posters persist across container restarts and image updates.

---

## Manual setup

### Requirements

- Node.js >= 22
- Python 3 (for thumbnail generation)
- FFmpeg (for thumbnail generation)

### Install

```bash
npm install
```

### Add your videos

Copy or symlink your video files into the `library/` folder. Subdirectories are fully supported.

Optionally add a `poster.png` inside any folder to use it as the folder thumbnail.

### Generate thumbnails

```bash
python3 scripts/generate_thumbnails.py
```

Re-run this whenever you add new videos. Existing thumbnails are skipped automatically.

Options:

```bash
# Capture frame at a specific timestamp (default: 10s)
python3 scripts/generate_thumbnails.py --timestamp 30

# Force regeneration of all thumbnails
python3 scripts/generate_thumbnails.py --force

# Custom paths
python3 scripts/generate_thumbnails.py --library /path/to/library --thumbs /path/to/thumbs
```

### Run (development)

```bash
npm run dev
# → http://localhost:3000
```

### Run (production)

```bash
npm run build
node dist/server/entry.mjs
```

Always run from the project root so the `data/`, `library/`, and `thumbs/` paths resolve correctly.

## Notes

- No authentication — designed for personal use on a private network
- Video formats supported: `.mp4`, `.mkv`, `.mov`, `.avi`, `.webm`, `.m4v`, `.flv`, `.ts`, `.wmv`
- The app only serves files inside the `library/` folder — no access to the rest of the filesystem
