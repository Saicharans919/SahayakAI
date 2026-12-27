import {OpeningPhraseReview} from "./OpeningPhraseReview";
import {intakeMoveCopy,moveExamples,moveLabel,readIntakeMove,type IntakePosition,type IntakeMove} from "./intakeNavigation";
import type {CanvasLocale} from "../features/founder_canvas/model";
type Props={locale:CanvasLocale;step:IntakePosition;forward:boolean;basis:object;isCurrent:()=>boolean;onCancel:()=>void;onMove:(value:IntakeMove)=>void};
export function IntakeMoveReview({locale,step,forward,basis,isCurrent,onCancel,onMove}:Props){
 const words=intakeMoveCopy[locale],match=(v:unknown)=>readIntakeMove(locale,step,v,forward);
 return <section className="w-full space-y-2" data-testid="intake-voice-moves">
  <p>{words.help}</p><ul>{moveExamples(locale,step,forward).map(value=><li key={value}>{value}</li>)}</ul>
  <p>{words.pause}</p>
  <OpeningPhraseReview locale={locale} audience="adult" allowed basis={basis} isCurrent={isCurrent}
   fieldReview={{id:"intake-move",prefix:"intake-voice-",limit:60,label:words.confirm,invalid:words.unknown,
    suggestion:v=>{const move=match(v);return move?words.label+": "+moveLabel(locale,move):null;},
    accept:v=>typeof v==="string"&&match(v)?v:null}}
   onUse={v=>{const move=match(v);if(move&&isCurrent())onMove(move);}} onReturnToTyping={onCancel}/>
 </section>;
}
