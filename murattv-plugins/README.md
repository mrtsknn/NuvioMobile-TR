# MuratTv Türk Kaynakları v2.0 (Nuvio biçimi)

Çökme korumalı, dinamik alan adlı, tamamen cihazda (QuickJS / Hermes) çalışan MuratTv Türkçe film ve dizi kaynakları.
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

## Sağlayıcılar (15 / 15 Telefonda Doğrulandı)

| Kaynak | Tür | Oynatıcı |
| --- | --- | --- |
| FullHDFilm | Film | Laravel API + videoseyred / hdload (HLS) |
| HDFilmCehennemi2 | Film, dizi | Laravel API + vidload / vidmoly (HLS) |
| FilmEkseni | Film | Laravel API + eksenload (HLS) |
| RoketDizi | Film, dizi | PBKDF2/AES + pichive (HLS) |
| Dizist | Dizi | pichive (HLS) |
| UltraFilmizle | Film | `hdultrafilm.com` + hotstream bePlayer AES (HLS) |
| DiziYou | Dizi | Doğrudan 1080p HLS + otomatik TR Dublaj + VTT |
| Dizilla | Dizi | Next.js JSON-LD + pichive (HLS) |
| SelcukFlix | Film, dizi | Next.js + PBKDF2/AES + pichive (HLS) |
| DiziBal | Film, dizi | `/ara/oneri` + Pilavyer (HLS) |
| DiziBox | Film, dizi | `/ara/oneri` + Pilavyer (HLS) |
| DiziIzle | Dizi | `/ara/oneri` + Pilavyer (HLS) |
| FilmModu | Film | `filmmodu2.live` + Pilavyer (HLS) |
| SetFilmİzle | Film, dizi | `stf_live_search` + SetPlay XOR (HLS) |
| FullHDFilmizlesene | Film | `scx` ROT13/Base64 + RapidVid `_p8` / FirePlayer (HLS) |
