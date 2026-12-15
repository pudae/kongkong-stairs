// Turns keyboard and on-screen button presses into game actions.
// Keys mirror the on-screen layout: left side = turn, right side = climb.
const ACTION_KEYS = {
  ArrowLeft: 'turn',
  KeyZ: 'turn',
  ArrowRight: 'climb',
  KeyX: 'climb',
};

export function bindInput({ turnButton, climbButton, onAction, onConfirm, onPause }) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.target instanceof HTMLInputElement) return;
    const action = ACTION_KEYS[event.code];
    if (event.code === 'KeyP' || event.code === 'Escape') {
      event.preventDefault();
      onPause();
    } else if (action) {
      event.preventDefault();
      onAction(action);
    } else if ((event.code === 'Enter' || event.code === 'Space') && !(event.target instanceof HTMLButtonElement)) {
      // A focused button already handles Enter/Space as its own click.
      event.preventDefault();
      onConfirm();
    }
  });

  // pointerdown reacts immediately on touch; preventDefault stops the delayed click and double-tap zoom.
  for (const [button, action] of [[turnButton, 'turn'], [climbButton, 'climb']]) {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      onAction(action);
    });
  }
}
