#!/usr/bin/env python3
"""
MuratTv Türk Kaynakları (murattv-plugins) derleyici ve sözdizimi doğrulayıcı.
src/_core.js + src/<id>.js -> providers/<id>.js + manifest.json
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")
OUT = os.path.join(ROOT, "providers")
os.makedirs(OUT, exist_ok=True)

core = open(os.path.join(SRC, "_core.js"), encoding="utf-8").read().strip()

PROVIDERS = [
    "fullhdfilm",
    "hdfilmcehennemi2",
    "filmekseni",
    "roketdizi",
    "dizist",
    "ultrafilmizle",
    "diziyou",
    "dizilla",
    "selcukflix",
    "dizibal",
    "ddizibox",
    "diziizle",
    "filmmodu",
    "setfilmizle",
    "fullhdfilmizlesene",
    "dizipal",
    "dizisol",
    "hdfilmizle",
    "jetfilmizle",
    "siyahfilm",
    "lovefilm",
    "animecix",
    "webdramaturkey",
    "filmizlebaba",
    "ddizi",
    "dizipalhub",
    "yesilcamtv",
]

scrapers = []
errors = 0

for pid in PROVIDERS:
    src_path = os.path.join(SRC, f"{pid}.js")
    body = open(src_path, encoding="utf-8").read().strip()
    m = re.match(r"//\s*@provider\s+(\{.*\})", body)
    if not m:
        print(f"ERROR: missing @provider header in {src_path}")
        errors += 1
        continue
    meta = json.loads(m.group(1))
    header_line = m.group(0)
    code_body = body[len(header_line):].strip()

    compiled = f"{header_line}\n{core}\n\n/* === {meta['name']} === */\n{code_body}\n"
    out_path = os.path.join(OUT, f"{pid}.js")
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(compiled)

    chk = subprocess.run(["node", "--check", out_path], capture_output=True, text=True)
    if chk.returncode != 0:
        print(f"SYNTAX ERROR in {pid}.js:\n{chk.stderr}")
        errors += 1
    else:
        print(f"OK  {pid:20s} ({len(compiled):6d} B) -> {meta['name']} ({','.join(meta['types'])})")

    scrapers.append({
        "id": meta["id"],
        "name": meta["name"],
        "description": meta["description"],
        "version": meta["version"],
        "author": "MuratTv",
        "supportedTypes": meta["types"],
        "filename": f"providers/{pid}.js",
        "enabled": True,
        "formats": ["m3u8", "mp4"],
        "logo": f"https://www.google.com/s2/favicons?domain={meta['domain']}&sz=128",
        "contentLanguage": ["tr"],
    })

if errors:
    sys.exit(1)

manifest = {
    "name": "MuratTv Türk Kaynakları",
    "version": "2.3.0",
    "author": "MuratTv",
    "description": "Çökme korumalı, dinamik alan adlı MuratTv Türkçe film, dizi ve anime kaynakları (27 sağlayıcı).",
    "scrapers": scrapers,
}
with open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)
    f.write("\n")

print(f"\nBuilt {len(scrapers)} providers + manifest.json (v{manifest['version']}) cleanly.")
