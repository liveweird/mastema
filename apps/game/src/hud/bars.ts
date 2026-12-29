// The player's bars, the chips of what lies on him, his skill row and the bar of a channel, and a
// bar over each hurt enemy. They only show what `state.ts` read. The DOM is written only when a value
// changes.
import { type ChipView, chipText, type Harm } from './effects';
import type { ChannelView, HandLineView, HudView, SlotView } from './state';
import { stateText } from './state';

/** Runs `write` when the value is not the one of the call before. */
export function onChange<T>(write: (value: T) => void): (value: T) => void {
  let last: T | undefined;
  return (value) => {
    if (value === last) return;
    last = value;
    write(value);
  };
}

const add = <K extends keyof HTMLElementTagNameMap>(
  to: Element,
  tag: K,
  className = '',
): HTMLElementTagNameMap[K] => {
  const element = to.ownerDocument.createElement(tag);
  if (className) element.className = className;
  to.append(element);
  return element;
};

/** A bar that empties towards its start, and the number on it. */
function bar(to: Element, name: string): (share: number, amount: number) => void {
  const element = add(to, 'div', `bar ${name}`);
  element.setAttribute('role', 'meter');
  element.setAttribute('aria-label', name);
  const fill = add(element, 'i');
  const number = add(element, 'span');
  const width = onChange((share: number) => {
    fill.style.width = `${String(share * 100)}%`;
  });
  const text = onChange((amount: number) => {
    number.textContent = String(amount);
    element.setAttribute('aria-valuenow', String(amount));
  });
  return (share, amount) => {
    // In thousandths: finer would not show.
    width(Math.round(share * 1000) / 1000);
    text(amount);
  };
}

/** A skill of the row: its key, its name, and why it cannot be used. */
export interface Label {
  readonly skill: string;
  readonly key: string;
  readonly name: string;
}

function slot(to: Element, { skill, key, name }: Label): (view: SlotView) => void {
  const element = add(to, 'li', 'skill');
  element.dataset.skill = skill;
  add(element, 'kbd').textContent = key;
  const title = add(element, 'b');
  title.textContent = name;
  const named = onChange((text: string) => {
    title.textContent = text;
  });
  const left = add(element, 'em', 'stock');
  left.hidden = true;
  const stock = onChange((count: number | null) => {
    left.hidden = count === null;
    left.textContent = count === null ? '' : String(count);
  });
  const state = add(element, 'small');
  const flag = (flagName: string) =>
    onChange((on: boolean) => {
      element.toggleAttribute(flagName, on);
    });
  const unusable = flag('data-unusable');
  const inUse = flag('data-in-use');
  const refused = flag('data-refused');
  let tenths = 0;
  const reason = onChange((code: string) => {
    state.textContent = code;
  });
  const costs = flag('data-cost');
  let price = 0;
  let priceText = '';
  // That of a skill changes with the weapon in his hand.
  const asks = onChange((id: string) => {
    element.dataset.skill = id;
  });
  return (view) => {
    asks(view.skill);
    unusable(view.unusable);
    inUse(view.inUse);
    refused(view.refused);
    stock(view.stock);
    if (view.name !== null) named(view.name);
    if (view.refusal === 'cooldown') {
      // The text is made again only when what it says changes.
      const now = Math.ceil(view.cooldown / 6);
      if (now !== tenths) {
        tenths = now;
        reason(stateText('cooldown', view.cooldown));
      }
    } else {
      tenths = 0;
      // With nothing against it, a slot that costs says what.
      const cost = view.refusal === null ? view.cost : null;
      costs(cost !== null);
      if (cost !== null && cost !== price) {
        price = cost;
        priceText = `${String(price)} energy`;
      }
      reason(cost !== null ? priceText : stateText(view.refusal, 0, view.skill));
    }
  };
}

function chip(to: Element): (view: ChipView | undefined) => void {
  const element = add(to, 'li');
  const name = add(element, 'b');
  const time = add(element, 'small');
  const hidden = onChange((value: boolean) => {
    element.hidden = value;
  });
  const effect = onChange((view: string) => {
    element.dataset.effect = view;
  });
  const named = onChange((text: string) => {
    name.textContent = text;
  });
  const seconds = onChange((left: number | null) => {
    time.textContent = chipText(left);
  });
  return (view) => {
    hidden(view === undefined);
    if (!view) return;
    effect(view.effect);
    named(view.name);
    seconds(view.seconds);
  };
}

/** A row of chips, of which as many are made as have ever shown at once. */
function chipRow(to: Element): (views: readonly ChipView[]) => void {
  const row = add(to, 'ul', 'effects');
  const chips: ((view: ChipView | undefined) => void)[] = [];
  return (views) => {
    while (chips.length < views.length) chips.push(chip(row));
    for (let i = 0; i < chips.length; i++) chips[i]?.(views[i]);
  };
}

