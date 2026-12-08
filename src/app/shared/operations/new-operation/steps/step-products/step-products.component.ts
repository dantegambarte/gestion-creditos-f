import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { CurrencyArsPipe } from '../../../../../core/pipes/currency-ars.pipe';
import { CurrencyAmountInputDirective } from '../../../../directives/currency-amount-input.directive';
import { CartLine, CartLineRef } from '../../operation-form.service';
import { CatalogProduct, CatalogVariant } from '../../operation-catalog.service';
import { ClientOperation } from '../../../../models/interface/client';
import {
  LoanDisbursementGroup,
  LoanDisbursementSplitComponent,
} from '../../../../components/loan-disbursement-split/loan-disbursement-split.component';

@Component({
  selector: 'app-step-products',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    DropdownModule,
    InputNumberModule,
    CurrencyAmountInputDirective,
    InputTextModule,
    CurrencyArsPipe,
    LoanDisbursementSplitComponent,
  ],
  templateUrl: './step-products.component.html',
})
export class StepProductsComponent implements OnChanges {
  @Input() form!: FormGroup;
  @Input() selectedClient: ClientOperation | null = null;
  @Input() operationTypeOptions: { label: string; value: string }[] = [];
  @Input() catalogProducts: CatalogProduct[] = [];
  @Input() cartLines: CartLine[] = [];
  @Input() totalCarrito = 0;
  @Input() prestamoTotal = 0;

  /** Cómo se entrega el préstamo (#215), debajo del monto. */
  get loanDisbursementGroup(): LoanDisbursementGroup {
    return this.form.controls['loanDisbursement'] as LoanDisbursementGroup;
  }
  @Input() loadingLoanData = false;
  @Input() loadingSaleData = false;
  @Input() loadingProductRatesByCatalogId: Record<string, boolean> = {};

  @Output() productAdded = new EventEmitter<CatalogProduct>();
  @Output() productVariantAdded = new EventEmitter<{
    product: CatalogProduct;
    variantId: string;
  }>();
  /** Agrega una unidad PUNTUAL clickeada en el paso 2. Es la vía granular. */
  @Output() unitAdded = new EventEmitter<{
    product: CatalogProduct;
    variantId: string;
    unitId: string;
  }>();
  /** Quita una unidad PUNTUAL del carrito desde el paso 2. */
  @Output() unitRemoved = new EventEmitter<{
    productoId: string;
    variantId: string;
    unitId: string;
  }>();
  @Output() productRemoved = new EventEmitter<string | CartLineRef>();
  @Output() quantityIncreased = new EventEmitter<string | CartLineRef>();
  @Output() quantityDecreased = new EventEmitter<string | CartLineRef>();
  @Output() cartCleared = new EventEmitter<void>();

  catalogSearchText = '';
  selectedProductId: string | null = null;
  selectedVariantId: string | null = null;
  private lastProductScrollTop = 0;
  @ViewChild('catalogScrollContainer')
  private catalogScrollContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('productSection')
  private productSection?: ElementRef<HTMLDivElement>;
  @ViewChild('variantSection')
  private variantSection?: ElementRef<HTMLDivElement>;
  @ViewChild('unitsSection') private unitsSection?: ElementRef<HTMLDivElement>;

  /**
   * Mantiene una selección válida al cambiar el catálogo filtrado o su contenido.
   * @param {SimpleChanges} changes - Cambios detectados por Angular.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['catalogProducts']) this.ensureValidSelection();
  }

  /**
   * Catálogo filtrado por la búsqueda local del paso 2.
   */
  get filteredCatalogProducts(): CatalogProduct[] {
    const term = this.catalogSearchText.trim().toLowerCase();
    if (!term) return this.catalogProducts;
    return this.catalogProducts.filter((p) => p.nombre.toLowerCase().includes(term));
  }

  /**
   * Devuelve el producto actualmente seleccionado en el catálogo operacional.
   */
  get selectedProduct(): CatalogProduct | null {
    return (
      this.filteredCatalogProducts.find(
        (product) => product.productoId === this.selectedProductId,
      ) ?? null
    );
  }

  /**
   * Devuelve la variante actualmente seleccionada para el producto activo.
   */
  get selectedVariant(): CatalogVariant | null {
    return (
      this.selectedProduct?.variants.find(
        (variant) => variant.variantId === this.selectedVariantId,
      ) ?? null
    );
  }

  /**
   * Devuelve las unidades serializadas visibles para la variante activa.
   */
  get selectedVariantUnitCodes(): string[] {
    return this.selectedVariant?.unitCodes ?? [];
  }

