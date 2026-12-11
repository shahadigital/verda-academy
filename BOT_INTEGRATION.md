# Telegram botni funnel serverga ulash — dasturchi uchun

## Qisqasi: 2 ta ish, ~1–2 soat

**A. Serverni ishga tushirish** (sayt + tracking). Bu shu papkaning o'zi, `README.md` bo'yicha:
Node 22 + nginx + HTTPS, `.env` to'ldiriladi. Shundan keyin `https://DOMEN/health` → `{"ok":true,...}`.

**B. Botga 3 ta HTTP so'rov qo'shish:**

| Botda qachon | So'rov | Majburiymi |
|---|---|---|
| `/start <token>` kelganda | `POST /api/bot/start` | ha |
| Har bir video yuborilganda | `POST /api/bot/event` `type=video` | tavsiya |
| Foydalanuvchi raqam yuborganda | `POST /api/bot/event` `type=lead` | ha |
| (keyin) To'lov tasdiqlanganda | `POST /api/bot/event` `type=purchase` | sotuvni o'lchash uchun |

Tayyor kod — botingiz tiliga mosini oling:
- Python, aiogram 3 — `examples/aiogram_bot.py`
- Node, Telegraf — `examples/node_bot.js`
- PHP, webhook bot — `examples/php_bot.php`

Botsiz tekshirish: `FUNNEL_URL=https://DOMEN BOT_SECRET=... bash examples/test_integration.sh`

Botdagi mavjud video ketma-ketligi va matnlar **o'zgarmaydi**. So'rov 5 soniyada javob bermasa, bot ishlashda davom etishi kerak: kodlarda shunday qilingan.

Maqsad: reklamadan kelgan odam botda **Start** bosganda, video ko'rganda, kontakt qoldirganda va xarid qilganda bu voqealar Meta Ads Manager'da aynan o'sha **kampaniya → ad set (auditoriya) → reklama (video)** ga yozilsin.

Botdagi videolar ketma-ketligi va voronkani o'zgartirish shart emas. Faqat 3–4 joyga HTTP so'rov qo'shiladi.

## Qanday ishlaydi

```
Reklama (fbclid + kampaniya/adset/ad ID)
   → sayt /qoidalar          server: tashrif + _fbc/_fbp + IP/UA saqlanadi → Meta: PageView, ViewContent
   → "Bepul videoni ko'rish" server: unikal token yaratadi           → Meta: BotClick
   → t.me/BOT?start=<token>
   → bot /start <token>      bot → POST /api/bot/start               → Meta: CompleteRegistration
   → video ko'rildi          bot → POST /api/bot/event type=video    → Meta: VideoWatched
   → kontakt                 bot → POST /api/bot/event type=lead     → Meta: Lead
   → sotuv                   bot/CRM → POST /api/bot/event type=purchase → Meta: Purchase
```

Server token orqali odamni reklama klikiga bog'laydi va Conversions API'ga `fbc`, `fbp`, IP, user-agent, xeshlangan telefon va Telegram ID bilan yuboradi. Meta shu ma'lumot bilan voqeani reklamaga atributsiya qiladi. **Pixel tokeni botga kerak emas**, u faqat serverda turadi.

## Ulanish ma'lumotlari

| Nima | Qiymat |
|---|---|
| Server manzili | `https://<DOMEN>` (sayt turgan domen) |
| Header | `X-Bot-Secret: <BOT_SECRET>` (server `.env` dagi bilan bir xil) |
| Format | `Content-Type: application/json`, javob JSON |
| Timeout | 5 soniya tavsiya. Server ishlamasa ham bot ishlashda davom etsin |

## 1. /start — majburiy

Telegram deep link: `https://t.me/<BOT>?start=<token>`. Bot `/start <token>` ko'rinishida oladi (token: `A-Za-z0-9`, 12 belgi).

```http
POST /api/bot/start
X-Bot-Secret: ...
{
  "token": "qDi8ZpEjLq1c",      // start parametri; organik startda null
  "tg_id": "123456789",          // majburiy
  "username": "ali",
  "first_name": "Ali",
  "last_name": "Valiyev"
}
```

Javob:

```json
{ "ok": true, "source": "ads_or_site", "is_new": true,
  "offer": "qoidalar", "offer_video_title": "Qoidani bir marta yozing — ...",
  "campaign": "ASh | FUNNEL ...", "adset": "...", "ad": "...", "capi": "sent" }
```

