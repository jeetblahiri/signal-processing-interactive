/** Offer text as a file download. */
export function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type })),
    a = document.createElement('a');
  a.download = name;
  a.href = url;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Put text on the clipboard. The clipboard API needs a secure page and permission, so fall
 * back to copying a selected field. Reports whether either worked.
 */
export async function copyText(text: string, field?: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const target = field ?? document.createElement('textarea');
    if (!field) {
      target.value = text;
      target.style.position = 'fixed';
      target.style.opacity = '0';
      // Inside an open modal dialog, only the dialog's own content can take focus.
      (document.querySelector('dialog[open]') ?? document.body).appendChild(target);
    }
    const prior = document.activeElement as HTMLElement | null;
    target.focus();
    target.select();
    let done = false;
    try {
      done = document.execCommand('copy');
    } catch {
      /* The field stays selected so the reader can copy it by hand. */
    }
    if (!field) {
      target.remove();
      prior?.focus();
    }
    return done;
  }
}
