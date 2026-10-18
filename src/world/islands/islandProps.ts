import * as THREE from 'three';
import { DEFAULT_RENDER_DISTANCE, GRAPHICS, subscribeGraphicsSettings, type IslandDetail } from '../../core/graphicsSettings';
import { HAZARDS, moveCollider, WORLD_COLLIDERS, WORLD_INTERIORS, type Collider, type Hazard } from './colliders';
import { CAVEIRA, KRAKEN, LUA, MARINHA, PIRATE_OUTPOST, SPAWN, toWorld, VOLCANO, type Landmark } from './landmarks';
import { nearestImage, wrapDelta } from '../../core/torus';
import { IsletProps } from './isletProps';
import { buildPirateDetails } from './pirateDetails';
import { buildPirateDock } from './pirateDock';
import { animateFire, buildPirateOutpost, lightLanterns } from './pirateOutpost';
import { applyDetail, buildPirateVegetation } from './pirateVegetation';

/**
 * Além disso (m) da câmera as construções da ilha somem (o relevo continua no terreno distante). A neblina do dia
 * esconde quase tudo além de ~450 m; as ilhas ficam a km umas das outras (ver `layout.ts`), então só a da câmera aparece. É o padrão: o
 * jogador muda em Ajustes → Gráficos (`renderDistance`), e a vegetação e os enfeites seguem na mesma proporção.
 */
export const PROPS_VISIBLE_DIST = DEFAULT_RENDER_DISTANCE;
/**
 * Vegetação (arbustos, árvores, pedras) só até esta distância (m) do centro da ilha: da Ilha Pirata as vizinhas
 * aparecem só com o relevo e as construções, e a vegetação delas vem chegando perto.
 */
export const VEGETATION_VISIBLE_DIST = 280;
/** Os enfeites pequenos (capim, conchas, pedrinhas...) só aparecem até esta distância (m) da ilha. */
export const DETAILS_VISIBLE_DIST = 220;
/**
 * As ilhas longe da partida são baixadas e montadas sob demanda: quando o navegador fica ocioso depois da abertura
 * (uma por vez) ou, no mais tardar, quando a câmera chega a esta distância (m) delas, antes de entrarem na vista.
 */
export const ISLAND_LOAD_DIST = 1300;
/** Espera (ms) antes da primeira ilha e entre uma e outra. */
/** No ocioso, só se baixa ilha a menos desta distância (m) da câmera: com as ilhas a vários km umas das outras, montar a que está do outro lado do mundo seria custo à toa. */
export const IDLE_PREFETCH_DIST = 2 * ISLAND_LOAD_DIST;
const IDLE_FIRST_MS = 3000;
const IDLE_GAP_MS = 1500;

/** Distâncias de visibilidade (m) para uma distância de renderização escolhida, proporcionais às padrão. */
export function islandVisibleDistances(renderDistance: number): { props: number; vegetation: number; details: number } {
  const k = renderDistance / PROPS_VISIBLE_DIST;
  return { props: renderDistance, vegetation: VEGETATION_VISIBLE_DIST * k, details: DETAILS_VISIBLE_DIST * k };
}

/** Ilha montada depois da abertura, em arquivo à parte (o relevo dela já está no terreno desde o início). */
interface PendingIsland {
  name: string;
  landmark: Landmark;
  load: () => Promise<IslandBuild>;
  started: boolean;
}

/** Os arquivos de montagem das ilhas desenhadas longe da partida. */
const LAZY_ISLANDS: { name: string; landmark: Landmark; load: () => Promise<IslandBuild> }[] = [
  { name: 'Caveira', landmark: CAVEIRA, load: () => import('./caveiraBuild').then((m) => m.buildCaveiraIsland()) },
  { name: 'Lua Minguante', landmark: LUA, load: () => import('./luaBuild').then((m) => m.buildLuaIsland()) },
  { name: 'Vulcão', landmark: VOLCANO, load: () => import('./volcanoBuild').then((m) => m.buildVolcanoIsland()) },
  { name: 'Kraken', landmark: KRAKEN, load: () => import('./krakenBuild').then((m) => m.buildKrakenIsland()) },
  { name: 'Posto da Marinha', landmark: MARINHA, load: () => import('./marinhaBuild').then((m) => m.buildMarinhaIsland()) },
];

/** Uma ilha desenhada montada em coordenadas locais, pronta para ser posta no mundo pelo seu marco. */
export interface IslandBuild {
  landmark: Landmark;
  /** Tudo da ilha (construções, vegetação, enfeites), em coordenadas locais. */
  root: THREE.Group;
  /** Malhas instanciadas cuja densidade segue o nível de detalhe (ver `applyDetail`). */
  vegetation: THREE.Group;
  /** Enfeites de perto: nenhum no nível baixo, metade no médio. */
  details: THREE.Group;
  /** Colisores fixos (locais). Os da vegetação ficam em `userData.colliders` de cada malha instanciada. */
  colliders: Collider[];
  /** Animações (fogo, olhos, urubus, lanternas...). `t` em segundos; `night` de 0 (dia) a 1 (noite). */
  animate(t: number, night: number): void;
  /** Zonas de perigo (locais), como o lago de lava. */
  hazards?: Hazard[];
  /** Interiores (locais): dentro de casas e do farol, onde os olhos se adaptam ao escuro. */
  interiors?: Collider[];
}

