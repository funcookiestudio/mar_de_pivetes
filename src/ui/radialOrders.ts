/**
 * Menu radial de ordens: fachada pública. A implementação está em `./radial/`.
 */
export { angDiff, getSubTabs, hasSubs, getSubTabAngles, resolveStickSelection } from './radial/geometry';
export { registerRadialHelpers, showOrderToast, setSailHoist, setRigRotation } from './radial/actions';
export { isRadialMenuOpen, getActiveRadialMenu, registerRadialMenu, registerRadialIcons, openRadialMenu, closeRadialMenu, updateRadialOrdersVisibility } from './radial/menuView';
export { updateRadialSelectionByDirection, executeSelectedRadialAction } from './radial/selection';
export { setupRadialMenu } from './radial/setup';