  /**
   * Resume el subtotal actual del carrito para el panel lateral.
   */
  get activeOperationSubtotal(): number {
    return this.cartLines.reduce((acc, line) => acc + line.subtotal, 0);
  }

  /**
   * Devuelve la cantidad total de unidades agregadas al carrito.
   */
  get cartItemsCount(): number {
    return this.cartLines.reduce((acc, line) => acc + line.cantidad, 0);
  }

  /**
   * Devuelve la cantidad total de líneas cargadas en el carrito.
   */
  get cartLinesCount(): number {
    return this.cartLines.length;
  }

  /**
   * Indica si un producto del catálogo ya alcanzó todo su stock en el carrito.
   * @param {CatalogProduct} product - Producto agrupado del catálogo.
   */
  isCatalogProductOutOfStock(product: CatalogProduct): boolean {
    const booked = this.cartLines
      .filter((line) => line.productoId === product.productoId)
      .reduce((acc, line) => acc + line.cantidad, 0);
    return booked >= product.stockDisponible;
  }

  /**
   * Cambia el producto activo del panel operacional y selecciona su primera variante.
   * @param {CatalogProduct} product - Producto elegido en el catálogo.
   */
  selectProduct(product: CatalogProduct): void {
    this.lastProductScrollTop = this.catalogScrollContainer?.nativeElement.scrollTop ?? 0;
    this.selectedProductId = product.productoId;
    this.selectedVariantId = product.variants[0]?.variantId ?? null;
    this.scrollToSection('variant');
  }

  /**
   * Cambia la variante activa dentro del producto seleccionado.
   * @param {string} variantId - Identificador de la variante elegida.
   */
  selectVariant(variantId: string): void {
    this.selectedVariantId = variantId;
    this.scrollToSection('units');
  }

  /**
   * Limpia la selección actual para volver al listado de productos desde cero.
   */
  resetSelection(): void {
    this.selectedProductId = null;
    this.selectedVariantId = null;
    this.restoreProductScroll();
  }

  /**
   * Agrega al carrito la variante actualmente activa eligiendo automáticamente
   * la primera unidad libre. Conservado para el botón genérico del carrito; el
   * flujo principal usa addUnit() con la unidad clickeada.
   */
  addSelectedVariant(): void {
    if (!this.selectedProduct || !this.selectedVariant) return;
    this.productVariantAdded.emit({
      product: this.selectedProduct,
      variantId: this.selectedVariant.variantId,
    });
  }

  /**
   * Agrega al carrito la unidad PUNTUAL clickeada en el listado de unidades.
   * Esta es la vía granular: se agrega exactamente la unidad que el usuario
   * eligió (no la primera del array).
   * @param {string} unitId - Unidad del catálogo a agregar.
   */
  addUnit(unitId: string): void {
    if (!this.selectedProduct || !this.selectedVariant || !unitId) return;
    this.unitAdded.emit({
      product: this.selectedProduct,
      variantId: this.selectedVariant.variantId,
      unitId,
    });
  }

  /**
   * Quita una unidad PUNTUAL ya agregada al carrito desde el listado.
   * @param {string} unitId - Unidad a quitar.
   */
  removeUnit(unitId: string): void {
    if (!this.selectedProduct || !this.selectedVariant || !unitId) return;
    this.unitRemoved.emit({
      productoId: this.selectedProduct.productoId,
      variantId: this.selectedVariant.variantId,
      unitId,
    });
  }

  /** True si la unidad puntual ya está agregada al carrito en la línea activa. */
  isUnitSelected(unitId: string): boolean {
    return this.selectedCartLine?.selectedUnitIds.includes(unitId) ?? false;
  }

  /**
   * Mapea los unitIds seleccionados de una línea a sus códigos (IMEI/serial) en
   * el orden en que fueron agregados. Usado en el resumen del carrito.
   */
  selectedUnitCodes(line: CartLine): string[] {
    return line.selectedUnitIds
      .map((id) => line.unitCodes[line.unitIds.indexOf(id)])
      .filter((code): code is string => !!code);
  }

  /**
   * Informa si una variante puntual ya agotó su stock dentro del carrito.
   * @param {CatalogVariant} variant - Variante concreta a validar.
   */
  isVariantOutOfStock(variant: CatalogVariant): boolean {
    if (!this.selectedProduct) return true;
    const existing = this.findCartLine(this.selectedProduct.productoId, variant.variantId);
    return (existing?.cantidad ?? 0) >= variant.stockDisponible;
  }

