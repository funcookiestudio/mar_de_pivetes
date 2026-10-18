import * as THREE from 'three';

/** Nome do jogador num sprite (textura de canvas), sempre virado para a câmera, na cor do lado. */
export function makeLabel(name: string, color = '#ffe9b0'): THREE.Sprite {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas?.getContext('2d') ?? null;
  let map: THREE.Texture | null = null;
  if (canvas && ctx) {
    canvas.width = 256;
    canvas.height = 64;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(name, 128, 32, 248);
    ctx.fillStyle = color;
    ctx.fillText(name, 128, 32, 248);
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  sprite.renderOrder = 10;
  sprite.center.set(0.5, 0);
  return sprite;
}

/** Troca o nome de um sprite já feito, soltando a textura antiga. */
export function relabel(sprite: THREE.Sprite, name: string, color?: string): void {
  const old = sprite.material;
  sprite.material = makeLabel(name, color).material;
  old.map?.dispose();
  old.dispose();
}

export function disposeLabel(sprite: THREE.Sprite): void {
  sprite.removeFromParent();
  const m = sprite.material;
  m.map?.dispose();
  m.dispose();
}
