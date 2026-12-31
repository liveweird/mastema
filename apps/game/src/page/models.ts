// The page of the model browser, in the elements of index.html: the models on the left, the lights,
// the act or the state and the camera on the right, and between them what models/boot.ts draws. A
// pick of a model is another page. What is shown is written into the address (models/address.ts).
import './models.css';

import { type ModelsState, writeModels } from '../models/address';
import { GROUPS, type Model, MODELS } from '../models/catalogue';
import { lastPerFrame, type ModelsStage } from '../models/handle';
import { DEFAULT_LAMP, type Lamp, LAMP, PRESETS } from '../models/lighting';
import type { Options } from '../options';
import { find } from './find';
import type { Loading } from './loading';
import { titleAddress } from './start';

/** How far a press of a walking key turns the model, as a drag in heights of the picture. */
const TURNED = 0.03;
/** How much farther off the camera is after "Further". */
const FURTHER = 1.2;

/** Back to the title, by its button and by Escape, which no dialog has taken. */
function leaves(root: HTMLElement): void {
  const toTitle = (): void => {
    location.assign(titleAddress(location));
  };
  find(root, 'button[data-title]', HTMLButtonElement).addEventListener('click', toTitle);
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || event.defaultPrevented) return;
    if (!document.querySelector('dialog[open]')) toTitle();
  });
}

/**
 * The list of the models, as links under headings that open and close, that of the one shown open.
 * Returns what writes their addresses for what is shown.
 */
function listed(root: HTMLElement, shown: Model): (state: ModelsState) => void {
  const groups = find(root, '[data-groups]', HTMLElement);
  const links = GROUPS.flatMap((group) => {
    const heading = document.createElement('summary');
    heading.textContent = group.name;
    const list = document.createElement('ul');
    list.ariaLabel = group.name;
    const details = document.createElement('details');
    details.dataset['group'] = group.id;
    details.open = group.id === shown.group;
    details.append(heading, list);
    groups.append(details);
    return MODELS.filter((model) => model.group === group.id).map(({ id, name }) => {
      const link = document.createElement('a');
      link.textContent = name;
      if (id === shown.id) link.setAttribute('aria-current', 'page');
      // In the place of this page, so that Back leads to where the browser was opened from.
      link.addEventListener('click', (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        location.replace(link.href);
      });
      const item = document.createElement('li');
      item.append(link);
      list.append(item);
      return { id, link };
    });
  });
  return (state) => {
    for (const { id, link } of links) {
      link.href = writeModels(location.search, { ...state, model: id });
    }
  };
}

/** A radio button for each preset of lights. Returns them. */
function presets(root: HTMLElement): readonly HTMLInputElement[] {
  const lights = find(root, '[data-lights]', HTMLFieldSetElement);
  return PRESETS.map(({ id, name }) => {
    const radio = document.createElement('input');
    Object.assign(radio, { type: 'radio', name: 'light', value: id, autocomplete: 'off' });
    const label = document.createElement('label');
    label.append(radio, ` ${name}`);
    lights.append(label);
    return radio;
  });
}

/** The controls of the lamp. */
function lampControls(root: HTMLElement) {
  const lamp = find(root, '[data-lamp]', HTMLFieldSetElement);
  const named = (name: string): HTMLInputElement =>
    find(lamp, `input[name="${name}"]`, HTMLInputElement);
  const [lit, round, height, colour, percent] = [
    named('lit'),
    named('round'),
    named('height'),
    named('colour'),
    named('percent'),
  ];
  for (const [slider, { least, most }] of [
    [height, LAMP.height],
    [percent, LAMP.percent],
  ] as const) {
    slider.min = String(least);
    slider.max = String(most);
  }
  const output = (slider: HTMLInputElement, text: string): void => {
    find(lamp, `output[for="${slider.id}"]`, HTMLOutputElement).textContent = text;
  };
  const read = (): Lamp => ({
    round: Number(round.value),
    height: Number(height.value),
    colour: colour.value.slice(1),
    percent: Number(percent.value),
  });
  const write = (set: Lamp): void => {
    round.value = String(set.round);
    height.value = String(set.height);
    colour.value = `#${set.colour}`;
    percent.value = String(set.percent);
    output(round, `${String(set.round)}°`);
    output(height, `${String(set.height)} m`);
    output(percent, `${String(set.percent)} %`);
  };
  write(DEFAULT_LAMP);
  return { lit, sliders: [round, height, colour, percent], read, write };
}

/**
 * The panel of the act of a figure, which has its clip and its steps, or of the state of a thing.
 * A thing that is only ever one way has none. Returns what writes what is shown into it.
 */
