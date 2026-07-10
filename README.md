# Ödeme Takip (Telegram Entegrasyonlu)

Şirket ödemelerini (kredi kartı, çek, elden, diğer) takip eden ve vade tarihi yaklaşınca
Telegram üzerinden otomatik hatırlatan bir web uygulaması. Node.js/Express + SQLite ile yazıldı,
tek sunucuda çalışacak şekilde tasarlandı.

## Özellikler

- Ödeme türleri: kredi kartı (taksitli), çek, elden, diğer — taksitli ödemelerde otomatik vade üretimi
- Vade bazlı ödendi/ödenmedi takibi, ödenmiş kayıtlar için düzenleme/silme kısıtlamaları (finansal bütünlük)
- Panel: geciken ve önümüzdeki 7 gün özetleri
- **Telegram bildirimleri:**
  - Tekil vade hatırlatma (vadeden N gün önce, ayarlanabilir — varsayılan 3/1/0 gün)
  - Günlük özet mesajı (Bugünün Ödemeleri / Geciken Ödemeler / Bu Haftanın Ödemeleri) — her gün 08:00
  - Haftalık plan mesajı (haftanın tüm vadeleri, gün gün) — her Pazartesi 08:15
- Excel/CSV dışa aktarım (filtrelerle uyumlu, Türkçe karakter destekli)
- Mobil uyumlu arayüz (Tailwind CSS, derlenmiş — CDN bağımlılığı yok)
- Kalıcı (dosya tabanlı) oturum yönetimi — sunucu yeniden başlasa da oturumlar korunur

## Teknolojiler

Node.js, Express, EJS, better-sqlite3, node-cron, Tailwind CSS, Telegram Bot API

## Kurulum

```bash
npm install
cp .env.example .env   # gerekirse SESSION_SECRET / TELEGRAM_BOT_TOKEN doldur
npm run init-db        # admin / admin123 kullanıcısı oluşturur
npm start
```

Uygulama `http://localhost:3000` adresinde çalışır.

## Telegram Bildirimleri

1. Telegram'da **@BotFather** ile yeni bir bot oluştur, verdiği token'ı `.env` dosyasındaki `TELEGRAM_BOT_TOKEN` alanına yaz.
2. Bota (veya bota eklediğin gruba) bir mesaj gönder.
3. Tarayıcıda `https://api.telegram.org/bot<TOKEN>/getUpdates` adresini aç, dönen JSON içindeki `chat.id` değerini bul.
4. Uygulamada **Ayarlar** sayfasına gir, bu ID'yi `Telegram Chat ID` alanına yapıştır ve kaydet.
5. Ayarlar sayfasındaki test butonlarıyla anlık deneme yapabilirsin: "Vade hatırlatmayı şimdi test et",
   "Günlük özeti şimdi gönder", "Haftalık planı şimdi gönder". Otomatik zamanlamalar:
   `src/services/reminder.js` (tekil vade, her gün 09:00) ve `src/services/digest.js`
   (günlük özet 08:00, haftalık plan Pazartesi 08:15).

## Excel/CSV Dışa Aktarım

Ödemeler sayfasındaki "Excel'e Aktar" butonu, o an uygulanan filtrelerle (tür/durum) uyumlu bir CSV
dosyası indirir (`;` ayraçlı, UTF-8 BOM'lu — doğrudan Excel'de Türkçe karakterlerle açılır).

## Production'a Deploy (Railway / Render)

Bu uygulama SQLite dosya veritabanı kullanır, bu yüzden **kalıcı disk (persistent volume)** şart —
aksi halde her yeniden başlatmada/deploy'da tüm ödeme verisi silinir.

### Railway (önerilen — ücretsiz deneme kredisiyle başlanabilir)

1. Railway'de yeni proje oluştur, bu repoyu bağla (Nixpacks otomatik algılar, `railway.json` build/start ayarlarını içerir).
2. Servise bir **Volume** ekle, mount path: `/app/data`. (`src/db/db.js` veritabanını proje kökündeki `data/` klasörüne yazar; Nixpacks'te uygulama kökü `/app` olduğu için bu yol eşleşir.)
3. Environment Variables kısmına ekle: `SESSION_SECRET` (rastgele uzun bir değer), `TELEGRAM_BOT_TOKEN`, `NODE_ENV=production`.
4. Deploy sonrası bir kerelik: Railway CLI ile `railway run npm run init-db -- <kullanici> <sifre>` çalıştırıp gerçek bir admin hesabı oluştur (varsayılan `admin/admin123`'ü canlıda kullanma).
5. Custom domain bağlamak istersen Railway ayarlarından ekleyebilirsin.

**Maliyet notu:** Railway'in ücretsiz katmanı sınırlı deneme kredisi üzerinden çalışır (aylık sabit ücretsiz plan yok); kredi bitince ~5$/ay civarı Hobby plana geçmen gerekir. Volume (kalıcı disk) için bu şart.

### Render

Render'da **Persistent Disk özelliği sadece ücretli (Starter ve üzeri) planlarda** var. Free planda
disk eklenemez ve container her uyanışta/deploy'da sıfırdan başlar — yani ödeme verisi kaybolur.
Bu yüzden Render'ı yalnızca kısa süreli/veri kaybı sorun olmayan bir demo için, ya da doğrudan
Starter plana geçerek kullan. `render.yaml` dosyası Starter plan + 1GB disk varsayımıyla hazırlandı;
"Blueprint" olarak içe aktarıp ortam değişkenlerini (`TELEGRAM_BOT_TOKEN` vb.) doldurman yeterli.

### Şirket sunucusuna geçiş

Sunum sonrası şirketin kendi fiziksel sunucusuna taşırken: `data/` klasörünü olduğu gibi kopyala
(SQLite dosyası + session'lar), `.env` dosyasını sunucuda yeniden oluştur, `npm install` (bu otomatik
olarak `npm run build:css` çalıştırır) ve `npm start` ya da PM2 ile çalıştır, Nginx ile ters proxy +
Let's Encrypt SSL ekle.

## Güvenlik Notu

`npm run init-db` varsayılan olarak `admin / admin123` kullanıcısı oluşturur — bu sadece yerel
geliştirme içindir. Gerçek/production ortamında mutlaka `npm run init-db -- <kullanici> <guclu-sifre>`
ile kendi hesabını oluştur ve `.env` dosyasındaki `SESSION_SECRET` değerini rastgele, uzun bir
değerle değiştir. `.env` ve `data/` klasörü (SQLite dosyası, oturumlar) `.gitignore` ile bu repodan
hariç tutulmuştur; gerçek ödeme verisi bu repoda bulunmaz.

## Sonraki Adımlar (MVP sonrası)

- Rol bazlı yetkilendirme (admin/kullanıcı ayrımı)
- Kullanıcı bazlı Telegram chat id / bildirim tercihleri
- WhatsApp entegrasyonu
