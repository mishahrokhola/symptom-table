import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ACUTE_COLOR, AD_COLOR } from '../ui/colors';
import { KEYWORD_PALETTE, SettingsStore } from '../settings.store';

@Component({
  selector: 'app-markers',
  templateUrl: './markers.html',
  styleUrl: './markers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Markers {
  protected readonly settings = inject(SettingsStore);
  protected readonly palette = KEYWORD_PALETTE;
  protected readonly adColor = AD_COLOR;
  protected readonly acuteColor = ACUTE_COLOR;
  protected readonly newColor = signal(this.settings.nextFreeColor());

  protected add(input: HTMLInputElement): void {
    this.settings.addKeyword(input.value, this.newColor());
    input.value = '';
    this.newColor.set(this.settings.nextFreeColor());
  }
}
