import { Component, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../i18n/language.service';
import { LibraryService } from './library.service';

/** Which group of people this device looks at, and the form to make or change one. */
@Component({
  selector: 'app-groups',
  templateUrl: './groups.html',
  styleUrl: './groups.scss',
})
export class Groups {
  protected readonly library = inject(LibraryService);
  protected readonly i18n = inject(LanguageService);

  /** 'new', a group id, or nothing when the form is closed. */
  protected readonly editing = signal<string | null>(null);
  protected readonly joining = signal(false);
  protected readonly group = computed(() => this.library.groups().find((g) => g.id === this.editing()));

  protected isTicked(id: string): boolean {
    const me = this.library.currentMember()?.id;
    return this.group() ? this.group()!.memberIds.includes(id) : id === me;
  }

  protected open(id: string): void {
    this.editing.set(id);
  }

  protected save(event: Event, form: HTMLFormElement, name: string): void {
    event.preventDefault();
    if (!name.trim()) return;
    const ids = [...form.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map((box) => box.value);
    const group = this.group();
    if (group) this.library.updateGroup(group.id, name, ids);
    else this.library.createGroup(name, ids);
    this.editing.set(null);
  }

  protected join(event: Event, code: string): void {
    event.preventDefault();
    if (!code.trim()) return;
    this.library.joinGroup(code);
    this.joining.set(false);
  }

  protected remove(id: string): void {
    this.library.deleteGroup(id);
    this.editing.set(null);
  }
}
