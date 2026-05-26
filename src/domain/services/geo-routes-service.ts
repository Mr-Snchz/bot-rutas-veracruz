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
