# Meridyen Varlık · Araştırma Masası (PWA)

Bu, Claude.ai'de oluşturduğumuz hisse araştırma uygulamasının **bağımsız, ana ekrana eklenebilir** sürümüdür. Claude.ai'nin artifact ortamı dışında çalışır; bu yüzden iki ek parça eklendi:

1. **PWA kabuğu** — `manifest.json`, `sw.js` (service worker) ve uygulama ikonları. Bunlar sayesinde tarayıcıdan "Ana ekrana ekle" dediğinde gerçek bir uygulama gibi ikon + tam ekran açılır.
2. **`/api/research` sunucu fonksiyonu** — Anthropic'in API'si tarayıcıdan doğrudan çağrılamaz (CORS) ve API anahtarının istemci koduna asla konmaması gerekir. Bu küçük sunucu fonksiyonu anahtarı kendi tarafında (ortam değişkeni olarak) tutup isteği Anthropic'e iletir. **Bu parça olmadan uygulamadaki "Araştırmayı başlat" çalışmaz.**

## Kurulum (yerelde deneme)

```bash
npm install
npm run dev
```

Not: yerelde `npm run dev` ile API anahtarı olmadan açılır ama araştırma butonu çalışmaz — `/api/research` yalnızca Vercel'e deploy edilince (veya `vercel dev` ile yerelde) aktif olur.

## Yayına alma (Vercel — önerilen, ücretsiz)

1. Bu klasörü bir GitHub reposuna yükle (veya doğrudan `vercel` CLI ile deploy et).
2. [vercel.com](https://vercel.com) üzerinden "New Project" → reponu seç → Vercel otomatik olarak Vite projesini tanıyacaktır (build ayarları zaten `vercel.json` içinde tanımlı).
3. Deploy etmeden önce **Project Settings → Environment Variables** kısmına şunu ekle:
   - **Key:** `ANTHROPIC_API_KEY`
   - **Value:** kendi Anthropic API anahtarın ([console.anthropic.com](https://console.anthropic.com) üzerinden alınır)
4. Deploy et. Sana `https://senin-projen.vercel.app` gibi bir adres verecek.
5. Bu adresi telefonunda Safari/Chrome'da aç → paylaş menüsünden **"Ana Ekrana Ekle"** → artık ikonlu, tam ekran bir "uygulaman" var.

## Güvenlik notu — ÖNEMLİ

`/api/research` herkese açık bir uç nokta. Eğer bu adresi (veya uygulamanın linkini) başkalarıyla paylaşırsan, onlar da senin API anahtarınla istek atabilir ve faturana yansır. Sadece kişisel kullanım için:

- Linki kimseyle paylaşma, veya
- Vercel'in "Password Protection" özelliğini (Pro plan) ya da basit bir paylaşılan-secret kontrolünü `/api/research.js` içine ekle (örn. istekte özel bir header bekleyip eşleşmezse 401 dön).

## Diğer barındırma seçenekleri

Vercel yerine **Netlify** kullanmak istersen: `api/research.js` dosyasını Netlify Functions formatına (`netlify/functions/research.js`, `exports.handler = async (event) => {...}`) çevirmen gerekir — mantık aynı, sadece dosya/export şekli değişir. İstersen bu dönüşümü de hazırlarım.

## Bilinen sınırlar

- İlk derlemede tek JS paketi ~565 KB (gzip ~163 KB) — recharts kütüphanesinden kaynaklanıyor. Çalışır ama isteğe bağlı olarak kod bölme (code-splitting) ile küçültülebilir.
- PDF dışa aktarma (`window.print()`) gerçek bir telefon tarayıcısında/standalone PWA modunda biraz farklı davranabilir; en tutarlı sonuç için Chrome'da denenmesi önerilir.
- Bu, yatırım tavsiyesi veren bir araç değildir; tüm raporlar eğitim/araştırma amaçlıdır.
