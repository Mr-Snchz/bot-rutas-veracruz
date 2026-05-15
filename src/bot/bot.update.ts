import { on } from 'events';
import { Update, Start, Help, On, Hears, Ctx} from 'nestjs-telegraf';
import { start } from 'repl';
import {Context} from 'telegraf';


@Update()
export class BotUpdate {
  @Start()
  async startCommand(ctx: Context) {
    await ctx.reply('¡Hola! Soy tu bot de rutas en Veracruz.', {
      reply_markup: {
    keyboard: [
      [{ text: 'Enviar ubicación', request_location: true }],
      [{ text: 'Lugares Tuisiticos'} , { text: 'Rutas de camiones'}],
    ],
    resize_keyboard: true,
  },
    });
  }
  
  @Help()
  async helpCommand(ctx: Context) {
    await ctx.reply('Mándame tu ubicación y te diré qué camión pasa cerca.');
  }

  @Hears(['creador', 'Creador', 'dueño', 'Dueño', 'quien te creo'])
    async onCreator(ctx: Context) {
        await ctx.reply('Fui creado por Luis Mario Sánchez, un desarrollador de software apasionado por la tecnología y el desarrollo de bots. ¡Espero poder ayudarte con tus rutas en Veracruz!');
    }

  @Hears(['Hola', 'hola', 'Hey', 'hey', 'que onda', '?'])
    async onSaludo(ctx: Context) {
        await ctx.reply('Hola , dime lo que necesitas, usa /help para mandarme tu');
    }

    @On('location')
    async onLocation(@Ctx() ctx: Context) {
      const message = ctx.message;
      if ( message && 'location' in message) {
        const { latitude, longitude } = message.location;
        console.log(`Ubicación recibida: latitud ${latitude}, longitud ${longitude}`);
        await ctx.reply(`He recibido tu ubicaciòn, buscando los caminios mas cercanos a ti... en las coordenadas : ${latitude}, ${longitude}`);
    
      } else {
        await ctx.reply('No pude obtener tu ubicación. Por favor, envíame tu ubicación para que pueda ayudarte a encontrar los camiones cercanos.');
      }

        }

    @On('text')
    async onText(ctx: Context) {
        await ctx.reply('Recibí tu mensaje, pero recuerda que funciono mejor con tu ubicación.');
        console.log(ctx.message);
    }

}