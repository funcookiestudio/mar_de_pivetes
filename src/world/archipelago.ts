import * as THREE from 'three';
import { clamp } from '../core/math';
import { Audio } from '../core/audio';
import { perfCount } from '../debug/perfOverlay';

const T = THREE;

// Constantes estruturais da grade de chunks
export const CELL = 2;              // Largura de cada célula em metros
export const CS = 16;               // Quantidade de células por lado do chunk (16x16 = 256 células = 512 triângulos)
export const W = CS + 1;            // Vértices por lado (17x17 = 289 vértices)
export const CW = CS * CELL;        // Largura total de um chunk no mundo (32 metros)
export const VR = 4;                // Raio de varredura em chunks (stream radius)
export const TARGET_ACTIVE_CHUNKS = 64; // 64 chunks x 512 triângulos = exatamente 32.768 triângulos (idêntico à malha do oceano)
export const MIN_HEIGHT = -24;      // Profundidade mínima da base
export const MAX_HEIGHT = 60;       // Altura máxima do relevo

export {
  baseH,
  terrainHash,
  terrainNoise,
  terrainFbm,
  getTerrainSeedOffset,
  setTerrainSeedOffset
} from './terrain/heightField';
import { baseH, sstep, getTerrainSeedOffset, setTerrainSeedOffset } from './terrain/heightField';

// Chave global única para vértice inteiro: (i, j)
export const EK = (i: number, j: number): number => (i + 1e6) * 2e6 + (j + 1e6);

export interface ChunkData {
  cx: number;
  cz: number;
  base: Float32Array; // Alturas base procedurais
  hh: Float32Array;   // Alturas atuais computadas com edits
  dd: Float32Array;   // Camada de terra/escavação exposta
  bb: Float32Array;   // Camada de queimado/explosão
  pos: Float32Array;  // Posições dos vértices (BufferAttribute)
  col: Float32Array;  // Cores dos vértices (BufferAttribute)
  geo: THREE.BufferGeometry;
  mesh: THREE.Mesh;
}

// Paleta de cores do relevo low-poly
const C = {
  sand: new T.Color('#e2cf8e'),
  deep: new T.Color('#5f8683'),
  grass: new T.Color('#4f9a40'),
  grass2: new T.Color('#86b64e'),
  rock: new T.Color('#8b9099'),
  peak: new T.Color('#c9ced4'),
  dirt: new T.Color('#7b5031'),
  burn: new T.Color('#2a2322'),
  bed: new T.Color('#4b3b34'),
  sandD: new T.Color('#bfa86a'),
  rockD: new T.Color('#656a72')
};

const tmpColor = new T.Color();
const layColor = new T.Color();

/**
 * Função de coloração procedural por altitude, declive e deformações
 */
function shadeColor(h: number, slope: number, dirt: number, burn: number, variation: number, baseAltitude: number): THREE.Color {
  const sandWeight = 1 - sstep(1.5, 4.0, baseAltitude);
  const rockWeight = sstep(11.0, 15.0, baseAltitude);

  if (h < 1.5) {
    tmpColor.copy(C.sand).lerp(C.deep, clamp(-h / 10, 0, 1));
  } else if (h < 13.0) {
    tmpColor.copy(C.grass).lerp(C.grass2, (h - 1.5) / 11.5);
  } else {
    tmpColor.copy(C.rock).lerp(C.peak, clamp((h - 13.0) / 8, 0, 1));
  }

  // Declive rochoso (areia preserva aspecto praiano sem virar rocha escarpada)
  tmpColor.lerp(C.rock, clamp((slope - 0.5) / 0.8, 0, 1) * (1 - sandWeight));

  // Camada de corte/escavação exposta
  layColor.copy(C.dirt).lerp(C.sandD, sandWeight).lerp(C.rockD, rockWeight);
  tmpColor.lerp(layColor, Math.min(1, dirt * 1.3)).lerp(C.burn, Math.min(1, burn * 1.2));

  if (h < MIN_HEIGHT + 0.6) {
    tmpColor.lerp(C.bed, 0.8);
  }

  // Variação micro tonal por face facetada
  tmpColor.multiplyScalar(0.9 + 0.04 * variation);
  return tmpColor;
}

export interface TerrainParticle {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}

