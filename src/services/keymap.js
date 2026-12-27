/**
 * Keymap Service
 *
 * One keydown listener for the whole desktop. Bindings are data, registered by
 * feature modules and resolved against a scope stack so an open overlay can
 * shadow desktop bindings without every component growing its own listener.
 *
 * Chords are written as "$mod+1". "$mod" is the window-manager modifier,
 * configurable because a browser tab cannot use Super: Windows intercepts
 * Meta+digit before the page sees it. The default is Ctrl+Shift.
 *
 * "$alt" is the secondary modifier: Alt, unless $mod already contains Alt, in
 * which case it is Shift. Writing "alt" there would collapse "$mod+alt+N" onto
 * "$mod+N" and the newer binding would silently shadow the older.
 */

export const MOD_CHOICES = {
  'control+shift': { token: 'control+shift', label: 'Ctrl+Shift' },
  alt: { token: 'alt', label: 'Alt' },
  'control+alt': { token: 'control+alt', label: 'Ctrl+Alt' },
  control: { token: 'control', label: 'Ctrl' },
  meta: { token: 'meta', label: 'Super' },
};

/**
 * Chords the browser or OS takes before the page sees them. Binding these is
 * not an error — the handler simply never runs — so the keymap warns instead
 * of failing, and the desktop's own bindings avoid the list entirely.
 *
 * Meta+digit is here because Windows binds it to taskbar activation, which is
 * why Super is not the default window-manager modifier.
 */
export const RESERVED_CHORDS = new Set([
  // Chrome / Edge window and tab management
  'ctrl+shift+n', 'ctrl+shift+t', 'ctrl+shift+w', 'ctrl+shift+q',
  'ctrl+shift+p', 'ctrl+shift+o', 'ctrl+shift+b', 'ctrl+shift+d',
  'ctrl+shift+m', 'ctrl+shift+a', 'ctrl+shift+e',
  // Developer tools
  'ctrl+shift+i', 'ctrl+shift+j', 'ctrl+shift+c',
  // Reload and clear browsing data
  'ctrl+shift+r', 'ctrl+shift+delete',
  // Tab cycling
  'ctrl+shift+tab',
  // Windows itself: Ctrl+Shift+Esc opens the real Task Manager and never
  // reaches the page.
  'ctrl+shift+escape',
]);

/** Scopes, highest priority first. A binding only fires in an active scope. */
export const SCOPES = {
  MODAL: 'modal',
  RESIZE: 'resize',
  LAUNCHER: 'launcher',
  DESKTOP: 'desktop',
};

const SCOPE_ORDER = [SCOPES.MODAL, SCOPES.RESIZE, SCOPES.LAUNCHER, SCOPES.DESKTOP];

/** Normalize a key name so "Escape"/"esc"/"ESC" all match. */
function normalizeKey(key) {
  if (!key) return '';
  const k = String(key).toLowerCase();
  const aliases = {
    esc: 'escape',
    del: 'delete',
    ins: 'insert',
    return: 'enter',
    space: ' ',
    spacebar: ' ',
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    period: '.',
    comma: ',',
    slash: '/',
    backslash: '\\',
    backquote: '`',
    minus: '-',
    equal: '=',
  };
  return aliases[k] || k;
}

/**
 * Parse "ctrl+shift+escape" into a canonical descriptor.
 * Modifier order in the source string does not matter.
 */
export function parseChord(chord, mod = 'alt') {
  const parts = String(chord).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
  const descriptor = { ctrl: false, alt: false, shift: false, meta: false, key: '' };

  for (const part of parts) {
    if (part === '$mod') {
      for (const m of mod.split('+')) applyModifier(descriptor, m);
      continue;
    }
    if (part === '$alt') {
      applyModifier(descriptor, mod.split('+').includes('alt') ? 'shift' : 'alt');
      continue;
    }
    if (['ctrl', 'control', 'alt', 'shift', 'meta', 'super', 'cmd'].includes(part)) {
      applyModifier(descriptor, part);
      continue;
    }
    descriptor.key = normalizeKey(part);
  }

  return descriptor;
}

