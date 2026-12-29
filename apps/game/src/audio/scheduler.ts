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
export const isMusicState = (s: unknown): s is MusicState =>
  typeof s === 'string' && Object.hasOwn(BPM, s);
const stems = ['base', 'percussion', 'arpeggio', 'lead'] as const;
export type StemId = (typeof stems)[number];
export type Cycle = {
  state: MusicState;
  atSeconds: number;
  barSeconds: number;
  barIndex: number;
  stemIds: readonly StemId[];
};
export type StemGain = { id: StemId; gain: number; atSeconds: number; smoothingSeconds: number };
export type Duck = { gain: number; atSeconds: number; rampSeconds: number };
export type AmbienceSpec = { id: string; loopSeconds: number; overlapSeconds?: number };
export type AmbienceCycle = {
  id: string;
  slot: 0 | 1;
  atSeconds: number;
  durationSeconds: number;
  fadeInSeconds: number;
  fadeOutAtSeconds: number;
  fadeOutSeconds: number;
};
export interface MusicSink {
  startCycle(cycle: Cycle): void;
  stemGain(event: StemGain): void;
  musicDuck(event: Duck): void;
  ambienceDuck(event: Duck): void;
  startAmbience?(cycle: AmbienceCycle): void;
  fadeOutAmbience?(atSeconds: number, fadeSeconds: number): void;
  stopAll(): void;
}
export interface TimerAdapter {
  every(ms: number, tick: () => void): () => void;
}
export const LOOKAHEAD = 0.35;
export const MUSIC_OVERLAP = 0.03;
export const AMBIENCE_OVERLAP = 0.5;
const attack = 0.035;
const release = 0.45;
type Point = { t: number; v: number };
type QueuedHit = { id: number; at: number; end: number };
type NormAmb = { id: string; loopSeconds: number; overlapSeconds: number };
type AmbState = { spec: NormAmb; origin: number; index: number; slot: 0 | 1; nextAt: number };
const noop = () => {};
const valid = (t: number) => Number.isFinite(t) && t >= 0 && t + attack > t;
const flip = (slot: 0 | 1): 0 | 1 => (slot === 0 ? 1 : 0);

