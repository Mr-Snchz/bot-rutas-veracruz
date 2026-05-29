import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

export interface Parada {
  id: number;
  nombre: string;
  referencia: string | null;
  distancia_metros: number;
}

export interface Ruta {
  id: number;
  nombre_linea: string;
  sentido: string;
  color_camion: string;
  descripcion_visual: string;
}

export interface Anuncio {
  nombre_comercial: string;
  titulo_promocion: string;
  mensaje_publicitario: string;
  url_imagen: string | null;
}

export interface LugarFamoso {
  id: number;
  nombre: string;
  categoria: string;
  lng: number;
  lat: number;
}

export interface Autobus {
  id: number;
  nombre_linea: string;
  color_camion: string;
  descripcion_visual: string;
}

export interface ParadaConSentido {
  id: number;
  nombre: string;
  referencia: string | null;
  sentido: string;
  distancia_metros: number;
  lng: number;
  lat: number;
}

@Injectable()
export class GeoRoutesService {
  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) {}

  // Query A — paradas físicas en radio dado desde el GPS del usuario
  async findNearbyStops(lng: number, lat: number, radioMetros = 300): Promise<Parada[]> {
    return this.entityManager.query(
      `SELECT id, nombre, referencia,
              ST_Distance(ubicacion, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distancia_metros
       FROM paradas
       WHERE ST_DWithin(ubicacion, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
       ORDER BY distancia_metros ASC`,
      [lng, lat, radioMetros],
    );
  }

  // Query B — rutas que cruzan tanto el origen como el destino del usuario
  async findRoutesFromTo(
    origLng: number,
    origLat: number,
    destLng: number,
    destLat: number,
    radio = 300,
  ): Promise<Ruta[]> {
    return this.entityManager.query(
      `SELECT DISTINCT a.id, a.nombre_linea, t.sentido, a.color_camion, a.descripcion_visual
       FROM trayectos t
       JOIN autobuses a ON t.autobus_id = a.id
       WHERE ST_DWithin(t.trazo, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $5)
         AND ST_DWithin(t.trazo, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5)`,
      [origLng, origLat, destLng, destLat, radio],
    );
  }

  // Query C — publicidad activa de comercios cerca de una parada
  async findNearbyAds(paradaLng: number, paradaLat: number, radio = 200): Promise<Anuncio[]> {
    return this.entityManager.query(
      `SELECT c.nombre_comercial, ap.titulo_promocion, ap.mensaje_publicitario, ap.url_imagen
       FROM clientes_afiliados c
       JOIN anuncios_publicitarios ap ON ap.cliente_id = c.id
       WHERE CURRENT_DATE BETWEEN ap.fecha_inicio AND ap.fecha_fin
         AND ap.activo = TRUE
         AND c.activo = TRUE
         AND ST_DWithin(c.ubicacion, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)`,
      [paradaLng, paradaLat, radio],
    );
  }

  // Todos los camiones activos (para el menú interactivo)
  async findAllBuses(): Promise<Autobus[]> {
    return this.entityManager.query(
      `SELECT id, nombre_linea, color_camion, descripcion_visual
       FROM autobuses
       WHERE activo = TRUE
       ORDER BY nombre_linea ASC`,
    );
  }

  // Camión por ID (para recuperar nombre al procesar callback)
  async findBusById(id: number): Promise<Autobus | null> {
    const results: any[] = await this.entityManager.query(
      `SELECT id, nombre_linea, color_camion, descripcion_visual
       FROM autobuses
       WHERE id = $1`,
      [id],
    );
    return results[0] ?? null;
  }

  // Paradas cercanas al usuario en el camión seleccionado que también pasan cerca del destino
  async findStopsForBus(
    origLng: number,
    origLat: number,
    destLng: number,
    destLat: number,
    busId: number,
    radio = 300,
  ): Promise<ParadaConSentido[]> {
    return this.entityManager.query(
      `SELECT DISTINCT p.id, p.nombre, p.referencia, t.sentido,
              ST_Distance(p.ubicacion, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distancia_metros,
              ST_X(p.ubicacion::geometry) AS lng,
              ST_Y(p.ubicacion::geometry) AS lat
       FROM trayectos t
       JOIN trayecto_paradas tp ON tp.trayecto_id = t.id
       JOIN paradas p ON p.id = tp.parada_id
       WHERE t.autobus_id = $5
         AND ST_DWithin(t.trazo, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $6)
         AND ST_DWithin(t.trazo, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $6)
         AND ST_DWithin(p.ubicacion, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 500)
       ORDER BY distancia_metros ASC
       LIMIT 5`,
      [origLng, origLat, destLng, destLat, busId, radio],
    );
  }

  // Rutas (autobuses) que pasan por una parada específica
  async findRoutesForStop(paradaId: number): Promise<Ruta[]> {
    return this.entityManager.query(
      `SELECT DISTINCT a.id, a.nombre_linea, t.sentido, a.color_camion, a.descripcion_visual
       FROM trayecto_paradas tp
       JOIN trayectos t ON t.id = tp.trayecto_id
       JOIN autobuses a ON a.id = t.autobus_id
       WHERE tp.parada_id = $1
         AND a.activo = TRUE
       ORDER BY a.nombre_linea ASC, t.sentido ASC`,
      [paradaId],
    );
  }

  // Todos los lugares famosos ordenados por categoría y nombre (para el menú interactivo)
  async findAllFamousPlaces(): Promise<LugarFamoso[]> {
    return this.entityManager.query(
      `SELECT id, nombre, categoria,
              ST_X(ubicacion::geometry) AS lng,
              ST_Y(ubicacion::geometry) AS lat
       FROM lugares_famosos
       ORDER BY categoria ASC, nombre ASC`,
    );
  }

  // Lugar famoso por ID (cuando el usuario toca un botón del menú)
  async findPlaceById(id: number): Promise<LugarFamoso | null> {
    const results: any[] = await this.entityManager.query(
      `SELECT id, nombre, categoria,
              ST_X(ubicacion::geometry) AS lng,
              ST_Y(ubicacion::geometry) AS lat
       FROM lugares_famosos
       WHERE id = $1`,
      [id],
    );
    return results[0] ?? null;
  }

  // Búsqueda de lugar famoso por nombre parcial (para el flujo de destino por texto)
  async findFamousPlace(nombre: string): Promise<LugarFamoso | null> {
    const results: any[] = await this.entityManager.query(
      `SELECT id, nombre, categoria,
              ST_X(ubicacion::geometry) AS lng,
              ST_Y(ubicacion::geometry) AS lat
       FROM lugares_famosos
       WHERE LOWER(nombre) LIKE LOWER($1)
       LIMIT 1`,
      [`%${nombre}%`],
    );
    return results[0] ?? null;
  }
}