function applyModifier(descriptor, name) {
  switch (name) {
    case 'ctrl':
    case 'control': descriptor.ctrl = true; break;
    case 'alt': descriptor.alt = true; break;
    case 'shift': descriptor.shift = true; break;
    case 'meta':
    case 'super':
    case 'cmd': descriptor.meta = true; break;
    default: break;
  }
}

/** Stable string form of a descriptor, used as the lookup key. */
export function descriptorId(d) {
  return [
    d.ctrl ? 'ctrl' : '',
    d.alt ? 'alt' : '',
    d.shift ? 'shift' : '',
    d.meta ? 'meta' : '',
    d.key,
  ].filter(Boolean).join('+');
}

/**
 * Physical keys whose event.key changes when Shift is held. Because the
 * window-manager modifier includes Shift, these have to be read from
 * event.code or "Ctrl+Shift+1" would arrive as "!" and "Ctrl+Shift+." as ">".
 */
const CODE_KEYS = {
  Period: '.',
  Comma: ',',
  Slash: '/',
  Backslash: '\\',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  NumpadAdd: '=',
  NumpadSubtract: '-',
  Numpad0: '0',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
};

/** Describe a live KeyboardEvent in the same terms as a parsed chord. */
export function eventDescriptor(event) {
  const code = event.code || '';
  const digit = /^Digit(\d)$/.exec(code);
  const letter = /^Key([A-Z])$/.exec(code);

  let key;
  if (digit) key = digit[1];
  else if (letter) key = letter[1].toLowerCase();
  else if (CODE_KEYS[code]) key = CODE_KEYS[code];
  else key = normalizeKey(event.key);

  return {
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    key,
  };
}

