import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';

export type HostingNode = 'client' | 'route53' | 'cloudfront' | 'acm' | 's3';

@Component({
  selector: 'app-hosting',
  imports: [],
  templateUrl: './hosting.html',
  styleUrl: './hosting.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Hosting {
  /** The node or card under the mouse pointer. */
  protected readonly hoveredHostingNode = signal<HostingNode | null>(null);
  /**
   * The node chosen by keyboard focus or by a tap. Kept apart from the hover state because a tap
   * also sends mouseenter and mouseleave, and that mouseleave must not clear the choice.
   */
  protected readonly selectedHostingNode = signal<HostingNode | null>(null);
  /** The node whose paths and card are highlighted: the hovered one, else the selected one. */
  protected readonly activeHostingNode = computed(
    () => this.hoveredHostingNode() ?? this.selectedHostingNode(),
  );
}
