// The button that fills the screen with the page, and leaves it again. The browser has keys of its
// own for both, so the button's label goes by what the document says.

export function attachFullScreen(button: HTMLButtonElement, page: Document): void {
  const label = (): void => {
    button.textContent = page.fullscreenElement === null ? 'Full screen' : 'Leave full screen';
  };
  button.addEventListener('click', () => {
    // The whole page, so that the menu and the HUD come along.
    const asked =
      page.fullscreenElement === null
        ? page.documentElement.requestFullscreen()
        : page.exitFullscreen();
    // A browser may refuse, and the page then stays as it is.
    void asked.catch(() => undefined);
  });
  page.addEventListener('fullscreenchange', label);
  label();
  button.hidden = !page.fullscreenEnabled;
}