export function createKeymap({ mod = 'alt' } = {}) {
  /** @type {Map<string, Array<{chord: string, scope: string, handler: Function, description: string, owner: string}>>} */
  let bindings = new Map();
  let currentMod = mod;
  // Counted: two dialogs can hold the modal scope, and closing one of them
  // must not take Escape away from the other.
  const activeScopes = new Map([[SCOPES.DESKTOP, 1]]);
  const tapListeners = new Set();
  const modListeners = new Set();

  let attached = false;
  let modDownAlone = false;

  /*
   * Holding the modifier on its own is a question: "what can I press?". We
   * watch which modifier keys are down, and once the full set has been held for
   * a beat with nothing else pressed, listeners are told to show the cheatsheet.
   * Any other key, or letting go, dismisses it.
   */
  const HOLD_MS = 900;
  const heldModifiers = new Set();
  const holdListeners = new Set();
  let holdTimer = 0;
  let holdShowing = false;

  const requiredModifiers = () => currentMod.split('+').map((m) => (m === 'control' ? 'Control' : m === 'alt' ? 'Alt' : m === 'shift' ? 'Shift' : 'Meta'));

  const announceHold = (showing) => {
    if (holdShowing === showing) return;
    holdShowing = showing;
    for (const listener of [...holdListeners]) listener(showing);
  };

  const cancelHold = () => {
    clearTimeout(holdTimer);
    holdTimer = 0;
    announceHold(false);
  };

  const maybeStartHold = () => {
    const required = requiredModifiers();
    const satisfied = required.every((k) => heldModifiers.has(k));
    // Extra modifiers beyond the set mean a different chord is being formed.
    const exact = satisfied && heldModifiers.size === required.length;
    if (!exact) { cancelHold(); return; }
    if (holdTimer || holdShowing) return;
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      announceHold(true);
    }, HOLD_MS);
  };

  /** Notified with `true` when the modifier has been held, `false` on release. */
  function onModHold(listener) {
    holdListeners.add(listener);
    return () => holdListeners.delete(listener);
  }

  const rebuildKey = (chord) => descriptorId(parseChord(chord, currentMod));

  /**
   * Register a binding. `repeat: false` ignores auto-repeat from a held key,
   * for chords that destroy or toggle something.
   * @returns {Function} unregister
   */
  function bind(chord, handler, { scope = SCOPES.DESKTOP, description = '', owner = '', repeat = true } = {}) {
    const id = rebuildKey(chord);
    const entry = { chord, scope, handler, description, owner, repeat };
    const list = bindings.get(id) || [];

    if (import.meta?.env?.DEV) {
      const clash = list.find((b) => b.scope === scope);
      if (clash) {
        console.warn(
          `[keymap] "${chord}" is already bound in scope "${scope}" by ${clash.owner || 'unknown'}; ` +
          `${owner || 'a new binding'} will take precedence.`
        );
      }
      if (RESERVED_CHORDS.has(id)) {
        console.warn(
          `[keymap] "${chord}" resolves to "${id}", which the browser handles ` +
          `before the page sees it. This binding will not fire.`
        );
      }
    }

    bindings.set(id, [entry, ...list]);
    return () => {
      // Recomputed: setMod may have moved the entry since it was bound.
      const at = rebuildKey(chord);
      const remaining = (bindings.get(at) || []).filter((b) => b !== entry);
      if (remaining.length) bindings.set(at, remaining);
      else bindings.delete(at);
    };
  }

  /** Register many at once: [[chord, handler, opts], ...] */
  function bindAll(list) {
    const offs = list.map(([chord, handler, opts]) => bind(chord, handler, opts));
    return () => offs.forEach((off) => off());
  }

  function pushScope(scope) {
    activeScopes.set(scope, (activeScopes.get(scope) || 0) + 1);
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      const left = (activeScopes.get(scope) || 0) - 1;
      if (left > 0) activeScopes.set(scope, left);
      else activeScopes.delete(scope);
    };
  }

  function popScope(scope) {
    activeScopes.delete(scope);
  }

  /** Pick the binding from the highest-priority active scope. */
  function resolve(id) {
    const candidates = bindings.get(id);
    if (!candidates || candidates.length === 0) return null;
    for (const scope of SCOPE_ORDER) {
      if (!activeScopes.has(scope)) continue;
      const hit = candidates.find((b) => b.scope === scope);
      if (hit) return hit;
    }
    return null;
  }

  /** Notify listeners when the modifier is pressed and released on its own. */
  function onModTap(listener) {
    tapListeners.add(listener);
    return () => tapListeners.delete(listener);
  }

  /**
   * Only a single-key modifier has a meaningful "tap on its own" gesture.
   * With a compound modifier like Ctrl+Shift there is no unambiguous tap, so
   * the launcher is reached through its explicit chord instead.
   */
  const isModKey = (event) => {
    const parts = currentMod.split('+');
    if (parts.length !== 1) return false;
    if (parts[0] === 'alt') return event.key === 'Alt';
    if (parts[0] === 'meta') return event.key === 'Meta';
    if (parts[0] === 'control') return event.key === 'Control';
    return false;
  };

  /** Typing in a field should never trigger desktop bindings. */
  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable === true
    );
  }

  const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);

  function handleKeyDown(event) {
    if (MODIFIER_KEYS.has(event.key)) {
      heldModifiers.add(event.key);
      maybeStartHold();
    }

    if (isModKey(event)) {
      // A held key repeats on some systems; that is not a fresh press.
      if (!event.repeat) modDownAlone = true;
      return;
    }
    modDownAlone = false;

    // Any real key means the user is pressing a chord, not asking for help.
    if (!MODIFIER_KEYS.has(event.key)) cancelHold();

    const descriptor = eventDescriptor(event);
    const typing = isTypingTarget(event.target);

    const binding = resolve(descriptorId(descriptor));
    if (!binding) return;

    /*
     * While the caret is in a text field, the field wins -- but only for the
     * chords a field actually claims.
     *
     * This used to block every desktop binding whenever an input had focus,
     * which quietly deleted the window manager: Terminal, the ~ console and
     * the agent all focus their input on mount, so opening one of them meant
     * losing $mod+1..5, close, hide, maximize, float and the arrows until you
     * clicked somewhere else. $mod is Ctrl+Shift, which no amount of typing
     * produces, so almost nothing here was ever a real conflict.
     *
     * The rule now is the one a real window manager uses: the desktop owns
     * its modifier everywhere, and a text field keeps every key that is not
     * part of a $mod chord. That does mean Ctrl+Shift+Left no longer extends
     * the selection by word inside an app -- the same trade every tiling WM
     * makes, and the price of being able to move focus out of a field at all.
     * A scope that owns the keyboard outright -- a modal, or resize mode --
     * keeps its own bindings regardless, including bare arrows.
     */
    const scopeOwnsKeyboard =
      binding.scope === SCOPES.MODAL || binding.scope === SCOPES.RESIZE;
    const bareKey = !descriptor.ctrl && !descriptor.alt && !descriptor.meta;
    // Function keys never type anything, so F6 can lead out of a field.
    const leaves = descriptor.key === 'escape' || /^f([1-9]|1[0-2])$/.test(descriptor.key);
    if (typing && !scopeOwnsKeyboard && bareKey && !leaves) return;

    // Swallow the repeat too, or the browser would get the held chord instead.
    event.preventDefault();
    if (event.repeat && !binding.repeat) return;
    binding.handler(event);
  }

  function handleKeyUp(event) {
    if (MODIFIER_KEYS.has(event.key)) {
      heldModifiers.delete(event.key);
      cancelHold();
    }
    if (isModKey(event) && modDownAlone) {
      modDownAlone = false;
      for (const listener of [...tapListeners]) listener(event);
    }
  }

  // A modifier held for a click was not tapped on its own.
  function handlePointerDown() {
    modDownAlone = false;
    cancelHold();
  }

  function handleBlur() {
    modDownAlone = false;
    heldModifiers.clear();
    cancelHold();
  }

  function attach(target = window) {
    if (attached) return () => {};
    attached = true;
    target.addEventListener('keydown', handleKeyDown);
    target.addEventListener('keyup', handleKeyUp);
    target.addEventListener('blur', handleBlur);
    target.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      attached = false;
      target.removeEventListener('keydown', handleKeyDown);
      target.removeEventListener('keyup', handleKeyUp);
      target.removeEventListener('blur', handleBlur);
      target.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }

  /** Swap the WM modifier; existing bindings are re-keyed against the new one. */
  function setMod(nextMod) {
    if (!MOD_CHOICES[nextMod] || nextMod === currentMod) return;
    const entries = [];
    for (const list of bindings.values()) entries.push(...list);
    currentMod = nextMod;
    bindings = new Map();
    // Append: lists are newest-first, and re-keying must not flip who wins.
    for (const e of entries) {
      const id = rebuildKey(e.chord);
      bindings.set(id, [...(bindings.get(id) || []), e]);
    }
    for (const listener of [...modListeners]) listener();
  }

  /** Notified after the modifier changes, so labels can follow it. */
  function onModChange(listener) {
    modListeners.add(listener);
    return () => modListeners.delete(listener);
  }

  const getMod = () => currentMod;

  /** Everything currently bound — for a shortcuts UI. */
  function list() {
    const out = [];
    for (const [id, entries] of bindings) {
      for (const e of entries) out.push({ id, ...e });
    }
    return out;
  }

  return {
    bind, bindAll, pushScope, popScope, attach,
    setMod, getMod, onModChange, onModTap, onModHold, list,
    SCOPES,
  };
}

/** The desktop's keymap. */
export const keymap = createKeymap({ mod: 'control+shift' });

export default keymap;