- `offer` qaysi saytdan kelganini aytadi: `boshqaruv | qoidalar | xodimlar | vaqt | bonus`. Xohlasangiz shu bo'yicha botda mos video voronkani boshlang.
- Bir odam bir necha marta start bossa, Meta'ga **bir marta** yuboriladi.
- Har `/start` da chaqiring (parametrsiz ham). Organik foydalanuvchi ham bazaga yoziladi.

## 2. Video ko'rildi — tavsiya

Har bir video yuborilganda (yoki "Ko'rdim / Keyingi" tugmasi bosilganda):

```http
POST /api/bot/event
{ "tg_id": "123456789", "type": "video", "step": "1" }
```

`step` — video tartib raqami (1, 2, 3…). Har step bir marta hisoblanadi.

## 3. Kontakt (lead) — majburiy

Odam raqamini yuborganda (`request_contact` tugmasi yoki matn bilan):

```http
POST /api/bot/event
{ "tg_id": "123456789", "type": "lead", "phone": "+998901234567",
  "first_name": "Ali", "last_name": "Valiyev" }
```

Telefon har qanday formatda bo'lishi mumkin, server o'zi `998XXXXXXXXX` ga keltiradi va SHA-256 bilan xeshlaydi. Lead bir odamga bir marta hisoblanadi.

> Muhim: `request_contact` da `contact.user_id` foydalanuvchining o'zi ekanini tekshiring, boshqa odamning kontaktini yuborsa qabul qilmang.

## 4. Sotuv — sotuvlar 100 taga chiqishini o'lchash uchun

To'lov tasdiqlanganda (bot, CRM yoki admin panel):

```http
POST /api/bot/event
{ "tg_id": "123456789", "type": "purchase", "value": 3000000, "currency": "UZS", "order_id": "A-1024" }
```

`order_id` bir xil bo'lsa Meta ikki marta hisoblamaydi.

> Ads Manager sotuvni reklamaga **klikdan keyingi 7 kun** ichida bog'laydi. Kechroq bo'lgan sotuvlar bizning `/admin` hisobotida ko'rinadi.

## 5. Qo'shimcha voqea (ixtiyoriy)

```http
POST /api/bot/event
{ "tg_id": "123456789", "type": "custom", "name": "WebinarJoin", "step": "dec12" }
```

## Javob kodlari

| Kod | Ma'nosi |
|---|---|
| 200 `{ok:true}` | Qabul qilindi. `capi`: `sent` / `dry_run` (token yo'q) / `skipped` / `duplicate_skipped` / `no_ad_context` (organik) |
| 400 | Noto'g'ri maydon (`tg_id` raqam emas, `type` noto'g'ri, `value` yo'q) |
| 401 | `X-Bot-Secret` noto'g'ri |
| 404 | `tg_id` noma'lum — avval `/api/bot/start` chaqirilmagan |

## Tekshirish (5 daqiqa)

1. Server `.env` da `META_TEST_EVENT_CODE` ni Events Manager → Test events dagi kod bilan to'ldiring va serverni qayta ishga tushiring.
2. Telefonda saytni oching: `https://<DOMEN>/qoidalar?fbclid=test123`.
3. "Bepul videoni ko'rish" → botda Start → video → raqam yuboring.
4. Events Manager → Test events da ketma-ket ko'rinishi kerak: `PageView`, `ViewContent`, `BotClick`, `CompleteRegistration`, `VideoWatched`, `Lead`.
5. `https://<DOMEN>/admin?key=<ADMIN_KEY>` hisobotida shu odam ko'rinadi.
6. Tekshiruvdan keyin `META_TEST_EVENT_CODE` ni bo'shating va qayta ishga tushiring.

Tayyor kod namunalari: `examples/aiogram_bot.py` (Python, aiogram 3), `examples/node_bot.js` (Node, Telegraf), `examples/php_bot.php` (PHP).

curl bilan tekshirish:

```bash
curl -X POST https://<DOMEN>/api/bot/start \
  -H 'Content-Type: application/json' -H 'X-Bot-Secret: <BOT_SECRET>' \
  -d '{"tg_id":"123456789","token":null,"first_name":"Test"}'
```
