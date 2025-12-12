import { Component, ChangeDetectionStrategy, output } from '@angular/core';

@Component({
  selector: 'app-model-info',
  templateUrl: './model-info.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelInfoComponent {
  closeModal = output<void>();

  onClose(event: Event): void {
    // Only close if the click is on the backdrop itself, not on the modal content
    if (event.target === event.currentTarget) {
      this.closeModal.emit();
    }
  }
}
