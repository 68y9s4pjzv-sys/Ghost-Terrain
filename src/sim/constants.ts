// All movement tuning lives here. Units are world pixels and frames.
// The simulation always runs at a fixed 60 steps per second, so the same
// inputs always produce the same result (the server will rely on this to
// re-check runs).

export const TILE = 32;
export const STEP_HZ = 60;

export const PLAYER_W = 22;
export const PLAYER_H = 28;

// Running
export const MAX_RUN = 5.4;
export const GROUND_ACCEL = 0.95;
export const GROUND_DECEL = 1.25;
export const TURN_BOOST = 1.7; // extra grip when reversing direction on the ground
export const AIR_ACCEL = 0.62;
export const AIR_DECEL = 0.3;

// Jumping
export const GRAVITY = 0.62;
export const JUMP_VELOCITY = -11.4;
export const JUMP_CUT_GRAVITY = 2.4; // gravity multiplier while rising with jump released
export const APEX_GRAVITY = 0.55; // floatier apex while jump is held
export const APEX_THRESHOLD = 1.4;
export const MAX_FALL = 12.5;

// Forgiveness
export const COYOTE_FRAMES = 6; // a jump still counts just after you step off a ledge
export const JUMP_BUFFER_FRAMES = 7; // a jump pressed just before landing is remembered

// Walls
export const WALL_SLIDE_MAX = 2.6;
export const WALL_JUMP_VX = 6.4;
export const WALL_JUMP_VY = -10.6;
export const WALL_JUMP_LOCK_FRAMES = 9; // reduced steering right after a wall jump
export const WALL_JUMP_LOCK_CONTROL = 0.3;
export const WALL_COYOTE_FRAMES = 5;

// Daily rules
export const MAX_GHOSTS_PER_PLAYER_PER_DAY = 10;

// Input bits
export const IN_LEFT = 1;
export const IN_RIGHT = 2;
export const IN_JUMP = 4;
