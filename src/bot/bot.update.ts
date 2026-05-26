import { Update, Start, Help, On, Hears, Ctx, InjectBot } from 'nestjs-telegraf';
import { Context, Telegraf } from 'telegraf';
import { Inject, forwardRef } from '@nestjs/common';
import { OrchestratorService } from 'src/domain/services/orchestrator.services';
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
      'También puedes escribir el nombre de un lugar y te digo cómo llegar desde donde estás.',
    );
  }

  @Hears(['creador', 'Creador', 'dueño', 'Dueño', 'quien te creo'])
  async onCreator(@Ctx() ctx: Context) {
    await ctx.reply('Fui creado por Luis Mario Sánchez para mi anteproyecto de residencias. ¡Espero poder ayudarte con tus rutas en Veracruz!');
  }

  @Hears(['Hola', 'hola', 'Hey', 'hey', 'que onda', 'Qué onda'])
  async onSaludo(@Ctx() ctx: Context) {
    await ctx.reply('¡Hola! Puedes enviarme tu ubicación con el botón de abajo o escribir el nombre del lugar al que quieres ir. 😊');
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

    if (textoUsuario === '⭐ Lugares Turísticos') {
      await ctx.reply('Pronto podré mostrarte los lugares más visitados como Plaza Américas, El Malecón o el Acuario. Por ahora escribe el nombre del lugar para que te guíe.');
      return;
    }

    if (textoUsuario === '🚏 Rutas de camiones') {
      await ctx.reply('Actualmente tengo mapeada la ruta de "Vía Muerta" (Ida y Vuelta). Más rutas próximamente.');
      return;
    }

    if (!ctx.chat) return;

    // Cualquier otro texto se trata como búsqueda de destino
    await ctx.reply(`Buscando cómo llegar a "${textoUsuario}"... 🗺️`);
    await this.orchestratorService.handleRouteSearch(ctx.chat.id.toString(), textoUsuario);
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    await this.bot.telegram.sendMessage(chatId, text, { parse_mode: 'Markdown' });
  }
}
