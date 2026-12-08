import { DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** Valores de filtro tal como se guardan en la URL; null saca el parámetro. */
export type UrlFilterParams = Record<string, string | null>;

/** Demora de la escritura diferida (teclas de la búsqueda). */
const DEBOUNCE_MS = 300;

/**
 * Guarda y restaura los filtros de un listado en los query params de la URL
 * (#198, #200, #207), para que al volver del detalle con "atrás" el listado
 * quede como estaba. Se crea en un inicializador de campo del componente
 * (usa inject): toma su ruta y cancela lo pendiente cuando se destruye.
 */
export class ListUrlFilters {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelPending());
  }

  /** Texto guardado en la URL, o vacío si no está. */
  text(key: string): string {
    return this.raw(key) ?? '';
  }

  /** Valor guardado en la URL sin validar (para opciones que llegan después, del back). */
  raw(key: string): string | null {
    return this.route.snapshot.queryParamMap.get(key);
  }

  /**
   * Valor guardado en la URL solo si está entre las opciones del dropdown.
   * Ignora la opción "Todos" (null o vacío) y los valores armados a mano.
   */
  option<T>(key: string, options: readonly { value: T | null }[]): T | null {
    const value = this.raw(key);
    return (
      options.find((o) => o.value !== null && o.value !== '' && o.value === value)?.value ?? null
    );
  }

  /**
   * Escribe los filtros en la URL. replaceUrl evita apilar una entrada de
   * historial por cada cambio. Recorta los espacios de todos los valores (no
   * solo de la búsqueda) y no guarda los que quedan vacíos.
   * Descarta una escritura diferida pendiente, que quedaría desactualizada.
   */
  write(params: UrlFilterParams): void {
    this.cancelPending();
    const queryParams: UrlFilterParams = {};
    for (const [key, value] of Object.entries(params)) {
      queryParams[key] = value?.trim() || null;
    }
    this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }

  /** Igual que write, pero DEBOUNCE_MS después del último llamado (teclas de la búsqueda). */
  writeDebounced(params: UrlFilterParams): void {
    this.cancelPending();
    this.timer = setTimeout(() => this.write(params), DEBOUNCE_MS);
  }

  private cancelPending(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
