"""Build the ISU journal and its display-size images from the original photo folders."""
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit
import argparse
import copy
import hashlib
import html
import http.server
import json
import re
import shutil
import threading
import time
import webbrowser

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
PHOTO_ROOT = ROOT / "assets/photos"
OUTPUT = ROOT / "_site"
SUPPORTED = {".avif", ".webp", ".jpg", ".jpeg", ".png", ".gif"}
WATCH_DIRS = ("assets", "css", "js")
BUILD_LOCK = threading.Lock()

def natural(path):
    return [int(part) if part.isdigit() else part.casefold()
            for part in re.split(r"(\d+)", path.as_posix())]

def image_files():
    return sorted((p for p in PHOTO_ROOT.rglob("*")
                   if p.is_file() and not p.is_symlink()
                   and p.suffix.lower() in SUPPORTED), key=natural)

def make_previews(albums, source):
    """Generate only the sizes used by the filmstrip, album cards and activity panels."""
    output = OUTPUT / "assets/previews"
    output.mkdir(parents=True, exist_ok=True)
    used = set()
    digests = {}

    def preview(src, size):
        original = ROOT / unquote(src)
        # Content-addressed URLs refresh when a photo is replaced under the same name.
        if original not in digests:
            digests[original] = hashlib.sha256(original.read_bytes()).hexdigest()[:20]
        target = output / f"{digests[original]}-{size}.webp"
        if target in used:
            return target.relative_to(OUTPUT).as_posix()
        if not target.exists():
            with Image.open(original) as image:
                if getattr(image, "is_animated", False):
                    return src
                image.draft("RGB", (size, size))
                ImageOps.exif_transpose(image, in_place=True)
                image.thumbnail((size, size), Image.Resampling.LANCZOS)
                if image.mode not in ("RGB", "RGBA"):
                    image = image.convert("RGBA" if image.has_transparency_data else "RGB")
                # Save only pixels and the colour profile, without camera or location metadata.
                temp = target.with_suffix(".tmp")
                image.save(temp, "WEBP", quality=82, method=4, icc_profile=image.info.get("icc_profile", b""))
                temp.replace(target)
        used.add(target)
        return target.relative_to(OUTPUT).as_posix()

    for album in albums:
        cover = album["media"][0]
        cover["thumbnail"] = preview(cover["src"], 640)
        if album["featured"]:
            cover["preview"] = preview(cover["src"], 1440)

    def backdrop(match):
        src = html.unescape(match[1])
        return 'data-backdrop="' + html.escape(preview(src, 1440), quote=True) + '"'

    source = re.sub(r'data-backdrop="(assets/photos/[^"]+)"', backdrop, source)
    for stale in output.glob("*.webp"):
        if stale not in used:
            stale.unlink()
    return source


