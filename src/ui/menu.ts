/** Main menu and the new-game setup screen. */

import { PLAYER_COLORS } from '../game/constants';
import type { GameConfig, SeatConfig } from '../game/state';
import type { Difficulty } from '../game/types';
import { clear, el, qs, toast } from './dom';
import { rulesDialog } from './modals';

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const BOT_NAMES = ['Mara', 'Ion', 'Petra', 'Sorin', 'Vlad'];
const MIN_SEATS = 2;
const MAX_SEATS = PLAYER_COLORS.length;
const DRAFT_KEY = 'hex-island:table';

type Preset = 'bots' | 'friends';

export interface MenuHooks {
  onStart(config: GameConfig, humanIndex: number): void;
  onContinue(): void;
  hasSave(): boolean;
}

export function showScreen(id: 'menu' | 'new' | 'game') {
  for (const name of ['menu', 'new', 'game'] as const) {
    qs(`#screen-${name}`).classList.toggle('hidden', name !== id);
  }
}

function presetSeats(preset: Preset): SeatConfig[] {
  if (preset === 'friends') {
    return [0, 1, 2].map((i) => ({ name: `Player ${i + 1}`, colorIndex: i, isBot: false, difficulty: null }));
  }
  return [
    { name: 'You', colorIndex: 0, isBot: false, difficulty: null },
    { name: BOT_NAMES[0], colorIndex: 1, isBot: true, difficulty: 'normal' },
    { name: BOT_NAMES[1], colorIndex: 2, isBot: true, difficulty: 'normal' },
  ];
}

