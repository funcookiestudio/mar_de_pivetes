/**
 * Estado mutável do menu radial. Fica num único objeto porque `let` de módulo não pode ser
 * atribuído por outros módulos depois que o menu foi dividido em arquivos.
 */
export const radial = {
  setAllFn: null as ((val: number) => void) | null,
  activeMenu: 'main',
  isOpen: false,
  selectedIndex: -1,
  selectedSubIndex: -1,
  isSubRingActive: false,
  discardConfirmIdx: -1,
  keySelectionStartTime: 0,
  selectedCenterActive: false,
  selectedCenterHalf: null as 'top' | 'bottom' | null,
  toastTimeout: null as ReturnType<typeof setTimeout> | null,

  currentPointerDeg: 0,
  isPointerActive: false,
  currentPointerRadius: 124,

  activePointerId: -1,
  justExecutedOnRelease: 0,
  rjoy: { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 },

  activeRadialDispose: null as (() => void) | null,
};
