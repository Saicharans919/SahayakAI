import { lazy } from "react";

// Declare route imports once, outside rendering, so navigating never recreates a lazy type.
export const F01UnderstandShell = lazy(() =>
  import("../features/f01_understand").then(module => ({ default: module.F01UnderstandShell })),
);
export const F02StartShell = lazy(() =>
  import("../features/f02_start").then(module => ({ default: module.F02StartShell })),
);
export const F03MoneyShell = lazy(() =>
  import("../features/f03_money").then(module => ({ default: module.F03MoneyShell })),
);
export const F04OperateShell = lazy(() =>
  import("../features/f04_operate").then(module => ({ default: module.F04OperateShell })),
);
export const F05SupportShell = lazy(() =>
  import("../features/f05_support").then(module => ({ default: module.F05SupportShell })),
);
// The primary account screens must not introduce cold-import timing races.
export { CoFounderWorkspace } from "../screens/CoFounderWorkspace";
export { MyBusinessView } from "../screens/MyBusinessView";
export { ReadBillView } from "../features/f05_bill/ReadBillView";
export { AuthScreen } from "../screens/AuthScreen";
export { PreferencesScreen } from "../screens/PreferencesScreen";
