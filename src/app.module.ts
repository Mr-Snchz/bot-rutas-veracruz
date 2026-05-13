import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TelegrafModule } from 'nestjs-telegraf';
import { BotUpdate } from './bot/bot.update';
import { ConfigModule, ConfigService } from '@nestjs/config';


@Module({
  imports: [
    ConfigModule.forRoot( {
      isGlobal: true,
    }),

    TelegrafModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
      token: configService.getOrThrow<string>('TELEGRAM_TOKEN'),
    }),
      inject: [ConfigService],
    })
  ],
  controllers: [AppController],
  providers: [AppService , BotUpdate],
})
export class AppModule {}
