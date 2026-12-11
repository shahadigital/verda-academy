#!/usr/bin/env bash
# Integratsiyani botsiz tekshirish: sayt → token → start → video → lead.
# Ishlatish:  FUNNEL_URL=https://DOMEN BOT_SECRET=xxx bash examples/test_integration.sh
set -euo pipefail
U="${FUNNEL_URL:?FUNNEL_URL kerak}"; S="${BOT_SECRET:?BOT_SECRET kerak}"
TG="${TG_ID:-100200300}"
J=(-H 'Content-Type: application/json' -H "X-Bot-Secret: $S")

echo "1) Sayt ochildi (reklama klikini taqlid qilamiz)"
HTML=$(curl -s -c /tmp/vf_cj "$U/qoidalar?utm_campaign=TEST&utm_term=TEST_ADSET&utm_content=TEST_AD&fbclid=TEST123")
VID=$(echo "$HTML" | grep -o 'v=[A-Za-z0-9]*' | head -1 | cut -d= -f2)
echo "   visit_id=$VID"

echo "2) 'Bepul videoni ko'rish' bosildi"
LOC=$(curl -s -o /dev/null -w '%{redirect_url}' -b /tmp/vf_cj "$U/go/qoidalar?v=$VID&p=test")
TOKEN="${LOC##*start=}"; echo "   $LOC"

echo "3) Botda /start $TOKEN"
curl -s -X POST "$U/api/bot/start" "${J[@]}" -d "{\"token\":\"$TOKEN\",\"tg_id\":\"$TG\",\"first_name\":\"Test\"}"; echo

echo "4) Video 1 ko'rildi"
curl -s -X POST "$U/api/bot/event" "${J[@]}" -d "{\"tg_id\":\"$TG\",\"type\":\"video\",\"step\":\"1\"}"; echo

echo "5) Kontakt qoldirildi"
curl -s -X POST "$U/api/bot/event" "${J[@]}" -d "{\"tg_id\":\"$TG\",\"type\":\"lead\",\"phone\":\"+998901112233\"}"; echo

echo "Kutilgan natija: har qadamda \"ok\":true, start/lead da \"capi\":\"sent\" (token qo'yilmagan bo'lsa \"dry_run\")."
echo "Events Manager → Test events da: PageView, ViewContent, BotClick, CompleteRegistration, VideoWatched, Lead."
