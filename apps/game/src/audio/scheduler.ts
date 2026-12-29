const BPM = {
  title: 74,
  morning: 78,
  service: 88,
  lastCall: 88,
  closing: 74,
  evening: 76,
  festival: 96,
} as const;
export type MusicState = keyof typeof BPM;
export function isMusicState(state: unknown): state is MusicState {
  return typeof state === 'string' && Object.hasOwn(BPM, state);
}
const stems = ['base', 'percussion', 'arpeggio', 'lead'] as const;
export type StemId = (typeof stems)[number];
export type Cycle = {
  state: MusicState;
  atSeconds: number;
  barSeconds: number;
  stemIds: readonly StemId[];
};
export type StemGain = { id: StemId; gain: number; atSeconds: number; smoothingSeconds: number };
export type Duck = { gain: number; atSeconds: number; rampSeconds: number };
export interface MusicSink {
  startCycle(cycle: Cycle): void;
  stemGain(event: StemGain): void;
  musicDuck(event: Duck): void;
  ambienceDuck(event: Duck): void;
  stopAll(): void;
}
export interface TimerAdapter {
  every(ms: number, tick: () => void): () => void;
}
export const LOOKAHEAD = 0.35;
const attack = 0.035,
  release = 0.45;
type Point = { t: number; v: number };

function value(points: Point[], t: number): number {
  let last = points[0];
  if (!last || t < last.t) return 1;
  for (const p of points) {
    if (p.t > t) return last.v + (p.v - last.v) * ((t - last.t) / (p.t - last.t));
    last = p;
  }
  return last.v;
}

// One transient owner and one pause owner per bus. Schedule the complete future
// envelope up front: no JS timeout has to fire to let go of a duck.
function lane(depth: number, pauseDepth: number, send: (event: Duck) => void) {
  let pulse: Point[] = [],
    pause: Point[] = [];
  let until = -Infinity;
  function render(now: number) {
    const knots = [...new Set([now, ...pulse.map((p) => p.t), ...pause.map((p) => p.t)])]
      .filter((t) => t >= now)
      .sort((a, b) => a - b);
    const diff = (t: number) => value(pulse, t) - value(pause, t);
    let left = now;
    function line(end: number) {
      if (end <= left) return;
      send({
        atSeconds: left,
        rampSeconds: end - left,
        gain: Math.min(value(pulse, end), value(pause, end)),
      });
      left = end;
    }
    for (const right of knots) {
      // Between consecutive knots both owners are affine. An interior crossing
      // is another corner of their minimum, even if neither has an event there.
      const a = diff(left),
        b = diff(right);
      if (a * b < 0) line(left + (right - left) * (a / (a - b)));
      line(right);
    }
  }
  function hit(now: number, at: number, duration: number) {
    const end = Math.max(at + duration, at + attack);
    if (!Number.isFinite(end + release) || end + release <= end || end <= until) return;
    if (at >= until) {
      const from = value(pulse, at);
      pulse = [
        { t: now, v: value(pulse, now) },
        ...pulse.filter((p) => p.t > now && p.t < at),
        { t: at, v: from },
        { t: at + attack, v: depth },
      ];
    } else {
      // An overlapping hit extends the hold, not the attack.
      pulse.splice(-2);
    }
    until = end;
    pulse.push({ t: end, v: depth }, { t: end + release, v: 1 });
    render(now);
  }
  function setPause(now: number, on: boolean) {
    pause = [
      { t: now, v: value(pause, now) },
      { t: now + (on ? attack : release), v: on ? pauseDepth : 1 },
    ];
    render(now);
  }
  function reset(now: number, paused: boolean) {
    if (!pulse.length && !pause.length) return;
    pulse = [];
    until = -Infinity;
    pause = paused ? [{ t: now, v: pauseDepth }] : [];
    send({ atSeconds: now, rampSeconds: 0, gain: paused ? pauseDepth : 1 });
  }
  return { hit, setPause, reset };
}

type Options = {
  nowSeconds: () => number;
  sink: MusicSink;
  timer: TimerAdapter;
  /** Synth fallback can only change mode on a pump, never at lookahead time. */
  onBoundary?: (cycle: Cycle) => void;
};

function valid(t: number) {
  return Number.isFinite(t) && t >= 0 && t + attack > t;
}