def generate():
    files = image_files()
    folders = {}
    for path in files:
        folders.setdefault(path.parent.relative_to(ROOT).as_posix(), []).append(path)
    # The editable catalogue supplies captions, album order and featured status.
    source = (ROOT / "js/journal.js").read_text(encoding="utf-8")
    definitions = json.loads(source.split("const eventJournal = ", 1)[1].strip().removesuffix(";"))
    for album in definitions:
        album["folder"] = Path(unquote(album["media"][0]["src"])).parent.as_posix()
    known_folders = {a["folder"] for a in definitions}
    for folder in folders:
        if folder in known_folders:
            continue
        parts = Path(folder).parts
        date = re.fullmatch(r"(\d{4})-(spring|autumn)", parts[2], re.I) if len(parts) > 3 else None
        album = {"folder": folder, "title": parts[-1].replace("-", " ").replace("_", " ").title(),
                 "category": "Campus-Student life", "description": "", "featured": False, "media": []}
        if date:
            album.update(year=int(date[1]), semester=date[2].capitalize())
        definitions.append(album)

    albums = []
    for definition in definitions:
        album = copy.deepcopy(definition)
        folder = album.pop("folder")
        available = folders.get(folder, [])
        if len(available) < 2:
            continue
        previous = {unquote(m["src"]): m for m in album.pop("media", [])}
        # Keep the curated order of existing files. Number new filenames to sort them.
        indexed = {p.relative_to(ROOT).as_posix(): p for p in available}
        ordered = [key for key in previous if key in indexed]
        ordered += [p.relative_to(ROOT).as_posix() for p in available if p.relative_to(ROOT).as_posix() not in previous]
        album["media"] = []
        for index, relative in enumerate(ordered, 1):
            item = copy.deepcopy(previous.get(relative, {
                "type": "photo", "alt": album["title"] + " — photo " + str(index)
            }))
            item["src"] = quote(relative, safe="/")
            album["media"].append(item)
        if definition.get("featured") and definition.get("media"):
            glow = definition["media"][0].get("glow")
            if glow:
                album["media"][0].setdefault("glow", glow)
        albums.append(album)

    if not albums:
        raise ValueError("Keep at least two supported photos in one album before building.")
    # Fill empty featured albums from the remaining archive, up to twelve.
    featured = [a for a in albums if a.get("featured")][:12]
    for album in albums:
        if len(featured) >= min(12, len(albums)):
            break
        if album not in featured:
            featured.append(album)
    for album in albums:
        album["featured"] = album in featured

    valid_paths = {p.relative_to(ROOT).as_posix() for p in files}
    fallback = featured[0]["media"][0]["src"]
    source = (ROOT / "index.html").read_text(encoding="utf-8")
    def repair(match):
        attr, value = match[1], html.unescape(match[2])
        relative = unquote(value)
        if not relative.startswith("assets/photos/") or relative in valid_paths:
            return match[0]
        alternatives = folders.get(str(Path(relative).parent).replace("\\", "/"), [])
        replacement = quote(alternatives[0].relative_to(ROOT).as_posix(), safe="/") if alternatives else fallback
        return attr + '="' + html.escape(replacement, quote=True) + '"'
    source = re.sub(r'(src|data-backdrop)="([^"]+)"', repair, source)
    source = make_previews(albums, source)
    for tag, album in zip(("album-image", "film-next"), featured):
        item = album["media"][0]
        image = html.escape(item["preview"], quote=True)
        alt = html.escape(item["alt"], quote=True) if tag == "album-image" else ""
        source = re.sub(r'(<img id="' + tag + r'" src=")[^"]+("[^>]*?alt=")[^"]*',
                        lambda m: m[1] + image + m[2] + alt, source)
    first = featured[0]
    title = html.escape(first["title"], quote=True)
    source = re.sub(r'(<span id="album-caption">)[^<]*', lambda m: m[1] + title, source)
    source = re.sub(r'(<a [^>]*id="featured-open" aria-label="Open )[^"]*', lambda m: m[1] + title, source)
    label = " ".join(str(first.get(key, "")) for key in ("semester", "year")).strip()
    meta = " / ".join(filter(None, (first["category"], label)))
    source = re.sub(r'(<span id="album-category">)[^<]*', lambda m: m[1] + html.escape(meta), source)
    nojs = []
    for album in featured:
        media = album["media"][0]
        nojs.append('<figure><img loading="lazy" width="390" height="260" src="' +
                    html.escape(media["thumbnail"], quote=True) + '" alt="' +
                    html.escape(media["alt"], quote=True) + '"><figcaption>' +
                    html.escape(album["title"]) + " · " + str(album.get("semester", "")) + " " + str(album.get("year", "")) + '</figcaption></figure>')
    source = re.sub(r'<noscript><div class="fallback-photos">.*?</noscript>',
                    lambda m: '<noscript><div class="fallback-photos">' + "".join(nojs) +
                    '</div></noscript>', source, flags=re.S)
    OUTPUT.mkdir(exist_ok=True)
    # Synchronize the preview and remove deleted files from its generated photo tree.
    for name in ("css", "js", "assets"):
        shutil.copytree(ROOT / name, OUTPUT / name, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("photos") if name == "assets" else None)
    # Prune stale paths before copying. On Windows a case-only rename may
    # otherwise cause cleanup to delete the photo we just copied.
    output_photos = OUTPUT / "assets/photos"
    for path in sorted(output_photos.rglob("*"), reverse=True):
        if path.is_file() and path.relative_to(OUTPUT).as_posix() not in valid_paths:
            path.unlink()
        elif path.is_dir() and not any(path.iterdir()):
            path.rmdir()
    for path in files:
        destination = OUTPUT / path.relative_to(ROOT)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, destination)
    (OUTPUT / "js/journal.js").write_text("// Generated from assets/photos and the source journal.\nconst eventJournal = " +
        json.dumps(albums, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")
    (OUTPUT / "index.html").write_text(source, encoding="utf-8")
    if (ROOT / "CNAME").exists():
        shutil.copy2(ROOT / "CNAME", OUTPUT / "CNAME")
    (OUTPUT / ".nojekyll").touch()
    return len(albums), sum(len(a["media"]) for a in albums)

def snapshot():
    paths = [ROOT / "index.html", ROOT / "CNAME"]
    for directory in WATCH_DIRS:
        paths.extend(p for p in (ROOT / directory).rglob("*") if p.is_file())
    return tuple((str(p), p.stat().st_size, p.stat().st_mtime_ns) for p in sorted(paths) if p.exists())

def build():
    with BUILD_LOCK:
        albums, photos = generate()
    print(f"Built {albums} albums with {photos} photos.", flush=True)

def preview(port, open_browser=False):
    build()
    version = [0]
    state = [snapshot()]
    def watch():
        while True:
            time.sleep(1)
            try:
                new = snapshot()
                if new == state[0]:
                    continue
                # Wait until copied files stop changing.
                time.sleep(.6)
                if snapshot() != new:
                    continue
                with BUILD_LOCK:
                    generate()
                    state[0] = new
                    version[0] += 1
            except (OSError, ValueError) as error:
                print(f"Waiting for the edit to finish: {error}", flush=True)
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(OUTPUT), **kwargs)
        def log_message(self, *args):
            pass
        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            super().end_headers()
        def do_GET(self):
            route = urlsplit(self.path).path
            if route == "/__version":
                body = str(version[0]).encode()
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)
            elif route in ("/", "/index.html"):
                with BUILD_LOCK:
                    source = (OUTPUT / "index.html").read_text(encoding="utf-8")
                    token = version[0]
                live = '<script>setInterval(async()=>{try{const r=await fetch("/__version",{cache:"no-store"});if(await r.text()!==' + json.dumps(str(token)) + ')location.reload();}catch{}},1200);</script>'
                body = source.replace("</body>", live + "</body>").encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                with BUILD_LOCK:
                    del self.headers["If-Modified-Since"]
                    super().do_GET()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=watch, daemon=True).start()
    print(f"Preview ready at http://127.0.0.1:{port} — keep this window open.", flush=True)
    if open_browser:
        webbrowser.open(f"http://127.0.0.1:{port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true")
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.serve:
        preview(args.port, args.open)
    else:
        build()
