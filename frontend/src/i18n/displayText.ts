import type {Language} from "./index";
import {pickLocalized,type LocalizedText} from "./localize";
/** Display text written and checked in this client; never translate or relabel server content. */
export function pickDisplayText<K extends string>(language:Language,key:K,pilot:LocalizedText,beta:Record<"kn"|"ta"|"ml",Record<K,string>>):string{
  return language==="kn"||language==="ta"||language==="ml"?beta[language][key]:pickLocalized(language,pilot);
}