function value(points: Point[], t: number): number {
  let last = points[0];
  if (!last || t < last.t) return 1;
  for (const p of points) {
    if (p.t > t) return last.v + (p.v - last.v) * ((t - last.t) / (p.t - last.t));
    last = p;
  }
  return last.v;
}
function normAmb(s: AmbienceSpec | null): NormAmb | null | undefined {
  if (s === null) return null;
  const raw = s.overlapSeconds ?? AMBIENCE_OVERLAP;
  if (!s.id || typeof s.id !== 'string' || !Number.isFinite(s.loopSeconds) || s.loopSeconds <= 0)
    return;
  if (!Number.isFinite(raw) || raw < 0) return;
  const overlapSeconds = Math.min(raw, s.loopSeconds / 2);
  if (s.loopSeconds - overlapSeconds <= 0) return;
  return { id: s.id, loopSeconds: s.loopSeconds, overlapSeconds };
}
type Options = {
  nowSeconds: () => number;
  sink: MusicSink;
  timer: TimerAdapter;
  onBoundary?: (cycle: Cycle) => void;
  onPump?: (nowSeconds: number) => void;
};
export function createScheduler({ nowSeconds, sink, timer, onBoundary, onPump }: Options) {
  let paused = false;
  let disposed = false;
  let musicActive = false;
  let running: { cancel?: () => void } | null = null;
  let desiredState: MusicState = 'title';
  let state: MusicState | null = null;
  let queued: Cycle | null = null;
  let lastPump: number | null = null;
  let nextAt: number | null = null;
  let origin = 0;
  let bar = 0;
  let heat = 0;
  let tier = 0;
  let desiredAmb: NormAmb | null = null;
  let amb: AmbState | null = null;
  let fading: { from: number; until: number; slot: 0 | 1 } | null = null;
  // One transient owner and one pause owner per bus. Schedule the complete future
  // envelope up front: no JS timeout has to fire to let go of a duck.
  function lane(depth: number, pauseDepth: number, send: (e: Duck) => void) {
    let pulse: Point[] = [];
    let pause: Point[] = [];
    let queuedHits: QueuedHit[] = [];
    let until = -Infinity;
    let nextId = 1;
    const apply = (pts: Point[], lim: number, ref: number, at: number, end: number) => {
      if (end <= lim) return [pts, lim] as [Point[], number];
      const pt = (t: number) => ({ t, v: value(pts, t) });
      const keep = pts.filter((p) => p.t > ref && p.t < at);
      const next =
        at >= lim ? [pt(ref), ...keep, pt(at), { t: at + attack, v: depth }] : pts.slice(0, -2);
      next.push({ t: end, v: depth }, { t: end + release, v: 1 });
      return [next, end] as [Point[], number];
    };
    const promote = (now: number) => {
      queuedHits = queuedHits.filter((h) => {
        if (h.at > now) return true;
        [pulse, until] = apply(pulse, until, h.at, h.at, h.end);
        return false;
      });
    };
    function render(now: number) {
      promote(now);
      let active = pulse;
      let end = until;
      for (const h of queuedHits) [active, end] = apply(active, end, now, h.at, h.end);
      const knots = [...new Set([now, ...active.map((p) => p.t), ...pause.map((p) => p.t)])]
        .filter((t) => t >= now)
        .sort((a, b) => a - b);
      const minAt = (t: number) => Math.min(value(active, t), value(pause, t));
      if (knots.length <= 1) return send({ atSeconds: now, rampSeconds: 0, gain: minAt(now) });
      const diff = (t: number) => value(active, t) - value(pause, t);
      let left = now;
      const line = (to: number) => {
        if (to <= left) return;
        send({ atSeconds: left, rampSeconds: to - left, gain: minAt(to) });
        left = to;
      };
      for (const right of knots) {
        const a = diff(left);
        const b = diff(right);
        if (a * b < 0) line(left + (right - left) * (a / (a - b)));
        line(right);
      }
    }
    return {
      hit(now: number, at: number, duration: number): () => void {
        promote(now);
        const end = Math.max(at + duration, at + attack);
        if (!Number.isFinite(end + release) || end + release <= end) return noop;
        if (at <= now) {
          if (end <= until) return noop;
          [pulse, until] = apply(pulse, until, now, at, end);
          render(now);
          return noop;
        }
        const id = nextId++;
        queuedHits.push({ id, at, end });
        queuedHits.sort((a, b) => a.at - b.at);
        render(now);
        let done = false;
        return () => {
          if (done || disposed) return;
          done = true;
          const t = nowSeconds();
          if (!valid(t)) return;
          promote(t);
          const i = queuedHits.findIndex((h) => h.id === id);
          if (i >= 0) {
            queuedHits.splice(i, 1);
            render(t);
          }
        };
      },
      setPause(now: number, on: boolean) {
        const to = { t: now + (on ? attack : release), v: on ? pauseDepth : 1 };
        pause = [{ t: now, v: value(pause, now) }, to];
        render(now);
      },
      reset(now: number, isPaused: boolean) {
        if (!pulse.length && !pause.length && !queuedHits.length) return;
        pulse = [];
        queuedHits = [];
        until = -Infinity;
        pause = isPaused ? [{ t: now, v: pauseDepth }] : [];
        send({ atSeconds: now, rampSeconds: 0, gain: isPaused ? pauseDepth : 1 });
      },
    };
  }
  const music = lane(0.58, 0.38, (e) => sink.musicDuck(e));
  const ambience = lane(0.82, 0.25, (e) => sink.ambienceDuck(e));
  const both = [music, ambience];
  const level = (latched: number) =>
    [25, 55, 80].filter((e, i) => (i < latched ? heat > [20, 50, 74][i]! : heat >= e)).length;
  const gains = (atSeconds: number, lvl: number, prev?: number) =>
    stems.forEach((id, i) => {
      const on = i <= lvl;
      if (prev === undefined || on !== i <= prev)
        sink.stemGain({ id, atSeconds, gain: on ? 1 : 0, smoothingSeconds: 0.35 });
    });
  const arrive = (cycle: Cycle) => {
    state = cycle.state;
    if (state !== 'service') tier = level(0);
    onBoundary?.(cycle);
  };
  const reset = () => {
    queued = state = nextAt = lastPump = amb = fading = null;
    sink.stopAll();
  };
  function startAmb(spec: NormAmb, at: number, fadeIn: number, slot: 0 | 1, index = 1) {
    const o = index === 1 ? at : amb!.origin;
    const step = spec.loopSeconds - spec.overlapSeconds;
    amb = { spec, origin: o, index, slot, nextAt: o + index * step };
    sink.startAmbience?.({
      id: spec.id,
      slot,
      atSeconds: at,
      durationSeconds: spec.loopSeconds,
      fadeInSeconds: fadeIn,
      fadeOutAtSeconds: at + step,
      fadeOutSeconds: spec.overlapSeconds,
    });
  }
  function pumpAmb(now: number) {
    if (!desiredAmb) return;
    if (!amb) startAmb(desiredAmb, now, 0, 0);
    else if (amb.nextAt < now) {
      const fadeIn = Math.max(0, amb.nextAt + amb.spec.overlapSeconds - now);
      startAmb(desiredAmb, now, fadeIn, flip(amb.slot), 1);
    } else if (amb.nextAt <= now + LOOKAHEAD)
      startAmb(desiredAmb, amb.nextAt, amb.spec.overlapSeconds, flip(amb.slot), amb.index + 1);
  }
  function pump() {
    const run = running;
    if (disposed || !run) return;
    const now = nowSeconds();
    if (!valid(now)) return;
    const back = lastPump !== null && now < lastPump;
    const missed =
      musicActive && nextAt !== null && (now > nextAt || (queued !== null && now === nextAt));
    if (back || missed) {
      reset();
      if (running !== run) return;
      if (back) both.forEach((b) => b.reset(now, paused));
    } else if (amb && now >= amb.nextAt + amb.spec.overlapSeconds) {
      sink.fadeOutAmbience?.(now, 0);
      amb = fading = null;
      if (running !== run) return;
    }
    lastPump = now;
    onPump?.(now);
    if (running !== run) return;
    if (musicActive) {
      if (queued && queued.atSeconds <= now) {
        const due = queued;
        queued = null;
        arrive(due);
        if (running !== run) return;
      }
      const atSeconds = nextAt ?? now;
      if (!queued && atSeconds <= now + LOOKAHEAD) {
        if (state !== desiredState) {
          origin = atSeconds;
          bar = 0;
        }
        const barSeconds = 240 / BPM[desiredState];
        const stemIds = desiredState === 'service' ? [...stems] : (['base'] as const);
        const s = desiredState;
        const cycle: Cycle = { state: s, atSeconds, barSeconds, barIndex: bar++, stemIds };
        nextAt = origin + bar * barSeconds;
        sink.startCycle(cycle);
        if (running !== run) return;
        if (cycle.state === 'service') gains(atSeconds, tier);
        else sink.stemGain({ id: 'base', atSeconds, gain: 1, smoothingSeconds: 0.35 });
        if (running !== run) return;
        if (atSeconds <= now) arrive(cycle);
        else queued = cycle;
      }
    }
    if (running === run) pumpAmb(now);
  }
  function ensureRunning() {
    if (running) return false;
    const run: { cancel?: () => void } = {};
    running = run;
    run.cancel = timer.every(100, () => running === run && pump());
    if (running !== run) run.cancel();
    else pump();
    return true;
  }
  const trigger = (bus: ReturnType<typeof lane>, d: number, at?: number) => {
    if (disposed || !Number.isFinite(d) || d <= 0) return noop;
    const now = nowSeconds();
    return valid(now) && valid(at ?? now) ? bus.hit(now, Math.max(now, at ?? now), d) : noop;
  };
  const stop = () => {
    musicActive = false;
    desiredAmb = null;
    if (!running) return;
    const run = running;
    running = null;
    run.cancel?.();
    reset();
  };
  return {
    setState(next: MusicState) {
      if (disposed || !isMusicState(next)) return;
      const was = musicActive;
      musicActive = true;
      desiredState = next;
      if (!ensureRunning() && !was) pump();
    },
    setAmbience(spec: AmbienceSpec | null) {
      if (disposed) return;
      const next = normAmb(spec);
      const same =
        desiredAmb?.id === next?.id &&
        desiredAmb?.loopSeconds === next?.loopSeconds &&
        desiredAmb?.overlapSeconds === next?.overlapSeconds;
      if (next === undefined || same) return;
      desiredAmb = next;
      const now = nowSeconds();
      if (!valid(now)) return;
      if (!next) {
        if (amb) {
          const fade = amb.spec.overlapSeconds;
          sink.fadeOutAmbience?.(now, fade);
          const end = amb.nextAt + fade;
          fading =
            end > now ? { from: now, until: Math.min(now + fade, end), slot: amb.slot } : null;
        }
        amb = null;
        if (!musicActive && running) {
          running.cancel?.();
          running = lastPump = null;
        }
        return;
      }
      const prev = amb ?? (fading && now >= fading.from && now < fading.until ? fading : null);
      fading = null;
      if (prev) {
        sink.fadeOutAmbience?.(now, next.overlapSeconds);
        startAmb(next, now, next.overlapSeconds, flip(prev.slot));
        ensureRunning();
      } else if (!ensureRunning()) pumpAmb(now);
    },
    setHeat(input: number) {
      if (disposed || !Number.isFinite(input)) return;
      const now = nowSeconds();
      if (!valid(now)) return;
      const q = queued;
      const arrived = q && q.atSeconds <= now && now < q.atSeconds + q.barSeconds ? q : null;
      const active = arrived ? arrived.state : state;
      const prev = tier;
      heat = Math.min(100, Math.max(0, input));
      tier = level(active === 'service' ? prev : 0);
      if (tier === prev) return;
      if (active === 'service') gains(now, tier, prev);
      else if (q?.state === 'service') gains(q.atSeconds, tier, prev);
    },
    setPaused(next: boolean) {
      if (disposed || paused === next) return;
      const now = nowSeconds();
      if (!valid(now)) return;
      paused = next;
      both.forEach((b) => b.setPause(now, next));
    },
    pump,
    stop,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      const now = nowSeconds();
      if (valid(now)) both.forEach((b) => b.reset(now, false));
      paused = false;
    },
    stinger: (d: number, at?: number) => trigger(music, d, at),
    voice: (d: number, at?: number) => trigger(ambience, d, at),
    snapshot: () => ({
      state,
      desiredState,
      heat,
      heatTier: tier,
      paused,
      nextAtSeconds: nextAt,
      lastPump,
      timerCount: running ? 1 : 0,
    }),
  };
}
