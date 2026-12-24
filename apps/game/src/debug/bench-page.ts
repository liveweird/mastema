// What the benchmark needs of the page: a line that shows it, and word when the tab is hidden.
import type { BenchPage } from './bench';

/** Low on the left, where neither the tick nor the bars stand. */
export function createBenchPage(): BenchPage {
  const line = document.createElement('p');
  line.id = 'bench';
  line.setAttribute('role', 'status');
  Object.assign(line.style, {
    position: 'fixed',
    left: '0.75rem',
    bottom: '0.5rem',
    margin: '0',
    maxWidth: '24rem',
    pointerEvents: 'none',
    color: '#e8ddc4',
    background: 'rgb(8 6 5 / 72%)',
    font: '0.75rem/1.4 monospace',
  });
  document.body.append(line);
  return {
    show: (text) => {
      line.textContent = text;
    },
    watch: (hidden) => {
      const note = (): void => {
        if (document.hidden) hidden();
      };
      note();
      document.addEventListener('visibilitychange', note);
    },
  };
}
