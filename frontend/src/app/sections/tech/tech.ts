import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { NgSwitch, NgSwitchCase } from '@angular/common';

export type TechTab = 'backend' | 'cloud' | 'databases' | 'devops' | 'integrations';

@Component({
  selector: 'app-tech',
  imports: [NgSwitch, NgSwitchCase],
  templateUrl: './tech.html',
  styleUrl: './tech.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tech {
  protected readonly activeTab = signal<TechTab>('backend');

  protected setActiveTab(tab: TechTab): void {
    this.activeTab.set(tab);
  }
}
