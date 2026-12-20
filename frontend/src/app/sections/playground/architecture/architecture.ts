import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIf } from '@angular/common';

@Component({
  selector: 'app-playground-architecture',
  imports: [NgIf],
  templateUrl: './architecture.html',
  styleUrl: './architecture.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Architecture {
  /** The tab stays mounted while hidden so every playground tab keeps its state. */
  readonly active = input(false);
}
