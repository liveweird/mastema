// Hands the player a file that the page has made, as the browser keeps its downloads.

export function download(name: string, json: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(json)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Not before the click has taken it.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  });
}
