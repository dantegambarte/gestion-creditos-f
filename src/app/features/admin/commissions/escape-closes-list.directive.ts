import { DestroyRef, Directive, inject } from '@angular/core';
import { Dropdown } from 'primeng/dropdown';

/**
 * Con la lista abierta, Escape cierra solo la lista: sin esto la tecla llega al
 * diálogo, que se cierra y pierde lo cargado. Se escucha en window y en captura:
 * el foco puede quedar fuera del dropdown (un clic en el borde de la lista) y
 * hay que ver la lista abierta antes de que otro la cierre.
 */
@Directive({ selector: 'p-dropdown[appEscapeClosesList]' })
export class EscapeClosesListDirective {
  constructor() {
    const dropdown = inject(Dropdown);
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !dropdown.overlayVisible) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dropdown.hide(true);
    };
    window.addEventListener('keydown', onKeydown, true);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('keydown', onKeydown, true));
  }
}
