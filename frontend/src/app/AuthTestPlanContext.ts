import { createContext } from "react";
import type { AuthTestPlanEnvelope } from "../features/founder_local_journey/auth-test-plan-handoff";

export type SelectedHandoffCase = Readonly<{ owner:string; generation:number; id:string }>;
export const AuthTestPlanContext = createContext<null|{
  pending:AuthTestPlanEnvelope|null;
  selected:SelectedHandoffCase|null;
  retire:()=>void;
  complete:(record:SelectedHandoffCase)=>void;
  consumeSelected:()=>void;
}>(null);