/**
 * Gerenciador de Terreno Procedural Infinito com Deformação em Tempo Real
 */
export class ArchipelagoTerrainManager {
  public group: THREE.Group = new THREE.Group();
  public edits: Map<number, Float32Array> = new Map();
  public chunks: Map<string, ChunkData> = new Map();

  private terrainMaterial: THREE.MeshLambertMaterial;
  private particleGroup: THREE.Group = new THREE.Group();
  private particles: TerrainParticle[] = [];

  // Shockwave mesh para explosões
  private shockwaveMesh: THREE.Mesh;
  private shockwaveTime = 0;
  private shockwaveRadius = 1;
  public cameraShake = 0;

  // Ferramentas ativas de deformação
  public toolMode: 'none' | 'dig' | 'fill' | 'boom' = 'none';
  public shovelRadius: number = 0.5; // 50 cm para escavar e aterrar
  public bombRadius: number = 1.5;   // 1.5 m para explosões
  public toolRadius: number = 0.5;
  public onModified?: (x: number, z: number, radius: number) => void;
  private lastStreamKey = '';
  private baseCache = new Map<number, number>();
  private baseCacheSeedX = NaN;
  private baseCacheSeedZ = NaN;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  // Materiais para partículas de impacto
  private matSand = new T.MeshLambertMaterial({ color: 0xbfa86a });
  private matRock = new T.MeshLambertMaterial({ color: 0x656a72 });
  private matDirt = new T.MeshLambertMaterial({ color: 0x7b5031 });
  private matDark = new T.MeshLambertMaterial({ color: 0x2e2724 });
  private tetraGeo = new T.TetrahedronGeometry(0.6);

  constructor() {
    this.terrainMaterial = new T.MeshLambertMaterial({
      vertexColors: true,
      reflectivity: 0.2
    });

    this.shockwaveMesh = new T.Mesh(
      new T.IcosahedronGeometry(1, 1),
      new T.MeshBasicMaterial({ color: 0xffa640, transparent: true, opacity: 0.9 })
    );
    this.shockwaveMesh.visible = false;

    this.group.add(this.particleGroup);
    this.group.add(this.shockwaveMesh);
  }

  public getMaterial(): THREE.Material {
    return this.terrainMaterial;
  }

  public getSeed(): { sx: number; sz: number } {
    const s = getTerrainSeedOffset();
    return { sx: s.x, sz: s.z };
  }

  public setSeed(sx: number, sz: number): void {
    setTerrainSeedOffset(sx, sz);
    this.clearAll();
  }

  public getEdit(i: number, j: number, createIfMissing: boolean = false): Float32Array | undefined {
    const key = EK(i, j);
    let edit = this.edits.get(key);
    if (!edit && createIfMissing) {
      edit = new Float32Array(3); // [delta_altura, terra_escavada, queimado]
      this.edits.set(key, edit);
    }
    return edit;
  }

  /** Altura do vértice inteiro (i, j): base procedural + edição. */
  private vertexHeight(i: number, j: number): number {
    const k = EK(i, j);
    const e = this.edits.get(k);
    return this.cachedBaseH(k, i, j) + (e ? e[0] : 0);
  }

  /** baseH é cara (vários FBM); cache limitado, invalidado quando a seed muda. */
  private cachedBaseH(k: number, i: number, j: number): number {
    const seed = getTerrainSeedOffset();
    if (seed.x !== this.baseCacheSeedX || seed.z !== this.baseCacheSeedZ || this.baseCache.size > 200000) {
      this.baseCache.clear();
      this.baseCacheSeedX = seed.x;
      this.baseCacheSeedZ = seed.z;
    }
    let h = this.baseCache.get(k);
    if (h === undefined) {
      h = baseH(i * CELL, j * CELL);
      this.baseCache.set(k, h);
    }
    return h;
  }

