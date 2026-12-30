import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { Dropdown } from 'primeng/dropdown';

/**
 * Con la lista abierta, Escape cierra solo la lista: sin esto la tecla llega al
 * diálogo, que se cierra y pierde lo cargado. Se escucha en captura para ver la
 * lista antes de que el propio dropdown la cierre.
 */
@Directive({ selector: 'p-dropdown[appEscapeClosesList]' })
export class EscapeClosesListDirective {
  constructor() {
    const dropdown = inject(Dropdown);
    const host: HTMLElement = inject(ElementRef).nativeElement;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !dropdown.overlayVisible) return;
      event.preventDefault();
      event.stopPropagation();
      dropdown.hide(true);
    };
    host.addEventListener('keydown', onKeydown, true);
    inject(DestroyRef).onDestroy(() => host.removeEventListener('keydown', onKeydown, true));
  }
}
