import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { Architecture } from './architecture/architecture';
import { Calculator } from './calculator/calculator';
import { ApiClient } from './api-client/api-client';
import { Pipeline } from './pipeline/pipeline';

export type PlaygroundTab = 'architecture' | 'calculator' | 'api' | 'pipeline';

@Component({
  selector: 'app-playground',
  imports: [Architecture, Calculator, ApiClient, Pipeline],
  templateUrl: './playground.html',
  styleUrl: './playground.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Playground {
  protected readonly activePlaygroundTab = signal<PlaygroundTab>('architecture');

  protected setActivePlaygroundTab(tab: PlaygroundTab): void {
    this.activePlaygroundTab.set(tab);
  }
}
