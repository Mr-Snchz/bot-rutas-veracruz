import { Injectable, Inject } from '@nestjs/common';
import type { IMessenger } from 'src/domain/interfaces/messenger.interface';
import { GeoRoutesService } from './geo-routes-service';

@Injectable()
export class OrchestratorService {
  // Estado en memoria: última ubicación conocida por usuario
  private readonly userLocations = new Map<string, { lng: number; lat: number }>();

  constructor(
    @Inject('IMessenger') private readonly messenger: IMessenger,
    private readonly geoRoutesService: GeoRoutesService,
  ) {}

  async handleUserLocation(chatId: string, lng: number, lat: number) {
    this.userLocations.set(chatId, { lng, lat });

    const paradas = await this.geoRoutesService.findNearbyStops(lng, lat, 300);

    if (!paradas || paradas.length === 0) {
      await this.messenger.sendMessage(
        chatId,
        'No encontré paradas de camión a menos de 300 metros de tu ubicación. 🚌\n_Intenta en una calle principal o avenida cercana._',
      );
      return;
    }

    let respuesta = `📌 *Paradas cercanas en Veracruz:*\n\n`;
    for (const parada of paradas) {
      const distancia = Math.round(parada.distancia_metros);
      respuesta += `⚫ *${parada.nombre}* (a ${distancia}m)\n`;
      respuesta += `   _${parada.referencia ?? 'Sin referencia registrada.'}_\n\n`;
    }
    respuesta += `👉 _Escribe el nombre del lugar al que quieres ir y te digo qué camión tomar._`;

    await this.messenger.sendMessage(chatId, respuesta);

    // Publicidad geosensible basada en la parada más cercana
    const paradaMasCercana = paradas[0];
    // Usamos las coordenadas del usuario como proxy de la parada (está dentro del mismo radio)
    const anuncios = await this.geoRoutesService.findNearbyAds(lng, lat, 300);
    if (anuncios.length > 0) {
      const anuncio = anuncios[0];
      const mensajeAd = `📢 *${anuncio.titulo_promocion}*\n${anuncio.mensaje_publicitario}`;
      await this.messenger.sendMessage(chatId, mensajeAd);
    }

    // Suprimir unused variable warning del linter
    void paradaMasCercana;
  }

  async handleRouteSearch(chatId: string, destNombre: string) {
    const origen = this.userLocations.get(chatId);

    if (!origen) {
      await this.messenger.sendMessage(
        chatId,
        'Primero necesito saber dónde estás. 📍 Usa el botón de abajo para enviarme tu ubicación.',
      );
      return;
    }

    const lugar = await this.geoRoutesService.findFamousPlace(destNombre);

    if (!lugar) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré *"${destNombre}"* en mi base de datos de lugares. 🔍\nIntenta con otro nombre, por ejemplo: _Acuario_, _Plaza Américas_, _Malecón_.`,
      );
      return;
    }

    const rutas = await this.geoRoutesService.findRoutesFromTo(
      origen.lng,
      origen.lat,
      lugar.lng,
      lugar.lat,
      300,
    );

    if (!rutas || rutas.length === 0) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré rutas directas hacia *${lugar.nombre}* desde tu ubicación actual. 😕\n_Puede que necesites hacer transbordo o caminar a una avenida principal._`,
      );
      return;
    }

    let respuesta = `🚌 *Camiones que te llevan a ${lugar.nombre}:*\n\n`;
    for (const ruta of rutas) {
      respuesta += `🚍 *${ruta.nombre_linea}* — ${ruta.sentido}\n`;
      respuesta += `   Color: ${ruta.color_camion}\n`;
      respuesta += `   _${ruta.descripcion_visual}_\n\n`;
    }

    await this.messenger.sendMessage(chatId, respuesta);
  }
}
