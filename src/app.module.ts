import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TelegrafModule } from 'nestjs-telegraf';
import { TelegramAdapter } from './bot/bot.update';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrchestratorService } from './domain/services/orchestrator.services';
import { GeoRoutesService } from './domain/services/geo-routes-service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'production',
    }),
    TelegrafModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        token: configService.getOrThrow<string>('TELEGRAM_TOKEN'),
        // Sin polling: en Vercel el bot recibe mensajes por webhook (ver main.ts)
        launchOptions: false,
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.getOrThrow<string>('DB_HOST'),
        port: configService.get<number>('DB_PORT', 5432),
        username: configService.getOrThrow<string>('DB_USERNAME'),
        password: configService.getOrThrow<string>('DB_PASSWORD'),
        database: configService.getOrThrow<string>('DB_DATABASE'),
        synchronize: false,
        ssl: { rejectUnauthorized: false },
        entities: [],
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    TelegramAdapter,
    { provide: 'IMessenger', useExisting: TelegramAdapter },
    OrchestratorService,
    GeoRoutesService,
  ],
})
export class AppModule {}