function channelBar(to: Element): (view: ChannelView) => void {
  const element = add(to, 'div', 'bar channel');
  element.setAttribute('role', 'progressbar');
  element.hidden = true;
  const fill = add(element, 'i');
  const text = add(element, 'span');
  const named = onChange((name: string | null) => {
    element.hidden = name === null;
    element.setAttribute('aria-label', name ?? '');
    text.textContent = name ?? '';
  });
  const width = onChange((thousandths: number) => {
    fill.style.width = `${String(thousandths / 10)}%`;
  });
  return ({ name, share }) => {
    named(name);
    width(Math.round(share * 1000));
  };
}

/** The line that names what the free hand would do, with its key, or says why it did nothing. */
function handLine(to: Element, key: string): (view: HandLineView) => void {
  const element = add(to, 'div', 'hand');
  element.hidden = true;
  const press = add(element, 'kbd');
  press.textContent = key;
  const words = add(element, 'span');
  const asks = onChange((ask: boolean) => {
    press.hidden = !ask;
  });
  const written = onChange((text: string | null) => {
    element.hidden = text === null;
    words.textContent = text ?? '';
  });
  return ({ ask, text }) => {
    asks(ask);
    written(text);
  };
}

/**
 * The sign that he sneaks, with the key that ends it. While a lit torch gives him away it says so,
 * with the key that lets it fall.
 */
function sneakSign(to: Element, { sneak, drop }: OtherKeys): (view: HudView) => void {
  const element = add(to, 'div', 'sneaking');
  element.hidden = true;
  add(element, 'kbd').textContent = sneak;
  const words = add(element, 'span');
  const press = add(element, 'kbd');
  press.textContent = drop;
  const undo = add(element, 'span');
  undo.textContent = 'drops it';
  const hidden = onChange((value: boolean) => {
    element.hidden = value;
  });
  const warns = onChange((lit: boolean) => {
    words.textContent = lit ? 'Sneaking, but your torch gives you away' : 'Sneaking';
    press.hidden = !lit;
    undo.hidden = !lit;
    element.toggleAttribute('data-torch', lit);
  });
  return ({ sneaking, torchShows }) => {
    hidden(!sneaking);
    warns(torchShows);
  };
}

/** What is printed on the keys that are no skill's. */
export interface OtherKeys {
  readonly hand: string;
  readonly sneak: string;
  readonly drop: string;
}

/**
 * The player's two bars, his chips, the row of skills, the bar of a channel, the line of the free
 * hand and the sign that he sneaks, in `panel`.
 */
export function createBars(
  panel: Element,
  labels: readonly Label[],
  keys: OtherKeys,
): (view: HudView) => void {
  const health = bar(panel, 'health');
  const energy = bar(panel, 'energy');
  const effects = chipRow(panel);
  const row = add(panel, 'ol', 'skills');
  const slots = labels.map((label) => slot(row, label));
  const channel = channelBar(panel);
  const hand = handLine(panel, keys.hand);
  const sneaking = sneakSign(panel, keys);
  return (view) => {
    // Up for health, so that the living never show 0; down for energy, so that 29 is not 30.
    health(view.healthShare, Math.ceil(view.health));
    energy(view.energyShare, Math.floor(view.energy));
    for (let i = 0; i < slots.length; i++) {
      const each = view.slots[i];
      if (each) slots[i]?.(each);
    }
    effects(view.effects);
    sneaking(view);
    channel(view.channel);
    hand(view.hand);
  };
}

/** A bar over one enemy. `place` puts it at a spot of the picture, as shares of its size. */
export interface FoeBar {
  /**
   * `share` is what is left of its health, `strength` how much of the bar shows, `harm` what colours
   * it.
   */
  show(shown: boolean, share: number, strength: number, harm: Harm | null): void;
  place(u: number, v: number): void;
}

export function createFoeBar(to: Element, id: number): FoeBar {
  const element = add(to, 'div', 'bar health foe');
  element.dataset.foe = String(id);
  element.hidden = true;
  const fill = add(element, 'i');
  const hidden = onChange((value: boolean) => {
    element.hidden = value;
  });
  const width = onChange((share: number) => {
    fill.style.width = `${String(share * 100)}%`;
  });
  const opacity = onChange((hundredths: number) => {
    element.style.opacity = String(hundredths / 100);
  });
  const left = onChange((u: number) => {
    element.style.left = `${String(u / 10)}%`;
  });
  const top = onChange((v: number) => {
    element.style.top = `${String(v / 10)}%`;
  });
  const colour = onChange((harm: Harm | null) => {
    element.dataset.harm = harm ?? '';
  });
  return {
    show: (shown, share, strength, harm) => {
      colour(harm);
      hidden(!shown);
      width(Math.round(share * 1000) / 1000);
      opacity(Math.round(strength * 100));
    },
    place: (u, v) => {
      left(Math.round(u * 1000));
      top(Math.round(v * 1000));
    },
  };
}