  /**
   * Obtém a altitude em qualquer coordenada de mundo (x, z), interpolada sobre os
   * mesmos triângulos da malha (diagonal alternada por (i + j) & 1, como em fillChunk).
   */
  public getHeight(x: number, z: number): number {
    const gx = x / CELL;
    const gz = z / CELL;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const u = gx - i;
    const v = gz - j;
    // Caminho rápido: coordenada sobre um vértice
    if (u === 0 && v === 0) return this.vertexHeight(i, j);

    const ha = this.vertexHeight(i, j);
    const hd = this.vertexHeight(i + 1, j + 1);
    if ((i + j) & 1) {
      // diagonal b–c: triângulos (a, c, b) e (b, c, d)
      const hb = this.vertexHeight(i + 1, j);
      const hc = this.vertexHeight(i, j + 1);
      return u + v <= 1
        ? ha + (hb - ha) * u + (hc - ha) * v
        : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
    }
    // diagonal a–d: triângulos (a, c, d) e (a, d, b)
    if (v >= u) {
      const hc = this.vertexHeight(i, j + 1);
      return ha + (hc - ha) * v + (hd - hc) * u;
    }
    const hb = this.vertexHeight(i + 1, j);
    return ha + (hb - ha) * u + (hd - hb) * v;
  }