export function createScheduler({ nowSeconds, sink, timer, onBoundary }: Options) {
  const music = lane(0.58, 0.38, (e) => sink.musicDuck(e));
  const ambience = lane(0.82, 0.25, (e) => sink.ambienceDuck(e));
  let paused = false,
    disposed = false;
  let running: { cancel?: () => void } | null = null;
  let desiredState: MusicState = 'title';
  let state: MusicState | null = null;
  let queued: Cycle | null = null;
  let lastPump: number | null = null,
    nextAtSeconds: number | null = null;
  let origin = 0,
    bar = 0,
    heat = 0,
    tier = 0;

  function gains(atSeconds: number, level: number, previous?: number) {
    stems.forEach((id, i) => {
      const audible = i <= level;
      const wasAudible = previous !== undefined && i <= previous;
      if (previous !== undefined && audible === wasAudible) return;
      sink.stemGain({ id, atSeconds, gain: audible ? 1 : 0, smoothingSeconds: 0.35 });
    });
  }
  function level(latched: number) {
    return [25, 55, 80].filter((enter, i) =>
      i < latched ? heat > [20, 50, 74][i]! : heat >= enter,
    ).length;
  }
  function setHeat(input: number) {
    if (disposed || !Number.isFinite(input)) return;
    const now = nowSeconds();
    if (!valid(now)) return;
    const previous = tier;
    heat = Math.min(100, Math.max(0, input));
    tier = level(state === 'service' ? previous : 0);
    if (tier === previous) return;
    if (state === 'service') gains(now, tier, previous);
    if (queued?.state === 'service') gains(Math.max(now, queued.atSeconds), tier, previous);
  }
  function arrive(cycle: Cycle) {
    state = cycle.state;
    if (state !== 'service') tier = level(0);
    onBoundary?.(cycle);
  }
  function reset() {
    queued = null;
    state = null;
    nextAtSeconds = null;
    lastPump = null;
    sink.stopAll();
  }
  function pump() {
    const run = running;
    if (disposed || !run) return;
    const now = nowSeconds();
    if (!valid(now)) return;
    const backwards = lastPump !== null && now < lastPump;
    // A reserved bar can already be completely over, even on an exact boundary.
    const missed =
      nextAtSeconds !== null && (now > nextAtSeconds || (queued !== null && now === nextAtSeconds));
    if (backwards || missed) {
      reset();
      if (running !== run) return;
      if (backwards) {
        music.reset(now, paused);
        ambience.reset(now, paused);
      }
    }
    lastPump = now;
    if (queued && queued.atSeconds <= now) {
      const due = queued;
      queued = null;
      arrive(due);
      if (running !== run) return;
    }
    const atSeconds = nextAtSeconds ?? now;
    if (queued || atSeconds > now + LOOKAHEAD) return;
    const target = desiredState;
    if (state !== target) {
      origin = atSeconds;
      bar = 0;
    }
    const barSeconds = 240 / BPM[target];
    bar++;
    nextAtSeconds = origin + bar * barSeconds;
    // Schedule even quiet service stems so a heat change can fade them up mid-bar.
    const cycle: Cycle = {
      state: target,
      atSeconds,
      barSeconds,
      stemIds: target === 'service' ? [...stems] : ['base'],
    };
    sink.startCycle(cycle);
    if (running !== run) return;
    if (target === 'service') gains(atSeconds, tier);
    else sink.stemGain({ id: 'base', atSeconds, gain: 1, smoothingSeconds: 0.35 });
    if (running !== run) return;
    if (atSeconds <= now) arrive(cycle);
    else queued = cycle;
  }
  function setState(next: MusicState) {
    if (disposed || !isMusicState(next)) return;
    desiredState = next;
    if (!running) {
      const run: { cancel?: () => void } = {};
      running = run;
      run.cancel = timer.every(100, () => {
        if (running === run) pump();
      });
      if (running !== run) run.cancel();
      else pump();
    }
  }
  function trigger(bus: ReturnType<typeof lane>, duration: number, start?: number) {
    if (disposed || !Number.isFinite(duration) || duration <= 0) return;
    const now = nowSeconds();
    if (valid(now) && valid(start ?? now)) bus.hit(now, Math.max(now, start ?? now), duration);
  }
  function setPaused(next: boolean) {
    if (disposed || paused === next) return;
    const now = nowSeconds();
    if (!valid(now)) return;
    paused = next;
    music.setPause(now, next);
    ambience.setPause(now, next);
  }
  function stop() {
    if (!running) return;
    const run = running;
    running = null;
    run.cancel?.();
    reset();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    const now = nowSeconds();
    if (valid(now)) {
      music.reset(now, false);
      ambience.reset(now, false);
    }
    paused = false;
  }
  return {
    setState,
    setHeat,
    setPaused,
    pump,
    stop,
    dispose,
    stinger: (duration: number, start?: number) => trigger(music, duration, start),
    voice: (duration: number, start?: number) => trigger(ambience, duration, start),
    snapshot: () => ({
      state,
      desiredState,
      heat,
      heatTier: tier,
      paused,
      nextAtSeconds,
      lastPump,
      timerCount: running ? 1 : 0,
    }),
  };
}