function buildPirateIsland(): IslandBuild {
  const outpost = buildPirateOutpost();
  const vegetation = buildPirateVegetation(outpost.occupied);
  const details = buildPirateDetails(outpost.occupied, outpost.fortY);
  const dock = buildPirateDock();
  const root = new THREE.Group();
  root.name = 'island_pirate';
  root.add(dock.object, outpost.mesh, outpost.fire, outpost.fireLight, outpost.lights, vegetation, details.group);
  return {
    landmark: PIRATE_OUTPOST,
    root,
    vegetation,
    details: details.group,
    colliders: [...outpost.colliders, ...dock.colliders, ...details.colliders],
    interiors: outpost.interiors,
    animate: (t, night) => {
      animateFire(outpost.fire, outpost.fireLight, t, night);
      lightLanterns(outpost.lights, night);
    },
  };
}

/** Construções, vegetação, enfeites e animais das ilhas desenhadas, montados uma vez na origem de cada ilha. */
export class IslandProps {
  readonly group = new THREE.Group();
  /** Ilhas já montadas (a Ilha Pirata desde a abertura; as outras conforme chegam). */
  readonly islands: IslandBuild[] = [];
  /** Ilhotas (palmeiras e pedras): sempre montadas, são pequenas. */
  readonly islets = new IsletProps();
  private readonly pending: PendingIsland[];
  private loads: Promise<void>[] = [];
  private level: IslandDetail = GRAPHICS.islandDetail ?? 'high';
  private readonly unsubscribe: () => void;
  private disposed = false;
  private idleHandle: number | null = null;
  /** Última posição da câmera (começa na vaga da partida): o ocioso baixa só as ilhas perto dela. */
  private camX = SPAWN.x;
  private camZ = SPAWN.z;
  private dist = islandVisibleDistances(GRAPHICS.renderDistance);
  /** Antes de uma ilha baixada depois entrar na cena (pré-compilação dos shaders dela; ver `OceanScene`). */
  prepare: ((root: THREE.Object3D) => Promise<unknown>) | null = null;

  constructor() {
    this.group.name = 'island_props';
    this.group.add(this.islets.group);
    // A ilha da partida fica pronta já na abertura: o jogo começa nela
    this.place(buildPirateIsland());
    this.pending = LAZY_ISLANDS.map((p) => ({ ...p, started: false }));
    this.setDetail(this.level);
    this.unsubscribe = subscribeGraphicsSettings((g) => {
      if (g.islandDetail && g.islandDetail !== this.level) this.setDetail(g.islandDetail);
      this.dist = islandVisibleDistances(g.renderDistance);
    });
    this.scheduleIdle();
  }

  private place(isl: IslandBuild): void {
    const L = isl.landmark;
    isl.root.position.set(L.x, 0, L.z);
    isl.root.rotation.y = L.ry;
    this.group.add(isl.root);
    this.islands.push(isl);
  }

  /** Baixa e monta uma ilha pendente; ao chegar, entra na cena com o nível de detalhe e os colisores atuais. */
  private start(p: PendingIsland): Promise<void> {
    p.started = true;
    const job = p
      .load()
      .then(async (isl) => {
        if (this.disposed) return;
        if (this.prepare) await this.prepare(isl.root).catch(() => undefined);
        if (this.disposed) return;
        this.place(isl);
        applyDetail(isl.vegetation, this.level);
        this.applyDetailsCount(isl);
        isl.root.visible = false; // `update` decide pela distância no próximo quadro
        this.registerColliders();
      })
      .catch((err: unknown) => {
        // Sem rede no meio do jogo: tenta de novo quando chegar perto
        p.started = false;
        console.warn('[ilhas] falha ao carregar ' + p.name, err);
      });
    this.loads.push(job);
    return job;
  }

