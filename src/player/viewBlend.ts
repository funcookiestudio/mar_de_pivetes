/**
 * Transições da visão em primeira pessoa fora do navio: caminhar, cair, nadar na superfície e mergulhar põem os olhos
 * em alturas (e inclinações) diferentes. Na troca de modo, a diferença entre o que estava na tela e o novo alvo vira
 * um resto que some aos poucos (mola criticamente amortecida: começa e termina devagar, sem passar do ponto), em vez
 * de um degrau de câmera. A física não muda: só o que se vê.
 */
export const VIEW_BLEND = {
  /** Rigidez (1/s) da mola do resto: ~95% do caminho em 0,4 s. */
  OMEGA: 12,
  /** Diferença maior que isto (m) é teleporte (reinício, embarque): troca na hora, sem transição. */
  MAX_JUMP: 4,
  /** Constante de tempo (s) do balanço da braçada entrando/saindo e da neblina d'água misturando. */
  MIX_TAU: 0.1,
} as const;

/** Modos da visão (só a troca entre eles importa). */
export const VIEW_WALK = 0;
export const VIEW_AIR = 1;
export const VIEW_SWIM = 2;
export const VIEW_DIVE = 3;

export interface ViewBlend {
  /** Modo do último quadro; -1 depois de um reinício (o próximo quadro não mistura). */
  mode: number;
  /** O que ficou na tela no último quadro (olhos no mundo e giros x/z da câmera). */
  x: number;
  y: number;
  z: number;
  pit: number;
  roll: number;
  /** Resto ainda a desfazer, somado ao alvo do modo atual, e a velocidade com que ele some. */
  ox: number;
  oy: number;
  oz: number;
  op: number;
  or: number;
  vx: number;
  vy: number;
  vz: number;
  vp: number;
  vr: number;
}

export function createViewBlend(): ViewBlend {
  return { mode: -1, x: 0, y: 0, z: 0, pit: 0, roll: 0, ox: 0, oy: 0, oz: 0, op: 0, or: 0, vx: 0, vy: 0, vz: 0, vp: 0, vr: 0 };
}

/** Esquece a transição (o próximo quadro começa já no alvo). */
export function resetViewBlend(b: ViewBlend): void {
  b.mode = -1;
  b.ox = b.oy = b.oz = b.op = b.or = 0;
  b.vx = b.vy = b.vz = b.vp = b.vr = 0;
}

/** Passo do quadro (s) e e^(−ω·dt), os mesmos para os cinco eixos. */
let _dt = 0;
let _e = 1;
/** Velocidade nova do último `spring` (sem alocar um par por eixo). */
let _vel = 0;
/** Um passo exato (independe da taxa de quadros) da mola criticamente amortecida: devolve o resto novo. */
function spring(x: number, v: number): number {
  const c = v + VIEW_BLEND.OMEGA * x;
  _vel = (v - VIEW_BLEND.OMEGA * c * _dt) * _e;
  return (x + c * _dt) * _e;
}

/** `v` indo para `target` com constante de tempo `tau` (s), independente da taxa de quadros. */
export function approach(v: number, target: number, dt: number, tau: number): number {
  return target + (v - target) * Math.exp(-dt / tau);
}

/**
 * Um quadro da visão no modo `mode` com olhos-alvo em `x, y, z` (mundo) e giros `pit` (x) e `roll` (z). Grava em `b`
 * o que vai para a tela (`b.x`, `b.y`... já com o resto da transição) e devolve `b`.
 */
export function stepViewBlend(b: ViewBlend, mode: number, x: number, y: number, z: number, pit: number, roll: number, dt: number): ViewBlend {
  if (mode !== b.mode) {
    const dx = b.x - x, dy = b.y - y, dz = b.z - z;
    if (b.mode >= 0 && Math.hypot(dx, dy, dz) <= VIEW_BLEND.MAX_JUMP) {
      // Parte de onde a tela estava (o que sobrou de uma transição anterior segue junto)
      b.ox = dx;
      b.oy = dy;
      b.oz = dz;
      b.op = b.pit - pit;
      b.or = b.roll - roll;
    } else {
      resetViewBlend(b);
    }
    b.mode = mode;
  }
  _dt = dt;
  _e = Math.exp(-VIEW_BLEND.OMEGA * dt);
  b.ox = spring(b.ox, b.vx);
  b.vx = _vel;
  b.oy = spring(b.oy, b.vy);
  b.vy = _vel;
  b.oz = spring(b.oz, b.vz);
  b.vz = _vel;
  b.op = spring(b.op, b.vp);
  b.vp = _vel;
  b.or = spring(b.or, b.vr);
  b.vr = _vel;
  b.x = x + b.ox;
  b.y = y + b.oy;
  b.z = z + b.oz;
  b.pit = pit + b.op;
  b.roll = roll + b.or;
  return b;
}

/** A visão do jogador fora do navio (nado, terra e mergulho dividem a mesma). */
export const fpvBlend = createViewBlend();
