# Aleyin Kitaplığı

Aleyna için hazırlanmış Türkçe bir okuma günlüğü. Kitaplarını listeye veya 3B rafa ekleyebilir, okuma durumunu ve sayfalarını takip edebilir, puan ve not bırakabilirsin. Kitap araması Türkçe baskılara öncelik veren Open Library üzerinden çalışır. Kataloğa ek olarak kitap bilgilerini elle de girebilirsin.

Okuma hedefi, **Okundu** durumundaki kitapları sayar. Hedef değiştiğinde kitaplar korunur. Kayıtlar aynı site adresinde ve aynı tarayıcıda saklanır. Tarayıcıdaki site verileri silinirse kayıtlar da silinir.

## Yerelde çalıştırma

Node.js 24 ile:

```sh
npm ci
npm run dev
```

`npm run build` ile üretim dosyaları `dist/` klasörüne çıkar. `npm run preview` üretim çıktısını yerelde sunar. Vercel’de Vite proje türü ve `dist` çıktı dizini kullanılır.

## Kaynak ve lisans

Uygulama, Güldeniz Bektaş’ın [Folio](https://github.com/GuldenizBektas/folio-digital-library) projesini temel alır. 3B sahne Three.js ile çizilir. Kitap verileri ve kapaklar [Open Library](https://openlibrary.org/) üzerinden gelir.

[MIT Lisansı](LICENSE)
