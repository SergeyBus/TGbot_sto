import { config } from 'dotenv';
import { z } from 'zod';

config({ path: '.env' });

const envSchema = z.object({
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN не задан в .env'),
  ADMIN_ID: z.coerce.number().default(0),
  LOG_CHAT_ID: z.coerce.number().default(0),
  TIMEZONE: z.string().default('Europe/Moscow'),
  LOCALE: z.string().default('ru-RU'),
  CURRENCY: z.string().default('RUB'),
});

const envParsed = envSchema.safeParse(process.env);

if (!envParsed.success) {
  console.error(`Ошибка валидации переменных окружения: ${envParsed.error.message}`);
  process.exit(1);
}

export const env = envParsed.data;

// Проверка BOT_TOKEN
if (!env.BOT_TOKEN || env.BOT_TOKEN.trim() === '') {
  console.log('BOT_TOKEN не задан в .env');
  process.exit(1);
}