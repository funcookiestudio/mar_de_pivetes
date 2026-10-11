export const OL = '#231009';

export const K: Record<string, string> = {
  c: '#fff0c8', g: '#ffc247', G: '#e09a1c', k: '#c4cbd0',
  m: '#868e94', d: '#535a60', r: '#e0553a', n: '#8a5230',
  w: '#d9954f', o: '#ff8a2a', y: '#ffe066', s: '#3fa0c4',
  S: '#2a7090', R: '#a8321f', z: '#3a2418', ru: '#c25a28',
  q: '#e2c88f'
};

export const fish = (a: string, b: string): [string, string][] => [
  ['4,12 9,7.5 15,8 19,12', a],
  ['4,12 19,12 15,16 9,16.5', b],
  ['19,12 23,7.5 23,16.5', b],
  ['9,7.5 12,4.5 15,8', b],
  ['6,10.5 7.8,10.5 7.8,12.3 6,12.3', 'c']
];

export const shark = (a: string, b: string): [string, string][] => [
  ['2,13 8,9.5 17,9.5 22,13 17,15.5 8,15.5', a],
  ['2,13 22,13 17,15.5 8,15.5', b],
  ['11,9.5 14,4.5 16,9.5', b],
  ['19.5,13 23.5,8 23.5,17.5', b],
  ['5,11.6 6.6,11.6 6.6,13 5,13', 'c']
];

export const ray = (a: string, b: string): [string, string][] => [
  ['12,4 22,12 12,16 2,12', a],
  ['2,12 22,12 12,16', b],
  ['12,16 13.2,23 10.8,23', b]
];

export const IC: Record<string, [string, string][]> = {
  anchor: [
    ['12,2 15,4.5 12,7 9,4.5', 'k'],
    ['10.8,7 12,7 12,19 10.8,19', 'k'],
    ['12,7 13.2,7 13.2,19 12,19', 'm'],
    ['7,9.5 17,9.5 17,11.5 7,11.5', 'k'],
    ['3,13 6,15 12,19.5 12,22 5.5,19.5 2.5,15', 'd'],
    ['21,13 18,15 12,19.5 12,22 18.5,19.5 21.5,15', 'm']
  ],
  center: [
    ['12,2.5 18.7,5.3 21.5,12 18.7,18.7 12,21.5 5.3,18.7 2.5,12 5.3,5.3', 'w'],
    ['12,6 16.2,7.8 18,12 16.2,16.2 12,18 7.8,16.2 6,12 7.8,7.8', 'n'],
    ['11,6 13,6 13,18 11,18', 'w'],
    ['6,11 18,11 18,13 6,13', 'w'],
    ['9.8,9.8 14.2,9.8 14.2,14.2 9.8,14.2', 'g']
  ],
  bag: [
    ['10,2.5 14,2.5 14,5 10,5', 'd'],
    ['5.5,8 12,8 12,21 5,21', 'w'],
    ['12,8 18.5,8 19,21 12,21', 'n'],
    ['7.5,15 11,15 11,19 7.5,19', 'n'],
    ['6,5 18,5 18.5,10 12,12.5 5.5,10', 'G'],
    ['11,10.5 13,10.5 13,14 11,14', 'k']
  ],
  eye: [
    ['2,12 12,5 22,12 12,19', 'c'],
    ['12,5 22,12 12,19', 'q'],
    ['8.5,12 12,8.5 15.5,12 12,15.5', 's'],
    ['10.8,10.8 13.2,10.8 13.2,13.2 10.8,13.2', 'n']
  ],
  cam: [
    ['4.5,4 9,4 9,8.5 4.5,8.5', 'm'],
    ['9.5,4 14,4 14,8.5 9.5,8.5', 'm'],
    ['3,9 15,9 15,18 3,18', 'd'],
    ['15,12 21.5,9 21.5,18 15,15', 'k'],
    ['5,11 8,11 8,14 5,14', 'r']
  ],
  rod: [
    ['2.5,20.5 4.2,22 21,5.5 19.5,3.8', 'n'],
    ['21,5.5 22,5.5 22,14 21,14', 'c'],
    ['19.5,14 23,14 23,17 21,19.5 18.5,18.5 20.5,17 20.5,15.5', 'g'],
    ['8.5,15.8 10.1,16.4 10.7,18 10.1,19.6 8.5,20.2 6.9,19.6 6.3,18 6.9,16.4', 'm']
  ],
  book: [
    ['3,5 12,7 12,21 3,19', 'r'],
    ['12,7 21,5 21,19 12,21', 'R'],
    ['4.5,7 12,8.8 12,19 4.5,17.2', 'c'],
    ['12,8.8 19.5,7 19.5,17.2 12,19', 'q'],
    ['11.3,8 12.7,8 12.7,20 11.3,20', 'R']
  ],
  x: [
    ['5,8 8,5 12,9 16,5 19,8 15,12 19,16 16,19 12,15 8,19 5,16 9,12', 'r']
  ],
  arrl: [
    ['2.5,12 11,4 11,8.5 21.5,8.5 21.5,12', 'g'],
    ['2.5,12 21.5,12 21.5,15.5 11,15.5 11,20', 'G']
  ],
  arrr: [
    ['21.5,12 13,4 13,8.5 2.5,8.5 2.5,12', 'g'],
    ['21.5,12 2.5,12 2.5,15.5 13,15.5 13,20', 'G']
  ],
  bolt: [
    ['14.5,2 6,13 11,13 9,22 18.5,10 13,10', 'g'],
    ['14.5,2 13,10 18.5,10', 'y']
  ],
  wave: [
    ['2,12 6,8 10,12 14,8 18,12 22,8 22,13 18,17 14,13 10,17 6,13 2,17', 's'],
    ['2,17 6,13 10,17 14,13 18,17 22,13 22,18 18,22 14,18 10,22 6,18 2,22', 'S']
  ],
  star: [
    ['12,2 14.8,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.2,8.6', 'g'],
    ['12,2 14.8,8.6 12,12 9.2,8.6', 'y']
  ]
};

