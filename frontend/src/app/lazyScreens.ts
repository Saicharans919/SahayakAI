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
// These route types stay stable. AppShell owns each visit; MyBusiness consumes navigation only on actual mount.
export const CoFounderWorkspace = lazy(() => import("../screens/CoFounderWorkspace").then(m=>({default:m.CoFounderWorkspace})));
export const MyBusinessView = lazy(() => import("../screens/MyBusinessView").then(m=>({default:m.MyBusinessView})));
export const ReadBillView = lazy(() => import("../features/f05_bill/ReadBillView").then(m=>({default:m.ReadBillView})));
export { AuthScreen } from "../screens/AuthScreen";
export { PreferencesScreen } from "../screens/PreferencesScreen";
