import { Injectable, Inject } from '@nestjs/common';
import type { IMessenger } from 'src/domain/interfaces/messenger.interface';
import { GeoRoutesService, LugarFamoso, Parada, Autobus } from './geo-routes-service';

@Injectable()
export class OrchestratorService {
  private readonly LOCATION_TTL_MS = 4 * 60 * 1000; // 4 minutos por requerimiento legal
  private readonly userLocations = new Map<string, { lng: number; lat: number; expiresAt: number }>();
  private readonly pendingBusSelection = new Map<string, { busId: number; busName: string }>();

  constructor(
    @Inject('IMessenger') private readonly messenger: IMessenger,
    private readonly geoRoutesService: GeoRoutesService,
  ) {}

  // Guarda la ubicación con timestamp de expiración
  private storeLocation(chatId: string, lng: number, lat: number) {
    this.userLocations.set(chatId, {
      lng,
      lat,
      expiresAt: Date.now() + this.LOCATION_TTL_MS,
    });
  }

  // Retorna la ubicación si aún es válida, o la elimina si expiró
  private getValidLocation(chatId: string): { lng: number; lat: number } | null {
    const entry = this.userLocations.get(chatId);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.userLocations.delete(chatId);
      return null;
    }
    return { lng: entry.lng, lat: entry.lat };
  }

  async handleUserLocation(chatId: string, lng: number, lat: number) {
    this.storeLocation(chatId, lng, lat);

    // Si el usuario estaba en el flujo de selección de camión, pedirle el destino
    const pendingBus = this.pendingBusSelection.get(chatId);
    if (pendingBus) {
      await this.messenger.sendMessage(
        chatId,
        `📍 Ubicación guardada. Ahora dime: ¿a dónde quieres ir en el camión *${pendingBus.busName}*?\n_Escribe el nombre del lugar._`,
      );
      return;
    }

    // Flujo normal: buscar paradas cercanas
    const radios = [300, 500, 700];
    let paradas: Parada[] = [];
    let radioUsado = 300;

    for (const radio of radios) {
      paradas = await this.geoRoutesService.findNearbyStops(lng, lat, radio);
      if (paradas.length > 0) {
        radioUsado = radio;
        break;
      }
    }

    if (paradas.length === 0) {
      await this.messenger.sendMessage(
        chatId,
        'No encontré paradas de camión a menos de 700 metros de tu ubicación. 🚌\n_Intenta moverte a una calle principal o avenida cercana._',
      );
      return;
    }

    let respuesta = `📌 *Paradas cercanas en Veracruz* (radio: ${radioUsado}m):\n\n`;
    for (const parada of paradas) {
      const distancia = Math.round(parada.distancia_metros);
      respuesta += `⚫ *${parada.nombre}* (a ${distancia}m)\n`;
      respuesta += `   _${parada.referencia ?? 'Sin referencia registrada.'}_\n\n`;
    }
    respuesta += `👉 _Escribe el nombre del lugar al que quieres ir y te digo qué camión tomar._`;

    await this.messenger.sendMessage(chatId, respuesta);

    const anuncios = await this.geoRoutesService.findNearbyAds(lng, lat, 300);
    if (anuncios.length > 0) {
      const anuncio = anuncios[0];
      await this.messenger.sendMessage(chatId, `📢 *${anuncio.titulo_promocion}*\n${anuncio.mensaje_publicitario}`);
    }
  }

  async getBuses(): Promise<Autobus[]> {
    return this.geoRoutesService.findAllBuses();
  }

  async handleBusSelection(chatId: string, busId: number) {
    const bus = await this.geoRoutesService.findBusById(busId);
    if (!bus) {
      await this.messenger.sendMessage(chatId, 'No encontré ese camión. Intenta de nuevo.');
      return;
    }

    this.pendingBusSelection.set(chatId, { busId, busName: bus.nombre_linea });

    const origen = this.getValidLocation(chatId);
    if (!origen) {
      await this.messenger.sendMessage(
        chatId,
        `Seleccionaste el camión *${bus.nombre_linea}*. 🚌\n\n` +
        `Para encontrar la parada más cercana necesito dos cosas:\n` +
        `1️⃣ Tu ubicación — usa el botón de abajo\n` +
        `2️⃣ El lugar al que quieres ir — escríbelo aquí`,
      );
    } else {
      await this.messenger.sendMessage(
        chatId,
        `Seleccionaste el camión *${bus.nombre_linea}*. 🚌\n\n¿A dónde quieres ir? Escribe el nombre del lugar.`,
      );
    }
  }

  async getTouristPlaces(): Promise<LugarFamoso[]> {
    return this.geoRoutesService.findAllFamousPlaces();
  }

  async handlePlaceSelection(chatId: string, placeId: number) {
    const origen = this.getValidLocation(chatId);
    if (!origen) {
      await this.messenger.sendMessage(
        chatId,
        'Tu ubicación expiró o no la has enviado. 📍 Usa el botón de abajo para enviarla de nuevo.',
      );
      return;
    }

    const lugar = await this.geoRoutesService.findPlaceById(placeId);
    if (!lugar) {
      await this.messenger.sendMessage(chatId, 'No encontré ese lugar en la base de datos. Intenta de nuevo.');
      return;
    }

    await this.sendRouteResult(chatId, origen, lugar);
  }

  async handleRouteSearch(chatId: string, destNombre: string) {
    const origen = this.getValidLocation(chatId);
    if (!origen) {
      await this.messenger.sendMessage(
        chatId,
        'Tu ubicación expiró o no la has enviado. 📍 Usa el botón de abajo para enviarla de nuevo.',
      );
      return;
    }

    const pendingBus = this.pendingBusSelection.get(chatId);
    if (pendingBus) {
      this.pendingBusSelection.delete(chatId);
      await this.searchBusRoute(chatId, origen, pendingBus, destNombre);
      return;
    }

    const lugar = await this.geoRoutesService.findFamousPlace(destNombre);
    if (!lugar) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré *"${destNombre}"* en mi base de datos. 🔍\nIntenta con otro nombre, por ejemplo: _Acuario_, _Plaza Américas_, _Malecón_.`,
      );
      return;
    }

    await this.sendRouteResult(chatId, origen, lugar);
  }

  private async searchBusRoute(
    chatId: string,
    origen: { lng: number; lat: number },
    bus: { busId: number; busName: string },
    destNombre: string,
  ) {
    const lugar = await this.geoRoutesService.findFamousPlace(destNombre);
    if (!lugar) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré *"${destNombre}"* en mi base de datos. 🔍\nIntenta con otro nombre, por ejemplo: _Acuario_, _Plaza Américas_, _Malecón_.`,
      );
      return;
    }

    const paradas = await this.geoRoutesService.findStopsForBus(
      origen.lng, origen.lat, lugar.lng, lugar.lat, bus.busId, 300,
    );

    if (!paradas || paradas.length === 0) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré paradas del camión *${bus.busName}* cerca de ti que vayan hacia *${lugar.nombre}*. 😕\n_Intenta desde una avenida principal._`,
      );
      return;
    }

    const paradaPrincipal = paradas[0];

    let respuesta = `🚌 *Camión ${bus.busName}* — Sentido: *${paradaPrincipal.sentido}*\n\n`;
    respuesta += `📍 *Parada más cercana para abordar:*\n`;
    respuesta += `⚫ *${paradaPrincipal.nombre}* (a ${Math.round(paradaPrincipal.distancia_metros)}m)\n`;
    respuesta += `   _${paradaPrincipal.referencia ?? 'Sin referencia registrada.'}_\n`;

    if (paradas.length > 1) {
      respuesta += `\n*Otras paradas cercanas:*\n`;
      for (const parada of paradas.slice(1)) {
        respuesta += `⚫ *${parada.nombre}* (a ${Math.round(parada.distancia_metros)}m) — ${parada.sentido}\n`;
      }
    }

    const rutasEnParada = await this.geoRoutesService.findRoutesForStop(paradaPrincipal.id);
    if (rutasEnParada.length > 0) {
      respuesta += `\n🗺️ *Rutas que pasan por esta parada:*\n`;
      for (const ruta of rutasEnParada) {
        respuesta += `   • *${ruta.nombre_linea}* (${ruta.sentido}) — ${ruta.color_camion}\n`;
      }
    }

    await this.messenger.sendMessage(chatId, respuesta);

    // Mapa interactivo con la ubicación exacta de la parada
    await this.messenger.sendLocation(chatId, paradaPrincipal.lat, paradaPrincipal.lng);
  }

  private async sendRouteResult(chatId: string, origen: { lng: number; lat: number }, lugar: LugarFamoso) {
    const rutas = await this.geoRoutesService.findRoutesFromTo(
      origen.lng, origen.lat, lugar.lng, lugar.lat, 300,
    );

    if (!rutas || rutas.length === 0) {
      await this.messenger.sendMessage(
        chatId,
        `No encontré rutas directas hacia *${lugar.nombre}* desde tu ubicación. 😕\n_Puede que necesites caminar a una avenida principal._`,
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
