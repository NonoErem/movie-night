import { Component, computed, inject, signal } from '@angular/core';
import { groupLink } from '../auth/invite';
import { LanguageService } from '../i18n/language.service';
import { Group, LibraryService } from './library.service';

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
  /** A short line after copying, sharing or pasting. */
  protected readonly notice = signal('');
  /** Some browsers (Firefox) let pages write to the clipboard but not read it. */
  protected readonly canPaste = typeof navigator.clipboard?.readText === 'function';

  protected isTicked(id: string): boolean {
    const me = this.library.currentMember()?.id;
    return this.group() ? this.group()!.memberIds.includes(id) : id === me;
  }

  protected open(id: string): void {
    this.notice.set('');
    this.editing.set(id);
  }

  protected async copyCode(code: string): Promise<void> {
    const text = this.i18n.text();
    this.notice.set((await this.copy(code)) ? text.copied : text.copyFailed);
  }

  /** The phone's share sheet when there is one (messages, WhatsApp...), otherwise the clipboard. */
  protected async shareLink(group: Group): Promise<void> {
    const text = this.i18n.text();
    const url = groupLink(group.code!);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Movie Night', text: text.shareText(group.name), url });
        this.notice.set('');
        return;
      } catch (error) {
        // Closing the share sheet is not a failure.
        if ((error as Error).name === 'AbortError') return;
      }
    }
    this.notice.set((await this.copy(url)) ? text.linkCopied : text.copyFailed);
  }

  protected async paste(box: HTMLInputElement): Promise<void> {
    try {
      box.value = (await navigator.clipboard.readText()).trim().slice(0, 40);
      this.notice.set('');
    } catch {
      this.notice.set(this.i18n.text().pasteFailed);
    }
  }

  /** The clipboard API, or the older way that some phones and embedded browsers still need. */
  private async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const box = document.createElement('textarea');
      box.value = text;
      box.readOnly = true;
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.append(box);
      box.select();
      box.setSelectionRange(0, text.length);
      try {
        return document.execCommand('copy');
      } catch {
        return false;
      } finally {
        box.remove();
      }
    }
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
    this.notice.set('');
  }

  protected leave(id: string): void {
    if (!confirm(this.i18n.text().leaveGroupConfirm)) return;
    this.library.leaveGroup(id);
    this.editing.set(null);
  }

  protected remove(id: string): void {
    this.library.deleteGroup(id);
    this.editing.set(null);
  }
}
