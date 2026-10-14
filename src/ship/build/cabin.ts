import * as THREE from 'three';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';

const T = THREE;

/** Cabine do capitão: antepara, portal, mobília e janelas. */
export function buildCabin(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks>) {
  const { B, G, QD_Y, Z, add, blk, bookBrown, bookGreen, box, brass, cyl, dark, darkPlank, edge, gold, iron, parchment, redVelvet, ship, wht, winMat, wood } = c;

  /* === CABINE DO CAPITÃO (Sob o tombadilho, de z = -2.4 a z = -6.0) === */
  // 1. ANTEPARA FRONTAL (Fachada da cabine em z = -2.40, unida à malha lateral do barco)
  // Sem porta e sem janelas frontais: apenas o vão de acesso livre e amplo
  const wallCourses = 11;
  const hp = (QD_Y - 0.35) / wallCourses; // ~0.20m por fiada de tábuas
  for (let k = 0; k < wallCourses; k++) {
    const py = 0.35 + (k + 0.5) * hp;
    const hullAtY = edge(Z(3), py);
    // Tábuas sólidas das laterais se unindo perfeitamente à malha do casco
    for (const s of [1, -1]) {
      const inX = 0.46;
      const outX = hullAtY + 0.05; // Penetra 5cm na malha lateral eliminando qualquer vão
      const plankW = outX - inX;
      const plankMidX = s * (inX + outX) * 0.5;
      box(plankW, hp * 1.01, 0.14, darkPlank, plankMidX, py, Z(3));
    }
    // Sobre o vão de passagem (acima de y = 2.18 até o teto em QD_Y):
    if (py > 2.18) {
      box(0.94, hp * 1.01, 0.14, darkPlank, 0, py, Z(3));
    }
  }

  // Portal de acesso aberto e desimpedido (sem porta e sem janelas)
  // Ombreiras reforçadas de carvalho escuro ladeando o acesso
  box(0.12, 1.84, 0.18, dark, -0.46, 1.27, Z(3) + 0.02);
  box(0.12, 1.84, 0.18, dark, 0.46, 1.27, Z(3) + 0.02);
  // Verga superior estrutural sobre o vão livre
  box(1.04, 0.14, 0.20, dark, 0, 2.20, Z(3) + 0.02);
  // Friso dourado ornamental da entrada
  box(1.04, 0.04, 0.22, gold, 0, 2.28, Z(3) + 0.03);
  // Placa ornamental esculpida sobre o portal
  box(0.60, 0.08, 0.06, dark, 0, 2.37, Z(3) + 0.06);
  box(0.54, 0.06, 0.07, gold, 0, 2.37, Z(3) + 0.07);

  // 2. INTERIOR DA CABINE DO CAPITÃO (de z = -2.5 a z = -5.85, piso y = 0.35, teto y = 2.55)
  // Vigas mestras expostas no teto da cabine (teto contínuo e intacto, sem mastros furando)
  for (const bz of [-2.85, -3.7, -4.55, -5.4]) {
    box(2.4, 0.12, 0.12, dark, 0, 2.49, bz);
  }

  // A. Mesa de Navegação e Cartografia do Capitão (Desk)
  box(1.05, 0.05, 0.65, dark, -0.15, 0.72, -4.25, ship, false); // Tampo
  for (const dx of [-0.60, 0.30]) {
    for (const dz of [-4.52, -3.98]) {
      cyl(0.035, 0.025, 0.35, 6, wood, dx, 0.53, dz, ship, false); // Pernas torneadas
    }
  }
  // Carta náutica (mapa de pergaminho estendido na mesa)
  box(0.58, 0.008, 0.40, parchment, -0.18, 0.75, -4.25, ship, false);
  // Compasso / sextante de latão sobre a carta náutica
  cyl(0.015, 0.03, 0.04, 6, brass, -0.32, 0.77, -4.28, ship, false);
  box(0.08, 0.01, 0.01, brass, -0.30, 0.77, -4.28, ship, false).rotation.y = 0.4;
  // Tinteiro de estanho e pena de escrever
  cyl(0.03, 0.035, 0.05, 6, iron, -0.42, 0.77, -4.12, ship, false);
  cyl(0.006, 0.004, 0.14, 4, wht, -0.40, 0.83, -4.10, ship, false).rotation.z = -0.35;
  // Rolos de mapas e pergaminhos enrolados
  cyl(0.025, 0.025, 0.35, 8, parchment, 0.22, 0.76, -4.15, ship, false).rotation.z = Math.PI / 2;
  cyl(0.02, 0.02, 0.30, 8, parchment, 0.22, 0.78, -4.12, ship, false).rotation.z = Math.PI / 2 + 0.1;
  // Garrafa de rum envelhecido e cálice de ouro/estanho
  cyl(0.035, 0.035, 0.14, 8, dark, 0.26, 0.82, -4.42, ship, false);
  cyl(0.015, 0.015, 0.05, 6, dark, 0.26, 0.90, -4.42, ship, false);
  cyl(0.025, 0.015, 0.06, 6, gold, 0.16, 0.77, -4.40, ship, false);

  // B. Cadeira de Espaldar Alto do Capitão (atrás da mesa)
  box(0.44, 0.05, 0.42, dark, -0.15, 0.53, -4.72, ship, false); // Assento
  box(0.40, 0.04, 0.38, redVelvet, -0.15, 0.56, -4.72, ship, false); // Almofada de veludo vermelho
  box(0.42, 0.60, 0.05, dark, -0.15, 0.82, -4.92, ship, false); // Encosto alto
  box(0.34, 0.48, 0.03, redVelvet, -0.15, 0.82, -4.90, ship, false); // Estofado do encosto
  for (const dx of [-0.34, 0.04]) {
    cyl(0.025, 0.02, 0.34, 6, dark, dx, 0.36, -4.54, ship, false);
    cyl(0.025, 0.02, 0.34, 6, dark, dx, 0.36, -4.90, ship, false);
  }

  // C. Cama / Beliche do Capitão (a estibordo na parede da cabine)
  box(0.68, 0.35, 1.40, dark, 1.05, 0.52, -4.55, ship, false); // Estrutura de madeira
  box(0.62, 0.12, 1.34, wht, 1.05, 0.64, -4.55, ship, false); // Colchão
  box(0.48, 0.10, 0.30, wht, 1.05, 0.72, -3.95, ship, false); // Travesseiro
  box(0.64, 0.12, 0.82, redVelvet, 1.05, 0.68, -4.75, ship, false); // Cobertor de lã dobrado

  // E. Estante de Livros Náuticos & Luneta de Latão
  box(0.32, 0.90, 0.85, darkPlank, -1.18, 0.95, -3.45, ship, false); // Corpo da estante
  box(0.28, 0.04, 0.81, wood, -1.16, 0.65, -3.45, ship, false); // Prateleira 1
  box(0.28, 0.04, 0.81, wood, -1.16, 1.00, -3.45, ship, false); // Prateleira 2
  box(0.28, 0.04, 0.81, wood, -1.16, 1.35, -3.45, ship, false); // Prateleira 3
  // Livros e diários de bordo organizados nas prateleiras
  for (let bi = 0; bi < 5; bi++) {
    box(0.20, 0.24, 0.06, bi % 2 ? redVelvet : dark, -1.15, 0.80, -3.72 + bi * 0.08, ship, false);
  }
  for (let bi = 0; bi < 4; bi++) {
    box(0.20, 0.22, 0.06, bi % 2 ? bookGreen : bookBrown, -1.15, 1.14, -3.65 + bi * 0.08, ship, false);
  }
  // Luneta de latão (spyglass) na prateleira do topo
  cyl(0.02, 0.03, 0.32, 8, brass, -1.14, 1.40, -3.45, ship, false).rotation.x = Math.PI / 2;

  // F. Cabideiro de parede com chapéu tricornio (o mastro de mezena fica no convés superior, NÃO vara a cabine)
  box(0.06, 0.25, 0.04, dark, 0.48, 1.55, -2.46);
  box(0.08, 0.03, 0.08, brass, 0.48, 1.62, -2.48);
  const hat = add(new T.CylinderGeometry(0.12, 0.18, 0.08, 6), blk, 0.48, 1.64, -2.52);
  hat.rotation.z = 0.25;

  // G. Janelas interiores da galeria de popa (vista para o mar e esteira)
  for (const wx of [-0.85, 0, 0.85]) {
    box(0.48, 0.64, 0.04, winMat, wx, 1.65, -5.86);
    box(0.52, 0.05, 0.08, wood, wx, 1.31, -5.85); // Peitoril de observação
    box(0.52, 0.04, 0.06, dark, wx, 1.65, -5.85); // Cruzeta
    box(0.04, 0.68, 0.06, dark, wx, 1.65, -5.85);
  }

  return {  };
}