  /**
   * Calcula cuántas unidades reales quedan disponibles para seguir agregando.
   * @param {CatalogVariant} variant - Variante concreta dentro del producto activo.
   * @returns {number} Cantidad restante sin reservar en el carrito.
   */
  getVariantRemainingStock(variant: CatalogVariant): number {
    if (!this.selectedProduct) return 0;
    const existing = this.findCartLine(this.selectedProduct.productoId, variant.variantId);
    return Math.max(variant.stockDisponible - (existing?.cantidad ?? 0), 0);
  }

  /**
   * Indica si la variante quedó completamente reservada dentro del carrito actual.
   * @param {CatalogVariant} variant - Variante concreta a evaluar.
   */
  isVariantFullyReserved(variant: CatalogVariant): boolean {
    return this.getVariantRemainingStock(variant) === 0;
  }

  /**
   * Devuelve la línea del carrito correspondiente a la selección activa.
   */
  get selectedCartLine(): CartLine | null {
    if (!this.selectedProduct || !this.selectedVariant) return null;
    return (
      this.findCartLine(this.selectedProduct.productoId, this.selectedVariant.variantId) ?? null
    );
  }

  /**
   * Genera la referencia compuesta para acciones sobre una línea de carrito específica.
   * @param {CartLine} line - Línea del carrito a operar.
   * @returns {CartLineRef} Referencia estable para el padre.
   */
  getCartLineRef(line: CartLine): CartLineRef {
    return { productoId: line.productoId, variantId: line.variantId };
  }

  /**
   * Construye una etiqueta secundaria para cada producto del catálogo.
   * @param {CatalogProduct} product - Producto consultado.
   * @returns {string} Texto resumido con variantes y stock.
   */
  getProductMeta(product: CatalogProduct): string {
    return `${product.variants.length} variante${product.variants.length === 1 ? '' : 's'} · ${product.stockDisponible} disponibles`;
  }

  /**
   * Garantiza que siempre exista una selección válida visible en el catálogo.
   */
  private ensureValidSelection(): void {
    const firstProduct = this.filteredCatalogProducts[0] ?? null;
    if (!firstProduct) {
      this.selectedProductId = null;
      this.selectedVariantId = null;
      return;
    }

    const selectedProductStillExists = this.filteredCatalogProducts.some(
      (product) => product.productoId === this.selectedProductId,
    );
    if (!selectedProductStillExists) this.selectedProductId = firstProduct.productoId;

    const currentProduct = this.filteredCatalogProducts.find(
      (product) => product.productoId === this.selectedProductId,
    );
    const variantExists = currentProduct?.variants.some(
      (variant) => variant.variantId === this.selectedVariantId,
    );
    if (!variantExists) this.selectedVariantId = currentProduct?.variants[0]?.variantId ?? null;
  }

  /**
   * Busca una línea del carrito por producto y variante.
   * @param {string} productoId - Producto base del catálogo.
   * @param {string} variantId - Variante específica.
   * @returns {CartLine | undefined} Línea encontrada si existe.
   */
  private findCartLine(productoId: string, variantId: string): CartLine | undefined {
    return this.cartLines.find(
      (line) => line.productoId === productoId && line.variantId === variantId,
    );
  }

  /**
   * Hace scroll suave hasta la siguiente sección. En desktop usa el panel interno
   * del catálogo; en mobile usa el viewport del wizard porque el panel crece natural.
   * @param {'product' | 'variant' | 'units'} section - Sección de destino a enfocar.
   */
  private scrollToSection(section: 'product' | 'variant' | 'units'): void {
    setTimeout(() => {
      const target =
        section === 'product'
          ? this.productSection?.nativeElement
          : section === 'variant'
            ? this.variantSection?.nativeElement
            : this.unitsSection?.nativeElement;
      const container = this.catalogScrollContainer?.nativeElement;
      if (!target || !container) return;

      const hasInternalScroll = container.scrollHeight > container.clientHeight + 1;
      if (!hasInternalScroll) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const nextTop = Math.max(0, target.offsetTop - container.offsetTop - 12);
      container.scrollTo({ top: nextTop, behavior: 'smooth' });
    }, 0);
  }

  /**
   * Restaura la posición exacta del catálogo donde el usuario eligió el producto.
   */
  private restoreProductScroll(): void {
    setTimeout(() => {
      const container = this.catalogScrollContainer?.nativeElement;
      if (!container) return;
      if (container.scrollHeight > container.clientHeight + 1) {
        container.scrollTo({
          top: this.lastProductScrollTop,
          behavior: 'smooth',
        });
        return;
      }
      this.productSection?.nativeElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 0);
  }
}
