import { NestFactory } from '@nestjs/core';
import { getBotToken } from 'nestjs-telegraf';
import { Telegraf } from 'telegraf';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Telegram manda cada mensaje como POST a /telegram.
  // La clave secreta evita que alguien más llame a esta ruta.
  const bot = app.get<Telegraf>(getBotToken());
  app.use(
    bot.webhookCallback('/telegram', {
      secretToken: process.env.TELEGRAM_WEBHOOK_SECRET,
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
