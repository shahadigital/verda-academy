// VERDA bot ← funnel server integratsiyasi (Telegraf / Node 18+ namunasi).
// npm i telegraf   ENV: BOT_TOKEN, FUNNEL_URL, FUNNEL_BOT_SECRET
const { Telegraf, Markup } = require('telegraf');

const FUNNEL_URL = process.env.FUNNEL_URL.replace(/\/$/, '');
const SECRET = process.env.FUNNEL_BOT_SECRET;
const bot = new Telegraf(process.env.BOT_TOKEN);

async function funnel(path, payload) {
  try {
    const r = await fetch(FUNNEL_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bot-Secret': SECRET },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    return await r.json();
  } catch (e) { console.error('funnel error', path, e.message); return {}; }
}

bot.start(async (ctx) => {
  const u = ctx.from;
  const info = await funnel('/api/bot/start', {
    token: ctx.payload || null,          // t.me/Bot?start=<token>
    tg_id: String(u.id), username: u.username, first_name: u.first_name, last_name: u.last_name,
  });
  const offer = info.offer || 'boshqaruv'; // qaysi offer saytidan kelgani
  await ctx.reply(`Assalomu alaykum, ${u.first_name}! Mana bepul video dars 👇`);
  // await ctx.replyWithVideo(VIDEOS[offer][0]);
  await funnel('/api/bot/event', { tg_id: String(u.id), type: 'video', step: '1' });
});

bot.on('contact', async (ctx) => {
  const c = ctx.message.contact;
  if (c.user_id && c.user_id !== ctx.from.id) return ctx.reply('Iltimos, oʻzingizning raqamingizni yuboring.');
  await funnel('/api/bot/event', { tg_id: String(ctx.from.id), type: 'lead', phone: c.phone_number, first_name: c.first_name, last_name: c.last_name });
  await ctx.reply('Rahmat! Menejerimiz tez orada bogʻlanadi.', Markup.removeKeyboard());
});

bot.launch();
