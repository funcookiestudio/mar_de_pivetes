import * as THREE from 'three';
import { OceanUniforms } from './types';

const ELEVATIONS = [-0.25, -0.06, 0.02, 0.15, 0.45, 1.0];
const makeColorList = (hexList: string[]) => hexList.map((h) => new THREE.Color(h));

const PALETTES = {
  uTop: makeColorList(['#050b1c', '#1a2150', '#2b3f7a', '#2d6fba', '#2f78c8', '#2a72c4']),
  uHor: makeColorList(['#0b1530', '#7a5070', '#ff9a60', '#f2d2a8', '#bfe0f0', '#bfe0f0']),
  uSunC: makeColorList(['#220e08', '#ff5a20', '#ff7a35', '#ffb070', '#fff1d0', '#fff6e0']),
  // De dia, o mar aberto em azul-marinho e as cristas em azul-celeste (antes, verde-azulado)
  uDeep: makeColorList(['#02080f', '#05182a', '#072a44', '#0a3f6e', '#0b4a82', '#0b4a82']),
  uShal: makeColorList(['#05182a', '#0f4455', '#1b7f9a', '#1f95b8', '#24a9c8', '#24a9c8'])
};

const LIT_LEVELS = [0.15, 0.3, 0.55, 0.8, 1.0, 1.0];
const MOON_COLOR = new THREE.Color('#a8c0ff');
const MOON_HORIZON_COLOR = new THREE.Color('#f0a568');
const WHITE_COLOR = new THREE.Color('#ffffff');
/** Quanto a luz hemisférica cresce dentro de interiores (ver `indoor`). */
const INDOOR_BOUNCE = 2;
/** Cor da luz que volta da areia e da madeira, misturada à do mar no chão da luz hemisférica. */
const WARM_BOUNCE = new THREE.Color('#8a7350');

export interface DayNightCycleLights {
  sun: THREE.DirectionalLight;
  moon: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fog: THREE.FogExp2;
}

export class DayNightCycle {
  private uniforms: OceanUniforms;
  /**
   * Quanto (0..1) o jogador está num interior: a luz que entra pela porta e pelas janelas e rebate nas paredes
   * (luz hemisférica) fica mais forte lá dentro, sem precisar de mais luzes na cena.
   */
  public indoor = 0;
  private lights: DayNightCycleLights;
  public hour: number;
  public isPlaying: boolean;
  public dayDurationSec: number;
  public moonPhase: number;
  /** Escala da neblina vinda da distância de renderização (1 = padrão; ver `fogScaleFor`). */
  public fogScale = 1;

  constructor(
    uniforms: OceanUniforms,
    lights: DayNightCycleLights,
    initialHour: number = 17.5,
    dayDurationSec: number = 100
  ) {
    this.uniforms = uniforms;
    this.lights = lights;
    this.hour = initialHour;
    this.isPlaying = true;
    this.dayDurationSec = dayDurationSec;
    this.moonPhase = 0.55; // Quase cheia / gibosa crescente

    this.setTime(this.hour);
  }

  /** Intensidade do sol sem nuvens e fração da luz que passa por elas (0..1, ver `sunTransmittance`). */
  private sunBaseIntensity = 0;
  private sunOcclusion = 1;

  public setSunOcclusion(v: number): void {
    this.sunOcclusion = v;
    this.lights.sun.intensity = this.sunBaseIntensity * v;
  }

  public setMoonPhase(phase: number): void {
    this.moonPhase = ((phase % 1.0) + 1.0) % 1.0;
    if (this.uniforms.uMoonPhase) {
      this.uniforms.uMoonPhase.value = this.moonPhase;
    }
  }

  public setTime(hr: number, cameraWorldPos?: THREE.Vector3): void {
    this.hour = ((hr % 24) + 24) % 24;
    const th = ((this.hour - 6) / 24) * Math.PI * 2;

    this.uniforms.uSunD.value.set(Math.cos(th), Math.sin(th) * 0.9, 0.4).normalize();
    this.uniforms.uMoonD.value.set(-Math.cos(th) * 0.95, -Math.sin(th) * 0.9, -0.35).normalize();

    const sunElev = this.uniforms.uSunD.value.y;
    const elevationClamped = Math.max(-0.25, Math.min(1.0, sunElev));

    let idx = 0;
    while (idx < 4 && elevationClamped > ELEVATIONS[idx + 1]) {
      idx++;
    }

    const t = (elevationClamped - ELEVATIONS[idx]) / (ELEVATIONS[idx + 1] - ELEVATIONS[idx]);

    // Interpolação das cores nas paletas
    (Object.keys(PALETTES) as Array<keyof typeof PALETTES>).forEach((key) => {
      this.uniforms[key].value.copy(PALETTES[key][idx]).lerp(PALETTES[key][idx + 1], t);
    });

    this.uniforms.uLit.value = LIT_LEVELS[idx] + (LIT_LEVELS[idx + 1] - LIT_LEVELS[idx]) * t;

    const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.12, 0.2);
    const nightFactor = 1.0 - dayFactor;
    const moonElev = this.uniforms.uMoonD.value.y;
    const moonUp = THREE.MathUtils.smoothstep(moonElev, -0.02, 0.15);

