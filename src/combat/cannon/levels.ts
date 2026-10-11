/**
 * levels.ts — Configurações dos 5 níveis de canhões piratas.
 * Contém dados puros: dimensões estéticas, valores de combate e materiais.
 */

export interface CannonLevelConfig {
  n: string;        // Nome
  d: string;        // Descrição
  dano: number;     // Dano base
  vel: number;      // Velocidade nominal (m/s)
  rec: number;      // Recarga base (s)
  disp: number;     // Dispersão em graus
  papel: string;    // Papel tático
  cx: number;       // Escala de comprimento
  br: number;       // Escala de raio do cano
  wr: number;       // Escala de raio das rodas
  u: number;        // Escala geral
  bar: number;      // Cor hex do metal do cano
  bm: number;       // Metálico do cano
  ring: number;     // Cor hex das cintas de ferro
  acc: number;      // Cor hex dos adornos
  acy: number[];    // Posições dos anéis de adorno
  ry: number[];     // Posições dos anéis de reforço
  wood: number;     // Cor da madeira da carreta
  plank: number;    // Cor do assoalho
  wheel: number;    // Cor das rodas
  rim: number;      // Borda da roda
  studs?: number;   // Tachas decorativas
  flare?: number;   // Boca alargada
  dolph?: number[]; // Alças de golfinho
  skull?: number;   // Caveira decorativa
}

export const LV: readonly CannonLevelConfig[] = [
  {
    n: 'Inicial', d: 'Canhão de ferro simples sobre carreta leve.', dano: 10, vel: 20, rec: 2.5, disp: 0.7, papel: 'Equilibrado',
    cx: 1, br: 1, wr: 1, u: 1, bar: 0x2e3338, bm: 0.35, ring: 0x4a4f55, acc: 0xb88a2e, acy: [0.66], ry: [-0.5, -0.1, 0.3],
    wood: 0x8a5a2e, plank: 0x9a6a38, wheel: 0x6b4423, rim: 0.014
  },
  {
    n: 'Reforçado', d: 'Cano de bronze com cintas de ferro e carreta reforçada.', dano: 16, vel: 22, rec: 2.8, disp: 0.6, papel: 'Robusto',
    cx: 1.12, br: 1.08, wr: 1.05, u: 1.12, bar: 0x8f5f2a, bm: 0.5, ring: 0x2e3338, acc: 0xd0a24a, acy: [0.66, -0.62], ry: [-0.5, -0.1, 0.3],
    wood: 0x7d4f27, plank: 0x8f6030, wheel: 0x5a3a1f, studs: 1, rim: 0.018
  },
  {
    n: 'Longo', d: 'Cano comprido e fino: mais alcance e precisão.', dano: 18, vel: 30, rec: 3.4, disp: 0.3, papel: 'Longo alcance e preciso',
    cx: 1.38, br: 0.92, wr: 1.1, u: 1.15, bar: 0x23282d, bm: 0.5, ring: 0x6a7078, acc: 0xe0b84a, acy: [0.66, -0.62],
    ry: [-0.55, -0.3, -0.05, 0.2, 0.4], wood: 0x5f3a1e, plank: 0x74482a, wheel: 0x3f2815, studs: 1, rim: 0.02
  },
  {
    n: 'Pesado', d: 'Cano grosso, boca em sino e alça de golfinho dourada.', dano: 32, vel: 26, rec: 4.2, disp: 0.9, papel: 'Dano bruto',
    cx: 1.15, br: 1.28, wr: 1.15, u: 1.25, bar: 0xb07a32, bm: 0.6, ring: 0x2a2420, acc: 0xf0c850, flare: 1, acy: [0.69, -0.62],
    ry: [-0.55, -0.3, -0.05, 0.2, 0.4], dolph: [0.2], wood: 0x6a3a20, plank: 0x7a4a28, wheel: 0x4a2a14, studs: 1, rim: 0.022
  },
  {
    n: 'Lendário', d: 'Cano negro com caveira, ouro e carreta laqueada de vermelho.', dano: 50, vel: 32, rec: 5.5, disp: 0.5, papel: 'Fim de jogo',
    cx: 1.3, br: 1.3, wr: 1.2, u: 1.3, bar: 0x14161a, bm: 0.7, ring: 0x8a6a22, acc: 0xf2c94c, flare: 1, acy: [0.69, -0.62],
    ry: [-0.55, -0.3, -0.05, 0.2, 0.4], dolph: [0.2, -0.2], skull: 1, wood: 0x7a1f1a, plank: 0x5a1512, wheel: 0x2a1210, studs: 1, rim: 0.025
  }
];