/** The last table, so a group of friends does not retype their names. */
function loadDraft(): { preset: Preset; seats: SeatConfig[] } | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { preset: Preset; seats: SeatConfig[] };
    if (!Array.isArray(parsed.seats) || parsed.seats.length < MIN_SEATS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setupMenu(hooks: MenuHooks) {
  const saved = loadDraft();
  let preset: Preset = saved?.preset ?? 'bots';
  let seats: SeatConfig[] = saved?.seats ?? presetSeats(preset);

  buildMenuArt();
  setupInstall();

  const continueBtn = qs<HTMLButtonElement>('#btn-continue');
  const refreshContinue = () => {
    continueBtn.classList.toggle('hidden', !hooks.hasSave());
  };
  refreshContinue();

  const openSetup = (which: Preset) => {
    const last = loadDraft();
    preset = which;
    seats = last && last.preset === which ? last.seats : presetSeats(which);
    refreshForm();
    showScreen('new');
  };

  qs('#btn-new-game').onclick = () => openSetup('bots');
  qs('#btn-friends').onclick = () => openSetup('friends');
  continueBtn.onclick = () => hooks.onContinue();
  qs('#btn-how-to').onclick = () => void rulesDialog();
  qs('#btn-back-menu').onclick = () => {
    refreshContinue();
    showScreen('menu');
  };

  const presetRow = qs('#preset-row');
  const seatList = qs('#seat-list');
  const addBtn = qs<HTMLButtonElement>('#btn-add-seat');
  const summary = qs('#seat-summary');

  const usedColours = () => new Set(seats.map((s) => s.colorIndex));

  const nextFreeColour = (from: number) => {
    const used = usedColours();
    for (let step = 1; step <= PLAYER_COLORS.length; step++) {
      const candidate = (from + step) % PLAYER_COLORS.length;
      if (!used.has(candidate)) return candidate;
    }
    return from;
  };

  const freeBotName = () => BOT_NAMES.find((n) => !seats.some((s) => s.name === n)) ?? 'Bot';

  const refreshForm = () => {
    for (const button of presetRow.querySelectorAll<HTMLElement>('.seg-btn')) {
      button.classList.toggle('is-active', button.dataset.preset === preset);
      button.onclick = () => {
        preset = button.dataset.preset as Preset;
        seats = presetSeats(preset);
        refreshForm();
      };
    }

    clear(seatList);
    seats.forEach((seat, index) => {
      const colour = PLAYER_COLORS[seat.colorIndex];

      const swatch = el('button', {
        class: 'seat-swatch',
        type: 'button',
        style: { background: colour.color },
        title: `${colour.name} - tap to change`,
        'aria-label': `Colour: ${colour.name}. Tap to change.`,
        onclick: () => {
          seat.colorIndex = nextFreeColour(seat.colorIndex);
          refreshForm();
        },
      });

      const name = el('input', {
        type: 'text',
        class: 'seat-name',
        maxlength: '14',
        value: seat.name,
        'aria-label': `Player ${index + 1} name`,
        disabled: seat.isBot,
      });
      name.addEventListener('input', () => {
        seat.name = name.value.trim() || `Player ${index + 1}`;
        persist();
      });

      const kind = el('div', { class: 'seg seg-sm' }, [
        el(
          'button',
          {
            class: `seg-btn${seat.isBot ? '' : ' is-active'}`,
            type: 'button',
            onclick: () => {
              if (!seat.isBot) return;
              seat.isBot = false;
              seat.difficulty = null;
              seat.name = `Player ${index + 1}`;
              refreshForm();
            },
          },
          'Person',
        ),
        el(
          'button',
          {
            class: `seg-btn${seat.isBot ? ' is-active' : ''}`,
            type: 'button',
            onclick: () => {
              if (seat.isBot) return;
              seat.isBot = true;
              seat.difficulty = 'normal';
              seat.name = freeBotName();
              refreshForm();
            },
          },
          'Bot',
        ),
      ]);

      const remove = el(
        'button',
        {
          class: 'seat-remove',
          type: 'button',
          'aria-label': `Remove ${seat.name}`,
          disabled: seats.length <= MIN_SEATS,
          onclick: () => {
            seats.splice(index, 1);
            refreshForm();
          },
        },
        '×',
      );

      const level = seat.isBot
        ? el(
            'div',
            { class: 'seg seg-sm seat-level' },
            DIFFICULTIES.map((d) =>
              el(
                'button',
                {
                  class: `seg-btn${seat.difficulty === d ? ' is-active' : ''}`,
                  type: 'button',
                  onclick: () => {
                    seat.difficulty = d;
                    refreshForm();
                  },
                },
                d[0].toUpperCase() + d.slice(1),
              ),
            ),
          )
        : null;

      seatList.append(
        el('li', { class: `seat${seat.isBot ? ' is-bot' : ''}`, style: { ['--accent' as string]: colour.color } }, [
          el('div', { class: 'seat-top' }, [swatch, name, remove]),
          el('div', { class: 'seat-bottom' }, [kind, level]),
        ]),
      );
    });

    addBtn.disabled = seats.length >= MAX_SEATS;
    addBtn.onclick = () => {
      if (seats.length >= MAX_SEATS) return;
      const friends = preset === 'friends';
      seats.push({
        name: friends ? `Player ${seats.length + 1}` : freeBotName(),
        colorIndex: nextFreeColour(seats[seats.length - 1]?.colorIndex ?? 0),
        isBot: !friends,
        difficulty: friends ? null : 'normal',
      });
      refreshForm();
    };

    const people = seats.filter((s) => !s.isBot).length;
    const bots = seats.length - people;
    summary.textContent =
      people > 1
        ? `${people} people share this phone${bots ? ` + ${bots} bot${bots > 1 ? 's' : ''}` : ''}. Hands are hidden between turns.`
        : people === 1
          ? `You against ${bots} bot${bots === 1 ? '' : 's'}.`
          : 'Add at least one person.';
    persist();
  };

  const persist = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ preset, seats }));
    } catch {
      // Private mode: the table just isn't remembered.
    }
  };

  qs('#btn-start').onclick = () => {
    const first = seats.findIndex((s) => !s.isBot);
    if (first < 0) {
      toast('At least one seat must be a person');
      return;
    }
    persist();
    hooks.onStart({ seats: seats.map((s) => ({ ...s })) }, first);
  };

  refreshForm();
  return { refreshContinue };
}

/* ------------------------------------------------------------------ *
 * Installing to the home screen
 * ------------------------------------------------------------------ */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function setupInstall() {
  const button = qs<HTMLButtonElement>('#btn-install');
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return;

  let deferred: InstallPromptEvent | null = null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    button.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => button.classList.add('hidden'));

  // Safari never fires beforeinstallprompt; it installs from the Share menu.
  if (ios) button.classList.remove('hidden');

  button.onclick = async () => {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      button.classList.add('hidden');
      return;
    }
    toast('In Safari: tap Share, then "Add to Home Screen"', 'info');
  };
}

function buildMenuArt() {
  const root = qs('#menu-art');
  clear(root);
  const base = `${import.meta.env.BASE_URL}assets/svg/`;
  for (const tile of ['tile_pasture', 'tile_hills', 'tile_forest', 'tile_fields', 'tile_mountains', 'tile_desert', 'tile_forest']) {
    root.append(el('img', { src: `${base}${tile}.svg`, alt: '', loading: 'lazy' }));
  }
}