    // Plenitude da iluminação lunar conforme a fase atual (Cheia = 1.0, Nova = 0.25)
    const phaseFullness = 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(this.moonPhase * Math.PI * 2));
    const moonIntensity = moonUp * nightFactor * phaseFullness;

    this.uniforms.uNight.value = nightFactor;
    this.uniforms.uMoonC.value.copy(MOON_COLOR).multiplyScalar(0.9 * moonIntensity);

    // Atualiza uniforms da fase da lua
    if (this.uniforms.uMoonPhase) {
      this.uniforms.uMoonPhase.value = this.moonPhase;
    }

    // Fenômeno óptico náutico do Raio Verde (Green Flash) no poente exato
    if (this.uniforms.uGreenFlash) {
      if (this.hour >= 17.0 && this.hour <= 19.0) {
        const greenDist = Math.abs(sunElev + 0.003);
        this.uniforms.uGreenFlash.value = THREE.MathUtils.smoothstep(0.018, 0.0, greenDist);
      } else {
        this.uniforms.uGreenFlash.value = 0.0;
      }
    }

    // Cor do disco da lua aquecida (âmbar/cobre) ao nascer/pôr no horizonte
    const horizonWarmth = 1.0 - THREE.MathUtils.smoothstep(moonElev, 0.0, 0.28);
    if (this.uniforms.uMoonDiskC) {
      this.uniforms.uMoonDiskC.value.copy(MOON_COLOR).lerp(MOON_HORIZON_COLOR, horizonWarmth * 0.82);
    }

    // Escala dinâmica da lua no horizonte (ilusão de ótica da lua gigante)
    if (this.uniforms.uMoonScale) {
      this.uniforms.uMoonScale.value = 1.0 + 0.42 * (1.0 - THREE.MathUtils.smoothstep(moonElev, -0.05, 0.30));
    }

    // Ajuste das luzes e do fog na cena com calibragem física
    this.lights.sun.color.copy(this.uniforms.uSunC.value);
    this.sunBaseIntensity = 1.4 * THREE.MathUtils.smoothstep(sunElev, -0.04, 0.18);
    this.lights.sun.intensity = this.sunBaseIntensity * this.sunOcclusion;

    // Luz da lua prateada e direcional sólida (sem tons azulados fantasmagóricos)
    this.lights.moon.color.set('#c2d4f2');
    this.lights.moon.intensity = 0.5 * moonIntensity;

    // Luz hemisférica: diurna com céu e mar; noturna escura e límpida sem vazamento de ciano
    if (dayFactor > 0.01) {
      this.lights.hemi.color.copy(this.uniforms.uTop.value).lerp(WHITE_COLOR, 0.25 * dayFactor);
      // Luz que volta de baixo: o mar, misturado a um pouco de areia e madeira (clareia interiores e sombras)
      this.lights.hemi.groundColor.copy(this.uniforms.uDeep.value).lerp(WARM_BOUNCE, 0.35 * dayFactor);
      this.lights.hemi.intensity = (0.16 + 0.64 * dayFactor) * (1 + INDOOR_BOUNCE * this.indoor);
    } else {
      this.lights.hemi.color.copy(this.uniforms.uTop.value).multiplyScalar(0.35);
      this.lights.hemi.groundColor.set('#030712');
      this.lights.hemi.intensity = 0.12 * (1 + INDOOR_BOUNCE * this.indoor);
    }

    // Nevoeiro: mais límpido à noite para as ilhas manterem silhuetas sólidas contra o céu
    this.lights.fog.color.copy(this.uniforms.uHor.value);
    this.lights.fog.density = THREE.MathUtils.lerp(0.0022, 0.0043, dayFactor) * this.fogScale;

    this.updateLightPositions(cameraWorldPos);
  }

  public updateLightPositions(cameraWorldPos?: THREE.Vector3): void {
    const cx = cameraWorldPos ? cameraWorldPos.x : 0;
    const cy = cameraWorldPos ? cameraWorldPos.y : 0;
    const cz = cameraWorldPos ? cameraWorldPos.z : 0;

    this.lights.sun.target.position.set(cx, cy, cz);
    this.lights.sun.target.updateMatrixWorld();
    this.lights.sun.position.set(
      cx + this.uniforms.uSunD.value.x * 300,
      cy + this.uniforms.uSunD.value.y * 300,
      cz + this.uniforms.uSunD.value.z * 300
    );

    this.lights.moon.target.position.set(cx, cy, cz);
    this.lights.moon.target.updateMatrixWorld();
    this.lights.moon.position.set(
      cx + this.uniforms.uMoonD.value.x * 300,
      cy + this.uniforms.uMoonD.value.y * 300,
      cz + this.uniforms.uMoonD.value.z * 300
    );
  }

  public update(deltaTime: number, cameraWorldPos?: THREE.Vector3): void {
    if (this.isPlaying && this.dayDurationSec > 0) {
      // Avança a fase da lua suavemente a cada dia (~1 ciclo a cada 8 dias)
      this.moonPhase = (this.moonPhase + deltaTime / (this.dayDurationSec * 8.0)) % 1.0;
      const nextHour = (this.hour + (deltaTime * 24) / this.dayDurationSec) % 24;
      this.setTime(nextHour, cameraWorldPos);
    } else {
      this.updateLightPositions(cameraWorldPos);
    }
  }

  public getFormattedTime(): string {
    const hh = Math.floor(this.hour) % 24;
    const mm = Math.floor((this.hour % 1) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
}
