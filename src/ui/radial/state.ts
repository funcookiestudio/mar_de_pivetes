/**
 * Estado mutável do menu radial. Fica num único objeto porque `let` de módulo não pode ser
 * atribuído por outros módulos depois que o menu foi dividido em arquivos.
 */
export const radial = {
  activeMenu: 'main',
  isOpen: false,
  selectedIndex: -1,
  selectedSubIndex: -1,
  isSubRingActive: false,
  discardConfirmIdx: -1,
  keySelectionStartTime: 0,
  selectedCenterActive: false,
  selectedCenterHalf: null as 'top' | 'bottom' | null,

  activePointerId: -1,
  justExecutedOnRelease: 0,
  rjoy: { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 },

};
