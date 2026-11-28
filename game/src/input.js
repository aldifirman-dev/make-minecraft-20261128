// Keyboard and mouse plumbing: held keys, a queue of one-shot key presses, pointer-lock state and
// per-frame mouse motion. Nothing here knows about the game's rules.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.digHeld = false;
    this.placeHeld = false;
    this.locked = false;
    this.onLockChange = null;
    this.onAction = null;

    window.addEventListener('keydown', (event) => {
      if (event.repeat) {
        this.held.add(event.code);
        return;
      }
      this.held.add(event.code);
      this.pressed.add(event.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.held.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.digHeld = false;
      this.placeHeld = false;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.mouseDX += event.movementX || 0;
      this.mouseDY += event.movementY || 0;
    });
    canvas.addEventListener('mousedown', (event) => {
      if (!this.locked) return;
      event.preventDefault();
      if (event.button === 0) this.digHeld = true;
      if (event.button === 2) this.placeHeld = true;
      if (this.onAction) this.onAction(event.button);
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.digHeld = false;
      if (event.button === 2) this.placeHeld = false;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  requestLock() {
    if (document.pointerLockElement !== this.canvas) {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** True once for each press of `code` since the last call. */
  took(code) {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  /** Mouse movement gathered since the last call. */
  takeLook() {
    const look = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return look;
  }

  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  move() {
    const forward = (this.held.has('KeyW') || this.held.has('ArrowUp') ? 1 : 0)
      - (this.held.has('KeyS') || this.held.has('ArrowDown') ? 1 : 0);
    const strafe = (this.held.has('KeyD') || this.held.has('ArrowRight') ? 1 : 0)
      - (this.held.has('KeyA') || this.held.has('ArrowLeft') ? 1 : 0);
    return { forward, strafe };
  }

  get jump() {
    return this.held.has('Space');
  }
}