  /**
   * Atualiza malha de um chunk específico calculando normais e cores facetadas
   */
  public fillChunk(ch: ChunkData): void {
    const x0 = ch.cx * CS;
    const z0 = ch.cz * CS;
    const { hh, dd, bb, pos, col } = ch;
    let p = 0;

    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const e = this.edits.get(EK(x0 + i, z0 + j));
        hh[k] = ch.base[k] + (e ? e[0] : 0);
        dd[k] = e ? e[1] : 0;
        bb[k] = e ? e[2] : 0;
      }
    }

    for (let j = 0; j < CS; j++) {
      for (let i = 0; i < CS; i++) {
        const a = j * W + i;
        const b = a + 1;
        const c = a + W;
        const d = c + 1;
        const t = ((i + j) & 1) ? [a, c, b, b, c, d] : [a, c, d, a, d, b];

        for (let q = 0; q < 6; q += 3) {
          const x = t[q];
          const y = t[q + 1];
          const z = t[q + 2];
          const h0 = hh[x];
          const h1 = hh[y];
          const h2 = hh[z];

          const avgH = (h0 + h1 + h2) / 3;
          const slope = (Math.max(h0, h1, h2) - Math.min(h0, h1, h2)) / CELL;
          const avgD = (dd[x] + dd[y] + dd[z]) / 3;
          const avgB = (bb[x] + bb[y] + bb[z]) / 3;
          const variation = (i * 7 + j * 13 + q) % 5;
          const avgBase = (ch.base[x] + ch.base[y] + ch.base[z]) / 3;

          shadeColor(avgH, slope, avgD, avgB, variation, avgBase);

          for (let m = 0; m < 3; m++) {
            const v = t[q + m];
            pos[p] = (v % W) * CELL;
            pos[p + 1] = hh[v];
            pos[p + 2] = ((v / W) | 0) * CELL;

            col[p] = tmpColor.r;
            col[p + 1] = tmpColor.g;
            col[p + 2] = tmpColor.b;
            p += 3;
          }
        }
      }
    }

    ch.geo.attributes.position.needsUpdate = true;
    ch.geo.attributes.color.needsUpdate = true;
    ch.geo.computeVertexNormals();
    ch.geo.computeBoundingSphere();
  }

  /**
   * Instancia um novo chunk procedural na coordenada de grade (cx, cz)
   */
  public addChunk(cx: number, cz: number): ChunkData {
    const n = W * W;
    const ch: ChunkData = {
      cx,
      cz,
      base: new Float32Array(n),
      hh: new Float32Array(n),
      dd: new Float32Array(n),
      bb: new Float32Array(n),
      pos: new Float32Array(CS * CS * 18),
      col: new Float32Array(CS * CS * 18),
      geo: new T.BufferGeometry(),
      mesh: null as any
    };

    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++) {
        ch.base[j * W + i] = baseH((cx * CS + i) * CELL, (cz * CS + j) * CELL);
      }
    }

    ch.geo.setAttribute('position', new T.BufferAttribute(ch.pos, 3));
    ch.geo.setAttribute('color', new T.BufferAttribute(ch.col, 3));
    ch.mesh = new T.Mesh(ch.geo, this.terrainMaterial);
    ch.mesh.position.set(cx * CW, 0, cz * CW);

    this.group.add(ch.mesh);
    this.chunks.set(`${cx},${cz}`, ch);
    this.fillChunk(ch);
    perfCount('ch_add');
    return ch;
  }

  /**
   * Realiza o streaming contínuo de chunks ao redor da posição de foco (tx, tz).
   * Mantém exatamente 64 chunks ativos (64 chunks x 512 triângulos = 32.768 triângulos,
   * correspondendo exatamente à contagem da malha do oceano).
   */
  public stream(tx: number, tz: number, loadAllImmediately: boolean = false): void {
    const ccx = Math.floor(tx / CW);
    const ccz = Math.floor(tz / CW);

    // Mesmo chunk central e nada pendente: nada a recalcular
    const streamKey = `${ccx},${ccz}`;
    if (streamKey === this.lastStreamKey && this.chunks.size >= TARGET_ACTIVE_CHUNKS) return;
    this.lastStreamKey = streamKey;

    // Avalia todos os chunks candidatos ao redor do foco e ordena por proximidade circular
    const candidates: [number, number, number][] = [];
    for (let dz = -VR; dz <= VR; dz++) {
      for (let dx = -VR; dx <= VR; dx++) {
        candidates.push([dx * dx + dz * dz, ccx + dx, ccz + dz]);
      }
    }
    candidates.sort((a, b) => a[0] - b[0]);

    // Seleciona exatamente os TARGET_ACTIVE_CHUNKS (64) mais próximos do jogador
    const activeSelection = candidates.slice(0, TARGET_ACTIVE_CHUNKS);
    const activeKeys = new Set(activeSelection.map(([_, cx, cz]) => `${cx},${cz}`));

    // Descarrega qualquer chunk que não faça parte dos 64 ativos
    for (const [key, c] of this.chunks) {
      if (!activeKeys.has(key)) {
        this.group.remove(c.mesh);
        c.geo.dispose();
        this.chunks.delete(key);
        perfCount('ch_del');
      }
    }

    // Identifica chunks ativos que ainda não foram instanciados
    const needed = activeSelection.filter(([_, cx, cz]) => !this.chunks.has(`${cx},${cz}`));

    // Carrega em ordem de proximidade (imediato se solicitado ou suavemente a até 3 por frame)
    const maxToLoad = loadAllImmediately ? needed.length : Math.min(needed.length, 3);
    for (let n = 0; n < maxToLoad; n++) {
      this.addChunk(needed[n][1], needed[n][2]);
    }
  }

  /**
   * Modifica vértices em uma área circular e atualiza chunks correspondentes
   */
  public modifyArea(cx: number, cz: number, radius: number, modifier: (i: number, j: number, normalizedDist: number) => void): void {
    perfCount('mods');
    const effRadius = Math.max(radius, 0.45);
    const L = Math.max(radius * 1.5, CELL * 1.0);
    const i0 = Math.floor((cx - L) / CELL);
    const i1 = Math.ceil((cx + L) / CELL);
    const j0 = Math.floor((cz - L) / CELL);
    const j1 = Math.ceil((cz + L) / CELL);

    let affected = false;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const r = Math.hypot(i * CELL - cx, j * CELL - cz) / effRadius;
        if (r < 1.1) {
          modifier(i, j, r);
          affected = true;
        }
      }
    }

    // Se nenhum vértice caiu dentro do raio milimétrico, aplica no vértice mais próximo
    if (!affected) {
      const nearI = Math.round(cx / CELL);
      const nearJ = Math.round(cz / CELL);
      const dist = Math.hypot(nearI * CELL - cx, nearJ * CELL - cz);
      const r = dist / (effRadius * 1.6);
      if (r < 1.0) {
        modifier(nearI, nearJ, Math.min(0.85, r));
      }
    }

    // Atualiza apenas os chunks impactados pela modificação
    const minChunkX = Math.floor((i0 - 1) / CS);
    const maxChunkX = Math.floor(i1 / CS);
    const minChunkZ = Math.floor((j0 - 1) / CS);
    const maxChunkZ = Math.floor(j1 / CS);

    for (let a = minChunkX; a <= maxChunkX; a++) {
      for (let b = minChunkZ; b <= maxChunkZ; b++) {
        const ch = this.chunks.get(`${a},${b}`);
        if (ch) {
          this.fillChunk(ch);
        }
      }
    }

    this.onModified?.(cx, cz, effRadius);
  }

  private setVertexHeight(e: Float32Array, i: number, j: number, targetH: number): void {
    const b = baseH(i * CELL, j * CELL);
    e[0] = clamp(targetH, MIN_HEIGHT, MAX_HEIGHT) - b;
  }

  /**
   * Escava ou Aterra terreno com interpolação suave (raio padrão 50cm)
   */
  public carve(cx: number, cz: number, radius: number = this.shovelRadius, depth: number = 2.0, paintDirt: boolean = true): void {
    this.modifyArea(cx, cz, radius, (i, j, r) => {
      if (r >= 1) return;
      const f = Math.pow(1 - r * r, 2);
      const e = this.getEdit(i, j, true)!;
      const b = baseH(i * CELL, j * CELL);
      this.setVertexHeight(e, i, j, b + e[0] - depth * f);
      if (paintDirt) {
        e[1] = Math.min(1, e[1] + f * 1.5);
      }
    });
  }

  /**
   * Gera explosão com cratera central de 1.5m, borda elevada, partículas e onda de choque
   */
  public boom(x: number, y: number, z: number, radius: number = this.bombRadius): void {
    this.modifyArea(x, z, radius, (i, j, r) => {
      const e = this.getEdit(i, j, true)!;
      const b = baseH(i * CELL, j * CELL);
      let h = b + e[0];
      if (r < 1) {
        h -= 4 * Math.pow(1 - r * r, 2);
      }
      h += 0.8 * Math.exp(-Math.pow((r - 1.08) * 6, 2)); // Borda elevada da cratera
      this.setVertexHeight(e, i, j, h);
      e[2] = Math.min(1, e[2] + Math.max(0, 1.15 - r)); // Queimadura
      e[1] = Math.min(1, e[1] + Math.max(0, 1.3 - r));  // Terra exposta
    });

    this.spawnParticles(x, y, z, 26, 14, this.matDark);
    this.spawnParticles(x, y, z, 14, 10, this.getDirtMaterial(x, z));

    this.shockwaveMesh.position.set(x, y + 1, z);
    this.shockwaveRadius = radius;
    this.shockwaveTime = 0.45;
    this.shockwaveMesh.visible = true;
    this.cameraShake = 1.0;
  }

  /**
   * Aplica a ação da ferramenta selecionada (dig: 50cm, fill: 50cm, boom: 1.5m)
   */
  public applyToolAt(x: number, y: number, z: number, mode = this.toolMode, radius?: number): boolean {
    if (mode === 'none') return false;
    if (mode === 'dig') {
      const r = radius !== undefined ? radius : this.shovelRadius; // 50 cm
      this.carve(x, z, r, 2.0, true);
      this.spawnParticles(x, y, z, 7, 5, this.getDirtMaterial(x, z));
      Audio.play('dig');
      return true;
    } else if (mode === 'fill') {
      const r = radius !== undefined ? radius : this.shovelRadius; // 50 cm
      this.carve(x, z, r, -1.8, false);
      Audio.play('fill');
      return true;
    } else if (mode === 'boom') {
      const r = radius !== undefined ? radius : this.bombRadius; // 1.5 m
      this.boom(x, y, z, r);
      Audio.play('boom');
      return true;
    }
    return false;
  }

  /**
   * Retorna todas as malhas ativas de chunks de terreno
   */
  public getChunkMeshes(): THREE.Mesh[] {
    return Array.from(this.chunks.values()).map(c => c.mesh);
  }

  /**
   * Realiza raycast contra todas as malhas de terreno geradas
   */
  public raycastTerrain(ray: THREE.Raycaster): THREE.Intersection | null {
    const meshes = this.getChunkMeshes();
    if (meshes.length === 0) return null;
    const hits = ray.intersectObjects(meshes, false);
    return hits.length > 0 ? hits[0] : null;
  }

  /**
   * Aplica a ferramenta a partir de coordenadas de tela (clique / toque do ponteiro)
   * Restrição: escavação e aterro permitidos apenas a até 2 metros do jogador
   */
  public actPointer(screenX: number, screenY: number, camera: THREE.Camera, rect: DOMRect): boolean {
    if (this.toolMode === 'none') return false;
    this.ndc.set(
      ((screenX - rect.left) / rect.width) * 2 - 1,
      -((screenY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, camera);
    const hit = this.raycastTerrain(this.raycaster);
    if (!hit) return false;

    // Validação de proximidade: máximo 2 metros do player para cavar/aterrar
    if (this.toolMode === 'dig' || this.toolMode === 'fill') {
      const pPos = new THREE.Vector3();
      camera.getWorldPosition(pPos);
      const horizontalDist = Math.hypot(hit.point.x - pPos.x, hit.point.z - pPos.z);
      if (horizontalDist > 2.0) {
        window.dispatchEvent(new CustomEvent('spots-order-toast', {
          detail: '⚠️ Muito longe! Aproxime-se a menos de 2 metros para ' + (this.toolMode === 'dig' ? 'cavar' : 'aterrar') + '.'
        }));
        return false;
      }
    }

    return this.applyToolAt(hit.point.x, hit.point.y, hit.point.z);
  }

  /**
   * Aplica a ferramenta para a frente da mira (usado em primeira pessoa FPV)
   * Restrição: escavação e aterro permitidos apenas a até 2 metros do jogador
   */
  public actCenter(camera: THREE.Camera, maxDistance: number = 45): boolean {
    if (this.toolMode === 'none') return false;
    this.ndc.set(0, 0);
    this.raycaster.setFromCamera(this.ndc, camera);
    this.raycaster.far = maxDistance;
    const hit = this.raycastTerrain(this.raycaster);
    this.raycaster.far = Infinity;
    if (!hit) return false;

    // Validação de proximidade: máximo 2 metros do player para cavar/aterrar
    if (this.toolMode === 'dig' || this.toolMode === 'fill') {
      const pPos = new THREE.Vector3();
      camera.getWorldPosition(pPos);
      const horizontalDist = Math.hypot(hit.point.x - pPos.x, hit.point.z - pPos.z);
      if (horizontalDist > 2.0) {
        window.dispatchEvent(new CustomEvent('spots-order-toast', {
          detail: '⚠️ Muito longe! Aproxime-se a menos de 2 metros para ' + (this.toolMode === 'dig' ? 'cavar' : 'aterrar') + '.'
        }));
        return false;
      }
    }

    return this.applyToolAt(hit.point.x, hit.point.y, hit.point.z);
  }

  private getDirtMaterial(x: number, z: number): THREE.MeshLambertMaterial {
    const b = baseH(x, z);
    if (b < 2.5) return this.matSand;
    if (b > 14) return this.matRock;
    return this.matDirt;
  }

  private spawnParticles(x: number, y: number, z: number, count: number, speed: number, material: THREE.MeshLambertMaterial): void {
    for (let k = 0; k < count; k++) {
      const pMesh = new T.Mesh(this.tetraGeo, material);
      pMesh.position.set(x, y + 0.5, z);
      pMesh.scale.setScalar(0.6 + Math.random() * 1.3);
      const vel = new T.Vector3(
        (Math.random() - 0.5) * speed,
        (0.5 + Math.random()) * speed * 0.8,
        (Math.random() - 0.5) * speed
      );
      this.particleGroup.add(pMesh);
      this.particles.push({ mesh: pMesh, v: vel, life: 1.5 });
    }
  }

  public emitDirt(x: number, y: number, z: number, count: number, speed: number): void {
    this.spawnParticles(x, y, z, count, speed, this.getDirtMaterial(x, z));
  }

  public getParticleCount(): number {
    return this.particles.length;
  }


  /**
   * Atualiza física das partículas de deformação e efeito de onda de choque
   */
  public updateEffects(dt: number): void {
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);

    for (let k = this.particles.length - 1; k >= 0; k--) {
      const p = this.particles[k];
      p.v.y -= 26 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.z += dt * 4;
      p.life -= dt;

      const groundY = Math.max(0, this.getHeight(p.mesh.position.x, p.mesh.position.z));
      if (p.life <= 0 || p.mesh.position.y < groundY - 0.3) {
        this.particleGroup.remove(p.mesh);
        this.particles.splice(k, 1);
      }
    }

    if (this.shockwaveTime > 0) {
      this.shockwaveTime -= dt;
      const k = 1 - Math.max(this.shockwaveTime, 0) / 0.45;
      this.shockwaveMesh.scale.setScalar(this.shockwaveRadius * (0.2 + 0.8 * k));
      const mat = this.shockwaveMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.9 * (1 - k);
      if (this.shockwaveTime <= 0) {
        this.shockwaveMesh.visible = false;
      }
    }
  }

  /**
   * Encontra terra firme em espiral ao redor de uma coordenada inicial, evitando uma zona (avoidX, avoidZ)
   */
  public findLand(startX: number = 0, startZ: number = 0, avoidX: number = -1e6, avoidZ: number = -1e6): { x: number; z: number } {
    for (let r = 0; r < 2400; r += 30) {
      for (let a = 0; a < 12; a++) {
        const x = startX + Math.cos(a * 0.5236) * r;
        const z = startZ + Math.sin(a * 0.5236) * r;
        if (baseH(x, z) > 3.5) {
          if (Math.hypot(x - avoidX, z - avoidZ) > 40) {
            return { x, z };
          }
        }
      }
    }
    return { x: startX, z: startZ };
  }

  /**
   * Limpa todo o relevo e reinicia mundo com novas seeds
   */
  public resetWorld(seedX?: number, seedZ?: number, avoidX?: number, avoidZ?: number): { x: number; z: number } {
    this.clearAll();
    this.edits.clear();
    setTerrainSeedOffset(
      seedX !== undefined ? seedX : Math.random() * 1e4,
      seedZ !== undefined ? seedZ : Math.random() * 1e4
    );
    return this.findLand(0, 0, avoidX, avoidZ);
  }

  public clearAll(): void {
    this.lastStreamKey = '';
    for (const c of this.chunks.values()) {
      this.group.remove(c.mesh);
      c.geo.dispose();
    }
    this.chunks.clear();

    for (const p of this.particles) {
      this.particleGroup.remove(p.mesh);
    }
    this.particles = [];
    this.shockwaveMesh.visible = false;
  }

  public dispose(): void {
    this.clearAll();
    this.edits.clear();
    this.terrainMaterial.dispose();
    this.tetraGeo.dispose();
    this.matSand.dispose();
    this.matRock.dispose();
    this.matDirt.dispose();
    this.matDark.dispose();
    this.shockwaveMesh.geometry.dispose();
    (this.shockwaveMesh.material as THREE.Material).dispose();
  }
}

