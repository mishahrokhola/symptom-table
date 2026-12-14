import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Keyword } from '../../core';
import { KEYWORD_PALETTE, SettingsStore } from '../settings.store';
import { ACUTE_COLOR, AD_COLOR, INJECTION_COLOR } from '../ui/colors';

/** "Позначки" settings in a native modal <dialog>: keywords with colours, explanation of automatic marks, storage consent. */
@Component({
  selector: 'app-markers-dialog',
  templateUrl: './markers.html',
  styleUrl: './markers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkersDialog {
  protected readonly settings = inject(SettingsStore);
  protected readonly palette = KEYWORD_PALETTE;
  protected readonly adColor = AD_COLOR;
  protected readonly acuteColor = ACUTE_COLOR;
  protected readonly injectionColor = INJECTION_COLOR;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private opener: HTMLElement | null = null;

  /** Id of the word being edited (pencil); colours are only shown while editing. */
  protected readonly editing = signal<string | null>(null);
  protected readonly draftColor = signal('');
  protected readonly editError = signal<string | null>(null);

  open(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClose(): void {
    this.cancel();
    this.opener?.focus();
    this.opener = null;
  }

  /** A click on the dimmed area outside the sheet closes the dialog. */
  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }

  protected edit(k: Keyword): void {
    this.editing.set(k.id);
    this.draftColor.set(k.color);
    this.editError.set(null);
    afterNextRender(() => this.dialog().nativeElement.querySelector<HTMLInputElement>('.edit input')?.select(), {
      injector: this.injector,
    });
  }

  protected save(id: string, input: HTMLInputElement): void {
    const error = this.settings.updateKeyword(id, input.value, this.draftColor());
    if (error) {
      this.editError.set(error);
      input.focus();
      return;
    }
    this.editing.set(null);
    this.focusPencil(id);
  }

  protected cancel(): void {
    const id = this.editing();
    if (id === null) return;
    this.editing.set(null);
    this.editError.set(null);
    this.focusPencil(id);
  }

  /** Keep keyboard focus on the row that was just edited. */
  private focusPencil(id: string): void {
    const index = this.settings.keywords().findIndex((k) => k.id === id);
    afterNextRender(
      () => this.host.nativeElement.querySelectorAll<HTMLElement>('.word')[index]?.querySelector('button')?.focus(),
      { injector: this.injector },
    );
  }

  protected add(input: HTMLInputElement): void {
    this.settings.addKeyword(input.value, this.settings.nextFreeColor());
    input.value = '';
    input.focus();
  }
}
