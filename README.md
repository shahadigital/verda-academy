# VERDA funnel — 5 offerli landing + Telegram bot + Meta Conversions API

Reklama → offer sayti → "Bepul videoni ko'rish" → Telegram bot (start / video / kontakt / sotuv). Har bir qadam Meta Ads Manager'da kampaniya, ad set va reklama kesimida ko'rinadi.

## Sahifalar (offerlar)

| URL | Offer (og'riq) |
|---|---|
| `/boshqaruv` | Siz 3 kun yo'q bo'lsangiz kompaniya to'xtaydimi? (4 bosqichli boshqaruv) |
| `/qoidalar` | Bir gapni har kuni qayta-qayta aytishdan charchadingizmi? (ichki qoidalar) |
| `/xodimlar` | Xodimlar faqat siz qarab turganda ishlaydimi? (vazifa, hisobot, nazorat) |
| `/vaqt` | Kuniga 12 soat ishlaysiz, biznes o'smayapti? (rahbar vaqti, delegatsiya) |
| `/bonus` | Eng yaxshi xodimlar ketib qolyapti? (rag'bat va o'sish qoidasi) |

Matnlar `offers.json` da. Yangi offer qo'shish uchun bitta blokni nusxalab, kalitini (URL) va `code` harfini o'zgartiring. Bir offerni boshqa botga yo'naltirish kerak bo'lsa, unga `"bot": "BoshqaBot"` qo'shing.

## Serverga o'rnatish (Ubuntu 22/24, Node 22.13+)

```bash
# 1. Node va pm2
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx
sudo npm i -g pm2

# 2. Kod
sudo mkdir -p /opt/verda-funnel && sudo chown $USER /opt/verda-funnel
cd /opt/verda-funnel   # arxivni shu yerga oching
npm ci --omit=dev
cp .env.example .env && nano .env   # META_CAPI_TOKEN, BOT_SECRET, ADMIN_KEY

# 3. Ishga tushirish
pm2 start server.js --name verda-funnel --node-args="--no-warnings" && pm2 save && pm2 startup
curl localhost:3000/health   # {"ok":true,"pixel":true,"capi":true}
```

### nginx + HTTPS

```nginx
server {
  server_name DOMEN www.DOMEN;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/verda /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d DOMEN
```

`X-Forwarded-For` majburiy, aks holda Meta'ga mijozning emas, serverning IP manzili ketadi. Agar Cloudflare ishlatilsa, `CF-Connecting-IP` ni real IP sifatida sozlang.

IPv6: domen DNS'ida AAAA yozuv bo'lsa, server mijozning IPv6 manzilini yuboradi. Meta shuni tavsiya qiladi.

## Meta sozlamalari (bir marta)

1. **CAPI token**: Events Manager → *Verda akademiya* (1476048081124780) → Settings → Conversions API → *Generate access token*. Uni `.env` dagi `META_CAPI_TOKEN` ga qo'ying. Tokenni chatga yoki botga yubormang.
2. **Domen**: Business Settings → Brand safety → Domains → domenni qo'shib, tasdiqlang (DNS TXT yoki meta-tag).
3. **Test**: `BOT_INTEGRATION.md` dagi "Tekshirish" bo'limi.
4. **Custom conversions** (birinchi voqealar kelgach): `BotClick`, `VideoWatched` (step=1), `VideoWatched` (step=3) — Ads Manager ustunlarida ko'rinishi uchun.

## Reklama URL'i

Har bir reklamada **Website URL**: `https://DOMEN/qoidalar` (offerga qarab).
**URL parameters** maydoniga aynan shuni qo'ying:

```
utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&cid={{campaign.id}}&asid={{adset.id}}&aid={{ad.id}}&pl={{placement}}&site={{site_source_name}}
```

Shunda `/admin` hisobotida har bir lead qaysi kampaniya / auditoriya / videodan kelgani nom bilan ko'rinadi. Ads Manager esa o'zi `fbclid` orqali bog'laydi.

## Voqealar xaritasi

| Qadam | Meta voqeasi | Manba | Ads Manager ustuni |
|---|---|---|---|
| Sayt ochildi | `PageView`, `ViewContent` | Pixel + CAPI (dedup) | Content views |
| Tugma bosildi | `BotClick` (custom) | Pixel + CAPI (dedup) | Custom conversion |
| Botda Start | `CompleteRegistration` | CAPI (bot → server) | Registrations completed |
| Video ko'rildi | `VideoWatched` (custom, step) | CAPI | Custom conversion |
| Kontakt qoldirdi | `Lead` | CAPI | Leads (website) |
| Sotuv | `Purchase` (value) | CAPI | Purchases, purchase value, ROAS |

## Hisobot

- `https://DOMEN/admin?key=ADMIN_KEY&days=7` — offer va kampaniya/ad set/ad kesimida: tashrif → bosish → start → lead → sotuv, konversiya foizlari bilan.
- `https://DOMEN/admin/leads.csv?key=ADMIN_KEY&days=30` — barcha bot foydalanuvchilari: telefon, offer, kampaniya, ad set, reklama (Excel/Sheets'da ochiladi).
- `https://DOMEN/admin/report.json?key=...` — avtomatik hisobot uchun JSON.

## Rasmlar va otziv videolari

Hozir ular `ASSET_BASE` (eski Vercel sayt) dan olinadi. O'z serveringizda saqlash uchun eski loyihadan `public/otziv/` papkasini va `qoidalar-kitob-v.webp` ni shu loyihaning `public/` ichiga ko'chiring hamda `.env` da `ASSET_BASE=` ni bo'sh qoldiring.

## Fayllar

```
server.js              marshrutlar: landing, /go (token → bot), /api/bot/*, /admin
lib/capi.js            Conversions API (xeshlash, fbc/fbp, dedup event_id)
lib/db.js              SQLite (data/funnel.db) — zaxira nusxasini oling
views/landing.js       sahifa shabloni; offers.json — matnlar; views/testimonials.json — otzivlar
public/assets/         style.css, app.js (Pixel BotClick + video modal)
examples/              aiogram, Telegraf, PHP bot namunalari + test_integration.sh
BOT_INTEGRATION.md     bot dasturchisi uchun instruksiya
scripts/build-preview.js  tracking'siz statik nusxa (dizaynni ko'rsatish uchun)
```