// Instância singleton do gerenciador de terreno do arquipélago
export const archipelagoTerrain = new ArchipelagoTerrainManager();

/**
 * Interface de consulta física e colisão do arquipélago
 */
export const ILHAS = {
  SEA: 0,

  /**
   * Retorna a altura do terreno na coordenada do mundo (x, z).
   */
  tH(x: number, z: number): number {
    return archipelagoTerrain.getHeight(x, z);
  },

  /**
   * Verifica colisão física entre o casco do navio e o relevo das ilhas.
   * Amostra a quilha (profundidade de calado ~ -0.85m), proa e popa.
   */
  hit(x: number, z: number, hd: number = 0): boolean {
    // Casco e quilha raspam se o relevo estiver acima de -0.85m
    const keelDepth = -0.85;

    // Ponto central
    if (archipelagoTerrain.getHeight(x, z) >= keelDepth) return true;

    // Proa (frente +Z com rotação hd)
    const sinH = Math.sin(hd);
    const cosH = Math.cos(hd);
    const bowX = x + sinH * 4.5;
    const bowZ = z + cosH * 4.5;
    if (archipelagoTerrain.getHeight(bowX, bowZ) >= keelDepth) return true;

    // Popa (trás -Z com rotação hd)
    const sternX = x - sinH * 4.0;
    const sternZ = z - cosH * 4.0;
    if (archipelagoTerrain.getHeight(sternX, sternZ) >= keelDepth) return true;

    // Boreste e Bombordo (+X / -X laterais)
    const starboardX = x + cosH * 1.7;
    const starboardZ = z - sinH * 1.7;
    if (archipelagoTerrain.getHeight(starboardX, starboardZ) >= keelDepth) return true;

    const portX = x - cosH * 1.7;
    const portZ = z + sinH * 1.7;
    if (archipelagoTerrain.getHeight(portX, portZ) >= keelDepth) return true;

    return false;
  }
};

/**
 * Retorna o grupo Three.js do arquipélago para conexão direta com a cena.
 */
export function createArchipelagoMesh(): THREE.Group {
  return archipelagoTerrain.group;
}

