import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-hosting',
  imports: [],
  templateUrl: './hosting.html',
  styleUrl: './hosting.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Hosting {
  /** Which node of the hosting diagram is hovered, to highlight its paths and card. */
  protected readonly hoveredHostingNode = signal<string | null>(null);
}
