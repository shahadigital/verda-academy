"""
VERDA bot ← funnel server integratsiyasi (aiogram 3.x namunasi).

Botingiz boshqa kutubxonada bo'lsa ham mantiq bir xil:
  1) /start <token>  → POST /api/bot/start
  2) video ko'rildi  → POST /api/bot/event {type: "video", step: "1"}
  3) kontakt keldi   → POST /api/bot/event {type: "lead", phone: "..."}
  4) sotuv bo'ldi    → POST /api/bot/event {type: "purchase", value: ..., currency: "UZS", order_id: "..."}

pip install aiogram==3.* aiohttp
ENV: BOT_TOKEN, FUNNEL_URL (https://sizning-domen.uz), FUNNEL_BOT_SECRET
"""
import asyncio
import os

import aiohttp
from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, CommandObject
from aiogram.types import KeyboardButton, Message, ReplyKeyboardMarkup

FUNNEL_URL = os.environ["FUNNEL_URL"].rstrip("/")
SECRET = os.environ["FUNNEL_BOT_SECRET"]

bot = Bot(os.environ["BOT_TOKEN"])
dp = Dispatcher()


async def funnel(path: str, payload: dict) -> dict:
    """Funnel serverga yuboradi. Xato bo'lsa ham bot ishlashda davom etadi."""
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5)) as s:
            async with s.post(f"{FUNNEL_URL}{path}", json=payload, headers={"X-Bot-Secret": SECRET}) as r:
                return await r.json()
    except Exception as e:  # tarmoq xatosi foydalanuvchiga ta'sir qilmasin
        print("funnel error", path, e)
        return {}


@dp.message(CommandStart())
async def on_start(message: Message, command: CommandObject):
    u = message.from_user
    info = await funnel("/api/bot/start", {
        "token": command.args,            # t.me/Bot?start=<token> dagi token (bo'lmasa None)
        "tg_id": str(u.id),
        "username": u.username,
        "first_name": u.first_name,
        "last_name": u.last_name,
        "language_code": u.language_code,
    })
    # info["offer"] -> qaysi saytdan keldi: boshqaruv | qoidalar | xodimlar | vaqt | bonus | None (organik)
    # Shunga qarab kerakli video voronkani boshlash mumkin:
    offer = info.get("offer") or "boshqaruv"
    await message.answer(f"Assalomu alaykum, {u.first_name}! Mana bepul video dars 👇")
    # await message.answer_video(VIDEOS[offer][0]) ... sizdagi mavjud voronka
    # Video yuborilgandan keyin (yoki "ko'rdim" tugmasi bosilganda):
    await funnel("/api/bot/event", {"tg_id": str(u.id), "type": "video", "step": "1"})


async def ask_contact(message: Message):
    kb = ReplyKeyboardMarkup(resize_keyboard=True, one_time_keyboard=True,
                             keyboard=[[KeyboardButton(text="📞 Raqamni yuborish", request_contact=True)]])
    await message.answer("Toʻliq qoʻllanma haqida maʼlumot olish uchun raqamingizni yuboring:", reply_markup=kb)


@dp.message(F.contact)
async def on_contact(message: Message):
    c = message.contact
    if c.user_id and c.user_id != message.from_user.id:
        return await message.answer("Iltimos, oʻzingizning raqamingizni yuboring.")
    await funnel("/api/bot/event", {
        "tg_id": str(message.from_user.id),
        "type": "lead",
        "phone": c.phone_number,
        "first_name": c.first_name,
        "last_name": c.last_name,
    })
    await message.answer("Rahmat! Menejerimiz tez orada bogʻlanadi.")


# Sotuv bo'lganda (CRM yoki admin panelidan) chaqiring:
async def mark_purchase(tg_id: int, amount_uzs: int, order_id: str):
    await funnel("/api/bot/event", {"tg_id": str(tg_id), "type": "purchase",
                                    "value": amount_uzs, "currency": "UZS", "order_id": order_id})


if __name__ == "__main__":
    asyncio.run(dp.start_polling(bot))
