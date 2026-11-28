// The body that walks the isles: a swept-axis AABB against the voxel grid, gravity that can point
// either way, water you can swim out of, and the camera orientation that turns upside down with it.
import { PHYSICS, RULES, WATER } from './config.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 40.5, y: 60, z: 44.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI * 0.15;
    this.pitch = -0.12;
    this.grounded = false;
    this.flipped = false;
    this.inWater = false;
    this.spawn = { x: 40.5, y: 60, z: 44.5 };
    this.spawnYaw = this.yaw;
  }

  /** Feet-to-head height and half width of the body. */
  get half() { return PHYSICS.half; }

  get upSign() { return this.flipped ? -1 : 1; }

  /** The camera sits toward the head, whichever way the head now points. */
  eye() {
    return { x: this.pos.x, y: this.pos.y + this.upSign * PHYSICS.eye, z: this.pos.z };
  }

  /** The direction the camera is looking. */
  forward() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  addLook(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch -= dy * 0.0022;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  /** Drop the body out of the sky at a spawn point and reset its momentum. */
  placeAt(x, y, z, yaw = this.yaw) {
    this.pos = { x, y, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = yaw;
    this.pitch = -0.1;
    this.flipped = false;
    this.grounded = false;
  }

  setSpawn(x, y, z) {
    this.spawn = { x, y, z };
    this.spawnYaw = this.yaw;
  }

  respawn() {
    this.placeAt(this.spawn.x, this.spawn.y, this.spawn.z, this.spawnYaw);
  }

  collides(x = this.pos.x, y = this.pos.y, z = this.pos.z) {
    const r = this.half;
    const hh = PHYSICS.height / 2;
    const eps = 1e-4;
    const x0 = Math.floor(x - r + eps);
    const x1 = Math.floor(x + r - eps);
    const y0 = Math.floor(y - hh + eps);
    const y1 = Math.floor(y + hh - eps);
    const z0 = Math.floor(z - r + eps);
    const z1 = Math.floor(z + r - eps);
    for (let yy = y0; yy <= y1; yy += 1) {
      for (let zz = z0; zz <= z1; zz += 1) {
        for (let xx = x0; xx <= x1; xx += 1) {
          if (this.world.isSolid(xx, yy, zz)) return true;
        }
      }
    }
    return false;
  }

  /** Would a block at this cell overlap the body? Used to refuse placing inside yourself. */
  overlapsBlock(bx, by, bz) {
    const r = this.half;
    const hh = PHYSICS.height / 2;
    return bx + 1 > this.pos.x - r && bx < this.pos.x + r
      && by + 1 > this.pos.y - hh && by < this.pos.y + hh
      && bz + 1 > this.pos.z - r && bz < this.pos.z + r;
  }

  blockAtBody() {
    return this.world.get(Math.floor(this.pos.x), Math.floor(this.pos.y), Math.floor(this.pos.z));
  }

  /** One physics step. `move` is a wish direction in camera space; `jump` is held. */
  step(dt, move, jump) {
    const sign = this.flipped ? 1 : -1; // gravity pulls toward +y when flipped
    const inWater = this.blockAtBody() === WATER;
    this.inWater = inWater;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * move.forward + cos * move.strafe;
    let wishZ = -cos * move.forward - sin * move.strafe;
    const len = Math.hypot(wishX, wishZ);
    if (len > 1) {
      wishX /= len;
      wishZ /= len;
    }

    const speed = PHYSICS.walk * (inWater ? 0.62 : 1);
    const accel = inWater ? 8 : this.grounded ? 16 : 9;
    const blend = 1 - Math.exp(-accel * dt);
    this.vel.x += (wishX * speed - this.vel.x) * blend;
    this.vel.z += (wishZ * speed - this.vel.z) * blend;

    if (inWater) {
      this.vel.y += sign * PHYSICS.gravity * 0.22 * dt;
      this.vel.y *= Math.exp(-2.4 * dt);
      if (jump) this.vel.y = -sign * PHYSICS.swim;
    } else {
      this.vel.y += sign * PHYSICS.gravity * dt;
      if (jump && this.grounded) {
        this.vel.y = -sign * PHYSICS.jump;
        this.grounded = false;
      }
    }
    const terminal = 34;
    this.vel.y = Math.max(-terminal, Math.min(terminal, this.vel.y));

    this.grounded = false;
    const steps = Math.max(1, Math.ceil(Math.max(
      Math.abs(this.vel.x * dt), Math.abs(this.vel.y * dt), Math.abs(this.vel.z * dt),
    ) / 0.18));
    const h = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      const nx = this.pos.x + this.vel.x * h;
      if (this.collides(nx, this.pos.y, this.pos.z)) this.vel.x = 0;
      else this.pos.x = nx;

      const nz = this.pos.z + this.vel.z * h;
      if (this.collides(this.pos.x, this.pos.y, nz)) this.vel.z = 0;
      else this.pos.z = nz;

      const ny = this.pos.y + this.vel.y * h;
      if (this.collides(this.pos.x, ny, this.pos.z)) {
        if (this.vel.y * sign > 0) this.grounded = true; // landed on the surface gravity pulls to
        this.vel.y = 0;
      } else {
        this.pos.y = ny;
      }
    }

    // Keep the body from wandering out of the grid sideways; the void is handled by the rules.
    this.pos.x = Math.max(0.4, Math.min(this.world.sizeX - 0.4, this.pos.x));
    this.pos.z = Math.max(0.4, Math.min(this.world.sizeZ - 0.4, this.pos.z));
  }

  outOfWorld() {
    return this.pos.y < RULES.voidLow || this.pos.y > RULES.voidHigh;
  }

  /** Point the camera away from the world if it is stuck inside a fresh block. */
  unstuck() {
    if (!this.collides()) return;
    for (let dy = 1; dy <= 8; dy += 1) {
      for (const sy of [1, -1]) {
        if (!this.collides(this.pos.x, this.pos.y + dy * sy, this.pos.z)) {
          this.pos.y += dy * sy;
          return;
        }
      }
    }
  }
}
