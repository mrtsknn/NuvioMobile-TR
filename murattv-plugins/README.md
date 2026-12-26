# MuratTv Türk Kaynakları v2.3 (Nuvio biçimi)

Çökme korumalı, dinamik alan adlı, tamamen cihazda (QuickJS / Hermes) çalışan MuratTv Türkçe film, dizi ve anime kaynakları.
Yalnızca `fetch` ve (gereken kaynaklarda) `CryptoJS` kullanır; sıfır dış paket bağımlılığı vardır.

Depo adresi:

```
https://raw.githubusercontent.com/mrtsknn/NuvioMobile-TR/tr/murattv-plugins/manifest.json
```

## Çökme Korumalı Mimari (`src/_core.js` + `build.py`)

- **Hata kalkanı (`safeProvider`):** Senkron `try/catch`, asenkron `.catch()` ve **22 sn** genel zaman aşımı ile hiçbir eklenti QuickJS motorunu çökertmez veya kilitlemez.
- **İstek zaman aşımı (`reqFull`):** Her `fetch` çağrısı **8,5 sn** ile sınırlıdır; ölü ayna/CDN taramayı bekletmez.
- **Dinamik alan adı çözümleme (`resolveDomain`):** Önce bu depodaki `domains.json` + `cdn.izlelan.com/domains.json` paralel okunur, HTTP 301/302 yönlendirmeleri (`r.url`) otomatik izlenir; alan adı değişince uygulama güncellemesi gerekmez.
- **Çıktı doğrulama (`sanitizeStreams`):** Geçersiz/boş/HTML/YouTube adresleri ayıklanır, yalnızca gerçek medya bağlantıları döner.
- **Derleme denetimi (`python build.py`):** `src/_core.js` + `src/<id>.js` → `providers/<id>.js` üretilir ve her dosya `node --check` ile sözdizimi doğrulamasından geçer.

## Sağlayıcılar (27)

| Kaynak | Tür | Oynatıcı |
| --- | --- | --- |
| FullHDFilm | Film | Laravel API + videoseyred / hdload (HLS + altyazı) |
| HDFilmCehennemi2 | Film, dizi | Laravel API + vidload / vidmoly (HLS + altyazı) |
| FilmEkseni | Film | Laravel API + eksenload (HLS + altyazı) |
| RoketDizi | Film, dizi | PBKDF2/AES + pichive (HLS + altyazı) |
| Dizist | Dizi | pichive (HLS + altyazı) |
| UltraFilmizle | Film | `hdultrafilm.com` + hotstream bePlayer AES (HLS) |
| DiziYou | Dizi | Doğrudan 1080p HLS + otomatik TR Dublaj + VTT |
| Dizilla | Dizi | Next.js JSON-LD + pichive (HLS + altyazı) |
| SelcukFlix | Film, dizi | Next.js + PBKDF2/AES + pichive (HLS + altyazı) |
| DiziBal | Film, dizi | `/ara/oneri` + Pilavyer (HLS) |
| DiziBox | Film, dizi | `/ara/oneri` + Pilavyer (HLS) |
| DiziIzle | Dizi | `/ara/oneri` + Pilavyer (HLS) |
| FilmModu | Film | `filmmodu2.live` + Pilavyer (HLS) |
| SetFilmİzle | Film, dizi | `stf_live_search` + SetPlay XOR (HLS + altyazı) |
| FullHDFilmizlesene | Film | `scx` ROT13/Base64 + RapidVid `_p8` / FirePlayer (HLS + altyazı) |
| DiziPal | Film, dizi | `/ara` + `embed.php` JSON (HLS) |
| DiziSol | Film, dizi | Doğrudan TMDB API + CDN / pichive (HLS + TR/EN altyazı) |
| HDFilmIzle | Film, dizi | `hdfilmizle.best` `/ajax/videosrc` çift sesli (HLS + TR/EN altyazı) |
| JetFilmIzle | Film | `jetfilmizle.ink` + Pilavyer (HLS) |
| SiyahFilm | Film | `siyahfilmizle.vip` (numaralı adresler dahil) + Videoseyred / Vidmoly (HLS + altyazı) |
| LoveFilm | Film | `lovefilmizle.net` (numaralı adresler dahil) + Videoseyred / Vidmoly (HLS + altyazı) |
| AnimeciX | Anime (dizi) | `animecix.tv` API + Tau Video (1080p/720p MP4) |
| WebDramaTurkey | Film, dizi | `webdramaturkey2.com` + WDT FirePlayer / Vidmoly (HLS) |
| YesilcamTV | Yerli film (yıl kontrolü) | `yesilcamtv.com.tr` + Rumble / Vidmoly (HLS) |
| FilmİzleBaba | Film | `filmizlebabam.live` `/ara/oneri` + Pilavyer (HLS) |
| DDizi | Dizi | `ddizici3.online` `/ara/oneri` + Pilavyer (HLS) |
| DiziPalHub | Dizi | `ddizipal2.fit` `/ara/oneri` + Pilavyer (HLS) |
