export async function closeDialogSmoothly(dialog: HTMLDialogElement | null): Promise<void> {
  if (!dialog || !dialog.open) return;
  if (dialog.hasAttribute('data-closing')) return;

  const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const durationMs = prefersReducedMotion ? 85 : 165;

  dialog.setAttribute('data-closing', '');
  void dialog.offsetWidth;

  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, durationMs);
  });

  if (!dialog.hasAttribute('data-closing')) return;
  dialog.removeAttribute('data-closing');

  if (dialog.open) {
    dialog.close();
  }
}