  /**
   * Uma ilha pendente por vez, quando o navegador fica ocioso: a primeira uns segundos depois da abertura (o jogador
   * ainda está na cabine) e as seguintes com folga entre si. Montar uma ilha trava um pouco; assim são travadinhas
   * separadas em vez de somar tudo antes do primeiro quadro.
   */
  private scheduleIdle(delay = IDLE_FIRST_MS): void {
    if (typeof window === 'undefined' || this.disposed) return;
    const next = this.pending.find((p) => !p.started && this.distTo(p.landmark) < IDLE_PREFETCH_DIST);
    if (!next) return;
    const run = () => {
      this.idleHandle = null;
      if (this.disposed) return;
      if (next.started) return this.scheduleIdle(IDLE_GAP_MS);
      void this.start(next).then(() => this.scheduleIdle(IDLE_GAP_MS));
    };
    this.idleHandle = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') this.idleHandle = window.requestIdleCallback(run, { timeout: 4000 });
      else run();
    }, delay);
  }

  private distTo(L: Landmark): number {
    return Math.hypot(wrapDelta(this.camX, L.x), wrapDelta(this.camZ, L.z));
  }

  /** Monta já todas as ilhas pendentes (testes e quem precisar de tudo pronto). */
  async loadAll(): Promise<void> {
    for (const p of this.pending) if (!p.started) void this.start(p);
    await Promise.all(this.loads);
  }

  /** A ilha do marco já está montada (com os colisores)? Se não, começa a baixar agora. */
  ensureLoaded(L: Landmark): boolean {
    if (this.islands.some((i) => i.landmark === L)) return true;
    const p = this.pending.find((q) => q.landmark === L);
    if (p && !p.started) void this.start(p);
    return false;
  }

  /** Quantas ilhas ainda não chegaram. */
  get pendingCount(): number {
    return this.pending.filter((p) => !this.islands.some((i) => i.landmark === p.landmark)).length;
  }

  /** Nível "Detalhe das ilhas" dos Ajustes: densidade da vegetação e dos enfeites, sem reconstruir nada. */
  setDetail(level: IslandDetail): void {
    this.level = level;
    // Enfeites: baixo = nenhum, médio = metade, alto = todos
    for (const isl of this.islands) {
      applyDetail(isl.vegetation, level);
      this.applyDetailsCount(isl);
    }
    this.registerColliders();
  }

  private applyDetailsCount(isl: IslandBuild): void {
    const f = this.level === 'low' ? 0 : this.level === 'medium' ? 0.5 : 1;
    isl.details.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) im.count = Math.round((im.userData.total as number) * f);
    });
  }

  /** Colisores no mundo: os fixos e só as árvores e pedras visíveis no nível de detalhe atual. */
  private registerColliders(): void {
    WORLD_COLLIDERS.clear();
    WORLD_INTERIORS.clear();
    HAZARDS.length = 0;
    for (const isl of this.islands) {
      for (const k of isl.interiors ?? []) WORLD_INTERIORS.add(moveCollider(k, isl.landmark.x, 0, isl.landmark.z, isl.landmark.ry));
      for (const h of isl.hazards ?? []) {
        const [x, z] = toWorld(isl.landmark, h.x, h.z);
        HAZARDS.push({ ...h, x, z });
      }
    }
    for (const k of this.islets.colliders()) WORLD_COLLIDERS.add(k);
    for (const isl of this.islands) {
      const { x, z, ry } = isl.landmark;
      const add = (list: readonly Collider[]) => {
        for (const k of list) WORLD_COLLIDERS.add(moveCollider(k, x, 0, z, ry));
      };
      add(isl.colliders);
      isl.vegetation.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        const list = im.userData.colliders as Collider[] | undefined;
        if (im.isInstancedMesh && list) add(list.slice(0, im.count));
      });
    }
  }

  /** Anima e esconde o que está longe da câmera. `t` em segundos. */
  update(camX: number, camZ: number, t: number, night = 0): void {
    this.camX = camX;
    this.camZ = camZ;
    // Chegando perto de uma ilha que ainda não veio: baixa agora
    // Com a distância de renderização no máximo, baixa antes de a ilha entrar na vista
    const loadDist = Math.max(ISLAND_LOAD_DIST, this.dist.props + 200);
    for (const p of this.pending) {
      if (!p.started && Math.hypot(wrapDelta(camX, p.landmark.x), wrapDelta(camZ, p.landmark.z)) < loadDist) void this.start(p);
    }
    this.islets.update(camX, camZ, this.dist.vegetation);
    for (const isl of this.islands) {
      // Mundo em toro: a ilha fica na imagem mais perto da câmera (com W = 8192 e alcance máx. 1500 m, uma só basta)
      const L = isl.landmark;
      const d = Math.hypot(wrapDelta(camX, L.x), wrapDelta(camZ, L.z));
      isl.root.position.x = nearestImage(L.x, camX);
      isl.root.position.z = nearestImage(L.z, camZ);
      isl.root.visible = d < this.dist.props;
      isl.vegetation.visible = d < this.dist.vegetation;
      isl.details.visible = d < this.dist.details && this.level !== 'low';
      if (isl.root.visible) isl.animate(t, night);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.idleHandle !== null && typeof window !== 'undefined') {
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(this.idleHandle);
      window.clearTimeout(this.idleHandle);
    }
    this.unsubscribe();
    this.islets.dispose();
    WORLD_COLLIDERS.clear();
    WORLD_INTERIORS.clear();
    HAZARDS.length = 0;
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