function actPanel(root: HTMLElement, stage: ModelsStage): (state: ModelsState) => void {
  const panel = find(root, '[data-acts]', HTMLFieldSetElement);
  const select = find(panel, 'select[name="act"]', HTMLSelectElement);
  const clip = find(panel, '[data-clip]', HTMLElement);
  const play = find(panel, 'button[data-play]', HTMLButtonElement);
  const figure = stage.model.kind === 'figure';
  const choices = figure ? stage.acts : stage.states;
  panel.hidden = choices.length === 0;
  select.append(...choices.map(({ id, name }) => new Option(name, id)));
  if (!figure) {
    const name = 'State';
    find(panel, 'legend', HTMLLegendElement).textContent = name;
    select.ariaLabel = name;
    for (const part of [clip, ...panel.querySelectorAll<HTMLElement>('.row')]) part.hidden = true;
  }
  return (state) => {
    select.value = state.clip;
    play.textContent = stage.playing() ? 'Pause' : 'Play';
    const act = stage.acts.find(({ id }) => id === state.clip);
    const at = stage.playing() ? '' : ` · ${String(stage.at())} of ${String(act?.ticks)} ticks`;
    clip.textContent = `${act?.clip ?? ''}${at}`;
  };
}

/** Fills the panels, ties them to the stage and shows them. */
function show(
  root: HTMLElement,
  view: HTMLCanvasElement,
  stage: ModelsStage,
  { bindings }: Options,
): void {
  const addressed = listed(root, stage.model);
  const radios = presets(root);
  const { lit, sliders, read, write } = lampControls(root);
  const posed = actPanel(root, stage);
  const acts = find(root, 'select[name="act"]', HTMLSelectElement);
  const turn = find(root, 'button[data-turn]', HTMLButtonElement);

  /** Writes what is shown into the controls and the links. */
  const sync = (): void => {
    const state = stage.state();
    for (const radio of radios) radio.checked = radio.value === state.light;
    lit.checked = state.lamp !== null;
    if (state.lamp) write(state.lamp);
    posed(state);
    turn.setAttribute('aria-pressed', String(stage.turning()));
    addressed(state);
  };
  const address = (): void => {
    history.replaceState(history.state, '', writeModels(location.search, stage.state()));
  };
  /** Writes what is shown into the address, and into the controls. */
  const changed = (): void => {
    address();
    sync();
  };

  for (const radio of radios) {
    radio.addEventListener('change', () => {
      stage.light(radio.value);
      changed();
    });
  }
  // While a slider moves the address follows a few times a second: the browser takes no more.
  const addressSoon = lastPerFrame<null>(address, (run) => setTimeout(run, 250));
  const lamp = lastPerFrame<Lamp | null>(
    (set) => {
      stage.lamp(set);
      sync();
      // Only now: before its frame, the stage has the lamp that was.
      addressSoon(null);
    },
    (run) => requestAnimationFrame(run),
  );
  lit.addEventListener('change', () => {
    lamp(lit.checked ? read() : null);
  });
  for (const slider of sliders) {
    // A lamp that is set is lit.
    slider.addEventListener('input', () => {
      lamp(read());
    });
  }
  acts.addEventListener('change', () => {
    stage.act(acts.value);
    changed();
  });

  const does = (selector: string, deed: () => void): void => {
    find(root, selector, HTMLButtonElement).addEventListener('click', () => {
      deed();
      sync();
    });
  };
  does('button[data-play]', () => {
    if (stage.playing()) stage.pause();
    else stage.play();
  });
  for (const by of [-1, 1]) {
    does(`button[data-step="${String(by)}"]`, () => {
      stage.step(by);
    });
  }
  does('button[data-closer]', () => {
    stage.zoom(1 / FURTHER);
  });
  does('button[data-further]', () => {
    stage.zoom(FURTHER);
  });
  does('button[data-reset]', stage.reset);
  does('button[data-turn]', () => {
    stage.turntable(!stage.turning());
  });

  const picture = find(root, '[data-picture]', HTMLElement);
  picture.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const action = bindings[event.code];
    if (action?.act !== 'move') return;
    event.preventDefault();
    stage.turn(action.right * TURNED, action.up * TURNED);
  });
  // The mouse on the model is the picture's too, for the keys that follow.
  view.addEventListener('mousedown', (event) => {
    event.preventDefault();
    picture.focus({ preventScroll: true });
  });

  changed();
  root.hidden = false;
  find(root, 'a[aria-current]', HTMLAnchorElement).focus();
}

/**
 * Draws what `asked` names into the canvas, with the panels of `root` over it once it can be seen.
 * A paused page has them only with `hud=1`, so that reference pictures hold the canvas alone.
 */
export async function openModels(
  root: HTMLElement,
  view: HTMLCanvasElement,
  options: Options,
  asked: ModelsState,
  told: Loading['at'],
): Promise<ModelsStage> {
  // From the start, so that a player can leave while it loads.
  leaves(root);
  const { bootModels } = await import('../models/boot');
  const stage = await bootModels(view, options, asked, told);
  if (!options.paused || options.hud) {
    void stage.begun.then(() => {
      show(root, view, stage, options);
    });
  }
  return stage;
}
