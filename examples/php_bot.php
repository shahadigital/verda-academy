<?php
/**
 * VERDA bot ← funnel server integratsiyasi (PHP, webhook bot namunasi).
 * Botingiz Telegram webhook'ini qabul qiladigan joyga quyidagi 3 qismni qo'shing.
 *
 * Sozlamalar (env yoki config):
 *   FUNNEL_URL        = https://<sayt-domeni>
 *   FUNNEL_BOT_SECRET = serverdagi .env BOT_SECRET bilan bir xil
 */

const FUNNEL_URL = 'https://DOMEN';          // o'zgartiring
const FUNNEL_BOT_SECRET = 'BOT_SECRET_SHU_YERGA'; // o'zgartiring

function funnel(string $path, array $payload): array {
    $ch = curl_init(rtrim(FUNNEL_URL, '/') . $path);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,              // server javob bermasa ham bot to'xtamasin
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Bot-Secret: ' . FUNNEL_BOT_SECRET],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
    ]);
    $res = curl_exec($ch);
    curl_close($ch);
    return $res ? (json_decode($res, true) ?: []) : [];
}

$update = json_decode(file_get_contents('php://input'), true);
$msg = $update['message'] ?? null;
if (!$msg) exit;
$from = $msg['from'];
$tgId = (string)$from['id'];

// 1) /start <token>  — majburiy
if (isset($msg['text']) && strpos($msg['text'], '/start') === 0) {
    $parts = explode(' ', $msg['text'], 2);
    $token = $parts[1] ?? null;            // t.me/Bot?start=<token> dagi token
    $info = funnel('/api/bot/start', [
        'token'      => $token,
        'tg_id'      => $tgId,
        'username'   => $from['username'] ?? null,
        'first_name' => $from['first_name'] ?? null,
        'last_name'  => $from['last_name'] ?? null,
    ]);
    $offer = $info['offer'] ?? 'boshqaruv';   // qaysi saytdan keldi
    // ... sizning mavjud voronkangiz: salomlashish + 1-video ...
    // Video yuborilgach:
    funnel('/api/bot/event', ['tg_id' => $tgId, 'type' => 'video', 'step' => '1']);
}

// 2) Kontakt (raqam) — majburiy
if (isset($msg['contact'])) {
    $c = $msg['contact'];
    if (!empty($c['user_id']) && (string)$c['user_id'] !== $tgId) exit; // boshqa odamning raqami
    funnel('/api/bot/event', [
        'tg_id'      => $tgId,
        'type'       => 'lead',
        'phone'      => $c['phone_number'],
        'first_name' => $c['first_name'] ?? null,
        'last_name'  => $c['last_name'] ?? null,
    ]);
}

// 3) Sotuv — to'lov tasdiqlanganda (admin panel / CRM dan) chaqiring:
// funnel('/api/bot/event', ['tg_id' => $tgId, 'type' => 'purchase', 'value' => 3000000, 'currency' => 'UZS', 'order_id' => 'A-1024']);