export const SPI: Record<string, (a: string, b: string) => [string, string][]> = {
  f: fish,
  h: shark,
  r: ray
};

export const BESTIARY_SPECIES = [
  ['Atum-azul', 'Thunnus thynnus', 'Pelágico Veloz', '1–3 m', 'Mar aberto', 'f', 's', 'S'],
  ['Peixe-espada', 'Xiphias gladius', 'Pelágico Veloz', '2–4 m', 'Mar aberto', 'f', 'k', 'd'],
  ['Tubarão-martelo', 'Sphyrna mokarran', 'Superpredador', '3–6 m', 'Águas profundas', 'h', 'k', 'm'],
  ['Tubarão-branco', 'Carcharodon carcharias', 'Superpredador', '4–6 m', 'Águas costeiras', 'h', 'c', 'm'],
  ['Raia-manta', 'Mobula birostris', 'Gigante Filtrador', '4–7 m', 'Mar aberto', 'r', 'd', 'm'],
  ['Peixe-lua', 'Mola mola', 'Pelágico Gigante', '1–3 m', 'Mar aberto', 'f', 'k', 'm'],
  ['Baiacu', 'Tetraodontidae', 'Defensivo Tóxico', '0,2–0,6 m', 'Águas rasas', 'f', 'y', 'G'],
  ['Peixe-palhaço', 'Amphiprion ocellaris', 'Coralino Ornamental', '0,1 m', 'Anêmonas', 'f', 'o', 'c'],
  ['Peixe-anjo', 'Pomacanthus imperator', 'Coralino Ornamental', '0,3 m', 'Recifes', 'f', 'y', 's'],
  ['Moreia', 'Gymnothorax javanicus', 'Predador de Tocas', '1–2 m', 'Tocas de recife', 'f', 'G', 'n'],
  ['Peixe-leão', 'Pterois volitans', 'Venenoso Ornamental', '0,3 m', 'Recifes', 'f', 'r', 'c'],
  ['Barracuda', 'Sphyraena barracuda', 'Predador Veloz', '1–1,8 m', 'Costa e recifes', 'f', 'm', 'k'],
  ['Cirurgião-azul', 'Paracanthurus hepatus', 'Coralino Ornamental', '0,3 m', 'Recifes', 'f', 's', 'y'],
  ['Garoupa', 'Epinephelus marginatus', 'Predador de Emboscada', '0,8–1,4 m', 'Rochas', 'f', 'n', 'w'],
  ['Dourado', 'Coryphaena hippurus', 'Pelágico Veloz', '1–2 m', 'Mar aberto', 'f', 'g', 's']
];

export function icSvg(n: string | [string, string][], s: number): string {
  const L = typeof n === 'string' ? IC[n] : n;
  if (!L) return '';
  const P = (f?: string) =>
    L.map(
      ([p, c]) =>
        `<polygon points="${p}" fill="${f || K[c] || c}" stroke="${OL}" stroke-width="1.5" stroke-linejoin="round"/>`
    ).join('');
  return `<svg width="${s}" height="${s}" viewBox="0 0 26 26" style="overflow:visible;display:inline-block;vertical-align:middle"><g transform="translate(1.4 1.8)">${P(OL)}</g>${P()}</svg>`;
}
