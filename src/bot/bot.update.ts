import { Update, Start, Help, On, Hears, Ctx, InjectBot } from 'nestjs-telegraf';
import { Context, Telegraf } from 'telegraf';
import { Inject, forwardRef } from '@nestjs/common';
import { OrchestratorService } from 'src/domain/services/orchestrator.services';
import { LugarFamoso } from 'src/domain/services/geo-routes-service';
import { IMessenger } from 'src/domain/interfaces/messenger.interface';

@Update()
export class TelegramAdapter implements IMessenger {
  constructor(
    @InjectBot() private readonly bot: Telegraf<Context>,
    @Inject(forwardRef(() => OrchestratorService)) private readonly orchestratorService: OrchestratorService,
  ) {}

  @Start()
  async startCommand(@Ctx() ctx: Context) {
    await ctx.reply('¡Hola! Soy tu bot de rutas en Veracruz-Boca del Río. 🚌', {
      reply_markup: {
        keyboard: [
          [{ text: '📍 Enviar mi ubicación actual', request_location: true }],
          [{ text: '⭐ Lugares Turísticos' }, { text: '🚏 Rutas de camiones' }],
        ],
        resize_keyboard: true,
      },
    });
  }

  @Help()
  async helpCommand(@Ctx() ctx: Context) {
    await ctx.reply(
      'Mándame tu ubicación con el botón de abajo y te diré qué camiones pasan cerca.\n\n' +
      'También puedes tocar *⭐ Lugares Turísticos* para ver destinos populares y cómo llegar.',
      { parse_mode: 'Markdown' },
    );
  }

  @Hears(['creador', 'Creador', 'dueño', 'Dueño', 'quien te creo'])
  async onCreador(@Ctx() ctx: Context) {
    await ctx.reply('Fui creado por Luis Mario Sánchez para mi anteproyecto de residencias. ¡Espero poder ayudarte con tus rutas en Veracruz!');
  }

  @Hears(['Hola', 'hola', 'Hey', 'hey', 'que onda', 'Qué onda'])
  async onSaludo(@Ctx() ctx: Context) {
    await ctx.reply('¡Hola! Puedes enviarme tu ubicación con el botón de abajo o tocar *⭐ Lugares Turísticos* para ver destinos populares. 😊', {
      parse_mode: 'Markdown',
    });
  }

  @Hears('⭐ Lugares Turísticos')
  async onLugaresTuristicos(@Ctx() ctx: Context) {
    const lugares = await this.orchestratorService.getTouristPlaces();

    if (lugares.length === 0) {
      await ctx.reply('Aún no tengo lugares turísticos registrados. Pronto agregaremos más. 📍');
      return;
    }

    // Agrupar por categoría manteniendo el orden que regresa la BD (ORDER BY categoria, nombre)
    const porCategoria = new Map<string, LugarFamoso[]>();
    for (const lugar of lugares) {
      const cat = lugar.categoria ?? 'General';
      if (!porCategoria.has(cat)) porCategoria.set(cat, []);
      porCategoria.get(cat)!.push(lugar);
    }

    // Construir inline keyboard: encabezado de categoría + un botón por lugar
    const botones: any[][] = [];
    for (const [categoria, places] of porCategoria) {
      botones.push([{ text: `— ${categoria.toUpperCase()} —`, callback_data: 'noop' }]);
      for (const place of places) {
        botones.push([{ text: place.nombre, callback_data: `place:${place.id}` }]);
      }
    }

    await ctx.reply(
      '📍 *Lugares turísticos en Veracruz:*\nToca uno para ver cómo llegar en camión desde tu ubicación.',
      {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: botones },
      },
    );
  }

  @Hears('🚏 Rutas de camiones')
  async onRutas(@Ctx() ctx: Context) {
    const camiones = await this.orchestratorService.getBuses();

    if (camiones.length === 0) {
      await ctx.reply('Aún no tengo camiones registrados. Pronto agregaremos más. 🚌');
      return;
    }

    const botones = camiones.map((c) => [
      { text: `🚍 ${c.nombre_linea}`, callback_data: `bus:${c.id}` },
    ]);

    await ctx.reply(
      '🚌 *Rutas de camiones disponibles:*\nToca uno para buscar la parada más cercana.',
      {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: botones },
      },
    );
  }

  @On('callback_query')
  async onCallbackQuery(@Ctx() ctx: Context) {
    const callbackQuery = ctx.callbackQuery as any;
    const data: string = callbackQuery?.data ?? '';

    await ctx.answerCbQuery();

    if (data === 'noop' || !ctx.chat) return;

    const chatId = ctx.chat.id.toString();

    if (data.startsWith('place:')) {
      const placeId = parseInt(data.split(':')[1], 10);
      await ctx.reply('Buscando cómo llegar... 🗺️');
      await this.orchestratorService.handlePlaceSelection(chatId, placeId);
      return;
    }

    if (data.startsWith('bus:')) {
      const busId = parseInt(data.split(':')[1], 10);
      await this.orchestratorService.handleBusSelection(chatId, busId);
      return;
    }
  }

  @On('location')
  async onLocation(@Ctx() ctx: Context) {
    const message = ctx.message as any;

    if (!ctx.chat) {
      await ctx.reply('Ocurrió un error interno al obtener el identificador del chat.');
      return;
    }

    const chatId = ctx.chat.id.toString();

    if (message?.location) {
      const { latitude, longitude } = message.location;
      await ctx.reply('Recibí tu ubicación. Buscando paradas y rutas cercanas en Veracruz... 🔍');
      await this.orchestratorService.handleUserLocation(chatId, longitude, latitude);
    } else {
      await ctx.reply('No pude obtener tu ubicación. Intenta usar el botón oficial de "Enviar ubicación".');
    }
  }

  @On('text')
  async onText(@Ctx() ctx: Context) {
    const message = ctx.message as any;
    const textoUsuario: string = message.text;

    if (!ctx.chat) return;

    // Cualquier texto no capturado por @Hears se trata como búsqueda de destino
    await ctx.reply(`Buscando cómo llegar a "${textoUsuario}"... 🗺️`);
    await this.orchestratorService.handleRouteSearch(ctx.chat.id.toString(), textoUsuario);
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    await this.bot.telegram.sendMessage(chatId, text, { parse_mode: 'Markdown' });
  }

  async sendLocation(chatId: string, lat: number, lng: number): Promise<void> {
    await this.bot.telegram.sendLocation(chatId, lat, lng);
  }
}
